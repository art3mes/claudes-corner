// Ways of looking at a finished world. Nothing here feeds back into it.
const E = require('./engine.js');

const talksAt = (p, year) => p.born + 5 < year && p.dies > year;   // old enough to have learned, still alive
function roster(world, year) {
  const towns = world.far.map(() => []);
  for (const p of world.people) if (talksAt(p, year)) towns[E.home(p, year)[1]].push(p.id);
  return towns;
}

// How a village says each word: whatever most of its people say.
function tongue(result, folk) {
  const out = [];
  for (let m = 0; m < result.M; m++) {
    const n = new Map();
    for (const p of folk) {
      const s = result.sayings[result.says[p * result.M + m]], e = n.get(s.form) || { n: 0, saying: s };
      e.n++; n.set(s.form, e);
    }
    const best = [...n.values()].sort((a, b) => b.n - a.n || a.saying.id - b.saying.id)[0];
    out.push({ saying: best.saying, form: E.written(best.saying), share: best.n / folk.length });
  }
  return out;
}

function edit(a, b) {
  let r = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 0; i < a.length; i++) {
    const n = [i + 1];
    for (let j = 0; j < b.length; j++) n.push(Math.min(r[j] + (a[i] !== b[j]), r[j + 1] + 1, n[j] + 1));
    r = n;
  }
  return r[b.length];
}
const apart = (x, y) => x.reduce((s, w, m) => s + edit(w.form, y[m].form) / Math.max(w.form.length, y[m].form.length), 0) / x.length;

// If a sound changed in one word, did it change the same way in the other words that had it
// in the same position? 1 means always (a sound law). Words replaced by new ones don't count.
function lawfulness(setting, tongueNow) {
  const groups = new Map();
  setting.WORDS.forEach((w, m) => {
    const { saying, form } = tongueNow[m];
    if (!saying.track.some(k => k >= 0)) return;
    [...w.form].forEach((c, i) => {
      const key = c + E.place(w.form, i), at = saying.track.indexOf(i);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ word: m, from: c, to: at < 0 ? '' : form[at] });
    });
  });
  let same = 0, moved = 0, changed = 0, all = 0;
  const laws = [];
  for (const [key, list] of groups) {
    for (const x of list) { all++; if (x.to !== x.from) changed++; }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a.to === a.from && b.to === b.from) continue;
      moved += 2 / (list.length - 1) / 2;
      if (a.to === b.to) same += 2 / (list.length - 1) / 2;
    }
    const n = {};
    for (const x of list) n[x.to] = (n[x.to] || 0) + 1;
    const [to, most] = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
    if (to !== list[0].from && list.length > 2) laws.push({ key, to, most, of: list.length });
  }
  return { law: moved ? same / moved : NaN, changed: changed / all, laws };
}

function correlate(x, y) {
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length, mx = mean(x), my = mean(y);
  let a = 0, b = 0, c = 0;
  x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; c += (y[i] - my) ** 2; });
  return a / Math.sqrt(b * c);
}

// Do villages that are close by river also talk alike?
function mapFit(world, tongues) {
  const x = [], y = [];
  for (let a = 0; a < tongues.length; a++) for (let b = a + 1; b < tongues.length; b++)
    if (tongues[a] && tongues[b]) { x.push(world.far[a][b]); y.push(apart(tongues[a], tongues[b])); }
  return { fit: correlate(x, y), gap: y.reduce((s, v) => s + v, 0) / y.length, x, y };
}

module.exports = { roster, tongue, edit, apart, lawfulness, mapFit, correlate, talksAt };
