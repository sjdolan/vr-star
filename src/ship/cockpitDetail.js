// ---------------------------------------------------------------------------
// cockpitDetail.js - the cockpit "alive" layer: small, finely modelled things to look at, many of
// them moving. Everything is a child of the ship (so it never moves relative to the pilot), and the
// static pieces are merged into one mesh so the cost is small even on Quest.
//
//   side consoles   toggle switch banks, blinking button pads, 3 dials each, a log screen (left) and
//                   an oscilloscope (right), and a little artificial-horizon ball that follows the ship
//   overhead panel  switch rows and blinking lamps, plus a master-caution lamp row over the windscreen
//   walls           panel plates with rivets, hazard stripes, stencilled labels, pipes and a glowing
//                   coolant conduit whose stripes flow faster with the throttle
//   rear            vent grille with a spinning fan, fire extinguisher, fuse rack with lamps, cable looms
//   seat            side bolsters, harness straps and buckles
//   feet            floor grating and rudder pedals that move with your yaw
//   little life     drifting dust motes
//
// Everything reads from ctx (flight, controls, player defences). Rhythm mode: the accent lights
// (conduits and lamps) pick up the same beat pulse as the support-beam glow strips (glowMat).
// Switch it all off with CONFIG.cockpit.detail = false.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { metalTexture, uvBox, onCockpitPalette } from './textures.js';

const COL = CONFIG.cockpit.colors;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- tiny geometry builder: every piece is baked with a colour and a transform --------------
function makeBuilder() {
  const parts = [];
  let M = new THREE.Matrix4();
  const L = new THREE.Matrix4(), tmp = new THREE.Matrix4();
  const e = new THREE.Euler(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const colour = (g, c) => {
    const col = new THREE.Color(c).multiplyScalar(2.1), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const place = (g, c, x, y, z, rx = 0, ry = 0, rz = 0) => {
    if (g.type === 'BoxGeometry') uvBox(g, g.parameters.width, g.parameters.height, g.parameters.depth);
    L.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s1);
    g.applyMatrix4(tmp.copy(M).multiply(L));
    parts.push(colour(g, c));
  };
  return {
    setMatrix(m) { M = m; },
    box(x, y, z, w, h, d, c, rx, ry, rz) { place(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz); },
    // cylinder along local Y by default; rotate to point it elsewhere
    cyl(x, y, z, r, len, c, rx, ry, rz, seg = 10) { place(new THREE.CylinderGeometry(r, r, len, seg), c, x, y, z, rx, ry, rz); },
    // a lever that tilts about its base (a toggle switch)
    toggle(x, y, z, tilt) {
      place(new THREE.BoxGeometry(0.022, 0.008, 0.022), 0x12161c, x, y + 0.004, z);
      L.makeTranslation(x, y + 0.008, z).multiply(tmp.makeRotationX(tilt)).multiply(tmp.makeTranslation(0, 0.0165, 0));
      const g = new THREE.CylinderGeometry(0.0035, 0.0045, 0.033, 6);
      g.applyMatrix4(tmp.copy(M).multiply(L)); parts.push(colour(g, 0xb8c2d2));
      L.makeTranslation(x, y + 0.008, z).multiply(tmp.makeRotationX(tilt)).multiply(tmp.makeTranslation(0, 0.034, 0));
      const t = new THREE.SphereGeometry(0.006, 6, 4); t.applyMatrix4(tmp.copy(M).multiply(L)); parts.push(colour(t, tilt > 0 ? 0xff8c1a : 0xd8dde6));
    },
    matrix: () => M.clone(),
    merge: () => mergeGeometries(parts),
  };
}

// ---- canvases ---------------------------------------------------------------------------------
function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { c, g, tex, w, h };
}
const mono = (px) => `bold ${px}px ui-monospace, Menlo, Consolas, monospace`;

// Dial faces, 3 x 2 cells of 128 px.
const DIALS = ['SPEED', 'THRTL', 'SHLD', 'HULL', 'POWER'];
function dialAtlas() {
  const cv = canvas(384, 256), g = cv.g;
  g.fillStyle = '#0b0805'; g.fillRect(0, 0, 384, 256);
  DIALS.forEach((name, i) => {
    const cx = (i % 3) * 128 + 64, cy = Math.floor(i / 3) * 128 + 64;
    g.save(); g.translate(cx, cy);
    g.strokeStyle = COL.dim; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 58, 0, 7); g.stroke();
    for (let k = 0; k <= 10; k++) {
      const a = (-135 + k * 27) * Math.PI / 180, major = k % 5 === 0;
      g.strokeStyle = k >= 9 ? COL.warn : COL.main; g.lineWidth = major ? 4 : 2;
      g.beginPath(); g.moveTo(Math.sin(a) * (major ? 40 : 46), -Math.cos(a) * (major ? 40 : 46)); g.lineTo(Math.sin(a) * 54, -Math.cos(a) * 54); g.stroke();
    }
    g.fillStyle = COL.main; g.font = mono(15); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 0, 28);
    g.restore();
  });
  return cv;
}

// Painted stencil labels for the walls.
function labelSheet(lines) {
  const cv = canvas(512, 256), g = cv.g;
  g.clearRect(0, 0, 512, 256);
  g.fillStyle = 'rgba(20,24,30,0.9)'; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = COL.dim; g.lineWidth = 4; g.strokeRect(6, 6, 500, 244);
  lines.forEach(([t, col], i) => { g.font = mono(34); g.fillStyle = col || COL.main; g.textBaseline = 'middle'; g.fillText(t, 24, 40 + i * 52); });
  return cv;
}

export function createCockpitDetail(ship, glowMat) {
  const root = new THREE.Group();
  root.name = 'cockpitDetail';
  ship.add(root);
  const B = makeBuilder();
  const R = makeBuilder();   // roof-mounted pieces: hidden in the Kestrel's bubble canopy (setVariant)
  const roofGroup = new THREE.Group(); root.add(roofGroup);
  const hullCols = [0x2a313c, 0x333b48, 0x1c2129, 0x3d4655];
  const hc = (i) => hullCols[Math.abs(i) % hullCols.length];

  // ===== SIDE CONSOLES ==========================================================================
  const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const consoleM = (sx) => T(sx * 0.74, -0.505, 0.02).multiply(new THREE.Matrix4().makeRotationZ(sx * 0.38));
  const buttons = [];   // { m: Matrix4, special }
  const dialSpots = [];  // { m: Matrix4 (world-in-ship), idx }
  const screens = [];
  let ballSpot = null;

  for (const sx of [-1, 1]) {
    B.setMatrix(consoleM(sx));
    const M0 = B.matrix();
    B.box(0, 0, 0, 0.32, 0.12, 0.98, 0x2a313c);            // body
    B.box(0, 0.062, 0, 0.30, 0.006, 0.96, 0x151a21);       // top plate
    B.box(sx * 0.158, 0.02, 0, 0.012, 0.16, 1.0, 0x3d4655); // outer lip
    B.box(-sx * 0.158, 0.0, 0, 0.012, 0.13, 1.0, 0x3d4655); // inner lip
    // screen bezel (front) and dial pod bezels
    B.box(0, 0.068, -0.335, 0.27, 0.008, 0.21, 0x0d1015);
    B.box(0, 0.066, -0.09, 0.28, 0.006, 0.12, 0x0d1015);
    // toggle banks: two rows of 6
    for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) B.toggle(-0.105 + k * 0.042, 0.065, 0.08 + r * 0.07, Math.random() < 0.5 ? 0.5 : -0.5);
    B.box(0, 0.066, 0.08 + 0.035, 0.27, 0.004, 0.17, 0x1f252d);
    // button pad frame + guard bar
    B.box(0, 0.066, 0.345, 0.2, 0.006, 0.18, 0x1f252d);
    B.box(0, 0.075, 0.2, 0.28, 0.014, 0.008, 0xe0b020);   // hazard-yellow guard bar
    // screws along the lips
    for (let k = 0; k < 10; k++) { B.cyl(sx * 0.15, 0.068, -0.44 + k * 0.1, 0.004, 0.006, 0x8794a8); B.cyl(-sx * 0.15, 0.068, -0.44 + k * 0.1, 0.004, 0.006, 0x8794a8); }

    // button positions (4 x 3)
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) buttons.push({ m: M0.clone().multiply(T(-0.066 + k * 0.044, 0.073, 0.3 + r * 0.045)), special: sx === 1 && r === 0 ? k : -1 });
    // dial positions: three across at z = -0.09
    for (let k = 0; k < 3; k++) {
      const m = M0.clone().multiply(T(-0.095 + k * 0.095, 0.07, -0.09));
      if (sx === -1 && k === 1) ballSpot = m; else dialSpots.push({ m, idx: sx === -1 ? (k === 0 ? 0 : 1) : 2 + k });
    }
    // screen
    screens.push({ m: M0.clone().multiply(T(0, 0.0725, -0.335)), side: sx });
  }

  // ===== OVERHEAD PANEL + HEADER LAMPS ==========================================================
  {
    // (sits behind the skylight on the Talon; the Kestrel's bubble has no roof, so it lives in the roof builder R)
    const M = T(0, 0.535, 0.44).multiply(new THREE.Matrix4().makeRotationX(Math.PI)); // face points down
    R.setMatrix(M);
    R.box(0, 0, 0, 0.52, 0.04, 0.34, 0x2a313c);
    R.box(0, 0.021, 0, 0.5, 0.004, 0.32, 0x151a21);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 9; k++) R.toggle(-0.2 + k * 0.05, 0.023, -0.1 + r * 0.07, Math.random() < 0.5 ? 0.5 : -0.5);
    R.box(0, 0.024, 0.14, 0.5, 0.004, 0.012, 0xe0b020);
    R.setMatrix(new THREE.Matrix4()); B.setMatrix(new THREE.Matrix4());
    R.box(0, 0.508, -0.285, 0.9, 0.03, 0.035, 0x1c2129);  // header lamp rail (under the windscreen top bar)
  }

  // ===== WALLS: plates, rivets, hazard stripes, pipes ===========================================
  for (const sx of [-1, 1]) {
    B.setMatrix(new THREE.Matrix4());
    const x = sx * 0.895;
    for (let r = 0; r < 2; r++) for (let k = 0; k < 7; k++) {
      const z0 = -0.72 + k * 0.28, y0 = -0.9 + r * 0.22;
      B.box(x - sx * 0.004, y0, z0, 0.012, 0.2, 0.26, hc(k + r * 3 + (sx > 0 ? 1 : 0)));
      for (const [dy, dz] of [[-0.085, -0.115], [0.085, -0.115], [-0.085, 0.115], [0.085, 0.115]]) B.cyl(x - sx * 0.012, y0 + dy, z0 + dz, 0.0055, 0.006, 0x8794a8, 0, 0, Math.PI / 2);
    }
    // hazard stripe along the bottom edge
    for (let k = 0; k < 28; k++) B.box(x - sx * 0.006, -1.07, -0.82 + k * 0.07, 0.012, 0.03, 0.035, k % 2 ? 0xe0b020 : 0x14171d);
    // pipes under the armrest + brackets
    for (const [y, r, c] of [[-0.46, 0.016, 0x5a6578], [-0.5, 0.011, 0x8794a8]]) B.cyl(sx * 0.875, y, 0.1, r, 1.8, c, Math.PI / 2, 0, 0, 12);
    for (let k = 0; k < 6; k++) B.box(sx * 0.875, -0.48, -0.7 + k * 0.32, 0.05, 0.07, 0.03, 0x1c2129);
    // a junction box with a valve wheel
    B.box(x - sx * 0.03, -0.64, 0.7, 0.06, 0.14, 0.1, 0x3d4655);
    B.cyl(x - sx * 0.07, -0.64, 0.7, 0.03, 0.01, 0xb02a20, 0, 0, Math.PI / 2, 14);
    B.box(x - sx * 0.075, -0.64, 0.7, 0.01, 0.05, 0.008, 0xb02a20);
  }
  // dash lower slope, between the stick and throttle: an annunciator bank of backlit tiles + toggle guards
  { B.setMatrix(T(0, -0.535, -0.615).multiply(new THREE.Matrix4().makeRotationX(0.5)));
    B.box(0, 0, 0, 0.27, 0.012, 0.1, 0x0d1015);
    for (let k = 0; k < 7; k++) B.toggle(-0.09 + k * 0.03, 0.006, 0.03 + 0.0, 0.0);
    const M0 = B.matrix();
    for (let r = 0; r < 2; r++) for (let k = 0; k < 8; k++) buttons.push({ m: M0.clone().multiply(T(-0.105 + k * 0.03, 0.01, -0.03 + r * 0.02)).multiply(new THREE.Matrix4().makeScale(0.8, 0.5, 0.5)), special: -1 });
    B.setMatrix(new THREE.Matrix4());
    for (const sx of [-1, 1]) { // knobs + toggles on the glare lip beside the panels
      for (let k = 0; k < 3; k++) B.toggle(sx * (0.745 + k * 0.032), -0.245, -0.9, k % 2 ? 0.45 : -0.45);
      B.cyl(sx * 0.8, -0.243, -0.96, 0.014, 0.012, 0x8794a8, 0, 0, 0, 12); B.box(sx * 0.8, -0.234, -0.96, 0.004, 0.004, 0.02, 0xff8c1a);
    } }
  // ribbed knurled rail along the glare lip of the dash
  B.box(0, -0.232, -0.98, 1.72, 0.016, 0.05, 0x2a313c);
  for (let k = 0; k < 29; k++) B.box(-0.84 + k * 0.06, -0.222, -0.98, 0.022, 0.008, 0.052, 0x3d4655);
  // roof: pipe along the spine and a cable loom
  B.setMatrix(new THREE.Matrix4());
  R.cyl(-0.16, 0.555, 0.3, 0.012, 1.3, 0x5a6578, Math.PI / 2, 0, 0, 10);
  R.cyl(0.16, 0.555, 0.3, 0.008, 1.3, 0x1c2129, Math.PI / 2, 0, 0, 8);
  for (let k = 0; k < 4; k++) R.box(0, 0.55, 0.3 + k * 0.2, 0.4, 0.02, 0.025, 0x1c2129);
  // dash end-caps: little cable bundles beside the panels
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) B.cyl(sx * (0.78 + k * 0.016), -0.28, -0.72, 0.006, 0.13, [0xff8c1a, 0x58d8ff, 0x1c2129][k], 0.6, sx * 0.4, 0);

  // ===== REAR BULKHEAD ==========================================================================
  B.setMatrix(new THREE.Matrix4());
  const zr = 0.885;
  // vent grille (slats) + frame, fan sits behind
  B.box(0.5, -0.5, zr, 0.34, 0.34, 0.012, 0x14171d);
  for (let k = 0; k < 9; k++) B.box(0.5, -0.64 + k * 0.032, zr - 0.012, 0.3, 0.008, 0.012, 0x5a6578, 0.4);
  // fire extinguisher
  B.cyl(-0.62, -0.42, zr - 0.04, 0.05, 0.3, 0xb02a20, 0, 0, 0, 12);
  B.cyl(-0.62, -0.25, zr - 0.04, 0.02, 0.04, 0x14171d, 0, 0, 0, 8);
  B.box(-0.62, -0.46, zr - 0.01, 0.12, 0.03, 0.02, 0x3d4655); B.box(-0.62, -0.34, zr - 0.01, 0.12, 0.03, 0.02, 0x3d4655);
  // fuse rack
  B.box(0, 0.12, zr, 0.5, 0.3, 0.015, 0x1c2129);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 10; k++) B.box(-0.22 + k * 0.049, 0.02 + r * 0.06, zr - 0.012, 0.03, 0.04, 0.01, hc(k + r), 0, 0, 0);
  // cable loom hanging down the bulkhead
  for (let k = 0; k < 5; k++) B.cyl(-0.32 + k * 0.012, 0.15, zr - 0.04, 0.007, 0.9, [0x14171d, 0xff8c1a, 0x14171d, 0x58d8ff, 0x1c2129][k], 0, 0, 0.05 * k, 6);

  // ===== SEAT ====================================================================================
  for (const sx of [-1, 1]) {
    B.box(sx * 0.27, -0.28, 0.5, 0.07, 0.7, 0.14, 0x2a313c, 0, sx * 0.25, 0);    // back bolsters
    B.box(sx * 0.27, -0.69, 0.22, 0.07, 0.09, 0.5, 0x2a313c, 0, 0, 0);            // cushion bolsters
    B.box(sx * 0.19, 0.2, 0.56, 0.05, 0.24, 0.1, 0x333b48, 0, sx * 0.3, 0);       // head wings
    B.box(sx * 0.11, -0.22, 0.495, 0.055, 0.82, 0.012, 0x8a3b12);                   // harness straps
    B.box(sx * 0.11, 0.17, 0.52, 0.055, 0.012, 0.1, 0x8a3b12);
    B.box(sx * 0.13, -0.64, 0.45, 0.07, 0.012, 0.012, 0x8a3b12, 0, 0, 0.0);
  }
  B.box(0, -0.52, 0.495, 0.05, 0.05, 0.015, 0xb8c2d2); // chest buckle
  B.cyl(0, -0.52, 0.5, 0.012, 0.012, 0xff8c1a, Math.PI / 2, 0, 0, 10);
  // seat stitching lines
  for (let k = 0; k < 5; k++) B.box(0, -0.45 + k * 0.17, 0.494, 0.42, 0.004, 0.004, 0x14171d);

  // ===== FLOOR: grating on the keel under the pedals (the rest of the floor is glass) ===============
  for (let k = 0; k < 9; k++) B.box(0, -1.075, -1.0 + k * 0.1, 0.46, 0.012, 0.03, 0x3d4655);
  for (const x of [-0.2, 0.2]) B.box(x, -1.07, -0.62, 0.03, 0.02, 0.9, 0x1c2129);

  const hullMat = new THREE.MeshLambertMaterial({ map: metalTexture(), vertexColors: true, emissive: 0x222c2a });
  onCockpitPalette((P) => hullMat.emissive.setHex(P ? P.glow : 0x222c2a));
  root.add(new THREE.Mesh(B.merge(), hullMat));
  roofGroup.add(new THREE.Mesh(R.merge(), hullMat));

  // ===== DIAL FACES + NEEDLES ===================================================================
  const atlas = dialAtlas();
  const dialMat = new THREE.MeshBasicMaterial({ map: atlas.tex, toneMapped: false });
  const needleMat = new THREE.MeshBasicMaterial({ color: 0xff5a2a, toneMapped: false });
  const needleGeo = new THREE.BoxGeometry(0.004, 0.004, 0.03).translate(0, 0, -0.014);
  const needles = [];
  const mkFlat = (g, m) => { const mesh = new THREE.Mesh(g, dialMat); mesh.matrixAutoUpdate = false; mesh.matrix.copy(m); root.add(mesh); return mesh; };
  for (const d of dialSpots) {
    const g = new THREE.CircleGeometry(0.036, 24); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv, cx = (d.idx % 3) * 128, cy = Math.floor(d.idx / 3) * 128;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i) * 128 * 0.9 + 6.4) / 384, 1 - (cy + (1 - uv.getY(i)) * 128 * 0.9 + 6.4) / 256);
    mkFlat(g, d.m);
    const piv = new THREE.Group(); piv.matrixAutoUpdate = false;
    const nd = new THREE.Mesh(needleGeo, needleMat); piv.add(nd); root.add(piv);
    needles.push({ piv, base: d.m.clone().multiply(T(0, 0.003, 0)), idx: d.idx, val: 0 });
  }
  // dial rims
  { const rim = new THREE.TorusGeometry(0.037, 0.0025, 6, 24); rim.rotateX(Math.PI / 2);
    const rimMat = new THREE.MeshLambertMaterial({ color: 0x8794a8 });
    for (const d of [...dialSpots, { m: ballSpot }]) { const r = new THREE.Mesh(rim, rimMat); r.matrixAutoUpdate = false; r.matrix.copy(d.m).multiply(T(0, 0.001, 0)); root.add(r); } }

  // ===== ARTIFICIAL HORIZON BALL ================================================================
  const ballTex = canvas(256, 128), bg = ballTex.g;
  { bg.fillStyle = '#1b4f6e'; bg.fillRect(0, 0, 256, 64); bg.fillStyle = '#6a3a12'; bg.fillRect(0, 64, 256, 64);
    bg.strokeStyle = COL.main; bg.lineWidth = 3; bg.beginPath(); bg.moveTo(0, 64); bg.lineTo(256, 64); bg.stroke();
    bg.lineWidth = 1.5; bg.strokeStyle = 'rgba(255,200,120,0.7)';
    for (let k = 1; k < 8; k++) { bg.beginPath(); bg.moveTo(0, 64 + (k - 4) * 14); bg.lineTo(256, 64 + (k - 4) * 14); bg.stroke(); }
    for (let k = 0; k < 16; k++) { bg.beginPath(); bg.moveTo(k * 16, 0); bg.lineTo(k * 16, 128); bg.stroke(); }
    ballTex.tex.needsUpdate = true; }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshBasicMaterial({ map: ballTex.tex, toneMapped: false }));
  const ballHolder = new THREE.Group(); ballHolder.add(ball);
  ballHolder.position.setFromMatrixPosition(ballSpot); ballHolder.position.add(new THREE.Vector3(0, 0, 0).setFromMatrixColumn(ballSpot, 1).multiplyScalar(0.004));
  root.add(ballHolder);
  // dome ring that hides the lower half
  { const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.004, 8, 24), new THREE.MeshLambertMaterial({ color: 0x5a6578 }));
    bezel.rotation.x = Math.PI / 2; bezel.position.copy(ballHolder.position); root.add(bezel); }

  // ===== BLINKING BUTTONS + LAMPS (one instanced mesh each) =====================================
  const btnGeo = new THREE.BoxGeometry(0.03, 0.012, 0.03);
  const btnMesh = new THREE.InstancedMesh(btnGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), buttons.length);
  const btnState = buttons.map(() => ({ on: Math.random() < 0.4, col: new THREE.Color([0xff8c1a, 0x58d8ff, 0x7dff6b, 0xff8c1a][(Math.random() * 4) | 0]) }));
  buttons.forEach((b, i) => { btnMesh.setMatrixAt(i, b.m); btnMesh.setColorAt(i, new THREE.Color(0x222222)); });
  root.add(btnMesh);

  const lamps = []; // { m, kind, col, phase }
  const addLamp = (x, y, z, kind, col, phase = 0, face = 0) => lamps.push({ x, y, z, kind, col: new THREE.Color(col), phase, face });
  for (let k = 0; k < 7; k++) addLamp(-0.27 + k * 0.09, 0.485, -0.268, 'header', 0xff8c1a, k);   // header lamp row (accent colour)
  for (let k = 0; k < 3; k++) addLamp(-0.12 + k * 0.12, 0.485, -0.268, 'caution', 0xff2a1a);      // master caution trio (red)
  for (let k = 0; k < 8; k++) addLamp(-0.2 + k * 0.057, 0.51, 0.59, 'over', [0x7dff6b, 0x58d8ff, 0xff8c1a, 0xff8c1a][k % 4], k * 1.7); // overhead rows
  for (let k = 0; k < 8; k++) addLamp(-0.22 + k * 0.063, 0.14, zr - 0.02, 'rack', [0x7dff6b, 0xff8c1a, 0x58d8ff][k % 3], k * 2.3);
  const lampGeo = new THREE.SphereGeometry(0.0075, 8, 6);
  const lampMesh = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), lamps.length);
  const lm = new THREE.Matrix4();
  lamps.forEach((l, i) => { lm.makeTranslation(l.x, l.y, l.z); lampMesh.setMatrixAt(i, lm); lampMesh.setColorAt(i, l.col); });
  root.add(lampMesh);

  // ===== SCREENS ===============================================================================
  const logCv = canvas(256, 192), scopeCv = canvas(256, 192);
  const mkScreen = (cv, spot) => {
    const g = new THREE.PlaneGeometry(0.25, 0.1875); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: cv.tex, toneMapped: false }));
    m.matrixAutoUpdate = false; m.matrix.copy(spot.m); root.add(m);
  };
  for (const s of screens) mkScreen(s.side === -1 ? logCv : scopeCv, s);
  const LOG_MSG = ['REACTOR  NOMINAL', 'COOLANT  42 C', 'SHIELD   GRID OK', 'IFF  SCAN  ACTIVE', 'NAV  LOCK  OK', 'GUNS  CAPACITOR OK', 'LIFE SUPPORT  OK', 'BUS A  14.2 V', 'AUX  PUMP  ON', 'GYRO  ALIGNED', 'COMMS  CARRIER', 'THRUSTER  TRIM  0', 'RAD LEVEL  LOW', 'PWR  DIST  BAL', 'HULL  SEAL  OK'];
  const logLines = []; let logClock = 0, logCount = 0;

  // ===== LABEL DECALS ===========================================================================
  for (const [sx, lines] of [[-1, [['AUX PWR  B2'], ['COOLANT  LOOP'], ['EJECT', COL.warn], ['O2  RESERVE']]], [1, [['FUEL  CELL 1'], ['PRESS  VALVE'], ['SHIELD  BUS'], ['HYD  3  OK', COL.friend]]]]) {
    const cv = labelSheet(lines); cv.tex.needsUpdate = true;
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshBasicMaterial({ map: cv.tex, toneMapped: false, color: 0xcccccc }));
    dec.position.set(sx * 0.885, -0.76, -0.1); dec.rotation.y = -sx * Math.PI / 2; root.add(dec);
  }

  // ===== GLOWING COOLANT CONDUITS (stripes flow with the throttle) ==============================
  const flowCv = canvas(16, 128); { flowCv.g.fillStyle = '#3a1c06'; flowCv.g.fillRect(0, 0, 16, 128); flowCv.g.fillStyle = '#ffb347'; for (let k = 0; k < 4; k++) flowCv.g.fillRect(0, k * 32 + 4, 16, 14); flowCv.tex.needsUpdate = true; }
  flowCv.tex.wrapS = flowCv.tex.wrapT = THREE.RepeatWrapping; flowCv.tex.repeat.set(1, 6); flowCv.tex.colorSpace = THREE.SRGBColorSpace;
  const accentBase = new THREE.Color(0xffffff);
  const flowMat = new THREE.MeshBasicMaterial({ map: flowCv.tex, toneMapped: false, color: accentBase });
  for (const sx of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 10, 1, true), flowMat);
    c.rotation.x = Math.PI / 2; c.position.set(sx * 0.862, -0.57, 0.05); root.add(c);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 10), new THREE.MeshLambertMaterial({ color: 0x5a6578 }));
    for (const z of [-0.7, 0.8]) { const cap = h.clone(); cap.rotation.x = Math.PI / 2; cap.position.set(sx * 0.862, -0.57, z); root.add(cap); }
  }

  // ===== SPINNING FAN ===========================================================================
  const fan = new THREE.Group(); fan.position.set(0.5, -0.5, zr - 0.03);
  { const bm = new THREE.MeshLambertMaterial({ color: 0x8794a8, side: THREE.DoubleSide });
    for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.022, 0.003), bm); b.position.set(0.04, 0, 0); b.rotation.set(0, 0, 0); const g = new THREE.Group(); g.add(b); g.rotation.z = k * Math.PI * 2 / 5; b.rotation.x = 0.5; fan.add(g); }
    fan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 10).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x3d4655 }))); }
  root.add(fan);

  // ===== RUDDER PEDALS ==========================================================================
  const pedals = [];
  for (const sx of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(sx * 0.15, -0.9, -0.31);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.15), new THREE.MeshLambertMaterial({ color: 0x3d4655, emissive: 0x14171d }));
    plate.position.set(0, 0.0, -0.05); g.add(plate);
    const ribs = new THREE.Mesh(mergeGeometries([0, 1, 2, 3].map((k) => new THREE.BoxGeometry(0.11, 0.006, 0.01).translate(0, 0.013, -0.1 + k * 0.035))), new THREE.MeshLambertMaterial({ color: 0x14171d }));
    g.add(ribs);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 6), new THREE.MeshLambertMaterial({ color: 0x8794a8 }));
    arm.position.set(0, -0.12, 0.05); arm.rotation.x = 0.4; g.add(arm);
    g.rotation.x = 0.5; root.add(g); pedals.push({ g, sx });
  }

  // ===== LIT BARS ON THE BIG A-PILLARS: left = speed, right = shields ===========================
  // (the Kestrel has no A-pillars: there the bars stand on short posts at the ends of the dash)
  const BAR_LINES = { pillar: [[-1.0, -0.4, -0.85], [-0.42, 0.52, -0.30], 0.088, 0.22, 0.56], dash: [[-0.9, -0.26, -0.93], [-0.84, 0.16, -0.86], 0.03, 0.08, 0.84] };
  const barN = 12, bars = [];
  const barMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.012, 0.034), new THREE.MeshBasicMaterial({ toneMapped: false }), barN * 2);
  const rails = [-1, 1].map(() => { const r = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.018, 1), new THREE.MeshLambertMaterial({ color: 0x151a1a })); root.add(r); return r; });
  function layBars(line) {
    const [a, b, off, t0, span] = line;
    const A = new THREE.Vector3(...a), Bp = new THREE.Vector3(...b), dir = Bp.clone().sub(A).normalize();
    const mm = new THREE.Matrix4(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), qq = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
    bars.length = 0;
    for (const sx of [-1, 1]) {
      const d = new THREE.Vector3(sx > 0 ? -dir.x : dir.x, dir.y, dir.z);
      qq.setFromUnitVectors(Z, d);
      for (let i = 0; i < barN; i++) {
        v.copy(A).lerp(Bp, t0 + (i / (barN - 1)) * span); if (sx > 0) v.x *= -1; v.z += off;
        mm.compose(v, qq, one); barMesh.setMatrixAt(bars.length, mm); barMesh.setColorAt(bars.length, new THREE.Color(0x222222)); bars.push({ sx, i });
      }
      // a thin dark backing rail so the bars look mounted (on the dash it is the post they stand on)
      const rail = rails[sx < 0 ? 0 : 1], len = A.distanceTo(Bp) * (line === BAR_LINES.dash ? 1.05 : 0.62);
      const mid = A.clone().lerp(Bp, line === BAR_LINES.dash ? 0.48 : 0.5); if (sx > 0) mid.x *= -1; mid.z += off - 0.004;
      rail.position.copy(mid); rail.quaternion.setFromUnitVectors(Z, d); rail.scale.set(1, 1, len);
    }
    barMesh.instanceMatrix.needsUpdate = true; if (barMesh.instanceColor) barMesh.instanceColor.needsUpdate = true;
  }
  layBars(BAR_LINES.pillar);
  root.add(barMesh);
  const barVal = { l: 0, r: 0 };

  // ===== OVERHEAD TACTICAL SCREEN (spinning wireframe globe) ====================================
  const globeCv = canvas(256, 128);
  { const g = new THREE.PlaneGeometry(0.3, 0.15);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: globeCv.tex, toneMapped: false }));
    m.position.set(0, 0.565, -0.17); m.rotation.x = 1.25; roofGroup.add(m);
    const fr = new THREE.Mesh(uvBox(new THREE.BoxGeometry(0.33, 0.015, 0.18), 0.33, 0.015, 0.18), new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0x9aa8a4 }));
    fr.position.set(0, 0.585, -0.165); fr.rotation.x = 0.0; roofGroup.add(fr); }
  function drawGlobe() {
    const g = globeCv.g; g.fillStyle = '#0d0504'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(255,60,40,0.05)'; for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 256, 1);
    const cx = 128, cy = 64, R = 50, rot = time * 0.6;
    g.strokeStyle = '#ff4a3a'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    for (let k = 0; k < 6; k++) { const a = rot + k * Math.PI / 6; g.beginPath(); g.ellipse(cx, cy, Math.abs(Math.cos(a)) * R, R, 0, 0, 7); g.stroke(); }
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.ellipse(cx, cy + k * 16, Math.sqrt(Math.max(0, R * R - (k * 16) ** 2)), 4, 0, 0, 7); g.stroke(); }
    g.fillStyle = '#ffd24a'; for (let k = 0; k < 3; k++) { const a = rot * 1.7 + k * 2.1; g.fillRect(cx + Math.cos(a) * R * 0.8 - 2, cy + Math.sin(a * 1.3) * R * 0.6 - 2, 5, 5); }
    g.font = mono(11); g.fillStyle = '#ff9d2e'; g.textBaseline = 'top'; g.fillText('TAC GRID', 8, 8); g.fillText('SECTOR 7', 8, 22); g.textAlign = 'right'; g.fillText(`${(time * 3 % 1000 | 0).toString().padStart(4, '0')}`, 248, 8); g.textAlign = 'left';
    g.strokeStyle = '#7a2a18'; g.lineWidth = 3; g.strokeRect(3, 3, 250, 122);
    globeCv.tex.needsUpdate = true;
  }

  // ===== DUST MOTES ============================================================================
  const dustN = 70, dp = new Float32Array(dustN * 3), dph = [];
  for (let i = 0; i < dustN; i++) { dp.set([rnd(-0.8, 0.8), rnd(-0.7, 0.55), rnd(-0.6, 0.8)], i * 3); dph.push(rnd(0, 6.28), rnd(0.2, 0.7)); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp.slice(), 3));
  const dotCv = canvas(32, 32); { const g = dotCv.g, gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); dotCv.tex.needsUpdate = true; }
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: dotCv.tex, color: 0xffd9a0, size: 0.008, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }));
  dust.frustumCulled = false; root.add(dust);

  // ============================================================================================
  const baseGlow = glowMat ? glowMat.color.clone() : null;
  const pulseCol = new THREE.Color();
  let btnClock = 0, scrClock = 0, scrTurn = 0, time = 0, caution = false;
  const scope = { t: 0, a: [], b: [] };
  const c = new THREE.Color();

  function drawLog(dt) {
    logClock -= dt;
    if (logClock <= 0) { logClock = rnd(0.5, 1.2); logLines.push(`${String(logCount++ % 100).padStart(2, '0')} ${LOG_MSG[(Math.random() * LOG_MSG.length) | 0]}`); if (logLines.length > 9) logLines.shift(); }
    const g = logCv.g; g.fillStyle = '#0b0805'; g.fillRect(0, 0, 256, 192);
    g.fillStyle = 'rgba(255,150,40,0.05)'; for (let y = 0; y < 192; y += 4) g.fillRect(0, y, 256, 1);
    g.font = mono(15); g.textBaseline = 'middle'; g.textAlign = 'left';
    logLines.forEach((t, i) => { g.fillStyle = i === logLines.length - 1 ? '#ffd9a0' : COL.main; g.globalAlpha = 0.4 + 0.6 * (i + 1) / logLines.length; g.fillText(t, 8, 16 + i * 19); });
    g.globalAlpha = 1; if ((time * 2) % 2 < 1) { g.fillStyle = COL.main; g.fillRect(8, 16 + logLines.length * 19 - 8, 9, 14); }
    g.strokeStyle = COL.dim; g.lineWidth = 3; g.strokeRect(3, 3, 250, 186);
    logCv.tex.needsUpdate = true;
  }
  function drawScope(thr, shield) {
    scope.t += 1;
    scope.a.push(0.5 + 0.35 * Math.sin(scope.t * (0.18 + thr * 0.2)) * (0.4 + 0.6 * thr) + rnd(-0.06, 0.06));
    scope.b.push(shield + 0.04 * Math.sin(scope.t * 0.3) + rnd(-0.02, 0.02));
    if (scope.a.length > 64) { scope.a.shift(); scope.b.shift(); }
    const g = scopeCv.g; g.fillStyle = '#0b0805'; g.fillRect(0, 0, 256, 192);
    g.strokeStyle = 'rgba(255,150,40,0.18)'; g.lineWidth = 1;
    for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32, 192); g.stroke(); }
    for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(0, k * 32); g.lineTo(256, k * 32); g.stroke(); }
    for (const [arr, col] of [[scope.a, COL.main], [scope.b, COL.shield]]) {
      g.strokeStyle = col; g.lineWidth = 3; g.beginPath();
      arr.forEach((v, i) => { const x = i * 4, y = 176 - clamp(v, 0, 1) * 160; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    }
    g.font = mono(14); g.fillStyle = COL.main; g.textBaseline = 'middle'; g.fillText('ENG', 8, 14); g.fillStyle = COL.shield; g.fillText('SHLD', 54, 14);
    g.strokeStyle = COL.dim; g.lineWidth = 3; g.strokeRect(3, 3, 250, 186);
    scopeCv.tex.needsUpdate = true;
  }

  let tintCol = null, baseRGB = hullMat.color.clone(); const baseEmi = hullMat.emissive.getHex();
  const api = {
    object: root,
    // 'kestrel': bubble canopy, so the roof-mounted panel, pipes, globe screen and overhead lamps go away
    // a faction's fighter (phase 5a): the interior takes on its colour (null = back to the class's own)
    setTint(c) { tintCol = c; hullMat.color.copy(baseRGB); if (c != null) { const t = new THREE.Color(c); hullMat.color.multiply(t).multiplyScalar(1.35); hullMat.emissive.copy(t).multiplyScalar(0.16); } else hullMat.emissive.setHex(baseEmi); },
    setVariant(key) {
      const roof = key !== 'kestrel';
      // the destroyers' glass bridge has its own consoles: the fighter's side consoles and roof pieces would only block the glass
      const capital = !!(CONFIG.classes.list[key] || {}).capital;
      for (const ch of root.children) ch.visible = !capital;
      roofGroup.visible = roof && !capital;
      layBars(roof ? BAR_LINES.pillar : BAR_LINES.dash);
      // the Kestrel's lighter, pale-painted interior vs the Talon's dark armour
      hullMat.color.setRGB(roof ? 1 : 1.45, roof ? 1 : 1.55, roof ? 1 : 1.7);
      baseRGB = hullMat.color.clone(); if (tintCol) api.setTint(tintCol);
      lamps.forEach((l, i) => { if (l.kind === 'over' || l.kind === 'header' || l.kind === 'caution') { lm.makeTranslation(l.x, l.y, l.z); if (!roof) lm.scale(new THREE.Vector3(0, 0, 0)); lampMesh.setMatrixAt(i, lm); } });
      lampMesh.instanceMatrix.needsUpdate = true;
    },
    update(dt, ctx) {
      if (dt <= 0) return;
      time += dt;
      const fs = ctx.flight.state, ctl = ctx.controls, thr = fs.throttle, boost = fs.boosting ? 1 : 0;
      const def = ctx.player ? ctx.player.defenses : null;
      const shieldF = def ? def.shield / def.maxShield : 1, hullF = def ? def.hull / def.maxHull : 1;

      // ---- rhythm-aware accent colour: when the beat pulse is running, borrow its colour/brightness ----
      let beat = 0;
      if (baseGlow) { beat = Math.abs(glowMat.color.r - baseGlow.r) + Math.abs(glowMat.color.g - baseGlow.g) + Math.abs(glowMat.color.b - baseGlow.b); }
      if (beat > 0.002) { pulseCol.copy(glowMat.color).multiplyScalar(1.3); const m = Math.max(pulseCol.r, pulseCol.g, pulseCol.b, 0.01); pulseCol.multiplyScalar(1 / m); flowMat.color.copy(pulseCol).multiplyScalar(0.55 + Math.min(beat, 1) * 0.9); }
      else flowMat.color.setRGB(0.85 + 0.15 * Math.sin(time * 2), 0.85 + 0.15 * Math.sin(time * 2), 0.85 + 0.15 * Math.sin(time * 2));
      flowCv.tex.offset.y -= dt * (0.25 + thr * 1.8 + boost * 1.5);

      // ---- dials ----
      const targets = [fs.speedFraction, thr, shieldF, hullF, 0.55 + 0.35 * thr + 0.1 * boost + 0.04 * Math.sin(time * 9)];
      const kk = 1 - Math.exp(-dt * 6);
      for (const n of needles) {
        n.val += (targets[n.idx] - n.val) * kk;
        const ang = -(-135 + clamp(n.val, 0, 1) * 270) * Math.PI / 180;
        n.piv.matrix.copy(n.base).multiply(tmpR.makeRotationY(ang));
      }

      // ---- artificial horizon ball follows the ship's attitude ----
      ball.quaternion.copy(ship.quaternion).invert();

      // ---- buttons: random blinking, special ones show real state ----
      btnClock -= dt;
      if (btnClock <= 0) {
        btnClock = 0.35;
        btnState.forEach((s, i) => { if (Math.random() < 0.12) s.on = !s.on; });
        btnState.forEach((s, i) => {
          const sp = buttons[i].special; let on = s.on;
          if (sp === 0) on = !!fs.boosting; else if (sp === 1) on = !!fs.drift; else if (sp === 2) on = ctl.fire; else if (sp === 3) on = shieldF < 0.25 && Math.sin(time * 14) > 0;
          const col = sp === 3 ? 0xff2a1a : sp === 0 ? 0x58d8ff : s.col.getHex();
          btnMesh.setColorAt(i, c.set(col).multiplyScalar(on ? 1 : 0.1));
        });
        btnMesh.instanceColor.needsUpdate = true;
      }

      // ---- lamps ----
      caution = shieldF <= 0.001 || hullF < 0.3;
      const flash = Math.sin(time * 11) > 0;
      lamps.forEach((l, i) => {
        let k = 1;
        if (l.kind === 'header') { k = beat > 0.002 ? 0.35 + Math.min(beat * 2.2, 1) : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 1.6 - l.phase * 0.6)); }
        else if (l.kind === 'caution') k = caution ? (flash ? 1 : 0.08) : 0.07;
        else if (l.kind === 'over') k = Math.sin(time * (0.7 + (i % 3) * 0.35) + l.phase) > 0.2 ? 1 : 0.14;
        else k = Math.sin(time * (1.2 + (i % 4) * 0.5) + l.phase) > -0.1 ? 0.85 : 0.1;
        lampMesh.setColorAt(i, c.copy(l.col).multiplyScalar(k));
      });
      lampMesh.instanceColor.needsUpdate = true;

      // ---- screens (10 Hz) ----
      scrClock -= dt;
      // one screen per turn, so the three texture uploads land on different frames (still 10 Hz each)
      if (scrClock <= 0) { scrClock = 0.1 / 3; scrTurn = (scrTurn + 1) % 3; if (scrTurn === 0) drawLog(0.1); else if (scrTurn === 1) drawScope(thr, shieldF); else drawGlobe(); }

      // ---- A-pillar bars ----
      barVal.l += (fs.speedFraction - barVal.l) * kk; barVal.r += (shieldF - barVal.r) * kk;
      bars.forEach((b, n) => {
        const v = b.sx < 0 ? barVal.l : barVal.r, lit = (b.i + 0.5) / barN <= v + 0.001;
        const hue = b.i >= barN - 2 ? 0xff4a3a : b.i >= barN - 4 ? 0xffb347 : b.sx < 0 ? 0x3affb0 : 0x58d8ff;
        barMesh.setColorAt(n, c.set(hue).multiplyScalar(lit ? 1 : 0.09));
      });
      barMesh.instanceColor.needsUpdate = true;

      // ---- fan + pedals ----
      fan.rotation.z += dt * (5 + thr * 12 + boost * 18);
      for (const p of pedals) p.g.rotation.x = 0.5 + p.sx * ctl.yaw * 0.22;

      // ---- dust motes drift slowly, and sway a little ----
      const pos = dg.attributes.position;
      for (let i = 0; i < dustN; i++) {
        const ph = dph[i * 2], sp = dph[i * 2 + 1];
        pos.setXYZ(i, dp[i * 3] + Math.sin(time * sp + ph) * 0.05, dp[i * 3 + 1] + Math.sin(time * sp * 0.8 + ph * 2) * 0.04, dp[i * 3 + 2] + Math.cos(time * sp + ph) * 0.05);
      }
      pos.needsUpdate = true;
    },
  };
  return api;
}
const tmpR = new THREE.Matrix4();
