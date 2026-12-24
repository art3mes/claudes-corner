// Is the world honest? Nobody marries a sibling, nobody learns from the dead, and every word
// anyone says can be traced, one mishearing at a time, back to the boats or to its inventor.
const assert = require('assert');
const E = require('./engine.js'), S = require('./setting.js');

const YEARS = +process.argv[2] || 700, SEED = +process.argv[3] || 1, opt = { years: YEARS };
const world = E.settle(S, SEED, opt), run = E.finish(E.talk(S, world, SEED, opt));
const { people, lessons } = world, { sayings, says, from, lisps, M } = run;
const word = id => E.written(sayings[id]);
const learned = new Map(lessons.map(l => [l.child, l]));
let failed = 0;
const check = (name, test) => {
  try { const n = test(); console.log('ok   ' + name + (n === undefined ? '' : ` (${n.toLocaleString('en')})`)); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message.split('\n')[0]); }
};

check('parents are grown, alive, and in the house when a child is born', () => {
  let n = 0;
  for (const p of people) if (p.mother >= 0) {
    const m = people[p.mother], f = people[p.father];
    assert(m.sex === 'f' && f.sex === 'm');
    for (const q of [m, f]) {
      assert(p.born - q.born >= 18, `${q.id} was ${p.born - q.born}`);
      assert(q.dies > p.born);
      assert.equal(E.home(q, p.born)[1], p.stays[0][1]);
      assert(q.kids.includes(p.id));
    }
    assert(p.born - m.born <= 43);
    n++;
  }
  return n;
});

check('nobody marries a parent, sibling, aunt or uncle', () => {
  const up = id => id < 0 ? [] : [people[id].mother, people[id].father].filter(x => x >= 0);
  let n = 0;
  for (const p of people) for (const [, q] of p.weddings) {
    const near = x => new Set([x, ...up(x)]), wide = x => new Set([x, ...up(x), ...up(x).flatMap(up)]);
    for (const x of near(p.id)) assert(!wide(q).has(x), `${p.id} and ${q}`);
    n++;
  }
  return n / 2;
});

check('nobody is married to two people at once', () => {
  for (const p of people) p.weddings.forEach(([year], i) => {
    if (i) assert(people[p.weddings[i - 1][1]].dies <= year);
    assert(p.dies > year && year - p.born >= 18);
  });
});

check('everyone grows up, and no two people stand in the same spot', () => {
  const spots = new Map();
  for (const p of people) {
    assert(p.dies - p.born >= 20);
    p.stays.forEach(([year, v, slot], i) => {
      const until = i + 1 < p.stays.length ? p.stays[i + 1][0] : p.dies, key = v + ':' + slot;
      if (!spots.has(key)) spots.set(key, []);
      if (until > year) spots.get(key).push([year, until]);
    });
  }
  for (const list of spots.values()) list.sort((a, b) => a[0] - b[0]).forEach((s, i) => assert(!i || list[i - 1][1] <= s[0]));
});

check('children learn only from living people in their own village who can talk', () => {
  let n = 0;
  for (const { child, year, village } of lessons) for (let m = 0; m < M; m++) {
    const who = from[child * M + m];
    if (who === child) continue;                       // made it up
    const q = people[who];
    assert(q.dies > year && year - q.born > 5, `${child} learned from ${who}`);
    assert.equal(E.home(q, year)[1], village);
    n++;
  }
  return n;
});

check('every new way of saying a word is one natural mistake, a lisp, or made from words the child knew', () => {
  for (const s of sayings) {
    if (s.by < 0) continue;
    assert.equal(s.track.length, word(s.id).length);
    if (s.parts) { assert.equal(word(s.id), s.parts.map(word).join('')); continue; }
    if (s.lisp >= 0) {                                   // worked out here from scratch, not by asking the engine
      const l = lisps[s.lisp], was = word(s.was);
      assert.equal([...was].map((c, i) => c === l.sound && E.place(was, i) === l.place ? l.to : c).join(''), word(s.id));
      continue;
    }
    assert(E.mistakes(word(s.was)).some(m => m.form === word(s.id)), `${word(s.was)} > ${word(s.id)}`);
  }
  return sayings.length - M;
});

check('every word leads back to the boats or to its inventor', () => {
  let n = 0;
  for (const p of people) for (let m = 0; m < M; m++) {
    let id = says[p.id * M + m];
    if (id < 0) { assert(!learned.has(p.id) && p.mother >= 0); continue; }
    for (let s = sayings[id], year = Infinity; ; s = sayings[s.was]) {
      assert(s.word === m && s.year <= year);
      year = s.year;
      if (s.parts || s.was < 0) break;
    }
    n++;
  }
  return n;
});

check('the people someone learned from really did say it that way', () => {
  for (const { child } of lessons) for (let m = 0; m < M; m++) {
    const s = sayings[says[child * M + m]], who = from[child * M + m];
    if (who === child) continue;
    const first = x => x.by === child ? first(sayings[x.was]) : x;
    assert.equal(says[who * M + m], first(s).id);
  }
});

check('the same dice give the same world', () => {
  const again = E.settle(S, SEED, opt), r = E.finish(E.talk(S, again, SEED, opt));
  assert.equal(again.people.length, people.length);
  assert(Buffer.from(r.says.buffer).equals(Buffer.from(says.buffer)));
});

check('changing one childhood changes nobody who grew up before it', () => {
  const at = Math.floor(lessons.length * .6), { child } = lessons[at], m = 0;
  const to = E.mistakes(E.text(run, child, m))[0].form;
  const other = E.finish(E.talk(S, world, SEED, opt, { base: run, child, word: m, to }));
  assert.equal(E.text(other, child, m), to);
  for (const l of lessons.slice(0, at)) for (let k = 0; k < M; k++) assert.equal(other.says[l.child * M + k], says[l.child * M + k]);
  const plain = E.finish(E.talk(S, world, SEED, opt, { base: run, child }));          // relived with nothing changed
  assert(Buffer.from(plain.says.buffer).equals(Buffer.from(says.buffer)));
});

check('a lisp can be given to a child, and reaches every word it should', () => {
  const { child } = lessons[Math.floor(lessons.length * .5)], lisp = E.possibleLisps(run, child).sort((a, b) => b.words - a.words)[0];
  const other = E.finish(E.talk(S, world, SEED, opt, { base: run, child, lisp }));
  let n = 0;
  for (let m = 0; m < M; m++) {
    if (E.text(other, child, m) !== E.text(run, child, m)) n++;
    if (!other.sayings[other.says[child * M + m]].parts) assert(!E.lisped(E.text(other, child, m), lisp) || E.lisped(E.text(run, child, m), lisp));
  }
  assert(n >= 1);
});

console.log(failed ? `\n${failed} failed` : `\nyear ${YEARS}: ${people.length.toLocaleString('en')} people, all accounted for`);
process.exit(failed ? 1 : 0);
