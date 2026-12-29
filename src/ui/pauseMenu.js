// ---------------------------------------------------------------------------
// pauseMenu.js - the pause menu (Esc, Xbox Start, Quest right stick click; also when the Quest's own Menu button opens the browser overlay).
//
// While it is up the whole game stands still (main.js stops updating) and the music / sound is suspended.
// With another player in a campaign mission both games stop (src/net/duel.js pause).
// In a duel against another player nothing stops: the menu lies over the running game, and what would hold up the game is switched off.
// RESUME carries on; QUIT TO MAIN MENU ends the sortie and brings back the lobby (ctx.openMenu).
// Choose with up / down (arrows, W / S, d-pad, stick) and fire / Enter / A to select, or click with the mouse.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createComicMenu } from './comicMenu.js';
import { fontsReady } from './comic.js';
import { hangOutside, placeOutside } from './menuPanel.js';
import { setMultiview } from '../render/multiview.js';
import { depthFix } from '../world/carrierDepth.js';

const DEG = Math.PI / 180;
const W = 800, H = 1069;
const ITEMS = ['RESUME', 'CALIBRATE SOUND', 'MIXING DECK', 'CONTROLS', 'BEAT VIBRATION', 'LOOK', 'VR DETAIL', 'PERFORMANCE', 'QUIT TO MAIN MENU', 'RENDERER', 'FLICKER FIX'];   // FLICKER FIX: to compare the frame rate in a carrier battle with and without it (src/world/carrierDepth.js); on again after a reload
// RENDERER: the both-eyes-at-once trial (src/render/multiview.js), reloads the page   // LOOK switches the comic ink style, VR DETAIL the headset resolution (main.js ctx.vrDetail), PERFORMANCE the FPS readout (src/perf.js)

export function createPauseMenu({ ship, camera, element, ctx, audio }) {
  const L = CONFIG.launch;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  panel.renderOrder = 5000; panel.frustumCulled = false; panel.visible = false;
  ship.add(panel); hangOutside(panel);

  const rects = ITEMS.map((_, i) => ({ x: 120, y: 160 + i * 75, w: 560, h: 63 }));
  let shared = false;   // (this pause holds up the other player too)
  let paused = false, sel = 0, armed = false, lastToggle = true, lastNav = 0, lastSel = true, wasAc = false;

  const size = (inVR) => placeOutside(panel, { H, W, widthDeg: 38, camera, inVR });
  const S = createComicMenu(g, W, H);
  let drawn = '';
  const face = (label) => (label === 'FLICKER FIX' ? `FLICKER FIX: ${!ctx.carriers ? 'CARRIERS ONLY' : depthFix.on ? 'ON' : 'OFF'}` : label === 'LOOK' ? `LOOK: ${ctx.ink && !ctx.ink.on ? 'CLASSIC' : 'COMIC INK'}`
    : label === 'VR DETAIL' ? `VR DETAIL: ${ctx.vrDetail ? ctx.vrDetail.label : 'HIGH'}${ctx.vrDetail && ctx.vrDetail.pending ? ' *' : ''}`
      : label === 'BEAT VIBRATION' ? `BEAT VIBRATION: ${ctx.rhythm.buzzLabel}`
      : label === 'RENDERER' ? `RENDERER: ${ctx.multiview ? 'BOTH EYES (TEST)' : 'STANDARD'}`
        : label === 'MIXING DECK' ? `MIXING DECK: ${deckMode() ? ctx.mix.word(deckMode()) : live() ? 'NOT WITH 2 PLAYERS' : 'NOT IN THE TUTORIAL'}`
          : label === 'PERFORMANCE' ? `PERF READOUT: ${ctx.perf && ctx.perf.on ? 'ON' : 'OFF'}` : label);
  const live = () => !!(ctx.duel && ctx.duel.on);   // (another player is out there)
  const barred = (label) => (label === 'FLICKER FIX' && !ctx.carriers) || live() && ['CALIBRATE SOUND', 'MIXING DECK', 'CONTROLS', 'RENDERER'].includes(label);
  const deckMode = () => ctx.mix.live;   // (null in the tutorial and in a duel: always flown as tuned)
  function draw(note = '') {
    const labels = ITEMS.map(face), key = [sel, note, live(), shared, ...labels].join('|');
    if (key === drawn) return;
    drawn = key;
    S.page('pause'); S.heading(live() && !shared ? 'MENU' : 'PAUSED', W / 2, 86, 118);
    labels.forEach((label, i) => S.button(rects[i], label, { on: i === sel, usable: !barred(ITEMS[i]), tint: ITEMS[i] === 'QUIT TO MAIN MENU' ? '#ff7a6a' : null, px: 48 }));
    if (note) S.note(note, W / 2, H - 78, 22);
    else if (shared) S.note('The other player is waiting too. QUIT: this mission ends for you both', W / 2, H - 78, 22);
    else if (live()) S.note('The fight goes on while this is open', W / 2, H - 78, 22);
    else if (ctx.vrDetail && ctx.vrDetail.pending) S.note('* the new VR resolution starts next time you enter VR (sharper / blurrier edges now)', W / 2, H - 78, 18);
    S.note('Up / down choose   Fire / Enter / A select   Esc / Start / Quest R-stick click resume', W / 2, H - 40, 18);
    tex.needsUpdate = true;
  }
  fontsReady.then(() => { drawn = ''; });

  function setPaused(on, inVR) {
    if (on === paused) return;
    const both = on ? !!(ctx.duel && ctx.duel.canPause) : shared; shared = on && both;
    paused = on; sel = 0; armed = false; panel.visible = on;
    const rig = audio.rig && audio.rig();
    if (both) ctx.duel.pause(on);
    if (on) { size(inVR); draw(); if (!live() && rig && rig.ac.state === 'running') { rig.ac.suspend().catch(() => {}); wasAc = true; } else wasAc = false; }
    else if (rig && wasAc) rig.ac.resume().catch(() => {});
    ctx.paused = paused;
  }
  function choose(i) {
    if (barred(ITEMS[i])) return;
    if (i === 0) setPaused(false);
    else if (ITEMS[i] === 'CALIBRATE SOUND') { panel.visible = false; ctx.calibrate.open(() => { panel.visible = paused; armed = false; lastSel = lastToggle = true; }); }
    else if (ITEMS[i] === 'MIXING DECK') { if (deckMode()) { panel.visible = false; ctx.deck.open(deckMode(), () => { panel.visible = paused; armed = false; lastSel = lastToggle = true; }); } }
    else if (ITEMS[i] === 'CONTROLS') { panel.visible = false; ctx.controlsScreen.open(() => { panel.visible = paused; armed = false; lastSel = lastToggle = true; }); }
    else if (ITEMS[i] === 'BEAT VIBRATION') { ctx.rhythm.nextBuzz(); draw(); }
    else if (ITEMS[i] === 'LOOK') { if (ctx.ink) ctx.ink.toggle(); draw(); }
    else if (ITEMS[i] === 'VR DETAIL') { if (ctx.vrDetail) ctx.vrDetail.next(); draw(); }
    else if (ITEMS[i] === 'RENDERER') { draw('Reloading...'); setTimeout(() => setMultiview(!ctx.multiview), 50); }
    else if (ITEMS[i] === 'FLICKER FIX') { depthFix.on = !depthFix.on; draw(); }
    else if (ITEMS[i] === 'PERFORMANCE') { if (ctx.perf) ctx.perf.toggle(); draw(); }
    else { setPaused(false); if (ctx.openMenu) ctx.openMenu(null); }
  }
  const covered = () => ctx.calibrate.isOpen || ctx.deck.isOpen || ctx.controlsScreen.isOpen;   // another screen is up over this one
  // mouse: click an item (or click anywhere else to do nothing)
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  element.addEventListener('pointerdown', (e) => {
    if (!paused || e.button !== 0 || covered()) return;
    const r = element.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(panel)[0];
    if (!hit || !hit.uv) return;
    clickAt({ x: hit.uv.x * W, y: (1 - hit.uv.y) * H });
  });
  const itemAt = (p) => rects.findIndex((q) => p.x >= q.x && p.x <= q.x + q.w && p.y >= q.y && p.y <= q.y + q.h);
  function clickAt(p) { const i = itemAt(p); if (i >= 0) choose(i); }

  const api = {
    get paused() { return paused; },
    // Pause from outside (main.js: the Quest browser overlay took focus).
    pause(inVR) { if (ctx.game && ctx.game.state === 'playing') setPaused(true, inVR); },
    // For the Quest pointer (vrPointer.js).
    pointerTarget: {
      panel, W, H,
      active: () => paused && !covered(),
      click: (p) => { if (armed) clickAt(p); },
      hover: (p) => { const i = itemAt(p); if (i >= 0 && i !== sel) { sel = i; draw(); } },
    },
    // main.js, every frame, right after the input is read. Returns true while paused (the game should not update).
    update(dt, controls, inVR) {
      const playing = ctx.game && ctx.game.state === 'playing';
      if (!playing) { if (paused) setPaused(false); lastToggle = !!controls.pauseToggle; return false; }
      const toggle = !!(paused ? controls.pauseClose : controls.pauseToggle);
      if (toggle && !lastToggle) setPaused(!paused, inVR);
      lastToggle = toggle || !!controls.pauseToggle;
      if (!paused) return false;
      const nav = Math.abs(controls.pauseNavY || 0) > 0.6 ? Math.sign(controls.pauseNavY) : 0;
      if (nav && nav !== lastNav) { sel = (sel - nav + ITEMS.length) % ITEMS.length; audio.select && audio.select(); }
      lastNav = nav;
      const press = inVR ? (controls.menuA || controls.menuSelect) : (controls.menuFire || controls.menuA || controls.menuSelect);   // Quest: A or right trigger
      if (!press) armed = true;
      if (armed && press && !lastSel) choose(sel);
      lastSel = !!press;
      if (paused) { size(inVR); draw(); }
      return paused && !live();
    },
  };
  return api;
}
