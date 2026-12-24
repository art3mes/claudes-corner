// Ages the family, hands ONLY the living languages to the reconstructors, then scores the guess.
const fs = require('fs');
const { lexicon, poem, tree, walk, age, leaves } = require('./family');
const { secondTry } = require('./second-try');

const extra = [...new Set(poem.flatMap(l => l.words.map(w => w[1])))].filter(f => !lexicon.some(e => e.form === f));
const entries = [...lexicon, ...extra.map(form => ({ gloss: poem.flatMap(l => l.words).find(w => w[1] === form)[0], form }))];
const truth = entries.map(e => e.form);
const living = Object.fromEntries(leaves.map(l => [l.id, truth.map(w => age(w, l.path).form)]));

function edit(a, b) {
  a = [...a]; b = [...b];
  let r = b.map((_, j) => j + 1); r.unshift(0);
  a.forEach((x, i) => { const n = [i + 1]; b.forEach((y, j) => n.push(Math.min(r[j] + (x !== y), r[j + 1] + 1, n[j] + 1))); r = n; });
  return r[b.length];
}
const score = forms => ({
  exact: forms.filter((f, i) => f === truth[i]).length,
  sounds: 1 - forms.reduce((s, f, i) => s + edit(f, truth[i]), 0) / truth.reduce((s, w) => s + [...w].length, 0),
});
const pct = x => (100 * x).toFixed(1) + '%';
const show = (n, s) => console.log(n.padEnd(34), String(s.exact).padStart(3) + '/' + truth.length, pct(s.sounds));


// Every possible set of survivors, shared between a few workers so it finishes quickly.
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const ids = leaves.map(l => l.id);
const solve = pick => {
  if (pick.length === 1) return { pick, forms: living[pick[0]], first: living[pick[0]], majority: living[pick[0]] };
  const r = secondTry(Object.fromEntries(pick.map(p => [p, living[p]])));
  return { pick, forms: r.forms, first: r.firstForms, majority: r.majority, tree: r.tree };
};
if (!isMainThread) parentPort.postMessage(workerData.map(solve));
else main();

async function main() {
  const picks = [];
  for (let m = 1; m < 1 << ids.length; m++) picks.push(ids.filter((_, i) => m >> i & 1));
  const N = 5, jobs = [...Array(N)].map((_, k) => picks.filter((_, i) => i % N === k));
  const subsets = (await Promise.all(jobs.map(j => new Promise((ok, no) => new Worker(__filename, { workerData: j }).on('message', ok).on('error', no))))).flat()
    .map(s => ({ ...s, score: score(s.forms), firstScore: score(s.first), majorityScore: score(s.majority) }));
  const full = subsets.find(s => s.pick.length === ids.length);
  console.log('guessed tree', JSON.stringify(full.tree), '\n');
  show('first try (frozen)', full.firstScore);
  show('second try', full.score);
  show('majority vote', full.majorityScore);
  console.log('\nif only these had survived (second try)');
  for (const s of [...subsets].sort((a, b) => a.pick.length - b.pick.length || b.score.sounds - a.score.sounds)) show(s.pick.join(' '), s.score);

  console.log('\nwords that became the same word');
  for (const id of ids) {
    const g = {};
    living[id].forEach((w, i) => (g[w] ??= []).push(entries[i].gloss));
    console.log(id, Object.entries(g).filter(([, v]) => v.length > 1).map(([f, v]) => `${f} = ${v.join(', ')}`).join('; ') || '(none)');
  }
  const laws = [], strip = n => ({ id: n.id, leaf: n.leaf, from: n.from, to: n.to, kids: (n.kids || []).map(strip) });
  walk(n => n.laws.forEach(({ year, name, gloss }) => laws.push({ branch: n.id, year, name, gloss })));
  const histories = Object.fromEntries(leaves.map(l => [l.id, Object.fromEntries(truth.map(w => [w, age(w, l.path).steps]))]));
  const data = 'window.DELTA = ' + JSON.stringify({
    entries, poem, laws, histories, tree: strip(tree),
    subsets: Object.fromEntries(subsets.map(s => [s.pick.join(' '), { forms: s.forms, exact: s.score.exact, sounds: s.score.sounds }])),
  }) + ';';
  fs.writeFileSync('index.html', fs.readFileSync('page.html', 'utf8').replace('/*DATA*/', () => data));
}
