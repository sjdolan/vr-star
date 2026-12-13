// ---------------------------------------------------------------------------
// launchScreen.js - the title / launch screen, and the game's simple state.
//
//   ctx.game.state is 'menu' (launch screen showing, ship parked) or 'playing'.
//   The game starts on the launch screen. When your ship is destroyed you see the
//   explosion for a moment (CONFIG.launch.afterDeathDelay), then the launch screen
//   returns with a short "Ship Destroyed" result. Launch starts a fresh sortie:
//   ship back at the start, full shields and hull, a new Talon.
//
// The screen is a flat panel floating in front of your eyes (a child of the ship, drawn on
// top of everything), so it reads the same on a PC monitor and inside the Quest headset.
// Pick the game mode first (1v1 duel, 2v2 team, free-for-all): keys 1 / 2 / 3 or Left / Right arrows,
// click a mode, Xbox d-pad or LB / RB left / right, Quest thumbstick left / right.
// Launch with: Enter / Space / F / Ctrl / mouse click, Xbox A or triggers, or either Quest trigger.
// Emits: menuOpen, launch.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;
const W = 1280, H = 960;

export function createLaunchScreen({ ship, camera, element, ctx, audio, modes, onLaunch }) {
  const L = CONFIG.launch;
  const modeKeys = modes.keys;
  let saved = null;
  try { saved = localStorage.getItem('vrstar.mode'); } catch (e) { /* storage may be blocked: fine */ }
  const game = { state: 'menu', kills: 0, best: 0, sortieTime: 0, destroyed: false, mode: modeKeys.includes(saved) ? saved : CONFIG.modes.default };
  ctx.game = game;

  // --- The panel: a canvas texture on a plane, always drawn on top ---
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  panel.position.set(0, 0, -L.panelDistance);
  panel.renderOrder = 5000;
  panel.frustumCulled = false;
  ship.add(panel);

  // Size: a fixed visual angle in the headset; fitted to the window on a PC monitor.
  function size(inVR) {
    let w = L.panelWidthDeg * DEG;
    w = 2 * L.panelDistance * Math.tan(w / 2);
    if (!inVR) {
      const visH = 2 * L.panelDistance * Math.tan(camera.fov * DEG / 2);
      const visW = visH * camera.aspect;
      w = Math.min(visW * 0.88, (visH * 0.88) * (W / H));
    }
    panel.scale.set(w, w, 1); // geometry is 1 wide, H/W tall, so uniform scale keeps the shape
  }

  // --- Drawing ---
  const font = (px, weight = 'bold') => `${weight} ${px}px system-ui, "Segoe UI", Roboto, sans-serif`;
  function rrect(x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function text(s, x, y, px, color, align = 'center', weight = 'bold') {
    g.font = font(px, weight); g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y);
  }
  // Click targets of the three mode buttons (canvas pixels).
  const modeRects = modeKeys.map((k, i) => ({ x: 35 + i * 410, y: 330, w: 390, h: 92 }));
  let drawnKey = '';
  function draw(pulse) {
    const key = `${game.mode}|${game.destroyed}|${game.kills}|${game.best}|${Math.round(game.sortieTime)}|${pulse}`;
    if (key === drawnKey) return;
    drawnKey = key;
    g.clearRect(0, 0, W, H);
    // backdrop
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(4,12,28,0.985)'); bg.addColorStop(1, 'rgba(2,6,16,0.985)');
    g.fillStyle = bg; rrect(8, 8, W - 16, H - 16, 28); g.fill();
    g.strokeStyle = game.destroyed ? '#ff5a4a' : '#35e0ff'; g.lineWidth = 4; rrect(8, 8, W - 16, H - 16, 28); g.stroke();

    // title
    g.save();
    g.shadowColor = '#35e0ff'; g.shadowBlur = 24;
    text(L.title, W / 2, 90, 96, '#e8f8ff');
    g.restore();
    text(L.subtitle, W / 2, 158, 30, '#7fb6d6', 'center', 'normal');

    // result banner (after a death) or a one-line prompt (first launch)
    if (game.destroyed) {
      text('SHIP DESTROYED', W / 2, 232, 56, '#ff5a4a');
      const m = Math.floor(game.sortieTime / 60), s = Math.floor(game.sortieTime % 60);
      const kills = `Enemies downed: ${game.kills}`;
      text(`${kills}    |    Flight time ${m}:${String(s).padStart(2, '0')}    |    Best this session: ${game.best}`, W / 2, 292, 32, '#ffd9d4', 'center', 'normal');
    } else {
      text('Choose a game mode, then launch.', W / 2, 250, 32, '#cfe8ff', 'center', 'normal');
    }

    // mode picker: three buttons side by side
    modeKeys.forEach((k, i) => {
      const r = modeRects[i], on = k === game.mode;
      g.fillStyle = on ? 'rgba(53,224,255,0.32)' : 'rgba(53,224,255,0.07)';
      rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = on ? '#35e0ff' : 'rgba(53,224,255,0.35)'; g.lineWidth = on ? 6 : 2;
      rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      text(modes.label(k), r.x + r.w / 2, r.y + 38, 38, on ? '#ffffff' : '#8fc4dc');
      text(`[${i + 1}]`, r.x + r.w / 2, r.y + 72, 24, on ? '#9fe8ff' : '#5f8aa0', 'center', 'normal');
    });
    text(modes.blurb(game.mode), W / 2, 456, 30, '#cfe8ff', 'center', 'normal');
    text('Keys 1 / 2 / 3 or left / right   |   click   |   Xbox: d-pad or LB / RB   |   Quest: thumbstick left / right', W / 2, 492, 22, '#7fb6d6', 'center', 'normal');

    // launch button
    const bx = W / 2 - 250, by = 520, bw = 500, bh = 96;
    g.fillStyle = pulse ? 'rgba(53,224,255,0.30)' : 'rgba(53,224,255,0.16)';
    rrect(bx, by, bw, bh, 20); g.fill();
    g.strokeStyle = '#35e0ff'; g.lineWidth = pulse ? 6 : 3; rrect(bx, by, bw, bh, 20); g.stroke();
    text(game.destroyed ? 'LAUNCH AGAIN' : 'LAUNCH', W / 2, by + bh / 2 + 2, 60, '#ffffff');
    text('Enter / Space   |   Xbox: A or a trigger   |   Quest: pull either trigger', W / 2, 646, 26, '#9fd8ee', 'center', 'normal');

    // controls summary: three columns
    const cols = [
      ['KEYBOARD + MOUSE', ['W / S  throttle', 'Arrows / drag  steer', 'Q / E  roll', 'F, Ctrl or right-click  fire', 'Space  boost', 'V  drift   |   T  target']],
      ['XBOX PAD', ['Right stick  steer', 'Left stick  throttle / roll', 'RT  fire        A  boost', 'B  drift        Y  target', 'LB / RB  roll', 'D-pad  look around']],
      ['QUEST', ['Right hand: aim = steer', 'Right trigger  fire', 'Left stick  throttle', 'Left trigger  boost', 'X / Y  drift', 'A / B  target']],
    ];
    const cw = (W - 80) / 3, top = 676;
    cols.forEach(([head, lines], i) => {
      const cx = 40 + cw * i;
      g.fillStyle = 'rgba(53,224,255,0.07)'; rrect(cx + 8, top, cw - 16, 218, 16); g.fill();
      text(head, cx + cw / 2, top + 28, 28, '#35e0ff');
      lines.forEach((ln, j) => text(ln, cx + 28, top + 68 + j * 29, 24, '#d6ecfa', 'left', 'normal'));
    });
    text('DRIFT: engine off, you keep your momentum and can swing round to shoot backwards.', W / 2, 920, 24, '#7fb6d6', 'center', 'normal');
    tex.needsUpdate = true;
  }

  // --- State changes ---
  let sinceMenu = 0, deathTimer = 0, armed = false, lastNav = 0;
  function openMenu(destroyed) {
    game.state = 'menu';
    game.destroyed = destroyed;
    if (destroyed) game.best = Math.max(game.best, game.kills);
    sinceMenu = 0; armed = false; drawnKey = '';
    panel.visible = true;
    ctx.entities.emit('menuOpen', {});
  }
  function launch() {
    audio.start(); // a click / key press is the browser's cue that sound is allowed
    game.state = 'playing';
    game.kills = 0; game.sortieTime = 0; game.destroyed = false; deathTimer = 0;
    panel.visible = false;
    onLaunch();                                   // main.js: put the ship back at the start
    ctx.applyMode(game.mode);                     // switch on the ships this mode needs (and their teams)
    ctx.player.respawn();                         // full shields + hull, fresh opponents (via playerRespawn)
    ctx.entities.emit('launch', {});
  }

  ctx.entities.on('enemyDestroyed', (e) => { if (game.state === 'playing' && e.byPlayer) game.kills++; });

  // --- Choosing the mode ---
  function setMode(i) {
    const k = modeKeys[(i + modeKeys.length) % modeKeys.length];
    if (k === game.mode) return;
    game.mode = k;
    try { localStorage.setItem('vrstar.mode', k); } catch (e) { /* fine */ }
    audio.select();
  }
  const step = (d) => setMode(modeKeys.indexOf(game.mode) + d);
  window.addEventListener('keydown', (e) => {
    if (game.state !== 'menu' || e.repeat) return;
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (n && +n[1] <= modeKeys.length) setMode(+n[1] - 1);
    else if (e.code === 'ArrowLeft') step(-1);
    else if (e.code === 'ArrowRight') step(1);
  });
  // Where on the panel (canvas pixels) did a click land? Null if it missed the panel.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function panelPoint(e) {
    const r = element.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    camera.updateMatrixWorld(); panel.updateMatrixWorld(true);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(panel)[0];
    return hit && hit.uv ? { x: hit.uv.x * W, y: (1 - hit.uv.y) * H } : null;
  }
  element.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || game.state !== 'menu' || !armed) return;
    const p = panelPoint(e);
    const i = p ? modeRects.findIndex((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) : -1;
    if (i >= 0) setMode(i); else launch();   // a click on a mode picks it; anywhere else launches
  });
  // Browsers want a real click / key press before they allow sound: any of them unlocks it.
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => audio.start());

  openMenu(false);

  return {
    game,
    // Called every frame (from main.js, before flight). Returns true while the launch screen owns the controls.
    update(dt, inVR) {
      if (game.state === 'playing') {
        game.sortieTime += dt;
        if (ctx.player.dead) {
          deathTimer += dt;
          if (deathTimer >= L.afterDeathDelay) openMenu(true);
        }
        return false;
      }
      sinceMenu += dt;
      const c = ctx.controls;
      // Pad / Quest left-right on the menu (an edge: once per push, then it must return to centre).
      const nav = Math.abs(c.menuNav) > 0.6 ? Math.sign(c.menuNav) : 0;
      if (nav && nav !== lastNav) step(nav);
      lastNav = nav;
      const pressed = c.fire || c.boost;
      if (!pressed && sinceMenu > L.armDelay) armed = true; // buttons must be let go first (you were probably firing)
      if (armed && pressed) { launch(); return false; }
      size(inVR);
      draw(Math.floor(sinceMenu * 2) % 2);
      return true;
    },
  };
}
