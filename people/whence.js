// Can you hear where someone grew up? Everybody says the same two lines, in the words of the
// boats, so only the accent can give them away. This program hears three grown-ups from every
// village, and then has to say where a stranger comes from. It knows nothing but the sound.
//   node whence.js 1        the first river (a quarter of a minute)
//   node whence.js 1 off    the same people with their accents taken away: what guessing gets
//   node whence.js 1 on 200 the year 200 instead of 2000
//   node whence.js 1 human  the human voices of human.js, where it knows only one person from every village
//                           (four minutes, needs ../voicebox); add off here too
//   node whence.js 1 page   the same as they sound in the page, joined from recordings (needs ../voicebox/tape)
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const Voice = require('./voice.js'), Accent = require('./accent.js'), Human = require('./human.js'), Tape = require('./tape.js'), E = require('./engine.js'), S = require('./setting.js');
const flags = process.argv.slice(3), off = flags.includes('off'), page = flags.includes('page'), human = page || flags.includes('human');
const RATE = 16000, YEAR = +flags.find(f => +f) || E.DEFAULTS.years, LINES = [0, 5], HELPERS = 4;
const TOWN = human ? 2 : 6, ASK = human ? [[0, [1]], [1, [0]]] : [3, 4, 5].map(stranger => [stranger, [0, 1, 2]]);      // people from every village, and who of them is known when
const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);

// ---------------------------------------------------------------- hearing

function slower(x, from, to) {                                        // the same sound with fewer samples a second
  const step = from / to, cut = .95 / step, half = 10 * step;
  return Float32Array.from({ length: Math.floor(x.length / step) }, (_, i) => {
    let s = 0;
    for (let k = Math.max(0, Math.ceil(i * step - half)); k <= Math.min(x.length - 1, i * step + half); k++) { const t = (i * step - k) * cut; s += x[k] * (t ? Math.sin(Math.PI * t) / (Math.PI * t) : 1) * (.5 + .5 * Math.cos(Math.PI * (i * step - k) / half)) * cut; }
    return s;
  });
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let s = 2; s <= n; s <<= 1) for (let k = 0; k < s / 2; k++) {
    const c = Math.cos(-2 * Math.PI * k / s), d = Math.sin(-2 * Math.PI * k / s);
    for (let p = k; p < n; p += s) { const q = p + s / 2, r = re[q] * c - im[q] * d, t = re[q] * d + im[q] * c; re[q] = re[p] - r; im[q] = im[p] - t; re[p] += r; im[p] += t; }
  }
}
// Pitch every 15 ms, or 0 where nothing hums: how well does the sound match itself a moment later?
// Of all the possible answers, the ones that make the smoothest melody.
function melody(x) {
  const R = 4000, y = slower(x, RATE, R), hop = R * .015, W = 100, min = Math.floor(R / 480), max = Math.ceil(R / 65), top = y.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  let best = null;
  for (let f = 0; f * hop + W + max + 2 < y.length; f++) {
    const at = f * hop | 0, c = [], power = l => { let e = 0; for (let i = 0; i < W; i++) e += y[at + l + i] ** 2; return e; }, e0 = power(0);
    for (let l = min - 1; l <= max + 1; l++) { let s = 0; for (let i = 0; i < W; i++) s += y[at + i] * y[at + l + i]; c[l] = s / Math.sqrt(e0 * power(l) + 1e-9 + 1e-5 * W * top * top); }
    const list = [{ st: null, cost: .55 }];
    for (let l = min; l <= max; l++) if (c[l] > .4 && c[l] >= c[l - 1] && c[l] > c[l + 1]) list.push({ st: 12 * Math.log2(R / (l + (c[l - 1] - c[l + 1]) / (2 * (c[l - 1] - 2 * c[l] + c[l + 1])))), cost: 1 - c[l] + .0006 * l });
    best = list.map(({ st, cost }) => {
      if (!best) return { st, cost, was: null };
      const [was, sum] = best.map(b => [b, b.cost + (b.st === null !== (st === null) ? .25 : st === null ? 0 : Math.abs(st - b.st) * .08)]).reduce((a, b) => b[1] < a[1] ? b : a);
      return { st, cost: sum + cost, was };
    });
  }
  const out = [];
  for (let p = best.reduce((a, b) => b.cost < a.cost ? b : a); p; p = p.was) out.unshift(p.st);
  return out;
}
const SIZE = 512, BANDS = 18, edge = Array.from({ length: BANDS + 2 }, (_, i) => 700 * (10 ** ((100 + i * 2600 / (BANDS + 1)) / 2595) - 1));      // spaced like the ear
// What is left of a line once you ignore who says it: how the shape of the sound and the melody move.
function impression(sound, rate = Voice.RATE) {
  const x = slower(sound, rate, RATE), tune = melody(x), shape = tune.map((_, f) => {
    const re = new Float64Array(SIZE), im = new Float64Array(SIZE), at = f * 240 + 40;
    for (let i = 0; i < 320; i++) re[i] = ((x[at + i] || 0) - .95 * (x[at + i - 1] || 0)) * (.5 - .5 * Math.cos(2 * Math.PI * i / 319));
    fft(re, im);
    return Array.from({ length: BANDS }, (_, j) => { let e = 1e-9; for (let k = Math.ceil(edge[j] / RATE * SIZE); k < edge[j + 2] / RATE * SIZE; k++) { const hz = k * RATE / SIZE; e += (hz < edge[j + 1] ? (hz - edge[j]) / (edge[j + 1] - edge[j]) : (edge[j + 2] - hz) / (edge[j + 2] - edge[j + 1])) * (re[k] ** 2 + im[k] ** 2); } return 10 * Math.log10(e); });
  });
  const loud = shape.map(s => Math.max(...s)), top = Math.max(...loud), on = loud.findIndex(v => v > top - 35), off = loud.findLastIndex(v => v > top - 35) + 1;
  const flat = shape.slice(on, off).map(s => { const m = mean(s); return s.map(v => Math.max(-30, v - m)); }), usual = flat[0].map((_, k) => mean(flat.map(s => s[k])));
  const notes = tune.slice(on, off), middle = mean(notes.filter(v => v !== null));
  let last = 0;
  return flat.map((s, i) => { if (notes[i] !== null) last = notes[i] - middle; return Float32Array.from([...s.map((v, k) => v - usual[k]), 5 * last]); });
}
// How unlike two impressions are, after stretching one in time to fit the other.
function unlike(a, b) {
  let before = new Float64Array(b.length + 1).fill(Infinity);
  before[0] = 0;
  for (const p of a) {
    const row = new Float64Array(b.length + 1).fill(Infinity);
    for (let j = 1; j <= b.length; j++) { let s = 0; for (let k = 0; k < p.length; k++) s += (p[k] - b[j - 1][k]) ** 2; const c = Math.sqrt(s / p.length); row[j] = c + Math.min(before[j - 1], before[j] + .3 * c, row[j - 1] + .3 * c); }
    before = row;
  }
  return before[b.length] / (a.length + b.length);
}

// ---------------------------------------------------------------- asking

async function humans(people, voices) {
  const jobs = people.map(p => {
    const w = off ? Human.habits(Voice.WAYS.map(() => 0)) : voices.habits(p.id), lines = LINES.map(l => ({ words: S.POEM[l].words.map(m => Human.spell(S.WORDS[m].form, w, S.WORDS[m].form.length < 3)), ask: S.POEM[l].en.endsWith('?') }));
    return { ...voices.voice(p, YEAR, w), lines, text: lines.map(l => l.words.join(' ') + (l.ask ? '?' : '.')).join(' ') };
  });
  if (page) return jobs.flatMap(j => j.lines.map(l => [Tape.speak([l], j)]));
  return (await Human.talk(jobs.map(({ lines, ...j }) => j))).flatMap(({ data, parts }) => parts.map(([a, b]) => [Float32Array.from({ length: b - a }, (_, i) => data.readInt16LE((a + i) * 2) / 32768)]));
}

if (!isMainThread) {
  for (const [i, who, line] of workerData) parentPort.postMessage([i, who instanceof Float32Array ? impression(who, 24000) : impression(Voice.speak([{ words: S.POEM[line].words.map(m => S.WORDS[m].form), ask: S.POEM[line].en.endsWith('?') }], who))]);
} else (async () => {
  const river = +process.argv[2] || 1, world = E.settle(S, river), run = E.finish(E.talk(S, world, river)), accent = Accent.grow(world, run, Voice), towns = S.SITES.map(() => []);
  for (const p of world.people) { const age = YEAR - p.born, v = E.home(p, YEAR)[1]; if (p.dies > YEAR && age > 16 && age < 60 && accent.grew[p.id] === v) towns[v].push(p); }
  const here = towns.map((t, v) => [v, t.slice(0, TOWN)]).filter(([, t]) => t.length === TOWN), all = here.flatMap(([, t]) => t), heard = [];
  const jobs = (human ? await humans(all, Human.grow(world, run, page && Human.tapes(Tape, process.env.TAPE))) : all.flatMap(p => LINES.map(line => [off ? Voice.of(p, YEAR, accent.body(p.id)) : accent.voice(p, YEAR), line]))).map((j, i) => [i, ...j]);
  await Promise.all(Array.from({ length: HELPERS }, (_, h) => new Promise((done, no) => new Worker(__filename, { workerData: jobs.filter(([i]) => i % HELPERS === h) }).on('message', ([i, x]) => heard[i] = x).on('error', no).on('exit', done))));
  const lines = (town, person) => LINES.map((_, l) => heard[(town * TOWN + person) * LINES.length + l]);
  let right = 0, asked = 0;
  here.forEach((_, t) => { for (const [s, known] of ASK) {
    const guess = here.map((_, u) => mean(known.map(k => mean(lines(t, s).map((x, l) => unlike(x, lines(u, k)[l])))))), best = guess.indexOf(Math.min(...guess));
    asked++; if (best === t) right++;
  } });
  console.log(`river ${river} in ${YEAR}, ${here.length} villages, ${page ? 'voices of the page, ' : human ? 'human voices, ' : ''}accents ${off ? 'off' : 'on'}: ${right} of ${asked} strangers placed`);
})();
