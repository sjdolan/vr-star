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

// Judge one trigger press. Returns { grade: 'perfect' | 'hit' | 'miss', k, err }.
// A beat can only be used once: a second press on the same beat is a miss.
export function judgePress(m, t0, spb, lastUsed, cfg) {
  const { k, err } = nearestBeat(m, t0, spb);
  if (k < 0 || k === lastUsed || Math.abs(err) > cfg.window) return { grade: 'miss', k, err };
  return { grade: Math.abs(err) <= cfg.perfect ? 'perfect' : 'hit', k, err };
}

// Beat phase 0..1 since the last beat (0 = on the beat), and the index of that beat.
export function beatPhase(m, t0, spb) {
  const x = (m - t0) / spb;
  const k = Math.floor(x);
  return { k, p: x - k };
}
