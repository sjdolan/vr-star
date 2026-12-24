// random.js - the dice the arena is built with (rocks, wrecks, debris, gates, mines).
// Normally plain Math.random. In a duel both players' machines must build the very same arena, so world.js seeds it first:
// the same seed then gives the same numbers in the same order on both.
let seeded = null;

export const rand = () => (seeded ? seeded() : Math.random());

// n = a whole number, or null for ordinary random numbers again. (The generator is "mulberry32": whole-number steps only, so every browser agrees.)
export function seedRandom(n) {
  if (n === null) { seeded = null; return; }
  let a = n >>> 0;
  seeded = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
