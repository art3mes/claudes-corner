// A voice for the people on the river. Nothing here is recorded: there is a throat, which
// buzzes or hisses, and a mouth, which is eight echoes, three of which move as the tongue does.
//
//   Voice.speak(lines, who, take)      lines of words, each word a string of sounds -> samples, 22,050 a
//                                      second. A line can also be { words, ask: a question, after: it
//                                      follows another line }. Another `take` is the same person again.
//   Voice.of(person, year, body, ways) how someone sounds at that age. `body` is what they were born
//                                      with (BODY numbers around 0), `ways` is their accent (a number
//                                      from -1 to 1 for each of HABITS). Both come from accent.js.
//   Voice.tell(ways, words)            the same accent in plain English, strongest habit first.
//
// The tongue positions start from Klatt (1980), the throat from Fant (1995), the melody from Fujisaki (1984).
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Voice = make();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const RATE = 22050, STEP = 110, MS = RATE / 1000, FRAME = STEP / MS;      // the mouth moves every 5 ms
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t), dB = x => 10 ** (x / 20);
function dice(seed) {
  let s = seed | 0;
  const one = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { one, bell: () => Math.sqrt(-2 * Math.log(one() + 1e-12)) * Math.cos(6.2831853 * one()) };
}

// ---------------------------------------------------------------- the sounds

// The first three echoes of a man's mouth, in Hz, for each vowel.
const VOWEL = { i: [285, 2230, 2980], e: [490, 1860, 2540], a: [760, 1260, 2560], o: [470, 920, 2450], u: [320, 930, 2300], ø: [410, 1560, 2260], y: [285, 1820, 2180], ə: [510, 1420, 2480] };
const has = (group, c) => group.includes(c);
const PLACE = c => has('pbfvβmw', c) ? 'lips' : has('tdθðsznlr', c) ? 'tip' : has('ʃʒʧʤj', c) ? 'ridge' : has('kgxɣŋ', c) ? 'back' : 'throat';
const STOP = 'ptkbdg', RUB = 'fvβθðszʃʒxɣ', NOSE = 'mnŋ', FLOW = 'lrwj', QUIET = 'ptkfθsʃxhʧ';
const LONG = { a: 124, e: 114, o: 116, i: 98, u: 100, ə: 76, ø: 114, y: 100 };
const TIME = { p: 80, t: 72, k: 70, b: 64, d: 56, g: 57, f: 105, θ: 100, s: 115, ʃ: 115, x: 100, h: 62, v: 68, β: 62, ð: 60, z: 80, ʒ: 80, ɣ: 62, ʧ: 62, ʤ: 48, m: 76, n: 68, ŋ: 78, l: 62, r: 28, w: 62, j: 58 };
const NOSE_ECHO = { m: [420, 1080, 2250], n: [420, 1420, 2500], ŋ: [420, 1750, 2650] };
const GLIDE = { lips: 38, tip: 48, ridge: 58, back: 58, throat: 20 };                  // how long the tongue takes to get away

// The hiss of each rubbing or bursting sound: [Hz, width, strength] echoes, how much raw hiss
// comes through, and how loud it is next to a vowel (dB). `v` is where the tongue is heading.
const HISS = {
  f: () => [[[1500, 1800, .25], [7600, 4500, .9]], .35, -21], θ: () => [[[1700, 1200, .2], [6400, 3800, .9]], .25, -23],
  s: (v, w) => { const k = 1 - (w.s > 0 ? .22 : .1) * w.s; return [[[6100 * k, 1300, 1], [8000 * k, 1900, .8], [4300 * k, 900, .15]], 0, -11]; },
  ʃ: () => [[[2750, 450, .9], [3700, 700, .75], [5300, 1300, .35]], 0, -9],
  x: v => [[[v, 380, 1], [3500, 900, .3]], .05, -15], β: v => [[[v, 700, .6], [5000, 4500, .4]], .15, -32],
  p: () => [[[900, 900, 1], [3000, 3000, .25]], .1, -19],
  t: (v, w) => w.curl > 0 ? [[[4100 - 1300 * w.curl, 1200 - 400 * w.curl, 1], [6200 - 1900 * w.curl, 2000, .8 - .3 * w.curl]], .05, -15] : [[[4100 - 1000 * w.curl, 1200 - 1400 * w.curl, 1], [6200 - 900 * w.curl, 2000, .8]], .05 - .1 * w.curl, -15 + 4 * w.curl],
  k: v => [[[v, 300, 1], [2.1 * v, 800, .25]], 0, -12],
  breath: () => [[[620, 420, .5], [1500, 600, .7], [2600, 900, .55], [4300, 1800, .3]], .03, -31],
};
const LIKE = { v: ['f', -5], ð: ['θ', -5], z: ['s', -6], ʒ: ['ʃ', -7], ɣ: ['x', -12], β: ['β', 0], b: ['p', -8], d: ['t', -10], g: ['k', -7], ʧ: ['ʃ', 0], ʤ: ['ʃ', -4] };

// ---------------------------------------------------------------- whose voice

const BODY = 16;                                                      // how many things about a throat run in families
// What an accent is made of. Nought is how they talked in the boats; each habit can lean one way or
// the other. The last item is the sound someone needs in their words before you can hear it.
const HABITS = {
  stress: ['', 'leans on the end of every word'], tune: ['hits every word early', 'lets the tune climb late, like singing'], end: ['drops low at the end of a line', 'stays up at the end of a line'],
  swing: ['gives every syllable the same time', 'hurries over the small syllables'], drawl: ['clips the vowels short', 'draws the vowels out'], glide: ['lets the vowels go slack', 'slides the vowels upwards'],
  a: ['says “a” as in “cat”', 'says “a” far back, close to “o”', 'a'], e: ['says “e” close to “i”', 'says “e” close to “a”', 'e'], o: ['says “o” close to “u”', 'says “o” wide open', 'o'], u: ['says “u” deep and dark', 'says “u” with the tongue far forward', 'u'], i: ['has a sharp “i”', 'has a loose “i”', 'i'],
  r: ['rolls every “r”', 'has a smooth “r” that touches nothing', 'r'], throat: ['', 'says “r” in the throat', 'r'], l: ['has a light “l”', 'has a dark “l”', 'l'], air: ['lets no breath out after “p”, “t” or “k”', 'puffs after “p”, “t” and “k”'],
  curl: ['says “t” and “d” against the teeth', 'curls the tongue back for “t” and “d”'], s: ['whistles every “s”', 'says “s” close to “sh”', 's'], nose: ['', 'talks through the nose'], lift: ['keeps the voice low and level', 'talks high and lively'],
  pace: ['takes a long time over it', 'talks fast'], grip: ['has a soft, breathy voice', 'has a tight, creaky voice'],
};
const WAYS = Object.keys(HABITS), lean = x => Math.tanh(1.7 * (x || 0)) / Math.tanh(1.7);      // small leanings are easy to hear
function tell(ways, words = []) {
  const heard = WAYS.map((name, i) => [name, lean(ways[i])]), throaty = lean(ways[WAYS.indexOf('throat')]) > .35, weigh = ([name, x]) => Math.abs(x) * (HABITS[name][2] && !'rs'.includes(HABITS[name][2]) ? .75 : 1);      // one vowel is harder to notice than a tune
  return heard.filter(([name, x]) => Math.abs(x) > .5 && HABITS[name][+(x > 0)] && !(name === 'r' && throaty) && (!HABITS[name][2] || words.filter(word => word.includes(HABITS[name][2])).length > 4))
    .sort((a, b) => weigh(b) - weigh(a)).map(([name, x]) => HABITS[name][+(x > 0)]);
}
const bodyOf = id => { const roll = dice(Math.imul(id + 1, 0x9E3779B1)); return Array.from({ length: BODY }, () => clamp(roll.bell(), -2.4, 2.4)); };

// Children are high and small-mouthed. Women's voices sink a little with age, men's rise.
function of({ id = 0, sex, born }, year, body = bodyOf(id), ways = []) {
  const w = Object.fromEntries(WAYS.map((name, i) => [name, lean(ways[i])])), b = body;
  const age = year - born, f = sex === 'f', grown = clamp((age - 5) / 11), old = clamp((age - 55) / 30), mix = (child, adult) => child + (adult - child) * grown, own = .55 + .45 * grown;
  return {
    seed: id, ways: w, old,
    pitch: mix(285, f ? 200 : 113) * 2 ** ((2.7 * b[0] * own + 1.7 * w.lift) / 12) * (1 + old * (f ? -.13 : .13)),
    range: clamp(Math.exp(.24 * b[1]) * (1 + .32 * w.lift) * mix(1.35, f ? 1.4 : 1.3) * (1 - .15 * old), 1.05, 2),        // nobody real is flatter or wilder than that
    size: mix(1.36, f ? 1.165 : 1) * (1 + .048 * b[2] * own),                         // 1 is a man's mouth; more is smaller
    echo: [1 + .045 * b[3], 1 - .03 * b[3] + .025 * b[4], 1 + .035 * b[4], 1 + .055 * b[5], 1 + .055 * b[6]],
    open: clamp(mix(1.1, f ? .95 : .65) * Math.exp(.26 * b[7] - .3 * w.grip + .2 * old), .45, 2.5),        // from pressed to breathy
    breath: mix(1.1, f ? 1 : .7) * Math.exp(.5 * b[8] - .35 * w.grip + .4 * old),
    rough: (1 + 1.4 * old) * Math.exp(.4 * b[9]),
    pace: (1.24 - .14 * grown + .18 * old) * Math.exp(.1 * b[10] - .13 * w.pace),
    nose: clamp(.05 + .07 * b[11] + .2 * w.nose, 0, .5),
    damp: Math.exp(.2 * b[12]),
    hiss: 1 + .07 * b[13] + (f ? .04 : 0),
    slack: clamp(.12 + .06 * b[14] + .1 * (1 - grown), 0, .4),                        // how far unstressed vowels fall short
    creak: clamp(.5 * b[15] + .7 * w.grip - .3 - (1 - grown)),
  };
}
const PLAIN = of({ sex: 'm', born: 0 }, 30, new Array(BODY).fill(0));

// An accent's own vowels: each can lean one way or the other.
function vowels(w) {
  const pull = (c, low, high, x) => VOWEL[c].map((v, k) => v + (x < 0 ? (v - low[k]) * x : (high[k] - v) * x));
  return { ...VOWEL, i: pull('i', [262, 2330, 3100], [385, 1990, 2640], w.i), e: pull('e', [400, 2060, 2680], [610, 1720, 2480], w.e), a: pull('a', [740, 1590, 2500], [700, 1080, 2620], w.a),
    o: pull('o', [395, 790, 2400], [570, 940, 2500], w.o), u: pull('u', [300, 760, 2250], [330, 1480, 2240], w.u), ə: pull('ə', [520, 1560, 2460], [500, 1290, 2500], w.a) };
}

// Where the echoes stand while a consonant is held, next to a vowel whose second echo is `v`.
function held(c, [f1, v, f3], after, w) {
  if (c === 'h') return [f1, v, f3];
  if (c === 'w') return [300, 640, 2200];
  if (c === 'j') return [270, 2250, 3000];
  if (c === 'l') { const dark = w.l * (w.l > 0 ? 380 : 260); return after ? [340 + 40 * w.l, .2 * v + 1000 - dark, 2750] : [420, .3 * v + 560 - dark * .4, 2600]; }       // darker when nothing follows
  if (c === 'r') return w.throat > .35 ? [470, 1090, 2350] : w.r > .3 ? [370, .15 * v + 980, 1580] : [390, .3 * v + 950, 1750];
  const low = has(NOSE, c) ? 450 : has(QUIET, c) ? 320 : 240;
  switch (PLACE(c)) {
    case 'lips': return [low, .85 * v + 60, 2150];
    case 'tip': return [low, .43 * v + 1000 + 60 * w.curl, 2620 - 640 * Math.max(0, w.curl)];
    case 'ridge': return [low, .3 * v + 1350, 2700];
    default: return v > 1100 ? [low, .71 * v + 778, .71 * v + 1230] : [low, 1.15 * v + 60, 2150];
  }
}

// ---------------------------------------------------------------- how long, how strong

function plan(lines, who, roll) {
  const w = who.ways, sounds = [];
  lines.forEach((line, l) => {
    const words = line.words || line, many = words.length, beats = words.map(x => [...x].filter(c => VOWEL[c]).length);
    const small = words.map((x, k) => many > 1 && beats[k] < 2 && x.length < 4), big = words.map((_, k) => k).filter(k => !small[k]), hinge = many > 3 ? Math.round(many / 2) : 0;
    if (l || line.after) sounds.push({ c: ' ', ms: 560 + 90 * roll.bell(), end: true, breath: roll.one() < .7 });
    words.forEach((word, k) => {
      const weight = clamp((small[k] ? .42 : k === big[big.length - 1] ? 1.08 : k === big[0] ? 1 : .8) * (1 + .13 * roll.bell()), .3, 1.3);
      const letters = [...word], n = beats[k], lean = (n - 1) * clamp(.95 * w.stress + .08), push = Array.from({ length: n }, (_, i) => Math.exp(-((i - lean) ** 2) / .36)), top = Math.max(...push, 1e-9);
      const lastBeat = letters.map(c => !!VOWEL[c]).lastIndexOf(true);
      let b = -1;
      letters.forEach((c, i) => {
        const v = !!VOWEL[c], p = letters[i - 1], q = letters[i + 1];
        if (v) b++;
        const at = v ? b : Math.min(b + 1, n - 1), beat = n ? push[at] / top * weight : .4, rime = k === many - 1 && i >= lastBeat, turn = hinge && k === hinge - 1 && i >= lastBeat;
        let ms = v ? LONG[c] * (1 + (.55 + .4 * w.swing) * (beat - .5)) * (1 + .3 * w.drawl * beat) : TIME[c] * (.93 + .14 * beat);
        if (v && q && !VOWEL[q] && has(QUIET, q)) ms *= .92;
        if (!v && ((p && !VOWEL[p]) || (q && !VOWEL[q]))) ms *= .84;                                          // consonants huddle together
        if (c === 'r') { const alone = p && VOWEL[p] && q && VOWEL[q]; ms = w.throat > .35 ? 66 : w.r > .3 ? 72 : w.r < -.3 ? (alone ? 72 : 104) : alone ? 27 : i === 0 || (p && !VOWEL[p]) ? 76 : 58; }
        if (rime) ms *= v ? (i === letters.length - 1 ? 1.5 : 1.28) : 1.25; else if (turn) ms *= 1.16; else if (v && i === letters.length - 1 && many > 1) ms *= 1.05;
        ms *= Math.exp(.075 * clamp(roll.bell(), -2, 2));
        sounds.push({ c, ms, v, beat, peak: v && push[at] === top, start: i === 0, line: l, first: k === 0 && i === 0, rime, ask: line.ask, hinge: hinge && k === hinge && i === 0 });
      });
      const gap = 30 + 45 * roll.bell() - 40 * w.pace;
      if (hinge && k === hinge - 1 && gap > 25) sounds.push({ c: ' ', ms: Math.min(gap, 110) });
    });
    const span = sounds.filter(s => s.line === l), total = span.reduce((t, s) => t + s.ms, 0);
    let t = 0;
    for (const s of span) { s.t = (t + s.ms / 2) / total; t += s.ms; }
  });
  sounds.push({ c: ' ', ms: 150, end: true });
  for (const s of sounds) { s.ms *= who.pace; s.gain = s.beat === undefined ? 1 : dB(-2.8 + (3 + w.swing) * Math.min(s.beat, 1.15) - 2.2 * s.t + .7 * clamp(roll.bell(), -2, 2)); }
  return sounds;
}

// A line sets off with a swell that dies away. Every beat pushes the pitch up for a moment, sooner
// or later depending on the accent, and the end falls, hangs or climbs.
function melody(sounds, total, who, roll) {
  const w = who.ways, st = new Float32Array(total), sec = FRAME / 1000;
  const swell = (from, size, speed) => { for (let f = Math.max(0, Math.floor(from)); f < total; f++) { const t = (f - from) * sec * speed; st[f] += size * t * Math.exp(1 - t); } };
  const rise = t => t <= 0 ? 0 : 1 - (1 + t) * Math.exp(-t);
  const push = (from, to, size, speed) => { for (let f = Math.max(0, Math.floor(from)); f < total; f++) st[f] += size * (rise((f - from) * sec * speed) - rise((f - to) * sec * speed)); };
  for (let l = 0; ; l++) {
    const span = sounds.filter(s => s.line === l);
    if (!span.length) break;
    const from = span[0].at, to = span[span.length - 1].till, beats = span.filter(s => s.v), last = beats[beats.length - 1], late = w.tune * .1 / sec;
    swell(from - .16 / sec, 7 * (1 + .12 * roll.bell()), 2.2);
    for (const s of span) {
      if (s.hinge) swell(s.at - .12 / sec, 2.4, 3);
      if (s.peak && s.beat > .3) push(s.at - .06 / sec + late, s.till - .03 / sec + late * 1.2, 4.8 * s.beat * (1.1 - .4 * s.t) * (1 + .18 * roll.bell()), 15);
    }
    if (last) push(last.at + (last.ask ? .2 * (last.till - last.at) : -.02 / sec), to + 40, last.ask ? 8.5 + 1.5 * w.end : w.end > 0 ? -4 + 9 * w.end : -4 + 2 * w.end, last.ask ? 14 : 12);
  }
  let sway = 0, slow = 0, mid = 0, heard = 0;
  for (const s of sounds) if (s.c !== ' ') for (let f = s.at; f < s.till; f++) { mid += st[f]; heard++; }
  mid /= heard || 1;
  const out = new Float32Array(total), nudge = new Float32Array(total);
  sounds.forEach((s, i) => {                                        // the throat feels what the mouth is doing
    const add = (a, b, x) => { for (let f = Math.max(0, a); f < Math.min(total, b); f++) nudge[f] += x; };
    if (s.v) add(s.at, s.till, has('iuy', s.c) ? .6 : s.c === 'a' ? -.4 : 0);
    else if (has('bdgʤvzʒ', s.c)) add(s.at, s.till + 5, -1.3);
    else if (has(QUIET, s.c)) add(s.till, s.till + 8, .7);
  });
  for (let f = 0; f < total; f++) {
    slow += .07 * (3.2 * roll.bell() - slow); sway += .07 * (slow - sway);                    // nobody holds a note
    const t = f * sec, tremble = who.old * .35 * Math.sin(2 * Math.PI * 5.6 * t + who.seed);
    out[f] = who.pitch * 2 ** (((st[f] - mid) * who.range + nudge[f] + sway + tremble) / 12);
  }
  return out;
}

// ---------------------------------------------------------------- from words to a moving mouth

function speak(lines, voice, take = 0) {
  const who = { ...PLAIN, ...voice }, w = who.ways, text = lines.map(l => (l.words || l).join(' ')).join('/'), roll = dice([...text].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 0x01000193), who.seed * 7919 + take * 104729 + 17));
  const sounds = plan(lines, who, roll), V = vowels(w), K = who.size;
  let total = 0;
  for (const s of sounds) { s.at = total; total += Math.max(3, Math.round(s.ms / FRAME)); s.till = total; }
  const F = [0, 1, 2].map(() => new Float32Array(total)), buzz = new Float32Array(total), puff = new Float32Array(total), nose = new Float32Array(total).fill(who.nose), open = new Float32Array(total).fill(who.open), creak = new Float32Array(total), hisses = [];
  const near = (i, d) => { for (let j = i + d; sounds[j] && !(sounds[j].c === ' ' && sounds[j].end); j += d) if (sounds[j].v) return V[sounds[j].c]; return null; };
  const target = (i, side) => {                                 // where the mouth is as sound i begins (-1) or ends (1)
    const s = sounds[i];
    if (!s) return V.ə;
    if (s.v) return V[s.c];
    const v = near(i, side) || near(i, -side) || V.ə;
    return s.c === ' ' ? v : held(s.c, v, sounds[i + 1] && has('aeiouøyəwj', sounds[i + 1].c), w);
  };
  const pull = (a, b, x) => a.map((v, k) => v + (b[k] - v) * x);
  // A vowel is never still. In some accents it slides up and out, in others it sinks back to the middle.
  const slide = s => {
    const v = V[s.c], much = Math.min(1, s.beat) * Math.min(1, s.ms / 110), g = w.glide * much;
    if (s.c === 'ə') return [v, v];
    const out = has('eiøy', s.c) ? [290, 2230, 2900] : has('ou', s.c) ? [310, 850, 2280] : [600, 1500, 2520];
    return g > 0 ? [pull(v, V.ə, .5 * g), pull(v, out, .12 + .73 * g)] : [pull(v, out, -.25 * g), pull(v, V.ə, .1 - .55 * g)];
  };

  sounds.forEach((s, i) => {
    const { c, at, till, gain } = s, n = till - at, prev = sounds[i - 1], next = sounds[i + 1], a = target(i, -1), b = target(i, 1);
    const airy = next && (next.v || has(FLOW + NOSE, next.c));
    // the mouth
    if (s.v) {
      const [g0, g1] = slide(s), weak = who.slack * (1 + .5 * w.swing) * (1.25 - Math.min(1.1, s.beat)), before = near(i, -1), behind = near(i, 1);      // unstressed vowels fall short
      const enter = prev ? prev.v ? pull(g0, V[prev.c], .5) : target(i - 1, 1) : g0, leave = next ? next.v ? pull(g1, V[next.c], .5) : target(i + 1, -1) : g1;
      const slow = x => !x || x.c === ' ' ? 1 : x.v ? 70 : x.c === 'r' && w.r > .3 ? 90 : has('wj', x.c) ? 88 : has('lr', x.c) ? 58 : GLIDE[PLACE(x.c)] * 1.1;
      const far = prev && !prev.v && prev.c !== ' ' && PLACE(prev.c) !== 'lips' && g0[1] < 1100 ? 2 : 1;                  // a long way back to o and u
      const p = Math.min(slow(prev) * far * Math.sqrt(who.pace) / FRAME, n * .72), q = Math.min(slow(next) * Math.sqrt(who.pace) / FRAME, n * .55);
      for (let f = 0; f < n; f++) {
        const u = (f + .5) / n, x = 1 - smooth((f + .5) / p), y = 1 - smooth((n - f - .5) / q);
        for (let k = 0; k < 3; k++) {
          let g = g0[k] + (g1[k] - g0[k]) * u;
          if (k === 1) { if (before) g += (before[1] - g) * .1 * (1 - u); if (behind) g += (behind[1] - g) * .12 * u; }              // each vowel leans towards its neighbours
          g += (V.ə[k] - g) * weak;
          F[k][at + f] = g + (enter[k] - g) * x + (leave[k] - g) * y * (1 - x);
        }
      }
    } else if (NOSE_ECHO[c]) for (let f = 0; f < n; f++) for (let k = 0; k < 3; k++) F[k][at + f] = NOSE_ECHO[c][k];      // the tongue is in place, but the sound goes round it
    else for (let f = 0; f < n; f++) for (let k = 0; k < 3; k++) F[k][at + f] = a[k] + (b[k] - a[k]) * (n > 1 ? f / (n - 1) : 0);

    // the throat
    const set = (track, from, to, v) => { for (let f = Math.max(0, from); f < Math.min(total, to); f++) track[f] = v; };
    const hiss = (kind, start, len, extra = 0, up = 12, down = 14, heading = b[1]) => { const [name, less] = LIKE[kind] || [kind, 0], [bands, raw, level] = HISS[name](heading * K * who.echo[1], w); hisses.push({ at: start, ms: len, bands, raw, level: level + less + extra + 1.2 * roll.bell() * .6 + 10 * Math.log10(gain), up, down, voiced: !has(QUIET, kind) && kind !== 'breath' }); };
    if (s.v) {
      for (let f = 0; f < n; f++) { buzz[at + f] = gain * (.7 + .3 * Math.sin(Math.PI * Math.min(1, (f + 1) / n * 1.12))); open[at + f] = who.open * (1.22 - .24 * Math.min(1.1, s.beat)); }
      const wide = f => .55 + .45 * smooth(f), much = .25 + .55 * Math.max(0, w.nose);                        // the nose opens early for m and n, and closes late
      if (next && has(NOSE, next.c)) for (let f = 0; f < n; f++) nose[at + f] = Math.max(nose[at + f], much * wide((f / n - .5) * 2) * smooth((f / n - .75 + .7 * much) * 3));
      if (prev && has(NOSE, prev.c)) for (let f = 0; f < n; f++) nose[at + f] = Math.max(nose[at + f], .7 * much * (1 - smooth(f / n * 2.2)));
    } else if (c === 'h') { set(puff, at, till, .22 * gain); if (prev && prev.v) set(buzz, at, till, .14 * gain); set(open, at, till, 2.4); }
    else if (has(STOP, c) || has('ʧʤ', c)) {
      const quiet = has(QUIET, c), t = till * FRAME, air = 1 + (w.air > 0 ? .8 : .78) * w.air;
      if (!quiet) set(buzz, !prev || prev.c === ' ' ? till - Math.round(6 - 5 * w.air) : at, till, .2 * gain * (1 - .4 * Math.max(0, w.air)));
      if (has('ʧʤ', c)) { const len = c === 'ʧ' ? 75 : 48; hiss(c, t, len * who.pace, 0, 3, 18); if (airy) s.late = len * .9; }
      else {
        const [len, fall] = { k: [40, 30], t: [38, 30], g: [20, 14], d: [16, 11], p: [14, 11], b: [9, 7] }[c]; hiss(c, t, len, airy ? 0 : -6, has('kg', c) ? 4 : 1.5, fall);
        if (c === 'g' && airy) s.late = 12;
        if (quiet) s.late = airy ? ({ p: 38, t: 48, k: 54 })[c] * (s.start ? 1 : .35 + .6 * Math.min(1, s.beat)) * air : 0;
      }
      if (!airy && next && next.c === ' ' && quiet) s.tail = true;
    } else if (has(RUB, c)) {
      hiss(c, at * FRAME, n * FRAME, 0, 18, 16);
      if (!has(QUIET, c)) set(buzz, at, till, (has('βɣð', c) ? .5 : .34) * gain);
    } else if (has(NOSE, c)) { set(buzz, at, till, .5 * gain); set(nose, at, till, 1); }
    else if (c === 'r') {
      if (w.throat > .35) { hiss('ɣ', at * FRAME, n * FRAME, 3 + 6 * w.throat, 14, 14, 1150); for (let f = 0; f < n; f++) buzz[at + f] = gain * (.5 + .16 * Math.sin(2 * Math.PI * f * FRAME / 41)); }
      else if (w.r > .3) set(buzz, at, till, .72 * gain);
      else for (let f = 0; f < n; f++) { const beat = n <= 7 ? 1 : (f * FRAME % 36) < 17; buzz[at + f] = gain * (beat ? .16 : .75); }
    } else if (c !== ' ') set(buzz, at, till, (c === 'l' ? .5 : .7) * gain);
    if (s.breath) { const len = 250 + 90 * roll.one(); hiss('breath', till * FRAME - len - 70, len, 2 * roll.bell(), 130, 60, 1500); }
  });

  // Nobody starts humming at full strength.
  sounds.forEach((s, i) => { if (s.c !== ' ' && buzz[s.at] > .25 && (!i || sounds[i - 1].c === ' ')) for (let f = 0; f < 8 && s.at + f < total; f++) { buzz[s.at + f] *= smooth((f + .8) / 8); open[s.at + f] += .7 * (1 - f / 8); } });

  sounds.forEach((s, i) => {
    const next = sounds[i + 1];
    // After a hard p, t or k the breath comes before the buzz.
    if (s.late && next) { const m = Math.round(s.late / FRAME); for (let f = 0; f < m + 4 && next.at + f < next.till; f++) { if (f < m) { buzz[next.at + f] = 0; puff[next.at + f] = (has('ʧʤ', s.c) ? .04 : .34 - .18 * f / m) * s.gain; } else buzz[next.at + f] *= smooth((f - m + 1) / 5); open[next.at + f] += .8; } }
    if (s.tail && next) for (let f = 0; f < 10 && next.at + f < next.till; f++) { puff[next.at + f] = .09 * (1 - f / 10); for (let k = 0; k < 3; k++) F[k][next.at + f] = F[k][s.till - 1]; }
    // The last vowel of a line runs out of breath, or creaks.
    if ((s.v || has(NOSE + FLOW, s.c)) && next && next.c === ' ' && next.end) {
      const m = Math.min(26, Math.round((s.till - s.at) * .75));
      for (let f = 0; f < m; f++) { const u = (f + 1) / m, x = s.till - 1 - f; buzz[x] *= .1 + .9 * smooth(u); open[x] += .8 * (1 - u) * (1 - who.creak); puff[x] = Math.max(puff[x], .035 * who.breath * (1 - u) * smooth(f / 6)); if (!s.ask && w.end < .35) creak[x] = who.creak * smooth(1.3 * (1 - u)); }
    }
  });

  const pitch = melody(sounds, total, who, roll);
  const soften = (track, k) => { const old = track.slice(); for (let f = 0; f < total; f++) { let t = 0, m = 0; for (let d = -k; d <= k; d++) if (f + d >= 0 && f + d < total) { const u = k + 1 - Math.abs(d); t += old[f + d] * u; m += u; } track[f] = t / m; } };
  soften(buzz, 1); soften(puff, 1); soften(nose, 3); soften(open, 3); for (const f of F) soften(f, 2);

  return sing({ who, total, F, buzz, puff, nose, pitch, open, creak, hisses, roll });
}

// ---------------------------------------------------------------- the throat

// One cycle of the vocal folds, as the mouth feels it: they blow apart, then snap shut. A single
// number runs from pressed (.4) to breathy (2.8). Every cycle is stored from snap to snap, so that a
// throat which changes shape does not lose its beat.
const FINE = 512, BRIGHT = .5;                                       // a trained speaker snaps harder than Fant's formula says
let folds = null;
function cycles() {
  return folds ||= Array.from({ length: 25 }, (_, r) => {
    const Rd = .4 + r / 10, slow = (-1 + 4.8 * Rd) / 100, Ra = slow * BRIGHT, Rk = (22.4 + 11.8 * Rd) / 100, Rg = Rk / (4 * (.11 * Rd / (.5 + 1.2 * Rk) - slow));
    const tp = 1 / (2 * Rg), te = tp * (1 + Rk), wg = Math.PI / tp, rest = 1 - te;
    const solve = (g, a, b) => { for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (g(m) > 0 === g(a) > 0) a = m; else b = m; } return (a + b) / 2; };
    const e = solve(x => x * Ra - 1 + Math.exp(-x * rest), 1e-3 + (1 / Ra) * .05, 1.001 / Ra), back = -((1 - Math.exp(-e * rest)) / e - rest * Math.exp(-e * rest)) / (e * Ra);
    const area = a => -(Math.exp(a * te) * (a * Math.sin(wg * te) - wg * Math.cos(wg * te)) + wg) / (a * a + wg * wg) / (Math.exp(a * te) * Math.sin(wg * te)) + back, a = solve(area, -40, 120);
    const push = new Float32Array(FINE + 2), flow = new Float32Array(FINE + 2);
    let sum = 0, top = 1e-9;
    for (let k = 0; k < FINE; k++) {
      const t = k / FINE, x = t < te ? -Math.exp(a * (t - te)) * Math.sin(wg * t) / Math.sin(wg * te) : -(Math.exp(-e * (t - te)) - Math.exp(-e * rest)) / (e * Ra), j = Math.round(((t - te + 1) % 1) * FINE) % FINE;
      sum += x; push[j] = x; flow[j] = Math.max(0, sum); top = Math.max(top, sum);
    }
    for (const x of [push, flow]) { x[FINE] = x[0]; x[FINE + 1] = x[1]; }
    return { push, flow: flow.map(x => x / top) };
  });
}

const ROOM = .04;
function sing({ who, total, F, buzz, puff, nose, pitch, open, creak, hisses, roll }) {
  const N = total * STEP, out = new Float32Array(N), gape = new Float32Array(N), K = who.size, E = who.echo, folds = cycles();
  let seed = 12345 + who.seed * 31;
  const noise = () => { seed = Math.imul(seed, 1664525) + 1013904223 | 0; return seed / 2147483648; };
  const echo = () => ({ a: 0, b: 0, c: 0, y1: 0, y2: 0 });
  const tune = (r, f, w) => { r.c = -Math.exp(-2 * Math.PI * w / RATE); r.b = 2 * Math.exp(-Math.PI * w / RATE) * Math.cos(2 * Math.PI * Math.min(f, RATE * .48) / RATE); r.a = 1 - r.b - r.c; };
  const ring = (r, x) => { const y = r.a * x + r.b * r.y1 + r.c * r.y2; r.y2 = r.y1; r.y1 = y; return y; };

  const mouth = Array.from({ length: 8 }, echo), hum = echo(), zero = echo(), gap = { a: 1, b: 0, c: 0, x1: 0, x2: 0 };
  const high = Array.from({ length: 5 }, (_, k) => (3350 + 980 * k) * K * (E[3 + k] || 1)), top = 1 - Math.exp(-2 * Math.PI * 6000 / RATE);
  high.forEach((f, k) => tune(mouth[3 + k], f, (140 + 75 * k) * who.damp));               // the ones that stay put
  tune(hum, 270 * K, 100);
  let phase = 0, speed = who.pitch / RATE, wind = 0, size = 1, dc = 0, before = 0, wander = 0, fade = 0, turn = 0, shape = folds[6], wide = false;
  for (let f = 0; f < total; f++) {
    const g = Math.min(total - 1, f + 1), voiced = buzz[f] > .02 || buzz[g] > .02, b0 = buzz[f], b1 = buzz[g], p0 = puff[f], p1 = puff[g];
    let f1 = 500, w1 = 80;
    for (let n = 0; n < STEP; n++) {
      const u = n / STEP, i = f * STEP + n;
      phase += speed;
      if (phase >= 1) {                                            // no two cycles are the same
        phase -= 1; turn++;
        const c = creak[f], odd = turn & 1, hz = pitch[f] + (pitch[g] - pitch[f]) * u;
        wander += -.12 * wander + .0016 * roll.bell(); fade += -.1 * fade + .02 * roll.bell();
        speed = hz / RATE * (1 + who.rough * (.003 * roll.bell() + wander)) * (1 - c * (.38 + .16 * odd + .09 * roll.bell()));
        size = (1 + who.rough * (.03 * roll.bell() + fade)) * (1 - .4 * c * odd);
        shape = folds[clamp(Math.round((open[f] - .4) * 10 + .6 * roll.bell() - 4 * c), 0, 24)];
      }
      const x0 = phase * FINE, k0 = x0 | 0, d0 = x0 - k0, air = shape.flow[k0], now = air > .3;
      if (n % 22 === 0 || now !== wide) {                          // the mouth itself moves every millisecond, or it clicks
        const at = track => track[f] + (track[g] - track[f]) * u, nasal = at(nose);
        if (n % 22 === 0) {
          const f2 = at(F[1]) * K * E[1], f3 = Math.max(at(F[2]) * K * E[2], f2 + 180);
          f1 = Math.max(at(F[0]) * K * E[0], at(pitch) * 1.05); w1 = (voiced ? 46 + f1 * .035 + 60 * nasal : 200) * who.damp;
          tune(mouth[1], f2, (48 + f2 * .02 + 200 * nasal) * who.damp); tune(mouth[2], f3, (70 + f3 * .02 + 200 * nasal) * who.damp);
          tune(zero, (270 + 200 * nasal) * K, 100);                // opening the nose moves this hole away from the hum
          gap.a = 1 / zero.a; gap.b = -zero.b / zero.a; gap.c = -zero.c / zero.a;
        }
        wide = now;
        tune(mouth[0], wide ? f1 * 1.02 : f1, wide ? w1 * 1.7 : w1);                       // while the throat is open, sound leaks back down it
      }
      gape[i] = .3 + .7 * air;
      wind += top * (noise() - wind);
      const x = ((shape.push[k0] + (shape.push[k0 + 1] - shape.push[k0]) * d0) * size + wind * (.12 + air) * .1 * who.breath) * (b0 + (b1 - b0) * u) + wind * .6 * (p0 + (p1 - p0) * u);
      let y = ring(hum, x);
      const z = gap.a * y + gap.b * gap.x1 + gap.c * gap.x2; gap.x2 = gap.x1; gap.x1 = y; y = z;
      for (let k = 0; k < 8; k++) if (k < 3 || high[k - 3] < RATE * .47) y = ring(mouth[k], y);
      dc += .006 * (y - dc);
      out[i] = y - dc;
    }
  }

  // How loud are the vowels? The hisses are set against that.
  let power = 0, count = 0;
  for (let f = 0; f < total; f++) if (buzz[f] > .6) for (let n = 0; n < STEP; n++) { power += out[f * STEP + n] ** 2; count++; }
  const loud = Math.sqrt(power / (count || 1)) || .1;
  for (const h of hisses) {
    const from = Math.round(h.at * MS), len = Math.round(h.ms * MS), bands = h.bands.map(([hz, w, g]) => { const r = echo(); tune(r, hz * (hz > 3000 ? (1 + (K - 1) * .35) * who.hiss : 1), w); return [r, g]; }), sound = new Float32Array(len);
    let e = 0;
    for (let i = -200; i < len; i++) {
      const x = noise();
      let y = x * h.raw;
      for (const [r, g] of bands) y += ring(r, x) * g / Math.sqrt(r.a);
      if (i >= 0) { sound[i] = y; e += y * y; }
    }
    const gain = loud * dB(h.level) / (Math.sqrt(e / len) || 1);
    for (let i = 0; i < len && from + i < N; i++) if (from + i >= 0) out[from + i] += sound[i] * gain * smooth(i / MS / h.up) * smooth((len - i) / MS / h.down) * (h.voiced ? .4 + .6 * gape[from + i] : 1);
  }

  // A small room, so that the gaps inside words are not dead silence.
  const wet = new Float32Array(N);
  for (const [ms, keep] of [[23.1, .52], [29.3, .47], [34.7, .43], [41.9, .38]]) {
    const d = Math.round(ms * MS), line = new Float32Array(d);
    let j = 0, soft = 0;
    for (let i = 0; i < N; i++) { const y = line[j]; soft += .45 * (y - soft); line[j] = out[i] + soft * keep; wet[i] += y; if (++j === d) j = 0; }
  }
  for (let i = 0; i < N; i++) out[i] += wet[i] * ROOM;

  // Everybody is equally loud, and the few peaks that stick out are rounded off.
  const thin = clamp(.5 - 1.2 * (K - 1), .05, .6), part = Math.round(20 * MS), energy = [];
  for (let i = 0; i < N; i++) { const y = out[i] - thin * before; before = out[i]; out[i] = y; energy[i / part | 0] = (energy[i / part | 0] || 0) + y * y / part; }
  const floor = Math.max(...energy) * .03, awake = energy.filter(e => e > floor), gain = .17 / Math.sqrt(awake.reduce((a, b) => a + b, 0) / (awake.length || 1) || 1);
  for (let i = 0; i < N; i++) { const y = out[i] * gain, a = Math.abs(y); out[i] = a > .6 ? Math.sign(y) * (.6 + .35 * Math.tanh((a - .6) / .35)) : y; }
  return out;
}

return { RATE, speak, of, tell, VOWEL, BODY, WAYS };
});
