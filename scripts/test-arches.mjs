// Headless check: the hole of an arch is really open, the stone ring is solid.
import * as THREE from 'three';
globalThis.document = { createElement: () => ({ getContext: () => ({}), }) };
const { createArches } = await import('../src/world/arches.js');
const scene = new THREE.Scene();
const arches = createArches(scene);
const r = arches.list[0];
// Put arch 0 at the origin region: find axis (ring normal = local z) and a point at ring centre.
const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(r.quat);
const centre = r.pos.clone();
const out = { depth: 0, normal: new THREE.Vector3(), damageScale: 1 };
const shipR = 6;
let ok = true;
// Fly a line along the ring axis through the centre: must be free all the way.
for (let t = -120; t <= 120; t += 2) {
  const p = centre.clone().addScaledVector(normal, t);
  if (arches.contact(p, shipR, out) ) { ok = false; console.log('blocked inside hole at', t, out.depth); break; }
}
// A point on the ring (tube centre) must be solid.
const onRing = centre.clone().add(r.world[3]);
const solid = arches.contact(onRing, shipR, out);
// A segment through the hole must not hit; across the stone must hit.
const a = centre.clone().addScaledVector(normal, -200), b = centre.clone().addScaledVector(normal, 200);
const through = arches.segmentHit(a, b, null);
const a2 = onRing.clone().addScaledVector(normal, -200), b2 = onRing.clone().addScaledVector(normal, 200);
const stone = arches.segmentHit(a2, b2, null);
console.log({ holeFree: ok, ringSolid: solid, laserThroughHole: through, laserAcrossStone: stone > 0, holeDiameter: ((1 - 0.38 * 1) * r.scale * 2).toFixed(0) });
if (!ok || !solid || through >= 0 || !(stone > 0)) process.exit(1);
