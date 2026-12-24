// Blind reconstruction of a dead ancestor from its living descendants.
//
// Input:  { language: [word, word, ...] }, the same meanings in the same order.
// Output: a guessed ancestral form for each meaning, plus the guessed family tree.
//
// This file never sees the ancestor, the sound laws or the true tree. The only
// outside knowledge is COST, general beliefs about which changes are common in
// real languages (k > ch is common, ch > k is rare). It was written and hashed
// before the sound laws existed; see FROZEN.txt.

const GAP = '-';

// place 0 lips .. 6 glottis; manner 0 stop, 1 affricate, 2 fricative, 3 nasal, 4 liquid, 5 glide
const C = {
  p:[0,0,0], b:[0,0,1], t:[2,0,0], d:[2,0,1], k:[5,0,0], g:[5,0,1],
  f:[0,2,0], v:[0,2,1], β:[0,2,1], θ:[1,2,0], ð:[1,2,1], s:[2,2,0], z:[2,2,1],
  ʃ:[3,2,0], ʒ:[3,2,1], x:[5,2,0], ɣ:[5,2,1], h:[6,2,0],
  ʧ:[3,1,0], ʤ:[3,1,1], m:[0,3,1], n:[2,3,1], ŋ:[5,3,1],
  l:[2,4,1], r:[2,4,1.5], w:[0,5,1], j:[4,5,1],
};
// height 0 low .. 2 high; backness 0 front .. 2 back; rounding
const V = {
  a:[0,1,0], e:[1,0,0], i:[2,0,0], o:[1,2,1], u:[2,2,1],
  ø:[1,0,1], y:[2,0,1], ə:[1,1,0],
};
const SEGMENTS = [...Object.keys(C), ...Object.keys(V)];
const isV = s => s in V;

// How different two sounds are, with no direction to it. Used for lining words up.
function distance(a, b) {
  if (a === b) return 0;
  if (a === GAP || b === GAP) return 1;
  if (isV(a) !== isV(b)) return 3;
  if (isV(a)) {
    const [h1, b1, r1] = V[a], [h2, b2, r2] = V[b];
    return 0.3 + 0.3 * Math.abs(h1 - h2) + 0.25 * Math.abs(b1 - b2) + 0.15 * Math.abs(r1 - r2);
  }
  const [p1, m1, v1] = C[a], [p2, m2, v2] = C[b];
  return 0.3 + 0.18 * Math.abs(p1 - p2) + (m1 === m2 ? 0 : 0.35) + 0.2 * Math.abs(v1 - v2);
}

// How surprising it is for `from` to become `to` over time.
function cost(from, to) {
  if (from === to) return 0;
  if (from === GAP) return 2.5;                    // sounds rarely appear from nothing
  if (to === GAP) {                                // but they vanish all the time
    if ('hɣəʔj'.includes(from)) return 0.6;
    return isV(from) ? 1.0 : 1.3;
  }
  let c = distance(from, to);
  if (isV(from) && isV(to)) {
    if (to === 'ə') return 0.6;                    // vowels blur
    if (from === 'ə') return c + 0.8;              // and seldom unblur
    if ('øy'.includes(from) && 'ou'.includes(to)) return c + 0.8;
    return c;
  }
  if (isV(from) || isV(to)) return c;
  const [, m1, v1] = C[from], [, m2, v2] = C[to];
  if (m1 === 0 && m2 === 2) c -= 0.2;              // stops soften to fricatives
  if (m1 === 2 && m2 === 0) c += 0.7;              // fricatives rarely harden
  if ('kgtd'.includes(from) && 'ʧʤʃʒ'.includes(to)) c = 0.6;
  if ('ʧʤʃʒ'.includes(from) && 'kgtd'.includes(to)) c += 1.2;
  if (from === 's' && to === 'h') c = 0.5;
  if (from === 'h' && to !== 'h') c += 1.2;
  if (m1 === 0 && m2 === 0 && v1 < v2) c -= 0.1;
  return Math.max(c, 0.25);
}

function align(A, B) {                             // A, B: arrays of columns (arrays of segments)
  const col = (x, y) => {
    let s = 0, n = 0;
    for (const p of x) for (const q of y) { s += distance(p, q); n++; }
    return s / n;
  };
  const gapA = Array(A[0]?.length ?? 1).fill(GAP), gapB = Array(B[0]?.length ?? 1).fill(GAP);
  const D = [...Array(A.length + 1)].map(() => Array(B.length + 1).fill(0));
  for (let i = 1; i <= A.length; i++) D[i][0] = D[i-1][0] + col(A[i-1], gapB);
  for (let j = 1; j <= B.length; j++) D[0][j] = D[0][j-1] + col(gapA, B[j-1]);
  for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++)
    D[i][j] = Math.min(D[i-1][j-1] + col(A[i-1], B[j-1]),
                       D[i-1][j] + col(A[i-1], gapB), D[i][j-1] + col(gapA, B[j-1]));
  const out = [];
  let i = A.length, j = B.length;
  const eq = (x, y) => Math.abs(x - y) < 1e-9;
  while (i || j) {
    if (i && j && eq(D[i][j], D[i-1][j-1] + col(A[i-1], B[j-1]))) out.push([...A[--i], ...B[--j]]);
    else if (i && eq(D[i][j], D[i-1][j] + col(A[i-1], gapB))) out.push([...A[--i], ...gapB]);
    else out.push([...gapA, ...B[--j]]);
  }
  return { cols: out.reverse(), score: D[A.length][B.length] };
}
const cols = w => [...w].map(s => [s]);

// Average-linkage clustering: the two most similar languages are sisters, and so on up.
function guessTree(langs) {
  const names = Object.keys(langs);
  const d = {};
  for (const a of names) for (const b of names) {
    let s = 0;
    langs[a].forEach((w, i) => {
      s += align(cols(w), cols(langs[b][i])).score / Math.max([...w].length, [...langs[b][i]].length);
    });
    d[a + '|' + b] = s / langs[a].length;
  }
  let nodes = names.map(n => ({ tree: n, leaves: [n] }));
  while (nodes.length > 1) {
    let best = [Infinity];
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      let s = 0;
      for (const a of nodes[i].leaves) for (const b of nodes[j].leaves) s += d[a + '|' + b];
      s /= nodes[i].leaves.length * nodes[j].leaves.length;
      if (s < best[0]) best = [s, i, j];
    }
    const [, i, j] = best, x = nodes[i], y = nodes[j];
    nodes = nodes.filter((_, k) => k !== i && k !== j);
    nodes.push({ tree: [x.tree, y.tree], leaves: [...x.leaves, ...y.leaves] });
  }
  return nodes[0];
}

// Least-surprising ancestor of one column of sounds, given the tree (Sankoff's algorithm).
function ancestor(tree, observed, freq) {
  const states = [...SEGMENTS, GAP];
  const up = node => {
    if (typeof node === 'string') return Object.fromEntries(states.map(s => [s, s === observed[node] ? 0 : Infinity]));
    const kids = node.map(up);
    return Object.fromEntries(states.map(s =>
      [s, kids.reduce((t, k) => t + Math.min(...states.map(r => k[r] + cost(s, r))), 0)]));
  };
  const total = up(tree);
  return states.reduce((a, b) => {
    const diff = total[b] - total[a];
    if (Math.abs(diff) > 1e-9) return diff < 0 ? b : a;
    return (freq[b] || 0) > (freq[a] || 0) ? b : a;
  });
}

function reconstruct(langs) {
  const names = Object.keys(langs);
  const { tree } = guessTree(langs);
  const freq = {};
  for (const n of names) for (const w of langs[n]) for (const s of w) freq[s] = (freq[s] || 0) + 1;
  const forms = [], majority = [], alignments = [];
  for (let i = 0; i < langs[names[0]].length; i++) {
    const build = node => typeof node === 'string'
      ? { cols: cols(langs[node][i]), order: [node] }
      : (() => { const [a, b] = node.map(build); return { cols: align(a.cols, b.cols).cols, order: [...a.order, ...b.order] }; })();
    const { cols: columns, order } = build(tree);
    let word = '', vote = '';
    for (const c of columns) {
      const seen = Object.fromEntries(order.map((n, k) => [n, c[k]]));
      const s = ancestor(tree, seen, freq);
      if (s !== GAP) word += s;
      const count = {};
      for (const x of c) count[x] = (count[x] || 0) + 1;
      const m = Object.keys(count).sort((a, b) => count[b] - count[a] || (freq[b] || 0) - (freq[a] || 0))[0];
      if (m !== GAP) vote += m;
    }
    forms.push(word); majority.push(vote);
    alignments.push({ order, rows: order.map((_, k) => columns.map(c => c[k]).join('')) });
  }
  return { tree, forms, majority, alignments };
}

module.exports = { reconstruct, guessTree, distance, cost };
