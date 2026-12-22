// ---------------------------------------------------------------------------
// factionVoices.js - the extra instruments the faction tracks borrow from each faction's own music:
//   Choir      a sung "aah" / "ooh", a pipe organ, a tolling church bell
//   Authority  staccato strings, a brass section, timpani, a marching side drum, a metronome's tick
//   Syndicate  a plucked upright bass, a ride cymbal, an electric piano, a muted horn
//   Collective a gliding super-saw, a bit-crushed arp, a fat square bass, a riser and a bass drop
//
// Every instrument is a plain function (t, ...args) that builds one note from short-lived nodes, exactly like the
// ones in music.js, which records each note once and then plays the recording (see voice() there). So:
//   - ask env() for the audio context and buses inside every note: they are swapped while a note is being recorded;
//   - connect a note to the same buses as its `dests` entry in FACTION_VOICES, and stop within its `secs`.
// ---------------------------------------------------------------------------
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createFactionVoices(env) {
  // An oscillator that starts and stops with the note.
  const osc = (ac, type, freq, t, end, detune = 0) => {
    const o = ac.createOscillator(); if (type) o.type = type;
    o.frequency.value = freq; o.detune.value = detune; o.start(t); o.stop(end);
    return o;
  };
  const gain = (ac, v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; };
  const filter = (ac, type, freq, Q) => { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q; return f; };
  // Struck or plucked: a fast rise, then a fade.
  const pluck = (g, t, peak, attack, len) => {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  };
  // Held: rise, hold for the note's length, let go.
  const hold = (g, t, peak, attack, len, release) => {
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + Math.min(attack, len * 0.8));
    g.gain.setValueAtTime(peak, t + len); g.gain.linearRampToValueAtTime(0.0001, t + len + release);
  };
  const hiss = (ac, noise, t, end) => { const n = ac.createBufferSource(); n.buffer = noise; n.loop = true; n.start(t, Math.random() * 0.5); n.stop(end); return n; };
  const vibrato = (ac, targets, t, end, rate, cents, delay) => {
    const l = osc(ac, 'sine', rate, t, end), g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(cents, t + delay);
    l.connect(g); for (const o of targets) g.connect(o.detune);
  };

  // --- Pulsar Choir ---
  // A voice is a buzzy source through the resonances of a mouth: three band-passes make the vowel.
  const VOWELS = { a: [[720, 5, 1], [1150, 8, 0.6], [2700, 12, 0.3]], o: [[420, 5, 1], [780, 8, 0.45], [2550, 12, 0.1]] };
  function choir(t, tones, len, vol, vowel) {
    const { ac, bus, reverbIn } = env(), end = t + len + 0.55;
    const mix = gain(ac, 1 / Math.sqrt(tones.length)), out = ac.createGain();
    hold(out, t, vol, 0.16, len, 0.5);
    for (const [freq, Q, level] of VOWELS[vowel]) { const f = filter(ac, 'bandpass', freq, Q), g = gain(ac, level); mix.connect(f); f.connect(g); g.connect(out); }
    const chest = filter(ac, 'lowpass', 500, 0.5), cg = gain(ac, 0.22); mix.connect(chest); chest.connect(cg); cg.connect(out);
    for (const midi of tones) for (const [det, rate] of [[-11, 4.7], [2, 5.3], [12, 5.9]]) {   // three singers to a part
      const o = osc(ac, 'sawtooth', mtof(midi), t, end, det); o.connect(mix); vibrato(ac, [o], t, end, rate, 13, 0.5);
    }
    out.connect(bus); out.connect(reverbIn);
  }
  // Pipe organ: each pipe rank is a harmonic; no movement at all while a key is held.
  function organ(t, tones, len, vol) {
    const { ac, bus, reverbIn } = env(), end = t + len + 0.3, out = ac.createGain();
    hold(out, t, vol, 0.05, len, 0.25);
    const wave = ac.createPeriodicWave(new Float32Array(9), new Float32Array([0, 1, 0.7, 0.22, 0.45, 0, 0.18, 0, 0.24]), { disableNormalization: true });
    for (const midi of tones) for (const det of [-3, 3]) { const o = osc(ac, null, mtof(midi), t, end, det); o.setPeriodicWave(wave); o.connect(out); }
    out.connect(bus); out.connect(reverbIn);
  }
  // Church bell: its partials are not a harmonic series, and the low "hum" outlasts the strike.
  function toll(t, midi, vol) {
    const { ac, bus, reverbIn } = env();
    for (const [ratio, level, len] of [[0.5, 0.5, 3.4], [1, 0.7, 2.8], [1.19, 0.5, 2.2], [1.5, 0.25, 1.6], [2, 0.6, 1.5], [2.51, 0.22, 0.8], [3.01, 0.18, 0.6], [4.1, 0.14, 0.35]]) {
      const o = osc(ac, 'sine', mtof(midi) * ratio, t, t + len), g = ac.createGain();
      pluck(g, t, vol * level, 0.004, len); o.connect(g); g.connect(bus); g.connect(reverbIn);
    }
  }

  // --- Metronome Authority ---
  function strings(t, midi, len, vol) {                                   // short, bouncing bows
    const { ac, bus, reverbIn } = env(), f = filter(ac, 'lowpass', 4200, 1), g = ac.createGain();
    f.frequency.setValueAtTime(4600, t); f.frequency.exponentialRampToValueAtTime(1300, t + len);
    pluck(g, t, vol, 0.014, len + 0.06);
    for (const det of [-14, -5, 5, 14]) osc(ac, 'sawtooth', mtof(midi), t, t + len + 0.07, det).connect(f);
    f.connect(g); g.connect(bus); g.connect(reverbIn);
  }
  function brass(t, tones, len, vol) {                                    // the filter opens just after the note speaks: the "blat"
    const { ac, bus, reverbIn } = env(), end = t + len + 0.1, f = filter(ac, 'lowpass', 500, 1.5), g = ac.createGain();
    f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(3400, t + 0.07); f.frequency.exponentialRampToValueAtTime(1700, t + Math.max(0.12, len));
    hold(g, t, vol, 0.025, len, 0.08);
    for (const midi of tones) for (const det of [-6, 6]) osc(ac, 'sawtooth', mtof(midi), t, end, det).connect(f);
    f.connect(g); g.connect(bus); g.connect(reverbIn);
  }
  function timpani(t, midi, vol) {
    const { ac, bus, reverbIn } = env();
    for (const [ratio, level, len] of [[1, 1, 0.9], [1.5, 0.45, 0.55], [1.98, 0.25, 0.4]]) {
      const o = osc(ac, 'sine', mtof(midi) * ratio, t, t + len), g = ac.createGain();
      o.frequency.setValueAtTime(mtof(midi) * ratio * 1.06, t); o.frequency.exponentialRampToValueAtTime(mtof(midi) * ratio, t + 0.06);
      pluck(g, t, vol * level, 0.004, len); o.connect(g); g.connect(bus); g.connect(reverbIn);
    }
  }
  function side(t, vol) {                                                 // the rattle of a marching side drum
    const { ac, noise, bus } = env(), n = hiss(ac, noise, t, t + 0.11), f = filter(ac, 'bandpass', 4200, 0.6), g = ac.createGain();
    pluck(g, t, vol, 0.002, 0.1); n.connect(f); f.connect(g); g.connect(bus);
    const g2 = ac.createGain(); pluck(g2, t, vol * 0.5, 0.002, 0.05); osc(ac, 'triangle', 240, t, t + 0.06).connect(g2); g2.connect(bus);
  }
  function tick(t, vol, high) {                                           // a wooden metronome
    const { ac, bus } = env(), g = ac.createGain(); pluck(g, t, vol, 0.001, 0.045);
    osc(ac, 'sine', high ? 2350 : 1650, t, t + 0.05).connect(g); osc(ac, 'triangle', high ? 3900 : 2750, t, t + 0.05).connect(g); g.connect(bus);
  }

  // --- Off-Beat Syndicate ---
  function upright(t, midi, len, vol) {                                   // plucked, sliding up into the note
    const { ac, bus } = env(), f = filter(ac, 'lowpass', 900, 2), g = ac.createGain(), end = t + len + 0.02;
    f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(260, t + len * 0.7);
    pluck(g, t, vol, 0.008, len);
    for (const [type, level] of [['triangle', 1], ['sawtooth', 0.4]]) {
      const o = osc(ac, type, mtof(midi), t, end), og = gain(ac, level);
      o.detune.setValueAtTime(-90, t); o.detune.linearRampToValueAtTime(0, t + 0.035); o.connect(og); og.connect(f);
    }
    f.connect(g); g.connect(bus);
  }
  function ride(t, vol) {
    const { ac, noise, bus } = env(), f = filter(ac, 'highpass', 6200, 0.7), g = ac.createGain(), n = gain(ac, 0.5);
    pluck(g, t, vol, 0.002, 0.34);
    for (const freq of [526, 800, 842, 948, 1174, 1690]) { const q = gain(ac, 0.3); osc(ac, 'square', freq, t, t + 0.35).connect(q); q.connect(f); }
    hiss(ac, noise, t, t + 0.35).connect(n); n.connect(f); f.connect(g); g.connect(bus);
  }
  function keys(t, tones, len, vol) {                                     // electric piano: a soft bark and a quick metal tine
    const { ac, bus, reverbIn } = env(), end = t + len + 0.02;
    for (const midi of tones) {
      const f0 = mtof(midi), c = osc(ac, 'sine', f0, t, end), m = osc(ac, 'sine', f0, t, end), mg = ac.createGain(), g = ac.createGain();
      mg.gain.setValueAtTime(f0 * 1.7, t); mg.gain.exponentialRampToValueAtTime(f0 * 0.15, t + len); m.connect(mg); mg.connect(c.frequency);
      const tine = osc(ac, 'sine', f0 * 7, t, t + 0.12), tg = ac.createGain(); pluck(tg, t, vol * 0.16, 0.002, 0.11); tine.connect(tg);
      pluck(g, t, vol, 0.005, len); c.connect(g);
      for (const d of [bus, reverbIn]) { g.connect(d); tg.connect(d); }
    }
  }
  function horn(t, midi, len, vol) {                                      // muted trumpet: scoops up to the note, then wobbles
    const { ac, bus, echo, reverbIn } = env(), end = t + len + 0.1, g = ac.createGain();
    hold(g, t, vol, 0.03, len, 0.08);
    const o = osc(ac, 'sawtooth', mtof(midi), t, end), o2 = osc(ac, 'square', mtof(midi), t, end), lo = gain(ac, 0.35);
    for (const x of [o, o2]) { x.detune.setValueAtTime(-130, t); x.detune.linearRampToValueAtTime(0, t + 0.07); }
    if (len > 0.4) vibrato(ac, [o, o2], t, end, 5.4, 22, 0.45);
    const mute = filter(ac, 'bandpass', 1500, 1.3), body = filter(ac, 'lowpass', 900, 0.7);
    o.connect(mute); o2.connect(lo); lo.connect(mute); lo.connect(body); mute.connect(g); body.connect(g);
    g.connect(bus); g.connect(echo); g.connect(reverbIn);
  }

  // --- Synthwave Collective ---
  function superSaw(t, midi, len, vol, from) {                            // glides from the note before it
    const { ac, bus, echo, reverbIn } = env(), end = t + len + 0.16, f = filter(ac, 'lowpass', 2200, 1.5), g = ac.createGain();
    f.frequency.setValueAtTime(2200, t); f.frequency.linearRampToValueAtTime(5200, t + 0.12); f.frequency.linearRampToValueAtTime(3000, t + len + 0.1);
    hold(g, t, vol, 0.02, len, 0.12);
    const saws = [-17, -8, 0, 8, 17].map((det) => {
      const o = osc(ac, 'sawtooth', mtof(midi), t, end, det);
      if (from !== midi) { o.frequency.setValueAtTime(mtof(from), t); o.frequency.exponentialRampToValueAtTime(mtof(midi), t + 0.06); }
      o.connect(f); return o;
    });
    if (len > 0.4) vibrato(ac, saws, t, end, 5.5, 12, 0.5);
    f.connect(g); g.connect(bus); g.connect(echo); g.connect(reverbIn);
  }
  const STAIRS = new Float32Array(1025).map((_, i) => Math.round((i / 512 - 1) * 5) / 5);
  function crush(t, midi, vol) {                                          // only eleven loudness steps, like an old games console
    const { ac, bus, echo } = env(), s = ac.createWaveShaper(), e = ac.createGain(), out = gain(ac, vol);
    s.curve = STAIRS; pluck(e, t, 0.95, 0.003, 0.17);
    osc(ac, 'triangle', mtof(midi), t, t + 0.18).connect(e); e.connect(s); s.connect(out); out.connect(bus); out.connect(echo);
  }
  function squareBass(t, midi, len, vol) {
    const { ac, bus } = env(), f = filter(ac, 'lowpass', 1500, 6), g = ac.createGain(), sq = gain(ac, 0.6), end = t + len + 0.02;
    f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(260, t + len);
    pluck(g, t, vol, 0.006, len);
    osc(ac, 'square', mtof(midi), t, end).connect(sq); sq.connect(f); osc(ac, 'sine', mtof(midi), t, end).connect(g); f.connect(g); g.connect(bus);
  }
  function riser(t, len, vol) {
    const { ac, noise, bus, reverbIn } = env(), f = filter(ac, 'bandpass', 400, 1.2), g = ac.createGain();
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(7000, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + len - 0.02); g.gain.linearRampToValueAtTime(0.0001, t + len);
    hiss(ac, noise, t, t + len).connect(f); f.connect(g); g.connect(bus); g.connect(reverbIn);
  }
  function bassDrop(t, vol) {
    const { ac, bus } = env(), o = osc(ac, 'sine', 170, t, t + 1.9), g = ac.createGain();
    o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(33, t + 1.5);
    pluck(g, t, vol, 0.01, 1.85); o.connect(g); g.connect(bus);
  }

  return { choir, organ, toll, strings, brass, timpani, side, tick, upright, ride, keys, horn, superSaw, crush, squareBass, riser, bassDrop };
}

// For each instrument: which buses it plays into, how long its recording is (from its arguments, lengths in seconds),
// and which argument is a length (tracks give lengths in sixteenth-note steps; music.js converts that one).
export const FACTION_VOICES = {
  choir: { dests: ['bus', 'reverbIn'], len: 1, secs: (tones, len) => len + 0.56 },
  organ: { dests: ['bus', 'reverbIn'], len: 1, secs: (tones, len) => len + 0.31 },
  toll: { dests: ['bus', 'reverbIn'], secs: () => 3.42 },
  strings: { dests: ['bus', 'reverbIn'], len: 1, secs: (midi, len) => len + 0.08 },
  brass: { dests: ['bus', 'reverbIn'], len: 1, secs: (tones, len) => len + 0.11 },
  timpani: { dests: ['bus', 'reverbIn'], secs: () => 0.92 },
  side: { dests: ['bus'], secs: () => 0.12 },
  tick: { dests: ['bus'], secs: () => 0.06 },
  upright: { dests: ['bus'], len: 1, secs: (midi, len) => len + 0.03 },
  ride: { dests: ['bus'], secs: () => 0.36 },
  keys: { dests: ['bus', 'reverbIn'], len: 1, secs: (tones, len) => len + 0.13 },
  horn: { dests: ['bus', 'echo', 'reverbIn'], len: 1, secs: (midi, len) => len + 0.11 },
  superSaw: { dests: ['bus', 'echo', 'reverbIn'], len: 1, secs: (midi, len) => len + 0.17 },
  crush: { dests: ['bus', 'echo'], secs: () => 0.19 },
  squareBass: { dests: ['bus'], len: 1, secs: (midi, len) => len + 0.03 },
  riser: { dests: ['bus', 'reverbIn'], len: 0, secs: (len) => len + 0.01 },
  bassDrop: { dests: ['bus'], secs: () => 1.92 },
};
