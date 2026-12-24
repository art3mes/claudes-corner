// Who on the river sounds like what: whose throat, which way of talking, and how a word is spelt with
// the sounds of a village. The voices themselves are Kokoro's (see kokoro.py); this only hands them
// out. human.js lets Kokoro speak directly, tape.js joins recordings of it inside the page.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./engine.js'), require('./voice.js'), require('./accent.js'));
  else root.Cast = make(root.Engine, root.Voice, root.Accent);
})(typeof self !== 'undefined' ? self : this, function (E, Voice, Accent) {
'use strict';

// Kokoro's 54 voices. For each: how high it talks (Hz), how often its throat turns up on the first
// boats (better recordings more often; nought for one that whispers, three jolly old men, three who
// play children, and three who are in there twice), and how it talks: syllables a second, stressed
// vowels against the others, how uneven the vowels are, how long the last one lasts, how far the
// melody goes, where it ends, both in semitones, and how late it peaks (ms).
const KOKORO = {
  af_alloy: [140, 1.5, 5.37, 1.11, 18, 5.39, 12.4, -7.9, 80], af_aoede: [176, 2, 5.31, 1.09, 16, 5.35, 12.3, -6.5, 70],
  af_bella: [198, 3, 5.21, 1.04, 20, 6.71, 8.6, -6.8, 62], af_heart: [195, 3, 5.57, 0.99, 17, 5.76, 10.6, -4.6, 93],
  af_jessica: [199, 0.6, 6.14, 1.12, 21, 4.02, 15.3, -1.5, 119], af_kore: [146, 2, 5.2, 1.04, 17, 4.55, 13.4, -4.5, 70],
  af_nicole: [150, 0, 3.72, 0.83, 25, 9.57, 7.4, -6, 86], af_nova: [153, 1.5, 5.53, 1.1, 18, 5.06, 10.5, -4.2, 75],
  af_river: [174, 0.6, 5.87, 1.08, 13, 4.61, 9.9, -6.1, 87], af_sarah: [182, 2, 5.39, 1, 17, 7.66, 13.4, -9.5, 58],
  af_sky: [157, 1, 5.67, 1.02, 16, 5.56, 11.4, -3.1, 136], am_adam: [114, 0, 5.37, 1.07, 20, 5.76, 8.7, -3.9, 82],
  am_echo: [108, 0.6, 5.34, 1.06, 14, 5.06, 11.4, -6, 77], am_eric: [151, 0.6, 6.03, 1.07, 18, 4.09, 13.8, -7.8, 57],
  am_fenrir: [129, 2, 5.36, 1.06, 14, 4.3, 13.8, -5.2, 51], am_liam: [119, 0.6, 5.75, 1.09, 16, 4.68, 14.6, -5.9, 50],
  am_michael: [113, 2, 4.94, 1.05, 17, 6.1, 11, -6, 67], am_onyx: [88, 0.6, 5.33, 1.08, 15, 5.29, 6.7, -4.3, 108],
  am_puck: [110, 2, 5.37, 1.11, 16, 5.01, 11.9, -4.4, 75], am_santa: [158, 0, 5.15, 0.92, 23, 3.53, 18.2, -6, 60],
  bf_alice: [204, 0.6, 5.53, 1.11, 18, 4.32, 15, -11, 69], bf_emma: [181, 2.5, 5.43, 1.06, 17, 6.75, 6.9, -5.5, 67],
  bf_isabella: [205, 1.5, 5.36, 1.06, 18, 6.8, 6.8, -2.8, 57], bf_lily: [175, 0.6, 5.68, 1.1, 19, 3.96, 13.9, -8, 112],
  bm_daniel: [120, 0.6, 5.64, 1.07, 20, 4.47, 10, -7.3, 104], bm_fable: [116, 1.5, 5.46, 1.09, 20, 6.43, 12.9, -6.7, 44],
  bm_george: [138, 1.5, 4.91, 0.93, 19, 5.3, 11.7, -9, 84], bm_lewis: [103, 0.8, 5.08, 0.93, 15, 5.23, 8.3, -6, 129],
  ef_dora: [164, 1.5, 6.72, 1.03, 15, 2.42, 9.7, -1.2, 64], em_alex: [125, 1.5, 6.58, 1.05, 16, 2.08, 10.1, -2.9, 79],
  em_santa: [127, 0, 6.46, 1.06, 19, 2.2, 14, -2.5, 84], ff_siwis: [203, 2.5, 5.62, 1, 22, 4.09, 9.4, -5.7, 85],
  hf_alpha: [201, 1.5, 5.29, 0.83, 25, 4.02, 10.2, -5.7, 114], hf_beta: [178, 1.5, 5.66, 0.85, 21, 4.13, 11, -5, 112],
  hm_omega: [123, 1.5, 5.22, 0.82, 24, 4.5, 14.3, -4.7, 107], hm_psi: [131, 1.5, 5.26, 0.69, 28, 4.19, 14.5, -6, 65],
  if_sara: [214, 1.5, 6.31, 1.1, 19, 3.88, 9.9, -5.6, 56], im_nicola: [95, 1.5, 5.92, 1.18, 24, 3.93, 7.3, -1.9, 99],
  jf_alpha: [265, 2, 4.65, 1.04, 18, 7.26, 9.1, -6.3, 59], jf_gongitsune: [230, 1.5, 4.17, 0.89, 26, 7.65, 10.5, -7.6, 63],
  jf_nezumi: [241, 1, 4.29, 0.99, 20, 8.89, 7.9, -5.8, 82], jf_tebukuro: [327, 0, 4.39, 0.9, 21, 8.18, 11, -11, 86],
  jm_kumo: [95, 1, 4.72, 0.99, 18, 5.97, 8.8, -6, 84], pf_dora: [169, 0, 6.46, 1.05, 19, 2.57, 9.6, -1.7, 82], pm_alex: [129, 0, 6.38, 1.07, 20, 2.18, 9.9, -1.8, 54],
  pm_santa: [134, 0, 6.32, 1.09, 20, 2.16, 14, -5.6, 86], zf_xiaobei: [228, 0.6, 4.81, 0.94, 18, 6.32, 12.4, -10.6, 71],
  zf_xiaoni: [226, 0.6, 5.47, 1.02, 17, 6.99, 10.1, -6.3, 108], zf_xiaoxiao: [230, 0.6, 5.79, 1.08, 16, 5.24, 9.1, -4.3, 83],
  zf_xiaoyi: [290, 0, 5.84, 1.15, 25, 6.82, 8.8, -7.6, 88], zm_yunjian: [119, 0.6, 5.85, 1.04, 14, 5.28, 12.5, -6, 71],
  zm_yunxi: [150, 0.6, 5.87, 1.04, 16, 6.88, 11.6, -5.3, 80], zm_yunxia: [279, 0, 5.48, 1.04, 12, 6.74, 9.8, -6.3, 113],
  zm_yunyang: [115, 0.6, 6.18, 1.07, 17, 5.54, 12.8, -6, 76],
};
const NAMES = Object.keys(KOKORO), WOMEN = NAMES.filter(v => v[1] === 'f' && KOKORO[v][1]), MEN = NAMES.filter(v => v[1] === 'm' && KOKORO[v][1]);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), isVowel = c => 'aeiouøyə'.includes(c);
const lean = x => Math.tanh(1.7 * (x || 0)) / Math.tanh(1.7), habits = ways => Object.fromEntries(Voice.WAYS.map((name, i) => [name, lean(ways[i])])), ON = .5;      // a habit you can hear

function dice(seed) {
  let s = seed | 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- throats

const FRESH = .03;                                                    // now and then a throat is like nobody's in the family
function throats({ people, seed }, only) {
  const has = [], women = only ? WOMEN.filter(v => only.includes(v)) : WOMEN, men = only ? MEN.filter(v => only.includes(v)) : MEN;
  for (const { id, mother, father } of people) {
    const roll = dice(Math.imul(id + 1, 0x9E3779B1) ^ Math.imul(seed + 13, 0xC2B2AE35)), any = list => { let r = roll() * list.reduce((s, v) => s + KOKORO[v][1], 0); return list.find(v => (r -= KOKORO[v][1]) < 0) || list[0]; };
    const from = (parent, sex, list) => parent < 0 || roll() < FRESH ? any(list) : has[parent][sex][roll() < .5 ? 0 : 1];
    const f = [from(mother, 'f', women), from(father, 'f', women)], m = [from(mother, 'm', men), from(father, 'm', men)];
    has.push({ f: roll() < .5 ? f : f.reverse(), m: roll() < .5 ? m : m.reverse() });        // the first of the two is the one you hear most
  }
  return has;
}

// ---------------------------------------------------------------- accents

// The habits of nine real ways of talking, from any phonetics book. Order as in voice.js.
//            stress glide   a    e    o    u    i    r  throat  l   air  curl   s  nose swing
const REAL = {
  a: [-.2,  .9, -.5,  .3,  .3,  .4,  .4,   1,   0,  .8,  .8,   0,   0,  .2,  .8], b: [-.2,  .8,  .6,  .2, -.2,  .3,  .3,  .9,   0,  .5,  .8,   0,   0,   0,  .7],
  e: [  0, -.3,   0,   0,   0, -.6, -.6,  -1,   0, -.7, -.9, -.7,  .3,   0, -.8], i: [  0, -.4,   0,  .5,  .5, -.5, -.6,  -1,   0, -.6, -.8, -.6,   0,   0,  .3],
  f: [  1, -.6, -.3, -.3,   0,  .3, -.6,   0,   1, -.6, -.6, -.5,   0,   1, -.8], h: [ .6, -.6,  .2, -.6, -.6, -.4,  .2, -.4,   0, -.4,  .6,   1,   0,  .4,  .2],
  p: [  0,  .3,   0,  .2, -.2, -.5, -.3, -.4,  .5,  .3, -.6, -.4,  .7,   1,  .5], j: [  0, -.3,   0,   0,   0,   1, -.3, -.3,   0,   0,  .2,   0,  .5,   0, -.9],
  z: [ .3,   0,  .3,   0,  .3, -.5, -.2,  .6,   0,   0,   1,  .3,  .8,  .4, -.4],
}, SPELT = ['stress', 'glide', 'a', 'e', 'o', 'u', 'i', 'r', 'throat', 'l', 'air', 'curl', 's', 'nose', 'swing'];
// And how they move, from Kokoro itself: which column of its table goes with which habit.
const MOVES = [['pace', 2], ['swing', 4], ['drawl', 5], ['lift', 6], ['end', 7], ['tune', 8]], CHILD = { f: 'zf_xiaoyi', m: 'zm_yunxia' };
const TALK = NAMES.filter(v => KOKORO[v][1] || v === 'pf_dora' || v === 'pm_alex'), usual = MOVES.map(([, k]) => { const x = TALK.map(v => KOKORO[v][k]), m = x.reduce((a, b) => a + b) / x.length; return [m, Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / x.length)]; });
function manner(w) {
  const near = TALK.map(v => {
    const real = REAL[v[0]], size = Math.hypot(...real), sounds = SPELT.reduce((s, name, i) => s + w[name] * real[i], 0) / size, moves = MOVES.reduce((s, [name, k], i) => s + (1.3 * w[name] - clamp((KOKORO[v][k] - usual[i][0]) / usual[i][1], -2, 2)) ** 2, 0);
    return [v, 1.6 * sounds - .22 * moves];
  }).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const second = Math.exp(1.5 * (near[1][1] - near[0][1]));           // 1 if they are equally near
  return second < .25 ? { [near[0][0]]: 1 } : { [near[0][0]]: 1, [near[1][0]]: second };
}

// How this mouth says a word of the river.
function spell(word, w, small = false) {
  const letters = [...word], beats = letters.map((c, i) => isVowel(c) ? i : -1).filter(i => i >= 0), hit = small ? -1 : beats[w.stress > ON ? beats.length - 1 : 0];
  return letters.map((c, i) => {
    const on = i === hit, next = letters[i + 1], prev = letters[i - 1];
    if (!isVowel(c)) return consonant(c, w, !!next && isVowel(next), !!prev && isVowel(prev));
    let v = c;
    if (!on && w.swing > ON && 'aeo'.includes(c) && beats.length > 1) v = c === 'e' ? 'ɪ' : 'ə';
    else if (c === 'a') v = w.a < -ON ? 'æ' : w.a > ON ? 'ɑ' : 'a';
    else if (c === 'e') v = on && w.glide > ON ? 'A' : w.e > ON || w.glide < -ON ? 'ɛ' : 'e';
    else if (c === 'o') v = on && w.glide > ON ? 'O' : w.o > ON || w.glide < -ON ? 'ɔ' : 'o';
    else if (c === 'i') v = w.i > ON || w.glide < -ON ? 'ɪ' : 'i';
    else if (c === 'u') v = w.u > ON ? 'ɯ' : w.glide < -ON ? 'ʊ' : 'u';
    if ((on && w.drawl > ON || c === 'e' && v === 'e' && w.e < -ON || c === 'o' && v === 'o' && w.o < -ON) && !'AOə'.includes(v)) v += 'ː';
    if (w.nose > ON && next && 'mnŋ'.includes(next)) v = v[0] + '\u0303' + v.slice(1);
    return (on ? 'ˈ' : '') + v;
  }).join('');
}
function consonant(c, w, before, after) {
  if (c === 'g') return 'ɡ';
  if (c === 'r') return w.throat > ON ? 'ʁ' : w.r > ON ? 'ɹ' : w.r < -ON || !after ? 'r' : 'ɾ';
  if (c === 's' && w.s > .85) return 'ʂ';                              // half of them lean that way, only the strongest should be heard
  const back = w.curl > ON && { t: 'ʈ', d: 'ɖ', n: 'ɳ' }[c] || c;
  return 'ptk'.includes(c) && before && w.air > ON ? back + 'ʰ' : back;
}
const SMALL = new Set([69, 70, 71, 72, 73]);                          // this, and, we, you, I: nobody leans on those

// ---------------------------------------------------------------- who sounds like what

// With `only`, a list of names, nobody has another throat than these. The page has recordings of just a few.
function grow(world, run, only) {
  const accent = Accent.grow(world, run, Voice), has = throats(world, only);
  const says = (p, m) => E.text(run, p.id, m), says2 = (p, m) => spell(says(p, m), habits(accent.ways(p.id)), SMALL.has(m) && says(p, m).length < 5);
  function voice(p, year, w = habits(accent.ways(p.id))) {
    const age = year - p.born, b = accent.body(p.id), grown = clamp((age - 5) / 12), old = clamp((age - 58) / 28), boy = p.sex === 'm' && age < 14, sex = p.sex === 'm' && !boy ? 'm' : 'f', [one, two] = has[p.id][sex];
    const throat = one === two ? { [one]: 1 } : { [one]: .68, [two]: .32 }, talk = manner(w), sum = Object.values(talk).reduce((a, x) => a + x, 0), hz = Math.exp(Object.entries(throat).reduce((s, [v, x]) => s + x * Math.log(Math.min(KOKORO[v][0], v[1] === 'f' ? 225 : 160)), 0));
    if (grown < .75) talk[CHILD[p.sex]] = .5 * sum * (1 - grown);     // children talk like children, wherever they are
    if (old > .2) { if (sex === 'm') throat.em_santa = .75 * old; else throat.af_nicole = .22 * old; }        // an old man's voice; a little more breath
    if (w.grip < -ON) throat.af_nicole = (throat.af_nicole || 0) + .3;
    const child = sex === 'f' ? 250 : 190;
    return {
      throat, manner: talk, seed: p.id, old, hz: (child ** (1 - grown) * hz ** grown) * 2 ** ((1.1 * clamp(b[0], -1.8, 1.8) + 1.3 * w.lift) / 12) * (1 + old * (sex === 'm' ? .1 : -.12)),
      small: (1 + (sex === 'f' ? .21 : .17) * (1 - grown)) * (1 + .028 * clamp(b[2], -2, 2)), pace: (.86 - .05 * (1 - grown) - .1 * old) * Math.exp(.05 * clamp(b[10], -2, 2) + .08 * w.pace),
      lively: clamp(w.lift + .25 * b[1] + .2 * (1 - grown), -1, 1.2), late: w.tune, end: w.end, drawl: w.drawl, swing: w.swing,
    };
  }
  return { ...accent, voice, says, spelt: says2, habits: id => habits(accent.ways(id)), throats: id => has[id], line: (p, words) => words.map(m => says2(p, m)).join(' ') };
}

return { KOKORO, SMALL, TALK, CHILD, throats, manner, spell, consonant, habits, grow };
});
