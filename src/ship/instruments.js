// ---------------------------------------------------------------------------
// instruments.js - the cockpit dash: a 3D flight stick (right) and throttle (left) that move with
// your input, and warm-orange holographic instrument panels:
//   right wing : SHIELD, HULL and LIVES
//   centre     : TARGET display (wireframe hologram of the locked ship, range, closing speed,
//                shield/hull) and a RADAR disc
//   left wing  : SPEED, throttle, boost / drift lamps and the SQUAD list (wingmen + opponents)
//
// Everything is a child of the ship, in world space (no screen overlays), so it works in VR: the
// panels are canvases on small planes, redrawn only when their numbers change (the radar 20x/s).
// Original design: it borrows only the idea of orange holographic panels on a dark canopy frame.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { metalTexture, uvBox, onCockpitPalette } from './textures.js';

const C = CONFIG.cockpit;
const COL = C.colors;
const BG = 'rgba(14,6,2,0.93)';
const FONT = (px, w = 'bold') => `${w} ${px}px system-ui, sans-serif`;

// ---- little canvas helpers ------------------------------------------------
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { c, g, tex, w, h };
}

// Dark glassy background, faint scan lines and corner brackets.
function frame(cv, title) {
  const { g, w, h } = cv;
  g.clearRect(0, 0, w, h);
  g.fillStyle = BG; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,150,40,0.045)';
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  g.strokeStyle = COL.dim; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 10);
  g.strokeStyle = COL.main; g.lineWidth = 4; g.lineCap = 'square';
  const a = 22, m = 5;
  for (const [x, y, sx, sy] of [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]]) {
    g.beginPath(); g.moveTo(x + sx * a, y); g.lineTo(x, y); g.lineTo(x, y + sy * a); g.stroke();
  }
  if (title) {
    g.font = FONT(20); g.fillStyle = COL.main; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(title, 18, 26);
    g.fillStyle = COL.dim; g.fillRect(18 + g.measureText(title).width + 10, 25, w - 52 - g.measureText(title).width, 2);
  }
}

// A row of little blocks that fill from the left (the "holographic" gauge look).
function segBar(g, x, y, w, h, frac, col, n = 20, dim = 'rgba(255,150,40,0.16)') {
  const gap = 3, sw = (w - gap * (n - 1)) / n;
  const lit = Math.round(Math.max(0, Math.min(1, frac)) * n);
  for (let i = 0; i < n; i++) { g.fillStyle = i < lit ? col : dim; g.fillRect(x + i * (sw + gap), y, sw, h); }
}

// Draws text with a few "px" tweaks.
function text(g, str, x, y, px, col, align = 'left', weight = 'bold', maxW = undefined) {   // maxW: squeeze a long line to this width
  g.font = FONT(px, weight); g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle';
  g.fillText(str, x, y, maxW);
}

// ---- mounting a canvas panel on the dash ----------------------------------
const bezelTex = metalTexture();
const bezelMat = new THREE.MeshLambertMaterial({ map: bezelTex, color: 0xa8b8b4, emissive: 0x0c1110 });
onCockpitPalette((P) => { bezelMat.color.setHex(P ? 0xffffff : 0xa8b8b4); bezelMat.emissive.setHex(P ? P.glow : 0x0c1110); });
const screwMat = new THREE.MeshLambertMaterial({ color: 0x9aa7a3 });
function mountPanel(parent, { pos, yaw = 0, tilt = -0.5, w, h, cw, ch, pod = true }) {
  const cv = makeCanvas(cw, ch);
  const grp = new THREE.Group();
  grp.position.set(...pos);
  grp.rotation.set(tilt, yaw, 0, 'YXZ');
  if (pod) { // a dark pod behind the glass so the panel looks mounted, not floating
    // (pod + frame bars are one mesh, the four screws another: 2 draw calls instead of 9, which counts twice in VR)
    const parts = [new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.05).translate(0, 0, -0.026)];
    // a chunky bevelled frame around the glass, with corner screws (X3-style armoured display)
    const fb = 0.028, fd = 0.045, fh = 0.05;
    const bars = [
      [0, h / 2 + fb / 2 - 0.004, w + fb * 2, fb, fd], [0, -h / 2 - fb / 2 + 0.004, w + fb * 2, fb, fd],
      [-w / 2 - fb / 2 + 0.004, 0, fb, h, fd], [w / 2 + fb / 2 - 0.004, 0, fb, h, fd],
    ];
    for (const [x, y, bw, bh, bd] of bars) parts.push(uvBox(new THREE.BoxGeometry(bw, bh, bd), bw, bh, bd, 0.2).translate(x, y, bd / 2 - 0.012));
    grp.add(new THREE.Mesh(mergeGeometries(parts), bezelMat));
    const screws = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      screws.push(new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 8).rotateX(Math.PI / 2).translate(sx * (w / 2 + fb / 2 - 0.004), sy * (h / 2 + fb / 2 - 0.004), fd - 0.01));
    }
    grp.add(new THREE.Mesh(mergeGeometries(screws), screwMat));
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, toneMapped: false }));
  mesh.position.z = 0.001;
  grp.add(mesh);
  parent.add(grp);
  cv.group = grp; cv.mesh = mesh; cv.pw = w; cv.ph = h;
  return cv;
}

// ---- the flight stick and the throttle -------------------------------------
const darkMat = new THREE.MeshLambertMaterial({ color: 0x4a5565, emissive: 0x141a22 });
const gripMat = new THREE.MeshLambertMaterial({ color: 0x7d8ba1, emissive: 0x20283a });
const glowDim = new THREE.Color(0x6a3408), glowHot = new THREE.Color(0xffa31a);

function buildStick(parent) {
  const root = new THREE.Group();
  root.position.set(...C.stickPos);
  root.rotation.y = -0.12; // angled a touch toward the pilot
  const base = new THREE.Mesh(mergeGeometries([
    new THREE.CylinderGeometry(0.07, 0.085, 0.07, 16).translate(0, -0.02, 0),
    new THREE.ConeGeometry(0.05, 0.06, 14).translate(0, 0.045, 0),
  ]), darkMat);
  root.add(base);
  const pivot = new THREE.Group();
  pivot.position.y = 0.04;
  root.add(pivot);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.12, 8).translate(0, 0.06, 0), darkMat);
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.075, 4, 10).translate(0, 0.16, 0), gripMat);
  grip.rotation.x = -0.18; // grip leans forward a little
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.03, 0.016), new THREE.MeshBasicMaterial({ color: 0xff5a2a }));
  trigger.position.set(0, 0.17, -0.028);
  const hatMat = new THREE.MeshBasicMaterial({ color: glowDim.getHex() });
  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), hatMat);
  hat.position.set(0, 0.215, -0.006);
  pivot.add(shaft, grip, trigger, hat);
  parent.add(root);
  return { root, pivot, hatMat };
}

function buildThrottle(parent) {
  const root = new THREE.Group();
  root.position.set(...C.throttlePos);
  root.rotation.y = 0.12;
  const plate = new THREE.Mesh(mergeGeometries([
    new THREE.BoxGeometry(0.085, 0.05, 0.3).translate(0, -0.03, 0),
    new THREE.BoxGeometry(0.02, 0.012, 0.26).translate(0, 0.0, 0),
  ]), darkMat);
  root.add(plate);
  // small mark lines along the slot (idle ... full ... boost)
  const marks = [];
  for (let i = 0; i <= 5; i++) marks.push(new THREE.BoxGeometry(0.05, 0.004, 0.006).translate(0, -0.003, -0.12 + i * 0.048));
  root.add(new THREE.Mesh(mergeGeometries(marks), new THREE.MeshBasicMaterial({ color: 0xff9d2e })));
  const pivot = new THREE.Group();
  pivot.position.set(0, 0.0, 0.1); // hinge at the back of the slot
  root.add(pivot);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.026).translate(0, 0.07, 0), darkMat);
  const knob = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.06, 4, 10).translate(0, 0.17, 0), gripMat);
  const hatMat = new THREE.MeshBasicMaterial({ color: glowDim.getHex() });
  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), hatMat);
  hat.position.set(0, 0.2, -0.02);
  pivot.add(arm, knob, hat);
  parent.add(root);
  return { root, pivot, hatMat };
}

// ---- wireframe copy of a target's model (cached per target) ------------------
const wireCache = new WeakMap();
const wireMat = new THREE.LineBasicMaterial({ color: 0xffa83a, transparent: true, opacity: 0.95, toneMapped: false });
function wireFor(t) {
  const model = t.model || t.root;
  if (!model) return null;
  if (wireCache.has(model)) return wireCache.get(model);
  model.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const parts = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.isMeshLambertMaterial) return; // hull only (skips glows and shield bubbles)
    const g = o.geometry.clone().toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    parts.push(g);
  });
  let lines = null;
  if (parts.length) {
    const merged = mergeGeometries(parts);
    const edges = new THREE.EdgesGeometry(merged, 24);
    merged.computeBoundingSphere();
    const r = merged.boundingSphere.radius || 1;
    edges.scale(C.wireRadius / r, C.wireRadius / r, C.wireRadius / r);
    edges.translate(...merged.boundingSphere.center.clone().multiplyScalar(-C.wireRadius / r).toArray());
    lines = new THREE.LineSegments(edges, wireMat);
  }
  wireCache.set(model, lines);
  return lines;
}

// ---- the whole instrument set -----------------------------------------------
export function createInstruments(ship) {
  let myTeam = null;   // your team name (set each frame), so the squad list can show friends
  const root = new THREE.Group();
  root.name = 'instruments';
  ship.add(root);

  // --- Dash body: a wedge across the front, merged into one mesh, plus lamps along its top lip ---
  const prof = new THREE.Shape(); // side view: x = distance forward (z), y = height: a sloping wedge up to the glare lip
  const pts = [[0.45, -1.1], [0.45, -0.64], [0.56, -0.57], [0.68, -0.5], [0.8, -0.265], [0.86, -0.245], [1.05, -0.245], [1.05, -1.1]];
  prof.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) prof.lineTo(p[0], p[1]);
  const dg = new THREE.ExtrudeGeometry(prof, { depth: 1.7, bevelEnabled: false });
  dg.rotateY(Math.PI / 2); // profile x -> -z (forward), extrusion -> x
  dg.translate(-0.85, 0, 0);
  const dashTex = metalTexture().clone(); dashTex.repeat.set(3, 3); dashTex.needsUpdate = true;
  const dashMat = new THREE.MeshLambertMaterial({ map: dashTex, color: 0x8a9a96, emissive: 0x0b1010, side: THREE.DoubleSide });
  onCockpitPalette((P) => { dashMat.color.setHex(P ? 0xffffff : 0x8a9a96); dashMat.emissive.setHex(P ? P.glow : 0x0b1010); });
  root.add(new THREE.Mesh(dg, dashMat));

  const lamps = [], lampCols = [];
  const lampColors = [0xff8a1a, 0x58d8ff, 0xff8a1a, 0x7dff6b, 0xff8a1a];
  for (let i = 0; i < 30; i++) {
    const x = -0.66 + i * (1.32 / 29);
    if (Math.abs(x) < 0.02) continue;
    const g = new THREE.BoxGeometry(0.012, 0.006, 0.012).translate(x, -0.252, -0.84);
    const col = new THREE.Color(lampColors[(i * 7) % lampColors.length]).multiplyScalar(i % 3 === 0 ? 0.5 : 1);
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { arr[k * 3] = col.r; arr[k * 3 + 1] = col.g; arr[k * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    lamps.push(g);
  }
  root.add(new THREE.Mesh(mergeGeometries(lamps), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));

  // --- Panels ---
  const right = mountPanel(root, { pos: [0.55, -0.325, -0.66], yaw: -0.55, w: 0.27, h: 0.2025, cw: 384, ch: 288 });
  const left = mountPanel(root, { pos: [-0.55, -0.325, -0.66], yaw: 0.55, w: 0.27, h: 0.2025, cw: 384, ch: 288 });
  const targetP = mountPanel(root, { pos: [-0.11, -0.385, -0.735], w: 0.33, h: 0.22, cw: 384, ch: 256 });
  const radarP = mountPanel(root, { pos: [0.2, -0.385, -0.735], w: 0.22, h: 0.22, cw: 256, ch: 256 });

  // --- Sticks ---
  const stick = buildStick(root), thr = buildThrottle(root);
  const sm = { pitch: 0, roll: 0 };

  // --- Target hologram holder: sits just above the target panel glass ---
  const holo = new THREE.Group();
  holo.rotation.x = 0.55; // view the model from above and behind, so a ship flying away has its nose pointing up the display
  holo.position.set((100 - 192) / 384 * 0.33, (128 - 118) / 256 * 0.22, 0.035);
  targetP.group.add(holo);
  let wire = null, wireTarget = null;
  const relQ = new THREE.Quaternion(), invShip = new THREE.Quaternion();

  // ---------- RIGHT: shield, hull, lives ----------
  let rKey = '';
  function drawRight(def, t, lives, out) {
    const shDown = def.shield <= 0, blink = shDown && Math.sin(t * 10) > 0;
    const key = `${lives}|${out}|${Math.ceil(def.shield)}|${Math.ceil(def.hull)}|${blink}`;
    if (key === rKey) return;
    rKey = key;
    const g = right.g;
    frame(right, 'DEFENCES');
    const sp = def.shield / def.maxShield, hp = def.hull / def.maxHull;
    if (lives !== undefined) { // LIVES in the header row (the stick can hide the bottom of this panel): one pip per life, the current one included
      if (out) text(g, 'OUT', 362, 26, 20, COL.warn, 'right');
      else if (lives <= 5) { text(g, 'LIVES', 232, 26, 16, COL.dim, 'right'); g.fillStyle = COL.main; for (let i = 0; i < lives; i++) { g.beginPath(); g.arc(352 - i * 26, 26, 9, 0, 7); g.fill(); } }
      else text(g, `LIVES x${lives}`, 362, 26, 22, COL.main, 'right');
    }
    text(g, 'SHIELD', 22, 76, 26, COL.shield);
    text(g, shDown ? (blink ? 'DOWN' : '') : `${Math.round(sp * 100)}%`, 362, 76, 26, shDown ? COL.warn : COL.shield, 'right');
    segBar(g, 22, 94, 340, 50, sp, COL.shield, 20, 'rgba(88,216,255,0.13)');
    const hc = hp < 0.35 ? COL.warn : COL.main;
    text(g, 'HULL', 22, 180, 26, hc);
    text(g, `${Math.round(hp * 100)}%`, 362, 180, 26, hc, 'right');
    segBar(g, 22, 198, 340, 50, hp, hc, 20, hp < 0.35 ? 'rgba(255,74,58,0.14)' : 'rgba(255,150,40,0.16)');
    right.tex.needsUpdate = true;
  }

  // ---------- LEFT: speed, throttle, lamps, squad ----------
  let lKey = '';
  function drawLeft(s, throttle, others, matchOn, alt, P) {
    const sq = others.map((f) => `${f.name}${f.lives}${f.out ? 'o' : ''}${f.dead ? 'x' : Math.ceil(f.shield) + '.' + Math.ceil(f.hull)}`).join('|');
    const key = `${alt === null ? '-' : Math.round(alt / 5)}|${Math.round(s.velSpeed / 2)}|${Math.round(throttle * 40)}|${s.boosting}${Math.round(s.boostCharge * 26)}|${s.drift}|${s.realigning}|${sq}`;
    if (key === lKey) return;
    lKey = key;
    const g = left.g;
    frame(left, 'FLIGHT');
    text(g, String(Math.round(s.velSpeed)), 22, 68, 46, COL.main);
    text(g, 'm/s', 22 + g.measureText(String(Math.round(s.velSpeed))).width + 8, 78, 20, COL.dim);
    if (alt !== null) { // altitude above the planet: amber near the atmosphere, red inside it
      const col = alt < P.entryAlt ? COL.warn : alt < P.entryAlt + 500 ? '#ffd34a' : COL.main;
      const a = Math.max(0, alt), v = a >= 10000 ? (a / 1000).toFixed(1) : String(Math.round(a)), u = a >= 10000 ? 'km' : 'm';
      text(g, 'ALT', 362, 40, 16, COL.dim, 'right');
      text(g, u, 362, 78, 20, col, 'right');
      text(g, v, 362 - g.measureText(u).width - 8, 70, 34, col, 'right');
    }
    text(g, 'THR', 22, 112, 20, COL.main);
    segBar(g, 80, 100, 282, 24, throttle, COL.main, 20);
    const lamp = (x, label, on, col) => {
      g.fillStyle = on ? col : 'rgba(255,150,40,0.10)'; g.fillRect(x, 134, 104, 26);
      text(g, label, x + 52, 148, 17, on ? '#140800' : COL.dim, 'center');
    };
    // the boost lamp doubles as its charge gauge: it drains while you boost and fills again after (red when nearly empty)
    g.fillStyle = 'rgba(255,150,40,0.10)'; g.fillRect(22, 134, 104, 26);
    g.fillStyle = s.boostCharge < 0.25 ? COL.warn : s.boosting ? COL.main : COL.dim; g.fillRect(22, 134, 104 * s.boostCharge, 26);
    text(g, 'BOOST', 74, 148, 17, s.boostCharge > 0.6 && s.boosting ? '#140800' : '#ffe9cc', 'center');
    lamp(134, s.realigning ? 'REALIGN' : 'DRIFT', s.drift || s.realigning, COL.shield);
    lamp(246, 'ENGINE', !s.drift, COL.friend);
    g.fillStyle = COL.dim; g.fillRect(18, 172, 348, 2);
    text(g, 'SQUAD', 22, 188, 16, COL.dim);
    if (!others.length) text(g, 'NO OTHER SHIPS', 22, 226, 20, COL.dim);
    const step = others.length > 4 ? 14 : 20;   // (a full campaign squad: five rows)
    [...others].sort((a, b) => (b.team === myTeam) - (a.team === myTeam)).slice(0, 5).forEach((f, i) => {
      const y = (step < 20 ? 205 : 208) + i * step, friend = myTeam && f.team === myTeam, col = friend ? COL.friend : COL.warn;
      text(g, f.name, 22, y, step < 20 ? 14 : 16, col, 'left', 'bold', f.lives !== undefined && matchOn ? 110 : 160);
      if (f.lives !== undefined && matchOn) text(g, `x${f.lives}`, 136, y, 15, COL.main);
      if (f.out) { text(g, 'OUT', 190, y, 16, col); return; }
      if (f.dead) { text(g, 'DOWN', 190, y, 16, col); return; }
      segBar(g, 190, y - 7, 172, 6, f.shield / f.maxShield, COL.shield, 10, 'rgba(88,216,255,0.13)');
      segBar(g, 190, y + 1, 172, 6, f.hull / f.maxHull, f.hull / f.maxHull < 0.35 ? COL.warn : COL.main, 10);
    });
    left.tex.needsUpdate = true;
  }

  // ---------- CENTRE-LEFT: target display ----------
  let tKey = '';
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
  function drawTarget(t, range, closing, behind) {
    const hits = t && t.maxHealth ? Math.ceil(t.health) : 0;
    const key = t ? `${t.name}|${Math.round(range / 5)}|${Math.round(closing / 4)}|${Math.ceil(t.shield || 0)}|${Math.ceil(t.hull || 0)}|${hits}|${behind}` : 'none';
    if (key === tKey) return;
    tKey = key;
    const g = targetP.g;
    frame(targetP, 'TARGET');
    // hologram ring on the left
    g.strokeStyle = COL.dim; g.lineWidth = 2;
    g.beginPath(); g.arc(100, 128, 78, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,150,40,0.25)'; g.beginPath(); g.arc(100, 128, 52, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(22, 128); g.lineTo(178, 128); g.moveTo(100, 50); g.lineTo(100, 206); g.stroke();
    if (!t) {
      text(g, 'NO LOCK', 280, 110, 30, COL.dim, 'center');
      text(g, 'T / pad Y to lock', 280, 146, 17, COL.dim, 'center', 'normal');
    } else {
      text(g, t.name || 'TARGET', 200, 62, 30, '#ffd34a', 'left', 'bold', targetP.g.canvas.width - 212);
      text(g, `RNG  ${Math.round(range / 5) * 5} m`, 200, 98, 22, COL.main);
      text(g, behind ? 'BEHIND YOU' : `CLS  ${closing >= 0 ? '+' : ''}${Math.round(closing / 4) * 4} m/s`, 200, 126, 20, behind ? COL.warn : COL.main);
      if (t.maxShield) {
        text(g, 'SH', 200, 164, 18, COL.shield);
        segBar(g, 238, 154, 126, 18, t.shield / t.maxShield, COL.shield, 12, 'rgba(88,216,255,0.13)');
        const hc = t.hull / t.maxHull < 0.35 ? COL.warn : COL.main;
        text(g, 'HULL', 200, 196, 18, hc);
        segBar(g, 250, 186, 114, 18, t.hull / t.maxHull, hc, 12);
      } else if (t.maxHealth) {
        text(g, `HITS ${hits}/${t.maxHealth}`, 200, 176, 26, COL.main);
      }
      text(g, 'LOCKED', 280, 232, 16, '#ffd34a', 'center');
    }
    targetP.tex.needsUpdate = true;
  }

  // ---------- CENTRE-RIGHT: radar ----------
  let radarClock = 0, panelTurn = 0;
  const lp = new THREE.Vector3();
  function drawRadar(ctx, selected) {
    const g = radarP.g, W = 256, cx = 128, cy = 150, rx = 108, ry = 62, hmax = 70;
    frame(radarP, 'RADAR');
    g.strokeStyle = COL.dim; g.lineWidth = 2;
    for (const k of [1, 0.66, 0.33]) { g.beginPath(); g.ellipse(cx, cy, rx * k, ry * k, 0, 0, 7); g.stroke(); }
    g.strokeStyle = 'rgba(255,150,40,0.3)';
    g.beginPath(); g.moveTo(cx - rx, cy); g.lineTo(cx + rx, cy); g.moveTo(cx, cy - ry); g.lineTo(cx, cy + ry); g.stroke();
    // our own ship, pointing up (forward)
    g.fillStyle = COL.main; g.beginPath(); g.moveTo(cx, cy - 9); g.lineTo(cx + 6, cy + 6); g.lineTo(cx - 6, cy + 6); g.closePath(); g.fill();
    const R = C.radarRange;
    const items = [];
    for (const t of ctx.targets) {
      if (t.dead || (t.active === false)) continue;
      lp.copy(t.position); ship.worldToLocal(lp);
      const d = lp.length();
      let k = 1;
      if (d > R) k = R / d; // beyond the rim: pin to the edge, drawn dim
      const px = cx + lp.x * k / R * rx, py = cy + lp.z * k / R * ry;  // forward (-z) = up the screen
      const hy = Math.max(-1, Math.min(1, lp.y * k / R * 2.2)) * hmax * 0.5;
      items.push({ t, px, py, hy, far: d > R });
    }
    items.sort((a, b) => a.py - b.py); // far ones first so near ones paint over them
    for (const it of items) {
      const friend = ctx.player && it.t.team && it.t.team === ctx.player.team;
      const col = friend ? COL.friend : COL.warn;
      g.globalAlpha = it.far ? 0.45 : 1;
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2;
      g.beginPath(); g.moveTo(it.px, it.py); g.lineTo(it.px, it.py - it.hy); g.stroke(); // stalk: up = above you
      g.beginPath(); g.arc(it.px, it.py, 2.5, 0, 7); g.fill();
      g.fillRect(it.px - 4, it.py - it.hy - 4, 8, 8);
      if (it.t === selected) { g.strokeStyle = '#ffd34a'; g.lineWidth = 2.5; g.strokeRect(it.px - 9, it.py - it.hy - 9, 18, 18); }
      g.globalAlpha = 1;
    }
    text(g, `${(R / 1000).toFixed(1)}km`, W - 16, 238, 15, COL.dim, 'right');
    radarP.tex.needsUpdate = true;
  }

  return {
    object: root,
    update(dt, ctx) {
      const flight = ctx.flight.state, ctl = ctx.controls;
      // ---- stick + throttle follow the input ----
      const k = 1 - Math.exp(-dt * 16);
      sm.pitch += (ctl.pitch - sm.pitch) * k;
      sm.roll += (ctl.roll - sm.roll) * k;
      stick.pivot.rotation.x = sm.pitch * C.stickThrow;   // pull back (nose up) = the stick leans toward you
      stick.pivot.rotation.z = -sm.roll * C.stickThrow;   // roll right = the stick leans right
      stick.hatMat.color.copy(ctl.fire ? glowHot : glowDim);
      thr.pivot.rotation.x = C.throttleIdle + (C.throttleFull - C.throttleIdle) * flight.throttle; // idle = lever back toward you, full = forward
      thr.hatMat.color.copy(flight.boosting ? glowHot : glowDim);

      // The three number panels take turns (one a frame, ~24-30 Hz each in VR): each redraw re-uploads its texture,
      // and three uploads in one frame are a stutter on the Quest.
      panelTurn = (panelTurn + 1) % 3;
      // ---- right panel ----
      const matchOn = !!(ctx.match && ctx.match.active);
      if (ctx.player && panelTurn === 0) drawRight(ctx.player.defenses, ctx.elapsed, matchOn ? ctx.player.lives : undefined, ctx.player.out);

      // ---- left panel ----
      const others = panelTurn === 1 && ctx.ships ? ctx.ships.filter((s) => s !== ctx.player) : [];
      myTeam = ctx.player ? ctx.player.team : null;
      if (panelTurn === 1) drawLeft(flight, flight.throttle, others, matchOn, ctx.planet ? ctx.planet.altitude(ctx.ship.position) : null, ctx.planet);

      // ---- target display ----
      const sel = ctx.targeting ? ctx.targeting.selected : null;
      if (sel && !sel.dead) {
        tmpV.copy(sel.position).sub(ship.position);
        const range = tmpV.length();
        tmpV2.copy(tmpV).normalize();
        const tv = sel.velocity || tmpV.set(0, 0, 0);
        const closing = -(tv.x - flight.velocity.x) * tmpV2.x - (tv.y - flight.velocity.y) * tmpV2.y - (tv.z - flight.velocity.z) * tmpV2.z; // + = closing
        // direction in ship space, to know whether it is behind
        const behind = tmpV2.dot(flight.forward) < 0;
        if (panelTurn === 2) drawTarget(sel, range, closing, behind);
        if (wireTarget !== sel) {
          if (wire) holo.remove(wire);
          wire = wireFor(sel); wireTarget = sel;
          if (wire) holo.add(wire);
        }
        if (wire) { // show how the target is turned relative to us (viewed from behind, like looking at it)
          invShip.copy(ship.quaternion).invert();
          relQ.copy(invShip).multiply((sel.model || sel.root).quaternion);
          wire.quaternion.copy(relQ);
          wire.visible = true;
        }
      } else {
        if (panelTurn === 2) drawTarget(null);
        if (wire) wire.visible = false;
      }

      // ---- radar (20 Hz) ----
      radarClock -= dt;
      if (radarClock <= 0) { radarClock = 1 / C.radarFps; drawRadar(ctx, sel); }
    },
  };
}
