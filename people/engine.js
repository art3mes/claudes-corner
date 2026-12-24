// Two thousand years of people learning to talk from each other.
//
//   settle()  who is born, whom they marry, where they move, when they die
//   talk()    what each child hears at five years old, and what they end up saying
//
// There are no sound laws in this file. A child hears each word a few times from the
// people around them, mishears now and then, and settles on one way to say it. Where people
// disagree, the child takes a side and tends to stay on it. A few children have a lisp.
//
// Families never depend on words, so the same people can be given a different childhood
// mistake and lived through again. See `meddle` in talk().
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Engine = make();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const DEFAULTS = {
  years: 2000,
  room: 40,            // people a village holds comfortably
  travel: 0.6,         // how far people look for someone to marry (1 = about a village away)
  leaves: 'either',    // who moves when two villages marry: 'either', 'f' or 'm'
  mother: 2, father: 2, village: 7,   // how many times a child hears each word, and from whom
  charm: 1.2,          // how unevenly children look up to people (0 = everyone the same)
  slip: 0.022,         // how often a word is misheard
  lisp: 0.005,         // chance that a child says one sound differently in every word
  crowd: 1.15,         // above 1, children side with the majority of what they heard
  side: 2,             // having said b where others say p, how much they keep doing it
  familiar: 0,         // how much they prefer sounds they already use a lot (see README: the drone)
  clash: 3.5,          // how much they avoid two meanings sharing one word
  make: 0.15,          // chance of making a new word when two have become the same
};

// ---------------------------------------------------------------- dice

let state = 0;
const roll = () => {
  state = state + 0x6D2B79F5 | 0;
  let t = Math.imul(state ^ state >>> 15, 1 | state);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const mix = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15 | 0, 0xc2b2ae35);
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d);
  h = Math.imul(h ^ h >>> 12, 0x297a2d39);
  return (h ^ h >>> 15) | 0;
};
const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// ---------------------------------------------------------------- the river

const UNIT = 110;      // map units that count as one village away
function bend(stretch, t) {
  const [ax, ay] = stretch.from, [bx, by] = stretch.to, h = (bx - ax) / 2, u = 1 - t;
  return [u*u*u*ax + 3*u*u*t*(ax + h) + 3*u*t*t*(bx - h) + t*t*t*bx, u*u*u*ay + 3*u*u*t*ay + 3*u*t*t*by + t*t*t*by];
}
function waterways(setting) {
  const by = {};
  for (const s of setting.RIVER) {
    let len = 0, p = bend(s, 0);
    for (let i = 1; i <= 40; i++) { const q = bend(s, i / 40); len += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
    by[s.id] = { ...s, len: len / UNIT };
  }
  const depth = id => id ? depth(by[id].up) + by[id].len : 0;
  const line = id => id ? [...line(by[id].up), id] : [];
  const far = setting.SITES.map(a => setting.SITES.map(b => {
    const da = depth(by[a.stretch].up) + a.along * by[a.stretch].len, db = depth(by[b.stretch].up) + b.along * by[b.stretch].len;
    const la = line(a.stretch), lb = line(b.stretch);
    let k = 0;
    while (la[k] && la[k] === lb[k]) k++;
    if (k === la.length || k === lb.length) return Math.abs(da - db);   // one is downstream of the other
    return da + db - 2 * depth(la[k - 1]);
  }));
  return { by, far };
}

// ---------------------------------------------------------------- people

function settle(setting, seed, options) {
  const o = { ...DEFAULTS, ...options }, { far } = waterways(setting);
  state = mix(seed, 101);
  const people = [], lessons = [], foundings = [];
  const towns = setting.SITES.map(() => ({ folk: [], taken: [] }));

  const arrive = (p, v, year) => {
    const { folk, taken } = towns[v];
    let slot = 0;
    while (taken[slot]) slot++;
    taken[slot] = true;
    folk.push(p);
    p.at = v;
    p.slot = slot;
    p.stays.push([year, v, slot]);
  };
  const charmOf = id => {                        // most people have a little, a few have a lot
    const keep = state;
    state = mix(mix(seed, 303), id);
    let x = 0;
    for (let i = 0; i < 12; i++) x += roll();
    state = keep;
    return x - 6;
  };
  const depart = p => {
    const { folk, taken } = towns[p.at];
    taken[p.slot] = false;
    folk.splice(folk.indexOf(p), 1);
  };
  const add = (sex, born, mother, father) => {
    let x = 0;
    for (let i = 0; i < 12; i++) x += roll();
    const span = Math.round(Math.min(97, Math.max(20, 62 + 14 * (x - 6))));   // everyone here grows up
    const p = { id: people.length, sex, born, dies: born + span, mother: mother ? mother.id : -1, father: father ? father.id : -1,
                kids: [], weddings: [], stays: [], charm: charmOf(people.length), spouse: null, lastBirth: -99, named: -1, near: null, wide: null };
    p.near = [p.id]; p.wide = [p.id];
    for (const q of [mother, father]) if (q) { p.near.push(q.id); p.wide.push(q.id, ...[q.mother, q.father].filter(id => id >= 0)); }
    const avoid = new Set();
    for (const q of [mother, father]) if (q) { avoid.add(q.named); for (const k of q.kids) avoid.add(people[k].named); }
    const pool = setting.NAMES.filter(n => !avoid.has(n));
    p.named = (pool.length ? pool : setting.NAMES)[Math.floor(roll() * (pool.length || setting.NAMES.length))];
    people.push(p);
    for (const q of [mother, father]) if (q) q.kids.push(p.id);
    return p;
  };
  // Never a parent, sibling, aunt or uncle. Cousins, only when there is hardly anyone else.
  const family = (p, q) => p.near.some(id => q.wide.includes(id)) || q.near.some(id => p.wide.includes(id));
  const cousins = (p, q) => p.wide.some(id => q.wide.includes(id));
  const household = p => p.kids.map(k => people[k]).filter(k => k.at === p.at && k.alive && !k.spouse);

  // Who a five-year-old listens to, as 128 shares: older children most, the charming more.
  const lookUpTo = (talkers, year) => {
    const pull = talkers.map(p => Math.exp(o.charm * p.charm) * (year - p.born <= 20 ? 1 : year - p.born <= 40 ? .5 : .25));
    const sum = pull.reduce((a, b) => a + b, 0), shares = new Int32Array(128);
    let k = 0, upTo = pull[0];
    for (let i = 0; i < 128; i++) {
      while (k < talkers.length - 1 && (i + .5) / 128 * sum > upTo) upTo += pull[++k];
      shares[i] = talkers[k].id;
    }
    return shares;
  };

  for (let i = 0; i < 24; i++) {
    const p = add(i % 2 ? 'm' : 'f', -18 - Math.floor(roll() * 11), null, null);
    p.alive = true;
    arrive(p, 0, 0);
  }
  foundings.push({ year: 0, village: 0, from: -1, by: people.map(p => p.id) });

  for (let year = 0; year <= o.years; year++) {
    for (const { folk } of towns) for (const p of folk.slice()) if (p.dies <= year) {
      depart(p);
      p.alive = false;
      if (p.spouse) { p.spouse.spouse = null; p.spouse = null; }
    }

    // A filling village sends young families to the nearest empty place.
    for (let v = 0; v < towns.length; v++) {
      if (towns[v].folk.length <= o.room * .9) continue;
      const empty = towns.map((_, w) => w).filter(w => !towns[w].folk.length).sort((a, b) => far[v][a] - far[v][b])[0];
      if (empty === undefined) continue;
      const wives = shuffle(towns[v].folk.filter(p => p.sex === 'f' && p.spouse && p.spouse.at === v && year - p.born < 40)).slice(0, 6);
      if (wives.length < 4) continue;
      const by = [];
      for (const w of wives) {
        const group = new Set([w, w.spouse, ...household(w).filter(k => year - k.born < 16), ...household(w.spouse).filter(k => year - k.born < 16)]);
        for (const p of group) if (p.at === v) { depart(p); arrive(p, empty, year); by.push(p.id); }
      }
      foundings.push({ year, village: empty, from: v, by });
    }

    const single = shuffle([].concat(...towns.map(t => t.folk)).filter(p => !p.spouse && year - p.born >= 18 && year - p.born <= 45));
    for (const p of single) {
      if (p.spouse || roll() > .35) continue;
      const others = single.filter(q => !q.spouse && q.sex !== p.sex && Math.abs(q.born - p.born) <= 10 && !family(p, q));
      const pull = others.map(q => Math.exp(-far[p.at][q.at] / o.travel) * (cousins(p, q) ? .1 : 1));
      const sum = pull.reduce((a, b) => a + b, 0), yes = roll(), which = roll(), coin = roll();
      if (yes > 1 - Math.exp(-sum)) continue;
      let k = 0;
      for (let left = which * sum; k < others.length - 1 && (left -= pull[k]) > 0;) k++;
      const q = others[k];
      p.spouse = q; q.spouse = p;
      p.weddings.push([year, q.id]); q.weddings.push([year, p.id]);
      if (p.at === q.at) continue;
      const mover = o.leaves === 'either' ? (coin < .5 ? p : q) : p.sex === o.leaves ? p : q, home = mover.spouse.at;
      for (const m of [mover, ...household(mover).filter(k => year - k.born < 16)]) { depart(m); arrive(m, home, year); }
    }

    for (let v = 0; v < towns.length; v++) {
      const crowd = towns[v].folk.length / o.room;
      const chance = .3 * Math.max(.01, 1 - .72 * crowd * crowd);
      for (const w of towns[v].folk.slice()) {
        if (w.sex !== 'f' || !w.spouse || w.spouse.at !== v || year - w.born < 18 || year - w.born > 43 || year - w.lastBirth < 2) continue;
        if (roll() > chance) continue;
        w.lastBirth = year;
        const child = add(roll() < .5 ? 'f' : 'm', year, w, w.spouse);
        child.alive = true;
        arrive(child, v, year);
      }
    }

    for (const { folk } of towns) {
      const talkers = folk.filter(p => year - p.born > 5);
      for (const c of folk) if (year - c.born === 5) lessons.push({ child: c.id, year, village: c.at, around: lookUpTo(talkers, year),
        mother: people[c.mother].alive && people[c.mother].at === c.at ? c.mother : -1, father: people[c.father].alive && people[c.father].at === c.at ? c.father : -1 });
    }
  }
  for (const p of people) { delete p.at; delete p.slot; delete p.spouse; delete p.alive; delete p.lastBirth; delete p.near; delete p.wide; }
  return { seed, options: o, people, lessons, foundings, far };
}

// Where someone lived in a given year: [since, village, slot].
const home = (p, year) => { let s = p.stays[0]; for (const t of p.stays) if (t[0] <= year) s = t; return s; };

// ---------------------------------------------------------------- mishearing

// What a word can be mistaken for, and how easily. These are facts about ears and mouths
// (quiet sounds vanish, sounds between vowels soften), not about any language.
const VOWELS = 'aeiouøyə', FRONT = 'ieyø';
const isV = c => c !== '#' && VOWELS.includes(c);
const table = text => Object.fromEntries(text.trim().split(/\s+/).map(e => {
  const [from, to] = e.split(':');
  return [from, to.split(',').map(x => { const [, s, w] = x.match(/^(\D)(.*)$/u); return [s === '0' ? '' : s, +w]; })];
}));
const SOFT  = table('p:b3 t:d3 k:g3 b:β2.5 d:ð2.5 g:ɣ2.5 β:w2,v1 ð:-1.5,r1 ɣ:-3 s:z1 z:r1 h:-3 x:h1.5,ɣ.8 f:v1.2 θ:ð1.2,s.6 ʃ:ʒ.6 ʧ:ʃ.6,ʤ.8 ʤ:ʒ1 ʒ:j.6 v:w.5 w:-.5 j:-.6 l:r.2 r:l.2 ŋ:n.8');
const START = table('p:f.5 t:θ.4 k:x.5 b:p.3 d:t.3 g:k.3 f:h.4 θ:t.5,s.7,f.5 x:h1.5 h:-2 w:v.7 v:w.2 j:ʒ.5,ʤ.3 β:v1.5,b.7 ð:d1,z.5 ɣ:g1,-.7 ʤ:ʒ.7 ʧ:ʃ.6 z:s.5 ʒ:ʃ.3 ŋ:n1.5 s:h.15');
const END   = table('p:-.7 t:-1 k:-1 b:p1.5 d:t1.5 g:k1.5 v:f1.2 z:s1.5 β:f1,w1 ð:θ1 ɣ:x1,-1 ʤ:ʧ1 ʒ:ʃ1 s:h.8 h:-4 x:h1.5 θ:s.7 f:-.3 ʧ:ʃ.6 m:n.8 n:-.5 ŋ:n.7 r:-.6 l:w.6,-.2 w:-.5 j:-.5');
const CLOSE = table('p:-.7 t:-.7 k:-.7 b:-.7 d:-.7 g:-.7 s:h.7 z:h.5 h:-3 x:h1.5,-.5 l:w.6,j.3,r.2 r:-.5,l.2 ɣ:j1,w.5,-1 ð:-1,r.5 β:w1.5 v:w.7 θ:s.6,h.4 f:h.4 w:-.2 j:-.3 ʧ:ʃ1 ʤ:ʒ1 ʃ:s.4');
const AFTER = table('j:-.6 w:-.6 h:-3 r:l.2 l:r.2 θ:t.7 x:h1 ɣ:g1 ð:d1 β:b1');
const LAX   = table('a:ə.8 e:ə.9,i.5 i:ə.4,e.2 o:ə.8,u.5 u:ə.6,o.2 ø:ə1 y:ə1 ə:a.3,e.2');
const TENSE = table('a:o.1,e.1 e:i.12,a.1 i:e.12 o:u.12,a.1 u:o.12,y.08 ø:e.7,o.1 y:i.7,u.1 ə:a.6,e.5');
const VOICED = { p: 'b', t: 'd', k: 'g' }, PLAIN = { b: 'p', d: 't', g: 'k' };
const PALE = { k: ['ʧ', 1.6, .9], g: ['ʤ', 1.6, .9], t: ['ʧ', .6, 0], d: ['ʤ', .5, 0], s: ['ʃ', .6, 0], x: ['ʃ', .8, .4], z: ['ʒ', .5, 0] };
const NASALS = { n: { pbmfvβ: ['m', 2.5], kgxɣ: ['ŋ', 2.5] }, m: { tdsnθð: ['n', 1.5], kgxɣ: ['ŋ', 1] }, ŋ: { tdsnθð: ['n', 1.5], pbm: ['m', 1.5] } };

function mistakes(s) {
  const out = [], seen = new Map(), stress = [...s].findIndex(isV);
  const put = (i, len, to, w) => {
    const t = s.slice(0, i) + to + s.slice(i + len);
    if (w <= 0 || t === s || t.length < 2 || ![...t].some(isV)) return;
    if (t.length < s.length) w *= t.length < 3 ? .06 : t.length < 4 ? .2 : .45;   // the shorter a word, the more each sound matters
    if (seen.has(t)) { seen.get(t).weight += w; return; }
    const m = { form: t, weight: w, i, len, to };
    seen.set(t, m); out.push(m);
  };
  const all = (i, list) => { for (const [to, w] of list || []) put(i, 1, to === '-' ? '' : to, w); };
  for (let i = 0; i < s.length; i++) {
    const c = s[i], a = s[i - 1] || '#', b = s[i + 1] || '#', av = isV(a), bv = isV(b);
    if (!isV(c)) {
      if (av && bv) all(i, SOFT[c]);
      else if (a === '#' && bv) all(i, START[c]);
      else if (av && b === '#') all(i, END[c]);
      else if (av) {
        all(i, CLOSE[c]);
        if ('ptkfθsʃxʧ'.includes(b) && PLAIN[c]) put(i, 1, PLAIN[c], 1);
        if ('bdgβðzʒɣʤv'.includes(b) && VOICED[c]) put(i, 1, VOICED[c], .7);
        for (const [near, [to, w]] of Object.entries(NASALS[c] || {})) if (near.includes(b)) put(i, 1, to, w);
        if (!isV(s[i + 2] || '#') && s[i + 2]) put(i + 1, 1, '', 1.5);          // three in a row: lose the middle one
      } else if (bv) {
        all(i, AFTER[c]);
        if ('mnŋ'.includes(a) && VOICED[c]) put(i, 1, VOICED[c], 1);
        if ('ptkfθsʃxʧ'.includes(a) && PLAIN[c]) put(i, 1, PLAIN[c], .8);
        if ((a === 'n' && c === 'd') || (a === 'm' && c === 'b')) put(i, 1, '', .5);
        if (a === 'ŋ' && c === 'g') put(i, 1, '', .7);
      } else if (a === '#') { put(i, 1, '', .6); put(i + 1, 0, 'ə', .4); }       // two at the start
      else if (b === '#') { if ('mnŋlr'.includes(c)) put(i, 0, 'ə', 1.2); put(i, 1, '', .7); }   // two at the end
      if (FRONT.includes(b) && PALE[c]) put(i, 1, PALE[c][0], b === 'i' ? PALE[c][1] : PALE[c][2]);
    } else if (bv) {
      if (c === b) put(i, 1, '', 3);
      else if (c === 'ə') put(i, 1, '', 3);
      else if (b === 'ə') put(i + 1, 1, '', 3);
      else {
        if ((c === 'a' && 'ie'.includes(b)) || (b === 'a' && 'ie'.includes(c))) put(i, 2, 'e', 1);
        if ((c === 'a' && 'uo'.includes(b)) || (b === 'a' && 'uo'.includes(c))) put(i, 2, 'o', 1);
        if ('iey'.includes(c)) put(i, 1, 'j', .7);
        if ('uo'.includes(c)) put(i, 1, 'w', .7);
        put(i, 1, '', .4); put(i + 1, 1, '', .4);
      }
    } else if (i === stress) {
      all(i, TENSE[c]);
      const rest = s.slice(i + 1), next = [...rest].findIndex(isV);
      if (next > 0 && next < 3 && ('iy'.includes(rest[next]) || rest[next - 1] === 'j')) all(i, { a: [['e', .7]], o: [['ø', .7]], u: [['y', .7]] }[c]);
    } else {
      all(i, LAX[c]);
      if (b === '#') put(i, 1, '', c === 'ə' ? 1.5 : .25);
      else if (!av && isV(s[i - 2] || '#') && isV(s[i + 2] || '#')) put(i, 1, '', c === 'ə' ? .8 : .1);
    }
  }
  return out;
}

// ---------------------------------------------------------------- forms, kept once each

// Where a sound sits in its word. Consonants: start / after a vowel / after a consonant,
// then end / before i,e / before another vowel / before a consonant. Vowels: stressed or
// not, then end / an i or j is coming / no i or j is coming / right before another vowel.
const PLACES = 20;
function place(s, i, stress = [...s].findIndex(isV)) {
  const c = s[i], b = s[i + 1];
  if (!isV(c)) return (i === 0 ? 0 : isV(s[i - 1]) ? 4 : 8) + (b === undefined ? 0 : !isV(b) ? 3 : FRONT.includes(b) ? 1 : 2);
  const base = i === stress ? 12 : 16;
  if (b === undefined) return base;
  if (isV(b)) return base + 3;
  let j = i + 1;
  while (j < s.length && !isV(s[j])) j++;
  return base + (s[j - 1] === 'j' || (j < s.length && 'iy'.includes(s[j])) ? 1 : 2);
}

const SOUNDS = [...'pbtdkgfvβθðszʃʒxɣhʧʤmnŋlrwj', ...VOWELS], NS = SOUNDS.length;
const BUNDLE = {};       // each sound as three properties, so d can remind a child of b
{
  const at = (groups, c) => groups.findIndex(g => g.includes(c));
  const HOW = ['ptkbdg', 'ʧʤ', 'fvβθðszʃʒxɣh', 'mnŋ', 'lr', 'wj'], WHERE = ['pbfvβmw', 'tdθðsznlr', 'ʃʒʧʤj', 'kgxɣŋ', 'h'];
  const HIGH = ['iuy', 'eoøə', 'a'], BACK = ['iyeø', 'əa', 'uo'];
  for (const c of SOUNDS) BUNDLE[c] = isV(c) ? [at(HIGH, c), 6 + at(BACK, c), 12 + ('uoyø'.includes(c) ? 0 : 1)]
                                             : [at(HOW, c), 6 + at(WHERE, c), 12 + ('ptkfθsʃxhʧ'.includes(c) ? 0 : 1)];
}
const NP = 14;
const BROAD = [0, 1, 1, 2, 3, 4, 4, 5, 6, 7, 7, 8, 9, 10, 10, 10, 11, 12, 12, 12];   // place, without the fine print
const FORMS = [], FORM_ID = new Map();
function formOf(s) {
  let id = FORM_ID.get(s);
  if (id === undefined) {
    id = FORMS.length;
    FORM_ID.set(s, id);
    const n = s.length, stress = [...s].findIndex(isV);
    const where = new Uint8Array(n), seg = new Uint16Array(n), prop = new Uint16Array(3 * n);
    for (let i = 0; i < n; i++) {
      where[i] = place(s, i, stress);
      seg[i] = where[i] * NS + SOUNDS.indexOf(s[i]);
      BUNDLE[s[i]].forEach((p, k) => prop[3 * i + k] = where[i] * NP + p);
    }
    FORMS.push({ s, where, seg, prop, slips: null, against: new Map() });
  }
  return id;
}
function slipsOf(id) {
  const f = FORMS[id];
  if (!f.slips) {
    const list = mistakes(f.s);
    f.slips = { list, ids: list.map(m => formOf(m.form)), total: list.reduce((t, m) => t + m.weight, 0) };
  }
  return f.slips;
}

// Where two ways of saying a word disagree, as numbers: which sound against which, in what
// sort of place, and more loosely which kind of sound against which kind.
// Each dispute is eight numbers: this way, the other way, then up to three looser pairs.
const NONE = NS, PAIR = NS + 1;
function disputes(a, b) {
  let list = FORMS[a].against.get(b);
  if (list) return list;
  const A = FORMS[a], B = FORMS[b], n = A.s.length, m = B.s.length;
  const swap = (i, j) => A.s[i - 1] === B.s[j - 1] ? 0 : isV(A.s[i - 1]) === isV(B.s[j - 1]) ? 1 : 2.5;
  const D = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i && j ? 0 : i + j));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i-1][j-1] + swap(i, j), D[i-1][j] + 1, D[i][j-1] + 1);
  list = [];
  for (let i = n, j = m; i || j;) {
    let x = NONE, y = NONE, at;
    if (i && j && D[i][j] === D[i-1][j-1] + swap(i, j)) { i--; j--; x = A.seg[i] % NS; y = B.seg[j] % NS; at = A.where[i]; }
    else if (i && D[i][j] === D[i-1][j] + 1) { i--; x = A.seg[i] % NS; at = A.where[i]; }
    else { j--; y = B.seg[j] % NS; at = B.where[j]; }
    if (x === y) continue;
    at = BROAD[at];
    const loose = [];
    if (x === NONE || y === NONE) { const k = BUNDLE[SOUNDS[x === NONE ? y : x]][0]; loose.push(x === NONE ? [NP, k] : [k, NP]); }
    else for (let k = 0; k < 3; k++) { const u = BUNDLE[SOUNDS[x]][k], v = BUNDLE[SOUNDS[y]][k]; if (u !== v) loose.push([u, v]); }
    list.push((at * PAIR + x) * PAIR + y, (at * PAIR + y) * PAIR + x);
    for (let k = 0; k < 3; k++) list.push(...(loose[k] ? [(at * 15 + loose[k][0]) * 15 + loose[k][1], (at * 15 + loose[k][1]) * 15 + loose[k][0]] : [-1, -1]));
  }
  FORMS[a].against.set(b, list = Int32Array.from(list));
  return list;
}

// ---------------------------------------------------------------- lisps

// A lisp is one sound said as another (or dropped) wherever it sits in the same place.
function lisped(s, lisp) {
  const stress = [...s].findIndex(isV), hits = [];
  let t = '';
  [...s].forEach((c, i) => { if (c === lisp.sound && place(s, i, stress) === lisp.place) { t += lisp.to; hits.push(i); } else t += c; });
  return hits.length && t.length > 1 && [...t].some(isV) ? { form: t, hits } : null;
}
// The lisps someone with these words could have, with how natural each one is.
function lispsFor(forms) {
  const found = new Map();
  for (const id of forms) for (const m of slipsOf(id).list) {
    if (m.len !== 1 || m.to.length > 1) continue;
    const s = FORMS[id].s, sound = s[m.i], where = FORMS[id].where[m.i], key = where + sound + m.to;
    const e = found.get(key) || { place: where, sound, to: m.to, weight: 0, words: 0 };
    e.weight += m.weight; e.words++;
    found.set(key, e);
  }
  return [...found.values()];
}

// ---------------------------------------------------------------- talking

const LOG = Float64Array.from({ length: 256 }, (_, i) => Math.log(i + 1));

// Every way of saying a word is a "saying": who said it first, and what they had heard.
//
// `meddle` relives another run with one childhood changed:
//   { base, child, word, to }   that child mishears that word as `to`
//   { base, child, lisp }       that child has that lisp
function* talk(setting, world, seed, options, meddle) {
  const o = { ...DEFAULTS, ...options }, { WORDS, KENNINGS } = setting;
  const M = WORDS.length, P = world.people.length, T = o.mother + o.father + o.village;
  let says, from, sayings, marks, lisps, first = 0;
  if (meddle) {
    const b = meddle.base;
    first = world.lessons.findIndex(l => l.child === meddle.child);
    says = b.says.slice(); from = b.from.slice();
    sayings = b.sayings.slice(0, b.marks[first]); marks = b.marks.slice(0, first);
    lisps = b.lisps.filter(l => l.lesson < first);
  } else {
    says = new Int32Array(P * M).fill(-1); from = new Int32Array(P * M).fill(-1);
    sayings = WORDS.map((w, i) => ({ id: i, word: i, form: formOf(w.form), was: -1, by: -1, year: 0, heardFrom: -1, how: null, lisp: -1, track: [...w.form].map((_, k) => k), parts: null }));
    marks = []; lisps = [];
    for (const p of world.people) if (p.mother < 0) for (let m = 0; m < M; m++) says[p.id * M + m] = m;
  }
  const result = { seed, options: o, says, from, sayings, marks, lisps, M };

  const hForm = new Int32Array(M * T), hSaying = new Int32Array(M * T), hWho = new Int32Array(M * T), hSlip = new Int32Array(M * T);
  const cand = new Int32Array(M * T), count = new Int32Array(M * T), kinds = new Int32Array(M), score = new Float64Array(T);
  const picks = new Float64Array(M), makes = new Float64Array(M * 2), order = new Int32Array(M);

  // The sides this child has taken so far.
  const took = new Uint8Array(13 * PAIR * PAIR), tookLike = new Uint8Array(13 * 225), touched = [], touchedLike = [];
  const leaning = (a, b) => {                    // toward saying b rather than a
    const d = disputes(a, b);
    let t = 0;
    for (let i = 0; i < d.length; i += 8) {
      let u = 0, n = 0;
      for (let k = i + 2; k < i + 8 && d[k] >= 0; k += 2, n++) u += LOG[tookLike[d[k]]] - LOG[tookLike[d[k + 1]]];
      t += LOG[took[d[i]]] - LOG[took[d[i + 1]]] + (n && u / n);
    }
    return t / 2;
  };
  const takeSide = (a, b) => {                   // said b, having also heard a
    const d = disputes(a, b);
    for (let i = 0; i < d.length; i += 8) {
      if (took[d[i]] < 255) took[d[i]]++;
      touched.push(d[i]);
      for (let k = i + 2; k < i + 8 && d[k] >= 0; k += 2) { if (tookLike[d[k]] < 255) tookLike[d[k]]++; touchedLike.push(d[k]); }
    }
  };

  // What the child's own words sound like so far (only matters if `familiar` is on).
  const segN = new Float64Array(PLACES * NS), propN = new Float64Array(PLACES * NP), placeN = new Float64Array(PLACES);
  let sounds = 0, comfort = 0;
  const fits = (id, raw) => {                    // how well a word sits with the ones already settled
    const f = FORMS[id];
    let t = 0;
    for (let i = 0; i < f.seg.length; i++) {
      const n = placeN[f.where[i]] + 8;
      t += Math.log((segN[f.seg[i]] + 1) / (n + 6));
      for (let k = 3 * i; k < 3 * i + 3; k++) t += Math.log((propN[f.prop[k]] + 1) / n);
    }
    return raw ? t / 2 : (t / 2 / f.seg.length - comfort / sounds) * 5;
  };
  const adopt = id => {
    const f = FORMS[id];
    for (let i = 0; i < f.seg.length; i++) { segN[f.seg[i]]++; placeN[f.where[i]]++; }
    for (let i = 0; i < f.prop.length; i++) propN[f.prop[i]]++;
    sounds += f.seg.length;
  };

  let year = first ? world.lessons[first].year : 0;
  for (let n = first; n < world.lessons.length; n++) {
    const { child, around, mother, father, village } = world.lessons[n];
    if (world.lessons[n].year !== year) { yield { year, done: n / world.lessons.length, result }; year = world.lessons[n].year; }
    marks.push(sayings.length);

    // Listen.
    const mine = mix(seed, child);
    for (let m = 0; m < M; m++) {
      state = mix(mine, m);
      const base = m * T;
      let c = 0;
      for (let t = 0; t < T; t++) {
        const a = roll(), b = roll(), d = roll(), k = base + t;
        let who = t < o.mother ? mother : t < o.mother + o.father ? father : -1;
        if (who < 0) who = around[a * 128 | 0];
        const saying = says[who * M + m], heard = sayings[saying].form, slips = slipsOf(heard);
        let form = heard, slip = -1;
        if (b < slips.total * o.slip) {
          let left = d * slips.total;
          for (slip = 0; slip < slips.list.length - 1 && (left -= slips.list[slip].weight) > 0;) slip++;
          form = slips.ids[slip];
        }
        hForm[k] = form; hSaying[k] = saying; hWho[k] = who; hSlip[k] = slip;
        let i = base;
        while (i < base + c && cand[i] !== form) i++;
        if (i === base + c) { cand[i] = form; count[i] = 0; c++; }
        count[i]++;
      }
      kinds[m] = c;
      picks[m] = roll(); makes[2 * m] = roll(); makes[2 * m + 1] = roll();
    }

    // Words everyone agrees on come first. Then the others, in no particular order.
    state = mix(mine, 7777);
    for (let m = 0; m < M; m++) order[m] = m;
    for (let i = M - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)), x = order[i]; order[i] = order[j]; order[j] = x; }
    const chance = roll(), which = roll(), used = new Map();
    segN.fill(0); propN.fill(0); placeN.fill(0); sounds = 0;
    const settleOn = (m, pick) => {
      const f = cand[m * T + pick], end = m * T + T;
      let k = m * T;
      while (k < end && !(hForm[k] === f && hSlip[k] < 0)) k++;
      const misheard = k === end;
      if (misheard) for (k = m * T; hForm[k] !== f;) k++;
      let saying = hSaying[k];
      if (misheard) saying = say(m, sayings[saying], slipsOf(sayings[saying].form).list[hSlip[k]], child, year, hWho[k], -1);
      if (meddle && child === meddle.child && m === meddle.word) {
        const slip = slipsOf(sayings[saying].form).list.find(x => x.form === meddle.to);
        if (!slip) throw new Error(`nobody could mishear ${FORMS[sayings[saying].form].s} as ${meddle.to}`);
        result.meddled = saying = say(m, sayings[saying], slip, child, year, hWho[k], -1);
      }
      says[child * M + m] = saying; from[child * M + m] = hWho[k];
      const form = sayings[saying].form;
      if (used.has(form)) used.get(form).push(m); else used.set(form, [m]);
      if (o.familiar) adopt(form);
    };
    for (const k of touched) took[k] = 0;
    for (const k of touchedLike) tookLike[k] = 0;
    touched.length = touchedLike.length = 0;
    for (let i = 0; i < M; i++) if (kinds[order[i]] === 1) settleOn(order[i], 0);
    comfort = 0;
    if (o.familiar) for (const [form] of used) comfort += fits(form, true);
    for (let i = 0; i < M; i++) {
      const m = order[i], c = kinds[m], base = m * T;
      if (c === 1) continue;
      let top = -Infinity, total = 0, pick = 0;
      for (let j = 0; j < c; j++) {
        const f = cand[base + j];
        score[j] = o.crowd * Math.log(count[base + j]) + (j && o.side ? o.side * leaning(cand[base], f) : 0) +
          (o.familiar && sounds ? o.familiar * fits(f, false) : 0) - (used.has(f) ? o.clash : 0);
        if (score[j] > top) top = score[j];
      }
      for (let j = 0; j < c; j++) total += score[j] = Math.exp(score[j] - top);
      for (let left = picks[m] * total; pick < c - 1 && (left -= score[pick]) > 0;) pick++;
      if (o.side) for (let j = 0; j < c; j++) if (j !== pick) takeSide(cand[base + j], cand[base + pick]);
      settleOn(m, pick);
    }

    // A few children have a lisp.
    const given = meddle && child === meddle.child && meddle.lisp;
    if (given || chance < o.lisp) {
      const mineNow = [];
      for (let m = 0; m < M; m++) mineNow.push(sayings[says[child * M + m]].form);
      let lisp = given;
      if (!lisp) {
        const all = lispsFor(mineNow);
        let left = which * all.reduce((t, l) => t + l.weight, 0), k = 0;
        while (k < all.length - 1 && (left -= all[k].weight) > 0) k++;
        lisp = all[k];
      }
      const id = lisps.length, words = [];
      for (let m = 0; m < M; m++) {
        const hit = lisped(FORMS[mineNow[m]].s, lisp);
        if (!hit) continue;
        const was = sayings[says[child * M + m]];
        let track = was.track.slice();
        if (!lisp.to) track = track.filter((_, i) => !hit.hits.includes(i));
        const sid = sayings.length;
        sayings.push({ id: sid, word: m, form: formOf(hit.form), was: was.id, by: child, year, heardFrom: from[child * M + m], how: { i: hit.hits[0], len: 1, to: lisp.to, lost: lisp.sound }, lisp: id, track, parts: null });
        says[child * M + m] = sid;
        words.push(m);
      }
      lisps.push({ id, lesson: n, child, year, village, place: lisp.place, sound: lisp.sound, to: lisp.to, words });
      if (given) result.meddled = id;
      used.clear();
      for (let m = 0; m < M; m++) { const f = sayings[says[child * M + m]].form; if (used.has(f)) used.get(f).push(m); else used.set(f, [m]); }
    }

    // Two meanings, one word? Now and then, make a new word from old ones.
    if (o.make) for (const [, same] of used) if (same.length > 1) {
      const m = same[same.length - 1];
      if (makes[2 * m] >= o.make) continue;
      const ways = KENNINGS[m], parts = ways[Math.floor(makes[2 * m + 1] * ways.length)].map(p => says[child * M + p]);
      const s = parts.map(p => FORMS[sayings[p].form].s).join('');
      if (s.length > 10 || used.has(formOf(s))) continue;
      const id = sayings.length;
      sayings.push({ id, word: m, form: formOf(s), was: says[child * M + m], by: child, year, heardFrom: -1, how: null, lisp: -1, track: [...s].map(() => -1), parts, clash: same[0] });
      says[child * M + m] = id; from[child * M + m] = child;
    }
  }
  yield { year, done: 1, result };
  return result;

  function say(word, was, slip, by, year, heardFrom) {
    const id = sayings.length, { i, len, to } = slip, t = was.track;
    const mid = len === to.length ? t.slice(i, i + len) : len > to.length ? t.slice(i, i + to.length) : [...to].map(() => -1);
    sayings.push({ id, word, form: formOf(slip.form), was: was.id, by, year, heardFrom, how: { i, len, to, lost: FORMS[was.form].s.slice(i, i + len) }, lisp: -1, track: [...t.slice(0, i), ...mid, ...t.slice(i + len)], parts: null });
    return id;
  }
}
const finish = steps => { let r = steps.next(); while (!r.done) r = steps.next(); return r.value; };

const text = (result, person, word) => FORMS[result.sayings[result.says[person * result.M + word]].form].s;
const written = saying => FORMS[saying.form].s;
const possibleLisps = (result, person) => lispsFor(Array.from({ length: result.M }, (_, m) => result.sayings[result.says[person * result.M + m]].form));

return { DEFAULTS, settle, talk, finish, home, bend, waterways, mistakes, place, lisped, possibleLisps, text, written, mix, isV };
});
