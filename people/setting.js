// The place, and what everyone says when they step out of the boats.
// The words and the poem come from ../delta, where I wrote the changes myself. Here I don't.

const { lexicon, poem } = require('../delta/family.js');

const ENDINGS = { 'sea-to': 'to the sea', 'stone-s': 'stones', 'this-of': 'of this', 'mouth-in': 'in the mouth' };
const WORDS = lexicon.map(({ gloss, form }) => ({ gloss, form }));
for (const line of poem) for (const [key, form] of line.words)
  if (ENDINGS[key] && !WORDS.some(w => w.form === form)) WORDS.push({ gloss: ENDINGS[key], form });

const index = gloss => {
  const i = WORDS.findIndex(w => w.gloss === gloss);
  if (i < 0) throw new Error('no such word: ' + gloss);
  return i;
};
const POEM = poem.map(line => ({ en: line.en, words: line.words.map(([, form]) => WORDS.findIndex(w => w.form === form)) }));

// When two words wear down until they sound the same, a child may make a new one out of
// words they already have. These are the only ideas I gave them.
const KENNINGS = Object.fromEntries(`
water: river drink, small sea
river: long water, water path
stone: river bone, sea tooth
mouth: word door, eat door
word: mouth leaf, mouth bird
name: I word, child word
hand: give take, take leaf
shape: hand remember, see remain
speech: mouth river, we word
carry: take path, hand boat
fall: leaf path, snow path
night: sun sleep, star day
fire: small sun, house sun
child: small we, new name
mother: live give, one house
bone: long tooth, blood stone
bird: wind fish, tree child
sea: great water, salt river
salt: sea snow, sea stone
give: hand you, hand fall
take: hand I, hand mouth
speak: mouth give, word give
hear: ear take, word take
see: eye take, eye path
know: heart see, old see
die: long sleep, name remain
live: not die, day take
eat: tooth take, mouth take
drink: mouth water, river take
sing: bird speak, long speak
forget: heart fall, not remember
remember: heart remain, not forget
change: new shape, other day
remain: stone live, not fall
sleep: eye night, eye door
house: we door, we fire
door: house mouth, house eye
tree: bird house, great leaf
leaf: tree hand, small tree
root: tree mouth, old tree
wind: leaf speak, sea hand
snow: wind salt, star fall
star: night fire, night eye
moon: night sun, night boat
sun: day fire, day eye
day: sun path, one sun
year: one snow, long day
blood: heart river, bone water
eye: two star, see door
ear: hear leaf, word house
heart: blood house, bone bird
tooth: mouth stone, small bone
fish: river bird, water child
dog: door hear, night hear
path: long door, stone river
boat: river house, water leaf
thread: long small, small river
old: long live, year great
new: one day, not old
small: child shape, not great
great: sea shape, not small
long: river shape, path shape
one: not other, not two
two: one other, eye eye
three: two one, two other
not: not one, not this
same: one shape, one name
other: not this, not same
who: other name, this name
this: this one, see one
and: take other, same path
we: I you, same house
you: other I, other heart
I: this heart, this mouth
to the sea: sea path, sea door
stones: stone stone, stone three
of this: this root, this name
in the mouth: mouth house, mouth root
`.trim().split('\n').map(line => {
  const [gloss, ways] = line.split(': ');
  return [index(gloss), ways.split(', ').map(way => way.split(' ').map(index))];
}));

// Children are named after one of these, in whatever way their mother says it that year.
const NAMES = ('water river stone fire bird salt night star moon sun day snow wind leaf root tree sea boat ' +
  'path thread fish word shape sing remember new small long live door').split(' ').map(index);

// The river from ../delta, seen from above. It runs left to right into the sea.
const RIVER = [
  { id: 'trunk',  up: null,    from: [20, 290],  to: [290, 280] },
  { id: 'north',  up: 'trunk', from: [290, 280], to: [500, 150] },
  { id: 'south',  up: 'trunk', from: [290, 280], to: [470, 400] },
  { id: 'fell',   up: 'north', from: [500, 150], to: [930, 48] },
  { id: 'isle',   up: 'north', from: [500, 150], to: [930, 180] },
  { id: 'coast',  up: 'south', from: [470, 400], to: [660, 345] },
  { id: 'mouth',  up: 'coast', from: [660, 345], to: [930, 290] },
  { id: 'marsh',  up: 'coast', from: [660, 345], to: [930, 398] },
  { id: 'upland', up: 'south', from: [470, 400], to: [930, 512] },
];

// Places a village can stand: which stretch of river, how far along it, which bank (only
// matters when drawing the map), and what its founders will name it after.
const SITES = [
  ['trunk', .10, 1, 'root'], ['trunk', .62, -1, 'stone'],
  ['north', .50, -1, 'tree'], ['south', .52, 1, 'door'],
  ['fell', .28, -1, 'wind'], ['fell', .80, -1, 'snow'],
  ['isle', .30, 1, 'path'], ['isle', .82, -1, 'boat'],
  ['coast', .55, -1, 'fire'], ['mouth', .38, -1, 'leaf'], ['mouth', .90, -1, 'fish'],
  ['marsh', .38, 1, 'thread'], ['marsh', .90, -1, 'salt'],
  ['upland', .20, 1, 'house'], ['upland', .52, 1, 'bird'], ['upland', .88, -1, 'moon'],
].map(([stretch, along, bank, gloss]) => ({ stretch, along, bank, named: index(gloss) }));

module.exports = { WORDS, POEM, KENNINGS, NAMES, RIVER, SITES };
