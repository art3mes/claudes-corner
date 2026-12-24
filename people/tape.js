// Human voices, joined from recorded pieces. Kokoro, a free speech model, said about a thousand short
// pieces of speech beforehand, once in every throat, all of them at one flat pitch (tape.py). A piece
// runs from the middle of one consonant, over a vowel, to the middle of the next consonant. So the
// seams lie where a mouth is closed or hisses, and any word of any river can be put together.
//
//   Tape.ready(names)                  loads throats into the page, a promise
//   Tape.speak(sentences, who, take)   samples, 24,000 a second. A sentence is { words: spelt words,
//                                      ask: a question, after: it follows another one }. `who` comes
//                                      from cast.js. Another `take` is the same person again.
//
// The melody and the rhythm come from ways.js. To sing them, every period of the voice is cut out with
// a soft window and put down again, closer to the one before or further away, or twice, or not at all
// (Moulines and Charpentier, 1990).
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(() => { try { return require('./ways.js'); } catch (e) { return null; } });
  else root.Tape = make(() => root.Ways);
})(typeof self !== 'undefined' ? self : this, function (waysOfTalking) {
'use strict';

const RATE = 24000, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), isVowel = s => 'aeiouøyəɑæɔɛɪʊɯAO'.includes(s[0]);

function dice(seed) {
  let s = seed | 0;
  const one = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { one, bell: () => Math.sqrt(-2 * Math.log(one() + 1e-12)) * Math.cos(6.2831853 * one()) };
}

// ---------------------------------------------------------------- sounds

// "tʰˈɑːk" -> tʰ, ɑ (with the beat, long), k
function split(word) {
  const out = [];
  let beat = false;
  for (const c of word) {
    const last = out[out.length - 1];
    if (c === 'ˈ') beat = true;
    else if (c === 'ː') { if (last) last.long = true; }
    else if (c === 'ʰ' || c === '\u0303') { if (last) last.s += c; }
    else { const v = isVowel(c); out.push({ s: c, beat: v && beat, long: false }); if (v) beat = false; }
  }
  return out;
}

const table = text => Object.fromEntries(text.split(' ').flatMap(group => { const [name, sounds] = group.split(':'); return [...sounds].map(c => [c, name]); }));
const PLACE = table('lips:pbmfvwβ tip:tdnszlθðɾr ridge:ʃʒʧʤjʂʈɖɳɹ back:kɡŋxɣʁh none:#'), HOW = table('stop:ptkbdɡʈɖʧʤ hiss:fvθðszʃʒʂhxɣβ nose:mnŋɳ tap:ɾrʁ smooth:lɹwj none:#');
const TINT = 'lɹwʁrj', alike = (a, b) => a === b ? 4 : a[0] === b[0] ? 3.5 : (TINT.includes(a[0]) || TINT.includes(b[0]) ? -2 : 0) + (PLACE[a[0]] === PLACE[b[0]] ? 2 : 0) + (HOW[a[0]] === HOW[b[0]] ? 1 : 0);
// When a sound was never recorded, these are the ones to try, nearest first.
const NEAR = { ʈ: 't', ɖ: 'd', ɳ: 'n', ʂ: 'sʃ', ʁ: 'ɣrɾ', ɹ: 'ɾrl', ɾ: 'rɹl', r: 'ɾɹʁ', θ: 'fs', ð: 'dvz', v: 'βwfb', z: 'sʒ', ʃ: 'ʂsʧ', ʒ: 'ʃzʤ', ʧ: 'ʃt', ʤ: 'ʒdʧ', h: 'xk', x: 'hk', ɣ: 'ɡʁ', β: 'vb', ŋ: 'nm', f: 'pv', w: 'βvb', j: 'lʒ', p: 'b', b: 'p', t: 'd', d: 't', k: 'ɡ', ɡ: 'k', s: 'zʃ', m: 'n', n: 'm', l: 'ɾɹ',
  ɑ: 'aæ', æ: 'aɛ', a: 'ɑæ', ɪ: 'ie', i: 'ɪe', ɯ: 'ʊu', ʊ: 'uɯ', u: 'ʊɯ', ɛ: 'eæ', e: 'ɛA', ɔ: 'oɑ', o: 'ɔO', A: 'eɛ', O: 'oɔ', ə: 'ɛa', ø: 'eə', y: 'iɪ' };
const kin = {};
function family(s) {
  if (kin[s]) return kin[s];
  const mark = s.slice(1), out = [s], add = x => { if (!out.includes(x)) out.push(x); };
  if (mark) { for (const c of NEAR[s[0]] || '') add(c + mark); add(s[0]); }
  for (let i = 0; i < out.length && out.length < 14; i++) for (const c of NEAR[out[i][0]] || '') add(c);
  return kin[s] = out;
}

// ---------------------------------------------------------------- throats

const throats = {}, coming = {}, BANDS = [[300, 700], [1200, 2000], [2000, 3000], [3000, 4000], [4000, 5500]], BRIGHT = -21;

// Samples on a grid: pitch mark number k is at sample k * period. Everything else is counted in periods.
function put(name, x, { period, voiced, pieces, links }) {
  const n = Math.floor(x.length / period), sings = new Uint8Array(n + 1), level = new Float32Array(n + 1).fill(-100), tame = new Float32Array(n + 1).fill(1), hisses = new Uint8Array(n + 1);
  let at = 0, on = false;
  for (const run of voiced) { if (on) sings.fill(1, at, at + run); at += run; on = !on; }
  for (let k = 0; k < n; k++) {
    let e = 0, d = 0;
    for (let i = Math.max(1, k * period - (period >> 1)), end = Math.min(x.length, i + period); i < end; i++) { e += x[i] * x[i]; d += (x[i] - x[i - 1]) ** 2; }
    level[k] = 10 * Math.log10(e / period + 1e-10); hisses[k] = d > e;
  }
  // A vowel does not stop humming for two or three periods, and a hiss does not hum that briefly. A tap may be quiet, a stop too.
  for (let k = 1, a = 0; k <= n; k++) if (k === n || sings[k] !== sings[a]) { const short = k - a, loudest = Math.max(...level.slice(a, k)); if (a && k < n && (sings[a] ? short < 3 : short < 4 && loudest > level[a - 1] - 14)) sings.fill(1 - sings[a], a, k); a = k; }
  // In a creaking voice only every second period is like the one before. Then the stronger ones speak for both.
  const like = (a, b) => { let ab = 0, aa = 0, bb = 0; for (let i = -(period >> 1); i < period >> 1; i++) { const u = x[a * period + i], v = x[b * period + i]; ab += u * v; aa += u * u; bb += v * v; } return ab / Math.sqrt(aa * bb + 1e-9); };
  const real = Int32Array.from({ length: n + 1 }, (_, k) => k), creaks = new Uint8Array(n + 1);
  for (let k = 3; k < n - 1; k++) if (sings[k] && sings[k - 1] && sings[k - 2]) { const one = like(k, k - 1); if (one < .86 && like(k, k - 2) > one + .05) creaks[k] = 1; }
  for (let k = 3; k < n - 1; k++) if (creaks[k] && creaks[k - 1] + creaks[k + 1] && real[k - 1] === k - 1 && level[k] <= Math.max(level[k - 1], level[k + 1])) real[k] = level[k - 1] >= level[k + 1] ? k - 1 : k + 1;
  const rough = ([, on, off]) => { let sum = 0, m = 0; for (let k = on + 2; k < off - 1; k++) if (sings[k] && sings[k - 1]) { sum += like(k, k - 1); m++; } return m > 3 && sum / m < .9; };
  const pick = (list, share) => list.length ? list.sort((a, b) => a - b)[Math.floor((list.length - 1) * share)] : -30, open = pick([...level].filter((v, k) => sings[k] && !hisses[k] && v > -60), .75);
  for (let k = 0; k < n; k++) if (hisses[k] && level[k] > open - 5) tame[k] = 10 ** ((open - 5 - level[k]) / 20);        // an s may be loud, but it must not sting

  // Which pieces begin or end how. Some were said a little louder than others; vowels of one kind should match.
  const list = Object.entries(pieces).map(([key, p]) => { const [l, v, r] = key.split(' '); let e = 0; for (let k = p[1]; k < p[2]; k++) e += 10 ** (level[k] / 10); return { l, v, r, p, rough: rough(p), level: 10 * Math.log10(e / Math.max(1, p[2] - p[1]) + 1e-10) }; });
  const kinds = {}, from = {}, into = {}, group = (o, k, v) => (o[k] ||= []).push(v);
  // The first half of a t ends before it opens, or it would open twice.
  for (const u of list) if ('ptkʈʧ'.includes(u.r[0])) for (let k = u.p[2], low = 0; k < u.p[3]; k++) { low = Math.min(low, level[k]); if (low < open - 36 && level[k] > Math.max(open - 24, low + 12)) { u.p = [...u.p.slice(0, 3), k]; break; } }
  // Half a consonant that is far longer than the others of its kind has a pause in it.
  for (const [side, edge, end, way] of [['l', 1, 0, -1], ['r', 2, 3, 1]]) {
    const long = {}; for (const u of list) group(long, u[side], Math.abs(u.p[end] - u.p[edge]));
    for (const u of list) { const c = u[side], most = Math.max(4, 1.8 * pick([...long[c]], .5)); if (c === '#' || HOW[c[0]] === 'stop') continue; const p = u.p = [...u.p]; if (way * (p[end] - p[edge]) > most) p[end] = p[edge] + way * Math.round(most); while (way * (p[end] - p[edge]) > 3 && level[way > 0 ? p[end] - 1 : p[end]] < open - 42) p[end] -= way; }
  }
  for (const u of list) group(kinds, u.v, u.level);
  const usual = Object.fromEntries(Object.entries(kinds).map(([v, a]) => [v, pick(a, .5)]));
  for (const u of list) { u.gain = 10 ** (clamp(usual[u.v] - u.level, -7, 7) / 20); group(from, u.l + ' ' + u.v, u); group(into, u.v + ' ' + u.r, u); }
  const seams = Object.entries(links || {}).map(([key, p]) => { const [l, r] = key.split(' '); return { l, r, p, gain: 1 }; }), starts = {}, ends = {}, before = {}, after = {};
  for (const u of seams) { group(starts, u.l, u); group(ends, u.r, u); }
  for (const u of list) { group(before, u.l, u); group(after, u.r, u); }
  // On one low note a voice gets dull: Kokoro only sounds bright when it goes up. How much is missing above 1 kHz, next
  // to 300 to 700 Hz? People who talk have 21 dB less there. What is missing comes back in `brighten`.
  const strong = Array.from({ length: n }, (_, k) => k).filter(k => k > 1 && k < n - 2 && sings[k] && level[k] > open - 8), some = Math.min(300, strong.length), power = [0, 0, 0, 0, 0];
  for (let m = 0; m < some; m++) {
    const k = strong[Math.floor(m * strong.length / some)], one = new Float32Array(period);
    for (let i = 0; i < 2 * period; i++) one[i % period] += x[(k - 1) * period + i] * (.5 - .5 * Math.cos(Math.PI * i / period));
    BANDS.forEach(([a, b], q) => { let e = 0, h = Math.ceil(a * period / RATE), c = 0; for (; h * RATE / period < b; h++, c++) { let re = 0, im = 0; for (let i = 0; i < period; i++) { const w = 2 * Math.PI * h * i / period; re += one[i] * Math.cos(w); im += one[i] * Math.sin(w); } e += re * re + im * im; } power[q] += e / (c || 1); });
  }
  const db = power.map(p => 10 * Math.log10(p + 1e-12)), dull = some ? clamp((BRIGHT - (db[1] + db[2] + db[3] + db[4]) / 4 + db[0]) / 10.5, 0, 1.2) : 0;
  throats[name] = { dull, name, x, period, n, sings, level, tame, hisses, real, open, pieces: Object.fromEntries(list.map(u => [`${u.l} ${u.v} ${u.r}`, u])), links: Object.fromEntries(seams.map(u => [`${u.l} ${u.r}`, u])), from, into, starts, ends, before, after, found: new Map(), cos: Float32Array.from({ length: period }, (_, i) => Math.cos(2 * Math.PI * i / period)), sin: Float32Array.from({ length: period }, (_, i) => Math.sin(2 * Math.PI * i / period)), soft: Float32Array.from({ length: 2 * period }, (_, i) => .5 - .5 * Math.cos(Math.PI * i / period)) };
}

// In the page a throat is a script, tape/<name>.js, that calls Tape.add with the sound inside. build.js puts them into index.html.
const packed = {};
function add(name, data) { packed[name] = data; }
async function open(name) {
  if (!packed[name]) throw new Error('no recording of ' + name);
  const data = packed[name], text = atob(data.sound), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const Quiet = self.OfflineAudioContext || self.webkitOfflineAudioContext, sound = await new Quiet(1, 1, RATE).decodeAudioData(bytes.buffer);
  put(name, sound.getChannelData(0).slice(data.skip || 0), data); delete packed[name];
}
const ready = names => Promise.all([].concat(names).map(name => throats[name] ? null : coming[name] ||= open(name).catch(e => { delete coming[name]; throw e; })));

function pick(who) {
  const own = Object.entries(who.throat).filter(([name]) => throats[name]).sort((a, b) => b[1] - a[1])[0];
  if (own) return throats[own[0]];
  const wanted = Object.keys(who.throat)[0], sex = wanted ? wanted[1] : who.hz > 165 ? 'f' : 'm', all = Object.values(throats), same = all.filter(t => t.name[1] === sex), far = t => Math.abs(Math.log(RATE / t.period / who.hz));
  if (!all.length) throw new Error('no throat has been loaded');
  return (same.length ? same : all).reduce((a, b) => far(b) < far(a) ? b : a);
}

// ---------------------------------------------------------------- choosing pieces

// How one period sounds: the strength of every overtone up to 4,500 Hz, in dB. A vowel is judged at three places near its middle.
const PLACES = [.38, .5, .62];
function timbre(t, k) {
  const P = t.period, one = new Float32Array(P), out = [];
  for (let i = 0; i < 2 * P; i++) one[i % P] += (t.x[(k - 1) * P + i] || 0) * t.soft[i];
  for (let h = 1; h * RATE / P < 4500; h++) { let a = 0, b = 0; for (let i = 0, w = 0; i < P; i++, w = (w + h) % P) { a += one[i] * t.cos[w]; b += one[i] * t.sin[w]; } out.push(10 * Math.log10(a * a + b * b + 1e-7)); }
  const top = Math.max(...out), dull = out.map(v => Math.max(v, top - 45)), mean = dull.reduce((x, y) => x + y, 0) / dull.length;
  return { k, tone: dull.map(v => v - mean) };
}
const middles = (t, u) => u.middles ||= PLACES.map(share => timbre(t, Math.round(u.p[1] + share * (u.p[2] - u.p[1]))));
const unlike = (a, b) => { let s = 0; for (let i = 0; i < a.tone.length; i++) s += (a.tone[i] - b.tone[i]) ** 2; return Math.sqrt(s / a.tone.length); };

// Half a piece: `list` holds those that begin (or end) right. Good ones have a far end like the wanted one.
const best = (list, side, wanted) => list && list.reduce((a, b) => alike(b[side], wanted) > alike(a[side], wanted) ? b : a);
const few = (list, side, wanted) => { const good = u => alike(u[side], wanted) - 6 * u.rough; return list && [...list].sort((a, b) => good(b) - good(a)).slice(0, 10); };
function halves(t, l, v, r) {
  let found = null;
  family(v).forEach((vowel, i) => {
    const a = family(l).map((c, j) => [few(t.from[c + ' ' + vowel], 'r', r), j]).find(([u]) => u), b = family(r).map((c, j) => [few(t.into[vowel + ' ' + c], 'l', l), j]).find(([u]) => u);
    if (!a || !b) return;
    const cost = 1.6 * i + a[1] + b[1];
    if (found && cost >= found.cost) return;
    // Of all pairs, the two that sound most alike where they meet.
    let least = Infinity;
    for (const x of a[0]) for (const y of b[0]) for (const m of middles(t, x)) for (const n of middles(t, y)) { const d = unlike(m, n) - .8 * (alike(x.r, r) + alike(y.l, l)) + 4 * (x.rough + y.rough); if (d < least) { least = d; found = { cost, a: x, b: y, leave: m.k, enter: n.k, unlike: unlike(m, n) }; } }
  });
  return found;
}
function vowelOf(t, l, v, r) {
  const key = `${l} ${v} ${r}`;
  if (!t.found.has(key)) {
    const whole = t.pieces[key], two = whole && !whole.rough ? null : halves(t, l, v, r);
    t.found.set(key, whole && !(two && !two.cost && two.unlike < 7) ? { whole } : two || { whole: Object.values(t.pieces)[0] });
  }
  return t.found.get(key);
}
// Two consonants in a row, or one and silence: a stretch before the edge and one after it.
function seam(t, l, r) {
  const key = l + ' ' + r;
  if (t.found.has(key)) return t.found.get(key);
  let out = t.links[key] && { whole: t.links[key] };
  // The breath that ends a t. Often a little vowel slipped out there; another t has more breath. A last d opens like a t.
  const hard = { b: 'p', d: 't', ɡ: 'k', ɖ: 'ʈ' }[l[0]] || l[0];
  if (r === '#' && HOW[hard] === 'stop' && hard !== 'ʤ') {
    const breath = (u, to) => { const k = burst(t, u.p[0], u.p[1]), end = rest(t, hard, u.p[0], to); let e = 0; for (let j = k; j < end; j++) e += 10 ** (t.level[j] / 10); return { u, to: end, long: Math.min(.1, (end - k) * t.period / RATE), gain: 10 ** (clamp(t.open - 11 - 10 * Math.log10(e / Math.max(1, end - k) + 1e-10), -4, 10) / 20) }; };
    const all = [hard + 'ʰ', hard, ...family(hard).slice(0, 4)].filter(c => !'bdɡɖʤ'.includes(c[0])).flatMap(c => t.before[c] || []).map(u => breath(u, u.p[1])); if (out && hard === l[0]) { const own = breath(out.whole, out.whole.p[2]); own.long += .025; all.push(own); }
    const best = all.sort((a, b) => b.long - a.long)[0];
    if (best && best.long > .03) out = { a: { ...best.u, p: [best.u.p[0], best.to], gain: best.gain, done: true }, b: null };
  }
  if (!out) {
    const a = family(l).map(c => best(t.starts[c], 'r', r)).find(u => u), b = family(r).map(c => best(t.ends[c], 'l', l)).find(u => u), c = family(l).map(c => t.before[c]).find(u => u), d = family(r).map(c => t.after[c]).find(u => u);
    out = { a: l === '#' ? null : a ? { ...a, p: [a.p[0], a.p[1]] } : c && { ...c[0], p: [c[0].p[0], c[0].p[1]] }, b: r === '#' ? null : b ? { ...b, p: [b.p[1], b.p[2]] } : d && { ...d[0], p: [d[0].p[2], d[0].p[3]] } };
  }
  t.found.set(key, out);
  return out;
}

// ---------------------------------------------------------------- time

// How willing a period of a sound is to take more or less time, and the least and the most it can take, 1 being as on
// the tape. The silence of a stop and the middle of a vowel give way. The burst that ends a t doesn't, nor does a tap.
const shut = (t, k) => t.level[k] < t.open - 21, quiet = (t, k) => t.level[k] < t.open - 42;
function give(t, k, s, on, off, opened, least, last) {
  if (isVowel(s)) { const middle = clamp(Math.min(k - on + .5, off - k - .5) * t.period / RATE / .032, .15, 1); return [middle, .75 - .6 * middle, 1.6 + 1.6 * middle]; }
  const how = HOW[s[0]];
  if (how === 'stop') return shut(t, k) && !opened ? [1, least, 7] : 'bdɡɖ'.includes(s[0]) && t.sings[k] && t.level[k] < t.open - 4 ? [1, .8, 3] : shut(t, k - 1) || shut(t, k - 2) ? [.05, .95, 1.2] : [.3, .85, 1.6];     // closed, the burst, the breath after it
  return how === 'hiss' ? [.7, .45, 3] : how === 'tap' ? last ? t.level[k] > t.open - 22 ? [1, .8, 4] : [.3, .8, 1.5] : [.2, .75, 1.4] : [.8, .6, 2.6];
}
// `takes` are the stretches of tape that make one sound together. It should last `want` seconds, as far as it can: how
// long every period of theirs takes now. A stop stays closed for 30 ms at least, or nobody hears a stop.
const HURRIED = .75;                                                    // hurried sounds are hard to understand, whatever the score says
function stretch(t, s, takes, want, last) {
  const own = t.period / RATE, all = takes.flatMap(({ a, b, on, off }) => { const open = HOW[s[0]] === 'stop' ? burst(t, a, b) : Infinity; return Array.from({ length: b - a }, (_, i) => [a + i, on, off, a + i >= open]); }), closed = all.filter(([k, , , opened]) => shut(t, k) && !opened).length * own;
  const ways = all.map(([k, on, off, opened]) => give(t, k, s, on, off, opened, clamp(.03 / (closed || 1), .1, 1), last)), each = more => ways.map(([g, least, most]) => own * clamp(1 + more * g, least, most));
  if (want === null) return ways.map(() => own);
  if (HOW[s[0]] !== 'stop') want = Math.max(want, HURRIED * own * all.length);
  let low = -20, high = 60;
  for (let i = 0; i < 24; i++) { const more = (low + high) / 2; if (each(more).reduce((x, y) => x + y, 0) < want) low = more; else high = more; }
  return each((low + high) / 2);
}
// Where a stop opens: after its quietest period, the first one that is loud.
function burst(t, from, to) {
  let low = from; for (let k = from; k < to; k++) if (t.level[k] < t.level[low]) low = k;
  const loud = Math.max(t.open - 26, t.level[low] + 5); let k = low; while (k < to - 1 && t.level[k] < loud) k++;
  return k;
}
// Out of silence: where to begin with a sound whose second half is at from..on. A stop begins with its burst (there is
// nothing to hear before that, or a little hum in b, d, g). Of anything else the tape has the first half just before.
// If that half came out of silence on the tape too, so much the better: then the silence comes along, and the sound
// begins as sharply as it did there. Otherwise it has to be faded in.
function wake(t, s, from, on) {
  let k = from;
  if (HOW[s[0]] === 'stop') { k = burst(t, from, on); for (let i = 0; i < 8 && k > from && !quiet(t, k - 1) && t.sings[k - 1]; i++) k--; }
  else {
    const here = timbre(t, from), same = k => !quiet(t, k) && t.sings[k] === t.sings[from] && t.level[k] < t.level[from] + 2.5 && t.level[k] > t.level[from] - 16 && (!t.sings[k] || unlike(timbre(t, k), here) < 7);
    while (k > from - Math.max(on - from, .08 * RATE / t.period) - 1 && k > 1 && same(k - 1)) k--;
  }
  const still = [1, 2, 3, 4].find(j => k > j && t.level[k - j] < t.open - 38);
  return still ? { k: Math.max(1, k - still - 1), sharp: true } : { k, sharp: false };
}
// Into silence: where a sound has faded away, before the next word on the tape begins.
function rest(t, s, from, to) {
  const stop = HOW[s[0]] === 'stop'; let k = stop ? burst(t, from, to) : from, top = -99, low = 99, where = to;
  for (const first = k; k < to; k++) {
    if (quiet(t, k)) return k;
    if (stop && !'bdɡɖʤ'.includes(s[0]) && k > first && t.sings[k] && t.sings[k + 1] && t.level[k] > t.open - 16) return k;       // a little vowel slipped out after the t
    top = Math.max(top, t.level[k]); if (t.level[k] < low) { low = t.level[k]; where = k; }
    if (low < top - 12 && t.level[k] > low + 7) return where;
  }
  return to;
}

// ---------------------------------------------------------------- talking

const PLAIN = { throat: {}, manner: {}, seed: 0, old: 0, hz: 200, small: 1, pace: 1, lively: 0, late: 0, end: 0, drawl: 0, swing: 0 };

// Only until ways.js is there: something like a rhythm and a melody.
function simple(words, who, ask) {
  const all = words.flatMap((w, k) => w.map((p, i) => ({ ...p, word: k, last: k === words.length - 1 && !w.slice(i + 1).some(q => isVowel(q.s)) }))), tune = (i, u) => { const at = (i + u) / all.length; return 3.5 * Math.exp(-(((at - .25) / .22) ** 2)) - 6 * at + 2 + (ask ? 9 * Math.max(0, at - .7) / .3 : 0); };
  return all.map((p, i) => ({ s: p.s, beat: p.beat, word: p.word, dur: (isVowel(p.s) ? .105 * (p.beat ? 1.25 : .9) * (p.long ? 1.5 : 1) * (p.last ? 1.45 : 1) : .085) / (who.pace || 1), pitch: [0, .25, .5, .75, 1].map(u => tune(i, u)), force: isVowel(p.s) ? p.beat ? 1 : -2 : -8 }));
}

function plan(words, who, ask) {
  const ways = waysOfTalking();
  try { if (ways) return ways.score(words, who, ask); } catch (e) { /* its numbers have not been loaded */ }
  return simple(words, who, ask);
}

function sentence(t, { words, ask }, who, roll) {
  const heard = words.map(split).filter(w => w.length), score = plan(heard, who, !!ask), S = ['#', ...score.map(p => p.s), '#'], k = who.small || 1, P = t.period;
  if (!score.length) return new Float32Array(0);
  // Durations as they are before the sound is played `small` times faster.
  const long = [null, ...score.map(p => p.dur === null ? null : p.dur * k * Math.exp(.03 * clamp(roll.bell(), -2, 2))), null];

  // The pieces in a row, and the stretches of tape that each sound is made of: second half of a consonant, vowel, first half of the next.
  const parts = [], takes = S.map(() => []), spans = S.map(() => [0, 0]), last = S.length - 2, slow = s => 'nose smooth'.includes(HOW[s[0]]) ? 2.5 : 1.25;
  const start = (s, from, on) => {
    const { k, sharp } = wake(t, s, from, on), link = t.links['# ' + s]; suddenly = sharp;
    if (sharp || !link) return k;
    // This piece comes from inside a word. Somewhere else the tape has the same consonant out of silence.
    let a = link.p[2]; while (a > link.p[0] && !quiet(t, a - 1)) a--;
    if (link.p[2] - a < 2) return k;
    const piece = parts.pop(); begin(link, slow(s)); go(1, Math.max(1, a - 2), link.p[2]); parts.push(part = piece); suddenly = true;
    return from;
  };
  // A last r fades early. Most of it lies before its middle.
  const hold = a => { let k = a; while (k > 1 && a - k < .055 * RATE / P && t.level[k - 1] > t.open - 26) k--; if (!isVowel(S[last - 1])) part.gain *= .6; return k; };
  let part = null, now = 0, suddenly = false;
  const begin = (u, fade) => parts.push(part = { gain: u.gain, s: [], o: [], fade }), go = (i, a, b, on = -Infinity, off = Infinity) => { if (b > a) takes[i].push({ q: part, a, b, on, off }); if ('ptkʈbdɡɖ'.includes(S[i][0])) (part.stops ||= []).push([a, b, i === last || 'ptkʈ'.includes(S[i][0])]); };
  for (let i = 1; i <= last; i++) {
    const l = S[i], r = S[i + 1];
    if (isVowel(r)) continue;                                           // the vowel brings the end of this consonant with it
    if (!isVowel(l)) {                                                  // two consonants, or one and silence
      const u = seam(t, l, r), one = u.whole || u.a || Object.values(t.pieces)[0], [a, e] = one.p;
      begin(one, slow(l)); go(i, i === 1 ? start(l, a, e) : r === '#' && HOW[l[0]] === 'tap' ? hold(a) : a, one.done ? e : r === '#' ? rest(t, l, a, u.whole ? u.whole.p[2] : e) : e);
      if (r !== '#' && (u.whole || u.b)) { if (!u.whole) begin(u.b, 1.25); const [x, y] = u.whole ? [e, u.whole.p[2]] : u.b.p; go(i + 1, x, y); }
      continue;
    }
    // Here l is a vowel and a consonant follows. Go back over all vowels in this row.
    let first = i; while (isVowel(S[first - 1])) first--;
    for (let j = first; j <= i; j++) {
      const before = j === first ? S[j - 1] : '#', next = j === i ? r : '#', u = vowelOf(t, before, S[j], next), a = u.whole || u.a, b = u.whole || u.b, [from, on, off] = a.p, [, on2, off2, to] = b.p;
      const early = Math.round(on + .72 * (off - on)), late = Math.round(on2 + .28 * (off2 - on2)), end = next === '#' && j === i ? rest(t, '#', off2, to) : to;
      if (j === first) {
        begin(a, slow(before));
        go(j - (before !== '#'), j > 2 ? from : start(before === '#' ? S[j] : before, before === '#' ? on : from, before === '#' ? on + 6 : on), on, on);
        if (j === i && u.whole) { go(j, on, off, on, off); go(j + 1, off, end); continue; }
        go(j, on, j === i ? u.leave || Math.round((on + off) / 2) : early, on);
      }
      if (j === i) { begin(b, 0); part.glide = j === first ? .028 : .02; go(j, j === first ? u.enter || Math.round((on2 + off2) / 2) : late, off2, -Infinity, off2); go(j + 1, off2, end); }
      if (j !== first && j !== i) { begin(a, 0); part.glide = .02; go(j, late, Math.max(late + 2, early)); }
    }
  }
  // How long a sound should last: as the score says, but p, t and k in the beginning breathe as they do on the tape, b, d
  // and g hum a little before they open, and a last r is held.
  const wish = (i, s, own) => {
    if (s === '#' || long[i] === null) return null;
    if (i === 1 && HOW[s[0]] === 'stop') return 'bdɡɖ'.includes(s[0]) ? Math.max(own, .075 * k) : null;
    return i === last && HOW[s[0]] === 'tap' ? Math.max(long[i], .14 * k) : i === last && 'bdɡɖ'.includes(s[0]) ? Math.max(long[i], Math.min(own, .17 * k)) : long[i];
  };
  // When every period of the tape is said now.
  S.forEach((s, i) => {
    const mine = takes[i]; if (!mine.length) { spans[i] = [now, now]; return; }
    const own = mine.reduce((n, { a, b }) => n + b - a, 0) * P / RATE, each = stretch(t, s, mine, wish(i, s, own), i === last);
    let n = 0; spans[i][0] = now;
    for (const { q, a, b } of mine) { const since = now; if (!q.s.length) { q.s.push(a); q.o.push(now); } for (let j = a; j < b; j++) { now += each[n++]; q.s.push(j + 1); q.o.push(now); } q.first ??= now - since; q.last = now - since; }
    spans[i][1] = now;
  });
  // Where two pieces meet, neither should be louder than the other. They give in to each other on the way there.
  const loudness = (q, k, way) => { let e = 0; for (let j = 0; j < 3; j++) e += 10 ** (t.level[clamp(k + way * j, 0, t.n - 1)] / 10) / 3; return 10 * Math.log10(e * q.gain ** 2 + 1e-12); };
  parts.forEach((b, i) => { if (!i) return; const a = parts[i - 1], x = loudness(a, a.s[a.s.length - 1] - 1, -1), y = loudness(b, b.s[0], 1); if (Math.min(x, y) > t.open - 26) { const d = clamp(y - x, -14, 14) / 2; a.tail = d; b.head = -d; } });
  const lean = (q, s) => q.head || q.tail ? 10 ** (((q.head || 0) * clamp(1 - (s - q.o[0]) / q.first) + (q.tail || 0) * clamp(1 - (q.o[q.o.length - 1] - s) / q.last)) / 20) : 1;

  // The melody, five points in every sound, smoothed so that nobody jumps from one sound to the next. An old voice
  // trembles: ways.js puts that into the melody, and here it also swells and fades a little.
  const STEP = .004, notes = Math.ceil(now / STEP) + 2, line = new Float32Array(notes), force = new Float32Array(notes), centre = [];
  score.forEach((p, i) => { const [a, b] = spans[i + 1]; for (let m = Math.max(0, Math.ceil(a / STEP)); m * STEP <= b && m < notes; m++) { const u = clamp((m * STEP - a) / Math.max(1e-6, b - a)) * 4, q = Math.min(3, Math.floor(u)); line[m] = p.pitch[q] + (p.pitch[q + 1] - p.pitch[q]) * (u - q); } if (isVowel(p.s)) centre.push([(a + b) / 2, p.force]); });
  const lead = Math.ceil(spans[1][0] / STEP), end = Math.floor(spans[score.length][1] / STEP);
  for (let m = 0; m < notes; m++) { if (m < lead) line[m] = score[0].pitch[0]; if (m > end) line[m] = score[score.length - 1].pitch[4]; }
  for (let m = 0, c = 0; m < notes; m++) { if (!centre.length) break; const s = m * STEP; while (c < centre.length - 2 && s > centre[c + 1][0]) c++; const [a, f] = centre[c], [b, g] = centre[c + 1] || centre[c]; force[m] = 10 ** ((f + (g - f) * (b > a ? clamp((s - a) / (b - a)) : 0)) / 20); }
  const smooth = (x, r) => x.map((_, m) => { let s = 0, w = 0; for (let d = -r; d <= r; d++) if (x[m + d] !== undefined) { const h = r + 1 - Math.abs(d); s += h * x[m + d]; w += h; } return s / w; }), tune = smooth(line, 5);
  const shake = [roll.one() * 6.28, roll.one() * 6.28, roll.one() * 6.28], at = (x, s) => { const u = clamp(s / STEP, 0, notes - 1.001), m = Math.floor(u); return x[m] + (x[m + 1] - x[m]) * (u - m); };
  const pitch = s => who.hz / k * 2 ** ((at(tune, s) + .06 * Math.sin(2 * Math.PI * 2.1 * s / k + shake[1]) + .04 * Math.sin(2 * Math.PI * 7.3 * s / k + shake[2])) / 12);

  who.watch?.({ score, spans, lead: (.01 * RATE + P) / RATE, small: k, pitch, seams: parts.slice(1).map(q => q.o[0]), parts });      // for tests

  // Put the periods down, one after the other. Around a seam two pieces sound at once.
  const out = new Float32Array(Math.ceil((now + .03) * RATE) + 2 * P), hum = new Float32Array(out.length), lay = Math.round(.01 * RATE) + P, { x, soft, sings, tame, level, real, n } = t;
  const place = (q, s) => { const { s: S, o: O } = q, last = O.length - 1; if (s <= O[0]) return S[0] - (O[0] - s) * RATE / P; if (s >= O[last]) return S[last] + (s - O[last]) * RATE / P; let c = q.c || 0; while (O[c + 1] < s) c++; q.c = c; return S[c] + (s - O[c]) / Math.max(1e-9, O[c + 1] - O[c]) * (S[c + 1] - S[c]); };
  parts.forEach((q, i) => { const room = (a, b) => a && b ? .48 * (b.o[0] - a.o[0]) : 1; q.wide = Math.max(1e-4, Math.min(q.glide || q.fade * P / RATE, room(parts[i - 1], q), room(q, parts[i + 1]))); });
  // The burst of a stop must not be louder than the vowel after it, least of all in b, d and g. And on one note they
  // breathe too little after p, t and k.
  const lift = (q, k) => {
    const stop = (q.stops || []).find(([a, b]) => k >= a && k < b); if (!stop || shut(t, k)) return 1;
    const first = shut(t, k - 1) || shut(t, k - 2) || sings[k - 1], much = stop[2] ? first ? 1 : 1.35 : .6;
    return Math.min(much, 10 ** ((t.open - (stop[2] ? 4 : 7) - level[k]) / 20) / q.gain);
  };
  let c = 0, s = 0;
  while (s < now) {
    while (parts[c + 1] && s > parts[c + 1].o[0] + parts[c + 1].wide) c++;
    const a = parts[c], b = parts[c + 1] && s > parts[c + 1].o[0] - parts[c + 1].wide ? parts[c + 1] : null, mix = b ? clamp((s - b.o[0]) / (2 * b.wide) + .5) : 0;
    const pa = clamp(place(a, s), 1, n - 1), pb = b && clamp(place(b, s), 1, n - 1), main = b && mix > .5 ? pb : pa, voiced = sings[Math.round(main)], step = voiced ? 1 / pitch(s) * (1 + .0025 * roll.bell()) : P / RATE;
    const strong = at(force, s) * (1 + .07 * who.old * Math.sin(2 * Math.PI * 5.3 * s / k + shake[0])) * (voiced ? Math.min(1.35, step * RATE / P) : 1), noisy = b && !voiced && !sings[Math.round(pa)] === !sings[Math.round(pb)];
    for (const [q, p, share] of b ? [[a, pa, noisy ? Math.sqrt(1 - mix) : 1 - mix], [b, pb, noisy ? Math.sqrt(mix) : mix]] : [[a, pa, 1]]) {
      const near = Math.round(p), rate = 1 / Math.max(1e-6, (place(q, s + .5 * P / RATE) - place(q, s - .5 * P / RATE))), loose = !sings[near] && Math.abs(rate - 1) > .12 && level[near] > t.open - 32;
      const to = Math.round(s * RATE) + lay - P, g = share * strong * q.gain * tame[near] * lean(q, s);
      const copy = (from, g, on) => { for (let i = Math.max(0, -from, -to), e = Math.min(2 * P, x.length - from, out.length - to); i < e; i++) on[to + i] += x[from + i] * soft[i] * g; };
      if (!(sings[near] && voiced)) copy(Math.round((p + (loose ? .8 * (roll.one() - .5) : 0)) * P) - P, sings[near] ? g : g * lift(q, near), sings[near] ? hum : out);
      else { const low = Math.floor(p), part = p - low; if (rate < .8 && sings[low] && sings[low + 1] && part > .1 && part < .9) { copy((real[low] - 1) * P, g * (1 - part), hum); copy((real[low + 1] - 1) * P, g * part, hum); } else copy((real[near] - 1) * P, g, hum); }      // drawn out: in between two periods lies something of both
    }
    s += step;
  }
  brighten(hum, t.dull).forEach((v, i) => { out[i] += v; });
  // Out of silence and back into it, never at once.
  const fade = (from, long) => { const a = Math.round(from * RATE) + lay, n = Math.abs(Math.round(long * RATE)), way = Math.sign(long); for (let i = -2 * P; i < n; i++) { const j = a + way * i; if (j >= 0 && j < out.length) out[j] *= clamp(i / n) ** 1.5; } };
  fade(0, suddenly ? .002 : HOW[S[1][0]] === 'stop' ? .004 : .015); fade(now, -(isVowel(S[last]) ? .08 : .05));
  return shrink(out, k);
}

// Gives a dull voice its brightness back: up to 11 dB more above 1 kHz. Only what hums needs it, an s or a t doesn't.
const CURVE = [[0, 0], [500, 0], [1000, 5], [1600, 9], [2300, 11], [5000, 11], [7000, 9], [9000, 5], [12000, 4]], filters = new Map();
function brighten(x, much) {
  if (much < .05) return x;
  const H = 48, key = Math.round(much * 20);
  if (!filters.has(key)) {
    const gain = f => { const i = Math.max(1, CURVE.findIndex(([g]) => g >= f)), [a, p] = CURVE[i - 1], [b, q] = CURVE[i]; return 10 ** ((p + (q - p) * (f - a) / (b - a)) * key / 20 / 20); }, N = 240;
    filters.set(key, Float32Array.from({ length: 2 * H + 1 }, (_, i) => { const t = i - H; let s = gain(0) + gain(RATE / 2) * Math.cos(Math.PI * t); for (let k = 1; k < N; k++) s += 2 * gain(k * RATE / 2 / N) * Math.cos(Math.PI * k * t / N); return s / (2 * N) * (.5 + .5 * Math.cos(Math.PI * t / (H + 1))); }));
  }
  const w = filters.get(key), out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) { const v = x[i]; if (v) for (let j = Math.max(0, H - i), e = Math.min(2 * H + 1, x.length - i + H); j < e; j++) out[i + j - H] += v * w[j]; }
  return out;
}

// Played k times as fast: a smaller mouth, and a higher voice.
function shrink(x, k) {
  if (Math.abs(k - 1) < .004) return x;
  const n = Math.floor(x.length / k), cut = Math.min(1, 1 / k) * .97, H = 16, FINE = 64, sinc = Array.from({ length: FINE }, (_, f) => Float32Array.from({ length: 2 * H }, (_, i) => { const t = f / FINE - (i - H + 1), u = t * cut; return (Math.abs(u) < 1e-9 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u)) * cut * (.5 + .5 * Math.cos(Math.PI * clamp(t / H, -1, 1))); }));
  return Float32Array.from({ length: n }, (_, i) => { const at = i * k, a = Math.floor(at), w = sinc[Math.min(FINE - 1, Math.floor((at - a) * FINE))]; let s = 0; for (let j = 0; j < 2 * H; j++) { const v = x[a + j - H + 1]; if (v) s += v * w[j]; } return s; });
}

// Everybody is equally loud, and begins and ends softly.
function loud(x, aim = .095) {
  const step = RATE / 50, power = [];
  for (let i = 0; i + step <= x.length; i += step / 2) { let e = 0; for (let j = 0; j < step; j++) e += x[i + j] * x[i + j]; power.push(e / step); }
  const top = Math.max(...power, 1e-12), awake = power.filter(e => e > .0225 * top), gain = aim / Math.sqrt(awake.reduce((a, b) => a + b, 0) / (awake.length || 1) || 1);
  for (let i = 0; i < x.length; i++) { const y = x[i] * gain, a = Math.abs(y); x[i] = a > .6 ? Math.sign(y) * (.6 + .35 * Math.tanh((a - .6) / .35)) : y; }
  return x;
}
function edges(x) { const n = Math.min(Math.round(.006 * RATE), x.length >> 1); for (let i = 0; i < n; i++) { x[i] *= i / n; x[x.length - 1 - i] *= i / n; } return x; }

function speak(sentences, someone, take = 0) {
  const who = { ...PLAIN, ...someone }, t = pick(who), text = sentences.map(l => l.words.join(' ')).join('/'), roll = dice([...text].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 0x01000193), who.seed * 7919 + take * 104729 + 17)), bits = [new Float32Array(Math.round(.03 * RATE))];
  sentences.forEach((l, i) => { if (i || l.after) bits.push(new Float32Array(Math.round((.5 + .07 * clamp(roll.bell(), -2, 2)) * RATE))); bits.push(edges(sentence(t, l, { ...who, seed: who.seed + 1009 * take }, roll))); });
  bits.push(new Float32Array(Math.round(.14 * RATE)));
  const out = new Float32Array(bits.reduce((s, b) => s + b.length, 0));
  let at = 0;
  for (const b of bits) { out.set(b, at); at += b.length; }
  return loud(out);
}

return { RATE, add, put, ready, speak, split, has: () => Object.keys(throats), throats };
});
