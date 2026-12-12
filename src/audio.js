// ---------------------------------------------------------------------------
// audio.js - tiny synthesised sound effects (no sound files needed).
// Browsers only allow sound after the player has interacted with the page, so
// the audio context is created on the first click / key press / VR entry.
// ---------------------------------------------------------------------------
import { CONFIG } from './config.js';

export function createAudio() {
  let ac = null, master = null, noise = null;

  function start() {
    if (!CONFIG.audio.enabled) return;
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = CONFIG.audio.volume;
      master.connect(ac.destination);
      // One second of white noise, reused for explosions.
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  }
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, start);

  const ready = () => ac && ac.state === 'running';

  return {
    start,
    // "Pew": a quick falling-pitch zap.
    laser() {
      if (!ready()) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(1300 + Math.random() * 100, t);
      o.frequency.exponentialRampToValueAtTime(180, t + 0.14);
      g.gain.setValueAtTime(0.25, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.18);
    },
    // Small "tick" when a bolt hits a drone.
    hit() {
      if (!ready()) return;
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
  };
}
