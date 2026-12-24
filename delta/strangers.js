// Tests all methods on random language families nobody designed. Usage: node strangers.js <seedStart> <count>
const { reconstruct } = require('./reconstruct'), { secondTry } = require('./second-try');
const [start, count] = process.argv.slice(2).map(Number);
const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
const V = '[aeiouəøy]', C = '[^aeiouəøy]', un = `(?<=${V}.*)`;
const m = (f, t) => s => [...t][[...f].indexOf(s)];
const r = (re, to) => { const x = new RegExp(re, 'gu'); return w => w.replace(x, to); };
const POOL = [
  r('h', ''), r('[ptkbdg]', m('ptkbdg', 'fθxptk')), r(`(?<=${V})[ptkbdg](?=${V})`, m('ptkbdg', 'bdgβðɣ')),
  r('[bdg]', m('bdg', 'ptk')), r('^[ptk]', m('ptk', 'fθx')), r(`(?<=${V})[bdg](?=${V})`, m('bdg', 'βðɣ')),
  r('[kg](?=[iey])', m('kg', 'ʧʤ')), r('t(?=i)', 'ʧ'), r('[ʧʤ]', m('ʧʤ', 'ʃʒ')), r('θ', 's'), r('ð', 'r'), r('ɣ', ''), r('x', 'h'),
  r('w', 'v'), r('β', 'v'), r('^j', 'ʒ'), r(`(?<=${V})s(?=${V})`, 'z'), r('s$', 'h'), r('[bdg]$', m('bdg', 'ptk')),
  r(`${un}${V}$`, 'ə'), r(`${un}ə$`, ''), r(`${un}[eo]`, m('eo', 'iu')), r(`${un}[iu]$`, m('iu', 'eo')), r(`[aou](?=${C}+[ij])`, m('aou', 'eøy')),
  r('[øy]', m('øy', 'ei')), r('ə', 'a'), r(`${un}[ptk]$`, ''), r(`(?<=${V})l(?!${V})`, 'w'), r('n(?=[kg])', 'ŋ'), r('m$', 'n'), r('o', 'u'), r('e', 'i'),
];
const edit = (a, b) => { a = [...a]; b = [...b]; let p = [0, ...b.map((_, j) => j + 1)];
  a.forEach((x, i) => { const n = [i + 1]; b.forEach((y, j) => n.push(Math.min(p[j] + (x !== y), p[j + 1] + 1, n[j] + 1))); p = n; }); return p[b.length]; };

for (let seed = start; seed < start + count; seed++) {
  const R = rng(seed), any = a => a[Math.floor(R() * a.length)];
  const words = new Set();
  while (words.size < 78) words.add(any('ptkbdgmnslrwjh') + any('aeiou') + (R() < .4 ? any('lrnsm') : '') + any('ptkbdgmnslr') + any('aeiou') + (R() < .4 ? any('tkslnr') : ''));
  const truth = [...words];
  let langs = [truth];
  const live = (l, n) => { for (let i = 0; i < n; i++) l = l.map(any(POOL)); return l; };
  langs = [live(truth, 1)];
  while (langs.length < 5) { const [l] = langs.splice(Math.floor(R() * langs.length), 1); langs.push(live(l, 2), live(l, 2)); }
  const living = Object.fromEntries(langs.map((l, i) => ['L' + i, live(l, 2)]));
  const len = truth.join('').length;
  const score = f => [f.filter((w, i) => w === truth[i]).length, 1 - f.reduce((s, w, i) => s + edit(w, truth[i]), 0) / len];
  const a = reconstruct(living), b = secondTry(living);
  const solo = Object.values(living).map(score);
  console.log(JSON.stringify({ seed, first: score(a.forms), second: score(b.forms), majority: score(a.majority),
    luckiest: solo.reduce((x, y) => y[1] > x[1] ? y : x), typical: [0, 1].map(k => solo.reduce((s, x) => s + x[k], 0) / solo.length) }));
}
