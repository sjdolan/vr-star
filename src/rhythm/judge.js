// ---------------------------------------------------------------------------
// judge.js - pure timing maths for rhythm mode (no browser needed, so it can be unit tested).
//
// The beat clock is: beat k happens at t0 + k * spb seconds (spb = 60 / bpm).
// `m` is "model time": the clock reading minus the audio output delay and your latency setting,
// i.e. the moment the player is actually hearing/seeing right now.
// ---------------------------------------------------------------------------

// Index of the beat nearest to model time m, and how far (seconds) m is from it (negative = early).
export function nearestBeat(m, t0, spb) {
  const k = Math.round((m - t0) / spb);
  return { k, err: m - (t0 + k * spb) };
}

// Judge one trigger press. Returns { grade: 'perfect' | 'good' | 'fair' | 'miss', k, err }.
// A beat can only be used once: a second press on the same beat is a miss.
export function judgePress(m, t0, spb, lastUsed, cfg) {
  const { k, err } = nearestBeat(m, t0, spb);
  if (k < 0 || k === lastUsed || Math.abs(err) > cfg.window) return { grade: 'miss', k, err };
  return { grade: gradeOf(Math.abs(err), cfg), k, err };
}

// The grade for a press this many seconds off the beat (inside the outer window).
export const gradeOf = (off, cfg) => (off <= cfg.perfect ? 'perfect' : off <= cfg.good ? 'good' : 'fair');

// How hard a shot of this grade hits, relative to a GOOD one.
export const gradeMult = (grade, cfg) => (grade === 'perfect' ? cfg.perfectMult : grade === 'fair' ? cfg.fairMult : 1);

// Beat phase 0..1 since the last beat (0 = on the beat), and the index of that beat.
export function beatPhase(m, t0, spb) {
  const x = (m - t0) / spb;
  const k = Math.floor(x);
  return { k, p: x - k };
}

// --- Misses and jams ---
// A press off the beat jams the guns for cfg.lockBeats. cfg.missesToJamBar misses in a row (two) jam them for the rest of the bar.
// Pulling the trigger while the guns are jammed is a miss too, or hammering it would hide most of the misses inside the first jam.
// `J` = createJam(): { row: misses in a row, until: model time the guns work again, bar: true while it is the long jam, last: time of the last miss }
export const createJam = () => ({ row: 0, until: -Infinity, bar: false, last: -Infinity });

// The start of the next bar, early enough that a shot on its first beat still counts.
export function barJamEnd(m, t0, spb, cfg) {
  const beats = (m + cfg.window - t0) / spb;
  return t0 + (Math.floor(beats / 4) + 1) * 4 * spb - cfg.window;
}
// Record a miss at model time m. Returns 'bar' (just jammed for the rest of the bar), 'short', or 'held' (already jammed for the bar: nothing changes).
export function addMiss(J, m, t0, spb, cfg) {
  if (J.bar && m < J.until) return 'held';
  if (m - J.last > 4 * spb) J.row = 0;             // a miss more than a bar ago is forgotten
  const wasJammed = m < J.until;
  J.row++; J.last = m;
  if (J.row >= cfg.missesToJamBar) { J.until = Math.max(J.until, barJamEnd(m, t0, spb, cfg)); J.bar = true; J.row = 0; return 'bar'; }
  if (!wasJammed) J.until = m + cfg.lockBeats * spb;
  J.bar = false;
  return 'short';
}
export function addHit(J) { J.row = 0; J.bar = false; }
