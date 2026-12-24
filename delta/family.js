// The ancestor, its poem, and three thousand years of sound laws.
// Stress falls on the first syllable, always. Everything after it is at risk.

const lexicon = `
water sepa|river wolta|stone gadu|mouth marek|word timba|name neku|hand pasti|shape roktu|speech tolwani
carry kelo|fall dupa|night loskan|fire beki|child mitul|mother sano|bone torga|bird piluk|sea hamat|salt kisra
give pondu|take lakse|speak tolwa|hear rimek|see sewik|know gulne|die natka|live bisok|eat kamsi|drink peltu|sing holin
forget wegun|remember noldi|change dalis|remain hesta|sleep sumar|house gobet|door denka|tree raduk|leaf lipsa|root mogi
wind husel|snow jeska|star tikan|moon balu|sun korem|day padil|year jutar|blood regas|eye sulti|ear pagno|heart dimor
tooth korpi|fish lugat|dog hupra|path wastu|boat jamek|thread nelgi|old gesto|new sija|small nipe|great marga|long duwen
one hako|two belsu|three tarmi|not gan|same punek|other tewor|who kudi|this ta|and le|we wen|you jor|I nak
`.trim().split(/[|\n]/).map(e => { const k = e.lastIndexOf(' '); return { gloss: e.slice(0, k), form: e.slice(k + 1) }; });

// Endings: -mu in/to, -ke plural, -na of
const poem = [
  { en: 'We gave the river a word.',            words: [['we','wen'],['give','pondu'],['river','wolta'],['word','timba']] },
  { en: 'The river carried it to the sea,',     words: [['river','wolta'],['carry','kelo'],['this','ta'],['sea-to','hamatmu']] },
  { en: 'and the stones changed its shape.',    words: [['and','le'],['stone-s','gaduke'],['change','dalis'],['this-of','tana'],['shape','roktu']] },
  { en: 'The hand forgets the stone.',          words: [['hand','pasti'],['forget','wegun'],['stone','gadu']] },
  { en: 'The stone remembers the hand.',        words: [['stone','gadu'],['remember','noldi'],['hand','pasti']] },
  { en: 'Child, who speaks when you speak?',    words: [['child','mitul'],['who','kudi'],['speak','tolwa'],['you','jor'],['speak','tolwa']] },
  { en: 'An old mouth, inside a new mouth.',    words: [['old','gesto'],['mouth','marek'],['new','sija'],['mouth-in','marekmu']] },
  { en: 'Not the same water. The same river.',  words: [['not','gan'],['same','punek'],['water','sepa'],['same','punek'],['river','wolta']] },
];

const V = '[aeiouəøy]', C = '[^aeiouəøy]', FRONT = '[iey]';
const un = `(?<=${V}.*)`;                        // "somewhere after the stressed vowel"
const shift = (from, to) => { const a = [...from], b = [...to]; return s => b[a.indexOf(s)]; };
const sub = (re, to) => w => w.replace(new RegExp(re, 'gu'), to);
const law = (year, name, gloss, ...steps) => ({ year, name, gloss, apply: w => steps.reduce((x, f) => f(x), w) });

// Each branch: when it splits off, and the laws its speakers live through.
const tree = {
  id: 'trunk', from: 0, to: 700, laws: [
    law(250, 'H falls silent', 'h disappears everywhere.', sub('h', '')),
    law(500, 'N leans on its neighbour', 'n before k or g is made in the back of the mouth.', sub('n(?=[kg])', 'ŋ')),
  ],
  kids: [
    { id: 'north', from: 700, to: 1700, laws: [
      law(900, 'The great hardening', 'p t k open into f θ x, and b d g harden to fill the space they left.', sub('[ptkbdg]', shift('ptkbdg', 'fθxptk'))),
      law(1100, 'The tongue anticipates', 'A vowel moves forward when i or j is coming in the next syllable.', sub(`[aou](?=${C}+i|j)`, shift('aou', 'eøy'))),
      law(1450, 'Last vowels blur', 'A vowel at the end of a word becomes a murmur, ə.', sub(`${un}${V}$`, 'ə')),
    ], kids: [
      { id: 'fell', leaf: 'highlands', from: 1700, to: 3000, laws: [
        law(1900, 'The murmur stops', 'Final ə is gone.', sub(`${un}ə$`, '')),
        law(2200, 'Everything after the stress blurs', 'Any unstressed vowel becomes ə.', sub(`${un}${V}`, 'ə')),
        law(2450, 'X thins to breath', 'x becomes h at the start of a word.', sub('^x', 'h')),
        law(2700, 'Lips relax', 'ø and y lose their rounding.', sub('[øy]', shift('øy', 'ei'))),
      ] },
      { id: 'isle', leaf: 'islands', from: 1700, to: 3000, laws: [
        law(1850, 'W tightens', 'w becomes v.', sub('w', 'v')),
        law(2100, 'The murmur opens', 'ə becomes a full a again, whatever it used to be.', sub('ə', 'a')),
        law(2350, 'X slides forward', 'x becomes ʃ before i, e or y.', sub(`x(?=${FRONT}|ø)`, 'ʃ')),
        law(2600, 'The lisp closes', 'θ becomes s.', sub('θ', 's')),
        law(2850, 'L goes dark', 'l after a vowel, with no vowel following, becomes w.', sub(`(?<=${V})l(?!${V})`, 'w')),
      ] },
    ] },
    { id: 'south', from: 700, to: 1500, laws: [
      law(900, 'The great softening', 'Between vowels, b d g melt to β ð ɣ and p t k become b d g.', sub(`(?<=${V})[ptkbdg](?=${V})`, shift('ptkbdg', 'bdgβðɣ'))),
      law(1200, 'K meets the front vowels', 'k and g become ʧ and ʤ before i or e.', sub(`[kg](?=${FRONT})`, shift('kg', 'ʧʤ'))),
    ], kids: [
      { id: 'coast', from: 1500, to: 2100, laws: [
        law(1700, 'Words lose their ends', 'A stop at the end of a word is dropped.', sub(`${un}[ptkbdg]$`, '')),
        law(1900, 'Ɣ evaporates', 'ɣ between vowels disappears.', sub('ɣ', '')),
      ], kids: [
        { id: 'mouth', leaf: 'river mouth', from: 2100, to: 3000, laws: [
          law(2300, 'Vowels collapse together', 'Where two vowels meet, they become one.', sub('a[ie]|e[ai]', 'e'), sub('a[ou]|[oe][au]', 'o'), sub('(.)\\1', '$1')),
          law(2500, 'ʧ wears down', 'ʧ and ʤ become ʃ and ʒ.', sub('[ʧʤ]', shift('ʧʤ', 'ʃʒ'))),
          law(2700, 'S becomes breath', 's before a consonant becomes h. At the end of a word it is gone.', sub(`s(?=${C})`, 'h'), sub('s$', '')),
          law(2900, 'Ð lets go', 'ð disappears.', sub('ð', '')),
        ] },
        { id: 'marsh', leaf: 'marshes', from: 2100, to: 3000, laws: [
          law(2250, 'Β rounds', 'β becomes w.', sub('β', 'w')),
          law(2400, 'Ð rolls', 'ð becomes r.', sub('ð', 'r')),
          law(2650, 'Unstressed vowels rise', 'After the stress, e and o become i and u.', sub(`${un}[eo]`, shift('eo', 'iu'))),
          law(2850, 'L softens', 'l before a consonant becomes j.', sub(`(?<=${V})l(?=${C})`, 'j')),
        ] },
      ] },
      { id: 'upland', leaf: 'inland valley', from: 1500, to: 3000, laws: [
        law(1900, 'J buzzes', 'j at the start of a word becomes ʒ.', sub('^j', 'ʒ')),
        law(2400, 'ʤ joins it', 'ʤ becomes ʒ.', sub('ʤ', 'ʒ')),
        law(2750, 'Last vowels rise', 'Final e and o become i and u.', sub(`${un}[eo]$`, shift('eo', 'iu'))),
      ] },
    ] },
  ],
};

// Walk the tree, recording what every law does to a word.
function walk(visit, node = tree, path = []) {
  const here = [...path, node];
  visit(node, here);
  for (const k of node.kids || []) walk(visit, k, here);
}
function age(word, path, year = Infinity) {
  const steps = [];
  let w = word;
  for (const n of path) for (const l of n.laws) {
    if (l.year > year) return { form: w, steps };
    const next = l.apply(w);
    if (next !== w) steps.push({ year: l.year, law: l.name, from: w, to: next });
    w = next;
  }
  return { form: w, steps };
}
const leaves = [];
walk((n, path) => { if (n.leaf) leaves.push({ id: n.id, place: n.leaf, path }); });

module.exports = { lexicon, poem, tree, walk, age, leaves };
