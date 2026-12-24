"""Learns from Kokoro how people talk, for a page that has no room for Kokoro.

    python ways.py [heard.json]        writes ways.json (with the Python in ../voicebox, about eight minutes)
    python ways.py check               how far ways.js is from Kokoro, with words that were not learnt from (all said
                                       alone, so single words come out shorter than Kokoro's on purpose, see SLOW)

Every way of talking that cast.js can give to somebody says the same words and the same lines of the poem, spelt as
all kinds of villages would say them. Only the timing and the melody are made. The sound, which is the slow part,
is not needed. Most of it is said in one long text, which is quick. But in a long text everybody hurries on to the
next word, and in the page somebody says one word, or one line, and that is all. So a few words and lines are also
said alone: then the last vowel lasts longer, falls deeper and fades away. From all that come, for each of them,

    lengths    how much longer or shorter a sound gets by what it is and where it stands, a number for every rule
    force      the same for how loud it is
    tunes      a few dozen of the melodies, just as they were, one letter for every quarter of a semitone

and that is all there is in ways.json. ways.js says new words with it. With a file name, what was heard is kept there,
and used again if it is there already.
"""
import sys, os, json, subprocess, tempfile
import numpy as np
import kokoro
from kokoro import RATE, FRAME, NUMBER, BOX
from human import rhythm

HERE = os.path.dirname(os.path.abspath(__file__))
KINDS = ['aɑæ', 'eɛoɔø', 'iɪuʊɯy', 'ə', 'AO', 'ptkʈ', '', 'bdɡɖ', 'sʂʃfθhxʧ', 'vðzʒɣβʤ', 'mnŋɳ', 'lrɾɹʁwj']      # as in ways.js. The empty one is for stops with a puff of air
VOWELS, RULES = ''.join(KINDS[:5]), 46
STEP, NOTE = 1000 * FRAME / RATE, 500 * FRAME / RATE  # ms in a step of the timing, and in a step of the melody
DB = 10 / np.log(10)                                  # Kokoro counts loudness in natural logarithms
EDGE = 'mˈana.'                                       # the first and the last sentence of a long text sound like a beginning and an end, so nobody uses them
SLOW = np.array([.5, 0, .3, 0, 1, 0, .5, 0, 1, 0])    # All alone, a word is said very slowly; among other words, quickly. human.js lets Kokoro say a word four times and keeps the second, so the page
                                                      # should be quick too, and speech recognition also likes that better. Only this much of the way to slow, for every place in `place`
LEANED = .75                                          # and in the finished sound a leaned-on vowel inside a word is a quarter shorter than planned (measured in spectrograms)
ALONE = {'10!': 3, '20': 4, '20!': 1, '21': 4, '21!': 1, '30': 2, '32': 2}      # how many words of every shape are said alone, see `shape`

DRAW = r"""
const E = require('./engine.js'), S = require('./setting.js'), Cast = require('./cast.js');
let s = 20261225; const roll = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shape = word => { const c = [...word]; let n = 0, hit = -1; c.forEach((x, i) => { if ('VOWELS'.includes(x)) { if (c[i - 1] === 'ˈ') hit = n; n++; } }); return [n, hit]; };
const words = {}, lines = [], seen = new Set(), learn = [], test = [];
for (const seed of [1, 2, 3]) {
  const world = E.settle(S, seed), run = E.finish(E.talk(S, world, seed)), cast = Cast.grow(world, run), people = world.people.filter(p => p.dies - p.born > 6 && p.born > 0 && p.born < 1994), any = () => people[roll() * people.length | 0];
  for (let k = 0; k < 9000; k++) {
    const p = any(), m = roll() * S.WORDS.length | 0, word = cast.spelt(p, m), [n, hit] = shape(word);
    if (n && n < 5 && hit >= 0 && !Cast.SMALL.has(m) && !seen.has(word)) { seen.add(word); (words[n + '.' + hit] ||= []).push(word); }
  }
  for (let k = 0; k < 400; k++) { const p = any(), { words, en } = S.POEM[k % S.POEM.length]; lines.push({ line: k % S.POEM.length, late: cast.habits(p.id).stress > .5, words: words.map(m => cast.spelt(p, m)), ask: en.endsWith('?') }); }
}
for (const key of Object.keys(words).sort()) {        // by how many beats, and which one is leaned on
  const list = words[key].sort(() => roll() - .5), many = Math.min(14, list.length * .7 | 0);
  if (list.length > 4) { learn.push(...list.slice(0, many).map(w => ({ words: [w], ask: false })), ...list.slice(0, 3).map(w => ({ words: [w], ask: true }))); test.push(...list.slice(many, many + 5).map(w => ({ words: [w], ask: false }))); }
}
for (let l = 0; l < S.POEM.length; l++) for (const late of [false, true]) { const list = lines.filter(x => x.line === l && x.late === late).sort(() => roll() - .5); learn.push(...list.slice(0, 2)); test.push(...list.slice(2, 3)); }
console.log(JSON.stringify({ names: [...Cast.TALK, ...Object.values(Cast.CHILD)], learn, test }));
""".replace('VOWELS', VOWELS)


def node(program, given=None):
    done = subprocess.run(['node', '-e', program], cwd=HERE, input=json.dumps(given), capture_output=True, encoding='utf8')
    if done.returncode: raise SystemExit(done.stderr)
    return json.loads(done.stdout)


# ---------------------------------------------------------------- listening

def alone(items):
    """A few words of every shape, and one line of every length for those who lean on the first beat and for those who lean on the last."""
    want, words, lines = dict(ALONE), [], {}
    for x in items:
        s = shape(phones(' '.join(x['words'])), x['ask'])
        if len(x['words']) > 1:
            if not x['ask']: lines.setdefault((len(x['words']), x['late']), x)
        elif want.get(s): want[s] -= 1; words.append(x)
    return words + [lines[k] for k in sorted(lines)]


def hear(items, names, alone=False, threads=2):
    """[name][item] -> when every letter was due, how long it was meant to last, and the two curves around it."""
    import onnxruntime as ort
    ort.disable_telemetry_events()
    o = ort.SessionOptions(); o.intra_op_num_threads = threads; o.log_severity_level = 3
    load = lambda path: ort.InferenceSession(open(path, 'rb').read(), o, providers=['CPUExecutionProvider'])
    if not os.path.exists(os.path.join(BOX, 'melody.onnx')): kokoro.take_apart()
    # The slow half of the timing part reads the text and knows nothing about voices yet. Cut there, it runs once for all of them.
    read, parts = '/encoder/bert_encoder/Add_output_0', kokoro.PARTS
    with tempfile.TemporaryDirectory() as box:
        kokoro.PARTS = {'reading': (['input_ids'], [read]), 'timing': (['input_ids', read, 'style', 'speed'], [kokoro._TIMES, kokoro._KNOWN])}
        try: kokoro.take_apart(target=box)
        finally: kokoro.PARTS = parts
        reading, timing, melody = load(os.path.join(box, 'reading.onnx')), load(os.path.join(box, 'timing.onnx')), load(os.path.join(BOX, 'melody.onnx'))
    voices = {n: np.fromfile(os.path.join(BOX, 'voices', n + '.bin'), np.float32).reshape(-1, 256) for n in names}

    texts, out = [[]], {n: [] for n in names}
    for x in items:                                    # many sentences in one text: Kokoro is at its best with a few hundred letters
        t = ' '.join(x['words']) + ('?' if x['ask'] else '.')
        if texts[-1] and (alone or len(' '.join(texts[-1])) + len(t) > 230): texts.append([])
        texts[-1].append(t)
    for k, some in enumerate(texts):
        some = some if alone else [EDGE, *some, EDGE]; text = ' '.join(some); ids = np.array([[0, *(NUMBER[c] for c in text), 0]], np.int64); deep = reading.run(None, {'input_ids': ids})[0]
        for n in names:
            style = voices[n][min(len(text), 510) - 1][None]
            times, known = timing.run(None, {'input_ids': ids, read: deep, 'style': style, 'speed': np.array([1], np.float32)}); times = times.reshape(-1); whole = rhythm(text, times, {'rest': .5})
            height, force = (x.reshape(-1) for x in melody.run(None, {kokoro._BY_TIME: np.repeat(known, whole, axis=2), 'style': style}))
            due, middle, at = np.concatenate([[0], np.cumsum(whole)]) * 2, float(np.median(height[height > 45])), 1       # number 0 is the silence before
            for i, t in enumerate(some):
                a, z = at, at + len(t); at = z + 1
                if alone or 0 < i < len(some) - 1: p, q = (0, None) if alone else (due[a] - 16, due[z] + 4); out[n].append(dict(text=t, alone=alone, told=times[a:z].round(3).tolist(), due=(due[a:z + 1] - p).tolist(), middle=round(middle, 1), height=height[p:q].round(1).tolist(), force=force[p:q].round(3).tolist()))
        print(f'{k + 1} of {len(texts)} texts', flush=True)
    return out


# ---------------------------------------------------------------- what was said when

def is_vowel(p): return p is not None and p['s'][0] in VOWELS
def kind(p): return 6 if 'ʰ' in p['s'] else next(i for i, k in enumerate(KINDS) if p['s'][0] in k)


def phones(text):
    """The sounds of a sentence, each with the places of its letters. The space between two words goes to the second."""
    out, beat, word, mine = [], False, 0, []
    for i, c in enumerate(text):
        if c in '.?': break
        if c == ' ': word += 1; mine.append(i)
        elif c == 'ˈ': beat = True; mine.append(i)
        elif c == 'ː': out[-1]['long'] = True; out[-1]['at'].append(i)
        elif c in 'ʰ\u0303': out[-1]['s'] += c; out[-1]['at'].append(i)
        else: v = c in VOWELS; out.append(dict(s=c, beat=beat and v, long=False, word=word, at=mine + [i])); mine = []; beat = beat and not v
    return out


def place(all, i):
    """Vowels: 0 the last sound, 1 the last vowel but a consonant follows, 2 the same and it is the only one, 3 any other, 9 the same if it is leaned on. Consonants: 4 the first sound, 5 l w j r inside, 6 others inside, 7 the last sound, 8 the same if it is a stop."""
    p = all[i]
    if is_vowel(p): return 3 + 6 * p['beat'] if any(map(is_vowel, all[i + 1:])) else 0 if i == len(all) - 1 else 1 if any(map(is_vowel, all[:i])) else 2
    if i == 0: return 4
    return 7 + (kind(p) in (5, 6)) if i == len(all) - 1 else 5 if kind(p) == 11 else 6


def traits(all, i, words, ask):
    """What the rules look at. ways.js has the same list, in the same order."""
    p, prev, next, after = all[i], all[i - 1] if i else None, *(all[k] if k < len(all) else None for k in (i + 1, i + 2)); x = np.zeros(RULES); line = words > 1; x[kind(p)] = 1
    x[36 + place(all, i)] = not line
    if is_vowel(p):
        later = [q for q in all[i + 1:] if is_vowel(q)]; last = not later; last_in_word = not any(q['word'] == p['word'] for q in later); beats = sum(q['word'] == p['word'] and is_vowel(q) for q in all)
        x[12:26] = [p['beat'], p['long'], last_in_word and not last, last and not next, last and bool(next), min(beats - 2, 2), bool(next) and kind(next) in (5, 6, 8), bool(next and after) and not is_vowel(next) and not is_vowel(after), line, ask and last,
                    p['beat'] and last, '\u0303' in p['s'], not prev, is_vowel(prev) or is_vowel(next)]
    else:
        first, end = not prev or prev['word'] != p['word'], not next or next['word'] != p['word']
        x[26:36] = [not prev, first and bool(prev), is_vowel(next) and next['beat'], end and bool(next), not next, bool(next) and not is_vowel(next), bool(prev) and not is_vowel(prev), line, is_vowel(prev) and prev['beat'], ask and not next]
    return x


def early(all, i):
    """You hear everything a moment before it was due, by so many ms for the border before sound i. Measured where the curves turn, which run with the sound, and for the first sound in spectrograms."""
    p, prev = all[i] if i < len(all) else None, all[i - 1] if i else None
    if not prev: return 60 if is_vowel(p) else 105 if p['s'][0] in 'wjl' else {5: 130, 6: 130, 7: 85, 8: 115, 9: 100, 10: 120, 11: 56}[kind(p)]
    if not p: return 15
    if is_vowel(p) and not is_vowel(prev): return {10: 92, 11: 68}.get(kind(prev), 60)
    return 33 if p['word'] != prev['word'] else 62


def borders(x, all):
    """When each sound begins to be heard, in steps of the melody, and at last when it is over. If nothing follows, that is when it has faded to 30 dB under the loudest, or to 38 for the breath after a stop."""
    out = [x['due'][p['at'][0]] - early(all, i) / NOTE for i, p in enumerate(all)] + [x['due'][-2] - early(all, len(all)) / NOTE]
    if x['alone']: loud = np.array(x['force']) * DB; out[-1] = max(out[-2] + 1, min(out[-1], np.nonzero(loud > loud.max() - (38 if kind(all[-1]) in (5, 6) else 30))[0][-1] + 1))
    return np.array(out)


def melody(x, all, per):
    """The melody at `per` moments of every vowel and at both ends, in semitones from the voice's own middle."""
    h = np.array(x['height']); hums = h > .62 * x['middle']; sure = hums & np.roll(hums, 1) & np.roll(hums, -1); at = np.arange(len(h)); b = borders(x, all)
    if sure.sum() < 2: return None
    mine = h[int(b[0]):int(b[-1]) + 1]; middle = x['middle'] if x['alone'] or not (mine > 45).any() else np.median(mine[mine > 45])       # every sentence around its own middle
    line = lambda t: float(np.interp(t, at[sure], 12 * np.log2(h[sure] / middle)))            # straight over the holes where nothing hums, and over their ragged edges
    return np.array([line(b[0])] + [line(b[i] + (b[i + 1] - b[i]) * (.02 + .96 * q / (per - 1))) for i, p in enumerate(all) if is_vowel(p) for q in range(per)] + [line(b[-1])])


def shape(all, ask):
    """'20 32 21?' is a question of three words: two beats, leaned on the first (0), three with the lean on the last (2), and so on. '!' means that it ends in a consonant."""
    words = [[p for p in all if p['word'] == w and is_vowel(p)] for w in range(all[-1]['word'] + 1)]
    return ' '.join(str(len(w)) + next((str(i) for i, p in enumerate(w) if p['beat']), '-') for w in words) + '?' * ask + '!' * (not is_vowel(all[-1]))


# ---------------------------------------------------------------- learning

def learn(heard, names):
    first = heard[names[0]]; split = [phones(x['text']) for x in first]; asks = [x['text'][-1] == '?' for x in first]; every = [p for a in split for p in a]; vowels = np.array([is_vowel(p) for p in every])
    X = np.array([traits(a, i, a[-1]['word'] + 1, ask) for a, ask in zip(split, asks) for i in range(len(a))]); long, loud = [], []
    hurry = np.zeros((len(X), 20)); hurry[range(len(X)), [place(a, i) + 10 * (a[-1]['word'] > 0) for a in split for i in range(len(a))]] = [not x['alone'] for x, a in zip(first, split) for _ in a]       # what a long text does to it. Learnt, so that it can be left out
    for n in names:
        ms, db = [], []
        for x, a in zip(heard[n], split):
            b = borders(x, a); told = [STEP * sum(x['told'][i] for i in p['at']) for p in a]; power = np.exp(np.array(x['force']))
            if x['alone']: told[-1] = (b[-1] - x['due'][a[-1]['at'][0]]) * NOTE + early(a, len(a))
            ms += [max(8, t) for t in told]; b = b.round().astype(int).clip(0, len(power) - 1); db += [DB * np.log(power[b[i]:max(b[i + 1], b[i] + 1)].mean()) for i in range(len(a))]
        long.append(np.log(ms)); loud.append(np.array(db) - np.median(np.array(db)[vowels]))      # an ordinary vowel is 0
    A = np.hstack([X, hurry]); fit = lambda T, hold: np.linalg.solve(A.T @ A + hold * np.eye(A.shape[1]), A.T @ T.T).T
    sounds = {p['s']: [0, 0] for p in every}; found = []
    for k, T in enumerate((np.array(long), np.array(loud))):           # the rules everybody shares, then what they leave over for every single sound, then how each of them differs from the rest
        left = T.mean(0) - fit(T.mean(0), .3) @ A.T
        for s in sounds: mine = np.array([p['s'] == s for p in every]); sounds[s][k] = float(left[mine].sum() / (mine.sum() + 4))
        T = T - np.array([sounds[p['s']][k] for p in every]); shared = fit(T.mean(0), .3); rules = shared + fit(T - shared @ A.T, 4)
        if k == 0: rules[:, :12] += ((T - rules @ A.T) ** 2).mean(1, keepdims=True) / 2                       # the average of logarithms is a little less than the average
        rules[:, 36:RULES] += rules[:, RULES:RULES + 10] * (1 - SLOW); rules[:, 36 + 9] += np.log(LEANED) * (k == 0)
        found.append(rules[:, :RULES])

    # The melodies. Words: those that were said alone, and two questions of every shape. Lines: all, and those from a long text get the deep end of those said alone.
    shapes = [shape(a, ask) for a, ask in zip(split, asks)]; tunes = [[melody(x, a, 3 if ' ' in s else 5) for x, a, s in zip(heard[n], split, shapes)] for n in names]; there = {x['text']: i for i, x in enumerate(first) if not x['alone']}; keep, lines = [], []
    for i, (x, s) in enumerate(zip(first, shapes)):
        if any(t[i] is None for t in tunes) or not (x['alone'] or ' ' in s or '?' in s and sum(shapes[k] == s for k in keep) < 2): continue
        if x['alone'] and ' ' in s: lines.append((i, there[x['text']]))
        keep.append(i)
    for t in tunes:
        deeper = np.mean([t[i][-4:] - t[k][-4:] for i, k in lines], 0)                                          # the last vowel and the end
        for i in keep:
            if ' ' in shapes[i] and '?' not in shapes[i] and not first[i]['alone']: t[i][-4:] += deeper
    keep = [i for i in keep if i not in [k for _, k in lines]]                                                  # these are there twice
    def letter(h): c = int(np.clip(round(h * 4), -44, 44)) + 79; return chr(c + (c >= 92))        # a backslash would need two
    return dict(names=names, sounds={s: [round(100 * a), round(10 * b)] for s, (a, b) in sorted(sounds.items())}, lengths=(found[0] * 100).round().astype(int).tolist(), force=(found[1] * 10).round().astype(int).tolist(),
                shapes=[shapes[i] for i in keep], tunes=[''.join(letter(h) for i in keep for h in t[i]) for t in tunes])


def check(job):
    names = job['names'][::5]; heard = hear(job['test'], names, alone=True); rms = lambda x: np.sqrt(np.mean(np.square(x)))
    asked = [dict(words=x['words'], ask=x['ask'], name=n) for n in names for x in job['test']]
    ours = node("const W = require('./ways.js'); console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0)).map(x => W.score(x.words.map(W.phones), { manner: { [x.name]: 1 }, seed: 1 }, x.ask))))", asked)
    for title, line in (('words', False), ('lines', True)):
        far, plain, part, size, off, same, flat, moves = [], [], [], [], [], [], [], []
        for x, score, was in zip(asked, ours, [y for n in names for y in heard[n]]):
            a = phones(was['text']); real = melody(was, a, 5)
            if (len(x['words']) > 1) != line or real is None: continue
            real = real[1:-1]; tune = np.array([h for p in score if is_vowel(p) for h in p['pitch']]); ms, true = np.array([1000 * p['dur'] for p in score]), np.diff(borders(was, a)) * NOTE
            far += list(ms - true); part += list(np.abs(ms / true.clip(20) - 1)); size.append(ms.sum() / true.sum()); off += list(tune - real); flat += list(real - real.mean()); moves.append((np.ptp(tune), np.ptp(real))); plain += [(v, t) for v, t in zip([is_vowel(p) for p in a], true)]
            if len(real) > 5: same.append(np.corrcoef(tune, real)[0, 1])
        mean = {v: np.mean([t for w, t in plain if w == v]) for v in (True, False)}
        print(f'{title}: a sound is off by {rms(far):.0f} ms, typically {100 * np.median(part):.0f}% (if all vowels and all consonants were alike: {rms([t - mean[v] for v, t in plain]):.0f} ms); the whole takes {np.mean(size):.2f} times as long, give or take {np.std(size):.2f}')
        print(f'       the melody is off by {rms(off):.1f} semitones (a flat one: {rms(flat):.1f}), goes along with {np.mean(same):.2f}, half of them with more than {np.median(same):.2f}, and moves over {np.mean(moves, 0)[0]:.1f} semitones, Kokoro\'s over {np.mean(moves, 0)[1]:.1f}')


if __name__ == '__main__':
    job, file = node(DRAW), sys.argv[1] if len(sys.argv) > 1 else None
    if file == 'check': check(job); sys.exit()
    if file and os.path.exists(file): heard = json.load(open(file, encoding='utf8'))
    else:
        many, few = hear(job['learn'], job['names']), hear(alone(job['learn']), job['names'], alone=True); heard = {n: many[n] + few[n] for n in job['names']}
        if file: json.dump(heard, open(file, 'w', encoding='utf8'))
    found = learn(heard, job['names'])
    with open(os.path.join(HERE, 'ways.json'), 'w', encoding='utf8', newline='\n') as f: f.write(json.dumps(found, ensure_ascii=False, separators=(',', ':')))
    print(len(found['names']), 'ways of talking,', len(found['shapes']), 'melodies in each,', os.path.getsize(os.path.join(HERE, 'ways.json')) // 1024, 'KB')
