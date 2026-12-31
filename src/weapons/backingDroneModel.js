// ---------------------------------------------------------------------------
// backingDroneModel.js - the little drones of the BACKING VOCALS upgrade, in the Collective's style (collectiveModels.js): indigo
// hulls, sunset stripes and a striped retro sun for an engine. You mostly see them from behind, so that is their best side.
//
// Drawn about 8 units across and scaled down to metres here (nose along -z). -> { hull, neon }: two geometries, both painted
// by their corners, so all the drones together are two instanced meshes.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plate, rbox, cylZ, torusZ } from '../enemies/shipModels.js';
import { kit, loft, st, sunEngine, octo, flat, sunset, SUNSET, NIGHT } from '../enemies/collectiveModels.js';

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

// A round body with one big glass eye, three arms with a small sun on each, one gun under the chin
export function buildDrone(accent) {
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
