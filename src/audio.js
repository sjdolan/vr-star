// ---------------------------------------------------------------------------
// audio.js - tiny synthesised sound effects (no sound files needed).
// Browsers only allow sound after the player has interacted with the page, so
// the audio context is created on the first click / key press / VR entry.
// ---------------------------------------------------------------------------
import { CONFIG } from './config.js';
import { createMuffle } from './muffle.js';

export function createAudio() {
  // Sound effects go to `master`, which passes through the canopy's muffling (see hull()) on its way to `volume`; the music and the radio go straight to `volume`.
  let ac = null, volume = null, master = null, noise = null, muffle = null, heard = { level: 0, open: false };

  // An audio context with the game's buffer setting (also used by ui/calibrate.js, so that it measures the same delay).
  function openContext() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !CONFIG.audio.enabled) return null;
    let hint = CONFIG.audio.latencyHint || 'interactive';
    try { const q = new URLSearchParams(location.search).get('audioLatency'); if (q) hint = q; } catch (e) { /* fine */ }
    try { return new AC({ latencyHint: hint }); } catch (e) { return new AC(); }
  }

  function start() {
    if (!CONFIG.audio.enabled) return;
    if (!ac) {
      ac = openContext();
      if (!ac) return;
      volume = ac.createGain();
      volume.gain.value = CONFIG.audio.volume;
      master = ac.createGain();
      muffle = createMuffle(ac); master.connect(muffle.input); muffle.output.connect(volume);
      muffle.set(heard.level, heard.open ? 0 : 1);
      // Brick-wall limiter at the very end: in a big battle many sounds land at once, and without
      // this their sum clips (harsh distortion). Fast attack, high ratio, just under full scale.
      const limiter = ac.createDynamicsCompressor();
      limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20;
      limiter.attack.value = 0.002; limiter.release.value = 0.12;
      volume.connect(limiter); limiter.connect(ac.destination);
      // One second of white noise, reused for explosions.
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    if (!engine) { buildEngine(); prebake(); }
  }

  // --- Engine hum: two slightly detuned low oscillators plus a soft rumble of noise,
  // all through a low-pass filter. update() raises pitch, brightness and volume with speed.
  let engine = null, engineT = -1, engineKey = '';
  let hall = false, air = null;   // the hangar's air
  let hum = null;   // THE DROP charging: { g, os, ac }
  function buildEngine() {
    const out = ac.createGain(); out.gain.value = 0;
    const filter = ac.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 2;
    const o1 = ac.createOscillator(); o1.type = 'sawtooth';
    const o2 = ac.createOscillator(); o2.type = 'square';
    const g2 = ac.createGain(); g2.gain.value = 0.5;
    const wob = ac.createOscillator(), wobGain = ac.createGain(); // slow throb so the hum feels alive
    wob.frequency.value = 5.5; wobGain.gain.value = 0.6;
    wob.connect(wobGain); wobGain.connect(o1.detune); wobGain.connect(o2.detune);
    o1.connect(filter); o2.connect(g2).connect(filter);
    const n = ac.createBufferSource(); n.buffer = noise; n.loop = true;
    const nf = ac.createBiquadFilter(); nf.type = 'bandpass'; nf.Q.value = 0.6;
    const ng = ac.createGain(); ng.gain.value = 0;
    n.connect(nf).connect(ng).connect(out);
    filter.connect(out); out.connect(master);
    for (const node of [o1, o2, wob, n]) node.start();
    engine = { out, filter, o1, o2, nf, ng };
  }
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, start);

  // While a sound is being pre-rendered (see bake below) the sound functions draw into an offline context.
  let baking = false, roomChecked = false;
  const ready = () => baking || (ac && ac.state === 'running');
  // Busy sounds (other ships' shots, bolt splats, hit ticks) can fire dozens of times a second in a
  // 5v5. Each one builds a few audio nodes, so cap how many of each start per 100 ms.
  const recent = {};
  const room = (kind, max) => {
    if (baking || roomChecked) return true;
    const now = ac.currentTime, r = recent[kind] || (recent[kind] = []);
    while (r.length && now - r[0] > 0.1) r.shift();
    if (r.length >= max) return false;
    r.push(now); return true;
  };

  // Where the next sound comes from: { pan -1 left .. 1 right, behind 0..1 }, or null = from everywhere (see from() below).
  let place = null;
  const D = CONFIG.audio.direction;
  // The nodes that put a sound in its place, in front of `dest`. Returns the node to connect the sound to.
  function placed(dest) {
    if (!place || !ac.createStereoPanner) return dest;
    const p = ac.createStereoPanner(); p.pan.value = place.pan; p.connect(dest);
    if (place.behind < 0.15) return p;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.5;
    f.frequency.value = 9000 * Math.pow(D.behindHz / 9000, place.behind);
    f.connect(p); return f;
  }
  // The nearest enemy's engine: one looped second of a buzzy drone (whole-number harmonics, so the loop has no seam).
  let foe = null;
  function buildFoeEngine() {
    const sr = ac.sampleRate, buf = ac.createBuffer(1, sr, sr), d = buf.getChannelData(0);
    for (const [hz, vol] of [[74, 0.5], [75, 0.4], [148, 0.3], [222, 0.22], [297, 0.16], [444, 0.1], [668, 0.07], [890, 0.05]]) {
      const w = 2 * Math.PI * hz / sr; for (let i = 0; i < sr; i++) d[i] += vol * Math.sin(w * i);
    }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const g = ac.createGain(); g.gain.value = 0;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3000;
    const p = ac.createStereoPanner ? ac.createStereoPanner() : null;
    src.connect(f).connect(g); if (p) g.connect(p).connect(master); else g.connect(master);
    src.start(); foe = { src, g, f, p, silent: true };
  }

  // One splinter of glass: a short, high ring.
  function ting(t, hz, vol) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = hz;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.18);
  }

  const api = {
    start, openContext,
    // Play a sound from a direction: audio.from(place, () => audio.explosion()).
    from(where, play) { place = where; try { play(); } finally { place = null; } },
    // Every frame or so: how loud (0..1), where, and the pitch factor of the nearest enemy's engine.
    enemyEngine(level, where, rate = 1) {
      if (!ac || ac.state !== 'running' || baking) return;
      if (!foe) { if (level <= 0) return; buildFoeEngine(); }
      if (level <= 0 && foe.silent) return;
      const t = ac.currentTime; foe.silent = level <= 0;
      foe.g.gain.setTargetAtTime(level * CONFIG.audio.enemyEngine.volume, t, 0.08);
      if (level <= 0) return;
      foe.src.playbackRate.setTargetAtTime(rate, t, 0.08);
      foe.f.frequency.setTargetAtTime(3000 * Math.pow(D.behindHz / 3000 * 0.6, where.behind), t, 0.08);
      if (foe.p) foe.p.pan.setTargetAtTime(where.pan, t, 0.06);
    },
    // The raw WebAudio pieces, for rhythm mode's music and beat clock (null until sound is unlocked).
    rig() { return ac ? { ac, master: volume, noise } : null; },
    // The state of the canopy (src/ship/canopyDamage.js): level 0..1 muffles every sound effect, open = no air left to carry them: silence.
    canopy(level, open) {
      if (level === heard.level && open === heard.open) return;
      const burst = open && !heard.open;
      heard = { level, open };
      if (muffle) muffle.set(level, open ? 0 : 1, burst ? CONFIG.canopyDamage.burstSeconds : 0);   // (the bang and the rush of air are still heard)
    },
    // The canopy glass cracks: a sharp snap and a few splinters.
    glassCrack() {
      if (!ready()) return;
      const t = ac.currentTime;
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = noise; f.type = 'highpass'; f.frequency.value = 2400;
      g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + 0.32);
      for (const [at, hz, vol] of [[0, 3100, 0.25], [0.05, 4300, 0.16], [0.09, 2650, 0.14], [0.17, 5200, 0.1]]) ting(t + at, hz, vol);
    },
    // The canopy goes: a crash of glass and the air rushing out.
    glassBreak() {
      if (!ready()) return;
      const t = ac.currentTime;
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = noise; src.loop = true; f.type = 'bandpass'; f.Q.value = 0.6;
      f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(300, t + 1.3);
      g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + 1.35);
      src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + 1.4);
      for (let k = 0; k < 9; k++) ting(t + k * 0.045, 2300 + (k * 1370) % 3600, 0.24 - k * 0.018);
    },
    // Rhythm mode's on-beat shot: a deep, weighty boom under the pew, and a different one for each timing grade:
    //   'perfect' full boom + a bright two-note chime, 'good' full boom + one soft lower note, 'fair' a duller, quieter, thinner shot.
    heavyLaser(grade = 'good') {
      if (!ready()) return;
      const t = ac.currentTime, fair = grade === 'fair';
      const f = ac.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(fair ? 1600 : 5000, t); f.frequency.exponentialRampToValueAtTime(fair ? 300 : 500, t + 0.35);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(fair ? 0.5 : 0.65, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      f.connect(g).connect(master);
      for (const [type, f0, f1, vol] of [['sawtooth', 1500, 120, 1], ['square', 750, 60, 0.7], ['sine', 180, 40, 1.2]]) {
        const o = ac.createOscillator(), og = ac.createGain();
        o.type = type; og.gain.value = vol;
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.32);
        o.connect(og).connect(f); o.start(t); o.stop(t + 0.42);
      }
      // the chime on top: [frequency (Hz), start (s), volume, length (s)]
      const notes = grade === 'perfect' ? [[1760, 0, 0.22, 0.45], [2637, 0.07, 0.2, 0.5]] : grade === 'good' ? [[1175, 0, 0.13, 0.28]] : [];
      for (const [hz, at, vol, len] of notes) {
        const o = ac.createOscillator(), og = ac.createGain(), s = t + at;
        o.type = 'sine'; o.frequency.value = hz;
        og.gain.setValueAtTime(0.0001, s); og.gain.exponentialRampToValueAtTime(vol, s + 0.01); og.gain.exponentialRampToValueAtTime(0.001, s + len);
        o.connect(og).connect(master); o.start(s); o.stop(s + len + 0.02);
      }
    },
    // POWER CHORD (a relic): a distorted guitar chord on top of the shot, one more string for every bolt over two.
    chord(bolts = 3) {
      if (!ready()) return;
      const t = ac.currentTime, sh = ac.createWaveShaper(), f = ac.createBiquadFilter(), g = ac.createGain(), pre = ac.createGain();
      const curve = new Float32Array(257); for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 4); sh.curve = curve;
      f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.5);
      pre.gain.value = 0.3; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 + 0.05 * bolts, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3 + 0.07 * bolts);
      pre.connect(sh).connect(f).connect(g).connect(master);
      for (const hz of [110, 164.8, 220, 329.6, 440].slice(0, bolts - 1)) for (const d of [0.997, 1.003]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz * d; o.connect(pre); o.start(t); o.stop(t + 0.75); }
    },
    // THE DROP (a relic) goes off: a sub-bass slide, a wide saw chord and a blast of noise.
    drop() {
      if (!ready()) return;
      const t = ac.currentTime, tone = (type, f0, f1, vol, len, to) => {
        const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(to); o.start(t); o.stop(t + len + 0.02);
      };
      tone('sine', 190, 32, 1, 1.3, master); tone('triangle', 95, 28, 0.5, 1.1, master);
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(240, t + 0.9); f.connect(master);
      for (const hz of [109.4, 110.7, 164.8, 219.2, 221, 329.6]) tone('sawtooth', hz, hz * 0.98, 0.13, 0.95, f);
      const n = ac.createBufferSource(), g = ac.createGain(); n.buffer = noise; n.loop = true;
      g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7); n.connect(g).connect(f); n.start(t); n.stop(t + 0.72);
    },
    // ...and the sound of it charging: a hum that climbs for `secs` and then holds, until charge(0).
    charge(secs) {
      if (hum) { const h = hum, t = h.ac.currentTime; hum = null; h.g.gain.cancelScheduledValues(t); h.g.gain.setTargetAtTime(0, t, 0.02); for (const o of h.os) o.stop(t + 0.15); }
      if (!secs || !ready()) return;
      const t = ac.currentTime, f = ac.createBiquadFilter(), g = ac.createGain(), up = Math.max(0.05, secs), os = [];
      f.type = 'lowpass'; f.Q.value = 5; f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(3400, t + up);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.17, t + up);
      for (const [type, k] of [['sawtooth', 1], ['sawtooth', 1.008], ['square', 0.5]]) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(110 * k, t); o.frequency.exponentialRampToValueAtTime(440 * k, t + up); o.connect(f); o.start(t); os.push(o); }
      f.connect(g).connect(master); hum = { g, os, ac };
    },
    // SOUNDCHECK's three sounds (run/soundcheck.js), now or at an exact moment of the audio clock: 'fire' a sharp zap, 'boost' a deep whoosh, 'target' a bright two-note blip.
    // And its metronome: 'tick', a dry wooden click, and 'tock', a higher one for the first beat of the bar.
    // All of them start hard, so they sit on the beat.
    jam(id, at = 0) {
      if (!ready()) return;
      const t = Math.max(at, ac.currentTime);
      const tone = (type, f0, f1, vol, len, from = 0) => {
        const o = ac.createOscillator(), g = ac.createGain(), s = t + from;
        o.type = type; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(f1, s + len);
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + 0.004); g.gain.exponentialRampToValueAtTime(0.001, s + len);
        o.connect(g).connect(master); o.start(s); o.stop(s + len + 0.02);
      };
      if (id === 'fire') { tone('sawtooth', 2400, 160, 0.4, 0.17); tone('square', 1200, 90, 0.18, 0.12); }
      else if (id === 'tick') tone('sine', 1050, 900, 0.32, 0.045);
      else if (id === 'tock') { tone('sine', 1750, 1500, 0.42, 0.05); tone('sine', 875, 750, 0.2, 0.05); }
      else if (id === 'target') { tone('triangle', 1319, 1319, 0.6, 0.09); tone('triangle', 1976, 1976, 0.6, 0.2, 0.07); }
      else {
        tone('sine', 170, 42, 0.95, 0.36);
        const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
        src.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(160, t + 0.4);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + 0.44);
      }
    },
    // Rhythm mode: you pressed off the beat. A dull, dry "clunk" (no pew).
    misfire() {
      if (!ready()) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
      o.type = 'square'; f.type = 'lowpass'; f.frequency.value = 400;
      o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
      g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + 0.16);
    },
    // Engine hum follows the flight state: call every frame.
    //   speedFraction 0..1 of top boosted speed, boosting = afterburner on.
    engine(speedFraction, boosting, cut) {
      if (!engine || !ready()) return;
      const t = ac.currentTime;
      // 6 parameter changes go to the audio thread per call: at 90 frames a second that is a steady stream of work
      // for it. The changes glide anyway (time constants 0.12-0.3 s), so 20 updates a second sound the same.
      // ...and only when something changed: cruising at a steady throttle sends nothing at all (long-lived nodes
      // should not pile up automation events over a whole match).
      const key = cut ? 'cut' : `${Math.round(speedFraction * 50)}${boosting ? 'b' : ''}`;
      if (t - engineT < 0.05 || key === engineKey) return;
      engineT = t; engineKey = key;
      if (cut) { // drift mode: engine off, just a faint low rumble
        engine.o1.frequency.setTargetAtTime(30, t, 0.25);
        engine.o2.frequency.setTargetAtTime(30.3, t, 0.25);
        engine.filter.frequency.setTargetAtTime(110, t, 0.25);
        engine.out.gain.setTargetAtTime(0.025, t, 0.3);
        engine.nf.frequency.setTargetAtTime(150, t, 0.25);
        engine.ng.gain.setTargetAtTime(0.01, t, 0.3);
        return;
      }
      const f = Math.max(0, Math.min(1, speedFraction));
      const lift = boosting ? 1 : 0;
      const base = 48 + f * 70 + lift * 22;          // pitch (Hz)
      engine.o1.frequency.setTargetAtTime(base, t, 0.15);
      engine.o2.frequency.setTargetAtTime(base * 1.01, t, 0.15);
      engine.filter.frequency.setTargetAtTime(220 + f * 700 + lift * 900, t, 0.15);
      engine.out.gain.setTargetAtTime(0.16 + f * 0.2 + lift * 0.12, t, 0.2);
      engine.nf.frequency.setTargetAtTime(350 + f * 800 + lift * 1500, t, 0.15);
      engine.ng.gain.setTargetAtTime(0.1 + f * 0.25 + lift * 0.7, t, 0.12); // whoosh swells on boost
    },
    // Classic "pew": a bright snap on the front, then a fast pitch drop.
    // Two layers (saw + square an octave down) give it body; a short noise click gives punch.
    laser() {
      if (!ready()) return;
      const t = ac.currentTime;
      const v = 1 + (Math.random() - 0.5) * 0.08; // tiny variation so it is not robotic
      const f = ac.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(6000, t);
      f.frequency.exponentialRampToValueAtTime(900, t + 0.18);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      f.connect(g).connect(master);
      for (const [type, f0, f1, vol] of [['sawtooth', 2200, 260, 1], ['square', 1100, 130, 0.6]]) {
        const o = ac.createOscillator(), og = ac.createGain();
        o.type = type; og.gain.value = vol;
        o.frequency.setValueAtTime(f0 * v, t);
        o.frequency.exponentialRampToValueAtTime(f1 * v, t + 0.16);
        o.connect(og).connect(f);
        o.start(t); o.stop(t + 0.22);
      }
      const click = ac.createBufferSource(), cg = ac.createGain();
      click.buffer = noise;
      cg.gain.setValueAtTime(0.35, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      click.connect(cg).connect(master);
      click.start(t); click.stop(t + 0.04);
    },
    // Small "tick" when a bolt hits a drone.
    hit() {
      if (!ready()) return;
      if (!room('hit', 2)) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(420, t);
      o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
      g.gain.setValueAtTime(0.3, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.12);
    },
    // Soft double beep when a target is selected.
    // Drift on: pitch falls as the engine cuts. Drift off: rising whine as it relights.
    drift(on) {
      if (!ready()) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(on ? 300 : 70, t);
      o.frequency.exponentialRampToValueAtTime(on ? 60 : 320, t + 0.5);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.6);
    },
    // A jump gate opens: three soft notes going up.
    gateOpen() {
      if (!ready()) return;
      const t = ac.currentTime;
      for (const [i, f] of [[0, 392], [1, 587], [2, 880]]) {
        const o = ac.createOscillator(), g = ac.createGain(), t0 = t + i * 0.13;
        o.type = 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.7);
        o.connect(g).connect(master); o.start(t0); o.stop(t0 + 0.75);
      }
    },
    // The hangar (deck/flightDeck.js): the air of a big hall, and far off the hum of the carrier's engines
    hangar(on) {
      hall = on; if (!ac || ac.state !== 'running') return;   // (update from hangarAir() once sound is allowed)
      const t = ac.currentTime;
      if (on && !air) {
        const n = ac.createBufferSource(), f = ac.createBiquadFilter(), o = ac.createOscillator(), og = ac.createGain(), g = ac.createGain(), slow = ac.createOscillator(), sg = ac.createGain();
        n.buffer = noise; n.loop = true; f.type = 'lowpass'; f.frequency.value = 260; o.type = 'triangle'; o.frequency.value = 49; og.gain.value = 0.35;
        slow.frequency.value = 0.11; sg.gain.value = 70; slow.connect(sg).connect(f.frequency); g.gain.value = 0;
        n.connect(f).connect(g); o.connect(og).connect(g); g.connect(master); for (const x of [n, o, slow]) x.start(); air = { g };
      }
      if (air && air.on !== on) { air.on = on; air.g.gain.cancelScheduledValues(t); air.g.gain.setTargetAtTime(on ? CONFIG.audio.hangar : 0, t, on ? 0.8 : 0.3); }
    },
    hangarAir() { if (hall !== !!(air && air.on)) this.hangar(hall); },
    // Into hyperspace (a rush of air going up), or out of it (coming down, with a low thump at the end).
    hyperspace(into) {
      if (!ready()) return;
      const t = ac.currentTime, len = into ? 1.8 : 1.3;
      const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      n.buffer = noise; n.loop = true; f.type = 'bandpass'; f.Q.value = 1.2;
      f.frequency.setValueAtTime(into ? 200 : 2600, t); f.frequency.exponentialRampToValueAtTime(into ? 2600 : 140, t + len * 0.6);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      n.connect(f).connect(g).connect(master); n.start(t); n.stop(t + len);
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(into ? 60 : 110, t); o.frequency.exponentialRampToValueAtTime(into ? 240 : 38, t + len * 0.7);
      og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.35, t + 0.08); og.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(og).connect(master); o.start(t); o.stop(t + len);
    },
    // The throttle going through zero: two short notes, falling into reverse, rising out of it.
    reverse(on) {
      if (!ready()) return;
      const t = ac.currentTime;
      for (const [i, f] of on ? [[0, 740], [1, 494]] : [[0, 494], [1, 740]]) {
        const o = ac.createOscillator(), g = ac.createGain(), t0 = t + i * 0.09;
        o.type = 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);
        o.connect(g).connect(master);
        o.start(t0); o.stop(t0 + 0.13);
      }
    },
    select() {
      if (!ready()) return;
      const t = ac.currentTime;
      for (const [i, f] of [[0, 880], [1, 1320]]) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * 0.06);
        g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.06 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.08);
        o.connect(g).connect(master);
        o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.1);
      }
    },
    // A boss fight's opening (run/bossHail.js). A ship drops out of hyperspace: a rush that rises, then a deep thump. `k` 0..1 = how loud.
    jumpIn(k = 1) {
      if (!ready() || k <= 0.02) return;
      const t = ac.currentTime, at = t + 0.7;
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = noise; src.loop = true; f.type = 'bandpass'; f.Q.value = 1.2;
      f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(3200, at); f.frequency.exponentialRampToValueAtTime(150, at + 0.7);
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.7 * k, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.9);
      src.connect(f).connect(g).connect(master); src.start(t); src.stop(at + 0.95);
      const o = ac.createOscillator(), og = ac.createGain();
      o.frequency.setValueAtTime(95, at); o.frequency.exponentialRampToValueAtTime(26, at + 0.9);
      og.gain.setValueAtTime(0.0001, t); og.gain.setValueAtTime(0.0001, at - 0.01); og.gain.exponentialRampToValueAtTime(0.95 * k, at + 0.02); og.gain.exponentialRampToValueAtTime(0.001, at + 1.1);
      o.connect(og).connect(master); o.start(t); o.stop(at + 1.15);
    },
    // A carrier arrives (run/oratorio.js): one long blast of a ship's foghorn, and its echoes, each softer and duller. Its notes are D and A, as in
    // Neutron Vespers, which starts then. The growl (a soft clip) gives the low notes overtones: the Quest's small speakers can't play 37 Hz.
    foghorn() {
      if (!ready()) return;
      const t = ac.currentTime, len = 2.7, end = t + len;
      const env = ac.createGain(), tone = ac.createBiquadFilter(), growl = ac.createWaveShaper(), level = ac.createGain();
      const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) curve[i] = Math.tanh(2.6 * (i / 512 - 1)); growl.curve = curve;
      tone.type = 'lowpass'; tone.Q.value = 1.5;
      tone.frequency.setValueAtTime(160, t); tone.frequency.exponentialRampToValueAtTime(2200, t + 0.45); tone.frequency.setValueAtTime(2200, end - 0.5); tone.frequency.exponentialRampToValueAtTime(220, end);
      env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.5, t + 0.12); env.gain.linearRampToValueAtTime(1, t + 0.5); env.gain.setValueAtTime(1, end - 0.35); env.gain.exponentialRampToValueAtTime(0.0001, end);
      for (const [type, hz, vol, det] of [['sine', 36.7, 0.2, 0], ['sawtooth', 73.4, 0.24, -8], ['sawtooth', 73.4, 0.24, 7], ['sawtooth', 110, 0.26, 3], ['sawtooth', 146.8, 0.24, -4], ['sawtooth', 220, 0.14, 5]]) {
        const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.detune.value = det; g.gain.value = vol;
        o.frequency.setValueAtTime(hz * 0.9, t); o.frequency.exponentialRampToValueAtTime(hz, t + 0.4); o.frequency.setValueAtTime(hz, end - 0.45); o.frequency.exponentialRampToValueAtTime(hz * 0.93, end);   // (it swells up to its note, and sags off it)
        o.connect(g).connect(env); o.start(t); o.stop(end + 0.02);
      }
      const src = ac.createBufferSource(), nf = ac.createBiquadFilter(), ng = ac.createGain();   // the air in the pipe
      src.buffer = noise; src.loop = true; nf.type = 'bandpass'; nf.frequency.value = 420; nf.Q.value = 0.8; ng.gain.value = 0.1;
      src.connect(nf).connect(ng).connect(env); src.start(t); src.stop(end + 0.02);
      env.connect(growl).connect(tone); tone.connect(level).connect(master); level.gain.value = 0.62;
      for (const [late, vol, hz] of [[0.55, 0.32, 1000], [1.15, 0.19, 650], [1.9, 0.11, 420]]) {
        const d = ac.createDelay(2), f = ac.createBiquadFilter(), g = ac.createGain(); d.delayTime.value = late; f.type = 'lowpass'; f.frequency.value = hz; g.gain.value = vol;
        tone.connect(d).connect(f).connect(g).connect(master);
      }
    },
    // Your own carrier arrives: the answer to that foghorn, in the same key but brighter. A rising synth horn: D, then the A above it.
    ourHorn() {
      if (!ready()) return;
      const t = ac.currentTime, growl = ac.createWaveShaper(), sum = ac.createGain(), level = ac.createGain();
      const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) curve[i] = Math.tanh(1.7 * (i / 512 - 1)); growl.curve = curve;
      const D = [[73.4, 0.2], [146.8, 0.26], [220, 0.14], [293.7, 0.16]], A = [[110, 0.2], [220, 0.26], [329.6, 0.15], [440, 0.18]], bright = 3600, bend = 0.97;
      for (const [at, len, tones] of [[0, 0.62, D], [0.6, 2.0, A]]) {
        const s = t + at, end = s + len, env = ac.createGain(), tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.Q.value = 2;
        tone.frequency.setValueAtTime(300, s); tone.frequency.exponentialRampToValueAtTime(bright, s + Math.min(0.3, len / 2)); tone.frequency.exponentialRampToValueAtTime(bright * 0.45, end);
        env.gain.setValueAtTime(0.0001, t); env.gain.setValueAtTime(0.0001, s); env.gain.exponentialRampToValueAtTime(1, s + 0.05); env.gain.setValueAtTime(1, end - Math.min(0.3, len / 3)); env.gain.exponentialRampToValueAtTime(0.0001, end);
        for (const [hz, vol] of tones) for (const det of [-9, 8]) {
          const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.detune.value = det; g.gain.value = vol * 0.6;
          o.frequency.setValueAtTime(hz * bend, t); o.frequency.setValueAtTime(hz * bend, s); o.frequency.exponentialRampToValueAtTime(hz, s + 0.14); o.connect(g).connect(env); o.start(s); o.stop(end + 0.02);
        }
        env.connect(tone).connect(sum);
      }
      sum.connect(growl).connect(level).connect(master); level.gain.value = 1.45;
      for (const [late, vol, hz] of [[0.45, 0.26, 1800], [0.9, 0.15, 1200], [1.45, 0.08, 800]]) {
        const d = ac.createDelay(2), f = ac.createBiquadFilter(), g = ac.createGain(); d.delayTime.value = late; f.type = 'lowpass'; f.frequency.value = hz; g.gain.value = vol; growl.connect(d).connect(f).connect(g).connect(master);
      }
    },
    // The hailing screen opens (two rising blips) or closes (two falling ones).
    hail(on = true) {
      if (!ready()) return;
      const t = ac.currentTime;
      (on ? [520, 780, 1040] : [780, 520]).forEach((hz, i) => {
        const o = ac.createOscillator(), g = ac.createGain(), s = t + i * 0.09;
        o.type = 'square'; o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, t); g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.14, s + 0.01); g.gain.exponentialRampToValueAtTime(0.001, s + 0.085);
        o.connect(g).connect(master); o.start(t); o.stop(s + 0.1);
      });
    },
    // The Precentor steals the music (run/bossTricks.js): the whole song seems to slide down a drain, like a record being stopped.
    steal() {
      if (!ready()) return;
      const t = ac.currentTime, f = ac.createBiquadFilter(), g = ac.createGain();
      f.type = 'lowpass'; f.frequency.setValueAtTime(3500, t); f.frequency.exponentialRampToValueAtTime(140, t + 1.1);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      for (const hz of [220, 277, 330, 440]) {
        const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz / 7, t + 1.1);
        o.connect(f); o.start(t); o.stop(t + 1.22);
      }
      f.connect(g).connect(master);
    },
    // The Maestoso's volley (run/bossTricks.js): 0 = its guns lock (a clank), 1..3 = the count, each drum higher and louder, 4 = every gun at once.
    volley(step = 0) {
      if (!ready()) return;
      const t = ac.currentTime, boom = step === 4;
      const drum = (f0, f1, vol, len) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.7);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + len);
        o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
      };
      const hiss = (freq, vol, len) => {
        const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
        src.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(120, t + len);
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
        src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + len + 0.02);
      };
      if (boom) { drum(120, 28, 0.95, 0.9); hiss(5000, 0.6, 0.7); }
      else if (step === 0) { drum(520, 260, 0.25, 0.12); hiss(6000, 0.3, 0.08); }
      else { drum(150 + 45 * step, 80 + 25 * step, 0.55 + 0.1 * step, 0.28); hiss(3000, 0.18, 0.06); }
    },
    // A carrier's big gun: a deep electric thump that sinks away. c = how loud, 0..1
    bigGun(c = 1) {
      if (!ready()) return;
      const t = ac.currentTime, f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.Q.value = 4;
      f.frequency.setValueAtTime(2200, t); f.frequency.exponentialRampToValueAtTime(140, t + 0.4);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * c, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      f.connect(g).connect(master);
      for (const [type, f0, f1, vol] of [['sawtooth', 320, 48, 0.6], ['sine', 130, 36, 1.3]]) {
        const o = ac.createOscillator(), og = ac.createGain(); o.type = type; og.gain.value = vol;
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.35); o.connect(og).connect(f); o.start(t); o.stop(t + 0.62);
      }
    },
    // A title slams in: a drum hit and a low brass chord cut short, then its echoes, each softer and duller. `step` 0, 1, 2 climbs to the last, longest one.
    slam(step = 0) {
      if (!ready()) return;
      const t = ac.currentTime, root = [73.4, 87.3, 110][step] || 73.4, last = step === 2;
      for (let n = 0; n < 5; n++) {
        const s = t + n * 0.27, vol = Math.pow(0.42, n), len = last ? 0.42 : 0.24;
        const tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 3600 * Math.pow(0.6, n); tone.connect(master);
        const o = ac.createOscillator(), og = ac.createGain();   // the drum
        o.frequency.setValueAtTime(150, s); o.frequency.exponentialRampToValueAtTime(38, s + 0.22);
        og.gain.setValueAtTime(0.0001, t); og.gain.setValueAtTime(0.0001, s); og.gain.exponentialRampToValueAtTime(0.8 * vol, s + 0.006); og.gain.exponentialRampToValueAtTime(0.001, s + 0.3);
        o.connect(og).connect(tone); o.start(t); o.stop(s + 0.32);
        const src = ac.createBufferSource(), ng = ac.createGain();
        src.buffer = noise; ng.gain.setValueAtTime(0.45 * vol, s); ng.gain.exponentialRampToValueAtTime(0.001, s + 0.12);
        src.connect(ng).connect(tone); src.start(s); src.stop(s + 0.13);
        const cg = ac.createGain();                              // the brass: root, fifth, octave, minor tenth
        cg.gain.setValueAtTime(0.0001, t); cg.gain.setValueAtTime(0.0001, s); cg.gain.exponentialRampToValueAtTime(0.13 * vol, s + 0.012); cg.gain.setValueAtTime(0.13 * vol, s + len * 0.5); cg.gain.exponentialRampToValueAtTime(0.0008, s + len);
        for (const [mul, det] of [[1, -7], [1, 7], [1.5, 0], [2, -5], [2, 5], [2.4, 0]]) { const b = ac.createOscillator(); b.type = 'sawtooth'; b.frequency.value = root * mul; b.detune.value = det; b.connect(cg); b.start(t); b.stop(s + len + 0.02); }
        cg.connect(tone);
      }
    },
    // Rumbling boom: filtered noise fading out.
    explosion() {
      if (!ready()) return;
      const t = ac.currentTime;
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = noise;
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1800, t);
      f.frequency.exponentialRampToValueAtTime(120, t + 0.9);
      g.gain.setValueAtTime(1.0, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
      src.connect(f).connect(g).connect(master);
      src.start(t); src.stop(t + 1.0);
    },
    // Enemy cannon: a lower, softer "pew". `closeness` 0..1 (louder when the enemy is near).
    enemyLaser(closeness = 1) {
      if (!ready() || closeness <= 0.02) return;
      if (!room('enemyLaser', 3)) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
      o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 2500;
      o.frequency.setValueAtTime(900, t);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.18);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.28 * closeness, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(f).connect(g).connect(master);
      o.start(t); o.stop(t + 0.22);
    },
    // A Pulsar Choir pilot's shot (factions, phase 5a): a short sung "ah", `semi` semitones above A3, so a Choir group firing in
    // its round plays a melody. Two detuned triangles a fifth apart with a little vibrato, then the usual low pew under it.
    choirNote(closeness = 1, semi = 0) {
      if (!ready() || closeness <= 0.02) return;
      if (!room('choirNote', 4)) return;
      const t = ac.currentTime, f0 = 220 * Math.pow(2, semi / 12);
      const g = ac.createGain(), flt = ac.createBiquadFilter(), lfo = ac.createOscillator(), lg = ac.createGain();
      flt.type = 'bandpass'; flt.frequency.value = 900; flt.Q.value = 0.8;
      lfo.frequency.value = 5.5; lg.gain.value = f0 * 0.012; lfo.connect(lg);
      for (const [mul, det] of [[1, -6], [1, 6], [1.5, 0]]) {
        const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = f0 * mul; o.detune.value = det; lg.connect(o.frequency);
        o.connect(flt); o.start(t); o.stop(t + 0.5);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22 * closeness, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      flt.connect(g).connect(master);
      lfo.start(t); lfo.stop(t + 0.5);
      this.enemyLaser(closeness * 0.5);
    },
    // You were hit and the shields held: an electric zap.
    shieldHit() {
      if (!ready()) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1500, t);
      o.frequency.exponentialRampToValueAtTime(380, t + 0.25);
      lfo.frequency.value = 55; lg.gain.value = 300; lfo.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0.4, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.32); lfo.start(t); lfo.stop(t + 0.32);
    },
    // You were hit on the hull: a heavy crunch (low thump plus noise) and a warning beep.
    hullHit() {
      if (!ready()) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(130, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.3);
      g.gain.setValueAtTime(0.7, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.37);
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), ng = ac.createGain();
      src.buffer = noise; f.type = 'lowpass'; f.frequency.value = 1400;
      ng.gain.setValueAtTime(0.7, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      src.connect(f).connect(ng).connect(master);
      src.start(t); src.stop(t + 0.32);
      const b = ac.createOscillator(), bg = ac.createGain();
      b.type = 'square'; b.frequency.value = 1000;
      bg.gain.setValueAtTime(0.0001, t + 0.05); bg.gain.exponentialRampToValueAtTime(0.15, t + 0.06);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      b.connect(bg).connect(master); b.start(t + 0.05); b.stop(t + 0.22);
    },
    // Shields just failed: a falling "power down" sweep.
    shieldDown() {
      if (!ready()) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(900, t);
      o.frequency.exponentialRampToValueAtTime(70, t + 0.6);
      g.gain.setValueAtTime(0.3, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.7);
    },
    // Crashing into rock: a deep thud and a grinding crunch. `k` 0..1 = how hard.
    crash(k = 1) {
      if (!ready()) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(28, t + 0.45);
      g.gain.setValueAtTime(0.9 * k, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.52);
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), ng = ac.createGain();
      src.buffer = noise; f.type = 'lowpass';
      f.frequency.setValueAtTime(2200, t);
      f.frequency.exponentialRampToValueAtTime(200, t + 0.5);
      ng.gain.setValueAtTime(0.9 * k, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      src.connect(f).connect(ng).connect(master);
      src.start(t, Math.random() * 0.4); src.stop(t + 0.6);
    },
    // Quiet little "tck" when a bolt splats on a rock. `vol` 0..1 (fainter when far away).
    rockHit(vol = 1) {
      if (!ready() || vol <= 0.03) return;
      if (!room('rockHit', 2)) return;
      const t = ac.currentTime;
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = noise; f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 0.8;
      g.gain.setValueAtTime(0.18 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(f).connect(g).connect(master);
      src.start(t, Math.random() * 0.5); src.stop(t + 0.1);
    },
  };

  // --- Pre-rendered sound effects -------------------------------------------------------------------------------
  // Every sound above is built live from oscillators and filters whose pitch sweeps sample by sample. That is
  // costly for the sound thread: 4 rhythm shots a second took a quarter of a PC core (30 s of sound rendered in
  // 7.6 s), and on the Quest that pushed the sound thread past its time, so the music crackled and distorted.
  // So the first time a sound plays, it plays live and is also rendered once into a buffer in the background;
  // from then on it is a single buffer playback (about 20x cheaper) that sounds the same.
  // Volume-like arguments (closeness, vol, k) become the playback gain; the laser keeps its slight pitch wobble.
  const bakes = {};   // key -> AudioBuffer, or 'pending' while it renders
  function bake(key, secs, run) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC || !CONFIG.audio.prerender) return;
    const sr = ac.sampleRate, off = new OAC(1, Math.ceil(sr * secs), sr);
    const offNoise = off.createBuffer(1, noise.length, sr);
    offNoise.getChannelData(0).set(noise.getChannelData(0));
    const keep = [ac, master, noise];
    ac = off; master = off.destination; noise = offNoise; baking = true;
    try { run(); } catch (e) { bakes[key] = 'failed'; return; } finally { [ac, master, noise] = keep; baking = false; }
    bakes[key] = 'pending';
    off.startRendering().then((buf) => { bakes[key] = buf; }).catch(() => { bakes[key] = 'failed'; });
  }
  // name: [length (s), key(args), gain(args), unit args for the bake, cap [kind, max per 100 ms], quietest gain]
  const PRE = {
    heavyLaser: [0.6, (g = 'good') => 'heavy:' + g, () => 1, (g = 'good') => [g]],
    chord: [0.8, (n = 3) => 'chord:' + n, () => 1, (n = 3) => [n]],
    drop: [1.4, () => 'drop', () => 1, () => []],
    laser: [0.25, () => 'laser', () => 1, () => []],
    misfire: [0.2, () => 'misfire', () => 1, () => []],
    hit: [0.15, () => 'hit', () => 1, () => [], ['hit', 2]],
    drift: [0.65, (on) => 'drift:' + !!on, () => 1, (on) => [on]],
    select: [0.2, () => 'select', () => 1, () => []],
    explosion: [1.05, () => 'explosion', () => 1, () => []],
    jumpIn: [1.9, () => 'jumpIn', (k = 1) => k, () => [1], undefined, 0.02],
    foghorn: [4.8, () => 'foghorn', () => 1, () => []],
    ourHorn: [4.4, () => 'ourHorn', () => 1, () => []],
    hail: [0.4, (on = true) => 'hail:' + on, () => 1, (on = true) => [on]],
    steal: [1.3, () => 'steal', () => 1, () => []],
    volley: [1.0, (i = 0) => 'volley:' + i, () => 1, (i = 0) => [i]],
    bigGun: [0.7, () => 'bigGun', (c = 1) => c, () => [1], ['bigGun', 4], 0.02],
    slam: [1.9, (i = 0) => 'slam:' + i, () => 1, (i = 0) => [i]],
    enemyLaser: [0.25, () => 'enemyLaser', (c = 1) => c, () => [1], ['enemyLaser', 3], 0.02],
    choirNote: [0.55, (c, semi = 0) => 'choir:' + semi, (c = 1) => c, (c, semi = 0) => [1, semi], ['choirNote', 4], 0.02],
    shieldHit: [0.35, () => 'shieldHit', () => 1, () => []],
    hullHit: [0.4, () => 'hullHit', () => 1, () => []],
    shieldDown: [0.75, () => 'shieldDown', () => 1, () => []],
    glassCrack: [0.4, () => 'glassCrack', () => 1, () => []],
    glassBreak: [1.45, () => 'glassBreak', () => 1, () => []],
    crash: [0.65, () => 'crash', (k = 1) => k, () => [1]],
    rockHit: [0.12, () => 'rockHit', (v = 1) => v, () => [1], ['rockHit', 2], 0.03],
  };
  const live = {};
  // Record every sound effect as soon as sound starts (the lobby), so in a match none of them is built live.
  // (Choir notes depend on the melody; those are recorded the first time each pitch plays.)
  function prebake() {
    const calls = [['chord', 3], ['chord', 4], ['chord', 5], ['chord', 6], ['slam', 0], ['slam', 1], ['slam', 2], ['volley', 0], ['volley', 1], ['volley', 2], ['volley', 3], ['volley', 4], ['hail', true], ['hail', false], ['heavyLaser', 'perfect'], ['heavyLaser', 'good'], ['heavyLaser', 'fair'], ['drift', true], ['drift', false]];
    for (const name of Object.keys(PRE)) if (!['chord', 'heavyLaser', 'drift', 'choirNote', 'slam', 'volley', 'hail'].includes(name)) calls.push([name]);
    for (const [name, ...args] of calls) {
      const [secs, keyOf, , unitArgs] = PRE[name], key = keyOf(...args);
      if (!bakes[key]) bake(key, secs, () => live[name](...unitArgs(...args)));
    }
  }
  for (const [name, [secs, keyOf, gainOf, unitArgs, cap, minGain]] of Object.entries(PRE)) {
    const live1 = live[name] = api[name].bind(api);
    api[name] = (...args) => {
      if (baking) return live1(...args);   // a sound inside another one's bake (the choir note's pew)
      if (!ready()) return;
      const gain = gainOf(...args);
      if (minGain !== undefined && gain <= minGain) return;
      if (cap && !room(cap[0], cap[1])) return;
      const key = keyOf(...args), buf = bakes[key];
      if (buf && typeof buf === 'object') {
        const src = ac.createBufferSource(); src.buffer = buf;
        if (name === 'laser') src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.08;
        const out = placed(master);
        if (gain !== 1) { const g = ac.createGain(); g.gain.value = gain; src.connect(g).connect(out); } else src.connect(out);
        src.start(); return;
      }
      roomChecked = true;
      try { live1(...args); } finally { roomChecked = false; }
      if (!buf) bake(key, secs, () => live1(...unitArgs(...args)));
    };
  }
  api.prerendered = () => Object.keys(bakes).filter((k) => typeof bakes[k] === 'object');
  return api;
}
