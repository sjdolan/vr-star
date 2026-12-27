// ---------------------------------------------------------------------------
// radio.js - plays the radio voices (voices.js): story pages, distress calls, and the messages you get in a fight.
//
//   ctx.radio.say(voice, text, { shift, volume })  speak a line now, instead of whatever was being said; returns how many seconds it takes
//   ctx.radio.prepare(voice, text)                 record it already, so that it starts without a delay
//   ctx.radio.stop()                               silence
// The event 'radio' { speaker, text, color, voice, seconds } (shown by ship/hud.js) is spoken too, and the music dips under it.
// Each line is recorded once, away from the live sound (OfflineAudioContext), and then only played back: a Quest's sound thread is too
// slow to build voices during a battle. With the sound off everything still works, silently.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { VOICES, speaker } from './voices.js';

const RATE = 24000, LEAD = 0.18, KEEP = 40;   // recording quality (it is a small speaker), seconds of crackle before the voice, lines kept
// Pilots who share a voice each have a pitch of their own, always the same for the same name (semitones)
const PITCH = [0, 3, -3, 5, -5, 2, -2];
const pitchOf = (name) => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PITCH[h % PITCH.length]; };

export function createRadio(ctx, audio) {
  const C = CONFIG.radio, tapes = new Map(), OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  let now = null, turn = 0;   // now = { src, g } being heard

  function tape(voice, text, shift) {   // -> a promise of the recording (null: it could not be made)
    const key = `${voice}|${shift}|${text}`;
    let t = tapes.get(key);
    if (t) { tapes.delete(key); tapes.set(key, t); return t; }   // (the oldest go first)
    t = Promise.resolve().then(() => {
      const ac = new OAC(1, Math.ceil(RATE * (VOICES[voice].secs(text) + LEAD + 0.6)), RATE);
      VOICES[voice].say(ac, speaker(ac, ac.destination, 0), text, LEAD, shift);
      return ac.startRendering();
    }).catch((e) => { console.warn('no radio voice', e); return null; });
    tapes.set(key, t);
    if (tapes.size > KEEP) tapes.delete(tapes.keys().next().value);
    return t;
  }
  const live = () => { const r = audio.rig && audio.rig(); return OAC && r && r.ac.state === 'running' ? r : null; };

  const radio = {
    get speaking() { return !!now; },
    prepare(voice, text, shift = 0) { if (live()) tape(voice, text, shift); },
    say(voice, text, { shift = 0, volume = C.volume } = {}) {
      radio.stop();
      const secs = LEAD + VOICES[voice].secs(text), mine = turn;
      if (live()) tape(voice, text, shift).then((buffer) => {
        const rig = live();
        if (!buffer || !rig || mine !== turn) return;   // (somebody else is speaking by now)
        const src = rig.ac.createBufferSource(), g = rig.ac.createGain(); src.buffer = buffer; g.gain.value = volume;
        src.connect(g); g.connect(rig.master); src.start();
        now = { src, g }; src.onended = () => { g.disconnect(); if (now && now.src === src) now = null; };
      });
      return secs;
    },
    stop() {
      turn++;
      const rig = live(); if (!now) return;
      if (rig) { now.g.gain.setTargetAtTime(0, rig.ac.currentTime, 0.02); now.src.stop(rig.ac.currentTime + 0.12); } else now.src.stop();
      now = null;
    },
  };
  // one beat of a tired old reactor (the derelict: run/events.js)
  radio.thump = (loud = 1) => {
    const rig = live(); if (!rig) return;
    const { ac } = rig, t = ac.currentTime + 0.02, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * loud, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.35);
    o.connect(g); g.connect(rig.master); o.start(t); o.stop(t + 0.4); o.onended = () => g.disconnect();
  };
  ctx.entities.on('radio', (e) => {
    const secs = radio.say(e.voice || 'ace', e.text, { shift: pitchOf(e.speaker), volume: C.fightVolume });
    if (ctx.rhythm && ctx.rhythm.duck) ctx.rhythm.duck(secs, C.duck);
  });
  ctx.entities.on('menuOpen', () => radio.stop());
  ctx.radio = radio;
  return radio;
}
