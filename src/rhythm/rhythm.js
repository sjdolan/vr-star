// ---------------------------------------------------------------------------
// rhythm.js - rhythm mode: you (and the AI) can only fire on the beat of the music.
//
// ctx.rhythm = {
//   enabled     true while a sortie is using rhythm mode (the launch-screen switch)
//   takeShot()  lasers.js calls this each frame: null, or { damage, mult, grade, perfect, bar, extra, bolts, drop } for one heavy shot to fire now (extra = added by an upgrade;
//               bolts = how many with the POWER CHORD relic; drop = 0..1, the charge of THE DROP: a beam instead of bolts)
//   aiBeatReady(ship)  fighter.js: true once per beat (just after it lands) if this ship may fire
//   begin(on, track, tempo) / stop()  the launch screen starts / ends it (track: an index into TRACKS, or 'shuffle'; tempo 1.08 = 8% faster)
//   change(track, tempo)   another song from the next bar line on, with a drum roll into it. The beats go on being counted: beat 100 is followed by beat 101
//   nextDoor(on, fade)   every frame: a song of the campaign in the next room, dull but with its beat (the hangar: deck/flightDeck.js); roomClock() = its beat
//   listen(i)   the Patchbay's jukebox: play track i with no game behind it (null = stop); `listening` = the one playing, or null
//   track       the track playing now (name, bpm); each track sets its own BPM, so spb changes per sortie
// }
//
// How a shot works (strict, "Crypt of the NecroDancer" style): each trigger press is compared with the
// nearest beat. Inside the window it fires ONE heavy shot (PERFECT, GOOD or FAIR by how close it was: the closer, the harder it hits);
// outside it, the guns misfire and jam for half a beat; two misses in a row jam them for the rest of the bar. One shot per beat.
// All the numbers are in CONFIG.rhythm. The timing maths is in judge.js, the music in music.js.
// Beat indicator: a ring that closes on the crosshair, four bar pips, cockpit light strips that
// pulse, PERFECT / GOOD / FAIR / miss text, and a tick in the Quest controllers (and Xbox pad).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { judgePress, judgeAuto, judgeLoose, beatPhase, gradeOf, gradeMult, createJam, addMiss, addHit, extraShots, judgeHalves, createCombo, comboStep, comboHit, comboMiss } from './judge.js';
import { createMusic } from './music.js';
import { INK, SPEECH, inked } from '../ui/comic.js';
import { TRACKS } from './tracks.js';

// What each grade looks like: the text, and the closing ring's colour while a press now would earn it.
const GRADES = {
  perfect: { text: 'PERFECT!', color: '#ffd34a', ring: 0xffd34a },
  good: { text: 'GOOD', color: '#7dff6b', ring: 0x7dff6b },
  fair: { text: 'FAIR', color: '#c9d6e2', ring: 0xc9d6e2 },
};

export function createRhythm({ audio, reticle, glowMat, xrInput, desktopInput }) {
  const R = CONFIG.rhythm;
  let spb = 60 / R.bpm;
  let tempo = 1, jukebox = null, jukeboxOn = false;   // jukebox = the track asked for in the Patchbay
  let room = null, quietAt = 0, lastRoom = -1;       // room = the song next door { track, job, on, t0 }; quietAt = when the last one has faded out
  const faster = new Map();                          // sped-up copies of the tracks (kept: music.js records each track's notes once)
  let trackChoice = 'shuffle', track = TRACKS[0], lastShuffled = -1;

  // --- Settings the player can nudge (remembered) ---
  let latencyMs = R.latencyMs, timed = false;   // timed = it has been set on this device, not just the standard value
  try { const v = parseFloat(localStorage.getItem('vrstar.rhythmLatency')); if (Number.isFinite(v)) { latencyMs = v; timed = true; } } catch (e) { /* fine */ }

  // --- State ---
  let buzzLevel = R.beatBuzzLevel;   // BEAT VIBRATION: percent, 0 = off
  try { const v = localStorage.getItem('vrstar.beatBuzz'); if (v !== null && R.beatBuzzLevels.includes(+v)) buzzLevel = +v; } catch (e) { /* fine */ }
  const api = { enabled: false, started: false, get spb() { return spb; }, get track() { return track; }, tracks: TRACKS, get combo() { return combo.hits; }, get comboStep() { return api.started ? comboStep(combo, R.combo) : 0; }, get listening() { return jukebox; }, cfg: R, get latencyMs() { return latencyMs; }, get timed() { return timed; }, get buzzLabel() { return buzzLevel ? `${buzzLevel}%` : 'OFF'; } };
  let blind = false;                         // no ring, no pips and no ticks in your hands: only the cockpit lights keep the beat (blindfold)
  let muted = false;                         // the song is off, the beat goes on (mute)
  let turn = null, wanted = null;            // the change of song under way { at, beat, track }, and the one asked for
  let held = false, startAt = null;          // a duel holds the song until both players are there (hold / startSongAt)
  let pending = false, pendingFor = 0;       // asked to start, waiting for the audio clock to be running
  let ac = null, music = null;
  let t0 = 0, lastUsed = -1, lastLoose = -1, jam = createJam(), combo = createCombo(), shotNo = 0;   // (shotNo: numbers your shots, so that a hit can be traced to its shot)
  let perfectRow = 0;        // PERFECT shots in a row (Arpeggiator)
  let encore = 0;            // shots left that count as PERFECT (Encore)
  let chordRow = 0;          // PERFECT shots since your last miss (Power Chord): GOOD and FAIR shots neither add nor take away
  let charge = null;         // THE DROP: { from: the beat of the shot it began with, auto, level: 0..1, humming }
  const extras = [];         // extra shots still to come: { at: model time, shot }
  let wasFire = false, fireArmed = false, lastTickK = -1;
  let shot = null, glass = { level: 0, open: false };

  const rawNow = () => (ac ? ac.currentTime : performance.now() / 1000);
  // Model time: what the player is hearing / seeing right now (audio output delay and the latency setting removed).
  const outLat = () => (ac ? (ac.outputLatency || ac.baseLatency || 0) : 0);
  const modelNow = () => rawNow() - outLat() - latencyMs / 1000;

  // --- The beat indicator, drawn around the crosshair (children of the reticle so they follow its gimbal slide) ---
  const r = CONFIG.weapons.convergence * Math.tan(Math.PI / 180); // metres (at the crosshair distance) per degree of view: sizes below are in degrees
  const hud = new THREE.Group();
  hud.visible = false;
  reticle.object.add(hud);
  const mk = (color, opacity = 1) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending });
  const ringGeo = new THREE.RingGeometry(0.88, 1, 72);
  const closeMat = mk(0x35e0ff), shockMat = mk(0xffffff);
  const closing = new THREE.Mesh(ringGeo, closeMat), shock = new THREE.Mesh(ringGeo, shockMat);
  for (const m of [closing, shock]) { m.renderOrder = 1001; hud.add(m); }
  // four pips = the four beats of the bar (the one that just landed is lit)
  const pipGeo = new THREE.CircleGeometry(r * 0.32, 14);
  const STEP_COL = ['#ffd34a', '#ff7a59', '#ff5cf0'], stepOn = [0xffd34a, 0xff7a59, 0xff5cf0].map((c) => [c, 1]);   // the combo's three steps: dashes above the crosshair (the same drawing as the pips)
  const pipOff = [0x2a6a80, 0.5], pipOn = [0x9ff6ff, 1], pipHome = [0xff5cf0, 1], pipJam = [0xff3a2a, 0.9];   // (all four red: jammed for the rest of the bar)
  const pips = new THREE.Mesh(mergeGeometries([...[0, 1, 2, 3].map((i) => pipGeo.clone().translate((i - 1.5) * r * 1.1, -r * 3.3, 0)), ...[0, 1, 2].map((i) => pipGeo.clone().scale(1.7, 0.6, 1).translate((i - 1) * r * 1.3, r * 3.3, 0))]), mk(0xffffff));   // (one drawing for all seven: each has its colour in its corners)
  { const n = pips.geometry.attributes.position.count, was = []; pips.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); pips.material.vertexColors = true; pips.renderOrder = 1001; hud.add(pips);
    const col = new THREE.Color();
    pips.userData.paint = (i, look) => { if (was[i] === look) return; was[i] = look; col.setHex(look[0]); const at = pips.geometry.attributes.color, m = n / 7; for (let k = i * m; k < (i + 1) * m; k++) at.setXYZW(k, col.r, col.g, col.b, look[1]); at.needsUpdate = true; };
    for (let i = 0; i < 7; i++) pips.userData.paint(i, pipOff); }
  // Bass Drop bomb pip (only while you fly a bomber): a ring under the bar pips with a pink core that fills through the bar
  // (beat 1 -> 4) and burns bright for the bar-line shot; it flashes white when a bomb is dropped.
  const bombGroup = new THREE.Group(); bombGroup.position.set(0, -r * 5.6, 0); bombGroup.visible = false; hud.add(bombGroup);
  const bombRingMat = mk(0xff4fd8, 0.9), bombCoreMat = mk(0xff4fd8, 0.9);
  const bombRing = new THREE.Mesh(new THREE.RingGeometry(r * 0.62, r * 0.75, 28), bombRingMat), bombCore = new THREE.Mesh(new THREE.CircleGeometry(r * 0.56, 24), bombCoreMat);
  for (const m of [bombRing, bombCore]) { m.renderOrder = 1001; bombGroup.add(m); }
  let bombFlash = 0;
  // THE DROP's gauge (only while you charge): an arc that closes round the crosshair, white when it is full
  const DR = CONFIG.run.relics.drop, CH = CONFIG.run.relics.chord, DROP_COL = 0xff4fd8;
  const arcMat = mk(DROP_COL), arc = new THREE.Mesh(new THREE.RingGeometry(r * 2.15, r * 2.5, 60, 1, Math.PI / 2, -Math.PI * 2), arcMat);   // (from the top, clockwise)
  arcMat.side = THREE.DoubleSide; arcMat.forceSinglePass = true; arc.renderOrder = 1001; arc.visible = false; hud.add(arc);
  const bolts = () => (R.tricks.chord ? Math.min(CH.max, 2 + Math.floor(chordRow / CH.every)) : 2);
  function endCharge() { if (charge && charge.humming) audio.charge(0); charge = null; arc.visible = false; }
  // feedback text: a canvas on a plane under the pips
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
  const g2 = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const fbMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const fb = new THREE.Mesh(new THREE.PlaneGeometry(r * 18, r * 4.5), fbMat);
  fb.position.set(0, r * 6.5, 0); fb.renderOrder = 1002; hud.add(fb);
  let fbT = 0, fbDur = 0.8;
  function say(main, color, sub = '') {
    g2.clearRect(0, 0, 512, 128);   // comic lettering: inked, so it reads against a bright planet and an explosion alike
    g2.textAlign = 'center';
    if (main) { g2.save(); g2.translate(256, sub ? 46 : 62); g2.transform(1, -0.05, -0.1, 1, 0, 0); inked(g2, main, 0, 0, 84, color, color, 460); g2.restore(); }
    if (sub) {
      g2.font = `bold 32px ${SPEECH}`; g2.textBaseline = 'middle'; g2.lineJoin = 'round';
      g2.strokeStyle = INK; g2.lineWidth = 9; g2.strokeText(sub, 256, 108, 490); g2.fillStyle = '#ffffff'; g2.fillText(sub, 256, 108, 490);
    }
    tex.needsUpdate = true; fbT = fbDur;
  }

  // --- Cockpit light strips: pulse with the beat (warm orange normally) ---
  const baseGlow = glowMat.color.clone();
  const hot = new THREE.Color(0x35e0ff), hotBar = new THREE.Color(0xff3df0);
  const glowNow = new THREE.Color();

  // [ and ] nudge the latency setting by 10 ms (in game, rhythm mode only)
  window.addEventListener('keydown', (e) => {
    if (!api.enabled || e.repeat) return;
    if (e.code !== 'BracketLeft' && e.code !== 'BracketRight') return;
    api.setLatency(latencyMs + (e.code === 'BracketRight' ? 10 : -10));
    say(`SYNC ${latencyMs > 0 ? '+' : ''}${latencyMs} ms`, '#ffd34a', 'called EARLY? press [   LATE? press ]');
  });

  function tickHaptics(bar) {
    if (!R.haptics || !buzzLevel) return;
    const { quest: [q, qms], pad: [heavy, light, pms] } = bar ? R.barBuzz : R.beatBuzz, s = buzzLevel / 100;
    xrInput.pulse('right', q * s, qms); xrInput.pulse('left', q * s, qms);
    if (R.padRumble) desktopInput.rumble(heavy * s, light * s, pms);
  }

  // --- Easier pacing: swap CONFIG.rhythm.overrides into CONFIG while rhythm mode runs, restore afterwards ---
  const saved = [];
  function applyPace() {
    for (const [path, value] of Object.entries(R.overrides || {})) {
      const keys = path.split('.'), last = keys.pop();
      let o = CONFIG; for (const k of keys) o = o[k];
      saved.push([o, last, o[last]]); o[last] = value;
    }
  }
  function restorePace() { while (saved.length) { const [o, k, v] = saved.pop(); o[k] = v; } }

  let shuffled = null;   // the song shuffle has picked for the sortie that is loading
  function pickTrack(choice, speed) {
    let i = Number.isInteger(choice) && TRACKS[choice] ? choice : -1;
    if (i < 0) { if (shuffled === null) { do i = Math.floor(Math.random() * TRACKS.length); while (TRACKS.length > 1 && i === lastShuffled); shuffled = lastShuffled = i; } i = shuffled; }
    if (speed === 1) return TRACKS[i];
    const id = `${i}|${speed}`;
    if (!faster.has(id)) faster.set(id, { ...TRACKS[i], bpm: Math.round(TRACKS[i].bpm * speed) });
    return faster.get(id);
  }
  function actuallyStart() {
    pending = false;
    ac = null;
    const rig = audio.rig();
    if (rig && rig.ac.state === 'running') ac = rig.ac;
    // pick the track: the one chosen on the launch screen, or (shuffle) a different one from last time
    track = pickTrack(trackChoice, tempo); shuffled = null;
    spb = 60 / track.bpm;
    t0 = rawNow() + R.startDelay;
    if (startAt !== null) {   // a duel: beat 0 is HEARD at that moment on both machines, whatever their sound delay
      t0 = modelNow() + (startAt - performance.now()) / 1000;
      while (t0 < rawNow() + 0.05) t0 += 4 * spb;
      startAt = null;
    }
    if (ac) {
      if (!music) music = createMusic(rig);
      music.canopy(glass.level, glass.open);
      music.combo(R.combo.music ? 0 : null);
      music.start(t0, track);
    }
    lastUsed = -1; lastLoose = -1; jam = createJam(); combo = createCombo(); perfectRow = 0; chordRow = 0; encore = 0; extras.length = 0; endCharge(); lastTickK = -1; shot = null;
    fireArmed = false; wasFire = true;      // the trigger that launched the game is probably still down: it must be let go first
    api.started = true;
    hud.visible = true;
    say('FIRE ON THE BEAT', '#35e0ff', `\u266a ${track.name}  ${track.bpm} BPM`);
  }

  Object.assign(api, {
    // The sound delay to allow for, remembered (ui/calibrate.js measures it; [ and ] nudge it).
    // BEAT VIBRATION (settings screen, pause menu): on to the next strength, with one beat of it to feel.
    nextBuzz() {
      const L = R.beatBuzzLevels; buzzLevel = L[(L.indexOf(buzzLevel) + 1) % L.length];
      try { localStorage.setItem('vrstar.beatBuzz', String(buzzLevel)); } catch (e) { /* fine */ }
      tickHaptics(false);
    },
    setLatency(ms) {
      latencyMs = Math.max(-R.latencyMax, Math.min(R.latencyMax, Math.round(ms))); timed = true;
      try { localStorage.setItem('vrstar.rhythmLatency', String(latencyMs)); } catch (e) { /* fine */ }
    },
    // The launch screen calls this when a sortie starts (on = the switch is on).
    begin(on, choice = 'shuffle', speed = 1) {
      api.nextDoor(false);
      api.stop();
      if (!on) return;
      trackChoice = choice; tempo = speed;
      api.enabled = true; pending = true; pendingFor = 0;
      applyPace();
    },
    // Record the sounds of the next sortie's song already, a little at a time (loading.js); choice, speed: as for begin().
    * prepareSteps(choice = 'shuffle', speed = 1, also = false) {
      const rig = audio.rig(); if (!rig || rig.ac.state !== 'running') return;
      if (!music) music = createMusic(rig);
      yield* music.prepareSteps(pickTrack(choice, speed), also);
    },
    recordedMB() { return music ? music.recordedBytes() / 1e6 : 0; },
    change(choice, speed = 1) { if (api.enabled) wanted = [choice, speed]; },
    nextDoor(on, fade = 0.8) {
      if (!on || api.enabled || jukebox !== null) {
        if (!room) return;
        if (room.job) for (const _ of room.job);   // (all its notes, or a game with this song would have to make the rest)
        if (room.on) { music.stop(fade); quietAt = audio.rig().ac.currentTime + fade + 0.1; }
        room = null; return;
      }
      const rig = audio.rig(); if (!rig || rig.ac.state !== 'running') return;
      const now = rig.ac.currentTime; if (now < quietAt) return;
      if (!music) music = createMusic(rig);
      if (!room) {
        const list = CONFIG.run.songs.filter((i) => i !== lastRoom); lastRoom = list[Math.floor(Math.random() * list.length)];
        room = { track: TRACKS[lastRoom], job: music.prepareSteps(TRACKS[lastRoom]), on: false, t0: 0 };
      }
      if (room.job) { const end = performance.now() + 1.5; do if (room.job.next().done) { room.job = null; break; } while (performance.now() < end); return; }
      if (room.on) { music.pump(); return; }
      room.on = true; room.t0 = now + 0.3; music.canopy(0, false); music.combo(null); music.start(room.t0, room.track, true);
    },
    roomClock() {
      if (!room || !room.on) return null;
      const a = audio.rig().ac; return { t0: room.t0, spb: 60 / room.track.bpm, m: a.currentTime - (a.outputLatency || a.baseLatency || 0) - latencyMs / 1000 };
    },
    listen(i) {
      if (api.enabled) return;
      if (jukeboxOn && music) { music.stop(); if (!TRACKS[i]) quietAt = audio.rig().ac.currentTime + 0.9; }
      jukebox = TRACKS[i] ? i : null; jukeboxOn = false;
    },
    stop() {
      jukebox = null; jukeboxOn = false;
      api.enabled = false; api.started = false; pending = false; held = false; muted = blind = false; startAt = null; turn = wanted = null; shot = null; extras.length = 0; chordRow = 0; endCharge();
      restorePace();
      if (music && !room) music.stop();   // (the song next door has nothing to do with a game)
      hud.visible = false;
      glowMat.color.copy(baseGlow);
    },
    // A duel (src/net/duel.js): hold() after begin() keeps the song back; startSongAt(ms) lets go, with the first beat at that performance.now().
    hold() { held = true; },
    startSongAt(ms) { held = false; startAt = ms; },
    // After a pause for two: put the song so many seconds later (or, below 0, earlier) to be on the other machine's beat again.
    shift(secs) { if (!api.started) return; t0 += secs; if (turn) turn.at += secs; if (music && ac) music.shift(secs); },
    // The state of the canopy (src/ship/canopyDamage.js): cracked glass muffles the music but not the beat; with the canopy gone the beat is all there is.
    canopy(level, open) {
      if (level === glass.level && open === glass.open) return;
      glass = { level, open }; if (music) music.canopy(level, open);
    },
    // The Precentor steals the music (run/bossTricks.js): mute() takes the song, this the ring, the bar pips and the vibration.
    blindfold(on) { blind = !!on; },
    // SOUNDCHECK: the song stops but the beat clock runs on. Off again: it starts over on the next bar line, still on the same beat.
    mute(on) {
      if (on === muted || !api.started || !music || !ac) return;
      muted = on;
      if (on) music.stop(); else if (turn) music.start(turn.at, turn.track); else music.start(t0 + Math.ceil((rawNow() + 0.3 - t0) / (4 * spb)) * 4 * spb, track);
    },
    duck(secs, level) { if (music && api.started) music.duck(secs, level); },
    clock() { return { t0, spb, m: modelNow(), started: api.started }; }, // (for tests and debugging)
    // lasers.js: one heavy shot to fire this frame, or null.
    takeShot() { const s = shot; shot = null; return s; },
    // main.js: you shot something down (Encore)
    noteKill() {
      const T = R.tricks;
      if (!api.started || !T.encore) return;
      encore = T.encoreShots[T.encore - 1]; say('ENCORE!', '#ff7af0', `next ${encore} shots are PERFECT`);
    },
    // Something for the combo: main.js, a shot of yours hit (shot = its number; none = it was not fired on the beat, or hit no enemy),
    // or objectives.js, a ring gave its boost (shot null). pays: in the campaign, where a step is worth credits.
    noteHit(shot, pays = false) {
      if (!api.started || shot === undefined) return;
      const was = comboStep(combo, R.combo);
      if (!comboHit(combo, shot)) return;
      const now = comboStep(combo, R.combo), more = Math.round((R.combo.pay[now] - 1) * 100);
      if (now > was) say(`COMBO x${combo.hits}`, STEP_COL[now - 1], [`damage +${Math.round((R.combo.damage[now] - 1) * 100)}%`, ...(pays && more ? [`credits +${more}%`] : [])].join('   '));
    },
    // fighter.js: may this ship fire right now? True once per beat, just after it lands (and only sometimes, so they are not machines).
    aiBeatReady(ship, chance = R.aiFireChance) {
      if (!api.started) return false;
      const x = (rawNow() - t0) / spb, k = Math.floor(x);
      if (k < 0 || (x - k) * spb > 0.06 || ship.__rhBeat === k) return false;
      ship.__rhBeat = k;
      return Math.random() < chance;
    },
    // fighter.js: after aiBeatReady said yes, was that the bar line (beat 1 of 4)? A Bass Drop bombs on it.
    isBar(ship) { return (((ship.__rhBeat % 4) + 4) % 4) === 0; },
    // turretGuns.js: true once per half beat (on the beat and on the "and"), just after it lands. `owner` remembers which one it last gave.
    halfBeatReady(owner) {
      if (!api.started) return false;
      const x = (rawNow() - t0) / (spb / 2), k = Math.floor(x);
      if (k < 0 || (x - k) * (spb / 2) > 0.08 || owner.k === k) return false;
      owner.k = k; return true;
    },
    // turrets.js (destroyers' rolling broadside): true once, just after one of this owner's half beats of the bar lands.
    // slots = which of the bar's 8 half beats (0 = the bar line) belong to it.
    slotReady(owner, slots) {
      if (!api.started) return false;
      const x = (rawNow() - t0) / (spb / 2), k = Math.floor(x);
      if (k < 0 || (x - k) * (spb / 2) > 0.08 || owner.__rhSlot === k || !slots.includes(k % 8)) return false;
      owner.__rhSlot = k; return true;
    },
    say(main, color, sub) { say(main, color, sub); },
    update(dt, ctx) {
      if (!api.enabled) {
        const rig = jukebox !== null && audio.rig();
        if (!rig || rig.ac.state !== 'running') return;   // (the browser may take a moment to let sound start)
        if (!music) music = createMusic(rig);
        music.combo(null);
        if (rig.ac.currentTime < quietAt) return;   // (the song next door has to fade out)
        if (!jukeboxOn) { jukeboxOn = true; music.start(rig.ac.currentTime + 0.3, TRACKS[jukebox]); } else music.pump();
        return;
      }
      // keep the music scheduled from the frame loop too: in a VR session the browser may run page timers late
      if (api.started && music && ac && !muted) music.pump();
      if (pending) { // wait for the browser to let the audio clock run (or give up and use the plain clock)
        pendingFor += dt;
        const rig = audio.rig();
        if (!held && ((rig && rig.ac.state === 'running') || pendingFor > 1.5)) actuallyStart();
        else return;
      }
      const m = modelNow();
      if (wanted && !turn) {
        const beat = Math.ceil(((rawNow() + 0.75 - t0) / spb + 2) / 4) * 4, trk = pickTrack(...wanted); wanted = null;
        if (trk !== track) { turn = { beat, at: t0 + beat * spb, track: trk }; if (music && ac && !muted) music.follow(turn.at, trk); }
      }
      if (turn && m >= turn.at) { track = turn.track; spb = 60 / track.bpm; t0 = turn.at - turn.beat * spb; turn = null; }
      const { k, p } = beatPhase(m, t0, spb);
      // what you can fire on: the beats, or with the Syncopation relic the half beats too (the ring then closes on each of them)
      const halves = R.tricks.sync > 0, step = halves ? spb / 2 : spb, { k: hk, p: hp } = beatPhase(m, t0, step), between = halves && Math.abs(hk % 2) === 1;

      // --- Beat indicator ---
      const close = Math.pow(hp, 2.2);                              // 0 just after a beat .. 1 on the next one
      const locked = m < jam.until;
      const off = Math.min(hp, 1 - hp) * step, inWindow = off <= Math.min(R.window, step * 0.45);   // seconds from the nearest beat
      const cs = r * (1.7 + 5.3 * (1 - hp));                         // ring radius: wide just after a beat, on the crosshair as the next lands
      closing.scale.setScalar(cs);
      closeMat.opacity = k < 0 ? 0.2 : (locked ? 0.25 : 0.15 + 0.85 * close);
      closeMat.color.setHex(locked ? 0xff3a2a : inWindow ? GRADES[gradeOf(off, R)].ring : 0x35e0ff);
      const sp = hp * step / 0.22;                                  // the shock ring: a quick flash outward when a beat lands
      shock.visible = k >= 0 && sp < 1;
      if (shock.visible) { shock.scale.setScalar(r * (1.7 + 1.6 * sp)); shockMat.opacity = (1 - sp) * (between ? 0.45 : 0.9); shockMat.color.setHex(between ? 0x35e0ff : k % 4 === 0 ? 0xff5cf0 : 0xffffff); }
      const bar = ((k % 4) + 4) % 4;
      for (let i = 0; i < 4; i++) pips.userData.paint(i, locked && jam.bar ? pipJam : (k >= 0 && i === bar) ? (bar === 0 ? pipHome : pipOn) : pipOff);
      const level = comboStep(combo, R.combo); for (let i = 0; i < 3; i++) pips.userData.paint(4 + i, i < level ? stepOn[i] : pipOff);
      closing.visible = !blind; if (blind) shock.visible = false; pips.visible = !blind;
      if (fbT > 0) { fbT -= dt; fbMat.opacity = Math.max(0, Math.min(1, fbT / 0.35)); fb.position.y = r * 6.5 + r * 0.8 * (1 - fbT / fbDur); }
      else fbMat.opacity = 0;
      // bomb pip: charge 0..1 through the bar; lit up for the bar-line shot (the last beat's window and beat 1's)
      {
        const bomber = !!(ctx.classes && ctx.classes.spec().bomb);
        bombGroup.visible = bomber && k >= 0 && !blind;
        if (bomber) {
          const charge = Math.min(1, (bar + p) / 4), ready = bar === 3 && p > 0.5 || bar === 0 && p * spb <= R.window;
          bombFlash = Math.max(0, bombFlash - dt * 2.5);
          bombCore.scale.setScalar(0.12 + 0.88 * (ready ? 1 : charge));
          const flash = bombFlash > 0;
          bombCoreMat.color.setHex(flash ? 0xffffff : ready ? 0xffd0f6 : 0xff4fd8); bombCoreMat.opacity = ready || flash ? 1 : 0.55;
          bombRingMat.color.setHex(ready ? 0xffd0f6 : 0xff4fd8); bombRingMat.opacity = ready ? 1 : 0.7;
          bombGroup.scale.setScalar(1.9 * (1 + (ready ? 0.18 * Math.pow(1 - p, 2) : 0) + bombFlash * 0.5));
        }
      }
      // cockpit strips: a flash on each beat that decays (magenta on the bar line)
      const pulse = k >= 0 ? Math.pow(1 - p, 3) : 0;
      glowNow.copy(baseGlow).lerp(k % 4 === 0 ? hotBar : hot, pulse * 0.9);
      glowMat.color.copy(glowNow);
      // haptic tick as each beat lands
      if (k >= 0 && k !== lastTickK) { lastTickK = k; if (!blind) tickHaptics(bar === 0); }

      // --- Extra shots from upgrades (Arpeggiator, Offbeat Repeater) ---
      if (ctx.player.dead) { extras.length = 0; chordRow = 0; combo.hits = 0; }
      if (extras.length && !shot && m >= extras[0].at) shot = extras.shift().shot;

      // --- Trigger ---
      // The song: a part more for every combo step. In full where there is no combo to build: nothing to shoot, no guns, or guns that fire by themselves.
      if (music) music.combo(!R.combo.music || (ctx.run && ctx.run.inMission ? ctx.run.mission && (CONFIG.run.missions[ctx.run.mission.node.kind] || {}).fullSong : !ctx.ships.some((s) => s.team !== ctx.player.team))
        || (ctx.classes && ctx.classes.spec().noGuns && !(ctx.seats && ctx.seats.gunner)) || (ctx.turretGuns && ctx.turretGuns.autoFire()) ? null : comboStep(combo, R.combo));
      const fire = ctx.controls.fire, way = ctx.mix.triggerNow;   // the mixing deck: 'auto' = hold to fire on every beat, 'loose' = every pull fires
      // A judged shot goes off. off = a CACOPHONY shot off the beat, half = on a half beat (Syncopation), auto = AUTO-TUNE pulled the trigger,
      // drop = 0..1: it is THE DROP, charged that far.
      const TR = R.tricks, cannons = !(ctx.seats && ctx.seats.gunner) && !(ctx.classes && ctx.classes.spec().noGuns);
      const land = (j, { off = false, half = false, auto = false, drop = 0 } = {}) => {
        if (!off) lastUsed = j.k;
        const had = bolts();
        if (off) comboMiss(combo, R.combo); addHit(jam);   // (the combo grows when the shot hits: noteHit)
        const id = off ? null : ++shotNo;
        const encored = encore > 0; if (encored) { encore--; j.grade = 'perfect'; }
        const perfect = j.grade === 'perfect', G = GRADES[j.grade], mult = gradeMult(j.grade, R) * (off ? 1 : R.combo.damage[comboStep(combo, R.combo)]), sling = ctx.relics ? ctx.relics.shot(perfect) : 1;   // (sling: the Slingshot relic, for this shot and not its echoes)
        if (shot && shot.extra) extras.unshift({ at: m, shot });   // (an upgrade's shot due in this very frame: it goes next)
        const bar = !off && (((j.k % 4) + 4) % 4) === 0;   // beat 1 of the bar: a Bass Drop drops its bomb with this shot
        if (perfect && !half) chordRow++;
        const n = cannons && !drop ? bolts() : 2;
        shot = { id, grade: j.grade, perfect, bar, bolts: n, drop, mult: mult * sling, damage: R.damageMult * mult * sling * (drop ? DR.power * drop * (auto ? DR.auto : 1) : 1) };
        if (!half) perfectRow = perfect ? perfectRow + 1 : 0;   // (Arpeggiator counts the beats only)
        const burst = TR.burst && perfect && !half ? perfectRow % TR.burstEvery || TR.burstEvery : 0;   // where you are in the run of PERFECTs (the last one bursts)
        if (!off) for (const e of extraShots(j.k, half ? 0 : perfectRow, t0, spb, TR)) extras.push({ at: e.at, shot: { id, grade: j.grade, perfect, bar: false, extra: true, mult: mult * e.share, damage: R.damageMult * mult * e.share } });
        extras.sort((a, b) => a.at - b.at);
        ctx.entities.emit('rhythmShot', { grade: j.grade, half: !!half });
        const ms = Math.round(j.err * 1000);
        say(drop ? 'THE DROP!' : G.text, drop ? '#ff7af0' : G.color, (combo.hits >= 3 ? `x${combo.hits}   ` : '') + (bar && ctx.classes && ctx.classes.spec().bomb ? (bombFlash = 1, 'BOMB AWAY   ') : '') + (sling > 1 ? `SLINGSHOT x${sling}` : drop ? (auto ? 'auto-tune' : G.text) : n > had ? `POWER CHORD: ${n} bolts` : encored ? `encore${encore ? ` ${encore} left` : ''}` : off ? 'off the beat' : auto ? 'auto-tune' : half ? 'OFFBEAT' : burst === TR.burstEvery ? 'BURST' : burst ? `burst ${burst}/${TR.burstEvery}` : perfect ? '' : `${ms < 0 ? 'early' : 'late'} ${Math.abs(ms)} ms`));
      };

      // --- THE DROP: held since a good shot, let go on beat 1 ---
      if (charge && (!TR.drop || !cannons || ctx.player.dead || (charge.auto && way !== 'auto'))) endCharge();
      if (charge) {
        const beats = (m - t0) / spb - charge.from; charge.level = Math.max(0, Math.min(1, beats / DR.full));
        arc.visible = beats >= DR.show;
        if (arc.visible) {
          if (!charge.humming) { charge.humming = true; audio.charge((DR.full - beats) * spb); }
          const full = charge.level >= 1;
          arc.geometry.setDrawRange(0, Math.round(charge.level * 60) * 6);
          arcMat.color.setHex(full ? 0xffffff : DROP_COL); arcMat.opacity = full ? 0.6 + 0.4 * pulse : 0.85; arc.scale.setScalar(full ? 1 + 0.12 * pulse : 1);
        }
        if (!fire) {
          const { auto } = charge, from = charge.from, { grade, k: on, err } = judgePress(m, t0, spb, lastUsed, R);
          endCharge();
          if (auto) { /* (AUTO-TUNE: the Drops came by themselves while you held it) */ }
          else if (grade !== 'miss' && ((on % 4) + 4) % 4 === 0 && on - from >= DR.min) land({ grade, k: on, err }, { drop: Math.min(1, (on - from) / DR.full) });
          else if (beats >= DR.min - 0.5) { say('LET GO ON BEAT 1', '#ff7af0', 'the charge is lost'); audio.misfire(); }   // (no miss, no jam)
        }
      }

      if (!fire) fireArmed = true;
      const unarmed = ctx.classes && ctx.classes.spec().noGuns && !(ctx.seats && ctx.seats.gunner);   // a destroyer's bridge has no guns: nothing to judge
      const auto = way === 'auto' && fire && fireArmed ? (halves ? judgeHalves(judgeAuto, m, t0, spb, lastUsed) : judgeAuto(m, t0, spb, lastUsed)) : null;
      const pulled = way === 'auto' ? !!auto : fire && !wasFire && fireArmed && !(way === 'loose' && m - lastLoose < CONFIG.mix.looseGap);
      if (pulled && !unarmed && !(ctx.turretGuns && ctx.turretGuns.autoFire())) {
        const jammedForBar = () => { say('GUNS JAMMED', '#ff3a2a', '2 misses: wait for the next bar'); audio.misfire(); xrInput.pulse('right', 1, 160); desktopInput.rumble(0.8, 0.2, 180); };
        if (m < jam.until && !way) {
          perfectRow = chordRow = 0; comboMiss(combo, R.combo);
          const res = addMiss(jam, m, t0, spb, R);
          if (res === 'bar') { jammedForBar(); ctx.entities.emit('rhythmMiss', { bar: true }); } else { say('GUNS JAMMED', '#ff3a2a', res === 'held' ? 'wait for the next bar' : ''); audio.misfire(); ctx.entities.emit('rhythmJammed', {}); }
        }
        else {
          const judge = way === 'loose' ? judgeLoose : judgePress;
          const j = auto || (halves ? judgeHalves(judge, m, t0, spb, lastUsed, R) : judge(m, t0, spb, lastUsed, R)), off = !!j.loose, half = !off && !Number.isInteger(j.k);   // (off: a CACOPHONY shot off the beat)
          lastLoose = m;
          if (j.grade === 'miss') {
            const down = comboMiss(combo, R.combo); perfectRow = 0; const lost = bolts() > 2; chordRow = 0;
            const res = addMiss(jam, m, t0, spb, R);
            const used = j.k === lastUsed && Math.abs(j.err) <= R.window;
            if (res === 'bar') jammedForBar();
            else {
            say(used ? 'ONE SHOT PER BEAT' : j.err < 0 ? 'TOO EARLY' : 'TOO LATE', '#ff3a2a', lost ? 'POWER CHORD lost' : down ? 'combo down a step' : res === 'free' ? 'STABILISED: no jam' : `${Math.round(Math.abs(j.err) * 1000)} ms off`);
            audio.misfire();
            xrInput.pulse('right', 0.7, 80); desktopInput.rumble(0.5, 0, 90);
            }
            ctx.entities.emit('rhythmMiss', { bar: res === 'bar' });
          } else {
            const full = auto && charge && !half && j.k % 4 === 0 && j.k - charge.from >= DR.full; if (full) endCharge();
            land(j, { off, half, auto: !!auto, drop: full ? 1 : 0 });
            if (TR.drop && cannons && !charge) charge = { from: off ? (m - t0) / spb : j.k, auto: !!auto, level: 0, humming: false };
          }
        }
      }
      wasFire = fire;
    },
  });
  return api;
}
