// A voice for the people on the river. Nothing here is recorded: there is a throat, which
// buzzes or hisses, and a mouth, which is eight echoes, three of which move as the tongue does.
//
//   Voice.speak(lines, who)   lines of words, each a string of sounds -> samples, 22,050 a second
//   Voice.of(person, year)    how someone sounds at that age
//
// The tongue positions start from the tables in Klatt (1980), who built a voice this way.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Voice = make();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const RATE = 22050, STEP = 110, MS = RATE / 1000, FRAME = STEP / MS;      // the mouth moves every 5 ms

// The first three echoes of a man's mouth, in Hz, for each vowel.
const VOWEL = { i: [285, 2230, 2980], e: [490, 1860, 2540], a: [760, 1260, 2560], o: [470, 920, 2450], u: [320, 930, 2300], ø: [410, 1560, 2260], y: [285, 1820, 2180], ə: [510, 1420, 2480] };
const has = (group, c) => group.includes(c);
const PLACE = c => has('pbfvβmw', c) ? 'lips' : has('tdθðsznlr', c) ? 'tip' : has('ʃʒʧʤj', c) ? 'ridge' : has('kgxɣŋ', c) ? 'back' : 'throat';
const STOP = 'ptkbdg', RUB = 'fvβθðszʃʒxɣ', NOSE = 'mnŋ', FLOW = 'lrwj', QUIET = 'ptkfθsʃxhʧ';

// Where the echoes stand while a consonant is held, next to a vowel whose second echo is `v`.
function held(c, [f1, v, f3], after = true) {
  if (c === 'h') return [f1, v, f3];
  if (c === 'w') return [300, 640, 2200];
  if (c === 'j') return [270, 2250, 3000];
  if (c === 'l') return after ? [340, .2 * v + 1000, 2750] : [420, .3 * v + 560, 2600];       // darker when nothing follows
  if (c === 'r') return [390, .3 * v + 950, 1750];
  const low = has(NOSE, c) ? 450 : has(QUIET, c) ? 320 : 240;
  switch (PLACE(c)) {
    case 'lips': return [low, .85 * v + 60, 2150];
    case 'tip': return [low, .43 * v + 1000, 2620];
    case 'ridge': return [low, .3 * v + 1350, 2700];
    default: return v > 1100 ? [low, .71 * v + 778, .71 * v + 1230] : [low, 1.15 * v + 60, 2150];
  }
}

// The hiss of each rubbing or bursting sound: [Hz, width, strength] echoes, how much raw hiss
// comes through, and how loud it is next to a vowel (dB). `v` is where the tongue is heading.
const HISS = {
  f: () => [[[1500, 1800, .25], [7600, 4500, .9]], .35, -21], θ: () => [[[1700, 1200, .2], [6400, 3800, .9]], .25, -23],
  s: () => [[[6100, 1300, 1], [8000, 1900, .8], [4300, 900, .15]], 0, -11], ʃ: () => [[[2750, 450, .9], [3700, 700, .75], [5300, 1300, .35]], 0, -9],
  x: v => [[[v, 380, 1], [3500, 900, .3]], .05, -15], β: v => [[[v, 700, .6], [5000, 4500, .4]], .15, -32],
  p: () => [[[900, 900, 1], [3000, 3000, .25]], .1, -19], t: () => [[[4100, 1200, 1], [6200, 2000, .8]], .05, -11], k: v => [[[v, 300, 1], [2.1 * v, 800, .25]], 0, -12],
};
const LIKE = { v: ['f', -5], ð: ['θ', -5], z: ['s', -6], ʒ: ['ʃ', -7], ɣ: ['x', -12], β: ['β', 0], b: ['p', -5], d: ['t', -5], g: ['k', -4], ʧ: ['ʃ', 0], ʤ: ['ʃ', -4] };
const TIME = { p: 78, t: 70, k: 68, b: 62, d: 55, g: 55, f: 105, θ: 100, s: 115, ʃ: 115, x: 100, h: 62, v: 68, β: 62, ð: 60, z: 80, ʒ: 80, ɣ: 62, ʧ: 62, ʤ: 48, m: 78, n: 70, ŋ: 80, l: 64, r: 26, w: 62, j: 58 };
const NOSE_ECHO = { m: [420, 1080, 2250], n: [420, 1420, 2500], ŋ: [420, 1750, 2650] };
const GLIDE = { lips: 38, tip: 48, ridge: 58, back: 58, throat: 20 };                  // how long the tongue takes to get away

// ---------------------------------------------------------------- whose voice

// Children are high and small-mouthed. Women's voices sink a little with age, men's rise.
function of({ id, sex, born }, year) {
  const age = year - born, own = n => { let h = Math.imul(id + 1, 0x9E3779B1) ^ Math.imul(n, 0x85EBCA6B); h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D); return ((h ^ h >>> 13) >>> 0) / 4294967296 * 2 - 1; };
  const f = sex === 'f', grown = Math.min(1, Math.max(0, (age - 5) / 11)), old = Math.min(1, Math.max(0, (age - 55) / 30));
  const mix = (a, b) => a + (b - a) * grown;
  return {
    pitch: mix(295, f ? 205 : 116) * (1 + .13 * own(1)) * (1 + old * (f ? -.12 : .12)),
    size: mix(1.36, f ? 1.16 : 1) * (1 + .04 * own(2)),                                // 1 is a man's mouth; more is smaller
    breath: mix(.5, f ? .45 : .2) + .2 * own(3) * .5 + old * .35,
    shake: .6 + old * 1.6,
    pace: (1.08 - .08 * grown + old * .18) * (1 + .07 * own(4)),
  };
}
const ROOM = .04;
const MAN = { pitch: 115, size: 1, breath: .2, shake: .6, pace: 1 };

// ---------------------------------------------------------------- from words to a moving mouth

function plan(lines, who) {
  const sounds = [], rest = (ms, end) => sounds.push({ c: ' ', ms, end });
  lines.forEach((line, l) => {
    const words = line.words || line, first = sounds.length;
    if (l) rest(420, true);
    words.forEach((w, k) => {
      if (k) rest(k % 4 ? 34 : 70);
      const beat = [...w].findIndex(c => VOWEL[c]);
      [...w].forEach((c, i) => {
        const last = i === w.length - 1, end = last && k === words.length - 1, v = !!VOWEL[c], a = w[i - 1], b = w[i + 1];
        let ms = v ? (i === beat ? 138 : last ? 112 : 86) * (c === 'ə' ? .72 : c === 'a' ? 1.08 : c === 'i' || c === 'u' || c === 'y' ? .92 : 1) : TIME[c];
        if (v && b && !VOWEL[b] && has(QUIET, b) && i === beat) ms *= .88;
        if (!v && ((a && !VOWEL[a]) || (b && !VOWEL[b]))) ms *= .82;                       // consonants huddle together
        if (c === 'r') ms = i === 0 || (a && !VOWEL[a]) ? 76 : last ? 66 : !VOWEL[b] ? 52 : 26;          // a trill at the edges of a word, a tap between vowels
        if (end) ms *= v ? 1.45 : 1.25;
        sounds.push({ c, ms, v, beat: i === beat, start: i === 0, last, end, word: k, words: words.length });
      });
    });
    const span = sounds.slice(first), total = span.reduce((t, s) => t + s.ms, 0);
    let t = 0;
    for (const s of span) { s.from = t / total; t += s.ms; s.to = t / total; s.ask = line.ask; }
  });
  rest(120, true);
  for (const s of sounds) s.ms *= who.pace;
  return sounds;
}

const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const dB = x => 10 ** (x / 20);

function speak(lines, voice) {
  const who = { ...MAN, ...voice }, sounds = plan(lines, who), K = who.size;
  let total = 0;
  for (const s of sounds) { s.at = total; total += Math.max(3, Math.round(s.ms / FRAME)); s.till = total; }
  const F = [0, 1, 2].map(() => new Float32Array(total)), buzz = new Float32Array(total), puff = new Float32Array(total), nose = new Float32Array(total), pitch = new Float32Array(total), hisses = [];
  const near = (i, d) => { for (let j = i + d; sounds[j] && !(sounds[j].c === ' ' && sounds[j].end); j += d) if (sounds[j].v) return VOWEL[sounds[j].c]; return null; };
  const target = (i, side) => {                                 // where the mouth is as sound i begins (-1) or ends (1)
    const s = sounds[i];
    if (!s) return VOWEL.ə;
    if (s.v) return VOWEL[s.c];
    const v = near(i, side) || near(i, -side) || VOWEL.ə;
    return s.c === ' ' ? v : held(s.c, v, sounds[i + 1] && has('aeiouøyəwj', sounds[i + 1].c));
  };

  sounds.forEach((s, i) => {
    const { c, at, till } = s, n = till - at, prev = sounds[i - 1], next = sounds[i + 1], a = target(i, -1), b = target(i, 1);
    const airy = next && (next.v || has(FLOW + NOSE, next.c));
    // the mouth
    if (s.v) {
      const goal = VOWEL[c], enter = prev ? prev.v ? goal.map((f, k) => (f + VOWEL[prev.c][k]) / 2) : target(i - 1, 1) : goal, leave = next ? next.v ? goal.map((f, k) => (f + VOWEL[next.c][k]) / 2) : target(i + 1, -1) : goal;
      const slow = x => !x || x.c === ' ' ? 1 : x.v ? 70 : has('wj', x.c) ? 88 : has('lr', x.c) ? 55 : GLIDE[PLACE(x.c)];
      const far = prev && !prev.v && prev.c !== ' ' && PLACE(prev.c) !== 'lips' && goal[1] < 1100 ? 2.2 : 1;                // a long way back to o and u
      const p = Math.min(slow(prev) * far / FRAME, n * .72), q = Math.min(slow(next) / FRAME, n * .5), weak = s.beat ? 0 : .14;      // unstressed vowels fall short
      for (let f = 0; f < n; f++) {
        const x = 1 - smooth((f + .5) / p), y = 1 - smooth((n - f - .5) / q);
        for (let k = 0; k < 3; k++) { const g = goal[k] + (VOWEL.ə[k] - goal[k]) * weak; F[k][at + f] = g + (enter[k] - g) * x + (leave[k] - g) * y * (1 - x); }
      }
    } else if (NOSE_ECHO[c]) for (let f = 0; f < n; f++) for (let k = 0; k < 3; k++) F[k][at + f] = NOSE_ECHO[c][k];      // the tongue is in place, but the sound goes round it
    else for (let f = 0; f < n; f++) for (let k = 0; k < 3; k++) F[k][at + f] = a[k] + (b[k] - a[k]) * (n > 1 ? f / (n - 1) : 0);

    // the throat
    const set = (track, from, to, v) => { for (let f = Math.max(0, from); f < Math.min(total, to); f++) track[f] = v; };
    const hiss = (kind, start, len, extra = 0, rise = 12, fall = 14, heading = b[1]) => { const [name, less] = LIKE[kind] || [kind, 0], [bands, raw, level] = HISS[name](heading * K); hisses.push({ at: start, ms: len, bands, raw, level: level + less + extra, rise, fall, voiced: !has(QUIET, kind) }); };
    const loud = dB(s.beat ? 0 : -3);
    if (s.v) for (let f = 0; f < n; f++) buzz[at + f] = loud * (.72 + .28 * Math.sin(Math.PI * Math.min(1, (f + 1) / n * 1.15)));
    else if (c === 'h') { set(puff, at, till, .22); if (prev && prev.v) set(buzz, at, till, .12); }
    else if (has(STOP, c) || has('ʧʤ', c)) {
      const quiet = has(QUIET, c), t = till * FRAME;
      if (!quiet) set(buzz, !prev || prev.c === ' ' ? till - 5 : at, till, .2);
      if (has('ʧʤ', c)) { const len = c === 'ʧ' ? 75 : 48; s.rub = len; hiss(c, t, len * who.pace, 0, 3, 18); if (airy) s.late = len * .9; }
      else {
        hiss(c, t, c === 'k' ? 20 : c === 'g' ? 14 : c === 't' ? 17 : 8, airy ? c === 't' ? -3 : 0 : -6, has('kg', c) ? 4 : 1, has('kg', c) ? 12 : 7);
        if (c === 'g' && airy) s.late = 12;
        if (quiet) s.late = airy ? (s.start || (next && next.beat) ? { p: 38, t: 48, k: 54 }[c] : { p: 14, t: 20, k: 26 }[c]) : 0;
      }
      if (!airy && next && next.c === ' ' && quiet) s.tail = true;
    } else if (has(RUB, c)) {
      hiss(c, at * FRAME, n * FRAME, 0, 18, 16);
      if (!has(QUIET, c)) set(buzz, at, till, has('βɣð', c) ? .5 : .34);
    } else if (has(NOSE, c)) { set(buzz, at, till, .5); set(nose, at, till, 1); }
    else if (c === 'r') for (let f = 0; f < n; f++) { const beat = n <= 7 ? 1 : (f * FRAME % 37) < 17; buzz[at + f] = beat ? .16 : .75; }
    else if (c !== ' ') set(buzz, at, till, c === 'l' ? .48 : .7);
  });

  // Nobody starts humming at full strength.
  sounds.forEach((s, i) => { if (s.c !== ' ' && buzz[s.at] > .3 && (!i || sounds[i - 1].c === ' ')) for (let f = 0; f < 6; f++) buzz[s.at + f] *= smooth((f + .7) / 6); });

  // After a hard p, t or k the breath comes before the buzz.
  sounds.forEach((s, i) => {
    const next = sounds[i + 1];
    if (s.late && next) for (let f = 0; f < s.late / FRAME && next.at + f < next.till; f++) { buzz[next.at + f] = 0; puff[next.at + f] = has('ʧʤ', s.c) ? .04 : .2; }
    if (s.tail && next) for (let f = 0; f < 10 && next.at + f < next.till; f++) { puff[next.at + f] = .09 * (1 - f / 10); for (let k = 0; k < 3; k++) F[k][next.at + f] = F[k][s.till - 1]; }
    if (s.v && next && next.c === ' ') { const m = Math.min(18, Math.round((s.till - s.at) * .6)); for (let f = 0; f < m; f++) buzz[s.till - 1 - f] *= smooth((f + 1) / m) * .85 + .15 * (f + 1) / m; }
  });

  // The tune: each word leans on its first vowel, the line sinks, and a question climbs at the end.
  let level = 1;
  for (const s of sounds) for (let f = s.at; f < s.till; f++) {
    const t = s.from === undefined ? 1 : s.from + (s.to - s.from) * (f - s.at) / (s.till - s.at);
    let goal = s.c === ' ' && s.end ? 1.08 : 1.1 - .2 * t + (s.beat ? .16 * (1 - .4 * t) : 0);
    if (s.ask && t > .72) goal += (t - .72) * 1.5; else if (t > .88) goal -= (t - .88) * .9;
    level += (goal - level) * .11;
    pitch[f] = who.pitch * level;
  }
  const soften = (track, k) => { const old = track.slice(); for (let f = 0; f < total; f++) { let t = 0, w = 0; for (let d = -k; d <= k; d++) if (f + d >= 0 && f + d < total) { const u = k + 1 - Math.abs(d); t += old[f + d] * u; w += u; } track[f] = t / w; } };
  soften(buzz, 1); soften(puff, 1); soften(nose, 3); for (const f of F) soften(f, 2);

  return sing({ who, total, F, buzz, puff, nose, pitch, hisses });
}

// ---------------------------------------------------------------- from a moving mouth to sound

function sing({ who, total, F, buzz, puff, nose, pitch, hisses }) {
  const N = total * STEP, out = new Float32Array(N), open = new Float32Array(N), K = who.size;
  let seed = 12345;
  const noise = () => { seed = Math.imul(seed, 1664525) + 1013904223 | 0; return seed / 2147483648; };
  const echo = () => ({ a: 0, b: 0, c: 0, y1: 0, y2: 0 });
  const tune = (r, f, w) => { r.c = -Math.exp(-2 * Math.PI * w / RATE); r.b = 2 * Math.exp(-Math.PI * w / RATE) * Math.cos(2 * Math.PI * Math.min(f, RATE * .48) / RATE); r.a = 1 - r.b - r.c; };
  const ring = (r, x) => { const y = r.a * x + r.b * r.y1 + r.c * r.y2; r.y2 = r.y1; r.y1 = y; return y; };

  const mouth = Array.from({ length: 8 }, echo), hum = echo(), zero = echo(), gap = { a: 1, b: 0, c: 0, x1: 0, x2: 0 };
  const tilt = 1 - Math.exp(-2 * Math.PI * (4200 - 2200 * who.breath) / RATE), top = 1 - Math.exp(-2 * Math.PI * 5200 / RATE);
  for (let k = 3; k < 8; k++) tune(mouth[k], (3350 + 980 * (k - 3)) * K, 220 + 110 * (k - 3));       // the ones that stay put
  tune(hum, 270 * K, 100);
  let phase = 0, period = RATE / who.pitch, dull = 0, duller = 0, wind = 0, size = 1, dc = 0, before = 0;
  for (let f = 0; f < total; f++) {
    const g = Math.min(total - 1, f + 1), voiced = buzz[f] > .02 || buzz[g] > .02;
    const b0 = buzz[f], b1 = buzz[g], p0 = puff[f], p1 = puff[g];
    for (let n = 0; n < STEP; n++) {
      const u = n / STEP, i = f * STEP + n;
      if (n % 22 === 0) {                                          // the mouth itself moves every millisecond, or it clicks
        const at = track => track[f] + (track[g] - track[f]) * u, f1 = at(F[0]) * K, f2 = at(F[1]) * K, f3 = Math.max(at(F[2]) * K, f2 + 180);
        tune(mouth[0], Math.max(f1, at(pitch) * 1.05), voiced ? 65 + f1 * .04 : 200); tune(mouth[1], f2, 75 + f2 * .025 + 200 * at(nose)); tune(mouth[2], f3, 120 + f3 * .02 + 200 * at(nose));
        tune(zero, (270 + 200 * at(nose)) * K, 100);               // opening the nose moves this hole away from the hum
        gap.a = 1 / zero.a; gap.b = -zero.b / zero.a; gap.c = -zero.c / zero.a;
      }
      if (++phase >= period) {
        phase -= period;
        const t = i / RATE, sway = who.shake * .006 * (Math.sin(80 * t) + Math.sin(44.6 * t) + Math.sin(29.5 * t));
        period = RATE / (pitch[f] * (1 + sway + who.shake * .006 * noise()));
        size = 1 + who.shake * .04 * noise();
      }
      const q = phase / (period * (.56 + .16 * who.breath)), flow = q < 1 ? (2 * q - 3 * q * q) * size : 0;    // one puff of the throat
      open[i] = q < 1 ? 1 : .35;
      dull += tilt * (flow - dull); duller += top * (dull - duller);
      wind += top * (noise() - wind);
      const x = (duller + wind * open[i] * (.05 + .16 * who.breath)) * (b0 + (b1 - b0) * u) + wind * .6 * (p0 + (p1 - p0) * u);
      let y = ring(hum, x);
      const z = gap.a * y + gap.b * gap.x1 + gap.c * gap.x2; gap.x2 = gap.x1; gap.x1 = y; y = z;
      for (let k = 0; k < 8; k++) if (k < 3 || (3350 + 980 * (k - 3)) * K < RATE * .47) y = ring(mouth[k], y);
      dc += .006 * (y - dc);
      out[i] = y - dc;
    }
  }

  // How loud are the vowels? The hisses are set against that.
  let power = 0, count = 0;
  for (let f = 0; f < total; f++) if (buzz[f] > .6) for (let n = 0; n < STEP; n++) { power += out[f * STEP + n] ** 2; count++; }
  const loud = Math.sqrt(power / (count || 1)) || .1;
  for (const h of hisses) {
    const from = Math.round(h.at * MS), len = Math.round(h.ms * MS), bands = h.bands.map(([hz, w, g]) => { const r = echo(); tune(r, hz * (hz > 3000 ? 1 + (K - 1) * .35 : 1), w); return [r, g]; }), sound = new Float32Array(len);
    let e = 0;
    for (let i = -200; i < len; i++) {
      const x = noise();
      let y = x * h.raw;
      for (const [r, g] of bands) y += ring(r, x) * g / Math.sqrt(r.a);
      if (i >= 0) { sound[i] = y; e += y * y; }
    }
    const gain = loud * dB(h.level) / (Math.sqrt(e / len) || 1);
    for (let i = 0; i < len && from + i < N; i++) if (from + i >= 0) out[from + i] += sound[i] * gain * smooth(i / MS / h.rise) * smooth((len - i) / MS / h.fall) * (h.voiced ? .4 + .6 * open[from + i] : 1);
  }

  // A small room, so that the gaps inside words are not dead silence.
  const wet = new Float32Array(N);
  for (const [ms, keep] of [[23.1, .52], [29.3, .47], [34.7, .43], [41.9, .38]]) {
    const d = Math.round(ms * MS), line = new Float32Array(d);
    let j = 0, soft = 0;
    for (let i = 0; i < N; i++) { const y = line[j]; soft += .45 * (y - soft); line[j] = out[i] + soft * keep; wet[i] += y; if (++j === d) j = 0; }
  }
  for (let i = 0; i < N; i++) out[i] += wet[i] * ROOM;

  let peak = 0;
  for (let i = 0; i < N; i++) { const y = out[i] - .3 * before; before = out[i]; out[i] = y; peak = Math.max(peak, Math.abs(y)); }
  for (let i = 0; i < N; i++) out[i] *= .85 / (peak || 1);
  return out;
}

return { RATE, speak, of, VOWEL };
});
