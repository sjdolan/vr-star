// ---------------------------------------------------------------------------
// music.js - original procedural synthwave for rhythm mode (WebAudio, no sound files).
//
// A slow 84 BPM loop in A minor, 8 bars long: a four-on-the-floor kick (so every beat you must
// shoot on is plainly audible), a gated-reverb snare on 2 and 4, off-beat hats, a pulsing bass,
// slow detuned pads that "pump" with the kick, and a delayed arpeggio that joins after two bars.
//
// Timing: step s (a sixteenth note) plays at t0 + s * spb / 4 on the AudioContext clock, and the
// game's beat clock (rhythm.js) is the same t0 / spb, so the two can never drift apart.
// A timer schedules notes a short way ahead, so a slow frame cannot make the music stutter.
// Nothing here copies any existing tune: it is just a generic chord loop and arpeggio.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// One chord per bar: bass note + chord tones (MIDI numbers). Am F C G Am F Dm E.
const BARS = [
  { bass: 33, tones: [57, 60, 64, 69] },  // Am
  { bass: 29, tones: [53, 57, 60, 65] },  // F
  { bass: 36, tones: [60, 64, 67, 72] },  // C
  { bass: 31, tones: [55, 59, 62, 67] },  // G
  { bass: 33, tones: [57, 60, 64, 69] },  // Am
  { bass: 29, tones: [53, 57, 60, 65] },  // F
  { bass: 38, tones: [62, 65, 69, 74] },  // Dm
  { bass: 28, tones: [52, 56, 59, 64] },  // E (with the major third: a pull back to Am)
];
const ARP = [0, 2, 1, 2, 3, 2, 1, 2, 0, 2, 1, 2, 3, 2, 1, 3]; // index into the chord tones, per sixteenth

export function createMusic({ ac, master, noise }) {
  const R = CONFIG.rhythm;
  const spb = 60 / R.bpm, sixteenth = spb / 4;

  // --- Mix: everything goes to `bus`, then a gentle compressor, then the game's master volume ---
  const bus = ac.createGain(); bus.gain.value = 0;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -20; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.2;
  bus.connect(comp); comp.connect(master);

  // Reverb: a synthetic room (decaying noise).
  const irLen = Math.floor(ac.sampleRate * 2.4), ir = ac.createBuffer(2, irLen, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.6);
  }
  const reverb = ac.createConvolver(); reverb.buffer = ir;
  const reverbOut = ac.createGain(); reverbOut.gain.value = 0.5;
  reverb.connect(reverbOut); reverbOut.connect(bus);
  const reverbIn = ac.createGain(); reverbIn.gain.value = 1; reverbIn.connect(reverb);
  // Gated reverb for the snare: the tail is chopped off after a moment (that 80s sound).
  const gate = ac.createGain(); gate.gain.value = 0;
  const gateVerb = ac.createConvolver(); gateVerb.buffer = ir;
  gate.connect(gateVerb); gateVerb.connect(bus);
  // Dotted-eighth echo for the arpeggio.
  const echo = ac.createDelay(2); echo.delayTime.value = sixteenth * 3;
  const echoFb = ac.createGain(); echoFb.gain.value = 0.4;
  const echoTone = ac.createBiquadFilter(); echoTone.type = 'lowpass'; echoTone.frequency.value = 2600;
  echo.connect(echoTone); echoTone.connect(echoFb); echoFb.connect(echo);
  const echoOut = ac.createGain(); echoOut.gain.value = 0.55;
  echoTone.connect(echoOut); echoOut.connect(bus); echoOut.connect(reverbIn);
  // Pads sit in their own bus so the kick can "duck" them (the pumping feel).
  const padBus = ac.createGain(); padBus.gain.value = 1; padBus.connect(bus); padBus.connect(reverbIn);

  // --- Instruments (each creates short-lived nodes) ---
  function kick(t, accent) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 1.0 : 0.8, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + 0.36);
    // pumping: the pads dip as the kick lands and swell back
    padBus.gain.cancelScheduledValues(t);
    padBus.gain.setValueAtTime(0.35, t);
    padBus.gain.linearRampToValueAtTime(1, t + spb * 0.8);
  }
  function snare(t) {
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    n.buffer = noise; f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    n.connect(f); f.connect(g); g.connect(bus); g.connect(gate);
    n.start(t, Math.random() * 0.5); n.stop(t + 0.25);
    const o = ac.createOscillator(), og = ac.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(130, t + 0.1);
    og.gain.setValueAtTime(0.5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(og); og.connect(bus); og.connect(gate); o.start(t); o.stop(t + 0.16);
    gate.gain.cancelScheduledValues(t);
    gate.gain.setValueAtTime(0.9, t); gate.gain.setValueAtTime(0.9, t + 0.26); gate.gain.linearRampToValueAtTime(0, t + 0.3);
  }
  function hat(t, vol) {
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    n.buffer = noise; f.type = 'highpass'; f.frequency.value = 7500;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(f); f.connect(g); g.connect(bus);
    n.start(t, Math.random() * 0.5); n.stop(t + 0.06);
  }
  function bass(t, midi, len) {
    const f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = 'lowpass'; f.Q.value = 5;
    f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(220, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    f.connect(g); g.connect(bus);
    for (const [type, mult, vol] of [['sawtooth', 1, 0.7], ['square', 0.5, 0.5]]) {
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = type; o.frequency.value = mtof(midi) * mult; og.gain.value = vol;
      o.connect(og); og.connect(f); o.start(t); o.stop(t + len + 0.02);
    }
  }
  function pad(t, tones, len) {
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1500, t + len * 0.5); f.frequency.linearRampToValueAtTime(600, t + len + 1);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.9);
    g.gain.setValueAtTime(0.16, t + len);
    g.gain.linearRampToValueAtTime(0.0001, t + len + 1.2);
    f.connect(g); g.connect(padBus);
    for (const midi of tones.slice(0, 3)) {
      for (const det of [-9, 9]) {
        const o = ac.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = mtof(midi); o.detune.value = det;
        o.connect(f); o.start(t); o.stop(t + len + 1.3);
      }
    }
  }
  function arp(t, midi, vol) {
    const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o2.type = 'square';
    o.frequency.value = mtof(midi); o2.frequency.value = mtof(midi) * 1.004;
    f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.16);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(f); o2.connect(f); f.connect(g);
    g.connect(bus); g.connect(echo);
    o.start(t); o2.start(t); o.stop(t + 0.22); o2.stop(t + 0.22);
  }

  // --- One sixteenth-note step of the 8-bar loop ---
  function schedule(step, t) {
    const inBar = step % 16, bar = Math.floor(step / 16) % BARS.length, loop = Math.floor(step / (16 * BARS.length));
    const chord = BARS[bar];
    if (inBar % 4 === 0) kick(t, inBar === 0);                       // every beat
    if (inBar === 4 || inBar === 12) snare(t);                       // beats 2 and 4
    if (inBar % 4 === 2) hat(t, 0.16);                               // off-beat hats
    else if (bar >= 4 && inBar % 2 === 1) hat(t, 0.05);              // faint sixteenths later on
    if (inBar === 0) pad(t, chord.tones, 16 * sixteenth);            // one pad chord per bar
    if (inBar % 2 === 0) bass(t, chord.bass + (inBar % 8 === 6 ? 12 : 0), sixteenth * 1.8); // pulsing eighths, octave pop
    if (loop > 0 || bar >= 2) arp(t, chord.tones[ARP[inBar]] + (bar % 2 ? 12 : 0), inBar % 4 === 0 ? 0.2 : 0.13);
  }

  // --- Scheduler ---
  let t0 = 0, nextStep = 0, timer = null;
  function pump() {
    const horizon = ac.currentTime + 0.25;
    while (t0 + nextStep * sixteenth < horizon) {
      const t = t0 + nextStep * sixteenth;
      if (t > ac.currentTime - 0.03) schedule(nextStep, t); // (after a long stall, skip what is already past)
      nextStep++;
    }
  }

  return {
    // Start the loop so that beat 0 lands exactly at AudioContext time `startTime`.
    start(startTime) {
      t0 = startTime; nextStep = 0;
      bus.gain.cancelScheduledValues(ac.currentTime);
      bus.gain.setValueAtTime(bus.gain.value, ac.currentTime);
      bus.gain.linearRampToValueAtTime(R.musicVolume, ac.currentTime + 0.4);
      if (!timer) timer = setInterval(pump, 40);
      pump();
    },
    stop() {
      if (timer) { clearInterval(timer); timer = null; }
      const now = ac.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(0, now + 0.8);
    },
  };
}
