// Human voices for the people on the river. The sound comes from Kokoro, a free speech model that
// learnt how people talk (see kokoro.py). Who gets which voice is decided in cast.js, by the river:
//
//   the throat    Everybody carries two women's throats and two men's, and passes one of each on to
//                 every child. You hear the two that fit, one more than the other. If throats were
//                 mixed like paint, everyone would sound the same after ten generations. They don't.
//   the accent    The habits come from accent.js. For each village I look up which real way of
//                 talking is nearest to its habits, and Kokoro talks in that manner. The words are
//                 spelt with the sounds of the village: rolled r, dark a, a puff after every p.
//   the English   Everybody can introduce themselves. They speak it as you speak a language you
//                 learnt late: with the sounds of your own.
//
//   node human.js hello     ten people from ten villages say who they are
//   node human.js poem      the poem, a line each, by seven people from seven villages and one child: first in
//                           their own words, then in English. The child answers his or her own mother
//   node human.js mothers   71 women say "river", each the daughter of the one before
//
// It needs the folder ../voicebox, which is not in this repository. The README says what goes in it.
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const E = require('./engine.js'), S = require('./setting.js'), Voice = require('./voice.js'), Cast = require('./cast.js'), { KOKORO, throats, manner, spell, consonant, habits } = Cast, ON = .5;

// ---------------------------------------------------------------- a language learnt late

const ENGLISH = 'water wˈɔtəɹ river ɹˈɪvəɹ stone stˈOn mouth mˈWθ word wˈɜɹd name nˈAm hand hˈænd shape ʃˈAp speech spˈiʧ carry kˈæɹi fall fˈɔl night nˈIt fire fˈIəɹ child ʧˈIld mother mˈʌðəɹ bone bˈOn bird bˈɜɹd sea sˈi salt sˈɔlt give ɡˈɪv take tˈAk speak spˈik hear hˈɪɹ see sˈi know nˈO die dˈI live lˈɪv eat ˈit drink dɹˈɪŋk sing sˈɪŋ forget fəɹɡˈɛt remember ɹəmˈɛmbəɹ change ʧˈAnʤ remain ɹəmˈAn sleep slˈip house hˈWs door dˈɔɹ tree tɹˈi leaf lˈif root ɹˈut wind wˈɪnd snow snˈO star stˈɑɹ moon mˈun sun sˈʌn day dˈA year jˈɪɹ blood blˈʌd eye ˈI ear ˈɪɹ heart hˈɑɹt tooth tˈuθ fish fˈɪʃ dog dˈɔɡ path pˈæθ boat bˈOt thread θɹˈɛd old ˈOld new nˈu small smˈɔl great ɡɹˈAt long lˈɔŋ one wˈʌn two tˈu three θɹˈi not nˈɑt same sˈAm other ˈʌðəɹ who hˈu four fˈɔɹ five fˈIv six sˈɪks seven sˈɛvən eight ˈAt nine nˈIn ten tˈɛn eleven ɪlˈɛvən twelve twˈɛlv thirteen θɜɹtˈin fourteen fɔɹtˈin fifteen fɪftˈin sixteen sɪkstˈin seventeen sɛvəntˈin eighteen Atˈin nineteen nIntˈin twenty twˈɛnti thirty θˈɜɹti forty fˈɔɹti fifty fˈɪfti sixty sˈɪksti seventy sˈɛvənti eighty ˈAti ninety nˈInti I ˈI I\'m ˌIm my mI says sˈɛz said sˈɛd say sˈA for fəɹ we wi gave ɡˈAv the ðə a ə carried kˈæɹid it ɪt to tə and ænd stones stˈOnz changed ʧˈAnʤd its ɪts forgets fəɹɡˈɛts remembers ɹəmˈɛmbəɹz speaks spˈiks when wˌɛn you ju an ən inside ɪnsˈId always ˈɔlwAz same-river sˈAm never nˈɛvəɹ children ʧˈɪldɹən'.split(' ').reduce((all, w, i, list) => i % 2 ? all : { ...all, [w]: list[i + 1] }, {});
const ONES = ' one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const count = n => n < 20 ? [ONES[n]] : n % 10 ? [TENS[n / 10 | 0], ONES[n % 10]] : [TENS[n / 10]];
// If your own words have no such sound, you take the nearest one that they do have.
const NEAREST = { θ: 'θtsf', ð: 'ðdzv', v: 'vβfbw', z: 'zsʒ', ʃ: 'ʃsʧ', ʒ: 'ʒʃzs', ʧ: 'ʧʃt', ʤ: 'ʤʒʧd', h: 'hx', ŋ: 'ŋn', f: 'fpv', w: 'wvu', j: 'ji', p: 'pbf', b: 'bpvβ', t: 'tdθ', d: 'dtð', k: 'kɡx', ɡ: 'gkɣ', s: 'sʃz', m: 'mn', n: 'nm', l: 'lr', ɹ: 'rl' };
function english(sentence, w, words) {
  const own = new Set(words.join('')), hard = words.some(x => /^s[ptkmnl]/.test(x)), shut = words.filter(x => /[ptkbdg]$/.test(x)).length > 2;
  return sentence.map(word => {
    if (word[0] === '=') return word.slice(1);                       // already in her own words
    const stop = /[.,?!]$/.test(word) ? word.slice(-1) : '', plain = [...ENGLISH[stop ? word.slice(0, -1) : word]];
    let out = plain.map((c, i) => {
      if (NEAREST[c]) { const mine = [...NEAREST[c]].find(x => own.has(x)); return mine === undefined ? c === 'h' ? '' : c : consonant(mine, w, /[aeiouæɑɪʊʌɛɔəɜAIOW]/.test((plain[i + 1] || '') === 'ˈ' ? plain[i + 2] : plain[i + 1] || ''), /[aeiouæɑɪʊʌɛɔəɜAIOW]/.test(plain[i - 1] || '')); }
      switch (c) {
        case 'æ': return w.a < -ON ? 'æ' : w.a > ON ? 'ɑ' : 'a';
        case 'ɑ': return w.a > ON ? 'ɑ' : 'a';
        case 'ʌ': return w.swing > ON ? 'ʌ' : 'a';
        case 'ɪ': return w.i > ON || w.glide < -ON ? 'ɪ' : 'i';
        case 'ʊ': return w.glide < -ON ? 'ʊ' : 'u';
        case 'ɛ': return w.e < -ON ? 'e' : 'ɛ';
        case 'ɔ': return w.o < -ON ? 'o' : 'ɔ';
        case 'ə': return own.has('ə') || w.swing > ON ? 'ə' : 'e';
        case 'ɜ': return own.has('ø') ? 'ø' : own.has('ə') || w.swing > ON ? 'ɜ' : 'e';
        case 'A': return w.glide > -.2 ? 'A' : 'eː';
        case 'O': return w.glide > -.2 ? 'O' : 'oː';
        default: return c;
      }
    }).join('');
    if (!hard && own.has('e') && /^[sʂ][ptkʈmnɳl]/.test(out)) out = 'e' + out;      // "estone"
    if (!shut && /[ptkbdɡʈɖ]$/.test(out)) out += 'ə';                               // "goodə"
    return out + stop;
  }).join(' ');
}

function grow(world, run, only) {
  const cast = Cast.grow(world, run, only);
  return { ...cast, english: (p, sentence) => english(sentence, cast.habits(p.id), S.WORDS.map((_, m) => cast.says(p, m))) };
}

// ---------------------------------------------------------------- talking

const BOX = path.join(__dirname, '..', 'voicebox'), PYTHON = path.join(BOX, 'python', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
// Several at a time, each with its own share of the jobs. Gives back for every job { data, parts }: the samples,
// 24,000 a second and two bytes each, and where in them every sentence begins and ends.
async function talk(jobs, helpers = 3) {
  if (!fs.existsSync(PYTHON)) throw Error('The human voices need the folder voicebox next to this one. The README says what goes in it.');
  helpers = Math.min(helpers, jobs.length); os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);       // whatever else you are doing goes first
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-')), size = j => [...j.text].length * (j.keep ? .6 : 1) + 12, all = jobs.reduce((s, j) => s + size(j), 0), share = Array.from({ length: helpers }, () => []);
  let done = 0;
  for (const j of jobs) { share[Math.min(helpers - 1, Math.floor(done / all * helpers))].push(j); done += size(j); }
  const parts = await Promise.all(share.map((list, k) => list.length ? new Promise((ok, no) => {
    const file = path.join(dir, k + '.wav'), p = spawn(PYTHON, [path.join(__dirname, 'human.py'), file, '1'], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
    let said = '', where = '';
    p.stderr.on('data', d => said += d); p.stdout.on('data', d => where += d); p.on('error', no);
    p.on('close', code => { if (code) return no(Error(said.slice(-1500))); let at = 0; const data = fs.readFileSync(file).subarray(44); ok(JSON.parse(where).map(([n, parts]) => ({ data: data.subarray(at, at += n * 2), parts }))); });
    p.stdin.end(JSON.stringify(list));
  }) : []));
  fs.rmSync(dir, { recursive: true });
  return parts.flat();
}
function wav(file, data, rate = 24000) {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data.length, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(data.length, 40);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.concat([b, data]));
}
// The recordings that the page is made of, for whoever wants to try its voices without a page. Gives their names.
function tapes(Tape, folder = path.join(BOX, 'tape')) {
  const names = fs.readdirSync(folder).filter(f => /^[a-z]{2}_[a-z]+\.json$/.test(f)).map(f => f.slice(0, -5));
  for (const name of names) { const b = fs.readFileSync(path.join(folder, name + '.wav')).subarray(44); Tape.put(name, Float32Array.from({ length: b.length >> 1 }, (_, i) => b.readInt16LE(i * 2) / 32768), JSON.parse(fs.readFileSync(path.join(folder, name + '.json')))); }
  return names;
}
module.exports = { tapes, KOKORO, ENGLISH: Object.keys(ENGLISH), throats, manner, spell, english, count, habits, grow, talk, wav };

if (require.main === module) (async () => {
  const what = process.argv[2] || 'hello', dry = process.argv.includes('dry'), world = E.settle(S, 1), run = E.finish(E.talk(S, world, 1)), P = world.people, END = E.DEFAULTS.years, voices = grow(world, run), { says, spelt } = voices;
  const jobs = [], told = [], add = (p, year, text, more) => { jobs.push({ ...voices.voice(p, year), text, ...more }); return p; };
  const here = P.filter(p => p.dies > END && p.born + 5 <= END && voices.grew[p.id] === E.home(p, END)[1]), age = p => END - p.born, name = p => says(P[Math.max(0, p.mother)], p.named);
  const towns = new Map();
  for (const p of here) { const v = voices.grew[p.id]; if (!towns.has(v)) towns.set(v, []); towns.get(v).push(p); }
  const usualWays = new Map([...towns].map(([v, t]) => [v, Voice.WAYS.map(name => t.reduce((sum, p) => sum + voices.habits(p.id)[name], 0) / t.length)])), far = (u, v) => Math.hypot(...usualWays.get(u).map((x, k) => x - usualWays.get(v)[k]));
  // Villages as unlike each other as possible, and from each somebody of the sort we are looking for, with a throat we have not heard yet.
  const pick = (sorts, good = () => 0, out = []) => {
    const villages = out.map(p => voices.grew[p.id]), used = new Set(), first = v => voices.throats(v.id)[v.sex === 'm' && age(v) < 14 ? 'f' : v.sex][0];
    while (villages.length < Math.min(sorts.length + out.length, towns.size)) villages.push([...towns.keys()].filter(v => !villages.includes(v)).map(v => [v, villages.length ? Math.min(...villages.map(u => far(u, v))) : [...towns.keys()].reduce((sum, u) => sum + far(u, v), 0)]).sort((a, b) => b[1] - a[1])[0][0]);
    for (const [sex, a, b] of sorts) {
      const fits = villages.filter(v => !out.some(p => voices.grew[p.id] === v)).flatMap(v => towns.get(v)).filter(p => p.sex === sex).map(p => [p, good(p) - (used.has(first(p)) ? 5 : 0) - 9 * Math.max(0, a - age(p), age(p) - b)]).sort((x, y) => y[1] - x[1]);
      if (fits.length) { out.push(fits[0][0]); used.add(first(fits[0][0])); }
    }
    return out;
  };
  // A word that they say in another way than their mother did, and that you can hear.
  const NOUNS = [0, 2, 3, 4, 6, 11, 12, 13, 15, 16, 17, 18, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56];
  const apart = (a, b) => { let d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const e = [i]; for (let j = 1; j <= b.length; j++) e[j] = Math.min(d[j] + 1, e[j - 1] + 1, d[j - 1] + (a[i - 1] !== b[j - 1])); d = e; } return d[b.length]; };
  const bare = x => x.replace(/([iu])[jw]/g, '$1').replace(/[jw]([iu])/g, '$1'), nice = (a, b) => [0, 1, .9, .4][apart(bare(a), bare(b))] ?? .1;             // a slip of the ear, not another word
  const changed = p => { const w = voices.habits(p.id), m = P[p.mother]; return m ? NOUNS.map(k => [k, spell(says(m, k), w), spell(says(p, k), w), nice(says(m, k), says(p, k))]).filter(([, a, b]) => a !== b).sort((x, y) => y[3] - x[3])[0] : null; };
  if (what === 'hello') {
    const strongest = p => { const c = changed(p); return c ? c[3] : 0; };
    for (const p of pick([['f', 24, 45], ['m', 24, 45], ['f', 5, 9], ['m', 66, 90], ['f', 24, 50], ['m', 18, 50], ['f', 66, 95], ['m', 5, 9], ['m', 24, 50], ['f', 16, 30]], strongest)) {
      const c = changed(p), mother = P[p.mother], own = x => '=' + x, say = ["I'm", own(spell(name(p), voices.habits(p.id))) + '.', "I'm", ...count(age(p))]; say[say.length - 1] += '.';
      if (c) say.push('my', 'mother', mother.dies > END ? 'says' : 'said', own(c[1]) + ',', 'for', S.WORDS[c[0]].gloss + '.', 'I', 'say', own(c[2]) + '.');
      if (c && age(p) > 60) {                                          // and what do the children say?
        const forms = towns.get(voices.grew[p.id]).filter(q => age(q) < 13).map(q => says(q, c[0])), now = forms.sort((a, b) => forms.filter(x => x === b).length - forms.filter(x => x === a).length)[0];
        if (now && now !== says(p, c[0])) say.push('the', 'children', 'say', own(spell(now, voices.habits(p.id))) + '.');
      }
      add(p, END, voices.english(p, say) + ' ' + voices.line(p, S.POEM[0].words) + '.', { gap: .75 });
      told.push(`${name(p)}, ${age(p)}, ${p.sex === 'f' ? 'she' : 'he'}; village ${voices.grew[p.id]}; ${Object.keys(jobs[jobs.length - 1].manner)[0]} in ${Object.keys(jobs[jobs.length - 1].throat)[0]}; ${Math.round(jobs[jobs.length - 1].hz)} Hz${c ? `; ${S.WORDS[c[0]].gloss}: ${says(mother, c[0])} > ${says(p, c[0])}` : ''}\n      ${jobs[jobs.length - 1].text}`);
    }
  } else if (what === 'poem') {
    const child = p => here.find(q => q.mother === p.id && age(q) >= 5 && age(q) <= 8 && voices.grew[q.id] === voices.grew[p.id]), asks = here.find(p => p.sex === 'f' && age(p) < 40 && child(p));
    const [, old, carries, stones, forgets, remembers, same] = pick([['f', 66, 85], ['m', 25, 45], ['f', 30, 55], ['m', 50, 65], ['f', 18, 29], ['m', 68, 90]], undefined, [asks]), order = [old, carries, stones, forgets, remembers, asks, child(asks), same];
    S.POEM.forEach((l, i) => {
      const p = order[i], stop = l.en.slice(-1) === '?' ? '?' : '.', plain = l.en.toLowerCase().replace(/,$/, '.').split(' ');
      add(p, END, voices.line(p, l.words) + stop + ' ' + voices.english(p, plain), { gap: i === 4 || i === 6 ? .9 : .55 });
      told.push(`${name(p)}, ${age(p)}, ${p.sex === 'f' ? 'she' : 'he'}, village ${voices.grew[p.id]}: ${l.en}\n      ${jobs[jobs.length - 1].text}`);
    });
  } else if (what === 'mothers') {
    const river = S.WORDS.findIndex(w => w.gloss === 'river'), line = [];
    for (let id = P.filter(p => p.sex === 'f' && p.mother >= 0 && p.dies > END && p.born + 5 <= END).reduce((a, b) => b.born > a.born ? b : a).id; id >= 0; id = P[id].mother) line.unshift(P[id]);
    // As her daughter heard it at five. Said four times over, because one word alone is too little to get going; you hear the second.
    line.forEach((p, i) => { const word = spelt(p, river), year = Math.min(p.dies - 1, line[i + 1] ? line[i + 1].born + 5 : END); add(p, year, Array(4).fill(word).join('. ') + '.', { keep: [1], gap: .16 }); told.push(`${name(p)}, ${year - p.born}: ${says(p, river)}`); });
  } else throw Error('hello, poem or mothers?');
  if (process.argv.includes('jobs')) return console.log(JSON.stringify(jobs));       // exactly what human.py gets
  if (dry) return console.log(told.join('\n'));
  const began = Date.now(), said = await talk(jobs), data = Buffer.concat(said.map(x => x.data)), file = path.join(__dirname, 'human', what + '.wav'), clock = t => `${t / 60 | 0}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  wav(file, data); said.reduce((at, x, i) => (console.log(clock(at / 48000), told[i]), at + x.data.length), 0);
  console.log(`human/${what}.wav: ${(data.length / 48000).toFixed(0)} seconds, made in ${((Date.now() - began) / 1000).toFixed(0)}`);
})();
