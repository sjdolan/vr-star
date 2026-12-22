// ---------------------------------------------------------------------------
// pauseMenu.js - the pause menu (Esc, Xbox Start, Quest right stick click; also when the Quest's own Menu button opens the browser overlay).
//
// While it is up the whole game stands still (main.js stops updating) and the music / sound is suspended.
// RESUME carries on; QUIT TO MAIN MENU ends the sortie and brings back the lobby (ctx.openMenu).
// Choose with up / down (arrows, W / S, d-pad, stick) and fire / Enter / A to select, or click with the mouse.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { setMultiview } from '../render/multiview.js';

const DEG = Math.PI / 180;
const W = 800, H = 902;   // (taller since the RENDERER item)
const ITEMS = ['RESUME', 'CALIBRATE SOUND', 'LOOK', 'VR DETAIL', 'PERFORMANCE', 'QUIT TO MAIN MENU', 'RENDERER'];   // RENDERER: the both-eyes-at-once trial (src/render/multiview.js), reloads the page   // LOOK switches the comic ink style, VR DETAIL the headset resolution (main.js ctx.vrDetail), PERFORMANCE the FPS readout (src/perf.js)

export function createPauseMenu({ ship, camera, element, ctx, audio }) {
  const L = CONFIG.launch;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  panel.position.set(0, 0, -L.panelDistance * 0.9); panel.renderOrder = 5000; panel.frustumCulled = false; panel.visible = false;
  ship.add(panel);

  const rects = ITEMS.map((_, i) => ({ x: 120, y: 170 + i * 92, w: 560, h: 80 }));
  let paused = false, sel = 0, armed = false, lastToggle = true, lastNav = 0, lastSel = true, wasAc = false;

  function size(inVR) {
    let w = 2 * L.panelDistance * 0.9 * Math.tan((inVR ? 40 : 40) * DEG / 2);
    if (!inVR) { const visH = 2 * L.panelDistance * 0.9 * Math.tan(camera.fov * DEG / 2); w = Math.min(visH * camera.aspect * 0.6, visH * 0.7 * (W / H)); }
    panel.scale.set(w, w, 1);
  }
  function rrect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function text(s, x, y, px, color, weight = 'bold') { g.font = `${weight} ${px}px system-ui, "Segoe UI", Roboto, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y); }
  function draw() {
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(4,12,26,0.93)'; rrect(8, 8, W - 16, H - 16, 28); g.fill();
    g.strokeStyle = '#35e0ff'; g.lineWidth = 4; rrect(8, 8, W - 16, H - 16, 28); g.stroke();
    g.shadowColor = '#35e0ff'; g.shadowBlur = 22; text('PAUSED', W / 2, 90, 64, '#eaffff'); g.shadowBlur = 0;
    ITEMS.forEach((label, i) => {
      const r = rects[i], on = i === sel;
      g.fillStyle = on ? 'rgba(53,224,255,0.22)' : 'rgba(53,224,255,0.06)'; rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = on ? '#ffffff' : '#2a8aa6'; g.lineWidth = on ? 5 : 2; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      if (label === 'LOOK') label = `LOOK: ${ctx.ink && !ctx.ink.on ? 'CLASSIC' : 'COMIC INK'}`;
      if (label === 'VR DETAIL') label = `VR DETAIL: ${ctx.vrDetail ? ctx.vrDetail.label : 'HIGH'}${ctx.vrDetail && ctx.vrDetail.pending ? ' *' : ''}`;
      if (label === 'RENDERER') label = `RENDERER: ${ctx.multiview ? 'BOTH EYES (TEST)' : 'STANDARD'}`;
      if (label === 'PERFORMANCE') label = `PERF READOUT: ${ctx.perf && ctx.perf.on ? 'ON' : 'OFF'}`;
      text(label, W / 2, r.y + r.h / 2 + 2, 40, on ? '#ffffff' : '#9fd8ec');
    });
    if (ctx.vrDetail && ctx.vrDetail.pending) text('* the new VR resolution starts next time you enter VR (sharper / blurrier edges now)', W / 2, H - 66, 18, '#ffd98a', 'normal');
    text('Up / down choose   Fire / Enter / A select   Esc / Start / Quest R-stick click resume', W / 2, H - 40, 18, '#7fb6d6', 'normal');
    tex.needsUpdate = true;
  }

  function setPaused(on, inVR) {
    if (on === paused) return;
    paused = on; sel = 0; armed = false; panel.visible = on;
    const rig = audio.rig && audio.rig();
    if (on) { size(inVR); draw(); if (rig && rig.ac.state === 'running') { rig.ac.suspend().catch(() => {}); wasAc = true; } else wasAc = false; }
    else if (rig && wasAc) rig.ac.resume().catch(() => {});
    ctx.paused = paused;
  }
  function choose(i) {
    if (i === 0) setPaused(false);
    else if (ITEMS[i] === 'CALIBRATE SOUND') { panel.visible = false; ctx.calibrate.open(() => { panel.visible = paused; armed = false; lastSel = lastToggle = true; }); }
    else if (ITEMS[i] === 'LOOK') { if (ctx.ink) ctx.ink.toggle(); draw(); }
    else if (ITEMS[i] === 'VR DETAIL') { if (ctx.vrDetail) ctx.vrDetail.next(); draw(); }
    else if (ITEMS[i] === 'RENDERER') { text('Reloading...', W / 2, H - 92, 22, '#ffd98a'); tex.needsUpdate = true; setTimeout(() => setMultiview(!ctx.multiview), 50); }
    else if (ITEMS[i] === 'PERFORMANCE') { if (ctx.perf) ctx.perf.toggle(); draw(); }
    else { setPaused(false); if (ctx.openMenu) ctx.openMenu(null); }
  }
  // mouse: click an item (or click anywhere else to do nothing)
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  element.addEventListener('pointerdown', (e) => {
    if (!paused || e.button !== 0 || (ctx.calibrate && ctx.calibrate.isOpen)) return;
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
      active: () => paused && !(ctx.calibrate && ctx.calibrate.isOpen),
      click: (p) => { if (armed) clickAt(p); },
      hover: (p) => { const i = itemAt(p); if (i >= 0 && i !== sel) { sel = i; draw(); } },
    },
    // main.js, every frame, right after the input is read. Returns true while paused (the game should not update).
    update(dt, controls, inVR) {
      const playing = ctx.game && ctx.game.state === 'playing';
      if (!playing) { if (paused) setPaused(false); lastToggle = !!controls.pauseToggle; return false; }
      if (controls.pauseToggle && !lastToggle) setPaused(!paused, inVR);
      lastToggle = !!controls.pauseToggle;
      if (!paused) return false;
      const nav = Math.abs(controls.pauseNavY || 0) > 0.6 ? Math.sign(controls.pauseNavY) : 0;
      if (nav && nav !== lastNav) { sel = (sel - nav + ITEMS.length) % ITEMS.length; audio.select && audio.select(); }
      lastNav = nav;
      const press = inVR ? (controls.menuA || controls.menuSelect) : (controls.fire || controls.boost || controls.menuSelect);   // Quest: A or right trigger
      if (!press) armed = true;
      if (armed && press && !lastSel) choose(sel);
      lastSel = !!press;
      if (paused) { size(inVR); draw(); }
      return paused;
    },
  };
  return api;
}
