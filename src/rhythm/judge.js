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
// A beat can only be used once: a second press on the same beat is a miss. The window stops short of half way to the next beat
// (a fast song with everything that widens it), so there is always such a thing as off the beat.
export function judgePress(m, t0, spb, lastUsed, cfg) {
  const { k, err } = nearestBeat(m, t0, spb);
  if (k < 0 || k === lastUsed || Math.abs(err) > Math.min(cfg.window, spb * 0.45)) return { grade: 'miss', k, err };
  return { grade: gradeOf(Math.abs(err), cfg), k, err };
}

// AUTO-TUNE (the mixing deck): the trigger is held, so is there a beat to fire on now? Just after each beat lands, once: a GOOD shot. Else null.
export function judgeAuto(m, t0, spb, lastUsed) {
  const { k, p } = beatPhase(m, t0, spb), err = p * spb;
  return k >= 0 && k !== lastUsed && err <= 0.12 ? { grade: 'good', k, err } : null;
}
// CACOPHONY (the mixing deck): every pull fires. On a fresh beat it is graded as always; anywhere else it is a FAIR shot (`loose`).
export function judgeLoose(m, t0, spb, lastUsed, cfg) {
  const j = judgePress(m, t0, spb, lastUsed, cfg);
  return j.grade === 'miss' ? { ...j, grade: 'fair', loose: true } : j;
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
// With the Laser Stabiliser (cfg.tricks.stabiliser) the first miss in each bar is let off: no jam, and it does not count towards two in a row.
// `J` = createJam(): { row: misses in a row, until: model time the guns work again, bar: true while it is the long jam, last: time of the last miss,
//   freeBar: the last bar in which a miss was let off }
export const createJam = () => ({ row: 0, until: -Infinity, bar: false, last: -Infinity, freeBar: -1 });

// The start of the next bar, early enough that a shot on its first beat still counts.
export function barJamEnd(m, t0, spb, cfg) {
  const beats = (m + cfg.window - t0) / spb;
  return t0 + (Math.floor(beats / 4) + 1) * 4 * spb - cfg.window;
}
// Record a miss at model time m. Returns 'bar' (just jammed for the rest of the bar), 'short', 'held' (already jammed for the bar: nothing changes) or 'free' (let off by the stabiliser).
export function addMiss(J, m, t0, spb, cfg) {
  if (J.bar && m < J.until) return 'held';
  if (cfg.tricks && cfg.tricks.stabiliser) {
    const barNow = Math.floor((m + cfg.window - t0) / spb / 4);
    if (barNow !== J.freeBar) { J.freeBar = barNow; return 'free'; }
  }
  if (m - J.last > 4 * spb) J.row = 0;             // a miss more than a bar ago is forgotten
  const wasJammed = m < J.until;
  J.row++; J.last = m;
  if (J.row >= cfg.missesToJamBar) { J.until = Math.max(J.until, barJamEnd(m, t0, spb, cfg)); J.bar = true; J.row = 0; return 'bar'; }
  if (!wasJammed) J.until = m + cfg.lockBeats * spb;
  J.bar = false;
  return 'short';
}
export function addHit(J) { J.row = 0; J.bar = false; }

// --- The combo --- (numbers: C = CONFIG.rhythm.combo)
// `K` = createCombo(): { hits, counted: the shots already counted }. A shot is two bolts or more, and its echoes (Reverb...) carry its number: it counts once.
export const createCombo = () => ({ hits: 0, counted: new Set() });
export const comboStep = (K, C) => C.steps.filter((n) => K.hits >= n).length;   // 0 .. 3
// A shot on the beat hit an enemy (shot = its number), or a ring gave its boost (no number). True if it counted.
export function comboHit(K, shot = null) {
  if (shot !== null) {
    if (K.counted.has(shot)) return false;
    K.counted.add(shot); for (const n of K.counted) if (n < shot - 30) K.counted.delete(n);
  }
  K.hits++; return true;
}
// A press off the beat: down one step. True if there was a step to lose.
export function comboMiss(K, C) { const s = comboStep(K, C); K.hits = s > 1 ? C.steps[s - 2] : 0; return s > 0; }

// The Syncopation relic: the half beats count as beats too. judge = one of the three above; k comes back in beats (3.5 = the half beat after beat 3).
export function judgeHalves(judge, m, t0, spb, lastUsed, cfg) {
  const j = judge(m, t0, spb / 2, lastUsed * 2, cfg);
  return j && { ...j, k: j.k / 2 };
}

// The extra shots an upgrade adds to a judged shot on beat k (k + 0.5: a Syncopation shot, which only Reverb repeats): [{ at: model time, share: of that shot's damage }], soonest first.
// perfectRow = PERFECT shots in a row, this one included. T = CONFIG.rhythm.tricks.
export function extraShots(k, perfectRow, t0, spb, T) {
  const out = [], beat = t0 + k * spb;
  if (T.burst && perfectRow > 0 && perfectRow % T.burstEvery === 0) for (const b of T.burstAt) out.push({ at: beat + b * spb, share: T.burstShare[T.burst - 1] });
  if (T.repeat && ((k % 4) + 4) % 4 === 3) out.push({ at: beat + T.repeatAt * spb, share: T.repeatShare[T.repeat - 1] });
  if (T.reverb) out.push({ at: beat + spb, share: T.reverbShare[T.reverb - 1] });
  return out.sort((a, b) => a.at - b.at);
}

// Sound calibration (ui/calibrate.js): `taps` are seconds since the first click (reported output delay already taken off), one click
// every C.interval seconds. Each tap is matched to a click, allowing for sound that arrives late (up to interval - C.earliest); the
// middle value is the delay in ms. Not ok when too few taps came or they are scattered (half of them further than C.spread from it).
export function tapOffset(taps, C) {
  const median = (a) => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  const errs = taps.map((t) => { const x = t + C.earliest; return x - Math.floor(x / C.interval) * C.interval - C.earliest; });
  if (errs.length < C.minTaps) return { ok: false, why: 'few', n: errs.length };
  const mid = median(errs), spread = median(errs.map((e) => Math.abs(e - mid)));
  if (spread > C.spread) return { ok: false, why: 'uneven', n: errs.length, spread };
  return { ok: true, ms: Math.round(mid * 200) * 5, n: errs.length, spread };   // (to the nearest 5 ms)
}
