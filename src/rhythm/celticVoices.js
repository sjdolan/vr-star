// ---------------------------------------------------------------------------
// celticVoices.js - the instruments of the Celtic synthwave tracks: bagpipes and their drone, a low whistle, a harp, a
// bodhran (the Irish frame drum), a palm-muted electric guitar and a dubstep "wobble" bass.
//
// They follow the same rules as factionVoices.js (read its header): plain functions that build one note from env(),
// recorded once and replayed by music.js.
// ---------------------------------------------------------------------------
import { mtof, osc, gain, filter, pluck, hold, hiss, vibrato } from './voiceKit.js';

const curve = (fn) => new Float32Array(1025).map((_, i) => fn(i / 512 - 1));
const DRIVE = curve((x) => Math.tanh(x * 4) * 0.8), GROWL = curve((x) => Math.tanh(x * 2.2));
// Pipe chanters are double reeds: the upper harmonics are louder than the note itself.
const REED = [0, 0.55, 0.8, 1, 0.85, 0.7, 0.75, 0.5, 0.4, 0.3, 0.24, 0.18, 0.13, 0.09, 0.06, 0.04];

export function createCelticVoices(env) {
  const reed = (ac, midi, t, end, det) => {
    const o = osc(ac, null, mtof(midi), t, end, det);
    o.setPeriodicWave(ac.createPeriodicWave(new Float32Array(REED.length), new Float32Array(REED))); return o;
  };
  // `cut`: a flick of a higher note at the start. Pipes cannot stop between notes, so this is how players separate them.
  const grace = (o, t, midi, cut, secs) => { if (cut) { o.frequency.setValueAtTime(mtof(cut), t); o.frequency.setValueAtTime(mtof(midi), t + secs); } };

  function pipes(t, midi, len, vol, cut) {
    const { ac, bus, echo, reverbIn } = env(), end = t + len + 0.04, g = ac.createGain(), nose = filter(ac, 'peaking', 1350, 1.1), top = filter(ac, 'lowpass', 5200, 0.6);
    nose.gain.value = 7;
    hold(g, t, vol, 0.008, len, 0.03);                                    // no swell: the bag's pressure never changes
    const reeds = [-3, 4].map((det) => reed(ac, midi, t, end, det));
    for (const o of reeds) { grace(o, t, midi, cut, 0.034); o.connect(nose); }
    if (len > 0.45) vibrato(ac, reeds, t, end, 5.6, 14, 0.4);
    nose.connect(top); top.connect(g); g.connect(bus); g.connect(echo); g.connect(reverbIn);
  }
  function drone(t, midi, len, vol) {                                     // the note, the octave below and the fifth, beating slowly
    const { ac, bus, reverbIn } = env(), end = t + len + 0.4, g = ac.createGain(), f = filter(ac, 'lowpass', 1500, 0.7);
    hold(g, t, vol, 0.25, len, 0.35);
    for (const [m, det] of [[midi, -2], [midi, 3], [midi - 12, 0], [midi + 7, 2]]) reed(ac, m, t, end, det).connect(f);
    f.connect(g); g.connect(bus); g.connect(reverbIn);
  }
  function whistle(t, midi, len, vol, cut) {                              // nearly a pure tone, with breath in it
    const { ac, noise, bus, echo, reverbIn } = env(), end = t + len + 0.09, f0 = mtof(midi), g = ac.createGain();
    hold(g, t, vol, 0.03, len, 0.07);
    const tones = [[1, 1], [2, 0.28], [3, 0.1]].map(([r, level]) => {
      const o = osc(ac, 'sine', f0 * r, t, end), og = gain(ac, level); o.connect(og); og.connect(g);
      if (cut) { o.frequency.setValueAtTime(mtof(cut) * r, t); o.frequency.setValueAtTime(f0 * r, t + 0.036); }
      else if (len > 0.3) { o.detune.setValueAtTime(-110, t); o.detune.linearRampToValueAtTime(0, t + 0.09); }   // slide up into long notes
      return o;
    });
    if (len > 0.3) vibrato(ac, tones, t, end, 5, 18, 0.45);
    const breath = filter(ac, 'bandpass', f0 * 2, 2.5), bg = gain(ac, 0.16);
    hiss(ac, noise, t, end).connect(breath); breath.connect(bg); bg.connect(g);
    g.connect(bus); g.connect(echo); g.connect(reverbIn);
  }
  function harp(t, midi, vol) {
    const { ac, bus, reverbIn } = env(), g = ac.createGain(), f = filter(ac, 'lowpass', 4000, 0.7);
    f.frequency.setValueAtTime(4500, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.7);
    pluck(g, t, vol, 0.003, 1.3);
    for (const [type, r, level] of [['triangle', 1, 1], ['sawtooth', 1, 0.22], ['sine', 2.003, 0.3]]) { const og = gain(ac, level); osc(ac, type, mtof(midi) * r, t, t + 1.32).connect(og); og.connect(f); }
    f.connect(g); g.connect(bus); g.connect(reverbIn);
  }
  function bodhran(t, vol, rim) {                                         // rim 0 = the open boom, 1 = the tighter tap near the edge
    const { ac, noise, bus } = env(), o = osc(ac, 'sine', 100, t, t + 0.3), g = ac.createGain(), base = rim ? 165 : 88;
    o.frequency.setValueAtTime(base * 1.7, t); o.frequency.exponentialRampToValueAtTime(base, t + 0.05);
    pluck(g, t, vol, 0.003, rim ? 0.14 : 0.28); o.connect(g);
    const skin = filter(ac, 'bandpass', rim ? 1500 : 700, 0.8), ng = ac.createGain();
    pluck(ng, t, vol * 0.7, 0.002, 0.045); hiss(ac, noise, t, t + 0.06).connect(skin); skin.connect(ng);
    g.connect(bus); ng.connect(bus);
  }
  function chug(t, midi, len, vol) {                                      // a power chord, muted with the palm, through an amp
    const { ac, bus } = env(), pre = ac.createGain(), amp = ac.createWaveShaper(), cab = filter(ac, 'lowpass', 2600, 0.8), low = filter(ac, 'highpass', 90, 0.7), out = gain(ac, vol);
    amp.curve = DRIVE; pluck(pre, t, 0.5, 0.004, len);
    for (const [m, det] of [[midi, -5], [midi, 6], [midi + 7, 0], [midi + 12, 3]]) osc(ac, 'sawtooth', mtof(m), t, t + len + 0.02, det).connect(pre);
    pre.connect(amp); amp.connect(cab); cab.connect(low); low.connect(out); out.connect(bus);
  }
  // Dubstep bass: `waves` = how many times the filter opens and shuts over the note. The sub underneath stays steady.
  function wobble(t, midi, len, vol, waves) {
    const { ac, bus } = env(), end = t + len + 0.02, f = filter(ac, 'lowpass', 300, 9), sh = ac.createWaveShaper(), g = ac.createGain(), body = gain(ac, 1.1), sub = gain(ac, 0.62);
    f.frequency.setValueAtTime(220, t);
    const half = len / waves / 2;
    for (let i = 0; i < waves; i++) { f.frequency.exponentialRampToValueAtTime(3000, t + (2 * i + 0.7) * half); f.frequency.exponentialRampToValueAtTime(220, t + (2 * i + 2) * half); }
    hold(g, t, vol, 0.01, len - 0.02, 0.03);
    for (const [type, det] of [['sawtooth', -9], ['sawtooth', 9], ['square', 0]]) { const o = osc(ac, type, mtof(midi), t, end, det), og = gain(ac, 0.33); o.connect(og); og.connect(f); }
    sh.curve = GROWL; f.connect(sh); sh.connect(body); body.connect(g);
    osc(ac, 'sine', mtof(midi > 40 ? midi - 12 : midi), t, end).connect(sub); sub.connect(g); g.connect(bus);
  }

  return { pipes, drone, whistle, harp, bodhran, chug, wobble };
}

export const CELTIC_VOICES = {
  pipes: { dests: ['bus', 'echo', 'reverbIn'], len: 1, secs: (midi, len) => len + 0.05 },
  drone: { dests: ['bus', 'reverbIn'], len: 1, secs: (midi, len) => len + 0.41 },
  whistle: { dests: ['bus', 'echo', 'reverbIn'], len: 1, secs: (midi, len) => len + 0.1 },
  harp: { dests: ['bus', 'reverbIn'], secs: () => 1.33 },
  bodhran: { dests: ['bus'], secs: () => 0.31 },
  chug: { dests: ['bus'], len: 1, secs: (midi, len) => len + 0.03 },
  wobble: { dests: ['bus'], len: 1, secs: (midi, len) => len + 0.03 },
};
