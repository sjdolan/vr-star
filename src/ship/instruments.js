// ---------------------------------------------------------------------------
// instruments.js - the cockpit dash: a 3D flight stick (right) and throttle (left) that move with
// your input, and warm-orange holographic instrument panels:
//   left wing  : speed, altitude, throttle, boost, and every ALLY (the most hurt first)
//   right wing : your shield, hull and lives, and every OPPONENT (the locked one framed, a "!" on those attacking you)
//   centre     : TARGET display (wireframe hologram of the locked ship, closing speed, who it is attacking) and a RADAR disc
//                with the ships, ore, mission objectives and nearby mines
// (Your shield and hull are also beside the crosshair: statusArcs.js. The target's name, range and bars float under it: targeting.js.)
//
// Everything is a child of the ship, in world space (no screen overlays), so it works in VR: the
// panels are canvases on small planes, redrawn only when their numbers change (the radar and the wings have a top rate).
// Original design: it borrows only the idea of orange holographic panels on a dark canopy frame.
// ---------------------------------------------------------------------------
import { bindings } from '../input/bindings.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { metalTexture, uvBox, projectUV, onCockpitPalette, refreshPlate } from './textures.js';

import { stickParts, throttleParts, mountParts, dashTrimParts, fittingMat } from './fittings.js';

const C = CONFIG.cockpit;
const COL = C.colors;
let BG = 'rgba(14,6,2,0.93)';   // (a Collective fighter's screens are indigo: see createInstruments)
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
onCockpitPalette((P) => { bezelMat.color.setHex(P ? P.dash || 0xffffff : 0xa8b8b4); bezelMat.emissive.setHex(P ? P.glow : 0x0c1110); });
const pods = [];   // the frames of all the panels, merged into one mesh by createInstruments
function mountPanel(parent, { pos, yaw = 0, tilt = -0.5, w, h, cw, ch, pod = true }) {
  const cv = makeCanvas(cw, ch);
  const grp = new THREE.Group();
  grp.position.set(...pos);
  grp.rotation.set(tilt, yaw, 0, 'YXZ');
  if (pod) { // a dark pod behind the glass so the panel looks mounted, not floating
    const parts = [new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.05).translate(0, 0, -0.026)];
    // a chunky bevelled frame around the glass, with corner screws (X3-style armoured display)
    const fb = 0.028, fd = 0.045, fh = 0.05;
    const bars = [   // (the side bars end where the top and bottom ones begin: where two bars overlap in one plane, they flicker)
      [0, h / 2 + fb / 2 - 0.004, w + fb * 2 - 0.008, fb, fd], [0, -h / 2 - fb / 2 + 0.004, w + fb * 2 - 0.008, fb, fd],
      [-w / 2 - fb / 2 + 0.004, 0, fb, h - 0.008, fd], [w / 2 + fb / 2 - 0.004, 0, fb, h - 0.008, fd],
    ];
    for (const [x, y, bw, bh, bd] of bars) parts.push(uvBox(new THREE.BoxGeometry(bw, bh, bd), bw, bh, bd, 0.2).translate(x, y, bd / 2 - 0.012));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      parts.push(new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6).rotateX(Math.PI / 2).translate(sx * (w / 2 + fb / 2 - 0.004), sy * (h / 2 + fb / 2 - 0.004), fd - 0.01));
    }
    grp.updateMatrix(); pods.push(mergeGeometries(parts).applyMatrix4(grp.matrix));
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, toneMapped: false }));
  mesh.position.z = 0.001;
  grp.add(mesh);
  parent.add(grp);
  cv.group = grp; cv.mesh = mesh; cv.pw = w; cv.ph = h;
  return cv;
}

// ---- the flight stick and the throttle (their shapes are in fittings.js) -------------------------------------
const glowDim = new THREE.Color(0x6a3408), glowHot = new THREE.Color(0xffa31a);
// Hands-on flying: where your hand goes (from the pivot), and a ring round it while you are not holding on.
const STICK_HANDLE = new THREE.Vector3(0, 0.13, -0.007), THROTTLE_HANDLE = new THREE.Vector3(0, 0.156, 0);
function handleRing(pivot, at, radius, flat) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.0035, 6, 28), new THREE.MeshBasicMaterial({ color: 0x58d8ff, transparent: true, toneMapped: false }));
  m.position.copy(at); if (flat) m.rotation.x = Math.PI / 2; m.visible = false; pivot.add(m);
  return m;
}
function showRing(ring, on, G, time) {
  ring.visible = !!on && !G.held;
  if (ring.visible) { ring.material.opacity = G.near ? 1 : 0.35 + 0.25 * Math.sin(time * 4); ring.scale.setScalar(G.near ? 1.15 : 1); }
}

function buildStick(parent) {
  const root = new THREE.Group(), pivot = new THREE.Group(), P = stickParts();
  root.position.set(...C.stickPos);
  root.rotation.y = -0.12; // angled a touch toward the pilot
  pivot.position.y = 0.04;
  const hatMat = new THREE.MeshBasicMaterial({ color: glowDim.getHex(), toneMapped: false });
  pivot.add(new THREE.Mesh(P.grip, fittingMat()), new THREE.Mesh(P.lit, hatMat));
  root.add(pivot); root.updateMatrix();
  parent.add(root);
  return { root, pivot, hatMat, base: P.base.applyMatrix4(root.matrix) };
}

function buildThrottle(parent) {
  const root = new THREE.Group(), pivot = new THREE.Group(), P = throttleParts();
  root.position.set(...C.throttlePos);
  root.rotation.y = 0.12;
  pivot.position.set(...P.hinge);
  const hatMat = new THREE.MeshBasicMaterial({ color: glowDim.getHex(), toneMapped: false });
  pivot.add(new THREE.Mesh(P.lever, fittingMat()), new THREE.Mesh(P.lit, hatMat));
  root.add(new THREE.Mesh(P.baseLit, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })), pivot); root.updateMatrix();
  parent.add(root);
  return { root, pivot, hatMat, base: P.base.applyMatrix4(root.matrix) };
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
  const root = new THREE.Group();
  root.name = 'instruments';
  const fixed = (m) => { m.userData.inkJoin = true; root.add(m); };   // (these never move: they share one ink outline)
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
  onCockpitPalette((P) => { dashMat.color.setHex(P ? P.dash || 0xffffff : 0x8a9a96); dashMat.emissive.setHex(P ? P.glow : 0x0b1010); refreshPlate(dashTex); });
  // the stick and the throttle stand on brackets that are part of the dash: the same mesh and paint
  const stick = buildStick(root), thr = buildThrottle(root), mounts = [[stick, 'stick'], [thr, 'throttle']].map(([P, name]) => { const M = mountParts(name); for (const k in M) M[k].applyMatrix4(P.root.matrix); return M; });
  fixed(new THREE.Mesh(mergeGeometries([dg, ...mounts.map((M) => projectUV(M.shell, 1))]), dashMat));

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
    g.deleteAttribute('uv'); lamps.push(g.toNonIndexed());
  }
  for (const M of mounts) lamps.push(M.lit);   // (and the light line round each bracket)
  root.add(new THREE.Mesh(mergeGeometries(lamps), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));

  // --- Panels ---
  const right = mountPanel(root, { pos: [0.543, -0.355, -0.647], yaw: -0.55, w: 0.27, h: 0.27, cw: 384, ch: 384 });
  const left = mountPanel(root, { pos: [-0.543, -0.355, -0.647], yaw: 0.55, w: 0.27, h: 0.27, cw: 384, ch: 384 });
  const targetP = mountPanel(root, { pos: [-0.128, -0.385, -0.735], w: 0.33, h: 0.22, cw: 384, ch: 256 });
  // (these two stand 5 mm apart, frames included: where the frames overlapped, they flickered. Check: scripts/test-cockpit-overlaps.mjs)
  const radarP = mountPanel(root, { pos: [0.2, -0.385, -0.735], w: 0.22, h: 0.22, cw: 256, ch: 256 });

  fixed(new THREE.Mesh(mergeGeometries(pods.splice(0)), bezelMat));

  // --- Sticks ---
  const stickRing = handleRing(stick.pivot, STICK_HANDLE, 0.06, true), thrRing = handleRing(thr.pivot, THROTTLE_HANDLE, 0.085, false);
  fixed(new THREE.Mesh(mergeGeometries([stick.base, thr.base, dashTrimParts()]), fittingMat()));   // everything that does not move: one mesh
  const sm = { pitch: 0, yaw: 0, pedals: 0 };

  // --- Target hologram holder: sits just above the target panel glass ---
  const holo = new THREE.Group();
  holo.rotation.x = 0.55; // view the model from above and behind, so a ship flying away has its nose pointing up the display
  holo.position.set((100 - 192) / 384 * 0.33, (128 - 118) / 256 * 0.22, 0.035);
  targetP.group.add(holo);
  let wire = null, wireTarget = null;
  const relQ = new THREE.Quaternion(), invShip = new THREE.Quaternion();

  // ---------- the ship lists (allies on the left wing, opponents on the right) ----------
  const BAR_N = 12;
  const steps = (v, max) => (v <= 0 ? 0 : Math.max(1, Math.round(v / max * BAR_N)));   // what the little bars can show, so tiny changes do not redraw the panel
  const alive = (f) => !f.out && !f.dead;
  // One entry a ship, in the order it is listed. `hurt` = the worst off first (in quarters, so the order does not flicker).
  function listOf(ships, hurt, locked) {
    const rows = ships.map((f, i) => ({ f, i, up: alive(f), s: steps(f.shield, f.maxShield), h: steps(f.hull, f.maxHull),
      locked: f === locked, onMe: !hurt && alive(f) && f.target === ctxPlayer }));
    const q = (r) => (r.f.out ? 100 : r.f.dead ? 50 : hurt ? Math.ceil((r.s + r.h) / (BAR_N / 2)) : 0);
    rows.sort((a, b) => q(a) - q(b) || a.i - b.i);
    rows.key = rows.map((r) => `${r.f.name}${r.f.lives}${r.f.jumped ? 'j' : r.f.out ? 'o' : r.f.dead ? 'x' : `${r.s}.${r.h}`}${r.locked ? 'L' : ''}${r.onMe ? '!' : ''}`).join('|');
    return rows;
  }
  let ctxPlayer = null;
  function drawList(g, title, rows, y0, col, none) {
    const left = rows.filter((r) => !r.f.out).length;
    g.fillStyle = COL.dim; g.fillRect(18, y0, 348, 2);
    text(g, title, 22, y0 + 16, 18, col);
    if (!rows.length) { text(g, none, 22, y0 + 50, 20, COL.dim); return; }
    text(g, String(left), 362, y0 + 16, 20, col, 'right');
    const top = y0 + 30, space = 384 - 12 - top;
    const most = Math.floor(space / C.listMinRow), shown = rows.length > most ? rows.slice(0, most - 1) : rows;
    const rowH = Math.min(C.listMaxRow, space / (shown.length < rows.length ? most : rows.length)), px = Math.min(24, Math.floor(rowH * 0.82));
    shown.forEach((r, i) => {
      const f = r.f, y = top + (i + 0.5) * rowH, bh = Math.max(4, Math.floor(rowH * 0.3));
      if (r.locked) { g.strokeStyle = '#ffd34a'; g.lineWidth = 2; g.strokeRect(14, y - rowH / 2 + 1, 356, rowH - 2); }
      if (r.onMe) text(g, '!', 24, y, px, '#ffd34a', 'center');
      g.globalAlpha = r.up ? 1 : 0.5;
      const lives = f.lives > 1 && f.lives < 50 && !f.out;
      text(g, f.name, 34, y, px, f.sideColor || col, 'left', 'bold', lives ? 178 : 208);
      if (lives) text(g, `x${f.lives}`, 246, y, Math.min(18, px), COL.main, 'right');
      if (!r.up) text(g, f.jumped ? 'JUMPED' : f.out ? 'OUT' : 'DOWN', 362, y, px, col, 'right');
      else {
        segBar(g, 254, y - bh - 1, 108, bh, r.s / BAR_N, COL.shield, BAR_N, 'rgba(88,216,255,0.13)');
        segBar(g, 254, y + 1, 108, bh, r.h / BAR_N, f.hull / f.maxHull < 0.35 ? COL.warn : COL.main, BAR_N);
      }
      g.globalAlpha = 1;
    });
    if (shown.length < rows.length) text(g, `+${rows.length - shown.length} MORE`, 34, top + (shown.length + 0.5) * rowH, px, col);
  }

  // ---------- RIGHT: shield, hull, lives, opponents ----------
  let rKey = '';
  function drawRight(def, t, lives, out, foes, word) {
    const shDown = def.shield <= 0, blink = shDown && Math.sin(t * 10) > 0;
    const sp = def.shield / def.maxShield, hp = def.hull / def.maxHull;
    const key = `${lives}|${out}|${Math.ceil(sp * 100)}|${Math.ceil(hp * 100)}|${blink}|${foes.key}`;
    if (key === rKey) return;
    rKey = key;
    const g = right.g;
    frame(right, lives === undefined ? 'DEFENCES' : '');
    if (lives !== undefined) { // LIVES in the header row: one pip per life, the current one included
      text(g, 'DEFENCES', 18, 26, 20, COL.main);
      if (out) text(g, 'OUT', 362, 26, 20, COL.warn, 'right');
      else if (lives <= 5) { text(g, word, 344 - lives * 24, 26, 18, COL.main, 'right'); g.fillStyle = COL.main; for (let i = 0; i < lives; i++) { g.beginPath(); g.arc(352 - i * 24, 26, 8, 0, 7); g.fill(); } }
      else text(g, `${word} x${lives}`, 362, 26, 20, COL.main, 'right');
    }
    const row = (y, label, f, col, dim, value) => {
      text(g, label, 22, y, 22, col); segBar(g, 112, y - 12, 180, 24, f, col, 15, dim);
      text(g, value, 362, y, 22, col, 'right');
    };
    row(64, 'SHIELD', sp, sp < 0.25 ? COL.warn : COL.shield, 'rgba(88,216,255,0.13)', shDown ? (blink ? 'DOWN' : '') : `${Math.ceil(sp * 100)}%`);
    const low = hp < 0.35;
    row(98, 'HULL', hp, low ? COL.warn : COL.main, low ? 'rgba(255,74,58,0.14)' : 'rgba(255,150,40,0.16)', `${Math.ceil(hp * 100)}%`);
    drawList(g, foes.some((r) => r.f.sideColor) ? 'NOT YOUR FIGHT YET' : 'OPPONENTS', foes, 122, COL.warn, 'NONE IN SIGHT');
    right.tex.needsUpdate = true;
  }

  // ---------- LEFT: speed, altitude, throttle, boost, allies ----------
  let lKey = '';
  function drawLeft(s, throttle, allies, alt, P) {
    const key = `${alt === null ? '-' : Math.round(alt / 5)}|${Math.round(s.velSpeed / 2)}|${Math.round(throttle * 15)}|${s.boosting}${s.boostJammed}${Math.round(s.boostCharge * 15)}|${s.drift}|${s.realigning}|${allies.key}`;
    if (key === lKey) return;
    lKey = key;
    const g = left.g, speed = String(Math.round(s.velSpeed));
    frame(left, 'FLIGHT');
    text(g, speed, 22, 60, 38, COL.main);
    text(g, 'm/s', 22 + g.measureText(speed).width + 6, 67, 18, COL.main);
    const back = throttle < -0.01;
    if (s.drift || s.realigning || back) { // (only there while it is happening)
      g.fillStyle = back && !s.drift && !s.realigning ? '#ffd34a' : COL.shield; g.fillRect(142, 46, 96, 28);
      text(g, s.realigning ? 'REALIGN' : s.drift ? 'DRIFT' : 'REVERSE', 190, 61, 18, '#140800', 'center');
    }
    if (alt !== null) { // altitude above the planet: amber near the atmosphere, red inside it
      const col = alt < P.entryAlt ? COL.warn : alt < P.entryAlt + 500 ? '#ffd34a' : COL.main;
      const a = Math.max(0, alt), v = a >= 10000 ? `${(a / 1000).toFixed(1)} km` : `${Math.round(a)} m`;
      text(g, 'ALT', 250, 62, 18, col); text(g, v, 362, 61, 24, col, 'right', 'bold', 74);
    }
    { const c = back ? '#ffd34a' : COL.main; text(g, back ? 'REV' : 'THR', 22, 90, 18, c); segBar(g, 98, 82, 264, 16, back ? -throttle / CONFIG.flight.reverseMax : throttle, c, 15); }   // (in reverse: how much of full reverse)
    // boost: drains while you hold it, fills again after (red when nearly empty)
    const bc = s.boostCharge < 0.25 ? COL.warn : COL.friend;
    if (s.boostJammed) { text(g, 'BOOST', 22, 111, 18, '#ff5cf0'); g.fillStyle = '#ff5cf0'; g.fillRect(98, 103, 264, 16); text(g, 'JAMMED', 230, 112, 16, '#140800', 'center'); }
    else { text(g, 'BOOST', 22, 111, 18, bc); segBar(g, 98, 103, 264, 16, s.boostCharge, bc, 15, 'rgba(58,255,176,0.13)'); }
    drawList(g, 'ALLIES', allies, 122, COL.friend, 'YOU FLY ALONE');
    left.tex.needsUpdate = true;
  }

  // ---------- CENTRE-LEFT: target display ----------
  let tKey = '';
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
  // who the locked ship is after: { name, col }
  function preyOf(ctx, t) {
    const p = t.target;
    if (!p || p.dead) return { name: 'NO ONE', col: COL.main };
    if (p === ctx.player) return { name: 'YOU', col: COL.warn };
    return { name: p.name || '?', col: ctx.player.team && p.team === ctx.player.team ? COL.friend : COL.main };
  }
  let tWho = null, tNext = 0;
  function drawTarget(ctx, t, closing, behind) {
    const vr = !!ctx.controls.vr, prey = t && !t.ore && t.maxShield ? preyOf(ctx, t) : null;
    const key = t ? `${t.name}|${Math.round(closing / 4)}|${prey && prey.name + prey.col}|${behind}` : `none${vr}`;
    const who = t || null, now = ctx.elapsed;
    if (key === tKey || (tKey && who === tWho && now >= tNext - 1 && now < tNext)) return;
    tKey = key; tWho = who; tNext = now + 1 / C.targetFps;   // (a new target shows at once)
    const g = targetP.g;
    frame(targetP, 'TARGET');
    // hologram ring on the left
    g.strokeStyle = COL.dim; g.lineWidth = 2;
    g.beginPath(); g.arc(100, 128, 78, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,150,40,0.25)'; g.beginPath(); g.arc(100, 128, 52, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(22, 128); g.lineTo(178, 128); g.moveTo(100, 50); g.lineTo(100, 206); g.stroke();
    if (!t) {
      text(g, 'NO LOCK', 280, 110, 30, COL.main, 'center');
      text(g, vr ? `${bindings.short(bindings.vr, 'target')} to lock` : `T / pad ${bindings.short('pad', 'target')} to lock`, 280, 146, 20, COL.main, 'center', 'normal');
    } else {
      text(g, t.name || 'TARGET', 196, 62, 28, '#ffd34a', 'left', 'bold', 172);
      text(g, closing >= 0 ? 'CLOSING' : 'PULLING AWAY', 196, 98, 18, COL.main);
      text(g, `${Math.abs(Math.round(closing / 4) * 4)} m/s`, 196, 124, 26, COL.main);
      if (prey) {
        text(g, 'ATTACKING', 196, 162, 18, COL.main);
        text(g, prey.name, 196, 188, 26, prey.col, 'left', 'bold', 172);
      }
      if (behind) text(g, 'BEHIND YOU', 280, 230, 22, COL.warn, 'center');
    }
    targetP.tex.needsUpdate = true;
  }

  onCockpitPalette((P) => { BG = (P && P.screen) || 'rgba(14,6,2,0.93)'; rKey = lKey = tKey = ''; });   // (and draw them all again)

  // ---------- CENTRE-RIGHT: radar ----------
  let radarClock = 0, panelTurn = 0, leftClock = 0, rightClock = 0;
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
    // Distances are squeezed toward the rim (square root), so a dogfight close by still has room on a wide radar:
    // the three rings are a ninth, four ninths and all of the range.
    const R = C.radarRange, items = [];
    const place = (p, extra) => {
      lp.copy(p); ship.worldToLocal(lp);
      const d = Math.max(1, lp.length()), k = Math.sqrt(Math.min(1, d / R)) / d;   // beyond the rim: pinned to the edge, drawn dim
      items.push({ px: cx + lp.x * k * rx, py: cy + lp.z * k * ry, hy: Math.max(-1, Math.min(1, lp.y * k * 1.6)) * hmax * 0.5, far: d > R, ...extra });   // (forward, -z, = up the screen)
    };
    if (ctx.mines) for (const p of ctx.mines.around(ship.position, C.radarMines)) place(p, { mine: true });
    for (const t of ctx.targets) {
      if (t.dead || t.active === false) continue;
      place(t.position, { t, ore: t.ore, col: t.ore ? '#ffd34a' : ctx.player && t.team && t.team === ctx.player.team ? COL.friend : t.sideColor || COL.warn });
    }
    items.sort((a, b) => a.py - b.py); // far ones first so near ones paint over them
    if (ctx.objective && ctx.objective.marks) for (const a of ctx.objective.marks()) place(a.pos, { goal: a.color });   // (on top)
    for (const it of items) {
      const x = it.px, y = it.py - it.hy;
      if (it.mine) { g.fillStyle = COL.main; g.fillRect(x - 1.5, y - 1.5, 3, 3); continue; }
      g.globalAlpha = it.far ? 0.6 : 1;
      if (it.goal) { // a mission objective: a diamond in its arrow's colour
        g.strokeStyle = it.goal; g.lineWidth = 3;
        g.beginPath(); g.moveTo(x, y - 10); g.lineTo(x + 10, y); g.lineTo(x, y + 10); g.lineTo(x - 10, y); g.closePath(); g.stroke();
      } else {
        g.strokeStyle = g.fillStyle = it.col; g.lineWidth = 2;
        if (it.ore) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); } else {
          g.beginPath(); g.moveTo(x, it.py); g.lineTo(x, y); g.stroke(); // stalk: up = above you
          g.beginPath(); g.arc(x, it.py, 2.5, 0, 7); g.fill();
          g.fillRect(x - 4, y - 4, 8, 8);
        }
        if (it.t === selected) { g.strokeStyle = '#ffd34a'; g.lineWidth = 2.5; g.strokeRect(x - 9, y - 9, 18, 18); }
      }
      g.globalAlpha = 1;
    }
    text(g, `${R / 1000} km`, W - 16, 236, 18, COL.main, 'right');
    radarP.tex.needsUpdate = true;
  }

  return {
    object: root,
    // Where a handle is now, in ship space (hands-on flying: input/grab.js).
    handle(name, out) {
      const P = name === 'stick' ? stick : thr;
      P.pivot.updateMatrix(); P.root.updateMatrix();
      return out.copy(name === 'stick' ? STICK_HANDLE : THROTTLE_HANDLE).applyMatrix4(P.pivot.matrix).applyMatrix4(P.root.matrix);
    },
    // ...and the whole lever: its own space (+Y along it, -Z ahead) in ship space (the pilot's hand on it: ship/pilotBody.js)
    frame(name, out) {
      const P = name === 'stick' ? stick : thr;
      P.pivot.updateMatrix(); P.root.updateMatrix();
      return out.multiplyMatrices(P.root.matrix, P.pivot.matrix);
    },
    get pedals() { return sm.pedals; },   // -1 left pedal down .. 1 right pedal down
    update(dt, ctx) {
      if (!root.visible) return;   // (in a turret, nobody can see any of it)
      const flight = ctx.flight.state, ctl = ctx.controls;
      // ---- stick + throttle follow the input ----
      const k = 1 - Math.exp(-dt * 16);
      sm.pitch += (ctl.pitch - sm.pitch) * k;
      sm.yaw += (ctl.yaw - sm.yaw) * k; sm.pedals += (Math.max(-1, Math.min(1, ctl.roll)) - sm.pedals) * (1 - Math.exp(-dt * 12));   // (the stick turns the ship, the pedals roll it: Stephen, 1 Jan 2027)
      stick.pivot.rotation.x = sm.pitch * C.stickThrow;   // pull back (nose up) = the stick leans toward you
      stick.pivot.rotation.z = -sm.yaw * C.stickThrow;   // turn right = the stick leans right
      stick.hatMat.color.copy(ctl.fire ? glowHot : glowDim);
      thr.pivot.rotation.x = C.throttleIdle + (C.throttleFull - C.throttleIdle) * flight.throttle; // idle = lever back toward you, full = forward
      thr.hatMat.color.copy(flight.boosting ? glowHot : glowDim);
      const G = ctx.grab; showRing(stickRing, ctl.handsOn, G.stick, ctx.elapsed); showRing(thrRing, ctl.handsOn, G.throttle, ctx.elapsed);

      // The three number panels take turns (one a frame, ~24-30 Hz each in VR): each redraw re-uploads its texture,
      // and three uploads in one frame are a stutter on the Quest.
      panelTurn = (panelTurn + 1) % 3;
      // ---- right panel ----
      const matchOn = !!(ctx.match && ctx.match.active);
      leftClock -= dt; rightClock -= dt;
      const me = ctxPlayer = ctx.player, sel = ctx.targeting ? ctx.targeting.selected : null;
      const mine = (s) => !!me.team && s.team === me.team;
      if (me && panelTurn === 0 && rightClock <= 0) {
        rightClock = 1 / C.wingFps;
        drawRight(me.defenses, ctx.elapsed, matchOn ? me.lives : undefined, me.out, listOf((ctx.ships || []).filter((s) => s !== me && !mine(s) && !s.offstage && !(s.arriving > 0)), false, sel), ctx.battle && ctx.battle.active ? 'SHIPS' : 'LIVES');
      }

      // ---- left panel ----
      if (me && panelTurn === 1 && leftClock <= 0) {
        leftClock = 1 / C.wingFps;
        drawLeft(flight, flight.throttle, listOf((ctx.ships || []).filter((s) => s !== me && mine(s)), true, null), ctx.planet ? ctx.planet.altitude(ctx.ship.position) : null, ctx.planet);
      }

      // ---- target display ----
      if (sel && !sel.dead) {
        tmpV.copy(sel.position).sub(ship.position);
        tmpV2.copy(tmpV).normalize();
        const tv = sel.velocity || tmpV.set(0, 0, 0);
        const closing = -(tv.x - flight.velocity.x) * tmpV2.x - (tv.y - flight.velocity.y) * tmpV2.y - (tv.z - flight.velocity.z) * tmpV2.z; // + = closing
        // direction in ship space, to know whether it is behind
        const behind = tmpV2.dot(flight.forward) < 0;
        if (panelTurn === 2) drawTarget(ctx, sel, closing, behind);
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
        if (panelTurn === 2) drawTarget(ctx, null);
        if (wire) wire.visible = false;
      }

      // ---- radar (20 Hz) ----
      radarClock -= dt;
      if (radarClock <= 0) { radarClock = 1 / C.radarFps; drawRadar(ctx, sel); }
    },
  };
}
