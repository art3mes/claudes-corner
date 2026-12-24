// Can anyone understand them? I can't hear, so Windows listens: it has to pick each word from
// a list of 77. The words come from another river, and I had never heard of them while I worked
// on the voices.
//   node ears.js          my own voices from voice.js (a quarter of a minute)
//   node ears.js human    the human ones from human.js (five minutes, needs ../voicebox)
//   node ears.js page     the same people as they sound in the page, joined from recordings (half a minute, needs ../voicebox/tape)
// Needs Windows with English speech recognition.
const fs = require('fs'), os = require('os'), path = require('path'), { execFile } = require('child_process');
const Voice = require('./voice.js'), Accent = require('./accent.js'), Human = require('./human.js'), Tape = require('./tape.js'), E = require('./engine.js'), S = require('./setting.js'), WORDS = require('./ears.json').map((say, i) => ({ label: 'w' + String(i).padStart(2, '0'), say }));

// How an American dictionary would write each sound.
const PHONE = { p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'g', f: 'f', v: 'v', θ: 'th', ð: 'dh', s: 's', z: 'z', ʃ: 'sh', ʒ: 'zh', h: 'h', ʧ: 'ch', ʤ: 'jh', m: 'm', n: 'n', ŋ: 'ng', l: 'l', r: 'r', w: 'w', j: 'y', a: ['aa', 'ah'], e: ['eh', 'ey'], i: ['iy'], o: ['ow', 'ao'], u: ['uw'], ə: ['ax'] };
const ways = w => { const beat = [...w].findIndex(c => 'aeiouə'.includes(c)); let out = ['']; [...w].forEach((c, i) => out = out.flatMap(o => [].concat(PHONE[c]).map(x => (o + ' ' + x + (i === beat ? ' 1' : '')).trim()))); return out; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ears-')), list = path.join(dir, 'words.txt');
fs.writeFileSync(list, WORDS.map(w => [w.label, ...ways(w.say)].join('\t')).join('\r\n'));
const windows = (...args) => new Promise((ok, no) => execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'ears.ps1'), ...args, '-Words', list], (e, out) => e ? no(e) : ok(out)));
const world = E.settle(S, 1), run = E.finish(E.talk(S, world, 1)), END = E.DEFAULTS.years, grown = world.people.filter(p => p.dies > END && END - p.born > 17 && END - p.born < 60), stranger = i => grown[(i * 37 + 11) % grown.length];

// Each gives a list of [name, for every word its samples and how many there are in a second].
function mine() {
  const accent = Accent.grow(world, run, Voice), man = Voice.of({ id: 7, sex: 'm', born: 0 }, 30), woman = Voice.of({ id: 8, sex: 'f', born: 0 }, 30), girl = Voice.of({ id: 9, sex: 'f', born: 0 }, 6);       // these three talk as they did in the boats
  const who = { 'my man': () => man, 'my woman': () => woman, 'my six-year-old': () => girl, '77 strangers': i => accent.voice(stranger(i), END) }, all = Object.entries(who).map(([name, voice]) => [name, WORDS.map((w, i) => Voice.speak([[w.say]], voice(i)))]);
  return [...all, ['my man, backwards', all[0][1].map(x => x.slice().reverse())]].map(([name, words]) => [name, words, Voice.RATE]);
}
async function human(joined) {
  const voices = Human.grow(world, run, joined && Human.tapes(Tape, process.env.TAPE)), boats = world.people.filter(p => p.mother < 0), plain = Voice.WAYS.map(() => 0), EACH = 11, jobs = [], names = [];
  const add = (name, person, year, accent) => { for (let i = 0; i < WORDS.length; i += EACH) { const p = person(i / EACH), w = accent ? voices.habits(p.id) : Human.habits(plain); jobs.push({ ...voices.voice(p, year(p)), ...accent ? {} : { manner: { af_heart: 1 }, late: 0, end: 0, drawl: 0, swing: 0 }, pace: .8, text: WORDS.slice(i, i + EACH).map(x => Human.spell(x.say, w) + '.').join(' ') }); names.push(name); } };
  const man = boats.find(p => p.sex === 'm'), woman = boats.find(p => p.sex === 'f');
  add('a man', () => man, p => p.born + 30); add('a woman', () => woman, p => p.born + 30); add('seven six-year-olds', i => boats.filter(p => p.sex === 'f')[i], p => p.born + 6); add('seven strangers', stranger, () => END, true);
  const all = new Map(), said = joined ? [] : await Human.talk(jobs);
  if (joined) jobs.forEach((j, k) => { if (!all.has(names[k])) all.set(names[k], []); for (const word of j.text.split(' ')) all.get(names[k]).push(Tape.speak([{ words: [word.slice(0, -1)] }], j, k)); });
  said.forEach(({ data, parts }, k) => { if (!all.has(names[k])) all.set(names[k], []); for (const [a, b] of parts) all.get(names[k]).push(Float32Array.from({ length: b - a }, (_, i) => data.readInt16LE((a + i) * 2) / 32768)); });
  return [...all, ['the man, backwards', all.get('a man').map(x => x.slice().reverse())]].map(([name, words]) => [name, words, 24000]);
}

(async () => {
  const voices = await (['human', 'page'].includes(process.argv[2]) ? human(process.argv[2] === 'page') : mine());
  for (const [name, words, rate] of voices) {
    fs.mkdirSync(path.join(dir, name));
    words.forEach((x, i) => { const quiet = Math.round(rate * .6), y = Buffer.alloc((x.length + 2 * quiet) * 2); x.forEach((v, k) => y.writeInt16LE(Math.round(v * .4 * 32767), (quiet + k) * 2)); Human.wav(path.join(dir, name, WORDS[i].label + '.wav'), y, rate); });
  }
  await windows('-Say', '-Dir', dir);
  const names = ['David', 'Zira', ...voices.map(v => v[0])], heard = [];
  for (let i = 0; i < names.length; i += 4) heard.push(...await Promise.all(names.slice(i, i + 4).map(n => windows('-Dir', path.join(dir, n)))));
  heard.forEach((out, i) => { const rows = out.trim().split(/\r?\n/).map(l => l.split('\t')), wrong = rows.filter(r => r[0] !== r[1]).map(([a, b]) => WORDS[+a.slice(1)].say + '>' + (b === '-' ? 'nothing' : WORDS[+b.slice(1)].say)); console.log(`${names[i].padEnd(20)}${rows.length - wrong.length} of ${rows.length}${process.argv.includes('why') ? '   ' + wrong.join(' ') : ''}`); });
  fs.rmSync(dir, { recursive: true });
})();
