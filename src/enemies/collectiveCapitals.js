// ---------------------------------------------------------------------------
// collectiveCapitals.js - the Synthwave Collective's big ships, in the same style as its fighters (collectiveModels.js):
//   SEQUENCER corvette   a long armoured wedge with engines riding on its wings
//   LANCE destroyer      a blade that narrows in steps, like a bitcrushed wave, with one giant striped sun for an engine
//   BASTION destroyer    a stepped brick: subwoofers in the front of both gun decks, an equaliser on the back
//   SUSTAIN freighter    an armoured tug bow, a rack of cargo pods with status lights, fuel lines between them
// The other factions still wear the shared hulls in corvetteModel / destroyerModels / freighterModel (the Choir has its own).
// kind 'player' = your own ship: you sit in its bridge, so the bridge is only its outer shell (seen through from inside), no glass or roof.
// Guns and turrets sit where the shared hulls have them. Crash shapes: world/shipShapes.js 'class|collective'.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { plate, rbox, cylZ, torusZ } from './shipModels.js';
import { mountTurrets, LANCE_EYE, BASTION_EYE, lanceTurrets, bastionTurrets } from './destroyerModels.js';
import { ballTurrets, turretGroup, HULL_Y } from './corvetteModel.js';
import { SUNSET, NIGHT, sunset, kit, loft, st, sunEngine, subwoofer, line, stripes, fin, octo, flat } from './collectiveModels.js';

const PI = Math.PI, CYAN = 0x35e0ff;

// a hull block with chamfered edges and tall flat flanks, from z0 to z1, its front bevelled
const sect = (z, w, h, y = 0) => [z, [[0, y + h], [w * 0.72, y + h], [w, y + h * 0.5], [w, y - h * 0.5], [w * 0.72, y - h], [0, y - h]]];
const block = (z0, z1, w, h, bev = 1.5, y = 0) => loft([sect(z0, w * 0.86, h * 0.8, y), sect(z0 + bev, w, h, y), sect(z1, w, h, y)]);

// A bow: a chisel of a keel, with the deck climbing it in steps like a bitcrushed wave, a lit strip on every step.
//   plan = [[z, half width, depth], ...] front to back; steps = [[z, height], ...]; the last plan entry is where the hull proper begins
function steppedBow({ b, neon }, plan, steps) {
  const W = (z) => { let i = 0; while (i < plan.length - 2 && z > plan[i + 1][0]) i++; const [a, c] = [plan[i], plan[i + 1]]; return a[1] + (z - a[0]) / (c[0] - a[0]) * (c[1] - a[1]); };
  const end = plan[plan.length - 1][0] + 1;
  b.add('hull', loft(plan.map(([z, w, d]) => [z, [[0, 0.4], [w * 0.9, 0.4], [w, -0.2], [w, -d * 0.35], [w * 0.7, -d], [0, -d]]])));
  const pts = plan.map(([z, w]) => [w * 1.0, z]);
  for (const s of [-1, 1]) line({ neon }, pts, -0.1, 0.24, 'team', s);                       // the edge of the blade
  steps.forEach(([z, h], k) => {
    const lo = k ? steps[k - 1][1] : 0.4, zs = [z, ...plan.map((q) => q[0]).filter((q) => q > z + 1 && q < end - 1.5), end];
    b.add('hull', loft(zs.map((zz) => { const w = W(Math.min(zz, end - 1)) * 0.86; return [zz, [[0, h], [w * 0.86, h], [w, h - 0.5], [w, 0], [0, 0]]]; })));
    neon(new THREE.BoxGeometry(W(z) * 0.86 * 1.66, (h - lo) * 0.42, 0.3), sunset(k / (steps.length - 1)), 0, (h + lo) / 2, z - 0.02);
  });
}

// a bridge: raked glass front with the sunset in it, glass down the sides. Stands on y, from z0 (foot of the glass) back to z1.
function bridge({ b, neon, M }, y, z0, z1, w, h, kind) {   // returns the shell of your own bridge, to add to the body (else null)
  const rake = h * 0.75, S = (z, hh, ww) => [z, [[0, y + hh], [ww * 0.78, y + hh], [ww, y + hh * 0.45], [ww, y], [0, y]]];
  b.add(kind === 'player' ? 'tower' : 'hull', loft([S(z0, h * 0.3, w * 0.9), S(z0 + rake, h, w), S(z1 - h * 0.3, h, w), S(z1, h * 0.6, w * 0.9)]));
  if (kind === 'player') { const shell = b.build('tower', M.hull); shell.userData.inkNoOutline = true; return shell; }
  b.add('dark', rbox(w * 1.7, h * 0.09, z1 - z0 - rake, 0.1), 0, y + h * 1.03, (z0 + rake + z1 - h * 0.2) / 2);
  const a = [z0 - 0.02, y + h * 0.34], c = [z0 + rake * 0.94, y + h * 0.99], pane = new THREE.PlaneGeometry(1, 1, 1, 6), p = pane.attributes.position, nz = -(c[1] - a[1]), ny = c[0] - a[0], L = Math.hypot(nz, ny);
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5; p.setXYZ(i, p.getX(i) * w * (1.34 + 0.1 * t), a[1] + t * (c[1] - a[1]) + 0.06 * h * ny / L, a[0] + t * (c[0] - a[0]) + 0.06 * h * nz / L); }
  neon(pane, (x, yy) => { const t = (yy - y) / h; return t > 0.85 ? NIGHT : t > 0.62 ? sunset(1).lerp(NIGHT, 0.3) : sunset(0.62); });
  for (const x of [-0.24, 0.24]) b.add('dark', new THREE.BoxGeometry(w * 0.06, L * 1.02, h * 0.05), x * w * 1.4, (a[1] + c[1]) / 2 + 0.07 * h * ny / L, (a[0] + c[0]) / 2 + 0.07 * h * nz / L, Math.atan2(c[0] - a[0], c[1] - a[1]), 0, 0);
  for (const s of [-1, 1]) neon(new THREE.BoxGeometry(0.1, h * 0.16, (z1 - z0) * 0.5), SUNSET[2], s * (w + 0.02), y + h * 0.33, (z0 + z1) / 2 + rake * 0.3);
  return null;
}
// An armoured bow deck between a = [z, y] and c = [z, y]: dark inset, overlapping plates down the middle, sunset stripes along both sides
function bowDeck({ b, neon }, a, c, wa, wc, plates) {
  const [z0, y0] = a, [z1, y1] = c, L = Math.hypot(z1 - z0, y1 - y0), tilt = -Math.atan2(y1 - y0, z1 - z0), mid = [(y0 + y1) / 2, (z0 + z1) / 2], up = Math.cos(tilt), fw = Math.sin(tilt);
  const lay = (key, g, x, off) => (key ? b.add(key, g, x, mid[0] + off * up, mid[1] + off * fw, tilt, 0, 0) : 0);
  const trap = (x0a, x1a, x0c, x1c, t) => loft([[-L / 2, [[0, t], [x1a, t], [x1a, 0], [0, 0]]], [L / 2, [[0, t], [x1c, t], [x1c, 0], [0, 0]]]]);
  lay('dark', trap(0, wa, 0, wc, 0.16), 0, 0);
  for (let k = 0; k < plates; k++) {
    const t0 = (k + 0.06) / plates, t1 = (k + 0.9) / plates, w = (t) => (wa + (wc - wa) * t) * 0.5, z = (t) => (t - 0.5) * L;
    lay('hull', loft([[z(t0), [[0, 0.2], [w(t0) * 0.7, 0.2], [w(t0) * 0.8, 0], [0, 0]]], [z(t0) + 0.35, [[0, 0.5], [w(t0) * 0.85, 0.5], [w(t0), 0], [0, 0]]], [z(t1), [[0, 0.5], [w(t1) * 0.85, 0.5], [w(t1), 0], [0, 0]]]]), 0, 0);
  }
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const u = 0.63 + k * 0.12, g = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const back = p.getZ(i) > 0, w = back ? wc : wa; p.setXYZ(i, s * w * (u + (p.getX(i) + 0.5) * 0.07), 0.19, (back ? 0.48 : -0.48) * L); }
    neon(g, SUNSET[k], 0, mid[0], mid[1], tilt, 0, 0);
  }
}
// a wave drawn in steps along the flank at x (both sides): amp high, one wave every `len` metres, a step every `step`
function crushedWave({ neon }, x, y, z0, z1, amp, len, step, t) {
  let was = null;
  for (let z = z0; z < z1 - 0.01; z += step) {
    const v = Math.round(Math.sin((z - z0) / len * 2 * PI) * 3) / 3 * amp, c = sunset((z - z0) / (z1 - z0));
    for (const s of [-1, 1]) {
      neon(new THREE.BoxGeometry(t * 0.6, t, step + t), c, s * x, y + v, z + step / 2);
      if (was !== null && was !== v) neon(new THREE.BoxGeometry(t * 0.6, Math.abs(v - was) + t, t), c, s * x, y + (v + was) / 2, z);
    }
    was = v;
  }
}
// equaliser bars standing on y: a grid of cols x rows
function equaliser({ b, neon }, y, z0, dz, xs, heights, w, d) {
  heights.forEach((row, j) => row.forEach((h, i) => {
    const z = z0 + j * dz; b.add('dark', rbox(w, h, d, 0.08), xs[i], y + h / 2, z);
    neon(new THREE.BoxGeometry(w * 1.02, h * 0.12, d * 1.02), sunset(1 - h / 3), xs[i], y + h * 0.9, z);
  }));
}

// ---- SEQUENCER: the corvette, drawn round its hull centre and moved down so the pilot's eye in the bridge is the origin ----
export function buildSequencer(kind, accent) {
  const K = kit('sequencer', accent, 5.5), { b, neon } = K;
  b.add('hull', loft([st(-27, 0.7, 1.1, 0.6, -0.4, -0.7, -1.1), st(-19, 2.7, 3.7, 2.0, 1.1, -0.4, -2.1), st(-8, 3.5, 5.4, 3.0, 2.9, -0.1, -3.1), st(0, 3.6, 6.0, 3.5, 3.4, 0, -3.6), st(11, 3.6, 6.0, 3.5, 3.5, 0, -3.5), st(19, 2.8, 4.8, 2.7, 2.6, 0, -2.4)]));
  b.add('dark', loft([st(-28.4, 0.25, 0.4, 0.2, -0.55, -0.75, -0.95), st(-25.6, 1.1, 1.65, 0.9, 0.0, -0.6, -1.4)]));
  b.add('dark', loft([st(-14, 1.0, 1.5, 0.8, -2.2, -2.8, -3.2), st(-8, 1.6, 2.0, 1.4, -2.8, -3.5, -4.1), st(12, 1.4, 1.8, 1.2, -2.8, -3.4, -4.0)]));   // keel under the belly turret
  bowDeck(K, [-19.6, 1.0], [-5.6, 3.1], 2.0, 2.5, 4);
  for (const s of [-1, 1]) {
    // the pilot's guns on bow sponsons
    b.add('hull', loft([st(-15.5, 0.4, 0.7, 0.4, 0.7, 0, -0.7), st(-13, 0.7, 1.1, 0.7, 1.0, 0, -1.0), st(-1, 0.5, 0.9, 0.5, 0.9, 0, -0.9)]), s * 3.9, 2.3, 0);
    for (const x of [3.4, 4.1]) { b.add('dark', cylZ(0.18, 0.22, 6.5, 8), s * x, 2.6, -18.2); b.add('dark', flat(octo(0.32, 0.32, 1.0)), s * x, 2.6, -21); }
    // wings with sawtooth trailing edges
    const teeth = [[14, 7], [14, 12.5], [11, 9.2], [11, 14]], W = [0, 0.2, 0, 0, 0, 0];
    b.add('hull', plate([[4.5, -7], [6.5, -4.5], ...teeth, [8, 11], [4.5, 13]], 0.55, 0.15), ...W, s, 1, 1);
    for (const y of [0.5, -0.5]) stripes(K, [6.4, -2.0], [13.7, 8.0], 1.3, 0.8, y, s, W);
    line(K, teeth, 0, 0.32, 'team', s, W);
    // engines riding on the wings
    b.add('hull', flat(octo(2.0, 2.5, 7)), s * 7.4, 1.2, 8); b.add('hull', flat(octo(2.5, 2.2, 6)), s * 7.4, 1.2, 14.5); b.add('dark', flat(octo(2.6, 2.6, 0.9)), s * 7.4, 1.2, 9.8);
    b.add('dark', torusZ(1.85, 0.3, 6, 8).rotateZ(PI / 8), s * 7.4, 1.2, 4.5); b.add('dark', new THREE.SphereGeometry(1.5, 8, 6), s * 7.4, 1.2, 5);
    sunEngine(K, s * 7.4, 1.2, 17.6, 2.1);
    fin(b, 'hull', [[0, 7], [7, 14.5], [7.2, 17.4], [4.2, 15], [4.2, 17.6], [0, 14.5]], 0.35, 7.6, 3.2, 0, 0.24, s);
    fin(b, 'dark', [[1, 9.6], [5.2, 14], [3.6, 14], [1, 12.4]], 0.5, 7.6, 3.2, 0, 0.24, s);
    neon(new THREE.BoxGeometry(0.4, 0.35, 3.1), 'team', s * 9.35, 10.35, 16);
    neon(new THREE.BoxGeometry(0.12, 0.25, 15), CYAN, s * 5.95, 0.35, 5.5);
  }
  const shell = bridge(K, 3.2, -4.6, 6, 2.9, 4.2, kind);
  for (let k = 0; k < 4; k++) b.add('dark', rbox(3.2, 0.25, 0.8, 0.06), 0, 3.4 - k * 0.12, 13.2 + k * 1.3);
  const out = K.finish(); if (shell) out.body.add(shell);
  for (const m of out.body.children) m.position.y += HULL_Y;
  out.turrets = ballTurrets(out.body, K.M.hull, K.M.dark); out.length = 47;
  return out;
}

// ---- LANCE ----
export function buildLance(kind, accent) {
  const K = kit('lance', accent, 9), { b, neon } = K;
  steppedBow(K, [[-59, 0.7, 0.9], [-47, 3.6, 2.7], [-35, 6.6, 4.3], [-23, 8.8, 5.4]], [[-52, 1.5], [-46, 2.7], [-40, 4.0], [-34.5, 5.4]]);
  b.add('hull', block(-23.5, 40, 8.8, 5.4, 0.6)); b.add('hull', block(39, 47, 7.2, 4.7));
  b.add('dark', rbox(5, 0.8, 71, 0.2), 0, 5.5, 2.5); b.add('dark', rbox(4.4, 2, 62, 0.3), 0, -5.6, 4);
  for (const z of [-20.5, 18, 34]) for (const s of [-1, 1]) b.add('dark', rbox(0.3, 5.6, 2.2, 0.1), s * 8.75, 0, z);
  crushedWave(K, 8.95, 0, -18.5, 15, 1.9, 16.75, 1.675, 0.42);
  for (let k = 0; k < 7; k++) b.add('dark', rbox(6.5, 0.4, 1.2, 0.1), 0, 5.45, -19 + k * 2.3);
  const shell = bridge(K, 5.4, -3.5, 13, 4.0, 6.4, kind);
  b.add('dark', rbox(0.7, 3.5, 1.2, 0.1), 0, 13, 9, 0.35, 0, 0); neon(new THREE.BoxGeometry(0.8, 0.3, 1.3), 'team', 0, 14.7, 9.6);
  for (const s of [-1, 1]) {
    const teeth = [[19, 37], [19, 47], [15, 41.5], [15, 49.5], [11, 44], [11, 51]], W = [0, -0.6, 0, 0, 0, 0];
    b.add('hull', plate([[7, 17], [9, 20], ...teeth, [7, 46]], 0.8, 0.2), ...W, s, 1, 1);
    for (const y of [0.75, -0.75]) stripes(K, [9.2, 23.5], [18.6, 39.3], 2.0, 1.2, y, s, W);
    line(K, teeth, 0, 0.5, 'team', s, W);
    fin(b, 'hull', [[0, 29], [9.5, 41.5], [9.8, 47], [6, 43], [6, 47.5], [0, 43]], 0.6, 13, -0.4, 0, 0.2, s);
    fin(b, 'dark', [[1.8, 33.5], [7.2, 40.6], [5.2, 40.6], [1.8, 38.5]], 0.8, 13, -0.4, 0, 0.2, s);
    neon(new THREE.BoxGeometry(0.7, 0.6, 6.4), 'team', s * 14.95, 9.15, 44.2);
    b.add('hull', flat(octo(2.6, 3.1, 10)), s * 8.2, -1.6, 44); b.add('dark', flat(octo(3.2, 3.2, 1.2)), s * 8.2, -1.6, 42); sunEngine(K, s * 8.2, -1.6, 49.2, 2.7);
  }
  // the giant sun
  b.add('hull', flat(octo(5.2, 6.4, 7)), 0, 0.6, 47.5); b.add('dark', flat(octo(6.5, 6.5, 1.4)), 0, 0.6, 49.5); sunEngine(K, 0, 0.6, 51.4, 5.4, 0.42);
  const out = K.finish(); if (shell) out.body.add(shell);
  out.turrets = mountTurrets(out.body, K.M, LANCE_EYE, lanceTurrets()); out.body.position.copy(LANCE_EYE).negate(); out.length = 113;
  return out;
}

// ---- BASTION ----
export function buildBastion(kind, accent) {
  const K = kit('bastion', accent, 9), { b, neon } = K;
  steppedBow(K, [[-51, 1.8, 1.6], [-42, 5.2, 4.2], [-33, 8.0, 6.4]], [[-46.5, 2.0], [-41.5, 3.5], [-36.5, 5.0], [-31.5, 6.4]]);
  b.add('hull', block(-33.5, 38, 8.0, 6.4, 0.5));
  b.add('dark', rbox(8, 2, 60, 0.3), 0, -6.8, 2);
  equaliser(K, 6.3, -23, 3.6, [-4.5, -1.5, 1.5, 4.5], [[0.8, 1.5, 1.1, 0.6], [1.5, 2.3, 1.8, 1.2], [1.1, 2.9, 2.3, 0.9], [1.9, 2.2, 2.7, 1.6], [1.0, 1.4, 1.9, 1.2], [0.6, 1.0, 0.8, 0.5]].map((row) => row.map((h) => h * 0.65)), 2.3, 1.9);   // (low, so it stays under your eye line on the bridge)
  const shell = bridge(K, 6.2, 3.5, 22, 5.0, 6.6, kind);
  b.add('dark', rbox(1, 5, 1.6, 0.1), 0, 14.8, 17, 0.35, 0, 0); neon(new THREE.BoxGeometry(1.1, 0.35, 1.7), 'team', 0, 17.2, 17.8);
  for (const s of [-1, 1]) {
    // the gun decks: a long armoured box with a subwoofer in the front and a sun in the back
    b.add('hull', loft([sect(-23.5, 4.2, 4.2), sect(33, 4.2, 4.2)]), s * 11.6, 0.3, 0);
    b.add('hull', cylZ(5.2, 4.8, 3.6, 20), s * 12.4, 0.3, -25.5); b.add('hull', new THREE.CylinderGeometry(5.2, 5.2, 3.5, 20, 1, true).rotateX(PI / 2), s * 12.4, 0.3, -28.8); b.add('dark', cylZ(5.5, 5.5, 1.0, 20), s * 12.4, 0.3, -24.2);
    subwoofer(K, s * 12.4, 0.3, -30.5, 4.85);
    b.add('hull', flat(octo(3.6, 4.4, 6)), s * 11.6, 0.3, 35); b.add('dark', flat(octo(4.5, 4.5, 1.2)), s * 11.6, 0.3, 33.5); sunEngine(K, s * 11.6, 0.3, 38.4, 3.7);
    b.add('hull', flat(octo(3.4, 4.0, 5)), s * 4.4, 0.3, 40); sunEngine(K, s * 4.4, 0.3, 42.8, 3.5);
    // level meters between the guns
    for (const z of [-6, 14]) for (let k = 0; k < 6; k++) neon(new THREE.BoxGeometry(0.2, 0.42, 4.2 - k * 0.5), sunset(1 - k / 5), s * 15.82, -1.4 + k * 0.72, z);
    for (const z of [-22.2, 30.5]) b.add('dark', rbox(0.4, 5.4, 1.4, 0.1), s * 15.75, 0.3, z);
    b.add('dark', rbox(0.7, 1.4, 54, 0.1), s * 15.3, -3.1, 4.5);
    neon(new THREE.BoxGeometry(0.25, 0.25, 52), 'team', s * 15.0, 3.1, 4.5);
    for (let k = 0; k < 3; k++) neon(new THREE.BoxGeometry(3.6, 0.1, 1.0), SUNSET[k], s * 11.6, 4.55, -17 + k * 1.7);
    fin(b, 'hull', [[0, 20], [10, 32], [10.3, 38], [6, 34], [6, 38.5], [0, 33]], 0.6, 11.8, 4.2, 0, 0.24, s);
    fin(b, 'dark', [[1.8, 24.5], [7.5, 31.5], [5.2, 31.5], [1.8, 29]], 0.8, 11.8, 4.2, 0, 0.24, s);
    neon(new THREE.BoxGeometry(0.7, 0.6, 6.4), 'team', s * 14.35, 14.2, 35);
  }
  const out = K.finish(); if (shell) out.body.add(shell);
  out.turrets = mountTurrets(out.body, K.M, BASTION_EYE, bastionTurrets()); out.body.position.copy(BASTION_EYE).negate(); out.length = 95;
  return out;
}

// ---- SUSTAIN: the freighter ----
export function buildSustain(accent) {
  const K = kit('sustain', accent, 6), { b, neon } = K;
  // the bow: a wedge with a keyboard across it, the bridge behind
  b.add('hull', loft([st(-41.5, 5.6, 6.2, 4.8, -0.9, -1.6, -2.8), st(-32, 6.0, 7.0, 5.6, 2.2, -0.4, -4.0), st(-23, 6.0, 7.0, 5.6, 2.6, 0, -4.4)]));
  bowDeck(K, [-41, -0.72], [-32.6, 2.03], 4.9, 5.6, 3);
  b.add('dark', rbox(8.6, 0.7, 0.5, 0.1), 0, -1.75, -41.4); neon(new THREE.BoxGeometry(7.6, 0.2, 0.2), CYAN, 0, -1.75, -41.68);   // chin sensors
  bridge(K, 2.3, -31.5, -21.5, 5.2, 4.6);
  // the spine and the rack frames
  for (const [x, y] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) b.add('dark', rbox(0.9, 0.9, 50, 0.1), x, y, 1);
  const rings = [-16, -5.5, 5, 15.5], cargo = [0x2fb8d8, 0xe0559f, 0x6b5cff, 0xf08a4a], ports = [], cb = [[], [], [], []];
  rings.forEach((z, ri) => {
    b.add('hull', flat(octo(9.4, 9.4, 0.9)), 0, 0, z - 5.2);
    [[0, 5.6, 9, 6, 0], [5.6, 0, 6, 9, -PI / 2], [-5.6, 0, 6, 9, PI / 2], [0, -5.6, 9, 6, PI]].forEach(([x, y, w, h, rz], i) => {
      if (ri === 2 && x < 0) return;   // one bay empty
      cb[(ri + i * 3) % 4].push([rbox(w, h, 9, 0.3), x, y, z]);
      // its outer face: a dark service panel with round hatches and a row of status lights
      const at = (u, out, v) => { const p = new THREE.Vector3(u, 3.0 + out, v).applyAxisAngle(new THREE.Vector3(0, 0, 1), rz); return [x + p.x, y + p.y, z + v]; };
      b.add('dark', rbox(7.4, 0.2, 7.6, 0.05), ...at(0, 0.05, 0), 0, 0, rz);
      for (const u of [-1.9, 1.9]) { b.add('hull', new THREE.CylinderGeometry(1.25, 1.4, 0.35, 12), ...at(u, 0.25, -1.6), 0, 0, rz); b.add('dark', new THREE.CylinderGeometry(0.6, 0.6, 0.2, 8), ...at(u, 0.45, -1.6), 0, 0, rz); }
      for (let k = 0; k < 5; k++) neon(new THREE.BoxGeometry(0.75, 0.14, 0.4), k < 2 + (ri * 2 + i) % 4 ? sunset(k / 4) : NIGHT, ...at(-2.2 + k * 1.1, 0.2, 1.5), 0, 0, rz);
      const sock = [at(-2.9, 0.15, 3.0), at(2.9, 0.15, 3.0)];
      if (i < 3) ports.push({ i, ri, sock });
    });
  });
  // fuel lines, clipped close along the pods
  ports.forEach(({ i, ri, sock }, k) => {
    const next = ports.find((q) => q.i === i && q.ri === ri + 1); if (!next) return;
    for (const e of [0, 1]) {
      const a = new THREE.Vector3(...sock[e]), c = new THREE.Vector3(...next.sock[e]), up = new THREE.Vector3(a.x * (i === 0 ? 0 : 1), i === 0 ? 1 : 0, 0).normalize().multiplyScalar(0.75);
      b.add('dark', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, a.clone().lerp(c, 0.12).add(up), a.clone().lerp(c, 0.88).add(up), c]), 10, 0.3, 6));
    }
  });
  // engine block
  b.add('hull', loft([sect(23.5, 7.4, 4.4), sect(26, 8.4, 5.2), sect(33.5, 8.0, 4.8)]));
  b.add('dark', loft([sect(33, 7.4, 4.2), sect(34.6, 7.0, 3.8)]));
  for (const [x, r] of [[-5, 2.1], [0, 2.9], [5, 2.1]]) { b.add('hull', flat(octo(r * 1.05, r * 1.25, 3)), x, 0, 35); sunEngine(K, x, 0, 36.7, r); }
  for (const s of [-1, 1]) {
    fin(b, 'hull', [[0, 24], [6.5, 31], [6.7, 35], [0, 33]], 0.45, 7.2, 3.4, 0, 0.3, s); neon(new THREE.BoxGeometry(0.55, 0.45, 4.2), 'team', s * 9.2, 9.8, 33);
    neon(new THREE.BoxGeometry(0.15, 0.4, 44), CYAN, s * 2.1, 0, 1); neon(new THREE.BoxGeometry(0.2, 0.4, 14), 'team', s * 7.02, -0.1, -29);
  }
  const out = K.finish();
  cb.forEach((list, i) => list.forEach(([g, x, y, z]) => { K.b.add('c' + i, g, x, y, z); }));
  cb.forEach((_, i) => { const m = K.b.build('c' + i, new THREE.MeshLambertMaterial({ map: K.M.hull.map, color: cargo[i], emissive: new THREE.Color(cargo[i]).multiplyScalar(0.12) })); out.body.add(m); out.hullMats.push(m.material); });
  const pos = [0, 7.2, -23.5], t = turretGroup(K.M.hull, K.M.dark, 0.8);   // one light turret on the bridge roof
  t.group.position.set(...pos); out.body.add(t.group);
  out.turrets = [{ id: 'dorsal', up: 1, base: new THREE.Vector3(...pos), yawGroup: t.yawGroup, pitchGroup: t.pitchGroup, muzzles: t.muzzles, mount: t.group, dome: t.dome }];
  return out;
}
