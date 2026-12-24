// Is the world honest? Nobody marries a sibling, nobody learns from the dead, and every word
// anyone says can be traced, one mishearing at a time, back to the boats or to its inventor.
// Accents come from the people a child learnt from, and leave the words alone.
const assert = require('assert');
const E = require('./engine.js'), S = require('./setting.js'), Voice = require('./voice.js'), Accent = require('./accent.js'), Human = require('./human.js');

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

const accent = Accent.grow(world, run, Voice), apart = (a, b) => Math.hypot(...a.map((x, k) => x - b[k]));

check('accents leave every word alone, and the same dice give the same accents', () => {
  const before = Buffer.from(says.buffer).toString('base64'), again = Accent.grow(world, run, Voice);
  assert.equal(Buffer.from(says.buffer).toString('base64'), before);
  for (const { child } of lessons) assert.deepEqual(again.ways(child), accent.ways(child));
});

check('a child talks like the people she learnt from, but not like a mother from elsewhere', () => {
  let nearer = 0, all = 0;
  const near = [], far = [], middling = a => a.sort((x, y) => x - y)[a.length >> 1];
  lessons.forEach(({ child, village }, n) => {
    const own = accent.ways(child), locals = [...new Set(from.subarray(child * M, child * M + M))].filter(w => w !== child && accent.grew[w] === village);
    for (const w of locals) assert(learned.has(w) || people[w].mother < 0);
    if (locals.length < 5) return;                         // a new village, where everyone is from somewhere else
    const middle = own.map((_, k) => locals.reduce((s, w) => s + accent.ways(w)[k], 0) / locals.length);
    near.push(apart(own, middle));
    const stranger = lessons.slice(n + 1, n + 40).find(l => l.village !== village);
    if (stranger) far.push(apart(own, accent.ways(stranger.child)));
    const { mother } = people[child];
    if (accent.grew[mother] !== village) { all++; if (apart(own, middle) < apart(own, accent.ways(mother))) nearer++; }
  });
  assert(middling(near) * 4 < middling(far) && Math.max(...near) < middling(far), `${middling(near).toFixed(2)} from her own people, ${middling(far).toFixed(2)} from the next child elsewhere`);
  assert(nearer > .95 * all, `only ${nearer} of ${all}`);
  return all;
});

check('a throat is half the mother\'s and half the father\'s, give or take', () => {
  const pairs = people.filter(p => p.mother >= 0).flatMap(p => [...accent.body(p.id)].map((x, k) => [x, (accent.body(p.mother)[k] + accent.body(p.father)[k]) / 2]));
  const mean = i => pairs.reduce((s, p) => s + p[i], 0) / pairs.length, a = mean(0), b = mean(1), slope = pairs.reduce((s, p) => s + (p[0] - a) * (p[1] - b), 0) / pairs.reduce((s, p) => s + (p[1] - b) ** 2, 0);
  assert(slope > .6 && slope < .8, slope.toFixed(2));
});

check('changing one childhood changes no accent that was there before it', () => {
  const at = Math.floor(lessons.length * .6), { child } = lessons[at], to = E.mistakes(E.text(run, child, 0))[0].form;
  const other = Accent.grow(world, E.finish(E.talk(S, world, SEED, opt, { base: run, child, word: 0, to })), Voice);
  for (const l of lessons.slice(0, at)) assert.deepEqual(other.ways(l.child), accent.ways(l.child));
});

check('everybody alive at the end can speak, and nobody clicks, bursts or falls silent', () => {
  const alive = people.filter(p => p.dies > YEARS && p.born + 5 <= YEARS), some = alive.filter((_, i) => i % Math.ceil(alive.length / 60) === 0);
  for (const p of some) {
    const x = Voice.speak([S.POEM[0].words.map(m => E.text(run, p.id, m))], accent.voice(p, YEARS)), loud = Math.hypot(...x) / Math.sqrt(x.length), top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert(x.every(Number.isFinite) && top < 1 && loud > .08 && loud < .2, `${p.id}: ${loud.toFixed(3)}, ${top.toFixed(2)}`);
  }
  return some.length;
});

const human = Human.grow(world, run);
check('of the human throats, half come from the mother and half from the father, but for three in a hundred', () => {
  let fresh = 0, all = 0;
  for (const p of people) if (p.mother >= 0) for (const sex of ['f', 'm']) {
    const [a, b] = human.throats(p.id)[sex], hers = human.throats(p.mother)[sex], his = human.throats(p.father)[sex];
    all += 2; fresh += Math.min(!hers.includes(a) + !his.includes(b), !hers.includes(b) + !his.includes(a));
  }
  assert(fresh > .015 * all && fresh < .04 * all, `${fresh} of ${all}`);
  const heard = new Set(people.filter(p => p.dies > YEARS).map(p => human.throats(p.id)[p.sex][0]));
  assert(heard.size > 20, `only ${heard.size} throats left`);
  return all;
});

check('the human voices know every sound that anyone alive can say, in both languages', () => {
  const table = require('fs').readFileSync(require('path').join(__dirname, 'kokoro.py'), 'utf8').match(/_TABLE = '([^']+)'/)[1].replace('\\u0303', '\u0303'), known = new Set([' ', ...table.split(' ').map(t => t.replace(/^\d+/, ''))]);
  const alive = people.filter(p => p.dies > YEARS && p.born + 5 <= YEARS);
  for (const p of alive) for (const c of human.line(p, S.WORDS.map((_, m) => m)) + human.english(p, Human.ENGLISH)) assert(known.has(c), `${p.id}: ${c}`);
  return alive.length;
});

check('the recordings in the page can be joined into nearly every word: vowels in hundred that have a piece of their own, or two halves', () => {
  const fs = require('fs'), path = require('path'), Tape = require('./tape.js'), folder = path.join(__dirname, 'tape'), throats = {}, isVowel = s => 'aeiouøyəɑæɔɛɪʊɯAO'.includes(s[0]);
  for (const f of fs.readdirSync(folder)) new Function('Tape', fs.readFileSync(path.join(folder, f), 'utf8'))({ add: (name, tape) => throats[name] = tape });
  const need = new Map(), joints = new Map(), count = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const p of people) if (p.dies - p.born > 6 && p.born + 5 < YEARS && p.id % 5 === 0) S.WORDS.forEach((_, m) => {
    const w = ['#', ...Tape.split(human.spelt(p, m)).map(x => x.s), '#'];
    for (let i = 1; i < w.length; i++) if (isVowel(w[i])) { if (!isVowel(w[i - 1]) && !isVowel(w[i + 1])) count(need, w.slice(i - 1, i + 2).join(' ')); } else if (!isVowel(w[i - 1])) count(joints, w[i - 1] + ' ' + w[i]);
  });
  const share = (map, good) => { let some = 0, all = 0; for (const [key, n] of map) { all += n; if (good(key)) some += n; } return some / all; }, out = [];
  for (const [name, { pieces, links }] of Object.entries(throats)) {
    const from = new Set(), into = new Set(); for (const k of Object.keys(pieces)) { const [l, v, r] = k.split(' '); from.add(l + ' ' + v); into.add(v + ' ' + r); }
    const whole = share(need, k => pieces[k]), made = share(need, k => { const [l, v, r] = k.split(' '); return pieces[k] || from.has(l + ' ' + v) && into.has(v + ' ' + r); }), linked = share(joints, k => links[k]);
    assert(whole > .5 && made > .85 && linked > .9, `${name}: ${[whole, made, linked].map(x => x.toFixed(2))}`); out.push(`${name} ${(100 * whole).toFixed(0)}, ${(100 * made).toFixed(0)}`);
  }
  assert(out.length, 'there are no recordings in tape/');
  return out.join('; ');
});

console.log(failed ? `\n${failed} failed` : `\nyear ${YEARS}: ${people.length.toLocaleString('en')} people, all accounted for`);
process.exit(failed ? 1 : 0);
