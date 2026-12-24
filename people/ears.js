// Can anyone understand them? I can't hear, so Windows listens: it has to pick each word from
// a list of 77. The words are from the year 2000 and I never tuned the voice on them.
//   node ears.js          (needs Windows with English speech recognition)
const fs = require('fs'), os = require('os'), path = require('path'), { execFile } = require('child_process'), { wav } = require('./say.js');
const Voice = require('./voice.js'), WORDS = require('./ears.json').map((say, i) => ({ label: 'w' + String(i).padStart(2, '0'), say }));

// How an American dictionary would write each sound.
const PHONE = { p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'g', f: 'f', v: 'v', θ: 'th', ð: 'dh', s: 's', z: 'z', ʃ: 'sh', ʒ: 'zh', h: 'h', ʧ: 'ch', ʤ: 'jh', m: 'm', n: 'n', ŋ: 'ng', l: 'l', r: 'r', w: 'w', j: 'y', a: ['aa', 'ah'], e: ['eh', 'ey'], i: ['iy'], o: ['ow', 'ao'], u: ['uw'], ə: ['ax'] };
const ways = w => { const beat = [...w].findIndex(c => 'aeiouə'.includes(c)); let out = ['']; [...w].forEach((c, i) => out = out.flatMap(o => [].concat(PHONE[c]).map(x => (o + ' ' + x + (i === beat ? ' 1' : '')).trim()))); return out; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ears-')), list = path.join(dir, 'words.txt');
fs.writeFileSync(list, WORDS.map(w => [w.label, ...ways(w.say)].join('\t')).join('\r\n'));
const windows = (...args) => new Promise((ok, no) => execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'ears.ps1'), ...args, '-Words', list], (e, out) => e ? no(e) : ok(out)));
const man = Voice.of({ id: 7, sex: 'm', born: 0 }, 30), quiet = Math.round(Voice.RATE * .6);
const mine = { 'my man': man, 'my woman': Voice.of({ id: 8, sex: 'f', born: 0 }, 30), 'my six-year-old': Voice.of({ id: 9, sex: 'f', born: 0 }, 6), 'my man, backwards': man };
for (const [name, who] of Object.entries(mine)) {
  fs.mkdirSync(path.join(dir, name));
  for (const w of WORDS) { let x = Voice.speak([[w.say]], who); if (name.endsWith('backwards')) x = x.slice().reverse(); const y = new Float32Array(x.length + 2 * quiet); y.set(x, quiet); wav(path.join(dir, name, w.label + '.wav'), y, .4); }
}
(async () => {
  await windows('-Say', '-Dir', dir);
  const names = ['David', 'Zira', ...Object.keys(mine)];
  const heard = await Promise.all(names.map(n => windows('-Dir', path.join(dir, n))));
  heard.forEach((out, i) => { const rows = out.trim().split(/\r?\n/).map(l => l.split('\t')); console.log(`${names[i].padEnd(20)}${rows.filter(r => r[0] === r[1]).length} of ${rows.length}`); });
  fs.rmSync(dir, { recursive: true });
})();
