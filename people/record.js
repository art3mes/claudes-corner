// What a throat has to say once, so that it can say everything. The river has far too many words to
// record (32,000 in one history, counting accents), but they are made of few pieces: from the middle of
// one consonant, over a vowel, to the middle of the next. This counts the pieces in four rivers, takes
// the ones that are needed most, and strings them into words that waste nothing.
//   node record.js script.json        then record.py says it, once for every throat
const fs = require('fs'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const E = require('./engine.js'), S = require('./setting.js'), Human = require('./human.js');
const RIVERS = [1, 2, 3, 4], SECONDS = 215, RARE = 2.5e-4, isVowel = s => 'aeiouøyəɑæɔɛɪʊɯAO'.includes(s[0]);

function split(word) {                                                // "tʰˈɑ̃ːm" is tʰ, a stressed ɑ̃, m
  const out = []; let beat = false;
  for (const c of word) {
    if (c === 'ˈ') beat = true; else if (c === 'ː') continue; else if (c === 'ʰ' || c === '\u0303') out[out.length - 1].s += c;
    else { out.push({ s: c, beat: beat && isVowel(c) }); if (isVowel(c)) beat = false; }
  }
  return out;
}
function count(seed) {
  const world = E.settle(S, seed), voices = Human.grow(world, E.finish(E.talk(S, world, seed))), pieces = {}, links = {};
  world.people.forEach((p, i) => {
    if (p.dies - p.born < 6 || p.born > E.DEFAULTS.years - 6 || i % 4) return;
    S.WORDS.forEach((_, m) => {
      const word = [{ s: '#' }, ...split(voices.spelt(p, m)), { s: '#' }];
      word.forEach((x, k) => {
        if (k === 0 || k === word.length - 1) return;
        const l = word[k - 1].s, r = word[k + 1].s;
        if (isVowel(x.s)) { if (!isVowel(l) && !isVowel(r)) { const c = pieces[`${l} ${x.s} ${r}`] ||= [0, 0]; c[+x.beat]++; } }
        else { if (!isVowel(l)) links[`${l} ${x.s}`] = (links[`${l} ${x.s}`] || 0) + 1; if (r === '#') links[`${x.s} #`] = (links[`${x.s} #`] || 0) + 1; }
      });
    });
  });
  return { pieces, links };
}
// About how long each takes to say.
const LONG = s => isVowel(s) ? .125 : 'ɾ'.includes(s[0]) ? .05 : 'sʃʂʧʤfθvzʒðxɣβ'.includes(s[0]) ? .1 : s[1] ? .11 : .08, cost = key => { const [l, v, r] = key.split(' '); return LONG(v) + (l === '#' ? .1 : LONG(l) / 2) + (r === '#' ? .1 : LONG(r) / 2); };

function choose(counts) {
  const pieces = new Map(), links = new Map();
  for (const c of counts) { for (const [k, [a, b]] of Object.entries(c.pieces)) { const x = pieces.get(k) || [0, 0]; pieces.set(k, [x[0] + a, x[1] + b]); } for (const [k, n] of Object.entries(c.links)) links.set(k, (links.get(k) || 0) + n); }
  const all = [...pieces.values()].reduce((s, [a, b]) => s + a + b, 0), order = [...pieces].map(([key, [a, b]]) => ({ key, n: a + b, beat: b > a })).sort((a, b) => b.n / cost(b.key) - a.n / cost(a.key));
  const halves = new Map(), take = new Map(), has = new Set(), half = k => { const [l, v, r] = k.split(' '); return [`${l} ${v} `, ` ${v} ${r}`]; };
  for (const { key, n } of order) for (const h of half(key)) halves.set(h, (halves.get(h) || 0) + n);
  const add = p => { if (!take.has(p.key)) { take.set(p.key, p); half(p.key).forEach(h => has.add(h)); } };
  // First every half that turns up often enough, so that nearly any word can be put together. Then whole pieces by use.
  for (const [h, n] of [...halves].sort((a, b) => b[1] - a[1])) if (n > all * RARE && !has.has(h)) add(order.find(p => half(p.key).includes(h)));
  let time = [...take.keys()].reduce((s, k) => s + cost(k), 0);
  for (const p of order) { if (time > SECONDS * .93) break; if (!take.has(p.key)) { add(p); time += cost(p.key); } }
  const joints = [...links].sort((a, b) => b[1] - a[1]), total = joints.reduce((s, x) => s + x[1], 0); let sum = 0;
  const some = new Map(joints.filter(([, n]) => { const go = sum < .995 * total; sum += n; return go; }));
  const whole = [...take.values()].reduce((s, p) => s + p.n, 0) / all, made = order.reduce((s, p) => s + (half(p.key).every(h => has.has(h)) ? p.n : 0), 0) / all;
  console.log(`${take.size} pieces and ${some.size} joints: ${(100 * whole).toFixed(1)}% of all vowels have their piece, ${(100 * made).toFixed(2)}% have both halves`);
  return { take, some };
}
// Words that use every piece once: go from consonant to consonant, along pieces that are still to be said.
function string({ take, some }) {
  const from = new Map(), left = new Map(some), words = []; let todo = take.size;
  for (const p of take.values()) { const l = p.key.split(' ')[0]; if (!from.has(l)) from.set(l, []); from.get(l).push(p); }
  const more = s => from.get(s)?.length || 0;
  while (todo || left.size) {
    const word = []; let at = '#', beats = 0;
    for (;;) {
      const list = from.get(at) || [];
      let i = beats >= 5 ? list.findIndex(p => p.key.endsWith('#')) : -1;
      if (i < 0 && list.length) i = list.reduce((b, p, k) => { const r = p.key.split(' ')[2], v = r === '#' ? -5 : Math.min(9, more(r)); return v > b[1] ? [k, v] : b; }, [0, -Infinity])[0];
      if (i >= 0 && beats < 8) { const [p] = list.splice(i, 1), [, v, r] = p.key.split(' '); todo--; word.push([v, p.beat]); beats++; at = r; if (r === '#') break; word.push([r, false]); continue; }
      const link = [...left.keys()].filter(k => k.startsWith(at + ' ')).map(k => k.split(' ')[1]).sort((a, b) => (b === '#' ? (beats >= 3 ? 99 : -1) : more(b)) - (a === '#' ? (beats >= 3 ? 99 : -1) : more(a)))[0];
      if (link && beats < 8) { left.delete(`${at} ${link}`); at = link; if (link === '#') break; word.push([link, false]); continue; }
      if (at === '#') { const next = [...from].filter(([s, l]) => l.length && s !== '#').sort((a, b) => b[1].length - a[1].length)[0]?.[0] || [...left.keys()][0]?.split(' ')[0]; if (!next || word.length) break; word.push([next, false]); at = next; continue; }
      break;                                                          // nothing more starts with this consonant, so the word ends here
    }
    if (word.length) words.push(word); else break;
  }
  return words;
}

if (!isMainThread) parentPort.postMessage(count(workerData));
else (async () => {
  const counts = await Promise.all(RIVERS.map(seed => new Promise((done, no) => new Worker(__filename, { workerData: seed }).on('message', done).on('error', no))));
  const words = string(choose(counts)), sounds = words.reduce((s, w) => s + w.length, 0);
  fs.writeFileSync(process.argv[2] || 'script.json', JSON.stringify(words));
  console.log(`${words.length} words, ${sounds} sounds, about ${words.reduce((s, w) => s + .2 + w.reduce((t, [x]) => t + LONG(x), 0), 0).toFixed(0)} seconds`);
  console.log(words.slice(0, 12).map(w => w.map(([s, b]) => (b ? 'ˈ' : '') + s).join('')).join(' '));
})();
