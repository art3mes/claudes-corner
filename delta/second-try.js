// Second attempt, written AFTER seeing the first one fail on this family.
//
// The first attempt judged every column of sounds alone, so it happily rebuilt old t and
// old d both as t. But the daughters still tell those words apart, and sound laws are
// blind: they cannot split one sound in two when its surroundings are the same. So two
// different patterns found in the same surroundings must come from different sounds.
//
// It reuses the frozen file's tree, alignments and costs, and adds only that rule.
const { reconstruct, cost } = require('./reconstruct');
const GAP = '-', VOWELS = 'aeiouøyə';
const SOUNDS = [...'pbtdkgfvβθðszʃʒxɣhʧʤmnŋlrwj', ...VOWELS, GAP];
const MERGER = 1.5;   // price per word of claiming a merger was undone; set once, not tuned

function secondTry(langs) {
  const first = reconstruct(langs);
  if (Object.keys(langs).length < 2) return { ...first, firstForms: first.forms };
  const patterns = new Map();
  const words = first.alignments.map(({ order, rows }) => {
    const grid = rows.map(r => [...r]);
    const cols = grid[0].map((_, i) => grid.map(r => r[i]));
    const kind = c => !c ? '#' : c.some(s => 'iejyø'.includes(s)) ? 'front' : c.some(s => VOWELS.includes(s)) ? 'vowel' : 'cons';
    return cols.map((c, i) => {
      const key = c.join('');
      if (!patterns.has(key)) patterns.set(key, { key, seen: Object.fromEntries(order.map((n, k) => [n, c[k]])), envs: new Map(), n: 0 });
      const p = patterns.get(key), env = kind(cols[i - 1]) + '_' + kind(cols[i + 1]);
      p.n++; p.envs.set(env, (p.envs.get(env) || 0) + 1);
      return key;
    });
  });
  const list = [...patterns.values()];
  for (const p of list) {
    const up = node => typeof node === 'string'
      ? SOUNDS.map(s => s === p.seen[node] ? 0 : Infinity)
      : node.map(up).reduce((sum, kid) => sum.map((t, i) => t + Math.min(...SOUNDS.map((r, j) => kid[j] + cost(SOUNDS[i], r)))), SOUNDS.map(() => 0));
    p.price = up(first.tree);
  }
  const clash = list.map(p => list.map(q => {
    if (p === q) return 0;
    let n = 0;
    for (const [e, k] of p.envs) n += Math.min(k, q.envs.get(e) || 0);
    return n * MERGER;
  }));
  const best = p => p.price.indexOf(Math.min(...p.price));
  const gap = SOUNDS.length - 1;
  const state = list.map(best);
  const order = list.map((_, i) => i).sort((a, b) => list[b].n - list[a].n);
  const local = (i, s) => list[i].n * list[i].price[s] + (s === gap ? 0 : state.reduce((t, r, j) => t + (r === s ? clash[i][j] : 0), 0));
  for (let round = 0, moved = true; moved && round < 100; round++) {
    moved = false;
    for (const i of order) {                              // move one pattern at a time
      const now = local(i, state[i]);
      let pick = state[i], low = now - 1e-9;
      for (let s = 0; s < SOUNDS.length; s++) { const v = local(i, s); if (v < low) { low = v; pick = s; } }
      if (pick !== state[i]) { state[i] = pick; moved = true; }
    }
  }
  const answer = new Map(list.map((p, i) => [p.key, SOUNDS[state[i]]]));
  return { ...first, firstForms: first.forms, forms: words.map(w => w.map(k => answer.get(k)).filter(s => s !== GAP).join('')) };
}
module.exports = { secondTry };
