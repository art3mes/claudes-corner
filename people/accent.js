// How everyone sounds: the throat they were born with, and the accent they picked up.
//
// This runs after engine.js and changes nothing there. Words have a history of mistakes; an
// accent is everything else, the part nobody can write down. A throat comes half from the mother
// and half from the father, with a throw of the dice. An accent comes from whoever a child
// learnt her words from:
//
//   she ends up in the middle of the people she copied, a little to one side,
//   she hardly copies people who grew up in another village, even her own parents,
//   and if the young talk a little more some way than the old, she goes a little further.
//
// The last rule is the only reason the villages come to differ. Nobody told them where to go.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Accent = make();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const DEFAULTS = { self: .08, turn: .05, keep: .97, stranger: .05 };   // own quirk, chance push, how long a trend lasts, weight of an incomer

function dice(seed) {
  let s = seed | 0;
  const one = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(one() + 1e-12)) * Math.cos(6.2831853 * one());
}

//   grow(world, run, Voice)   -> { voice(person, year)   ready for Voice.speak
//                                  ways(id), body(id)    the numbers behind it, see voice.js
//                                  grew[id] }            the village they learnt to talk in, or -1
function grow(world, run, Voice, options) {
  const o = { ...DEFAULTS, ...options }, B = Voice.BODY, W = Voice.WAYS.length, { people, lessons, seed } = world, M = run.M, N = people.length;
  const body = new Float32Array(N * B), ways = new Float32Array(N * W), trend = new Float32Array(N * W), grew = new Int32Array(N).fill(-1);
  const roll = id => dice(Math.imul(id + 1, 0x9E3779B1) ^ Math.imul(seed + 7, 0x85EBCA6B));
  for (const { id, mother, father } of people) {
    const bell = roll(id), born = mother >= 0;
    for (let k = 0; k < B; k++) body[id * B + k] = born ? .35 * (body[mother * B + k] + body[father * B + k]) + .87 * bell() : bell();
    if (!born) { grew[id] = 0; for (let k = 0; k < W; k++) { ways[id * W + k] = o.self * bell(); trend[id * W + k] = o.turn * bell(); } }
  }
  const share = new Map();
  for (const { child, village } of lessons) {
    const bell = roll(~child);
    share.clear();
    let all = 0;
    for (let m = 0; m < M; m++) { const who = run.from[child * M + m]; if (who !== child && who >= 0) { const w = grew[who] === village ? 1 : o.stranger; share.set(who, (share.get(who) || 0) + w); all += w; } }
    grew[child] = village;
    for (let k = 0; k < W; k++) {
      let at = 0, to = 0;
      for (const [who, w] of share) { at += w * ways[who * W + k]; to += w * trend[who * W + k]; }
      at = at / all + to / all; to = o.keep * to / all;
      if (Math.abs(at) > .9) to -= .15 * (at - Math.sign(at) * .9);                  // there is only so far a mouth can go
      ways[child * W + k] = Math.max(-1.1, Math.min(1.1, at + o.self * bell()));
      trend[child * W + k] = to + o.turn * bell();
    }
  }
  const bodyOf = id => body.subarray(id * B, id * B + B), waysOf = id => ways.subarray(id * W, id * W + W);
  return { voice: (p, year) => Voice.of(p, year, bodyOf(p.id), waysOf(p.id)), body: bodyOf, ways: waysOf, grew };
}

return { DEFAULTS, grow };
});
