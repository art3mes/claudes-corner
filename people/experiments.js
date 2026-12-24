// Questions for the river. `node experiments.js` asks all of them, four at a time, and
// writes every answer to answers.jsonl. `node experiments.js report` sums them up.
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const E = require('./engine.js'), S = require('./setting.js'), Q = require('./measure.js');
const OUT = path.join(__dirname, 'answers.jsonl');
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

function live(seed, opt = {}) {
  const world = E.settle(S, seed, opt), run = E.finish(E.talk(S, world, seed, opt)), year = run.options.years;
  const folk = Q.roster(world, year), tongues = folk.map(f => f.length > 4 ? Q.tongue(run, f) : null);
  return { world, run, year, folk, tongues, here: tongues.filter(Boolean) };
}

// How long ago did two villages last hold the same people? Follow each one's founders back.
function parting(world, year) {
  const back = v => {
    const line = [];
    for (let at = v, t = year; at >= 0;) {
      const f = world.foundings.filter(f => f.village === at && f.year <= t).pop();
      line.push({ at, from: f.year, to: t });
      at = f.from; t = f.year;
    }
    return line;
  };
  const lines = world.far.map((_, v) => back(v));
  return (a, b) => {
    let last = 0;
    for (const x of lines[a]) for (const y of lines[b]) if (x.at === y.at) last = Math.max(last, Math.min(x.to, y.to));
    return year - last;
  };
}

const AFTER = [50, 100, 200, 400, 700, 1000];       // years after the mistake

const ask = {
  // Do sound laws appear, and what do they need?
  laws({ seed, side, familiar }) {
    const { here } = live(seed, { side, familiar }), l = here.map(t => Q.lawfulness(S, t));
    const vowels = here.map(t => { const n = {}; for (const { form } of t) for (const c of form) if (E.isV(c)) n[c] = (n[c] || 0) + 1; const all = Object.values(n); return Math.max(...all) / all.reduce((a, b) => a + b); });
    return { law: mean(l.map(x => x.law)), changed: mean(l.map(x => x.changed)), sounds: mean(here.map(t => new Set(t.map(x => x.form).join('')).size)), topVowel: mean(vowels) };
  },
  // Do rivers that never met end up talking alike? Two worlds with nothing in common but the first boats.
  strangers({ seed, side, familiar }) {
    const a = live(seed, { side, familiar }).here, b = live(seed + 100, { side, familiar }).here, all = [];
    for (const x of a) for (const y of b) all.push(Q.apart(x, y));
    const home = [];
    a.forEach((x, i) => a.forEach((y, j) => { if (j > i) home.push(Q.apart(x, y)); }));
    const top = [...a, ...b].map(t => { const n = {}; for (const { form } of t) for (const c of form) if (E.isV(c)) n[c] = (n[c] || 0) + 1; return Object.entries(n).sort((p, q) => q[1] - p[1])[0][0]; });
    return { apart: mean(all), home: mean(home), top: top.join('') };
  },
  // The same measure on ../delta, where I wrote the laws by hand.
  yardstick() {
    const { age, leaves } = require('../delta/family.js');
    const track = (a, b) => {
      const n = a.length, m = b.length, gap = 1, D = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i && j ? 0 : i + j));
      const swap = (i, j) => a[i - 1] === b[j - 1] ? 0 : E.isV(a[i - 1]) === E.isV(b[j - 1]) ? 1 : 2.5;
      for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i-1][j-1] + swap(i, j), D[i-1][j] + gap, D[i][j-1] + gap);
      const t = Array(m).fill(-1);
      for (let i = n, j = m; i && j;) {
        if (D[i][j] === D[i-1][j-1] + swap(i, j)) t[--j] = --i; else if (D[i][j] === D[i-1][j] + gap) i--; else j--;
      }
      return t;
    };
    return { law: mean(leaves.map(l => Q.lawfulness(S, S.WORDS.map(w => { const { form } = age(w.form, l.path); return { form, saying: { track: track(w.form, form) } }; })).law)) };
  },
  // Which villages end up talking alike: near ones, ones that marry, or ones founded by the same people?
  map({ seed, travel }) {
    const { world, year, tongues } = live(seed, { travel }), apart = parting(world, year);
    const x = { river: [], weddings: [], parted: [] }, y = [], met = world.far.map(r => r.map(() => 0));
    for (const p of world.people) for (const [at] of p.weddings) {
      if (at < year - 500) continue;
      const a = E.home(p, at - 1)[1], b = E.home(p, at)[1];
      if (a !== b) { met[a][b]++; met[b][a]++; }
    }
    tongues.forEach((s, a) => tongues.forEach((t, b) => {
      if (!s || !t || b <= a) return;
      y.push(Q.apart(s, t)); x.river.push(world.far[a][b]); x.weddings.push(-Math.log(1 + met[a][b])); x.parted.push(apart(a, b));
    }));
    return { gap: mean(y), river: Q.correlate(x.river, y), weddings: Q.correlate(x.weddings, y), parted: Q.correlate(x.parted, y) };
  },
  // One child, one mistake. What is different a thousand years later?
  // `cut` first takes something out of the world, to see what carries the change onward.
  // cut 'luck' makes no mistake at all, but rolls new dice for everyone from that child on:
  // that is as different as the same families could have turned out.
  mistake({ seed, kind, count, cut }) {
    const opt = { sides: { side: 0 }, clash: { clash: 0, make: 0 }, lisps: { lisp: 0 } }[cut] || {};
    const world = E.settle(S, seed, opt), base = E.finish(E.talk(S, world, seed, opt)), out = [];
    let s = E.mix(seed, kind === 'lisp' ? 91 : 90);
    const roll = () => { s = E.mix(s, 17); return (s >>> 0) / 4294967296; };
    const pick = list => { let left = roll() * list.reduce((t, x) => t + x.weight, 0), k = 0; while (k < list.length - 1 && (left -= list[k].weight) > 0) k++; return list[k]; };
    const pool = world.lessons.filter(l => l.year >= 100 && l.year <= 1000);
    while (out.length < count) {
      const { child, year } = pool[Math.floor(roll() * pool.length)], word = Math.floor(roll() * base.M);
      const change = kind === 'lisp' ? { lisp: pick(E.possibleLisps(base, child)) } : { word, to: pick(E.mistakes(E.text(base, child, word))).form };
      const steps = cut === 'luck' ? E.talk(S, world, seed + 1000, opt, { base, child }) : E.talk(S, world, seed, opt, { base, child, ...change });
      const later = AFTER.map(() => 0);
      let differ = 0, others = 0, carry = 0;
      const compare = (now, at) => {
        const folk = world.people.filter(p => Q.talksAt(p, year + at)), kept = new Map();
        const mine = id => {                                        // does this saying descend from the change?
          if (kept.has(id)) return kept.get(id);
          const x = now.sayings[id], v = (kind === 'lisp' ? x.lisp : id) === now.meddled || (x.was >= 0 && !x.parts && mine(x.was));
          kept.set(id, v);
          return v;
        };
        differ = others = carry = 0;
        for (const p of folk) {
          let has = false;
          for (let m = 0; m < base.M; m++) {
            if (E.text(now, p.id, m) !== E.text(base, p.id, m)) { differ++; if (m !== word) others++; }
            if (cut !== 'luck' && mine(now.says[p.id * base.M + m])) has = true;
          }
          if (has) carry++;
        }
        differ /= folk.length * base.M; others /= folk.length * (base.M - 1); carry /= folk.length;
        later[AFTER.indexOf(at)] = +differ.toFixed(5);
      };
      for (const step of steps) {
        const at = step.year - year;                                // every lesson up to this year has been learned
        if (AFTER.includes(at)) compare(step.result, at);
        if (at >= AFTER.at(-1)) break;
      }
      out.push({ year, charm: +world.people[child].charm.toFixed(2), kids: world.people[child].kids.length, differ, others, carry, later });
    }
    return { out };
  },
  // Does it matter who leaves home, and who does the talking?
  movers({ seed, leaves, mother, father, village }) {
    const { world, tongues } = live(seed, { leaves, mother, father, village });
    const { gap, fit } = Q.mapFit(world, tongues);
    return { gap, fit };
  },
  // Can the program from ../delta find its way back to the boats from the five river mouths?
  recover({ seed }) {
    const { secondTry } = require('../delta/second-try.js');
    const { run, tongues } = live(seed), mouths = [5, 7, 10, 12, 15].filter(v => tongues[v]);
    const langs = Object.fromEntries(mouths.map(v => ['L' + v, tongues[v].map(x => x.form)])), truth = S.WORDS.map(w => w.form);
    const r = secondTry(langs), right = f => f.filter((w, i) => w === truth[i]).length;
    const old = S.WORDS.map((_, m) => mouths.every(v => tongues[v][m].saying.track.some(k => k >= 0)));
    return { mouths: mouths.length, second: right(r.forms), first: right(r.firstForms), vote: right(r.majority), best: Math.max(...Object.values(langs).map(right)), typical: mean(Object.values(langs).map(right)), neverReplaced: old.filter(Boolean).length };
  },
};

const seeds = (n, from = 1) => Array.from({ length: n }, (_, i) => from + i);
const QUESTIONS = [
  { q: 'yardstick' },
  ...[0, 1, 2, 3].flatMap(side => seeds(6, 11).map(seed => ({ q: 'laws', seed, side, familiar: 0 }))),
  ...seeds(6, 11).map(seed => ({ q: 'laws', seed, side: 0, familiar: 1 })),
  ...[[2, 0], [0, 1], [0, 0]].flatMap(([side, familiar]) => seeds(6, 61).map(seed => ({ q: 'strangers', seed, side, familiar }))),
  ...[.35, .6, 1].flatMap(travel => seeds(6, 21).map(seed => ({ q: 'map', seed, travel }))),
  ...[['slip', ''], ['lisp', ''], ['slip', 'sides'], ['slip', 'clash'], ['slip', 'lisps'], ['slip', 'luck']]
    .flatMap(([kind, cut]) => seeds(6, 31).map(seed => ({ q: 'mistake', seed, kind, cut, count: cut ? 10 : 20 }))),
  ...seeds(8, 41).flatMap(seed => [['f', 5, 0], ['f', 0, 5], ['m', 5, 0], ['m', 0, 5]].map(([leaves, mother, father]) => ({ q: 'movers', seed, leaves, mother, father, village: 6 }))),
  ...seeds(8, 51).map(seed => ({ q: 'recover', seed })),
];

if (process.argv[2] === 'one') {
  for (const line of process.argv.slice(3)) { const a = JSON.parse(line); console.log(JSON.stringify({ ...a, ...ask[a.q](a) })); }
} else if (process.argv[2] === 'report') {
  const rows = fs.readFileSync(OUT, 'utf8').trim().split('\n').map(JSON.parse), of = q => rows.filter(r => r.q === q);
  const pc = x => (100 * x).toFixed(0) + '%', f = x => x.toFixed(2), col = (list, k) => mean(list.map(r => r[k]));
  const range = (list, k) => `${f(Math.min(...list.map(r => r[k])))} to ${f(Math.max(...list.map(r => r[k])))}`;
  console.log('LAWS  how often a changed sound changed the same way in the other words that had it');
  console.log(`  written by hand in ../delta     ${pc(of('yardstick')[0].law)}`);
  for (const [side, familiar] of [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1]]) {
    const l = of('laws').filter(r => r.side === side && r.familiar === familiar);
    if (l.length) console.log(`  ${familiar ? 'loves familiar sounds' : 'takes sides: ' + side}`.padEnd(34) + `${pc(col(l, 'law'))}  (${range(l, 'law')})  changed ${pc(col(l, 'changed'))}  sounds ${col(l, 'sounds').toFixed(1)}  commonest vowel ${pc(col(l, 'topVowel'))}`);
  }
  console.log('\nSTRANGERS  two rivers that never met: how far apart their villages are, next to villages on one river');
  for (const [side, familiar, name] of [[2, 0, 'takes sides: 2'], [0, 1, 'loves familiar sounds'], [0, 0, 'neither']]) {
    const l = of('strangers').filter(r => r.side === side && r.familiar === familiar);
    if (!l.length) continue;
    const n = {};
    for (const c of l.map(r => r.top).join('')) n[c] = (n[c] || 0) + 1;
    console.log(`  ${name.padEnd(32)}strangers ${f(col(l, 'apart'))} (${range(l, 'apart')})  neighbours ${f(col(l, 'home'))}  commonest vowel in each village ${Object.entries(n).sort((a, b) => b[1] - a[1]).map(([c, k]) => c + ' ' + k).join(', ')}`);
  }
  console.log('\nMAP  what goes with talking differently (correlation)');
  for (const t of [.35, .6, 1]) { const l = of('map').filter(r => r.travel === t); if (l.length) console.log(`  travel ${t}`.padEnd(15) + `gap ${f(col(l, 'gap'))}  river ${f(col(l, 'river'))} (${range(l, 'river')})  fewer weddings ${f(col(l, 'weddings'))}  long parted ${f(col(l, 'parted'))}`); }
  console.log('\nONE MISTAKE  a thousand years later');
  for (const [kind, cut, name] of [['slip', '', 'one word misheard'], ['lisp', '', 'a lisp'], ['slip', 'sides', 'misheard, nobody takes sides'], ['slip', 'clash', 'misheard, twins never avoided'], ['slip', 'lisps', 'misheard, no lisps anywhere'], ['slip', 'luck', 'no mistake, all new luck']]) {
    const l = of('mistake').filter(r => r.kind === kind && r.cut === cut).flatMap(r => r.out);
    if (!l.length) continue;
    const mid = a => a.length ? a.sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0, left = l.filter(x => x.differ);
    console.log(`  ${name.padEnd(31)} n ${l.length}  the mistake itself: still spoken ${l.filter(x => x.carry > 0).length}, by a tenth ${l.filter(x => x.carry >= .1).length}, by half ${l.filter(x => x.carry >= .5).length}`);
    console.log(`  ${''.padEnd(31)} no trace at all ${l.length - left.length}  otherwise words that differ: middle ${pc(mid(left.map(x => x.differ)))}, most ${pc(Math.max(...l.map(x => x.differ)))}, in the other 77 words ${pc(mid(left.map(x => x.others)))}`);
    console.log(`  ${''.padEnd(31)} as the years pass  ${AFTER.map((y, k) => `${y}: ${l.filter(x => x.later[k]).length} left, ${(100 * mean(l.map(x => x.later[k]))).toFixed(1)}%`).join('   ')}`);
  }
  console.log('\nMOVERS  how far apart villages end up');
  for (const [name, test] of [['the parent who moved in does the talking', r => (r.leaves === 'f') === (r.mother > 0)], ['the parent who stayed does the talking', r => (r.leaves === 'f') !== (r.mother > 0)]]) {
    const l = of('movers').filter(test);
    if (l.length) console.log(`  ${name.padEnd(42)} gap ${f(col(l, 'gap'))} (${range(l, 'gap')})  n ${l.length}`);
  }
  const l = of('recover');
  if (l.length) console.log(`\nWAY BACK  of 78 words, from the five river mouths (${l.length} worlds)\n  second program ${col(l, 'second').toFixed(1)}  first program ${col(l, 'first').toFixed(1)}  majority vote ${col(l, 'vote').toFixed(1)}  best single village ${col(l, 'best').toFixed(1)}  typical village ${col(l, 'typical').toFixed(1)}`);
} else {
  const jobs = QUESTIONS.filter(a => !process.argv[2] || process.argv[2] === a.q), old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').trim().split('\n').filter(Boolean).filter(l => !jobs.some(j => j.q === JSON.parse(l).q)) : [];
  const rows = old;
  let next = 0, busy = 0;
  const go = () => {
    while (busy < 4 && next < jobs.length) {
      const batch = [];
      while (batch.length < 3 && next < jobs.length) batch.push(JSON.stringify(jobs[next++]));
      busy++;
      const p = spawn(process.execPath, [__filename, 'one', ...batch]);
      let text = '';
      p.stdout.on('data', d => text += d); p.stderr.on('data', d => process.stderr.write(d));
      p.on('close', () => { rows.push(...text.trim().split('\n').filter(Boolean)); busy--; if (!busy && next >= jobs.length) { fs.writeFileSync(OUT, rows.join('\n') + '\n'); console.log(`${jobs.length} questions answered`); } else go(); });
    }
  };
  go();
}
