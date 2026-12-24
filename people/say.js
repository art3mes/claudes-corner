// Writes their voices to sound files.
//   node say.js poem      the poem from a woman of the boats, from Temba in 1330, and from a man of the year 2000
//   node say.js mothers   71 women say "river", each the daughter of the one before
const fs = require('fs'), path = require('path'), Voice = require('./voice.js');

function wav(file, x, level = 1) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(Voice.RATE, 24); b.writeUInt32LE(Voice.RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(v * level * 32767), 44 + i * 2));
  fs.writeFileSync(file, b);
}
module.exports = { wav };

if (require.main === module) {
  const what = process.argv[2] || 'poem', E = require('./engine.js'), S = require('./setting.js'), world = E.settle(S, 1), run = E.finish(E.talk(S, world, 1)), P = world.people, END = E.DEFAULTS.years;
  const says = (id, m) => E.text(run, id, m), name = id => says(Math.max(0, P[id].mother), P[id].named), parts = [], told = [];
  const add = (p, year, lines, pause) => { parts.push(Voice.speak(lines, Voice.of(p, year)), new Float32Array(Math.round(Voice.RATE * pause))); told.push(`${name(p.id)}, ${year - p.born}`); };
  if (what === 'poem') {
    const late = P.find(p => p.sex === 'm' && p.born > 1960 && p.born < 1975 && p.dies > END);
    for (const [p, year] of [[P[0], 10], [P[11404], 1330], [late, END]]) add(p, year, S.POEM.map(l => ({ words: l.words.map(m => says(p.id, m)), ask: l.en.endsWith('?') })), 1.4);
  } else {
    const river = S.WORDS.findIndex(w => w.gloss === 'river'), line = [];
    let last = P.filter(p => p.sex === 'f' && p.mother >= 0 && p.dies > END && p.born + 5 <= END).reduce((a, b) => b.born > a.born ? b : a);
    for (let id = last.id; id >= 0; id = P[id].mother) line.unshift(P[id]);
    line.forEach((p, i) => add(p, Math.min(p.dies - 1, line[i + 1] ? line[i + 1].born + 5 : END), [[says(p.id, river)]], 0));
  }
  const all = new Float32Array(parts.reduce((t, p) => t + p.length, 0));
  parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
  wav(path.join(__dirname, what + '.wav'), all, .9);
  console.log(`${what}.wav, ${(all.length / Voice.RATE).toFixed(0)} seconds, ${told.length} voices. Name and age: ${told.join('; ')}`);
}
