// ---------------------------------------------------------------------------
// syndicateCapitals.js - the Off-Beat Syndicate's big ships, in the same style as its fighters (syndicateModels.js): mismatched hulls
// welded together, a tug's bridge with green windows, one engine always far too big, parts stolen from the other factions.
//   HI-HAT gunboat         a tug hung with cargo pods, five turrets bolted on top of them
//   BACKBEAT corvette      a long raked blade, one great engine against two small ones
//   RATTLETRAP destroyer   on the Lance's guns: the front half of one ship and the back half of another, joined by a girder
//   RATTLETRAP, wide       on the Bastion's guns: two old hulls lashed side by side, the bridge on the deck between them
//   BOOTLEG freighter      a tug's head on a girder hung with cargo, no two boxes the same
// kind 'player' = your own ship: you sit in its bridge, so the bridge is only its outer shell (seen through from inside).
// Guns and turrets sit where the shared hulls have them. Crash shapes: world/shipShapes.js 'class|syndicate'.
// Drawn round the hull's centre line, then moved so the pilot's eye is the origin (gunboat and freighter: nobody flies them).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { plate, cylZ } from './shipModels.js';
import { mountTurrets, LANCE_EYE, BASTION_EYE, lanceTurrets, bastionTurrets } from './destroyerModels.js';
import { ballTurrets, turretGroup, HULL_Y } from './corvetteModel.js';
import { loft, st } from './collectiveModels.js';
import { kit, rbox, torusZ, turned, pipe, nozzle, intake, scoop, gun, tube, exhausts, NEON } from './syndicateModels.js';

const PI = Math.PI, ZERO = new THREE.Vector3();

// a deck or roof slab, narrower at the front: half width w, from y0 to y1, L long
const slab = (w, y0, y1, L, front = 0.62) => loft([[-L / 2, [[0, y1], [w * front, y1], [w * front, y0], [0, y0]]], [-L * 0.24, [[0, y1], [w, y1], [w, y0], [0, y0]]], [L / 2, [[0, y1], [w * 0.92, y1], [w * 0.92, y0], [0, y0]]]]);
// a command bridge: armoured base, a band of green windows with posts, an overhanging roof
function bridge(K, x, y, z, w, h, L, paint, kind = 'foe', roof = 'dark') {
  if (kind === 'player') { K.add('shell', slab(w, 0, h, L), x, y, z); return; }
  K.add(paint, slab(w, 0, h * 0.5, L), x, y, z); K.add('dark', slab(w * 1.05, h * 0.44, h * 0.51, L * 1.03), x, y, z);
  K.neon(slab(w * 0.95, h * 0.5, h * 0.64, L * 0.97), NEON, x, y, z); K.neon(slab(w * 0.95, h * 0.64, h * 0.78, L * 0.97), 0x2f8a2c, x, y, z);
  K.add(roof, slab(w * 1.08, h * 0.76, h * 0.88, L * 1.06), x, y, z); K.add(paint, slab(w * 0.7, h * 0.86, h, L * 0.7), x, y, z + L * 0.06);
  const t = w * 0.06;
  for (const f of [-0.6, -0.2, 0.2, 0.6]) K.add('dark', rbox(t, h * 0.3, t), x + f * w * 0.95, y + h * 0.64, z - L * 0.488);
  for (const s of [-1, 1]) { K.add('dark', rbox(t, h * 0.3, t), x + s * w * 0.79, y + h * 0.64, z - L * 0.37); for (const f of [-0.23, -0.02, 0.2, 0.42]) K.add('dark', rbox(t, h * 0.3, t), x + s * w * 0.94, y + h * 0.64, z + f * L); }
}
// a cargo box with its corners cut off and two ribs round it
function crate(K, key, x, y, z, w, h, d, rz = 0, ribs = 'dark') {
  const c = Math.min(w, h) * 0.16, box = (o, z0, z1) => { const W = w / 2 + o, H = h / 2 + o, q = [[0, H], [W - c, H], [W, H - c], [W, -H + c], [W - c, -H], [0, -H]]; return loft([[z0, q], [z1, q]]); };
  K.add(key, box(0, -d / 2, d / 2), x, y, z, 0, 0, rz); for (const f of [-0.3, 0.3]) K.add(ribs, box(0.12, d * f - d * 0.035, d * f + d * 0.035), x, y, z, 0, 0, rz);
}
// an open girder along z: four rails, frames and diagonals
function girder(K, x, y, z0, z1, w, h, t, bays) {
  const L = z1 - z0, zm = (z0 + z1) / 2, d = L / bays;
  for (const a of [-1, 1]) for (const c of [-1, 1]) K.add('dark', new THREE.BoxGeometry(t, t, L), x + a * w / 2, y + c * h / 2, zm);
  for (let i = 0; i <= bays; i++) { const z = z0 + i * d; for (const c of [-1, 1]) { K.add('dark', new THREE.BoxGeometry(w, t * 0.7, t * 0.7), x, y + c * h / 2, z); K.add('dark', new THREE.BoxGeometry(t * 0.7, h, t * 0.7), x + c * w / 2, y, z); } }
  for (let i = 0; i < bays; i++) for (const c of [-1, 1]) K.add('steel', new THREE.BoxGeometry(t * 0.5, t * 0.5, Math.hypot(d, h)), x + c * w / 2, y, z0 + (i + 0.5) * d, Math.atan2(h, d) * (i % 2 ? 1 : -1));
}
// a wing of overlapping scrap plates on side s; rows = [[paint, length, z], ...]
function slats(K, s, x, y, z, k, rows, sweep = 0.45) {
  rows.forEach(([key, len, dz], i) => {
    const at = [s * x, y - i * 0.24 * k, z + dz, 0, 0, s * 0.03, s, 1, 1], tip = len * sweep;
    K.add(key, plate([[0, -0.6 * k], [len, tip - 0.45 * k], [len, tip + 0.75 * k], [0, 1.35 * k]], 0.2 * k, 0.04 * k), ...at);
    K.neon(new THREE.BoxGeometry(0.13 * k, 0.26 * k, 1.0 * k), 'team', s * (x + len + 0.04 * k), y - i * 0.24 * k + len * 0.03, z + dz + tip + 0.15 * k);
  });
}
// a long engine body from its intake to its nozzle; bands = [[paint, z0, z1], ...] from front to back, mouth at zEnd
function engine(K, x, y, R, z0, zEnd, paints, tail = 'steel', ring = 'yellow') {
  const zN = zEnd - R * 2.3, n = paints.length;
  paints.forEach((p, i) => { const a = z0 + (zN - z0) * i / n, c = z0 + (zN - z0) * (i + 1) / n; K.add(p, turned(i === 0 ? [[R * 0.76, a], [R * 1.0, a + R * 0.5], [R * 1.04, c]] : [[R * 1.04, a], [R * 1.07, (a + c) / 2], [R * 1.04, c]], 16), x, y, 0); if (i) K.add('dark', torusZ(R * 1.06, R * 0.07, 4, 16), x, y, a); });
  intake(K, x, y, z0 - 0.02, R * 0.76); K.add(ring, torusZ(R * 1.05, R * 0.06, 4, 16), x, y, z0 + R * 0.9); nozzle(K, x, y, zEnd, R, R * 2.5, tail);
}
const mast = (K, x, y, z, h, t) => { K.add('dark', new THREE.BoxGeometry(t, h, t), x, y + h / 2, z); for (const [f, L, d] of [[0.5, 0.3, 1], [0.66, 0.2, -1], [0.8, 0.14, 1]]) K.add('dark', new THREE.BoxGeometry(t * 0.6, t * 0.6, h * L), x, y + h * f, z + d * h * L * 0.5, -0.12 * d); K.neon(new THREE.OctahedronGeometry(t * 0.9), 'team', x, y + h + t * 0.6, z); };
const boxAt = (K, key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => K.add(key, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);

// ---- HI-HAT: a gunboat. A tug with a hammerhead cab, cargo pods welded along its sides and five turrets bolted on wherever they fitted ----
export function buildHiHat(accent) {
  const K = kit(accent, 4), { add, neon } = K;
  // the spine hull
  add('rust', loft([st(-14, 2.2, 3.4, 2.0, 2.6, 0, -2.6), st(-4, 2.6, 4.0, 2.4, 3.2, 0, -3.2), st(8, 2.6, 4.0, 2.4, 3.2, 0, -3.2), st(17, 2.0, 3.2, 1.8, 2.4, 0, -2.4)]));
  // the cab: a wide armoured head, one cheek longer than the other
  add('dark', loft([st(-26, 1.6, 2.6, 1.7, 0.2, -0.6, -1.9), st(-24, 2.6, 3.9, 2.7, 1.2, -0.4, -2.5)]), 0.3, 0, 0);
  add('maroon', loft([st(-24.1, 2.6, 3.9, 2.7, 1.2, -0.4, -2.5), st(-19, 3.6, 5.1, 3.4, 2.6, -0.2, -3.1), st(-13.5, 3.4, 4.8, 3.2, 2.9, -0.1, -3.0)]), 0.3, 0, 0); add('dark', loft([st(-13.6, 3.6, 5.0, 3.4, 3.1, -0.1, -3.2), st(-12.7, 3.6, 5.0, 3.4, 3.1, -0.1, -3.2)]), 0.3, 0, 0);
  bridge(K, 0.3, 2.3, -17.6, 3.1, 4.0, 7.4, 'rust'); scoop(K, 0.3, -1.3, -25.4, 3.2, 1.6, 5);
  boxAt(K, 'yellow', 0.2, 0.7, 4.6, -4.6, 1.1, -17.6, 0, 0.06, 0.35); boxAt(K, 'steel', 0.24, 1.6, 3.4, 5.35, -0.6, -17.4, 0, -0.05, -0.2);
  // pods
  crate(K, 'steel', 0, 3.6, -5, 5.4, 3.6, 7.4, 0.03); crate(K, 'maroon', -4.0, 0.3, 2, 3.0, 5.4, 7.6, 0.04); crate(K, 'teal', 3.9, 0, -9.6, 3.0, 5.0, 6.4, -0.03);
  crate(K, 'rust', 3.6, 0.9, 7.2, 4.0, 4.2, 6.2, -0.04, 'yellow'); crate(K, 'steel', 0, -4.0, 4, 4.8, 3.0, 7.8, 0); crate(K, 'white', 3.9, -0.6, -0.9, 2.8, 4.0, 5.4, 0.02); boxAt(K, 'navy', 0.12, 1.0, 5.45, 5.32, -0.4, -0.9, 0, 0, 0.02);
  // struts up to the outsized engine on the right, two little ones on the left
  add('dark', plate([[1.5, 9], [8, 11], [8, 17], [1.5, 17]], 1.0, 0.1), 0, 0.2, 0); engine(K, 7.6, 0.4, 3.1, 7.6, 27, ['steel', 'rust']); engine(K, -3.4, 1.9, 1.35, 11, 24.5, ['white'], 'navy'); engine(K, -3.0, -1.7, 1.6, 10, 24, ['steel'], 'steel', 'brass');
  add('dark', loft([st(16.8, 2.1, 3.3, 1.9, 2.5, 0, -2.5), st(20, 1.4, 2.4, 1.3, 1.7, 0, -1.7)])); nozzle(K, 0.6, 0, 22.6, 1.2, 3.2);
  // a stolen Sawtooth wing on the left, plates on the right
  add('violet', plate([[4.6, 7], [11.4, 12.4], [11.4, 16.0], [9.8, 14.6], [9.8, 17.2], [8.2, 15.6], [8.2, 18], [6.4, 16.2], [4.6, 16.6]], 0.42, 0.1), 0, 0.2, 0, 0, 0, -0.08, -1, 1, 1); neon(new THREE.BoxGeometry(0.3, 0.5, 3.2), 'team', -11.3, 1.15, 14.2, 0, 0, -0.08);
  neon(new THREE.BoxGeometry(0.3, 0.5, 3.4), 'team', 10.85, 0.6, 12.6);
  exhausts(K, -1, 4, 3.0, 2.4, -11.6, 2.0); add('brass', pipe([[2.6, 3.0, 1.6], [4.6, 3.9, 4.4], [6.4, 4.0, 8.6], [7.2, 3.4, 12]], 0.34)); add('brass', pipe([[2.2, 3.2, 1.8], [3.8, 4.4, 5.6], [5.6, 4.6, 10.0], [6.6, 3.7, 14]], 0.26));
  // sensor dish and mast
  add('steel', new THREE.CylinderGeometry(1.9, 0.5, 0.7, 14), -2.6, 6.2, -12.2, 0.7, 0, 0.35); add('dark', new THREE.BoxGeometry(0.4, 3.4, 0.4), -2.4, 4.4, -12.0); mast(K, 2.4, 6.0, -15.2, 4.6, 0.3);
  add('maroon', plate([[0, 0], [5.0, 3.6], [5.0, 5.8], [0, 5.4]], 0.36, 0.08), -1.2, 3.0, 10.6, 0, 0, PI / 2 + 0.22); tube(K, [[-2.9, -2.6, -11], [-3.6, -2.4, -4], [-3.4, -2.5, 10]], 0.12);
  boxAt(K, 'dark', 3.6, 0.5, 3.6, 0, 5.5, -5); boxAt(K, 'dark', 2.8, 1.9, 2.8, 3.6, 3.7, 7); boxAt(K, 'dark', 3.4, 0.5, 3.4, 0, -5.5, 4);
  const out = K.finish(), aft = [0, 0, 1, 24];
  out.turrets = mountTurrets(out.body, out.M, ZERO, [
    { id: 'top1', label: 'TOP FORE', mount: 'top', pos: [0, 5.7, -5], scale: 0.9, rules: { elMin: -6, elMax: 90, cones: [aft], sectors: [[-24, 24, -90, 6]] } },
    { id: 'top2', label: 'TOP AFT', mount: 'top', pos: [3.6, 4.6, 7], scale: 0.9, rules: { elMin: -6, elMax: 90, cones: [aft], sectors: [[-45, 0, -90, 12]] } },
    { id: 'belly', label: 'BELLY', mount: 'belly', pos: [0, -5.7, 4], scale: 0.9, rules: { elMin: -6, elMax: 90, cones: [aft] } },
    { id: 'port', label: 'PORT', mount: 'port', pos: [-5.55, 0.4, 2], scale: 0.85, rules: { elMin: -6, elMax: 90, cones: [aft] } },
    { id: 'stbd', label: 'STBD', mount: 'starboard', pos: [5.45, 0, -10], scale: 0.85, rules: { elMin: -6, elMax: 90, cones: [aft] } },
  ]);
  out.length = 53;
  return out;
}

// ---- BACKBEAT: a corvette. A long raked blade of a hull, gun housings on its shoulders, one great engine against two small ones ----
export function buildBackbeat(kind, accent) {
  const K = kit(accent, 5), { add, neon } = K;
  add('dark', loft([st(-27, 0.3, 0.7, 0.35, -0.5, -0.8, -1.2), st(-23, 0.9, 1.7, 0.95, 0.35, -0.6, -1.7)]));
  add('maroon', loft([st(-23.1, 0.9, 1.7, 0.95, 0.35, -0.6, -1.7), st(-14, 2.1, 3.7, 2.1, 1.9, -0.4, -2.7), st(-7, 2.9, 4.8, 2.8, 3.0, -0.2, -3.3)]));
  add('dark', loft([st(-7.2, 3.1, 5.05, 3.0, 3.25, -0.2, -3.5), st(-6.2, 3.1, 5.05, 3.0, 3.25, -0.2, -3.5)]));
  add('rust', loft([st(-6.4, 2.9, 4.8, 2.8, 3.0, -0.2, -3.3), st(2, 3.2, 5.2, 3.0, 3.4, 0, -3.6), st(10, 3.0, 4.8, 2.8, 3.4, 0, -3.3), st(12, 2.8, 4.5, 2.6, 3.2, 0, -3.1)])); add('yellow', loft([st(4.4, 3.26, 5.28, 3.06, 3.5, 0, -3.68), st(5.0, 3.26, 5.28, 3.06, 3.5, 0, -3.68)]));
  add('steel', loft([st(11.9, 2.7, 4.3, 2.5, 3.05, 0, -3.0), st(19, 1.6, 2.8, 1.5, 1.9, 0, -1.8)])); add('dark', loft([st(11.6, 2.95, 4.7, 2.75, 3.35, 0, -3.25), st(12.4, 2.95, 4.7, 2.75, 3.35, 0, -3.25)]));
  bridge(K, 0, 3.0, 1.4, 2.6, 4.1, 7.6, 'maroon', kind); mast(K, 1.5, 6.9, 3.6, 3.2, 0.2);
  // gun housings, one from another ship
  for (const s of [-1, 1]) {
    add(s < 0 ? 'rust' : 'teal', loft([st(-16, 0.5, 0.85, 0.5, 0.5, 0, -0.6), st(-13.5, 0.7, 1.15, 0.7, 0.8, 0, -0.9), st(-5, 0.6, 1.0, 0.6, 0.6, 0, -0.9)]), s * 3.6, 2.4, 0); add('dark', loft([st(-11.6, 0.76, 1.22, 0.76, 0.86, 0, -0.96), st(-10.8, 0.76, 1.22, 0.76, 0.86, 0, -0.96)]), s * 3.6, 2.4, 0);
    boxAt(K, 'dark', 0.8, 1.8, 6, s * 3.1, 1.4, -9.5); gun(K, s * 3.2, 2.5, -21.4, 0.2, 5.6); gun(K, s * 4.0, 2.5, -20.9, 0.2, 5.1); neon(new THREE.BoxGeometry(0.12, 0.3, 5), 'team', s * 4.72, 2.4, -10.4);
  }
  scoop(K, 0, -2.6, -15.4, 2.4, 1.3, 5); add('dark', loft([[-15, [[0, -2], [1.05, -2], [0.85, -3.2], [0, -3.2]]], [-6, [[0, -2], [1.05, -2], [0.6, -3.2], [0, -3.2]]]]));
  exhausts(K, -1, 4, 4.5, 0.9, -4.6, 2.0); exhausts(K, 1, 3, 4.5, 0.9, -4.6, 2.0);
  // engines
  add('dark', plate([[2, 3], [9, 5], [9, 15], [2, 15]], 1.2, 0.12), 0, 0, 0); add('dark', plate([[2, 5], [7, 7], [7, 15], [2, 15]], 1.2, 0.12), 0, 0, 0, 0, 0, 0, -1, 1, 1);
  engine(K, 8.0, 0.3, 2.9, 1.6, 24.5, ['steel', 'rust', 'steel']); engine(K, -6.9, 1.7, 1.45, 5.0, 21.5, ['white', 'white'], 'navy', 'brass'); add('navy', turned([[1.55, 9.4], [1.55, 10.2]], 16), -6.9, 1.7, 0); engine(K, -7.0, -1.6, 1.6, 4.0, 20.8, ['rust', 'steel']); nozzle(K, 0, 0, 21.4, 1.2, 3.0);
  add('brass', pipe([[3.6, 2.6, 0.6], [5.4, 3.7, 3.0], [6.8, 3.9, 6.6], [7.6, 3.3, 10]], 0.32)); add('brass', pipe([[3.4, 2.9, 2.0], [4.8, 4.2, 4.6], [6.2, 4.4, 8.6], [7.1, 3.5, 12]], 0.24));
  // wings: plates on the left, an Authority wing on the right
  slats(K, -1, 7.6, 0.4, 7.4, 2.4, [['rust', 6.6, -2.4], ['steel', 5.8, 0.6], ['maroon', 4.8, 3.4]], 0.5);
  add('white', plate([[9.6, 3], [15.4, 10], [15.4, 13.4], [9.6, 12.6]], 0.45, 0.1), 0, 0.1, 0, 0, 0, 0.06); add('navy', plate([[10.4, 4.6], [15, 10.2], [15, 11.2], [10.4, 6.2]], 0.7, 0.01), 0, 0.1, 0, 0, 0, 0.06); neon(new THREE.BoxGeometry(0.3, 0.5, 3), 'team', 15.45, 1.05, 11.7, 0, 0, 0.06);
  add('maroon', plate([[0, 0], [5.4, 4.2], [5.4, 6.6], [0, 6.2]], 0.36, 0.08), -6.9, 3.0, 9.0, 0, 0, PI / 2 + 0.24); add('rust', plate([[0, 0], [3.6, 2.8], [3.6, 5.0], [0, 5.4]], 0.4, 0.08), 8.2, 3.0, 9.6, 0, 0, PI / 2 - 0.2);
  // patches
  boxAt(K, 'bone', 0.2, 1.5, 3.4, -4.35, 1.5, 7.6, 0, 0.03, -0.45); boxAt(K, 'steel', 0.2, 1.6, 3.0, 4.35, 1.35, -3.4, 0, 0, 0.45); boxAt(K, 'steel', 2.6, 0.16, 3.0, -0.6, 2.55, -10.2, -0.16, 0.2); boxAt(K, 'yellow', 1.6, 0.16, 0.6, 0.9, 1.95, -13.2, -0.17, 0.1);
  tube(K, [[-4.7, -1.2, -7], [-5.1, -1.1, 0], [-4.7, -1.1, 10]], 0.12); tube(K, [[4.7, -1.2, -7], [5.1, -1.1, 0], [4.9, -1.1, 4]], 0.12);
  add('steel', new THREE.CylinderGeometry(2.0, 2.4, 0.7, 14), 0, 3.6, 9.5); add('steel', new THREE.CylinderGeometry(2.4, 2.0, 0.7, 14), 0, -3.65, -1.5);
  const out = K.finish();
  for (const m of out.body.children) m.position.y += HULL_Y;
  out.turrets = ballTurrets(out.body, out.M.hull, out.M.dark); out.length = 52;
  out.turrets[0].blocked = [[45, 125, -90, 0]];   // (the dorsal turret: the big engine)
  return out;
}

// ---- RATTLETRAP (the Lance's guns): the front half of one ship and the back half of another, joined by a girder that was meant to be temporary ----
export function buildRattletrap(kind, accent) {
  const K = kit(accent, 8), { add, neon } = K;
  // the front half
  add('dark', loft([st(-62, 0.5, 1.2, 0.6, -0.8, -1.6, -2.6), st(-54, 1.8, 3.4, 2.0, 1.1, -1.2, -3.6)]));
  add('maroon', loft([st(-54.2, 1.8, 3.4, 2.0, 1.1, -1.2, -3.6), st(-42, 3.8, 6.6, 4.0, 3.8, -0.6, -4.8), st(-30, 5.0, 8.4, 5.0, 5.3, -0.2, -5.6), st(-17, 5.0, 8.2, 5.0, 5.3, 0, -5.6)]));
  for (const z of [-41, -18]) { const k = z < -30 ? 0.8 : 1; add('dark', loft([st(z, 5.2 * k, 8.6 * k, 5.2 * k, 5.6 * k, -0.2, -5.9 * k), st(z + 1.6, 5.2 * (k + 0.01), 8.6 * (k + 0.02), 5.2 * (k + 0.01), 5.6 * (k + 0.02), -0.2, -5.9 * k)])); }
  add('steel', loft([st(-29, 1.6, 2.8, 1.6, 1.8, 0, -1.8), st(-25, 2.0, 3.2, 2.0, 2.2, 0, -2.2), st(-19, 2.0, 3.2, 2.0, 2.2, 0, -2.2)]), 8.2, -0.4, 0);
  scoop(K, 0, -5.0, -44, 5.0, 2.6, 7); add('dark', loft([[-43.5, [[0, -3.6], [2.2, -3.6], [1.8, -6.2], [0, -6.2]]], [-30, [[0, -3.6], [2.2, -3.6], [1.4, -5.8], [0, -5.8]]]]));
  // the join
  girder(K, 0, 0, -17, -6, 9, 7.4, 1.0, 3); neon(cylZ(1.7, 1.7, 11, 10), (a, b) => (b > 0.6 ? 0xc8ff4a : b > -0.6 ? NEON : 0x2f8a2c), 0, 0, -11.5); for (const z of [-14.5, -11.5, -8.5]) add('dark', torusZ(1.9, 0.35, 4, 14), 0, 0, z);
  add('brass', pipe([[-5, 3.6, -18], [-6.4, 4.6, -14], [-6.4, 4.6, -9], [-5, 3.6, -5]], 0.55)); add('brass', pipe([[5.4, 2.2, -18], [7.2, 2.6, -14], [7.2, 2.6, -9], [5.6, 2.2, -5]], 0.7)); add('brass', pipe([[3.4, -4, -18], [4.4, -5.2, -14], [4.4, -5.2, -9], [3.4, -4, -5]], 0.5)); boxAt(K, 'yellow', 3.2, 0.5, 13.4, 2.6, 4.7, -11.5, 0.02, 0.06);
  // the back half
  add('dark', loft([st(-6.6, 5.4, 9.2, 5.4, 5.7, 0, -6.0), st(-5, 5.4, 9.2, 5.4, 5.7, 0, -6.0)]));
  add('rust', loft([st(-5.2, 5.2, 8.8, 5.2, 5.3, 0, -5.6), st(12, 5.6, 9.6, 5.6, 5.4, 0, -5.8), st(30, 5.2, 8.8, 5.2, 5.4, 0, -5.7)])); add('yellow', loft([st(15, 5.68, 9.7, 5.68, 5.52, 0, -5.92), st(16.4, 5.68, 9.7, 5.68, 5.52, 0, -5.92)]));
  add('steel', loft([st(29.8, 5.0, 8.4, 5.0, 5.2, 0, -5.5), st(44, 3.2, 5.6, 3.2, 3.6, 0, -3.8)])); add('dark', loft([st(29, 5.4, 9.1, 5.4, 5.6, 0, -5.9), st(30.8, 5.4, 9.1, 5.4, 5.6, 0, -5.9)]));
  bridge(K, 0, 5.0, 6.4, 4.0, 7.4, 13, 'maroon', kind); mast(K, 2.4, 11.8, 9.4, 6.4, 0.5); add('steel', new THREE.CylinderGeometry(2.2, 0.6, 0.9, 14), -1.8, 14.2, 8.6, 0.7, 0, 0.3); boxAt(K, 'dark', 0.5, 2.6, 0.5, -1.8, 12.8, 8.9);
  exhausts(K, -1, 5, 8.4, 1.4, -3.4, 3.4); exhausts(K, 1, 3, 8.4, 1.4, -3.4, 3.4);
  // one engine nearly as big as the ship, and what was left for the other side
  add('dark', plate([[4, 14], [15, 18], [15, 42], [4, 42]], 2.6, 0.2), 0, 0.2, 0); engine(K, 13.6, 0.6, 5.6, 11, 62, ['steel', 'rust', 'steel', 'maroon']);
  engine(K, -5.4, 2.2, 2.6, 34, 56, ['steel']); engine(K, -5.8, -3.0, 2.0, 35, 53, ['rust'], 'steel', 'brass'); nozzle(K, 0.6, 0, 52, 2.9, 8); add('brass', pipe([[6, 4.6, 14], [9.2, 6.0, 18], [11.6, 6.3, 25], [13, 5.8, 32]], 0.8)); add('brass', pipe([[5.4, 4.8, 17], [7.6, 6.2, 22], [10.2, 6.5, 30], [12, 5.8, 38]], 0.6));
  // an Authority escort's hull, bolted on as an outrigger
  for (const z of [6, 22]) add('dark', plate([[7, z], [16, z + 2], [16, z + 6], [7, z + 5]], 1.1, 0.1), 0, -0.4, 0, 0, 0, 0, -1, 1, 1);
  add('white', loft([st(-8, 0.4, 0.9, 0.4, 0.3, 0, -0.6), st(2, 1.6, 2.7, 1.6, 1.8, 0, -2), st(26, 1.7, 2.8, 1.7, 2.0, 0, -2.1), st(34, 1.1, 1.9, 1.1, 1.3, 0, -1.4)]), -17, -0.4, 0); for (const z of [3.4, 18]) add('navy', loft([st(z, 1.78, 2.9, 1.78, 2.1, 0, -2.2), st(z + 2.2, 1.78, 2.9, 1.78, 2.1, 0, -2.2)]), -17, -0.4, 0); nozzle(K, -17, -0.4, 39, 1.7, 5.4, 'navy');
  add('rust', loft([st(9, 1.8, 2.94, 1.8, 2.16, 0, -2.24), st(14, 1.8, 2.94, 1.8, 2.16, 0, -2.24)]), -17, -0.4, 0); neon(new THREE.BoxGeometry(0.3, 0.7, 14), 'team', -19.95, -0.4, 14); neon(new THREE.BoxGeometry(0.3, 0.8, 14), 'team', 19.7, 0.6, 27);
  // fins
  add('maroon', plate([[0, 0], [10, 8], [10, 12.6], [0, 12]], 0.7, 0.14), -4.2, 4.2, 31, 0, 0, PI / 2 + 0.26); neon(new THREE.BoxGeometry(0.22, 0.22, 11.6).rotateX(-0.9), NEON, -5.55, 9.4, 34.8, 0, 0, 0.26); add('violet', plate([[0, 0], [8, 6], [8, 9.4], [6.4, 8.2], [6.4, 11], [4.4, 9.6], [4.4, 12], [0, 12]], 0.7, 0.14), 13.6, 5.8, 29, 0, 0, PI / 2 - 0.2);
  // patches and lines
  boxAt(K, 'steel', 0.4, 3.2, 8, -7.4, 2.4, -30, 0, 0.0, -0.55); boxAt(K, 'bone', 0.4, 3.0, 6, -7.7, 2.5, 20.6, 0, 0, -0.62); boxAt(K, 'teal', 0.4, 3.0, 8, 7.2, 2.6, -36, 0, 0.06, 0.55); boxAt(K, 'steel', 6, 0.4, 7, 1.0, 5.35, 21, 0, 0.12); boxAt(K, 'yellow', 5, 0.4, 1.4, 0, 4.6, -36.6, -0.12);
  tube(K, [[-8.4, -1.4, -30], [-8.7, -1.2, -22], [-8.4, -1.2, -17.6]], 0.22); tube(K, [[-9.2, -1.4, -4], [-9.9, -1.2, 12], [-9.1, -1.2, 29]], 0.22); tube(K, [[9.2, -1.4, -4], [9.9, -1.2, 6], [9.8, -1.2, 14]], 0.22);
  for (const z of [-30, 28]) add('steel', new THREE.CylinderGeometry(z < 0 ? 3.6 : 3.1, 4.2, 0.9, 14), 0, 5.4, z); for (const z of [-22, 30]) add('steel', new THREE.CylinderGeometry(3.6, 3.1, 0.9, 14), 0, -5.8, z);
  const out = K.finish(), defs = lanceTurrets();
  defs[1].rules.sectors = [[-30, 30, -90, 19], [35, 150, -90, 4]];   // (this bridge stands nearer to the aft turret, and the big engine is on its right)
  out.turrets = mountTurrets(out.body, out.M, LANCE_EYE, defs); out.body.position.copy(LANCE_EYE).negate(); out.length = 122;
  return out;
}

// ---- RATTLETRAP, WIDE (the Bastion's guns): two old hulls of different lengths lashed side by side, a bridge on the deck between them ----
export function buildRattletrapWide(kind, accent) {
  const K = kit(accent, 8), { add, neon } = K, P = -10, S = 10;
  // the left hull: long, sharp
  add('dark', loft([st(-58, 0.6, 1.3, 0.7, -0.4, -1.2, -2.2), st(-49, 1.8, 3.2, 1.9, 1.6, -0.8, -3.4)]), P, 0, 0); add('maroon', loft([st(-49.2, 1.8, 3.2, 1.9, 1.6, -0.8, -3.4), st(-34, 3.4, 5.4, 3.4, 4.2, -0.3, -4.8), st(-22, 3.6, 5.6, 3.6, 4.8, 0, -5.0)]), P, 0, 0);
  add('dark', loft([st(-22.6, 3.8, 5.9, 3.8, 5.1, 0, -5.3), st(-21, 3.8, 5.9, 3.8, 5.1, 0, -5.3)]), P, 0, 0); add('rust', loft([st(-21.2, 3.6, 5.6, 3.6, 4.8, 0, -5.0), st(32, 3.6, 5.6, 3.6, 4.8, 0, -5.0)]), P, 0, 0);
  // the right hull: short, blunt, off something clean
  add('dark', loft([st(-42, 2.4, 3.8, 2.4, 1.0, -0.6, -3.0), st(-38, 3.2, 5.0, 3.2, 3.0, -0.3, -4.2)]), S, 0, 0); add('white', loft([st(-38.2, 3.2, 5.0, 3.2, 3.0, -0.3, -4.2), st(-32, 3.8, 5.6, 3.8, 4.6, 0, -4.8), st(-23, 3.8, 5.6, 3.8, 4.8, 0, -4.9)]), S, 0, 0); add('navy', loft([st(-30.4, 3.9, 5.75, 3.9, 4.85, 0, -4.98), st(-28, 3.9, 5.75, 3.9, 4.92, 0, -5.02)]), S, 0, 0);
  add('dark', loft([st(-23.6, 4.0, 5.9, 4.0, 5.1, 0, -5.2), st(-22, 4.0, 5.9, 4.0, 5.1, 0, -5.2)]), S, 0, 0); add('steel', loft([st(-22.2, 3.8, 5.6, 3.8, 4.8, 0, -4.9), st(10, 3.8, 5.6, 3.8, 4.8, 0, -4.9)]), S, 0, 0); add('rust', loft([st(9.8, 3.9, 5.7, 3.9, 4.95, 0, -5.0), st(32, 3.6, 5.6, 3.6, 4.6, 0, -4.8)]), S, 0, 0);
  // what holds them together
  add('dark', loft([st(-20, 4.6, 5.4, 4.6, 2.6, 0, -3.0), st(34, 4.6, 5.4, 4.6, 3.4, 0, -3.4)])); scoop(K, 0, -0.2, -21, 8.4, 4.6, 7); neon(new THREE.PlaneGeometry(6.6, 3.0), 0x2f8a2c, 0, -0.2, -21.06);
  girder(K, 0, 0.4, -36, -29, 10.5, 3.4, 0.9, 1); for (const z of [-17, -9, 27]) { boxAt(K, 'yellow', 13, 0.7, 1.4, 0, 4.7, z, 0, z === -9 ? 0.06 : 0); } add('brass', pipe([[-5, 4.6, -13], [-2.4, 5.4, -12.6], [2.4, 5.4, -13.4], [5.4, 4.6, -13]], 0.6)); 
  crate(K, 'teal', -2.2, 4.4, -4, 4.6, 3.4, 7, 0.0); crate(K, 'rust', 2.8, 4.2, -3.2, 4.2, 3.0, 6, 0.02, 'yellow');
  bridge(K, 0, 3.4, 14, 5.2, 9.2, 14, 'rust', kind); mast(K, 2.6, 11.8, 17, 7, 0.6); add('steel', new THREE.CylinderGeometry(2.6, 0.7, 1.0, 14), -2.4, 14.6, 17, 0.7, 0, 0.3); boxAt(K, 'dark', 0.6, 3, 0.6, -2.4, 12.9, 17.3);
  // engines: one giant, two mediums, two small
  engine(K, P, 0.4, 4.7, 30, 56, ['steel']); engine(K, 7.6, 2.0, 2.6, 30, 49, ['rust'], 'steel', 'brass'); engine(K, 12.8, -1.4, 3.0, 29, 50, ['white'], 'navy'); nozzle(K, -1.6, -0.4, 40, 1.9, 7); nozzle(K, 2.6, 0.6, 39, 1.6, 6);
  // flank armour and turret plates
  for (const s of [-1, 1]) { for (const z of [-16, 4, 24]) add(s < 0 ? 'steel' : 'maroon', new THREE.CylinderGeometry(z === 4 ? 3.5 : 3.1, z === 4 ? 4.1 : 3.7, 0.9, 12).rotateZ(-PI / 2 * s), s * 15.5, 0.5, z); neon(new THREE.BoxGeometry(0.3, 0.6, 9), 'team', s * 15.62, 0.4, -6); neon(new THREE.BoxGeometry(0.3, 0.6, 8), 'team', s * 15.62, 0.4, 14); }
  exhausts(K, -1, 4, 14.6, 2.4, -34, 2.8); exhausts(K, 1, 3, 14.8, 2.4, -6, 2.6);
  // fins, patches, lines
  add('maroon', plate([[0, 0], [9, 7], [9, 11], [0, 11]], 0.7, 0.14), P - 1.6, 4.4, 24, 0, 0, PI / 2 + 0.24); neon(new THREE.BoxGeometry(0.22, 0.22, 10.4).rotateX(-0.92), NEON, P - 2.8, 9.0, 27.2, 0, 0, 0.24); add('white', plate([[0, 0], [6, 4.6], [6, 8], [0, 8.6]], 0.7, 0.14), S + 1.8, 4.4, 24, 0, 0, PI / 2 - 0.26); add('navy', plate([[3.4, 2.7], [4.6, 3.6], [4.6, 8.0], [3.4, 8.2]], 1.0, 0.01), S + 1.8, 4.4, 24, 0, 0, PI / 2 - 0.26);
  boxAt(K, 'steel', 5, 0.4, 8, P + 0.4, 4.9, -9, 0, 0.14); boxAt(K, 'teal', 4, 0.4, 5, P - 0.4, 4.9, 6, 0, -0.1); boxAt(K, 'rust', 5, 0.4, 7, S, 4.9, -14, 0, -0.12); boxAt(K, 'yellow', 5.6, 0.4, 1.4, S, 5.0, 3); boxAt(K, 'yellow', 0.4, 2.6, 1.2, P - 4.2, 2.6, -26, 0, 0, -0.45); boxAt(K, 'bone', 0.4, 2.6, 6, S + 4.9, -2.9, 14, 0, 0, -0.45);
  tube(K, [[P - 5.3, -1.4, -34], [P - 5.8, -1.6, -20], [P - 5.75, -1.8, 30]], 0.2); tube(K, [[S + 5.75, -1.8, -20], [S + 5.8, -1.8, 4], [S + 5.8, -1.8, 28]], 0.2);
  const out = K.finish();
  out.turrets = mountTurrets(out.body, out.M, BASTION_EYE, bastionTurrets()); out.body.position.copy(BASTION_EYE).negate(); out.length = 112;
  return out;
}

// ---- BOOTLEG: the freighter. A tug's head on a long girder hung with whatever is worth moving, no two boxes the same ----
export function buildBootleg(accent) {
  const K = kit(accent, 5), { add, neon } = K;
  add('dark', loft([st(-45, 1.8, 3.0, 2.0, -0.4, -1.2, -2.8), st(-41, 3.2, 4.8, 3.2, 1.4, -0.8, -3.8)])); add('maroon', loft([st(-41.2, 3.2, 4.8, 3.2, 1.4, -0.8, -3.8), st(-33, 4.6, 6.6, 4.4, 4.0, -0.4, -4.6), st(-24, 4.4, 6.2, 4.2, 4.6, 0, -4.4)]));
  add('dark', loft([st(-24.4, 4.7, 6.6, 4.5, 4.9, 0, -4.7), st(-22.8, 4.7, 6.6, 4.5, 4.9, 0, -4.7)])); bridge(K, 0, 3.4, -31.4, 4.2, 6.0, 9.6, 'rust'); mast(K, 3.4, 7.9, -27.6, 5.4, 0.5); scoop(K, 0, -2.4, -43.6, 4.2, 1.9, 6);
  boxAt(K, 'steel', 0.4, 2.8, 5, -6.0, 1.6, -31, 0, 0.1, -0.35); boxAt(K, 'teal', 0.4, 2.8, 4, 6.0, 1.6, -29, 0, 0, 0.35); neon(new THREE.BoxGeometry(0.3, 0.6, 6), 'team', -6.75, -0.5, -30); neon(new THREE.BoxGeometry(0.3, 0.6, 6), 'team', 6.75, -0.5, -30); exhausts(K, -1, 3, 5.6, -2.2, -36, 2.4);
  girder(K, 0, 0, -23, 24, 4.4, 4.4, 0.8, 9); neon(new THREE.BoxGeometry(0.5, 0.5, 46), NEON, 0, 0, 0.5);
  // clamps, then the goods
  for (const z of [-21, -10.4, 0.4, 11, 21.4]) { const f = (w, h) => [[0, h], [w - 2.4, h], [w, h - 2.4], [w, -h + 2.4], [w - 2.4, -h], [0, -h]]; add(z === 0.4 ? 'yellow' : 'steel', loft([[z - 0.5, f(5.6, 5.6)], [z + 0.5, f(5.6, 5.6)]])); }
  const goods = [['rust', 0, 5.8, -15.8, 8, 6, 9], ['teal', 6.0, 0.2, -16, 6, 8, 8.6], ['steel', -5.8, 0, -15.6, 5.6, 9, 9], ['yellow', 0, -5.6, -15.8, 7, 5.4, 8], ['steel', 0, 6.4, -5, 9, 7.2, 9], ['maroon', 5.7, -0.3, -5, 5.6, 9, 9.2], ['rust', -6.2, 0.4, -5, 6.4, 7.4, 8.4], ['teal', 0, -5.8, -5, 8, 5.8, 9.2],
    ['maroon', 0, 5.4, 5.8, 7, 5, 8.6], ['rust', 0, -5.8, 5.6, 9, 6, 9], ['steel', 6.3, 0.6, 16.2, 6.6, 8.4, 8.6], ['rust', 0, 6.0, 16.4, 8.6, 6.4, 9], ['maroon', 0, -5.4, 16, 7, 5, 8.4], ['yellow', -5.6, -0.4, 16.2, 5.4, 7, 7.6]];
  goods.forEach(([key, x, y, z, w, h, d], i) => crate(K, key, x, y, z, w, h, d, (i % 3 - 1) * 0.035, key === 'yellow' || i % 4 ? 'dark' : 'yellow'));
  // in place of one box, a tank of something that glows; in place of another, most of an Authority engine
  add('steel', turned([[1.4, -4.2], [2.7, -3.2], [2.7, 3.2], [1.4, 4.2]], 14), 5.6, 0, 5.8); neon(turned([[2.76, -1.7], [2.76, 1.7]], 14), (a, b) => (b > 1.2 ? 0xc8ff4a : NEON), 5.6, 0, 5.8); for (const z of [-1.9, 0, 1.9]) add('dark', torusZ(2.8, 0.22, 4, 16), 5.6, 0, 5.8 + z);
  engine(K, -5.8, 0.2, 2.5, 0.4, 13.4, ['white'], 'navy'); add('navy', turned([[2.66, 3.4], [2.66, 4.8]], 16), -5.8, 0.2, 0);
  // the stern
  add('rust', loft([st(22.6, 4.6, 7.0, 4.4, 5.0, 0, -4.8), st(31, 4.4, 6.8, 4.2, 4.6, 0, -4.4), st(35, 3.2, 5.2, 3.2, 3.4, 0, -3.2)])); add('dark', loft([st(22.2, 4.8, 7.3, 4.6, 5.3, 0, -5.1), st(23.6, 4.8, 7.3, 4.6, 5.3, 0, -5.1)]));
  engine(K, 8.2, 0.4, 3.9, 23, 45, ['steel', 'rust']); engine(K, -7.6, 1.8, 2.2, 24, 41, ['steel'], 'steel', 'brass'); engine(K, -7.0, -2.9, 1.9, 25, 40, ['maroon']); nozzle(K, 0, 0, 40, 2.4, 6.4); add('brass', pipe([[3, 4.8, 23.4], [5, 6.2, 25], [7.2, 6.0, 28.6], [8, 4.6, 32]], 0.5));
  add('maroon', plate([[0, 0], [6.6, 5], [6.6, 8.4], [0, 8.4]], 0.6, 0.12), -2.8, 4.2, 24.6, 0, 0, PI / 2 + 0.24); neon(new THREE.BoxGeometry(0.2, 0.2, 7.6).rotateX(-0.92), NEON, -3.8, 7.6, 26.9, 0, 0, 0.24); neon(new THREE.BoxGeometry(0.3, 0.7, 6), 'team', 12.35, 0.4, 32); neon(new THREE.BoxGeometry(0.3, 0.6, 5), 'team', -9.95, 1.8, 30);
  const out = K.finish(), pos = [0, 9.4, -31], t = turretGroup(out.M.hull, out.M.dark, 0.8);   // one light turret on the bridge roof, clear of the cargo
  t.group.position.set(...pos); out.body.add(t.group);
  out.turrets = [{ id: 'dorsal', up: 1, base: new THREE.Vector3(...pos), yawGroup: t.yawGroup, pitchGroup: t.pitchGroup, muzzles: t.muzzles, mount: t.group, dome: t.dome }];
  return out;
}
