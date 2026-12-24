// Human voices for the people on the river. The sound comes from Kokoro, a free speech model that
// learnt how people talk (see kokoro.py). Who gets which voice is decided here, by the river:
//
//   the throat    Everybody carries two women's throats and two men's, and passes one of each on to
//                 every child. You hear the two that fit, one more than the other. If throats were
//                 mixed like paint, everyone would sound the same after ten generations. They don't.
//   the accent    The habits come from accent.js. For each village I look up which real way of
//                 talking is nearest to its habits, and Kokoro talks in that manner. The words are
//                 spelt with the sounds of the village: rolled r, dark a, a puff after every p.
//   the English   Everybody can introduce themselves. They speak it as you speak a language you
//                 learnt late: with the sounds of your own.
//
//   node human.js hello     ten people from ten villages say who they are
//   node human.js poem      the poem, a line each, by seven people from seven villages and one child: first in
//                           their own words, then in English. The child answers his or her own mother
//   node human.js mothers   71 women say "river", each the daughter of the one before
//
// It needs the folder ../voicebox, which is not in this repository. The README says what goes in it.
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const E = require('./engine.js'), S = require('./setting.js'), Voice = require('./voice.js'), Accent = require('./accent.js');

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
function throats({ people, seed }) {
  const has = [];
  for (const { id, mother, father } of people) {
    const roll = dice(Math.imul(id + 1, 0x9E3779B1) ^ Math.imul(seed + 13, 0xC2B2AE35)), any = list => { let r = roll() * list.reduce((s, v) => s + KOKORO[v][1], 0); return list.find(v => (r -= KOKORO[v][1]) < 0) || list[0]; };
    const from = (parent, sex, list) => parent < 0 || roll() < FRESH ? any(list) : has[parent][sex][roll() < .5 ? 0 : 1];
    const f = [from(mother, 'f', WOMEN), from(father, 'f', WOMEN)], m = [from(mother, 'm', MEN), from(father, 'm', MEN)];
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

// ---------------------------------------------------------------- a language learnt late

const ENGLISH = 'water wˈɔtəɹ river ɹˈɪvəɹ stone stˈOn mouth mˈWθ word wˈɜɹd name nˈAm hand hˈænd shape ʃˈAp speech spˈiʧ carry kˈæɹi fall fˈɔl night nˈIt fire fˈIəɹ child ʧˈIld mother mˈʌðəɹ bone bˈOn bird bˈɜɹd sea sˈi salt sˈɔlt give ɡˈɪv take tˈAk speak spˈik hear hˈɪɹ see sˈi know nˈO die dˈI live lˈɪv eat ˈit drink dɹˈɪŋk sing sˈɪŋ forget fəɹɡˈɛt remember ɹəmˈɛmbəɹ change ʧˈAnʤ remain ɹəmˈAn sleep slˈip house hˈWs door dˈɔɹ tree tɹˈi leaf lˈif root ɹˈut wind wˈɪnd snow snˈO star stˈɑɹ moon mˈun sun sˈʌn day dˈA year jˈɪɹ blood blˈʌd eye ˈI ear ˈɪɹ heart hˈɑɹt tooth tˈuθ fish fˈɪʃ dog dˈɔɡ path pˈæθ boat bˈOt thread θɹˈɛd old ˈOld new nˈu small smˈɔl great ɡɹˈAt long lˈɔŋ one wˈʌn two tˈu three θɹˈi not nˈɑt same sˈAm other ˈʌðəɹ who hˈu four fˈɔɹ five fˈIv six sˈɪks seven sˈɛvən eight ˈAt nine nˈIn ten tˈɛn eleven ɪlˈɛvən twelve twˈɛlv thirteen θɜɹtˈin fourteen fɔɹtˈin fifteen fɪftˈin sixteen sɪkstˈin seventeen sɛvəntˈin eighteen Atˈin nineteen nIntˈin twenty twˈɛnti thirty θˈɜɹti forty fˈɔɹti fifty fˈɪfti sixty sˈɪksti seventy sˈɛvənti eighty ˈAti ninety nˈInti I ˈI I\'m ˌIm my mI says sˈɛz said sˈɛd say sˈA for fəɹ we wi gave ɡˈAv the ðə a ə carried kˈæɹid it ɪt to tə and ænd stones stˈOnz changed ʧˈAnʤd its ɪts forgets fəɹɡˈɛts remembers ɹəmˈɛmbəɹz speaks spˈiks when wˌɛn you ju an ən inside ɪnsˈId always ˈɔlwAz same-river sˈAm never nˈɛvəɹ children ʧˈɪldɹən'.split(' ').reduce((all, w, i, list) => i % 2 ? all : { ...all, [w]: list[i + 1] }, {});
const ONES = ' one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const count = n => n < 20 ? [ONES[n]] : n % 10 ? [TENS[n / 10 | 0], ONES[n % 10]] : [TENS[n / 10]];
// If your own words have no such sound, you take the nearest one that they do have.
const NEAREST = { θ: 'θtsf', ð: 'ðdzv', v: 'vβfbw', z: 'zsʒ', ʃ: 'ʃsʧ', ʒ: 'ʒʃzs', ʧ: 'ʧʃt', ʤ: 'ʤʒʧd', h: 'hx', ŋ: 'ŋn', f: 'fpv', w: 'wvu', j: 'ji', p: 'pbf', b: 'bpvβ', t: 'tdθ', d: 'dtð', k: 'kɡx', ɡ: 'gkɣ', s: 'sʃz', m: 'mn', n: 'nm', l: 'lr', ɹ: 'rl' };
function english(sentence, w, words) {
  const own = new Set(words.join('')), hard = words.some(x => /^s[ptkmnl]/.test(x)), shut = words.filter(x => /[ptkbdg]$/.test(x)).length > 2;
  return sentence.map(word => {
    if (word[0] === '=') return word.slice(1);                       // already in her own words
    const stop = /[.,?!]$/.test(word) ? word.slice(-1) : '', plain = [...ENGLISH[stop ? word.slice(0, -1) : word]];
    let out = plain.map((c, i) => {
      if (NEAREST[c]) { const mine = [...NEAREST[c]].find(x => own.has(x)); return mine === undefined ? c === 'h' ? '' : c : consonant(mine, w, /[aeiouæɑɪʊʌɛɔəɜAIOW]/.test((plain[i + 1] || '') === 'ˈ' ? plain[i + 2] : plain[i + 1] || ''), /[aeiouæɑɪʊʌɛɔəɜAIOW]/.test(plain[i - 1] || '')); }
      switch (c) {
        case 'æ': return w.a < -ON ? 'æ' : w.a > ON ? 'ɑ' : 'a';
        case 'ɑ': return w.a > ON ? 'ɑ' : 'a';
        case 'ʌ': return w.swing > ON ? 'ʌ' : 'a';
        case 'ɪ': return w.i > ON || w.glide < -ON ? 'ɪ' : 'i';
        case 'ʊ': return w.glide < -ON ? 'ʊ' : 'u';
        case 'ɛ': return w.e < -ON ? 'e' : 'ɛ';
        case 'ɔ': return w.o < -ON ? 'o' : 'ɔ';
        case 'ə': return own.has('ə') || w.swing > ON ? 'ə' : 'e';
        case 'ɜ': return own.has('ø') ? 'ø' : own.has('ə') || w.swing > ON ? 'ɜ' : 'e';
        case 'A': return w.glide > -.2 ? 'A' : 'eː';
        case 'O': return w.glide > -.2 ? 'O' : 'oː';
        default: return c;
      }
    }).join('');
    if (!hard && own.has('e') && /^[sʂ][ptkʈmnɳl]/.test(out)) out = 'e' + out;      // "estone"
    if (!shut && /[ptkbdɡʈɖ]$/.test(out)) out += 'ə';                               // "goodə"
    return out + stop;
  }).join(' ');
}

// ---------------------------------------------------------------- who sounds like what

function grow(world, run) {
  const accent = Accent.grow(world, run, Voice), has = throats(world), P = world.people;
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
  return { ...accent, voice, says, spelt: says2, habits: id => habits(accent.ways(id)), throats: id => has[id], line: (p, words) => words.map(m => says2(p, m)).join(' '), english: (p, sentence) => english(sentence, habits(accent.ways(p.id)), S.WORDS.map((_, m) => says(p, m))) };
}

// ---------------------------------------------------------------- talking

const BOX = path.join(__dirname, '..', 'voicebox'), PYTHON = path.join(BOX, 'python', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
// Several at a time, each with its own share of the jobs. Gives back for every job { data, parts }: the samples,
// 24,000 a second and two bytes each, and where in them every sentence begins and ends.
async function talk(jobs, helpers = 3) {
  if (!fs.existsSync(PYTHON)) throw Error('The human voices need the folder voicebox next to this one. The README says what goes in it.');
  helpers = Math.min(helpers, jobs.length); os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);       // whatever else you are doing goes first
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-')), size = j => [...j.text].length * (j.keep ? .6 : 1) + 12, all = jobs.reduce((s, j) => s + size(j), 0), share = Array.from({ length: helpers }, () => []);
  let done = 0;
  for (const j of jobs) { share[Math.min(helpers - 1, Math.floor(done / all * helpers))].push(j); done += size(j); }
  const parts = await Promise.all(share.map((list, k) => list.length ? new Promise((ok, no) => {
    const file = path.join(dir, k + '.wav'), p = spawn(PYTHON, [path.join(__dirname, 'human.py'), file, '1'], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
    let said = '', where = '';
    p.stderr.on('data', d => said += d); p.stdout.on('data', d => where += d); p.on('error', no);
    p.on('close', code => { if (code) return no(Error(said.slice(-1500))); let at = 0; const data = fs.readFileSync(file).subarray(44); ok(JSON.parse(where).map(([n, parts]) => ({ data: data.subarray(at, at += n * 2), parts }))); });
    p.stdin.end(JSON.stringify(list));
  }) : []));
  fs.rmSync(dir, { recursive: true });
  return parts.flat();
}
function wav(file, data, rate = 24000) {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data.length, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(data.length, 40);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.concat([b, data]));
}
module.exports = { KOKORO, ENGLISH: Object.keys(ENGLISH), throats, manner, spell, english, count, habits, grow, talk, wav };

if (require.main === module) (async () => {
  const what = process.argv[2] || 'hello', dry = process.argv.includes('dry'), world = E.settle(S, 1), run = E.finish(E.talk(S, world, 1)), P = world.people, END = E.DEFAULTS.years, voices = grow(world, run), { says, spelt } = voices;
  const jobs = [], told = [], add = (p, year, text, more) => { jobs.push({ ...voices.voice(p, year), text, ...more }); return p; };
  const here = P.filter(p => p.dies > END && p.born + 5 <= END && voices.grew[p.id] === E.home(p, END)[1]), age = p => END - p.born, name = p => says(P[Math.max(0, p.mother)], p.named);
  const towns = new Map();
  for (const p of here) { const v = voices.grew[p.id]; if (!towns.has(v)) towns.set(v, []); towns.get(v).push(p); }
  const usualWays = new Map([...towns].map(([v, t]) => [v, Voice.WAYS.map(name => t.reduce((sum, p) => sum + voices.habits(p.id)[name], 0) / t.length)])), far = (u, v) => Math.hypot(...usualWays.get(u).map((x, k) => x - usualWays.get(v)[k]));
  // Villages as unlike each other as possible, and from each somebody of the sort we are looking for, with a throat we have not heard yet.
  const pick = (sorts, good = () => 0, out = []) => {
    const villages = out.map(p => voices.grew[p.id]), used = new Set(), first = v => voices.throats(v.id)[v.sex === 'm' && age(v) < 14 ? 'f' : v.sex][0];
    while (villages.length < Math.min(sorts.length + out.length, towns.size)) villages.push([...towns.keys()].filter(v => !villages.includes(v)).map(v => [v, villages.length ? Math.min(...villages.map(u => far(u, v))) : [...towns.keys()].reduce((sum, u) => sum + far(u, v), 0)]).sort((a, b) => b[1] - a[1])[0][0]);
    for (const [sex, a, b] of sorts) {
      const fits = villages.filter(v => !out.some(p => voices.grew[p.id] === v)).flatMap(v => towns.get(v)).filter(p => p.sex === sex).map(p => [p, good(p) - (used.has(first(p)) ? 5 : 0) - 9 * Math.max(0, a - age(p), age(p) - b)]).sort((x, y) => y[1] - x[1]);
      if (fits.length) { out.push(fits[0][0]); used.add(first(fits[0][0])); }
    }
    return out;
  };
  // A word that they say in another way than their mother did, and that you can hear.
  const NOUNS = [0, 2, 3, 4, 6, 11, 12, 13, 15, 16, 17, 18, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56];
  const apart = (a, b) => { let d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const e = [i]; for (let j = 1; j <= b.length; j++) e[j] = Math.min(d[j] + 1, e[j - 1] + 1, d[j - 1] + (a[i - 1] !== b[j - 1])); d = e; } return d[b.length]; };
  const bare = x => x.replace(/([iu])[jw]/g, '$1').replace(/[jw]([iu])/g, '$1'), nice = (a, b) => [0, 1, .9, .4][apart(bare(a), bare(b))] ?? .1;             // a slip of the ear, not another word
  const changed = p => { const w = voices.habits(p.id), m = P[p.mother]; return m ? NOUNS.map(k => [k, spell(says(m, k), w), spell(says(p, k), w), nice(says(m, k), says(p, k))]).filter(([, a, b]) => a !== b).sort((x, y) => y[3] - x[3])[0] : null; };
  if (what === 'hello') {
    const strongest = p => { const c = changed(p); return c ? c[3] : 0; };
    for (const p of pick([['f', 24, 45], ['m', 24, 45], ['f', 5, 9], ['m', 66, 90], ['f', 24, 50], ['m', 18, 50], ['f', 66, 95], ['m', 5, 9], ['m', 24, 50], ['f', 16, 30]], strongest)) {
      const c = changed(p), mother = P[p.mother], own = x => '=' + x, say = ["I'm", own(spell(name(p), voices.habits(p.id))) + '.', "I'm", ...count(age(p))]; say[say.length - 1] += '.';
      if (c) say.push('my', 'mother', mother.dies > END ? 'says' : 'said', own(c[1]) + ',', 'for', S.WORDS[c[0]].gloss + '.', 'I', 'say', own(c[2]) + '.');
      if (c && age(p) > 60) {                                          // and what do the children say?
        const forms = towns.get(voices.grew[p.id]).filter(q => age(q) < 13).map(q => says(q, c[0])), now = forms.sort((a, b) => forms.filter(x => x === b).length - forms.filter(x => x === a).length)[0];
        if (now && now !== says(p, c[0])) say.push('the', 'children', 'say', own(spell(now, voices.habits(p.id))) + '.');
      }
      add(p, END, voices.english(p, say) + ' ' + voices.line(p, S.POEM[0].words) + '.', { gap: .75 });
      told.push(`${name(p)}, ${age(p)}, ${p.sex === 'f' ? 'she' : 'he'}; village ${voices.grew[p.id]}; ${Object.keys(jobs[jobs.length - 1].manner)[0]} in ${Object.keys(jobs[jobs.length - 1].throat)[0]}; ${Math.round(jobs[jobs.length - 1].hz)} Hz${c ? `; ${S.WORDS[c[0]].gloss}: ${says(mother, c[0])} > ${says(p, c[0])}` : ''}\n      ${jobs[jobs.length - 1].text}`);
    }
  } else if (what === 'poem') {
    const child = p => here.find(q => q.mother === p.id && age(q) >= 5 && age(q) <= 8 && voices.grew[q.id] === voices.grew[p.id]), asks = here.find(p => p.sex === 'f' && age(p) < 40 && child(p));
    const [, old, carries, stones, forgets, remembers, same] = pick([['f', 66, 85], ['m', 25, 45], ['f', 30, 55], ['m', 50, 65], ['f', 18, 29], ['m', 68, 90]], undefined, [asks]), order = [old, carries, stones, forgets, remembers, asks, child(asks), same];
    S.POEM.forEach((l, i) => {
      const p = order[i], stop = l.en.slice(-1) === '?' ? '?' : '.', plain = l.en.toLowerCase().replace(/,$/, '.').split(' ');
      add(p, END, voices.line(p, l.words) + stop + ' ' + voices.english(p, plain), { gap: i === 4 || i === 6 ? .9 : .55 });
      told.push(`${name(p)}, ${age(p)}, ${p.sex === 'f' ? 'she' : 'he'}, village ${voices.grew[p.id]}: ${l.en}\n      ${jobs[jobs.length - 1].text}`);
    });
  } else if (what === 'mothers') {
    const river = S.WORDS.findIndex(w => w.gloss === 'river'), line = [];
    for (let id = P.filter(p => p.sex === 'f' && p.mother >= 0 && p.dies > END && p.born + 5 <= END).reduce((a, b) => b.born > a.born ? b : a).id; id >= 0; id = P[id].mother) line.unshift(P[id]);
    // As her daughter heard it at five. Said four times over, because one word alone is too little to get going; you hear the second.
    line.forEach((p, i) => { const word = spelt(p, river), year = Math.min(p.dies - 1, line[i + 1] ? line[i + 1].born + 5 : END); add(p, year, Array(4).fill(word).join('. ') + '.', { keep: [1], gap: .16 }); told.push(`${name(p)}, ${year - p.born}: ${says(p, river)}`); });
  } else throw Error('hello, poem or mothers?');
  if (process.argv.includes('jobs')) return console.log(JSON.stringify(jobs));       // exactly what human.py gets
  if (dry) return console.log(told.join('\n'));
  const began = Date.now(), said = await talk(jobs), data = Buffer.concat(said.map(x => x.data)), file = path.join(__dirname, 'human', what + '.wav'), clock = t => `${t / 60 | 0}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  wav(file, data); said.reduce((at, x, i) => (console.log(clock(at / 48000), told[i]), at + x.data.length), 0);
  console.log(`human/${what}.wav: ${(data.length / 48000).toFixed(0)} seconds, made in ${((Date.now() - began) / 1000).toFixed(0)}`);
})();
