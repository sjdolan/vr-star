// ---------------------------------------------------------------------------
// launchScreen.js - the title / launch screen, and the game's simple state.
//
//   ctx.game.state is 'menu' (launch screen showing, ship parked) or 'playing'.
//   The game starts on the launch screen. Pick a mode and the number of lives (the same for every pilot),
//   then launch. When the match is over (see match.js) the screen fades back in with the result.
//
// The screen is a flat panel floating in front of your eyes (a child of the ship, drawn on
// top of everything), so it reads the same on a PC monitor and inside the Quest headset.
// Ship (Talon / corvette): C key, Xbox B, Quest X or Y, or click.
// Pick the game mode first (1v1 duel, 2v2 team, free-for-all): keys 1 / 2 / 3 or Left / Right arrows,
// click a mode, Xbox d-pad or LB / RB left / right, Quest thumbstick left / right.
// Launch with: Enter / Space / F / Ctrl / mouse click, Xbox A or triggers, or either Quest trigger.
// Emits: menuOpen, launch.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;
const W = 1280, H = 960;

export function createLaunchScreen({ ship, camera, element, ctx, audio, modes, match, onLaunch }) {
  const L = CONFIG.launch;
  const modeKeys = modes.keys;
  let saved = null;
  try { saved = localStorage.getItem('vrstar.mode'); } catch (e) { /* storage may be blocked: fine */ }
  const MC = CONFIG.match;
  let savedLives = NaN;
  try { savedLives = parseInt(localStorage.getItem('vrstar.lives'), 10); } catch (e) { /* fine */ }
  // game.result is null on a fresh start, or { outcome: 'win' | 'lose' | 'draw', names } after a match.
  let savedRhythm = null;
  try { savedRhythm = localStorage.getItem('vrstar.rhythm'); } catch (e) { /* fine */ }
  let savedShip = null;
  try { savedShip = localStorage.getItem('vrstar.ship'); } catch (e) { /* fine */ }
  const shipKeys = Object.keys(CONFIG.classes.list);
  const game = { state: 'menu', ship: shipKeys.includes(savedShip) ? savedShip : CONFIG.classes.default, rhythm: savedRhythm === null ? !!CONFIG.rhythm.enabled : savedRhythm === '1', kills: 0, best: 0, sortieTime: 0, result: null, livesLost: 0, mode: modeKeys.includes(saved) ? saved : CONFIG.modes.default,
    lives: savedLives >= MC.livesMin && savedLives <= MC.livesMax ? savedLives : MC.livesDefault };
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
  const livesDown = { x: 150, y: 520, w: 60, h: 56 }, livesUp = { x: 285, y: 520, w: 60, h: 56 };
  const shipRect = { x: 370, y: 508, w: 400, h: 70 };
  const rhythmRect = { x: 790, y: 508, w: 450, h: 70 };
  let drawnKey = '';
  function draw(pulse) {
    const key = `${game.mode}|${game.ship}|${game.rhythm}|${game.lives}|${game.result && game.result.outcome}|${game.kills}|${game.best}|${Math.round(game.sortieTime)}|${pulse}`;
    if (key === drawnKey) return;
    drawnKey = key;
    g.clearRect(0, 0, W, H);
    // backdrop
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(4,12,28,0.985)'); bg.addColorStop(1, 'rgba(2,6,16,0.985)');
    g.fillStyle = bg; rrect(8, 8, W - 16, H - 16, 28); g.fill();
    const R = game.result, rc = !R ? '#35e0ff' : R.outcome === 'win' ? '#5dff8a' : R.outcome === 'lose' ? '#ff5a4a' : '#ffd34a';
    g.strokeStyle = rc; g.lineWidth = 4; rrect(8, 8, W - 16, H - 16, 28); g.stroke();

    // title
    g.save();
    g.shadowColor = '#35e0ff'; g.shadowBlur = 24;
    text(L.title, W / 2, 90, 96, '#e8f8ff');
    g.restore();
    text(L.subtitle, W / 2, 158, 30, '#7fb6d6', 'center', 'normal');

    // result banner (after a match) or a one-line prompt (first launch)
    if (R) {
      const head = R.outcome === 'win' ? 'VICTORY' : R.outcome === 'lose' ? 'DEFEATED' : 'DRAW';
      text(head, W / 2, 222, 56, rc);
      const m = Math.floor(game.sortieTime / 60), s = Math.floor(game.sortieTime % 60);
      text(R.names ? `Last standing: ${R.names}` : 'Nobody was left standing', W / 2, 266, 28, '#e4f2ff', 'center', 'normal');
      text(`Enemies downed: ${game.kills}   |   Lives lost: ${game.livesLost}   |   Match time ${m}:${String(s).padStart(2, '0')}   |   Best: ${game.best}`, W / 2, 302, 26, '#bcd6ea', 'center', 'normal');
    } else {
      text('Choose a game mode and lives, then launch.', W / 2, 250, 32, '#cfe8ff', 'center', 'normal');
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
    text(modes.blurb(game.mode, game.ship), W / 2, 450, 30, '#cfe8ff', 'center', 'normal');
    text('Mode: keys 1 / 2 / 3 or left / right   |   click   |   Xbox: d-pad left / right   |   Quest: stick left / right', W / 2, 482, 21, '#7fb6d6', 'center', 'normal');

    // lives: the same for every pilot, you and the AI
    const ly = 520;
    text('LIVES', 95, ly + 22, 28, '#cfe8ff');
    text('up / down', 95, ly + 52, 16, '#7fb6d6', 'center', 'normal');
    for (const [r, label] of [[livesDown, '-'], [livesUp, '+']]) {
      g.fillStyle = 'rgba(53,224,255,0.14)'; rrect(r.x, r.y, r.w, r.h, 14); g.fill();
      g.strokeStyle = '#35e0ff'; g.lineWidth = 3; rrect(r.x, r.y, r.w, r.h, 14); g.stroke();
      text(label, r.x + r.w / 2, r.y + r.h / 2 + 2, 44, '#ffffff');
    }
    text(String(game.lives), 247, ly + 28, 52, '#ffffff');
    // ship choice: the Talon fighter or the corvette
    {
      const r = shipRect, C = CONFIG.classes.list[game.ship], corv = game.ship === 'corvette';
      g.fillStyle = corv ? 'rgba(255,176,64,0.24)' : 'rgba(53,224,255,0.14)';
      rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = corv ? '#ffb040' : '#35e0ff'; g.lineWidth = 5; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      text(`SHIP: ${C.label}`, r.x + r.w / 2, r.y + 26, 34, '#ffffff');
      text('C key  |  Xbox B  |  Quest X / Y  |  click', r.x + r.w / 2, r.y + 54, 17, corv ? '#ffd9a0' : '#9fe8ff', 'center', 'normal');
    }
    // rhythm switch: fire only on the beat of synthwave music (see CONFIG.rhythm)
    {
      const r = rhythmRect, on = game.rhythm;
      g.fillStyle = on ? 'rgba(255,92,240,0.28)' : 'rgba(53,224,255,0.07)';
      rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = on ? '#ff5cf0' : 'rgba(53,224,255,0.35)'; g.lineWidth = on ? 5 : 2;
      rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      text(`RHYTHM MODE: ${on ? 'ON' : 'OFF'}`, r.x + r.w / 2, r.y + 26, 32, on ? '#ffffff' : '#8fc4dc');
      text('fire on the beat  |  R key  |  Xbox Y  |  Quest A / B', r.x + r.w / 2, r.y + 54, 17, on ? '#ffc8f8' : '#5f8aa0', 'center', 'normal');
    }

    // launch button
    const bx = W / 2 - 250, by = 584, bw = 500, bh = 80;
    g.fillStyle = pulse ? 'rgba(53,224,255,0.30)' : 'rgba(53,224,255,0.16)';
    rrect(bx, by, bw, bh, 20); g.fill();
    g.strokeStyle = '#35e0ff'; g.lineWidth = pulse ? 6 : 3; rrect(bx, by, bw, bh, 20); g.stroke();
    text(R ? 'LAUNCH AGAIN' : 'LAUNCH', W / 2, by + bh / 2 + 2, 56, '#ffffff');
    text('Enter / Space   |   Xbox: A or a trigger   |   Quest: pull either trigger', W / 2, 686, 24, '#9fd8ee', 'center', 'normal');

    // controls summary: three columns
    const cols = [
      ['KEYBOARD + MOUSE', ['W / S  throttle', 'Arrows / drag  steer', 'Q / E  roll', 'F, Ctrl or right-click  fire', 'Space  boost', 'I K J L  thrusters', 'V  drift   |   T  target']],
      ['XBOX PAD', ['Right stick  steer', 'Left stick  throttle / roll', 'RT  fire        A  boost', 'B  drift        Y  target', 'LB / RB  roll', 'D-pad  thrusters', 'L-stick click + R stick  look']],
      ['QUEST', ['Right hand: aim = steer', 'Right trigger  fire', 'Left stick  throttle', 'Left trigger  boost', 'X / Y  drift', 'A / B  target']],
    ];
    const cw = (W - 80) / 3, top = 712;
    cols.forEach(([head, lines], i) => {
      const cx = 40 + cw * i;
      g.fillStyle = 'rgba(53,224,255,0.07)'; rrect(cx + 8, top, cw - 16, 190, 16); g.fill();
      text(head, cx + cw / 2, top + 24, 26, '#35e0ff');
      lines.forEach((ln, j) => text(ln, cx + 28, top + 56 + j * 26, 22, '#d6ecfa', 'left', 'normal'));
    });
    if (game.rhythm) text('RHYTHM: fire only as the ring closes on the beat. Off-beat presses jam your guns. [ and ] adjust the sync.', W / 2, 940, 21, '#ff9af4', 'center', 'normal');
    else if (game.ship === 'corvette') text('CORVETTE SEATS: keys 1 pilot / 2 dorsal turret / 3 ventral turret (Tab = next)  |  Xbox: Start  |  Quest: click a thumbstick', W / 2, 940, 19, '#ffd9a0', 'center', 'normal');
    else text('DRIFT: engine off, you keep your momentum and can swing round to shoot backwards.', W / 2, 940, 22, '#7fb6d6', 'center', 'normal');
    tex.needsUpdate = true;
  }

  // --- State changes ---
  let sinceMenu = 0, armed = false, lastNav = 0, lastNavY = 0, lastTarget = true, lastDrift = true;
  function openMenu(result) {
    game.state = 'menu';
    game.result = result;
    if (result) game.best = Math.max(game.best, game.kills);
    sinceMenu = 0; armed = false; drawnKey = '';
    panel.visible = true;
    if (ctx.classes) ctx.classes.restore();       // (before Rhythm mode puts its pacing back: they stack)
    if (ctx.rhythm) ctx.rhythm.stop();
    ctx.entities.emit('menuOpen', {});
  }
  function launch() {
    audio.start(); // a click / key press is the browser's cue that sound is allowed
    game.state = 'playing';
    game.kills = 0; game.sortieTime = 0; game.result = null; game.livesLost = 0;
    panel.visible = false;
    onLaunch();                                   // main.js: put the ship back at the start
    ctx.applyMode(game.mode, game.ship);                     // switch on the ships this mode needs (and their teams)
    ctx.player.respawn();                         // full shields + hull
    match.start(game.lives);                      // everyone gets their lives; the AI ships appear (via matchStart)
    ctx.rhythm.begin(game.rhythm);                // rhythm mode: start the music and the beat clock (or leave it off)
    ctx.classes.apply(game.ship);                 // your ship's class numbers go on top of the pacing
    ctx.entities.emit('launch', {});
  }

  ctx.entities.on('playerDestroyed', () => { if (game.state === 'playing') game.livesLost++; });
  ctx.finishMatch = (result) => openMenu(result); // match.js calls this when the match is over
  ctx.entities.on('enemyDestroyed', (e) => { if (game.state === 'playing' && e.byPlayer) game.kills++; });

  // --- Choosing the mode ---
  function setMode(i) {
    const k = modeKeys[(i + modeKeys.length) % modeKeys.length];
    if (k === game.mode) return;
    game.mode = k;
    try { localStorage.setItem('vrstar.mode', k); } catch (e) { /* fine */ }
    audio.select();
  }
  function setLives(n) {
    n = Math.max(MC.livesMin, Math.min(MC.livesMax, n));
    if (n === game.lives) return;
    game.lives = n;
    try { localStorage.setItem('vrstar.lives', String(n)); } catch (e) { /* fine */ }
    audio.select();
  }
  function setRhythm(on) {
    if (on === game.rhythm) return;
    game.rhythm = on;
    try { localStorage.setItem('vrstar.rhythm', on ? '1' : '0'); } catch (e) { /* fine */ }
    audio.select();
  }
  function setShip(i) {
    const k = shipKeys[(i + shipKeys.length) % shipKeys.length];
    if (k === game.ship) return;
    game.ship = k;
    try { localStorage.setItem('vrstar.ship', k); } catch (e) { /* fine */ }
    audio.select();
  }
  const step = (d) => setMode(modeKeys.indexOf(game.mode) + d);
  window.addEventListener('keydown', (e) => {
    if (game.state !== 'menu' || e.repeat) return;
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (n && +n[1] <= modeKeys.length) setMode(+n[1] - 1);
    else if (e.code === 'KeyR') setRhythm(!game.rhythm);
    else if (e.code === 'KeyC') setShip(shipKeys.indexOf(game.ship) + 1);
    else if (e.code === 'ArrowLeft') step(-1);
    else if (e.code === 'ArrowRight') step(1);
    else if (e.code === 'ArrowUp' || e.code === 'Equal' || e.code === 'NumpadAdd') setLives(game.lives + 1);
    else if (e.code === 'ArrowDown' || e.code === 'Minus' || e.code === 'NumpadSubtract') setLives(game.lives - 1);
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
    const inR = (r) => p && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    if (i >= 0) setMode(i);
    else if (inR(livesDown)) setLives(game.lives - 1);
    else if (inR(livesUp)) setLives(game.lives + 1);
    else if (inR(rhythmRect)) setRhythm(!game.rhythm);
    else if (inR(shipRect)) setShip(shipKeys.indexOf(game.ship) + 1);
    else launch();   // a click on a mode picks it; anywhere else launches
  });
  // Browsers want a real click / key press before they allow sound: any of them unlocks it.
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => audio.start());

  openMenu(null);

  return {
    game,
    // Called every frame (from main.js, before flight). Returns true while the launch screen owns the controls.
    update(dt, inVR) {
      if (game.state === 'playing') {
        game.sortieTime += dt;
        return false; // (match.js decides when the match is over and brings the menu back)
      }
      sinceMenu += dt;
      const c = ctx.controls;
      // Pad / Quest left-right on the menu (an edge: once per push, then it must return to centre).
      const nav = Math.abs(c.menuNav) > 0.6 ? Math.sign(c.menuNav) : 0;
      if (nav && nav !== lastNav) step(nav);
      lastNav = nav;
      const navY = Math.abs(c.menuNavY) > 0.6 ? Math.sign(c.menuNavY) : 0;
      if (navY && navY !== lastNavY) setLives(game.lives + navY);
      lastNavY = navY;
      if (c.targetNext && !lastTarget) setRhythm(!game.rhythm);   // Xbox Y / Quest A or B
      lastTarget = !!c.targetNext;
      if (c.driftToggle && !lastDrift) setShip(shipKeys.indexOf(game.ship) + 1);   // Xbox B / Quest X or Y
      lastDrift = !!c.driftToggle;
      const pressed = c.fire || c.boost;
      if (!pressed && sinceMenu > L.armDelay) armed = true; // buttons must be let go first (you were probably firing)
      if (armed && pressed) { launch(); return false; }
      size(inVR);
      draw(Math.floor(sinceMenu * 2) % 2);
      return true;
    },
  };
}
