// ---------------------------------------------------------------------------
// collectiveBridge.js - the Synthwave Collective's bridges (Sequencer corvette, Lance and Bastion destroyers) and turret seats,
// in the style of its fighter cockpits (collectiveCockpit.js): faceted hoops, hull colours, sunset stripes, sunset glass.
// The other factions keep the shared rooms in bridge.js, destroyerBridge.js and turretPod.js.
//
//   createCollectiveBridge(ship, glowMat, 'corvette' | 'lance' | 'bastion') -> { root }
//   collectivePod(look, glowMat) -> { meshes, panes }   the gunner's seat, for turretPod.js (y up = away from the hull)
//
// Origin = the pilot's eye, -z forward. The dash with its screens is the fighters' (instruments.js), so nothing here may stand in front of it.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SUNSET } from '../enemies/collectiveModels.js';
import { metalTexture, uvBox, onCockpitPalette } from './textures.js';
import { glassPane, sunsetGlassMesh } from './glass.js';
import { band, skin, flat, bare, painted } from './collectiveCockpit.js';
import { seatParts, yokeParts, fittingMat } from './fittings.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;

// half: half width; low / rear: height of the window foot ahead / beside you; shoulder, top, roof: the hoop's corner heights and the half width of its flat top;
// nose: the foot of the windscreen, from the side to the middle [x, z]; hoops: z of each; floor; wings: which bays have a glass balcony, and how far it sticks out
const ROOMS = {
  corvette: { half: 1.9, low: -0.55, rear: -0.55, shoulder: 0.5, top: 1.14, roof: 1.15, nose: [[1.9, -0.95], [1.4, -1.75], [0.55, -2.05]], hoops: [-0.95, 0.3, 1.9], floor: -1.3, look: 'talon' },
  lance: { half: 3.2, low: -2.35, rear: -1.35, shoulder: 0.8, top: 1.6, roof: 1.9, nose: [[3.2, -0.9], [2.3, -2.6], [0.9, -3.1]], hoops: [-0.9, 0.35, 1.6, 2.9], floor: -1.35, wings: [1], out: 1.3, look: 'bassdrop' },
  bastion: { half: 4.4, low: -2.35, rear: -1.35, shoulder: 0.8, top: 1.6, roof: 2.6, nose: [[4.4, -0.9], [3.2, -2.6], [1.2, -3.1]], hoops: [-0.9, 0.4, 1.8, 3.2], floor: -1.35, wings: [0, 1], out: 1.6, look: 'bassdrop' },
};

// Everything a room is made of, sorted by paint; meshes() merges each list into one mesh.
function kit(glowMat) {
  const K = { frame: [], wall: [], glow: [], neon: [], glass: [], soft: [] };
  const put = (g, x, y, z, rx, ry, rz) => flat(g).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
  K.box = (list, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => list.push(put(uvBox(new THREE.BoxGeometry(w, h, d), w, h, d), x, y, z, rx, ry, rz));
  K.lit = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => K.neon.push(put(painted(new THREE.BoxGeometry(w, h, d), c), x, y, z, rx, ry, rz));
  K.band = (a, b, wide, thick, dark = false) => band(a, b, wide, thick, K.frame, dark ? [] : K.glow);
  // an upright armour panel from a to b (their y = its middle), h high, with sunset stripes along the inside if `lit`
  K.panel = (a, b, h, lit) => {
    const d = b.clone().sub(a), len = d.length(), m = a.clone().add(b).multiplyScalar(0.5), ry = Math.atan2(-d.z, d.x), n = V(d.z, 0, -d.x).normalize(); if (n.dot(m) > 0) n.negate();
    K.box(K.wall, m.x, m.y, m.z, len, h, 0.05, 0, ry);
    if (lit) for (let k = 0; k < 3; k++) K.lit(SUNSET[k], m.x + n.x * 0.028, m.y + h * 0.24 - k * h * 0.17, m.z + n.z * 0.028, len * 0.94, h * 0.1, 0.006, 0, ry);
  };
  K.meshes = () => {
    const wall = new THREE.MeshLambertMaterial({ map: metalTexture() }), frame = new THREE.MeshLambertMaterial({ map: metalTexture() });
    onCockpitPalette((P) => { for (const [m, c] of [[wall, P ? P.tint : 0xdfe8f2], [frame, P ? P.frame || P.tint : 0xdfe8f2]]) { m.color.setHex(c); m.emissive.setHex(P ? P.glow : 0x1a2028); } });
    const lit = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const out = [[K.wall, wall], [K.frame, frame], [K.glow, glowMat], [K.neon, lit], [K.soft, fittingMat()]].filter(([l]) => l.length).map(([l, m]) => new THREE.Mesh(mergeGeometries(l.map(flat)), m));
    if (K.glass.length) out.push(sunsetGlassMesh(mergeGeometries(K.glass.map(bare))));
    return out;
  };
  return K;
}
const glassOf = (pts) => { const g = new THREE.BufferGeometry().setFromPoints(pts); g.computeVertexNormals(); return g; };
const whole = (half) => [...half, ...half.slice().reverse().map((p) => V(-p.x, p.y, p.z))];

export function createCollectiveBridge(ship, glowMat, cls) {
  const R = ROOMS[cls] || ROOMS.lance, K = kit(glowMat), big = cls !== 'corvette', root = new THREE.Group(); root.name = 'collectiveBridge'; ship.add(root);
  const W = R.half, F = R.floor, back = R.hoops[R.hoops.length - 1], front = R.hoops[0], pts = [], thick = big ? 0.08 : 0.07;
  const hoop = (z, low) => whole([V(W, low, z), V(W, R.shoulder, z), V(R.roof, R.top, z)]);

  // ---- the windscreen: facets from the foot, leaning back to the first hoop. (No tinted glass in it or in the lower side windows:
  // blending over the whole view costs the Quest frame rate. The tint is overhead, in the balconies and in the floor.)
  const foot = whole(R.nose.map(([x, z]) => V(x, R.low, z))), first = hoop(front, R.low);
  for (let i = 0; i < 5; i++) K.band(foot[i], foot[i + 1], 0.12, 0.07);
  for (const i of [1, 2, 3, 4]) K.band(foot[i], first[i], 0.075, 0.05);
  const panes = root.userData.panes = [[foot, first]];   // where the glass can crack (canopyDamage.js)
  if (big) {   // a rail across it below your line of sight
    const t = (-1.15 - R.low) / (R.shoulder - R.low), mid = foot.map((p, i) => p.clone().lerp(first[i], i === 2 || i === 3 ? t * (R.shoulder - R.low) / (R.top - R.low) : t));
    for (let i = 1; i < 4; i++) K.band(mid[i], mid[i + 1], 0.06, 0.04, true);
    panes[0][0] = mid;   // (above the rail only: the crew desks stand below it)
  } else for (let i = 0; i < 5; i++) K.panel(foot[i].clone().setY(R.low - 0.2), foot[i + 1].clone().setY(R.low - 0.2), 0.4, i !== 2);

  // ---- the hoops, the rails between them, the glass; balconies in some bays ----
  R.hoops.forEach((z, k) => {
    const P = k ? hoop(z, R.rear) : first;
    for (let i = 0; i < 5; i++) K.band(P[i], P[i + 1], big ? 0.16 : 0.13, thick);
    for (const i of [1, 2, 3, 4]) K.frame.push(flat(new THREE.CylinderGeometry(thick * 0.8, thick * 0.8, big ? 0.2 : 0.17, 8).rotateX(PI / 2)).translate(P[i].x, P[i].y, P[i].z));
    if (!k) return;
    const A = hoop(R.hoops[k - 1], R.rear), wing = R.wings && R.wings.includes(k - 1);
    const bay = (a, b) => panes.push([A.slice(a, b + 1), P.slice(a, b + 1)]), side = wing ? 1 : 0;   // (not across the way out to a balcony, nor on the solid roof)
    if (k === R.hoops.length - 1) { bay(side, 2); bay(3, 5 - side); } else bay(side, 5 - side);
    for (let i = 0; i < 5; i++) {
      const s = i ? -1 : 1, solid = i === 2 && k === R.hoops.length - 1;   // the roof is solid only over the back
      if (solid) K.box(K.wall, 0, R.top + 0.03, (A[2].z + z) / 2, R.roof * 2, 0.05, z - A[2].z);
      else if (wing && (i === 0 || i === 4)) {   // a balcony: outer pane, cheeks, sloping roof and a glass floor
        const z0 = A[0].z + 0.12, z1 = z - 0.12, x1 = s * (W + R.out), y1 = R.shoulder - 0.5, in0 = V(s * W, R.shoulder, z0), in1 = V(s * W, R.shoulder, z1), o0 = V(x1, y1, z0 + 0.15), o1 = V(x1, y1, z1 - 0.15);
        const f0 = V(s * W, F, z0), f1 = V(s * W, F, z1), g0 = V(x1 - s * 0.25, F, z0 + 0.15), g1 = V(x1 - s * 0.25, F, z1 - 0.15);
        skin([f0, g0, o0, in0], [f1, g1, o1, in1], pts); pts.push(f0, g0, o0, f0, o0, in0, f1, g1, o1, f1, o1, in1);
        for (const [a, b] of [[g0, o0], [g1, o1], [o0, in0], [o1, in1], [f0, g0], [f1, g1], [g0, g1]]) K.band(a, b, 0.07, 0.05, true);
        K.band(o0, o1, 0.09, 0.06);
      } else if (i > 0 && i < 4) skin([A[i], A[i + 1]], [P[i], P[i + 1]], pts);
    }
    for (const i of [1, 2, 3, 4]) K.band(A[i], P[i], 0.09, 0.06, i === 2 || i === 3);
    for (const i of [0, 5]) K.band(A[i], P[i], 0.13, 0.08);
  });
  K.glass.push(glassOf(pts));
  // the arms that hold the two turret video windows (turretCams.js) under the first hoop
  for (const s of [-1, 1]) for (const dx of [-0.13, 0.13]) K.box(K.frame, s * 0.98 + dx, (R.top + 0.93) / 2, -1.0, 0.03, R.top - 0.93 + 0.04, 0.03);

  // ---- the back wall, cut to the hoop: a hatch, sunset stripes across it, lockers ----
  const sh = new THREE.Shape(); hoop(0, F - 0.05).forEach((p, i) => sh[i ? 'lineTo' : 'moveTo'](p.x, p.y));
  const wg = new THREE.ShapeGeometry(sh); { const uv = wg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.1, uv.getY(i) / 1.1); } wg.rotateY(PI).translate(0, 0, back); K.wall.push(flat(wg));
  const hatch = (w, h, d, list) => { const s = new THREE.Shape(); [[-w, F], [-w, F + h * 0.8], [-w * 0.6, F + h], [w * 0.6, F + h], [w, F + h * 0.8], [w, F]].forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y)); const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.9, uv.getY(i) / 0.9); g.translate(0, 0, back - d); list.push(flat(g)); };
  hatch(0.62, 2.05, 0.08, K.frame); hatch(0.5, 1.92, 0.11, K.wall);
  K.glow.push(new THREE.BoxGeometry(0.7, 0.02, 0.012).translate(0, F + 1.2, back - 0.115)); K.box(K.frame, 0, F + 0.95, back - 0.13, 0.36, 0.05, 0.05);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const x0 = 0.66, x1 = W - 0.1; K.lit(SUNSET[k], s * (x0 + x1) / 2, F + 0.62 - k * 0.1, back - 0.012, x1 - x0, 0.06, 0.012); }
  const plots = big ? [[-(W * 0.5 + 0.3), 'TURRETS'], [W * 0.5 + 0.3, 'TACTICAL']] : [[-1.2, 'TURRETS'], [1.2, 'TACTICAL']], pw = big ? 1.5 : 0.95;
  for (const [x] of plots) K.box(K.frame, x, 0.22, back - 0.03, pw + 0.12, pw * 0.5 + 0.12, 0.06);

  // ---- floor: a walkway under the chair, glass either side of it ----
  const z0 = big ? -0.4 : -1.3;
  K.box(K.wall, 0, F - 0.03, (z0 + back) / 2, 1.0, 0.06, back - z0); K.box(K.wall, 0, F - 0.03, back - 0.3, W * 2, 0.06, 0.6);
  for (const s of [-1, 1]) {
    K.glass.push(glassPane([s * (W + 0.5) / 2, F - 0.04, (z0 + back - 0.6) / 2], W - 0.5, back - 0.6 - z0));
    K.band(V(s * 0.53, F - 0.02, z0), V(s * 0.53, F - 0.02, back - 0.6), 0.07, 0.05);
    K.box(K.frame, s * (W + 0.5) / 2, F - 0.04, 0.5, W - 0.5, 0.05, 0.07);
  }

  // ---- the command chair: the fighters' seat on a pillar, with armrests ----
  const seat = seatParts(R.look, true); K.wall.push(...seat.shell); K.soft.push(seat.soft);
  K.box(K.frame, 0, (F - 0.8) / 2, 0.28, 0.24, -0.8 - F, 0.3); K.box(K.frame, 0, F + 0.03, 0.28, 0.62, 0.06, 0.7); K.box(K.frame, 0, -0.84, 0.26, 0.5, 0.06, 0.5);
  for (const s of [-1, 1]) {
    K.box(K.frame, s * 0.42, -0.62, 0.34, 0.06, 0.2, 0.14, 0.2); K.box(K.wall, s * 0.42, -0.5, 0.2, 0.13, 0.06, 0.52); K.box(K.frame, s * 0.42, -0.47, -0.03, 0.11, 0.05, 0.12, 0.3);
    K.glow.push(new THREE.BoxGeometry(0.07, 0.008, 0.16).translate(s * 0.42, -0.467, 0.14));
  }

  // ---- work stations: two crew desks ahead, below your view, each with a small seat ----
  const desk = (x, y, z, w, turn) => {   // y = the floor under it
    const at = (lx, lz) => [x + lx * Math.cos(turn) + lz * Math.sin(turn), z - lx * Math.sin(turn) + lz * Math.cos(turn)];
    const b = (l, lx, ly, lz, bw, h, d, rx = 0) => { const [X, Z] = at(lx, lz); const g = uvBox(new THREE.BoxGeometry(bw, h, d), bw, h, d).toNonIndexed(); g.rotateX(rx); g.rotateY(turn); g.translate(X, y + ly, Z); l.push(g); };
    b(K.wall, 0, 0.28, 0, w, 0.56, 0.3); b(K.frame, 0, 0.58, 0.05, w * 1.06, 0.05, 0.46, 0.25); b(K.frame, 0, 0.74, -0.13, w * 0.86, 0.34, 0.05, -0.35);
    for (let k = 0; k < 3; k++) { const [X, Z] = at(0, 0.153); K.neon.push(painted(new THREE.BoxGeometry(w * 0.9, 0.035, 0.006), SUNSET[k]).rotateY(turn).translate(X, y + 0.42 - k * 0.06, Z)); }
    b(K.frame, 0, 0.17, 0.62, 0.1, 0.34, 0.1); b(K.wall, 0, 0.37, 0.62, 0.4, 0.07, 0.38); b(K.wall, 0, 0.62, 0.82, 0.36, 0.44, 0.07, 0.12); b(K.frame, 0, 0.89, 0.86, 0.22, 0.12, 0.06, 0.12);
    const [X, Z] = at(0, -0.095); return [X, y + 0.75, Z, turn];
  };
  const seats = [];
  if (big) for (const s of [-1, 1]) seats.push(desk(s * W * 0.47, R.low, -1.95, 1.15, -s * 0.28));
  else for (const s of [-1, 1]) seats.push(desk(s * 1.22, F, -1.0, 0.62, -s * 0.35));

  if (big) {
    // the crew pit a step below you: its back wall, lit edge, rails, floor and the plot table
    const P = R.low;
    K.box(K.wall, 0, (F + P) / 2, -0.42, W * 2, F - P, 0.06); for (let k = 0; k < 3; k++) K.lit(SUNSET[k], 0, F - 0.16 - k * 0.1, -0.455, W * 1.9, 0.055, 0.01);
    K.glow.push(new THREE.BoxGeometry(W * 2 - 0.2, 0.012, 0.03).translate(0, F + 0.005, -0.44));
    for (const s of [-1, 1]) {
      const a = V(s * 1.05, -0.7, -0.4), b = V(s * (W - 0.15), -0.7, -0.4); K.band(a, b, 0.06, 0.05); for (const t of [0, 0.5, 1]) { const p = a.clone().lerp(b, t); K.box(K.frame, p.x, (F - 0.7) / 2, p.z, 0.05, -0.7 - F, 0.05); }
      K.panel(V(s * W, (F + P) / 2, -0.42), V(s * W, (F + P) / 2, back), F - P);   // under the deck beside you
      K.glass.push(glassPane([s * (W + 0.7) / 2.3, P - 0.04, -1.55], W * 0.72, 2.0));
    }
    K.box(K.wall, 0, P - 0.03, -1.6, 1.3, 0.06, 2.4);
    K.wall.push(flat(new THREE.CylinderGeometry(0.42, 0.58, 0.62, 8)).translate(0, P + 0.31, -1.3)); K.frame.push(flat(new THREE.CylinderGeometry(0.62, 0.56, 0.1, 8)).translate(0, P + 0.67, -1.3));
    const holo = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ map: plotTexture(), transparent: true, toneMapped: false, depthWrite: false })); holo.rotation.x = -PI / 2; holo.position.set(0, P + 0.735, -1.3); root.add(holo);
  } else for (const s of [-1, 1]) {   // the corvette: armour below the side windows, down to the glass floor's edge
    K.panel(V(s * W, -0.75, front), V(s * W, -0.75, back), 0.4, true);
  }

  for (const p of panes) p.facets = true;
  root.add(...K.meshes());
  // screens: one picture for both desks' and the back wall's displays each
  const show = (tex, w, h, x, y, z, rx, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); m.rotation.set(rx, ry, 0, 'YXZ'); m.position.set(x, y, z); root.add(m); };
  seats.forEach(([x, y, z, turn], i) => show(screenTexture(i ? (big ? 'HELM' : 'SENSORS') : big ? 'GUNNERY' : 'NAV'), big ? 0.9 : 0.5, 0.27, x, y, z, -0.35, turn));
  plots.forEach(([x, title]) => show(screenTexture(title), pw, pw * 0.5, x, 0.22, back - 0.065, 0, PI));
  root.visible = false;
  return { root };
}

// ---- THE TURRET SEAT: a six-sided canopy like a cut gem, open at the top so nothing crosses your aim when you look up ----
export function collectivePod(look, glowMat, tall = false) {   // tall: a flank turret, where you sit higher: the top ring stays above your aim
  const K = kit(glowMat), RIM = -0.16, ring = (r, y) => Array.from({ length: 7 }, (_, k) => V(Math.cos(k * PI / 3) * r, y, Math.sin(k * PI / 3) * r));
  const rows = [ring(1.0, RIM), ring(0.9, 0.42), tall ? ring(0.55, 1.34) : ring(0.46, 0.86)], sizes = [[0.12, 0.07], [0.06, 0.045], [0.06, 0.045]];
  rows.forEach((P, r) => { for (let k = 0; k < 6; k++) { K.band(P[k], P[k + 1], ...sizes[r], r === 1); if (r) K.band(rows[r - 1][k], P[k], 0.07, 0.045); } });
  for (let k = 0; k < 6; k++) for (const r of [0, 1]) K.frame.push(flat(new THREE.SphereGeometry(r ? 0.04 : 0.06, 8, 6)).translate(rows[r][k].x, rows[r][k].y, rows[r][k].z));
  // under the rim: an armour skirt with the sunset round the inside, struts down to a glass floor
  const low = ring(0.97, RIM - 0.17), base = ring(0.82, -0.84);
  for (let k = 0; k < 6; k++) { K.panel(low[k], low[k + 1], 0.24, true); K.band(low[k].clone().setY(RIM - 0.28), base[k], 0.06, 0.045, true); K.band(base[k], base[k + 1], 0.09, 0.06, true); }
  K.glass.push(new THREE.CircleGeometry(0.82, 6).rotateX(-PI / 2).translate(0, -0.86, 0));
  K.box(K.frame, 0, -0.85, 0, 1.5, 0.04, 0.08); K.box(K.frame, 0, -0.85, 0, 0.12, 0.04, 1.36);
  // seat on a post, yoke, a console on each side
  const seat = seatParts(look, true); K.wall.push(...seat.shell); K.soft.push(seat.soft, yokeParts());
  for (const s of [-1, 1]) {
    K.box(K.wall, s * 0.58, -0.58, -0.08, 0.17, 0.26, 0.62, 0, s * 0.12); K.box(K.frame, s * 0.575, -0.44, -0.08, 0.19, 0.03, 0.66, 0, s * 0.12, s * 0.2);
    K.glow.push(new THREE.BoxGeometry(0.02, 0.008, 0.5).rotateY(s * 0.12).translate(s * 0.51, -0.432, -0.08));
    for (let k = 0; k < 3; k++) K.lit(SUNSET[k], s * 0.494, -0.52 - k * 0.05, -0.08, 0.006, 0.028, 0.56, 0, s * 0.12);
  }
  rows.facets = true;
  return { meshes: K.meshes(), panes: [rows] };
}

// ---- code-drawn displays: indigo glass, a sunset grid ----
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.lineCap = 'round'; return [c, g, () => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }]; }
const CYAN = '#58d8ff', PINK = '#ff4f9a', GOLD = '#ffb03a', MINT = '#3affb0';
function screenTexture(title) {
  const [, g, done] = canvas(384, 192), W = 384, H = 192;
  g.fillStyle = '#11082a'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(140,110,255,0.28)'; g.lineWidth = 1.5;
  for (let x = 16; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 16; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  if (title === 'NAV' || title === 'HELM') {   // a course line through way points
    const P = [[40, 150], [110, 120], [170, 130], [240, 84], [340, 60]]; g.strokeStyle = PINK; g.lineWidth = 4; g.beginPath(); P.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke();
    P.forEach(([x, y], i) => { g.fillStyle = i < 2 ? MINT : GOLD; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); });
  } else if (title === 'GUNNERY' || title === 'TURRETS') {   // charge columns
    for (let k = 0; k < 10; k++) for (let j = 0; j < 3 + (k * 7) % 5; j++) { g.fillStyle = j > 5 ? PINK : j > 3 ? GOLD : CYAN; g.fillRect(28 + k * 34, 166 - j * 17, 24, 12); }
  } else {
    g.strokeStyle = CYAN; g.lineWidth = 2.5; for (const r of [26, 50, 74]) { g.beginPath(); g.arc(W / 2, 106, r, 0, 7); g.stroke(); }
    for (let k = 0; k < 7; k++) { g.fillStyle = k < 2 ? MINT : PINK; g.fillRect(W / 2 + Math.cos(k * 2.4) * (24 + k * 15) - 5, 106 + Math.sin(k * 2.4) * (14 + k * 8) - 5, 10, 10); }
  }
  g.fillStyle = GOLD; g.font = 'bold 26px monospace'; g.fillText(title, 14, 32);
  g.strokeStyle = '#7c6cf0'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
  return done();
}
function plotTexture() {   // the plot table's round picture
  const [, g, done] = canvas(256, 256), grd = g.createRadialGradient(128, 128, 10, 128, 128, 128); grd.addColorStop(0, 'rgba(255,79,154,0.4)'); grd.addColorStop(1, 'rgba(110,80,255,0.12)');
  g.fillStyle = grd; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.strokeStyle = CYAN; g.lineWidth = 3;
  for (const r of [40, 78, 116]) { g.beginPath(); g.arc(128, 128, r, 0, 7); g.stroke(); }
  g.beginPath(); g.moveTo(128, 12); g.lineTo(128, 244); g.moveTo(12, 128); g.lineTo(244, 128); g.stroke();
  for (let k = 0; k < 8; k++) { g.fillStyle = k < 3 ? MINT : GOLD; const a = k * 2.4, r = 30 + (k * 37) % 80; g.fillRect(128 + Math.cos(a) * r - 5, 128 + Math.sin(a) * r - 5, 10, 10); }
  return done();
}
