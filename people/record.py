"""Lets throats say the script of record.js, all at one pitch, so that the pieces can be joined later.

    python record.py script.json raw af_heart,am_michael [part/parts] [threads]

writes raw/af_heart.wav and raw/af_heart.json, which says when every sound was meant to begin and end. What
you hear comes a little earlier than that. In raw/af_heart.free.wav the throat says four lines with a melody
of its own, so that tape.py knows how bright it is when nobody holds it to one note. One throat takes a quarter of an hour of one processor core. Start
it several times with 0/4, 1/4, 2/4 and 3/4 to share the work; whoever comes last puts the parts together.
"""
import sys, os, json, wave
import numpy as np
from kokoro import Kokoro, RATE, FRAME
from human import VOWELS

QUIET = 8                                             # steps of 25 ms between two words
HIGH = {'f': 240, 'm': 160}                           # nobody is recorded higher than this
LEAST = lambda s: 5 if s[0] in VOWELS else 2 if s[0] == 'ɾ' else 3
FREE = ['wan pˈandu wˈaltə tˈimbə.', 'mˈaɾe sˈonu lˈokʃi.', 'nˈek dˈona hˈamet.', 'bˈesuk ɡˈoruʃi kˈalən.']
WARM = [['m', False], ['a', True], ['n', False], ['a', False]]
MIDDLE = {'af_heart': 195, 'af_bella': 198, 'af_kore': 146, 'af_nova': 153, 'af_aoede': 176, 'af_sarah': 182, 'bf_emma': 181, 'ff_siwis': 203, 'jf_alpha': 265, 'am_michael': 113, 'am_fenrir': 129, 'am_puck': 110, 'im_nicola': 95, 'hm_omega': 123}


def say(kokoro, throat, words, period):
    """One breath full of words. Gives the samples and [sound, stressed, first sample, last sample] for each sound."""
    text, spans = '', []
    for word in [WARM, *words, WARM]:                                  # the first and the last word of a breath are weak, so nobody uses them
        spans.append(['#', False, len(text), len(text)])
        for s, beat in word:
            text += 'ˈ' * beat; spans.append([s, beat, len(text) - beat, len(text) + len(s)]); text += s
        text += ' '                                    # no full stop: at the end of a sentence voices creak
    text = text[:-1]; spans.append(['#', False, len(text), len(text)])
    voice = kokoro.mix({throat: 1}, len(text)); times, known, heard = kokoro.timing(text, voice, .95)
    whole = np.maximum(1, np.round(times)).astype(int)                 # [0] is the silence before, [i + 1] is sound i
    for s, beat, a, b in spans:
        if s == '#': continue
        here = whole[a + 1:b + 1].sum(); need = LEAST(s)
        if here < need: whole[(a + beat) + 1] += need - here
    whole[0] = whole[-1] = 8
    for i, c in enumerate(text):
        if c == ' ': whole[i + 1] = QUIET
    height, force = kokoro.melody(whole, known, voice); height = height.copy(); force = force.copy()
    middle, hz = np.median(height[height > 45]), RATE / period
    height = np.where(height > .55 * middle, hz, height / middle * hz)
    begins = np.concatenate([[0], np.cumsum(whole)])
    force = np.maximum(force, np.percentile(force, 30))                # nobody mumbles
    for i, c in [(-1, ' '), *enumerate(text), (len(text), ' ')]:       # and silence between two words is silence
        if c != ' ': continue
        a, b = (0 if i < 0 else begins[i + 1] + 1) * 2, (begins[-1] if i == len(text) else begins[i + 2] - 3) * 2
        force[a:b] = -9.6; height[a + (0 if i < 0 else 4):b] = 0
    x = kokoro.sound(whole, heard, height, force, kokoro.mix({throat: 1}, 8))         # in long texts and on low notes a voice gets dull
    out = []
    for s, beat, a, b in spans:
        if s != '#': out.append([s, bool(beat), int(begins[a + 1] * FRAME), int(begins[b + 1] * FRAME)])
        else: out.append(['#', False, out[-1][3] if out else 0, None])
    for k, p in enumerate(out):
        if p[3] is None: p[3] = out[k + 1][2] if k + 1 < len(out) else len(x)
    gaps = [k for k, p in enumerate(out) if p[0] == '#']; a, b = gaps[1], gaps[-2]; start, stop = out[a][2] + RATE // 25, out[b][2] + RATE // 25
    return x[start:stop], [[s, beat, max(0, u - start), min(v, stop) - start] for s, beat, u, v in out[a:b + 1]]


def freely(kokoro, throat):
    out = []
    for text in FREE:
        voice = kokoro.mix({throat: 1}, len(text)); times, known, heard = kokoro.timing(text, voice, .9); times = np.maximum(1, np.round(times)).astype(int)
        out.append(kokoro.sound(times, heard, *kokoro.melody(times, known, voice), voice))
    x = np.concatenate(out); return x / np.abs(x).max() * .7


def save(path, x):
    with wave.open(path + '.wav', 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


def write(path, x, info):
    save(path, x)
    with open(path + '.json', 'w', encoding='utf8') as f: json.dump(info, f, ensure_ascii=False)


def join(path, parts):
    xs, phones, at = [], [], 0
    for k in range(parts):
        with wave.open(f'{path}.{k}.wav') as w: x = np.frombuffer(w.readframes(w.getnframes()), '<i2') / 32768
        with open(f'{path}.{k}.json', encoding='utf8') as f: info = json.load(f)
        phones += [[s, b, a + at, e + at] for s, b, a, e in info['phones']]; xs.append(x); at += len(x)
    x = np.concatenate(xs); level = np.sqrt((x[np.abs(x) > .02] ** 2).mean()); write(path, x * .12 / level, {**info, 'phones': phones})
    for k in range(parts): os.remove(f'{path}.{k}.wav'); os.remove(f'{path}.{k}.json')
    print(os.path.basename(path), '%.0f seconds, %d sounds' % (at / RATE, len(phones)), flush=True)


if __name__ == '__main__':
    script, folder, throats = sys.argv[1:4]; part, parts = map(int, (sys.argv[4] if len(sys.argv) > 4 else '0/1').split('/')); threads = int(sys.argv[5]) if len(sys.argv) > 5 else 2
    with open(script, encoding='utf8') as f: words = json.load(f)
    breaths, now, size = [], [], 0
    for w in words:                                                    # about fifteen seconds in one breath
        if size + len(w) > 115: breaths.append(now); now, size = [], 0
        now.append(w); size += len(w) + 2
    breaths.append(now); kokoro = Kokoro(threads)
    for throat in throats.split(','):
        path, period, xs, phones, at = os.path.join(folder, throat), round(RATE / min(MIDDLE[throat] * 2 ** (3 / 12), HIGH[throat[1]])), [], [], 0
        if os.path.exists(path + '.json') or os.path.exists(f'{path}.{part}.json'): continue
        for k in range(part * len(breaths) // parts, (part + 1) * len(breaths) // parts):
            x, said = say(kokoro, throat, breaths[k], period); phones += [[s, b, a + at, e + at] for s, b, a, e in said]; xs.append(x); at += len(x)
        write(f'{path}.{part}', np.concatenate(xs), {'hz': RATE / period, 'period': period, 'phones': phones})
        if not all(os.path.exists(f'{path}.{k}.json') for k in range(parts)): continue
        try: os.close(os.open(path + '.lock', os.O_CREAT | os.O_EXCL))     # only one of them does this
        except FileExistsError: continue
        save(path + '.free', freely(kokoro, throat)); join(path, parts); os.remove(path + '.lock')
