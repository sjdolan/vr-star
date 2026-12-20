// ---------------------------------------------------------------------------
// arches.js - rocks with a hole right through them (a lumpy ring of stone you can fly through).
// What you see is a lumpy torus; what you can hit is a ring of overlapping spheres that follows
// the same tube, so the hole is really open. One InstancedMesh = one draw call.
// Solid interface like sphereField.js: segmentHit / blocked / contact.
// Tuning: CONFIG.arches.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { nearStation } from './keepout.js';

const A = CONFIG.arches;
const rnd = (a, b) => a + Math.random() * (b - a);

// Torus, ring radius 1, tube radius A.tube, shaped by noise so it looks like rock, with colour variation.
function archGeometry() {
  const g = new THREE.TorusGeometry(1, A.tube, 22, 56);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), v = new THREE.Vector3(), c = new THREE.Vector3();
  const ph = [rnd(0, 6), rnd(0, 6), rnd(0, 6)];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const ang = Math.atan2(v.y, v.x);
    c.set(Math.cos(ang), Math.sin(ang), 0);               // centre of the tube here
    const out = v.clone().sub(c);                           // from tube centre to the surface
    const lump = 1 + 0.1 * Math.sin(ang * 3 + ph[0]) + 0.06 * Math.sin(v.z * 7 + ang * 5 + ph[1]) + 0.03 * Math.sin(ang * 13 + v.z * 11 + ph[2]);
    v.copy(c).addScaledVector(out, lump);
    p.setXYZ(i, v.x, v.y, v.z);
    const s = 0.75 + 0.3 * Math.sin(ang * 9 + v.z * 8 + ph[1]) * Math.sin(ang * 4 + ph[0]);
    col[i * 3] = s; col[i * 3 + 1] = s * 0.97; col[i * 3 + 2] = s * 0.94;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function createArches(scene) {
  const field = CONFIG.world.asteroidFieldSize, half = field / 2;
  const wrap = (v) => ((((v + half) % field) + field) % field) - half;
  const RC = CONFIG.asteroids.color, ice = CONFIG.asteroids.style === 'ice';   // same stone (or ice) as the rocks
  const mat = ice ? new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x8fb4d0, emissive: 0x15304a }) : new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.InstancedMesh(archGeometry(), mat, Math.max(1, A.count));
  mesh.frustumCulled = false;
  const list = [], col = new THREE.Color();
  // Local offsets of the collision spheres around the ring.
  const ringN = A.spheres, sphereR = A.tube * A.solidFactor;
  const offs = [];
  for (let k = 0; k < ringN; k++) { const a = (k / ringN) * Math.PI * 2; offs.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0)); }
  for (let i = 0; i < A.count; i++) {
    let pos;
    const scale = rnd(A.scaleMin, A.scaleMax);
    do { pos = new THREE.Vector3(rnd(-field, field) / 2, rnd(-field, field) / 2, rnd(-field, field) / 2); } while (pos.length() < 250 || nearStation(pos, scale * 1.4)); // clear the start and the station
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3)));
    const world = offs.map((o) => o.clone().multiplyScalar(scale).applyQuaternion(quat));
    list.push({ pos, scale, quat, world, sr: sphereR * scale, bound: scale * (1 + A.tube * 1.2) });
    mesh.setColorAt(i, col.setHSL(RC[0], RC[1], RC[2] + 0.05 + Math.random() * RC[3] * 0.8));
  }
  scene.add(mesh);

  const c = new THREE.Vector3(), d = new THREE.Vector3(), s = new THREE.Vector3(), rel = new THREE.Vector3(), cc0 = new THREE.Vector3();
  const focusList = []; let focusN = -1;
  const near = (r, p, out) => out.set(p.x + wrap(r.pos.x - p.x), p.y + wrap(r.pos.y - p.y), p.z + wrap(r.pos.z - p.z));
  const dummy = new THREE.Object3D();

  const solid = {
    list,
    damageScale: CONFIG.asteroids.damageScale,
    // Centre + hole radius of arches near a point (for the AI's "fly through the hole" tricks).
    update(dt, ctx) {
      const p = ctx.ship.position;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        near(r, p, dummy.position);
        dummy.quaternion.copy(r.quat); dummy.scale.setScalar(r.scale); dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    blocked(point, margin = 0) {
      for (const r of list) {
        near(r, point, c);
        if (c.distanceTo(point) > r.bound + margin) continue;
        const rr = r.sr + margin;
        for (const w of r.world) if (s.copy(c).add(w).distanceToSquared(point) < rr * rr) return true;
      }
      return false;
    },
    // focus(): only the arches that reach into a ball (see solids.js) for segmentHit, until focus(null).
    focus(centre, R) {
      focusN = -1;
      if (!centre) return;
      let n = 0;
      for (const r of list) {
        const reach = R + r.bound;
        if (reach >= half) return;
        near(r, centre, c);
        if (c.distanceToSquared(centre) <= reach * reach) focusList[n++] = r;
      }
      focusN = n;
    },
    segmentHit(a, b, normalOut) {
      d.subVectors(b, a);
      const len2 = d.lengthSq();
      if (len2 < 1e-9) return -1;
      let best = -1;
      const n = focusN >= 0 ? focusN : list.length;
      for (let j = 0; j < n; j++) {
        const r = focusN >= 0 ? focusList[j] : list[j];
        near(r, a, c);
        rel.copy(c).sub(a);
        const u0 = Math.max(0, Math.min(1, rel.dot(d) / len2));
        s.copy(d).multiplyScalar(u0).sub(rel);
        if (s.lengthSq() > r.bound * r.bound) continue;
        for (const w of r.world) {
          const cc = cc0.copy(rel).add(w); // sphere centre relative to a (reused vector: no garbage per test)
          const B = cc.dot(d) / len2, C = (cc.lengthSq() - r.sr * r.sr) / len2;
          const disc = B * B - C;
          if (disc < 0) continue;
          const u = C <= 0 ? 0 : B - Math.sqrt(disc);
          if (u < 0 || u > 1) continue;
          if (best < 0 || u < best) {
            best = u;
            if (normalOut) normalOut.copy(d).multiplyScalar(u).sub(cc).normalize();
          }
        }
      }
      return best;
    },
    contact(pos, radius, out) {
      let bestDepth = 0;
      for (const r of list) {
        near(r, pos, c);
        if (c.distanceTo(pos) > r.bound + radius) continue;
        const reach = r.sr + radius;
        for (const w of r.world) {
          s.copy(c).add(w);
          const d2 = s.distanceToSquared(pos);
          if (d2 >= reach * reach) continue;
          const depth = reach - Math.sqrt(d2);
          if (depth > bestDepth) {
            bestDepth = depth;
            out.normal.copy(pos).sub(s);
            if (out.normal.lengthSq() < 1e-6) out.normal.set(0, 1, 0);
            out.normal.normalize();
          }
        }
      }
      if (bestDepth <= 0) return false;
      out.depth = bestDepth; out.damageScale = solid.damageScale; out.kind = 'arch';
      return true;
    },
  };
  return solid;
}
