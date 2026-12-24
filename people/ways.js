// How a sentence moves: how long every sound lasts, how loud it is, and the melody. Kokoro knows this
// from listening to people, but it is far too big for a page. So ways.py let 48 of its voices say the same
// words and lines of the river, and wrote down what they do: ways.json. This program says new words with it.
//
// Lengths and loudness follow rules, a few dozen numbers for every voice. Melodies don't: an average of many
// melodies is dull. So every melody here is one that a voice really used, for a real word with as many beats
// and the lean in the same place, bent to fit the new one.
//
//   Ways.score(words, who, ask)      words: [[{ s, beat, long }, ...], ...], who: from Cast's voice()
//     -> [{ s, beat, word, dur, pitch: [5 numbers], force }]
//        dur in seconds; pitch in semitones from the middle of the speaker's own voice, at the beginning, at each
//        quarter and at the end of the sound; force in dB, 0 is an ordinary vowel
//   Ways.phones('tˈaːlɡa')           splits a spelt word into its sounds
(function (root) {
  const KINDS = ['aɑæ', 'eɛoɔø', 'iɪuʊɯy', 'ə', 'AO', 'ptkʈ', '', 'bdɡɖ', 'sʂʃfθhxʧ', 'vðzʒɣβʤ', 'mnŋɳ', 'lrɾɹʁwj'], VOWELS = KINDS.slice(0, 5).join('');
  const isVowel = p => !!p && VOWELS.includes(p.s[0]), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), kindOf = p => p.s.includes('ʰ') ? 6 : Math.max(5 * !isVowel(p), KINDS.findIndex(k => k.includes(p.s[0])));
  const RULES = 46;
  let data = null;

  function phones(spelt) {
    const out = []; let beat = false;
    for (const c of spelt) {
      if (c === 'ˈ' || c === 'ˌ') beat = true;
      else if (c === 'ː') out[out.length - 1].long = true;
      else if (c === 'ʰ' || c === '\u0303') out[out.length - 1].s += c;
      else { const v = VOWELS.includes(c); out.push({ s: c, beat: beat && v, long: false }); if (v) beat = false; }
    }
    return out;
  }

  // Where a sound stands. Vowels: 0 the last sound, 1 the last vowel but a consonant follows, 2 the same and it is the only
  // one, 3 any other, 9 the same if it is leaned on. Consonants: 4 the first sound, 5 l w j r inside, 6 others inside, 7 the last
  // sound, 8 the same if it is a stop.
  function place(all, i) {
    const k = kindOf(all[i]), last = i === all.length - 1;
    if (isVowel(all[i])) return all.slice(i + 1).some(isVowel) ? (all[i].beat ? 9 : 3) : last ? 0 : all.slice(0, i).some(isVowel) ? 1 : 2;
    return i === 0 ? 4 : last ? (k === 5 || k === 6 ? 8 : 7) : k === 11 ? 5 : 6;
  }

  // What the rules look at. ways.py has the same list, in the same order.
  function traits(all, i, words, ask) {
    const p = all[i], prev = all[i - 1], next = all[i + 1], x = new Array(RULES).fill(0), line = words > 1, set = (k, v) => { x[k] = typeof v === 'number' ? v : v ? 1 : 0; };
    x[kindOf(p)] = 1;
    if (!line) x[36 + place(all, i)] = 1;             // a word on its own takes its time
    if (isVowel(p)) {
      const later = all.slice(i + 1), lastInWord = !later.some(q => q.word === p.word && isVowel(q)), last = !later.some(isVowel), beats = all.filter(q => q.word === p.word && isVowel(q)).length, k = next ? kindOf(next) : -1;
      set(12, p.beat); set(13, p.long); set(14, lastInWord && !last); set(15, last && !next); set(16, last && next); set(17, clamp(beats - 2, -1, 2)); set(18, k === 5 || k === 6 || k === 8);
      set(19, next && !isVowel(next) && all[i + 2] && !isVowel(all[i + 2])); set(20, line); set(21, ask && last); set(22, p.beat && last); set(23, p.s.includes('\u0303')); set(24, !prev); set(25, isVowel(prev) || isVowel(next));
    } else {
      const first = !prev || prev.word !== p.word, end = !next || next.word !== p.word;
      set(26, !prev); set(27, first && prev); set(28, isVowel(next) && next.beat); set(29, end && next); set(30, !next); set(31, next && !isVowel(next)); set(32, prev && !isVowel(prev)); set(33, line); set(34, isVowel(prev) && prev.beat); set(35, ask && !next);
    }
    return x;
  }

  // Everything is heard a moment before Kokoro is told to say it, and not everything equally early. In ms, for the border before sound i.
  function early(all, i) {
    const p = all[i], prev = all[i - 1];
    if (!prev) return isVowel(p) ? 60 : 'wjl'.includes(p.s[0]) ? 105 : [130, 130, 85, 115, 100, 120, 56][kindOf(p) - 5];
    if (!p) return 15;
    if (isVowel(p) && !isVowel(prev)) { const k = kindOf(prev); return k === 10 ? 92 : k === 11 ? 68 : 60; }
    return p.word !== prev.word ? 33 : 62;
  }

  const dice = seed => { let s = seed | 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const hash = text => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h; };
  const level = c => { const n = c.charCodeAt(0); return ((n > 92 ? n - 1 : n) - 79) / 4; };       // one letter for every quarter of a semitone

  // Which of the kept melodies fits these words best. shape: for every word [beats, which one is leaned on (-1: none)].
  function nearest(shape, ask, shut, roll) {
    let best = null, least = Infinity;
    data.shapes.forEach((s, i) => {
      let far = (s.ask !== ask) * 6 + (s.shut !== shut) * .8 + roll() * .7;
      if ((s.words.length > 1) !== (shape.length > 1)) far += 50;
      far += 8 * Math.abs(s.words.length - shape.length);
      shape.forEach(([n, hit], w) => { const [m, h] = s.words[Math.min(w, s.words.length - 1)], place = (a, b) => a < 0 ? -.4 : b < 2 ? .5 : a / (b - 1); far += 1.5 * Math.abs(n - m) + 2 * Math.abs(place(hit, n) - place(h, m)); });
      if (far < least) { least = far; best = i; }
    });
    return best;
  }
  // The place of beat k of a word in another word: first on first, last on last, the lean on the lean.
  function across(k, [n, hit], [m, h]) {
    if (m === 1) return 0;
    if (n === 1) return h >= 0 && hit >= 0 ? h : (m - 1) / 2;
    if (hit > 0 && h > 0 && hit < n - 1 && h < m - 1) return k <= hit ? k / hit * h : h + (k - hit) / (n - 1 - hit) * (m - 1 - h);
    return k / (n - 1) * (m - 1);
  }

  // One melody, for the voices in `mix`: five heights for every vowel, and one for each end.
  function melody(shape, ask, shut, mix, roll) {
    const kept = data.shapes[nearest(shape, ask, shut, roll)], per = kept.words.length > 1 ? 3 : 5, beats = kept.words.reduce((s, [n]) => s + n, 0), size = beats * per + 2, sum = new Float64Array(size);
    for (const [v, weight] of mix) { const letters = data.tunes[v]; for (let i = 0; i < size; i++) sum[i] += weight * level(letters[kept.at + i]); }
    const at = (beat, t) => { const x = 1 + beat * per + t * (per - 1), k = Math.min(size - 2, Math.floor(x)); return sum[k] + (sum[k + 1] - sum[k]) * (x - k); }, out = [];
    let before = 0;
    const starts = kept.words.map(([n]) => (before += n) - n);
    shape.forEach((word, w) => {
      const from = Math.min(w, kept.words.length - 1);
      for (let k = 0; k < word[0]; k++) { const place = across(k, word, kept.words[from]), low = Math.floor(place), part = place - low; out.push([0, .25, .5, .75, 1].map(t => part ? (1 - part) * at(starts[from] + low, t) + part * at(starts[from] + low + 1, t) : at(starts[from] + low, t))); }
    });
    return { start: sum[0], end: sum[size - 1], beats: out };
  }

  function score(words, who, ask = false) {
    if (!data) throw Error('ways.json is not there yet');
    const all = words.flatMap((w, k) => w.map(p => ({ ...p, word: k })));
    if (!all.length) return [];
    const total = Object.values(who.manner).reduce((a, b) => a + b, 0), mix = Object.entries(who.manner).map(([name, x]) => [data.names.indexOf(name), x / total]).filter(([v]) => v >= 0);
    if (!mix.length) mix.push([data.names.indexOf('af_heart'), 1]);
    const { pace = 1, lively = 0, late = 0, end = 0, drawl = 0, swing = 0, old = 0, seed = 0 } = who, roll = dice(Math.imul(seed + 1, 0x9E3779B1) ^ hash(all.map(p => p.s + (p.beat ? "'" : '')).join('') + ask));

    // lengths and loudness
    const notes = all.map((p, i) => {
      const x = traits(all, i, words.length, ask), [longer = 0, louder = 0] = data.sounds[p.s] || data.sounds[p.s[0]] || [];
      let length = longer / 100, force = louder / 10;
      for (const [v, weight] of mix) x.forEach((on, k) => { if (on) { length += weight * on * data.lengths[v][k] / 100; force += weight * on * data.force[v][k] / 10; } });
      let ms = Math.exp(length);
      if (isVowel(p)) ms *= p.beat ? 1 + .28 * drawl + .1 * swing : 1 - .24 * swing + .06 * drawl;
      ms = ms / pace + early(all, i) - early([...all, null], i + 1);
      return { s: p.s, beat: !!p.beat, word: p.word, dur: Math.max(isVowel(p) ? 38 : 24, ms) / 1000, pitch: null, force: Math.round(force * 10) / 10 };
    });

    // the melody: heights at the vowels, and a straight way over everything between them
    const shape = words.map(w => { const v = w.filter(isVowel); return [v.length, v.findIndex(p => p.beat)]; });
    if (words.length === 1 && shape[0][1] < 0) shape[0][1] = 0;
    const spoken = shape.filter(([n]) => n), begins = []; let t = 0;
    for (const n of notes) { begins.push(t); t += n.dur; }
    const whole = t, points = [];
    if (spoken.length) {
      const tune = melody(spoken, ask, !isVowel(all[all.length - 1]), mix, roll), slow = words.length > 1 ? 0 : (who.small || 1) / pace - 1, n = tune.beats.length; let k = 0;
      if (n > 1) { tune.beats = tune.beats.map((five, i) => five.map(h => h + slow * (3.5 - 8 * i / (n - 1)))); tune.start += 3.5 * slow; tune.end -= 4.5 * slow; }       // said slowly, a word goes further up and further down
      points.push([0, tune.start]);
      all.forEach((p, i) => { if (isVowel(p)) { const five = tune.beats[k++]; five.forEach((h, q) => points.push([begins[i] + notes[i].dur * (.02 + .96 * q / 4), h])); } });
      points.push([whole, tune.end]);
    } else points.push([0, 0], [whole, -2]);
    points.sort((a, b) => a[0] - b[0]);
    const height = x => { if (x <= points[0][0]) return points[0][1]; for (let i = 1; i < points.length; i++) if (x <= points[i][0]) { const [a, p] = points[i - 1], [b, q] = points[i]; return p + (q - p) * (x - a) / Math.max(1e-6, b - a); } return points[points.length - 1][1]; };

    // the accent, as in human.py: a tune that comes late, moves more, climbs or falls on the last vowel; and an old voice that trembles.
    // The climb is meant for the way to the full stop (a leaned-on vowel starts it a tenth of a second late). The voice has faded before it gets there
    const last = all.reduce((k, p, i) => isVowel(p) ? i : k, -1), from = last < 0 ? whole : begins[last] + (all[last].beat ? .1 / pace : 0), stop = whole + (words.length > 1 ? .26 : .1) / pace, hums = last < 0 ? 0 : begins[last] + (words.length > 1 ? .67 : .9) * notes[last].dur, phase = roll() * 6, shake = Array.from({ length: Math.ceil(whole / .11) + 2 }, () => (roll() + roll() + roll() + roll() - 2) * 1.7);
    const sung = x => {
      let h = height(x - .055 * late) * Math.exp(.32 * lively);
      h += clamp((Math.min(x, last === all.length - 1 ? hums : whole) - from) / Math.max(.01, stop - from), 0, 1) * (ask ? 1.5 * end : end * (end > 0 ? 7.5 : 3.4));
      if (old > 0) { const k = x / .11, i = Math.floor(k); h += old * (.42 * Math.sin(2 * Math.PI * 5.3 * x * (1 + .06 * Math.sin(1.1 * x)) + phase) + .5 * (shake[i] + (shake[i + 1] - shake[i]) * (k - i))); }
      return clamp(h, -13, 13);
    };
    notes.forEach((n, i) => { n.pitch = [0, .25, .5, .75, 1].map(q => Math.round(sung(begins[i] + q * n.dur) * 100) / 100); });
    return notes;
  }

  // ways.json keeps the shapes short: "20 32 21?" is a question of three words, two beats with the lean on the first, and so on; "!" means it ends in a consonant.
  function use(json) {
    let at = 0;
    data = { ...json, shapes: json.shapes.map(text => { const words = text.replace(/[?!]/g, '').split(' ').map(w => [+w[0], w[1] === '-' ? -1 : +w[1]]), here = at; at += words.reduce((s, [n]) => s + n, 0) * (words.length > 1 ? 3 : 5) + 2; return { words, ask: text.includes('?'), shut: text.includes('!'), at: here }; }) };
    return Ways;
  }

  const Ways = { score, phones, use, traits, KINDS };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Ways;
    try { use(require('./ways.json')); } catch { /* ways.py has not written it yet */ }
  } else { root.Ways = Ways; if (root.WAYS) use(root.WAYS); }
})(typeof window !== 'undefined' ? window : globalThis);
