// ---------------------------------------------------------------------------
// music.js - original procedural synthwave for rhythm mode (WebAudio, no sound files).
//
// The instruments live here; the tracks (chords, patterns, melodies, BPM) are in tracks.js. Every
// track gets a four-on-the-floor kick (so every beat you must shoot on is plainly audible) and a
// gated-reverb snare on 2 and 4; the track adds hats, bass, pads, arpeggios, a lead and fills.
//
// Timing: step s (a sixteenth note) plays at t0 + s * spb / 4 on the AudioContext clock, and the
// game's beat clock (rhythm.js) is the same t0 / spb, so the two can never drift apart.
// A timer schedules notes a short way ahead, so a slow frame cannot make the music stutter.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createMuffle } from '../muffle.js';
import { TRACKS } from './tracks.js';
import { createFactionVoices, FACTION_VOICES } from './factionVoices.js';
import { createFolkVoices, FOLK_VOICES } from './folkVoices.js';
import { drain } from '../steps.js';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createMusic({ ac, master, noise }) {
  // (ac, noise and the send buses below are swapped for an offline context while a voice is pre-rendered: see voice())
  const R = CONFIG.rhythm;
  let track = TRACKS[0], spb = 60 / track.bpm, sixteenth = spb / 4; // (set again by start)
  let asked = null, barStep = null;   // the combo step (0 to 3; null = the song in full): the one asked for, and the one this bar plays

  // --- Mix: everything goes to `bus` (the kick: `beat`), then `mix`, a gentle compressor, then the game's master volume ---
  // The kick has its own way there (`beat`): when the canopy is damaged everything else is muffled, but the beat stays clear.
  let bus = ac.createGain(), beat = ac.createGain();
  const mix = ac.createGain(); mix.gain.value = 0;
  const muffle = createMuffle(ac); bus.connect(muffle.input); muffle.output.connect(mix); beat.connect(mix);
  let heart = false;   // the canopy is gone: the kick is a heartbeat, and nothing else is heard
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -20; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.2;
  // Next door (the hangar: deck/flightDeck.js): all of it comes through a wall. What is left is dull, but the kick keeps more of itself. Only in the way while it is used.
  let wall = null, walled = false;
  function setWall(on) {
    if (on === walled) return; walled = on;
    if (!wall) {
      const W = CONFIG.deck.music, lp = (hz, q) => { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hz; f.Q.value = q; return f; };
      const a = lp(W.hz, -5.3), b = lp(W.hz, 2.3), k = lp(W.beatHz, 0), body = ac.createBiquadFilter(), g = ac.createGain();
      body.type = 'peaking'; body.frequency.value = W.bodyHz; body.Q.value = 0.9; body.gain.value = W.bodyDb; g.gain.value = W.beat;
      a.connect(b).connect(mix); k.connect(body).connect(g).connect(mix); wall = { rest: a, beat: k };
    }
    muffle.output.disconnect(); beat.disconnect();
    muffle.output.connect(on ? wall.rest : mix); beat.connect(on ? wall.beat : mix);
  }
  const dip = ac.createGain();   // (dipped under a voice on the radio: duck())
  mix.connect(comp); comp.connect(dip); dip.connect(master);

  // Reverb: a synthetic room (decaying noise). Convolution is the heaviest thing on the audio
  // thread, so the tails are kept short: 1.6 s for the room, 0.4 s for the gated snare (its gate
  // closes after 0.3 s anyway). Longer tails made the music crackle and drag on a busy PC.
  const makeIR = (sec) => {
    const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6);
    }
    return b;
  };
  const reverb = ac.createConvolver(); reverb.buffer = makeIR(1.6);
  const reverbOut = ac.createGain(); reverbOut.gain.value = 0.5;
  reverb.connect(reverbOut); reverbOut.connect(bus);
  let reverbIn = ac.createGain(); reverbIn.gain.value = 1; reverbIn.connect(reverb);
  // Gated reverb for the snare: the tail is chopped off after a moment (that 80s sound).
  let gate = ac.createGain(); gate.gain.value = 0;
  const gateVerb = ac.createConvolver(); gateVerb.buffer = makeIR(0.4);
  gate.connect(gateVerb); gateVerb.connect(bus);
  // Dotted-eighth echo for the arpeggio.
  let echo = ac.createDelay(2); echo.delayTime.value = sixteenth * 3;
  const echoFb = ac.createGain(); echoFb.gain.value = 0.4;
  const echoTone = ac.createBiquadFilter(); echoTone.type = 'lowpass'; echoTone.frequency.value = 2600;
  echo.connect(echoTone); echoTone.connect(echoFb); echoFb.connect(echo);
  const echoOut = ac.createGain(); echoOut.gain.value = 0.55;
  echoTone.connect(echoOut); echoOut.connect(bus); echoOut.connect(reverbIn);
  // Pads sit in their own bus so the kick can "duck" them (the pumping feel).
  let padBus = ac.createGain(); padBus.gain.value = 1; padBus.connect(bus); padBus.connect(reverbIn);

  // A short-lived envelope ADDED onto a long-lived level (the pads' ducking, the snare's reverb gate): a ConstantSource
  // that plays the shape once and is thrown away. These used to be scheduled on the bus gains themselves, every beat,
  // for the whole match (a list of automation events on one node that the browser may keep growing); the music
  // started to crackle after a few loops on the Quest.
  // pts: [time, value] pairs, the first is a jump, the rest linear ramps.
  function envelope(param, t, pts) {
    const c = ac.createConstantSource();
    c.offset.setValueAtTime(pts[0][1], pts[0][0]);
    for (let i = 1; i < pts.length; i++) c.offset.linearRampToValueAtTime(pts[i][1], pts[i][0]);
    c.connect(param);
    c.start(t); c.stop(pts[pts.length - 1][0] + 0.01);
  }

  // --- Instruments (each creates short-lived nodes) ---
  function kick(t, accent) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 1.0 : 0.8, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    o.connect(g); g.connect(beat);
    o.start(t); o.stop(t + 0.36);
  }
  // The heartbeat: "lub" exactly on the beat, a softer "dub" just after it. Low and round, felt more than heard, with enough
  // overtone in the lub to come through on the headset's small speakers.
  function heartbeat(t, accent) {
    for (const [at, hz, vol, len] of [[0, 62, accent ? 1.25 : 1.1, 0.2], [0.23, 74, 0.6, 0.15]]) {
      const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(hz * 1.9, t + at); o.frequency.exponentialRampToValueAtTime(hz, t + at + 0.05);
      f.type = 'lowpass'; f.frequency.value = 320;
      g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(vol, t + at + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + at + len);
      o.connect(f); f.connect(g); g.connect(beat);
      o.start(t + at); o.stop(t + at + len + 0.02);
    }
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

  function hatX(t, vol, open) {
    if (!open) return hat(t, vol);
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    n.buffer = noise; f.type = 'highpass'; f.frequency.value = 6500;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    n.connect(f); f.connect(g); g.connect(bus);
    n.start(t, Math.random() * 0.5); n.stop(t + 0.18);
  }
  // A brighter, snappier bass for the faster tracks.
  function bassX(t, midi, len, bright) {
    if (!bright) return bass(t, midi, len);
    const f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = 'lowpass'; f.Q.value = 7;
    f.frequency.setValueAtTime(1600, t); f.frequency.exponentialRampToValueAtTime(260, t + Math.max(0.06, len * 0.8));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.42, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    f.connect(g); g.connect(bus);
    for (const [det, vol] of [[-7, 0.55], [7, 0.55]]) {
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = 'sawtooth'; o.frequency.value = mtof(midi); o.detune.value = det; og.gain.value = vol;
      o.connect(og); og.connect(f); o.start(t); o.stop(t + len + 0.02);
    }
  }
  // Arpeggio voices: 'saw' (the original), 'pluck' (short and bright), 'bell' (glassy FM-ish ring).
  function arpX(t, midi, vol, voice) {
    if (!voice || voice === 'saw') return arp(t, midi, vol);
    if (voice === 'pluck') {
      const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = mtof(midi);
      f.type = 'lowpass'; f.Q.value = 6;
      f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.09);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.8, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(f); f.connect(g); g.connect(bus); g.connect(echo);
      o.start(t); o.stop(t + 0.14);
      return;
    }
    // bell: a sine carrier whose pitch is wobbled by a sine at 3.5x (inharmonic shimmer that fades fast)
    const c = ac.createOscillator(), m = ac.createOscillator(), mg = ac.createGain(), g = ac.createGain();
    c.type = 'sine'; m.type = 'sine';
    c.frequency.value = mtof(midi); m.frequency.value = mtof(midi) * 3.5;
    mg.gain.setValueAtTime(mtof(midi) * 2.2, t); mg.gain.exponentialRampToValueAtTime(1, t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 1.3, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    m.connect(mg); mg.connect(c.frequency); c.connect(g);
    g.connect(bus); g.connect(echo); g.connect(reverbIn);
    c.start(t); m.start(t); c.stop(t + 1.15); m.stop(t + 1.15);
  }
  // Lead: two detuned saws with a slow vibrato and a soft attack, sent to the echo and the reverb.
  function lead(t, midi, len, vol) {
    const f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    f.type = 'lowpass'; f.Q.value = 2; f.frequency.setValueAtTime(1400, t); f.frequency.linearRampToValueAtTime(2600, t + Math.min(len, 0.4));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.04);
    g.gain.setValueAtTime(vol, t + Math.max(0.05, len - 0.06));
    g.gain.linearRampToValueAtTime(0.0001, t + len + 0.12);
    lfo.frequency.value = 5.2; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(14, t + Math.min(len, 0.6));
    lfo.connect(lg);
    f.connect(g); g.connect(bus); g.connect(echo); g.connect(reverbIn);
    for (const det of [-6, 6]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(midi); o.detune.value = det;
      lg.connect(o.detune); o.connect(f); o.start(t); o.stop(t + len + 0.15);
    }
    lfo.start(t); lfo.stop(t + len + 0.15);
  }
  // Tom (for fills): a pitched sine that drops, through the gated reverb.
  function tom(t, midi) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(mtof(midi) * 1.6, t); o.frequency.exponentialRampToValueAtTime(mtof(midi), t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g); g.connect(bus); g.connect(gate); o.start(t); o.stop(t + 0.32);
  }

  // --- Pre-rendered voices ---
  // Every note used to be built live from oscillators and filters whose cutoff sweeps sample by sample. That kept
  // the sound thread close to its limit (on a PC the music alone rendered at only 1.3-3x real time), so on the Quest
  // any extra sound, such as constant firing, made it miss its deadline: crackle and distortion.
  // A track repeats the same notes over and over, so the first time a note plays it plays live and is also
  // rendered once into a buffer in the background; every later identical note is a single buffer playback into the
  // same send buses (reverb, echo, gate and the kick's pumping all stay live).
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const baked = new Map();
  let bakedBytes = 0;
  const ROLL = (n) => 52 - n * 2;            // the toms of the drum roll into the next song
  const BAKE_MAX_BYTES = 80e6;
  function voice(name, body, dests, secs) {
    const keyOf = (args) => name + '|' + args.map(String).join('|');
    const play = (t, ...args) => {
      const key = keyOf(args), b = baked.get(key);
      if (b && typeof b === 'object') {
        const src = ac.createBufferSource(); src.buffer = b;
        for (const d of dests(...args)) src.connect(d);
        src.start(t);
        return;
      }
      body(t, ...args);   // not recorded yet (or recording failed): play it live
      if (!b) bake(key, args);
    };
    // Record a note without playing it (used ahead of time by prepare()).
    play.bake = (...args) => { const key = keyOf(args); if (!baked.has(key)) bake(key, args); };
    function bake(key, args) {
      if (!OAC || !CONFIG.audio.prerender || bakedBytes > BAKE_MAX_BYTES) return;
      const keep = [ac, noise, bus, beat, padBus, echo, reverbIn, gate];
      try {
        const off = new OAC(1, Math.ceil(ac.sampleRate * secs(...args)), ac.sampleRate);
        const nb = off.createBuffer(1, noise.length, ac.sampleRate); nb.getChannelData(0).set(noise.getChannelData(0));
        // every send points at the one offline output: a node connected twice to the same place counts once,
        // so the buffer holds the voice's signal exactly once, ready to be sent to each real bus at playback
        ac = off; noise = nb; bus = beat = padBus = echo = reverbIn = gate = off.destination;
        body(0, ...args);
        baked.set(key, 'pending');
        off.startRendering().then((buf) => { baked.set(key, buf); bakedBytes += buf.length * 4; }).catch(() => baked.set(key, 'failed'));
      } catch (e) { baked.set(key, 'failed'); } finally { [ac, noise, bus, beat, padBus, echo, reverbIn, gate] = keep; }
    }
    return play;
  }
  const V = {
    kick: voice('kick', kick, () => [beat], () => 0.37),
    heartbeat: voice('heartbeat', heartbeat, () => [beat], () => 0.41),
    snare: voice('snare', snare, () => [bus, gate], () => 0.26),
    hat: voice('hat', hatX, () => [bus], (vol, open) => (open ? 0.19 : 0.07)),
    bass: voice('bass', bassX, () => [bus], (midi, len) => len + 0.03),
    pad: voice('pad', pad, () => [padBus], (tones, len) => len + 1.31),
    arp: voice('arp', arpX, (midi, vol, voice) => (voice === 'bell' ? [bus, echo, reverbIn] : [bus, echo]), (midi, vol, voice) => (voice === 'bell' ? 1.16 : 0.23)),
    lead: voice('lead', lead, () => [bus, echo, reverbIn], (midi, len) => len + 0.16),
    tom: voice('tom', tom, () => [bus, gate], () => 0.33),
  };
  // The extra instruments (factionVoices.js, folkVoices.js), recorded and replayed the same way.
  const buses = { bus: () => bus, echo: () => echo, reverbIn: () => reverbIn };
  const env = () => ({ ac, noise, bus, echo, reverbIn }), played = { ...createFactionVoices(env), ...createFolkVoices(env) }, EXTRA = { ...FACTION_VOICES, ...FOLK_VOICES };
  for (const [name, F] of Object.entries(EXTRA)) V[name] = voice(name, played[name], () => F.dests.map((d) => buses[d]()), F.secs);

  // --- One sixteenth-note step: the kick and snare are always here; the track does the rest ---
  function schedule(step, t, VV = V) {
    const V = VV;
    if (!VV.dry && step % 16 === 0) barStep = asked;                    // parts join and leave on the bar line
    const combo = VV.dry ? VV.combo : barStep;
    const inBar = step % 16, bars = track.bars, bar = Math.floor(step / 16) % bars.length, loop = Math.floor(step / (16 * bars.length));
    if (inBar % 4 === 0) {                                           // every beat
      if (VV.dry || !heart) V.kick(t, inBar === 0);
      if (VV.dry || heart) V.heartbeat(t, inBar === 0);
      if (!VV.dry) envelope(padBus.gain, t, [[t, -0.65], [t + spb * 0.8, 0]]);    // pumping: the pads dip as the kick lands and swell back
    }
    if (inBar === 4 || inBar === 12) {                               // beats 2 and 4
      V.snare(t);
      if (!VV.dry) envelope(gate.gain, t, [[t, 0.9], [t + 0.26, 0.9], [t + 0.3, 0]]);
    }
    // A swung track plays its odd sixteenths late (0.33 = a jazz shuffle). The beat you fire on never moves.
    if (inBar % 2 && track.swing) t += track.swing * sixteenth;
    const onGrid = t;
    const I = {
      shift: (steps) => { t = onGrid + steps * sixteenth; },   // the notes after this land that much later (triplets, for a jig)
      hat: (vol, open) => V.hat(t, vol, !!open),
      bass: (midi, steps, bright) => V.bass(t, midi, steps * sixteenth, !!bright),
      pad: (tones, steps) => V.pad(t, tones.slice(0, 3), steps * sixteenth),
      arp: (midi, vol, voice) => V.arp(t, midi, vol, voice || 'saw'),
      lead: (midi, steps, vol) => V.lead(t, midi, steps * sixteenth, vol),
      tom: (midi) => { V.tom(t, midi); if (!VV.dry) envelope(gate.gain, t, [[t, 0.6], [t + 0.2, 0.6], [t + 0.24, 0]]); },
    };
    for (const [name, F] of Object.entries(EXTRA)) I[name] = (...args) => { if (F.len !== undefined) args[F.len] *= sixteenth; V[name](t, ...args); };
    track.play({ inBar, bar, loop, chord: bars[bar], track, combo }, I);
  }

  // Record every note a track will use before it starts (the launch fade covers it), so during play nothing
  // is built live. The tracks vary over 4 times round (breakdowns every 4th loop, melodies every 2nd), so walk 4.
  // The faction tracks' long choir, organ and brass notes take 10-35 MB a track, so once the store is part full the
  // other tracks' notes are dropped first: hitting BAKE_MAX_BYTES would leave the newest track playing live.
  const prepared = new Set();
  const prepare = (trk) => drain(prepareSteps(trk));
  function* prepareSteps(trk, also = false) {   // also: keep what is recorded (several songs for one battle)   // (a little at a time: loading.js)
    if (!OAC || !CONFIG.audio.prerender || prepared.has(trk)) return;
    if (!also && bakedBytes > BAKE_MAX_BYTES * 0.4) { baked.clear(); bakedBytes = 0; prepared.clear(); }
    prepared.add(trk);
    if (also) for (let n = 0; n <= 8; n++) V.tom.bake(ROLL(n));
    const keep = [track, sixteenth];
    const dry = { dry: true };
    for (const k of Object.keys(V)) dry[k] = (t, ...args) => V[k].bake(...args);
    const loops = trk.combo ? (trk.faction ? 8 : 5) : 4;   // (and again with every part the combo can add: the boss songs change over four times round)
    for (let step = 0; step < 16 * trk.bars.length * loops; step++) {
      track = trk; sixteenth = 60 / trk.bpm / 4; dry.combo = step >= 16 * trk.bars.length * 4 ? 3 : null;
      try { schedule(step, 0, dry); } catch (e) { return; /* live fallback */ } finally { [track, sixteenth] = keep; }
      yield;
    }
  }

  // --- Scheduler ---
  let t0 = 0, nextStep = 0, timer = null, next = null;   // next = { at, trk }: the song that takes over on that bar line
  function pump() {
    // Schedule 0.6 s ahead: a slow frame or a garbage-collection pause on the main thread then
    // cannot make notes arrive late (they would be skipped, and the music would stumble).
    const horizon = ac.currentTime + 0.6;
    while (t0 + nextStep * sixteenth < horizon) {
      const t = t0 + nextStep * sixteenth;
      if (next && t > next.at - 0.001) {   // the bar line where the next song takes over
        track = next.trk; spb = 60 / track.bpm; sixteenth = spb / 4; t0 = next.at; nextStep = 0; next = null;
        echo.delayTime.setValueAtTime(sixteenth * (track.echo || 3), t0); mix.gain.setTargetAtTime(R.musicVolume * (track.level || 1), t0, 0.1); continue;
      }
      const left = next ? Math.round((next.at - t) / sixteenth) : 99;
      if (left <= 8 && t > ac.currentTime - 0.03) { if (left <= 4 || left % 2 === 0) V.snare(t); V.tom(t, ROLL(8 - left)); }   // (a drum roll into it)
      if (t > ac.currentTime - 0.03) schedule(nextStep, t); // (after a long stall, skip what is already past)
      nextStep++;
    }
  }

  return {
    pump,   // (scripts/probe-music.mjs drives it by hand to render a track offline)
    prepare, prepareSteps,
    combo(step) { asked = step; },   // 0 to 3, or null for the song in full: from the next bar on (songs with `combo` in tracks.js; the others do not change)
    // The canopy (src/ship/canopyDamage.js): level 0..1 muffles everything but the beat; open = only the beat is left, as a heartbeat.
    canopy(level, open) { heart = open; muffle.set(level, open ? 0 : 1); },
    // A voice on the radio for `secs` seconds: the music steps back a little, and comes up again after it.
    duck(secs, level) { const t = ac.currentTime, g = dip.gain; g.cancelScheduledValues(t); g.setTargetAtTime(level, t, 0.06); g.setTargetAtTime(1, t + secs, 0.25); },
    recorded: () => [...baked.values()].filter((b) => b && typeof b === 'object').length,
    recordedBytes: () => bakedBytes,
    // Start `trk` (one of TRACKS) so that beat 0 lands exactly at AudioContext time `startTime`. nextDoor: as heard through a wall (let what played before fade out first).
    start(startTime, trk = TRACKS[0], nextDoor = false) {
      prepare(trk); setWall(nextDoor);
      track = trk; spb = 60 / track.bpm; sixteenth = spb / 4;
      echo.delayTime.setValueAtTime(sixteenth * (trk.echo || 3), ac.currentTime);
      t0 = startTime; nextStep = 0; next = null;
      mix.gain.cancelScheduledValues(ac.currentTime);
      mix.gain.setValueAtTime(mix.gain.value, ac.currentTime);
      mix.gain.linearRampToValueAtTime(R.musicVolume * (trk.level || 1) * (nextDoor ? CONFIG.deck.music.level : 1), ac.currentTime + (nextDoor ? 2 : 0.4));
      if (!timer) timer = setInterval(pump, 40);
      pump();
    },
    // Move what is still to come by so many seconds (+ = later); the notes of the next half second are already on their way.
    shift(secs) { t0 += secs; if (next) next.at += secs; },
    // Another song from audio time `at` on, a bar line of the one that plays now (at least 0.7 s ahead).
    follow(at, trk) { next = { at, trk }; },
    stop(fade = 0.8) {
      next = null;
      if (timer) { clearInterval(timer); timer = null; }
      const now = ac.currentTime;
      mix.gain.cancelScheduledValues(now);
      mix.gain.setValueAtTime(mix.gain.value, now);
      mix.gain.linearRampToValueAtTime(0, now + fade);
    },
  };
}
