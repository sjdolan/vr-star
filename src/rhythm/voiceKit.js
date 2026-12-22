// ---------------------------------------------------------------------------
// voiceKit.js - the small building blocks the extra Rhythm instruments are made from (factionVoices.js, celticVoices.js).
// ---------------------------------------------------------------------------
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// An oscillator that starts and stops with the note.
export const osc = (ac, type, freq, t, end, detune = 0) => {
  const o = ac.createOscillator(); if (type) o.type = type;
  o.frequency.value = freq; o.detune.value = detune; o.start(t); o.stop(end);
  return o;
};
export const gain = (ac, v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; };
export const filter = (ac, type, freq, Q) => { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q; return f; };
// Struck or plucked: a fast rise, then a fade.
export const pluck = (g, t, peak, attack, len) => {
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + len);
};
// Held: rise, hold for the note's length, let go.
export const hold = (g, t, peak, attack, len, release) => {
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + Math.min(attack, len * 0.8));
  g.gain.setValueAtTime(peak, t + len); g.gain.linearRampToValueAtTime(0.0001, t + len + release);
};
export const hiss = (ac, noise, t, end) => { const n = ac.createBufferSource(); n.buffer = noise; n.loop = true; n.start(t, Math.random() * 0.5); n.stop(end); return n; };
export const vibrato = (ac, targets, t, end, rate, cents, delay) => {
  const l = osc(ac, 'sine', rate, t, end), g = ac.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(cents, t + delay);
  l.connect(g); for (const o of targets) g.connect(o.detune);
};
