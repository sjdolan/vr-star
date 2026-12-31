// ---------------------------------------------------------------------------
// backingDroneModels.js - the little drones of the BACKING VOCALS upgrade, in the Collective's style (collectiveModels.js): indigo
// hulls, sunset stripes and a striped retro sun for an engine. You mostly see them from behind, so that is their best side.
//
// Drawn about 8 units across and scaled down to metres here (nose along -z). -> { hull, neon }: two geometries, both painted
// by their corners, so all the drones together are two instanced meshes.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plate, rbox, cylZ, torusZ } from '../enemies/shipModels.js';
import { kit, loft, st, canopy, sunEngine, stripes, line, fin, octo, flat, sunset, SUNSET, NIGHT } from '../enemies/collectiveModels.js';

const PI = Math.PI, SCALE = 0.3, CYAN = 0x35e0ff;

function done(K) {
  const [hull, dark, neon] = K.finish().body.children;
  const paint = (geo, mat) => {
    const n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) mat.color.toArray(a, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
  };
  const body = mergeGeometries([paint(hull.geometry, K.M.hull), paint(dark.geometry, K.M.dark)]);
  hull.geometry.dispose(); dark.geometry.dispose();
  for (const m of [K.M.hull, K.M.dark, neon.material]) m.dispose();
  body.scale(SCALE, SCALE, SCALE); neon.geometry.scale(SCALE, SCALE, SCALE);
  return { hull: body, neon: neon.geometry };
}
// a gun: a sleeve, a long barrel and a lit muzzle
function gun({ b, neon }, x, y, z, len = 2.6) {
  b.add('hull', rbox(0.5, 0.5, 1.9, 0.1), x, y, z); b.add('dark', cylZ(0.13, 0.16, len, 8), x, y, z - 0.8 - len / 2);
  b.add('dark', flat(octo(0.25, 0.25, 0.5)), x, y, z - 0.8 - len); neon(new THREE.CircleGeometry(0.15, 8).rotateY(PI), CYAN, x, y, z - 1.07 - len);
}

// WINGMAN: a tiny Sawtooth without a pilot: one big sun, toothed wings, two raked fins, twin guns
export function buildWingman(accent) {
  const K = kit('sawtooth', accent), { b, neon } = K;
  b.add('hull', loft([st(-4.4, 0.15, 0.4, 0.2, -0.05, -0.25, -0.5), st(-2.6, 0.55, 1.05, 0.5, 0.6, -0.1, -0.85), st(0.4, 0.8, 1.4, 0.75, 0.95, 0, -1.0), st(2.6, 0.75, 1.25, 0.75, 0.9, 0, -0.9)]));
  b.add('dark', loft([st(-4.9, 0.06, 0.16, 0.08, -0.15, -0.25, -0.38), st(-4.1, 0.24, 0.52, 0.28, 0.05, -0.22, -0.58)]));
  canopy(K, [[-3.3, 0.2, 0.04], [-2.3, 0.6, 0.55], [-1.0, 0.68, 0.7], [0.4, 0.4, 0.35]], 0.55, [-2.2, -0.8]);
  b.add('dark', flat(octo(1.42, 1.42, 0.5)), 0, 0, 2.5); b.add('hull', flat(octo(1.42, 1.2, 0.9)), 0, 0, 3.0);
  sunEngine(K, 0, 0, 3.5, 1.15, 0.5);
  const teeth = [[4.3, 0.6], [4.3, 2.5], [2.95, 1.35], [2.95, 2.9], [1.6, 1.9]];
  for (const s of [-1, 1]) {
    const W = [0, -0.1, 0, 0, 0, -s * 0.12];
    b.add('hull', plate([[0.9, -1.8], [1.7, -1.4], ...teeth, [0.9, 2.2]], 0.24, 0.07), ...W, s, 1, 1);
    for (const y of [0.22, -0.22]) stripes(K, [1.7, -0.85], [4.15, 0.95], 0.45, 0.28, y, s, W);
    line(K, teeth, 0, 0.16, 'team', s, W);
    fin(b, 'hull', [[0, 0.4], [2.1, 2.5], [2.2, 3.4], [0, 2.9]], 0.16, 0.85, 0.7, 0, 0.42, s);
    neon(new THREE.BoxGeometry(0.2, 0.2, 1.1), 'team', s * 1.78, 2.72, 2.95);
    gun(K, s * 2.3, -0.62, 0);
  }
  return done(K);
}

// TRIPOD: a round body with one big glass eye, three arms with a small sun on each, one gun under the chin
export function buildTripod(accent) {
  const K = kit('sequencer', accent), { b, neon } = K;
  b.add('hull', new THREE.SphereGeometry(1.75, 14, 9).toNonIndexed(), 0, 0, 0, 0, 0, 0, 1, 1, 1.05);
  b.add('dark', torusZ(1.72, 0.2, 5, 16), 0, 0, 0.35);
  b.add('dark', torusZ(1.2, 0.18, 5, 14), 0, 0, -1.35);
  neon(new THREE.SphereGeometry(1.16, 14, 9), (x, y) => (y > 0.42 ? NIGHT : y > 0 ? sunset(1).lerp(NIGHT, 0.35) : sunset(0.62)), 0, 0, -1.1, 0, 0, 0, 1, 1, 0.85);
  b.add('hull', flat(octo(1.45, 1.15, 1.1)), 0, 0, 1.75);
  sunEngine(K, 0, 0, 2.3, 1.05, 0.5);
  for (let k = 0; k < 3; k++) {
    const a = PI / 2 + k * PI * 2 / 3, c = Math.cos(a), s = Math.sin(a), at = (r) => [c * r, s * r];
    b.add('hull', loft([st(-0.7, 0.12, 0.2, 0.12, 0.3, 0, -0.3), st(0.9, 0.12, 0.2, 0.12, 0.24, 0, -0.24)]).rotateZ(PI / 2).scale(1.9, 1, 1), ...at(2.4), 0.3, 0, 0, a);
    b.add('hull', flat(octo(0.52, 0.66, 2.0)), ...at(3.45), 0.2); b.add('hull', flat(octo(0.66, 0.5, 0.8)), ...at(3.45), 1.6);
    b.add('dark', flat(octo(0.7, 0.7, 0.3)), ...at(3.45), 0.7); b.add('dark', new THREE.SphereGeometry(0.42, 8, 6), ...at(3.45), -0.85);
    sunEngine(K, ...at(3.45), 2.05, 0.5, 0.5);
    b.add('hull', plate([[0, -0.6], [1.5, 1.2], [1.5, 1.9], [0, 1.4]], 0.16, 0.05), ...at(3.9), 0, 0, 0, a);
    neon(new THREE.BoxGeometry(0.14, 0.24, 0.8), 'team', ...at(5.42), 1.55, 0, 0, a);
    for (let j = 0; j < 3; j++) neon(new THREE.BoxGeometry(0.2, 0.52, 0.2), SUNSET[j], ...at(2.0 + j * 0.3), -0.42 + j * 0.02, 0, 0, a);
  }
  gun(K, 0, -1.75, -0.6, 2.4);
  return done(K);
}

// MANTA: a flying wing: a swept crescent, two suns in its back edge, a glass eye in the middle, a gun in each root
export function buildManta(accent) {
  const K = kit('arp', accent), { b, neon } = K;
  b.add('hull', loft([st(-3.4, 0.2, 0.5, 0.25, 0.0, -0.1, -0.3), st(-1.8, 0.7, 1.3, 0.7, 0.62, 0, -0.6), st(0.4, 0.95, 1.9, 1.0, 0.85, 0.05, -0.7), st(2.4, 0.7, 1.7, 0.8, 0.6, 0.05, -0.45)]));
  canopy(K, [[-2.9, 0.25, 0.04], [-1.9, 0.62, 0.5], [-0.7, 0.68, 0.6], [0.6, 0.4, 0.3]], 0.52, [-1.8, -0.6]);
  b.add('dark', rbox(1.0, 0.18, 1.6, 0.05), 0, 0.82, 1.4);
  for (let j = 0; j < 3; j++) neon(new THREE.BoxGeometry(0.7, 0.08, 0.22), SUNSET[j], 0, 0.93, 0.95 + j * 0.42);
  for (const s of [-1, 1]) {
    const W = [0, 0.05, 0, 0, 0, s * 0.16];
    b.add('hull', plate([[1.0, -1.7], [3.2, -0.4], [5.0, 1.7], [5.5, 3.9], [4.2, 2.6], [2.9, 2.0], [1.0, 2.2]], 0.34, 0.1), ...W, s, 1, 1);
    for (const y of [0.3, -0.3]) stripes(K, [2.6, -0.25], [4.75, 1.95], 0.42, 0.26, y, s, W);
    line(K, [[2.9, 2.1], [4.2, 2.7], [5.5, 4.0]], 0, 0.17, 'team', s, W);
    b.add('hull', flat(octo(0.75, 0.92, 2.4)), s * 1.75, 0.12, 1.1); b.add('dark', flat(octo(0.96, 0.96, 0.3)), s * 1.75, 0.12, 1.5); b.add('hull', flat(octo(0.92, 0.8, 0.7)), s * 1.75, 0.12, 2.6);
    sunEngine(K, s * 1.75, 0.12, 2.98, 0.76, 0.5);
    fin(b, 'hull', [[0, 0], [1.3, 1.5], [1.3, 2.2], [0, 1.9]], 0.15, 5.0, 0.85, 1.7, -0.25, s);
    gun(K, s * 1.3, -0.65, -0.6, 2.2);
  }
  return done(K);
}
