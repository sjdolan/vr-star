// ---------------------------------------------------------------------------
// debris.js - lots of small wreckage to weave through: hull plates, beams and
// lumps of twisted metal. They drift slowly and tumble. Three instanced meshes
// (three draw calls for everything). Each piece is a solid sphere for collisions
// and blocks laser bolts. They wrap around the ship like the asteroids, so the
// space around you is always full.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { cullEach } from '../render/cullInstances.js';
import { createSphereField } from './sphereField.js';
import { nearStation } from './keepout.js';
import { rand } from './random.js';

const D = CONFIG.debris;
const rnd = (a, b) => a + rand() * (b - a);

function lumpGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // squash and dent so it reads as twisted metal
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.75 + 0.25 * Math.sin(x * 5 + z * 3) * Math.cos(y * 4);
    p.setXYZ(i, x * k, y * k * 0.7, z * k);
  }
  g.computeVertexNormals();
  return g;
}

export function createDebris(scene) {
  const kinds = [
    { n: D.plates, geo: new THREE.BoxGeometry(1, 0.1, 0.8), size: [7, 26], rad: 0.5 },
    { n: D.beams, geo: new THREE.BoxGeometry(0.12, 0.12, 1), size: [10, 44], rad: 0.4 },
    { n: D.chunks, geo: lumpGeometry(), size: [6, 18], rad: 0.8 },
  ];
  const mat = new THREE.MeshLambertMaterial({ flatShading: true });
  const list = [];
  const color = new THREE.Color();
  const meshes = [];
  for (const k of kinds) {
    const mesh = new THREE.InstancedMesh(k.geo, mat, k.n);
    cullEach(mesh);
    for (let i = 0; i < k.n; i++) {
      const scale = rnd(k.size[0], k.size[1]) * (D.sizeScale / 1.7);
      const axis = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
      list.push({
        pos: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(D.fieldSize / 2),
        vel: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(D.driftMax),
        quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6))),
        axis, spin: rnd(-1, 1) * D.spinMax, scale, radius: scale * k.rad, mesh, index: i,
      });
      mesh.setColorAt(i, color.setHSL(rnd(0.02, 0.1), rnd(0.05, 0.25), rnd(0.18, 0.42)));
    }
    scene.add(mesh);
    meshes.push(mesh);
  }
  // Keep the player's start clear, and the station (they drift, so update() keeps checking).
  for (const r of list) while (r.pos.length() < 80 + r.radius || nearStation(r.pos, r.radius, D.fieldSize)) r.pos.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(D.fieldSize / 2);

  const field = createSphereField(list, D.fieldSize, D.damageScale, 'debris');
  field.dynamic = true;   // (it drifts: the AI's avoid worker gets fresh positions with every batch)
  const dummy = new THREE.Object3D(), qd = new THREE.Quaternion(), c = new THREE.Vector3();
  return {
    field,
    update(dt, ctx) {
      const s = ctx.ship.position;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        if (!(ctx.duel && ctx.duel.on)) r.pos.addScaledVector(r.vel, dt);   // (in a duel it stays put: it has to be in the same place for both players)
        if (nearStation(r.pos, r.radius, D.fieldSize)) r.vel.multiplyScalar(-1); // never drift into the station: turn round
        r.quat.premultiply(qd.setFromAxisAngle(r.axis, r.spin * dt));
        field.near(i, s, c);
        dummy.position.copy(c);
        dummy.quaternion.copy(r.quat);
        dummy.scale.setScalar(r.scale);
        dummy.updateMatrix();
        r.mesh.setMatrixAt(r.index, dummy.matrix);
      }
      for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    },
  };
}
