// beat.js - the beat of the music for the scenery (glowing crystals, beat gates, mine lights).
// Follows the music in Rhythm mode; without it, a steady 100 beats a minute on the game clock.
import { beatPhase } from '../rhythm/judge.js';

const out = { x: 0, k: 0, p: 0, pulse: 0 };
// x = beats since the start (with a fraction), k = the beat number, p = 0..1 through it, pulse = a flash on each beat that dies away
export function beatNow(ctx) {
  const c = ctx.rhythm && ctx.rhythm.started ? ctx.rhythm.clock() : ctx.rhythm && ctx.rhythm.roomClock ? ctx.rhythm.roomClock() : null;   // (roomClock: the song next door, in the hangar)
  if (c) { const b = beatPhase(c.m, c.t0, c.spb); out.k = b.k; out.p = b.p; } else { const x = (ctx.elapsed || 0) / 0.6; out.k = Math.floor(x); out.p = x - out.k; }
  out.x = out.k + out.p; out.pulse = Math.pow(1 - out.p, 3);
  return out;
}
