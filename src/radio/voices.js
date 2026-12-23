// ---------------------------------------------------------------------------
// voices.js - wordless RADIO VOICES: every character on the radio "speaks" with an instrument, made in code (WebAudio, no sound files).
// Stephen picked them from a listening page of 17 (23 Dec). radio.js records each line and plays it.
//
//   VOICES[id].say(ac, out, text, t0, shift)   the line as sound, starting at t0 (shift = semitones up or down: two pilots with one voice)
//   VOICES[id].secs(text)                      how long that takes
//   speaker(ac, out, t0)                       the radio it comes out of: a crackle, then a small speaker. Returns the node to feed.
// The words set the rhythm: one note per syllable, a rest at each comma and full stop, and the vowel you read shapes the sound you hear.
// All voices are equally loud (about -17 dB through the radio).
// ---------------------------------------------------------------------------
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const VOWEL = { a: [730, 1150, 2440], e: [530, 1750, 2480], i: [330, 2100, 2900], o: [560, 880, 2410], u: [340, 900, 2240], y: [330, 2000, 2800] };
const cache = new WeakMap();
function noiseOf(ac) { if (!cache.has(ac)) { const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; cache.set(ac, b); } return cache.get(ac); }

const osc = (ac, type, f, t, end, cents = 0) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents; o.start(t); o.stop(end); return o; };
const amp = (ac, v = 0) => { const g = ac.createGain(); g.gain.value = v; return g; };
const filt = (ac, type, f, Q = 1) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; return b; };
const hiss = (ac, t, end) => { const n = ac.createBufferSource(); n.buffer = noiseOf(ac); n.loop = true; n.start(t, Math.random() * 0.9); n.stop(end); return n; };
const env = (g, t, peak, a, len, r) => { a = Math.min(a, len * 0.5); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak * 0.85, t + len); g.gain.linearRampToValueAtTime(0, t + len + r); };
const pluck = (g, t, peak, a, len) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0004, t + len); };
const wobble = (ac, to, t, end, rate, cents, wait = 0.08) => { const l = osc(ac, 'sine', rate, t, end), g = amp(ac); g.gain.setValueAtTime(0, t + wait); g.gain.linearRampToValueAtTime(cents, t + wait + 0.12); l.connect(g); for (const o of to) g.connect(o.detune); };
function mouth(ac, src, out, v, t, k = 1, Q = 7) { v = VOWEL[v] || VOWEL.a; [1, 0.6, 0.3].forEach((w, i) => { const f = filt(ac, 'bandpass', v[i] * k, Q), g = amp(ac, w); src.connect(f); f.connect(g); g.connect(out); }); }
function room(ac, out, sec, wet) { const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); } const c = ac.createConvolver(), g = amp(ac, wet), i = amp(ac, 1); c.buffer = b; i.connect(out); i.connect(c); c.connect(g); g.connect(out); return i; }

// The line as notes. rate = seconds a syllable, rest = seconds at a comma (a full stop: double), uneven = how loosely it is timed, every = play one syllable in so many
function notes(text, { rate = 0.17, rest = 0.16, uneven = 0, most = 3.6, every = 1 } = {}) {
  let seed = 7; for (const c of text) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, out = []; let t = 0, n = 0;
  for (const w of text.split(/\s+/)) {
    const syl = (w.toLowerCase().replace(/e\b/, '').match(/[aeiouy]+/g) || [w.toLowerCase().match(/[aeiouy]/) ? 'e' : 'a']);
    syl.forEach((s, i) => { const len = rate * (1 + (rnd() - 0.4) * uneven) * (i === syl.length - 1 && /[.,!?:]$/.test(w) ? 1.5 : 1); if (n++ % every === 0) out.push({ t, len: len * every, v: s[0], r: rnd(), first: i === 0, end: false }); t += len; });
    if (/[.!?]$/.test(w)) { t += rest * 2; if (out.length) { out[out.length - 1].end = true; out[out.length - 1].ask = w.endsWith('?'); out[out.length - 1].loud = w.endsWith('!'); } } else if (/[,:]$/.test(w)) t += rest;
  }
  const k = Math.min(1, most / t); for (const e of out) { e.t *= k; e.len *= k; }
  return { out, end: t * k };
}
const voice = (level, timing, make) => ({
  secs: (text) => notes(text, timing).end + 0.5,
  say(ac, out, text, t0, shift = 0) {
    const N = notes(text, timing), g = amp(ac, level); g.connect(out); const play = make(ac, g); let last = null;
    N.out.forEach((e, i) => { play({ ...e, t: t0 + e.t, shift }, i, last); last = e; });
  },
});
const pick = (scale, e) => e.shift + (e.end ? (e.ask ? scale[scale.length - 1] : scale[0]) : scale[1 + Math.floor(e.r * (scale.length - 1))]);

const sung = (opts) => (ac, out) => {   // voices of a choir: opts { scale, chord, k (size of the mouth), wet, slow }
  const o2 = opts.wet ? room(ac, out, 1.8, opts.wet) : out;
  return (e, i) => {
    const m = pick(opts.scale, e, i), len = e.len * (opts.hold || 1), end = e.t + len + 0.35, src = amp(ac, 1), g = amp(ac), os = [];
    for (const c of opts.chord) for (const d of [-9, 8]) { const o = osc(ac, 'sawtooth', mtof(m + c), e.t, end, d + (e.r - 0.5) * 8); os.push(o); o.connect(src); }
    wobble(ac, os, e.t, end, 5.2, opts.vib || 16); mouth(ac, src, g, e.v, e.t, opts.k || 1, 6);
    const air = filt(ac, 'bandpass', 2600, 0.7), ag = amp(ac, opts.air || 0.05); hiss(ac, e.t, end).connect(air); air.connect(ag); ag.connect(g);
    env(g, e.t, 1, opts.attack || 0.07, len, 0.3); g.connect(o2);
  };
};


export const VOICES = {
  // Muted trumpet. Lazy and bluesy, with a hand waving over the bell.
  cat: voice(0.341, { rate: 0.2, rest: 0.2, uneven: 0.7, most: 4 }, (ac, out) => (e, i, last) => {
      const m = pick([53, 56, 58, 59, 60, 63], e, i), len = e.len * 0.88, end = e.t + len + 0.12, a = osc(ac, 'sawtooth', mtof(m), e.t, end), b = osc(ac, 'square', mtof(m), e.t, end, 6), mix = amp(ac, 0.5), wah = filt(ac, 'bandpass', 600, 2.6), body = filt(ac, 'peaking', 1500, 1.5), g = amp(ac);
      for (const o of [a, b]) { o.frequency.setValueAtTime(mtof(m - 1.2), e.t); o.frequency.exponentialRampToValueAtTime(mtof(m), e.t + 0.07); if (e.end) o.frequency.exponentialRampToValueAtTime(mtof(m - (e.ask ? -2 : 3)), end); o.connect(mix); }
      wobble(ac, [a, b], e.t, end, 5.5, 28, 0.1); body.gain.value = 9;
      wah.frequency.setValueAtTime(420, e.t); wah.frequency.exponentialRampToValueAtTime(1500 + 600 * e.r, e.t + len * 0.45); wah.frequency.exponentialRampToValueAtTime(480, end);
      mix.connect(wah); wah.connect(body); body.connect(g); env(g, e.t, 1, 0.03, len, 0.08); g.connect(out);
    }),
  // Murmuring choir. Many low voices at once, almost forming the words.
  precentor: voice(0.187, { rate: 0.25, rest: 0.2, uneven: 0.15, most: 4.6 }, sung({ scale: [45, 48, 50, 52, 53], chord: [0, 7, 12], wet: 0.9, hold: 1.15, attack: 0.09, air: 0.08 })),
  // Snare bark. Hard, clipped orders in perfectly even time.
  maestro: voice(0.559, { rate: 0.15, rest: 0.15, uneven: 0 }, (ac, out) => (e, i) => {
      const len = e.end ? 0.13 : 0.085, end = e.t + len + 0.06, f = mtof(e.first || e.end ? 52 : 49), o = osc(ac, 'sawtooth', f, e.t, end), src = amp(ac, 1), n = amp(ac, 0.9), g = amp(ac), hp = filt(ac, 'highpass', 1400), sg = amp(ac);
      o.frequency.exponentialRampToValueAtTime(f * 0.72, end); o.connect(src); mouth(ac, src, g, e.v, e.t, 1, 5); pluck(g, e.t, 2.2, 0.004, len + 0.05); g.connect(out);
      hiss(ac, e.t, end).connect(hp); hp.connect(sg); pluck(sg, e.t, e.first ? 0.34 : 0.18, 0.002, len); sg.connect(out);
    }),
  // Vocoder. A warm, friendly robot chord. The most synthwave of them all.
  patchbay: voice(0.237, { rate: 0.17, rest: 0.16, uneven: 0.15 }, (ac, out) => (e, i) => {
      const m = pick([53, 55, 57, 60, 62], e, i), len = e.len * 0.9, end = e.t + len + 0.1, src = amp(ac, 1), g = amp(ac);
      for (const c of [0, 4, 7]) for (const d of [-6, 6]) osc(ac, 'sawtooth', mtof(m - 5 + c), e.t, end, d).connect(src);
      mouth(ac, src, g, e.v, e.t, 1.05, 8); const s = filt(ac, 'highpass', 4500), sg = amp(ac); if (e.first) { hiss(ac, e.t, e.t + 0.06).connect(s); s.connect(sg); pluck(sg, e.t, 0.25, 0.004, 0.05); sg.connect(out); }
      env(g, e.t, 1, 0.02, len, 0.06); g.connect(out);
    }),
  // Solo singer. One voice from the choir, a different pitch for each ace.
  ace: voice(0.221, { rate: 0.17, rest: 0.13, uneven: 0.2, most: 3 }, (ac, out) => sung({ scale: [60, 63, 65, 67, 68, 72], chord: [0], wet: 0.5, k: 1.2, vib: 34, attack: 0.03 })(ac, out)),
  // Synth chirps. Quick, cheerful and short enough for a dogfight.
  wing: voice(0.084, { rate: 0.12, rest: 0.08, uneven: 0.1, most: 1.4 }, (ac, out) => (e, i) => {
      const m = pick([67, 69, 72, 74, 76], e, i), len = e.len * 0.7, end = e.t + len + 0.04, o = osc(ac, 'square', mtof(m), e.t, end), lp = filt(ac, 'lowpass', 2600, 3), g = amp(ac);
      o.frequency.setValueAtTime(mtof(m - 3), e.t); o.frequency.exponentialRampToValueAtTime(mtof(m + (e.loud ? 5 : 0)), e.t + len * 0.6); o.connect(lp); lp.connect(g); env(g, e.t, 1, 0.006, len, 0.03); g.connect(out);
    }),
  // Broken signal. A shaky voice that keeps dropping out.
  caller: voice(0.457, { rate: 0.16, rest: 0.18, uneven: 0.4 }, (ac, out) => (e, i) => {
      if (e.r > 0.86) { const n = filt(ac, 'bandpass', 1800, 0.8), g = amp(ac); hiss(ac, e.t, e.t + e.len).connect(n); n.connect(g); env(g, e.t, 0.5, 0.005, e.len * 0.8, 0.01); g.connect(out); return; }
      const m = pick([53, 55, 56, 58, 60], e, i), len = e.len * 0.85, end = e.t + len + 0.06, o = osc(ac, 'sawtooth', mtof(m), e.t, end), g = amp(ac); wobble(ac, [o], e.t, end, 9, 45, 0); mouth(ac, o, g, e.v, e.t, 1.15, 5); env(g, e.t, 1, 0.015, len, 0.04); g.connect(out);
    }),
};

export function speaker(ac, out, t0) {
  const inp = amp(ac, 1), hp = filt(ac, 'highpass', 320, 0.8), lp = filt(ac, 'lowpass', 3900, 0.8), sh = ac.createWaveShaper(), c = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; c[i] = Math.tanh(1.8 * x) / Math.tanh(1.8); }
  sh.curve = c; inp.connect(hp); hp.connect(sh); sh.connect(lp); lp.connect(out);
  const bp = filt(ac, 'bandpass', 2200, 0.8), g = amp(ac); hiss(ac, t0, t0 + 0.24).connect(bp); bp.connect(g); g.connect(out);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.16, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.02, t0 + 0.16); g.gain.linearRampToValueAtTime(0, t0 + 0.22);
  return inp;
}
