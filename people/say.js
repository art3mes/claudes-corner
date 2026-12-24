// Writes their voices to sound files.
//   node say.js accents   ten people from ten villages, year 2000, all saying the same line in the words of the boats
//   node say.js poem      the poem from a woman of the boats, from Temba in 1330, and from a man of the year 2000
//   node say.js mothers   71 women say "river", each the daughter of the one before
const fs = require('fs'), path = require('path'), Voice = require('./voice.js'), Accent = require('./accent.js');

function wav(file, x, level = 1) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(Voice.RATE, 24); b.writeUInt32LE(Voice.RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(v * level * 32767), 44 + i * 2));
  fs.writeFileSync(file, b);
}
module.exports = { wav };

if (require.main === module) {
  const what = process.argv[2] || 'accents', E = require('./engine.js'), S = require('./setting.js'), world = E.settle(S, 1), run = E.finish(E.talk(S, world, 1)), P = world.people, END = E.DEFAULTS.years, accent = Accent.grow(world, run, Voice);
  const says = (id, m) => E.text(run, id, m), name = id => says(Math.max(0, P[id].mother), P[id].named), parts = [], told = [];
  const add = (p, year, lines, pause) => { parts.push(Voice.speak(lines, accent.voice(p, year)), new Float32Array(Math.round(Voice.RATE * pause))); told.push(`${name(p.id)}, ${year - p.born}`); return p; };
  if (what === 'poem') {
    const late = P.find(p => p.sex === 'm' && p.born > 1960 && p.born < 1975 && p.dies > END);
    for (const [p, year] of [[P[0], 10], [P[11404], 1330], [late, END]]) add(p, year, S.POEM.map(l => ({ words: l.words.map(m => says(p.id, m)), ask: l.en.endsWith('?') })), 1.4);
  } else if (what === 'accents') {
    // Ten villages as unlike each other as possible, and from each a man, a woman, a child or someone old.
    const here = P.filter(p => p.dies > END && p.born + 5 <= END), towns = new Map(), far = (a, b) => Math.hypot(...a.map((x, k) => x - b[k]));
    for (const p of here) if (accent.grew[p.id] === E.home(p, END)[1]) (towns.get(accent.grew[p.id]) || towns.set(accent.grew[p.id], []).get(accent.grew[p.id])).push(p);
    const mid = new Map([...towns].map(([v, t]) => [v, Voice.WAYS.map((_, k) => t.reduce((s, p) => s + accent.ways(p.id)[k], 0) / t.length)])), chosen = [];
    for (const nought = Voice.WAYS.map(() => 0); chosen.length < Math.min(10, mid.size);) chosen.push([...mid.keys()].filter(v => !chosen.includes(v)).map(v => [v, Math.min(...(chosen.length ? chosen.map(u => far(mid.get(v), mid.get(u))) : [far(mid.get(v), nought)]))]).sort((a, b) => b[1] - a[1])[0][0]);
    const sort = [['m', 25, 50], ['f', 25, 50], ['m', 62, 99], ['f', 5, 9], ['f', 18, 45], ['m', 18, 45], ['f', 62, 99], ['m', 5, 9]];
    chosen.forEach((v, i) => { const [sex, a, b] = sort[i % sort.length], fits = towns.get(v).filter(p => p.sex === sex && END - p.born >= a && END - p.born <= b), p = add((fits.length ? fits : towns.get(v))[0], END, [S.POEM[0].words.map(m => S.WORDS[m].form)], .45); told[i] += `: ${p.sex === 'f' ? 'she' : 'he'} ${Voice.tell(accent.ways(p.id)).slice(0, 3).join('; ')}`; });
  } else {
    const river = S.WORDS.findIndex(w => w.gloss === 'river'), line = [];
    let last = P.filter(p => p.sex === 'f' && p.mother >= 0 && p.dies > END && p.born + 5 <= END).reduce((a, b) => b.born > a.born ? b : a);
    for (let id = last.id; id >= 0; id = P[id].mother) line.unshift(P[id]);
    line.forEach((p, i) => add(p, Math.min(p.dies - 1, line[i + 1] ? line[i + 1].born + 5 : END), [[says(p.id, river)]], 0));
  }
  const all = new Float32Array(parts.reduce((t, p) => t + p.length, 0));
  parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
  wav(path.join(__dirname, what + '.wav'), all, .9);
  console.log(`${what}.wav, ${(all.length / Voice.RATE).toFixed(0)} seconds, ${told.length} voices${what === 'accents' ? ':\n' + told.join('\n') : '. Name and age: ' + told.join('; ')}`);
}
