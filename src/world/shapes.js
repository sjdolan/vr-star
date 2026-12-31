// ---------------------------------------------------------------------------
// shapes.js - big rock shapes to fly through, round and between:
//   TUNNELS   long hollow rocks, gently bent: fly in one end and out of the other
//   SPIRES    tall stone needles standing in groves, all leaning the same way: a slalom
//   CRYSTALS  clusters of glowing shards that pulse on the beat of the music
// Each kind is ONE InstancedMesh (one draw call, plus one for its ink outline), so a map can have many.
// What you hit is a set of overlapping spheres that follows the shape (compound.js), so the bore of a tunnel is really open.
// Tuning: CONFIG.shapes; maps change the counts (src/maps.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { cullEach } from '../render/cullInstances.js';
import { createCompound } from './compound.js';
import { beatNow } from './beat.js';
import { rnd, randQuat, randomSpot, spotOk } from './placement.js';
import { rand } from './random.js';

const S = CONFIG.shapes;
const TAU = Math.PI * 2;

function finish(g, shadeAt) {
  const p = g.attributes.position, col = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const s = shadeAt(v.fromBufferAttribute(p, i)); col[i * 3] = s; col[i * 3 + 1] = s * 0.97; col[i * 3 + 2] = s * 0.94; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  g.computeVertexNormals();
  return g;
}

// --- TUNNEL: bore radius 1, along z, 5.4 long, bent sideways in the middle ---
const LEN = 5.4, bend = (z) => 0.55 * (1 - (2 * z / LEN) ** 2);
export function tunnelShape() {
  // the outline of the wall, once round: along the outside, over the lip, back along the bore, over the other lip
  const prof = [], h = LEN / 2;
  for (let i = 0; i <= 9; i++) { const z = -h + (i / 9) * LEN; prof.push([z, 1.62 - 0.22 * (z / h) ** 4, 1]); }
  prof.push([h + 0.12, 1.22, 0.6]);
  for (let i = 0; i <= 7; i++) { const z = h - (i / 7) * LEN; prof.push([z, 1.02 + 0.06 * (z / h) ** 4, 0.25]); }
  prof.push([-h - 0.12, 1.22, 0.6]);
  const N = 22, M = prof.length, pos = [], idx = [], ph = rnd(0, 6);
  for (const [z, r, rough] of prof) for (let k = 0; k < N; k++) {
    const a = (k / N) * TAU, lump = 1 + rough * (0.09 * Math.sin(a * 3 + z * 1.7 + ph) + 0.07 * Math.sin(a * 5 - z * 3.1) + 0.05 * Math.sin(a * 2 + z * 6 + ph));
    pos.push(Math.cos(a) * r * lump + bend(z), Math.sin(a) * r * lump, z + rough * 0.06 * Math.sin(a * 4 + ph));
  }
  for (let j = 0; j < M; j++) for (let k = 0; k < N; k++) {
    const a = j * N + k, b = j * N + (k + 1) % N, c = ((j + 1) % M) * N + k, d = ((j + 1) % M) * N + (k + 1) % N;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  finish(g, (v) => { const r = Math.hypot(v.x - bend(v.z), v.y); return (r < 1.15 ? 0.62 : 0.85) + 0.16 * Math.sin(v.z * 7 + v.y * 5) * Math.sin(v.x * 6 + ph); });
  // collision: ten rings of twelve spheres in the wall, every other ring turned half a step so there are no chinks
  const offs = [], radii = [];
  for (let j = 0; j < 10; j++) for (let k = 0; k < 12; k++) {
    const z = -h + 0.12 + (j / 9) * (LEN - 0.24), a = ((k + (j % 2) / 2) / 12) * TAU;
    offs.push(new THREE.Vector3(Math.cos(a) * 1.36 + bend(z), Math.sin(a) * 1.36, z)); radii.push(0.41);
  }
  return { geometry: g, offs, radii };
}

// --- SPIRE: a needle along y, from -1 to 1 ---
export function spireShape() {
  const rows = 13, N = 9, ph = rnd(0, 6), width = (y) => 0.2 * Math.pow(Math.max(0, 1 - Math.abs(y) ** 1.7), 0.75) * (1 - 0.25 * y);
  const pos = [], idx = [];
  for (let j = 0; j <= rows; j++) {
    const y = -1 + (2 * j) / rows;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * TAU + y * 0.8, r = width(y) * (1 + 0.16 * Math.sin(a * 2 + y * 9 + ph) + 0.1 * Math.sin(y * 21 + k * 2));
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    }
  }
  for (let j = 0; j < rows; j++) for (let k = 0; k < N; k++) {
    const a = j * N + k, b = j * N + (k + 1) % N, c = a + N, d = b + N;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  finish(g, (v) => 0.78 + 0.2 * Math.sin(v.y * 34 + ph) + 0.1 * Math.sin(v.y * 90));   // bands of strata
  const offs = [], radii = [];
  for (let i = 0; i < 15; i++) { const y = -0.93 + (i / 14) * 1.86; offs.push(new THREE.Vector3(0, y, 0)); radii.push(Math.max(0.07, width(y) * 0.98)); }
  return { geometry: g, offs, radii };
}

// --- CRYSTAL: a quartz cluster. Long six-sided shards fanning out one way from a common root, a few short ones the other way ---
const SHARDS = [   // [lean from the axis, turn round it, length, thickness]
  [0.05, 0, 1, 0.13], [0.5, 0.6, 0.8, 0.1], [0.55, 2.5, 0.86, 0.11], [0.62, 4.3, 0.7, 0.12], [1.05, 1.5, 0.6, 0.09], [1.1, 3.5, 0.52, 0.1], [1.0, 5.4, 0.64, 0.08],
  [2.5, 0.9, 0.55, 0.12], [2.3, 3.0, 0.42, 0.1], [2.75, 4.9, 0.7, 0.1]];
export function crystalShape() {
  const geos = [], offs = [], radii = [], d = new THREE.Vector3(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  for (const [lean, turn, len, w] of SHARDS) {
    d.set(Math.sin(lean) * Math.cos(turn), Math.cos(lean), Math.sin(lean) * Math.sin(turn)); q.setFromUnitVectors(Y, d);
    const tl = w * 2.2, body = new THREE.CylinderGeometry(w, w * 0.8, len - tl, 6, 1, true).toNonIndexed(), tip = new THREE.ConeGeometry(w, tl, 6, 1, true).toNonIndexed();
    body.translate(0, (len - tl) / 2, 0); tip.translate(0, len - tl / 2, 0);
    for (const g of [body, tip]) { g.applyQuaternion(q); geos.push(g); }
    for (let t = w; t < len - w * 0.6; t += w * 1.15) { offs.push(d.clone().multiplyScalar(t)); radii.push(t > len - tl ? w * 0.6 : w * 0.95); }
  }
  const g = mergeGeometries(geos);
  finish(g, (v) => 0.45 + 0.6 * v.length());
  return { geometry: g, offs, radii };
}

export function createShapes(scene, ctx) {
  const field = CONFIG.world.asteroidFieldSize, list = [], kinds = [];
  const RC = CONFIG.asteroids.color, ice = CONFIG.asteroids.style === 'ice', col = new THREE.Color();
  const solid = createCompound(list, field, S.damageScale, 'shape');
  const stone = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: ice, emissive: ice ? 0x15304a : 0x000000 });

  // Put one of `shape` at `pos` if there is room. Collision spheres are turned and scaled once, here.
  function place(kind, pos, quat, scale) {
    const offs = kind.shape.offs.map((o) => o.clone().multiplyScalar(scale).applyQuaternion(quat)), radii = kind.shape.radii.map((r) => r * scale);
    let bound = 0; for (let i = 0; i < offs.length; i++) bound = Math.max(bound, offs[i].length() + radii[i]);
    if (!spotOk(ctx, pos, offs, radii, bound, S.gap, solid)) return false;
    const r = { pos: pos.clone(), quat: quat.clone(), scale, world: offs, radii, sr: 0, bound, kind: kind.name };
    list.push(r); kind.items.push(r);
    return true;
  }
  function kind(name, shape, mat) { const k = { name, shape, mat, items: [], mesh: null }; kinds.push(k); return k; }

  if (S.tunnels.count > 0) {
    const k = kind('tunnel', tunnelShape(), stone());
    for (let i = 0; i < S.tunnels.count; i++) for (let t = 0; t < 60; t++) {
      // lying roughly level, so you meet them the way you fly
      const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.45, 0.45), rnd(0, TAU), rnd(0, TAU), 'YXZ'));
      if (place(k, randomSpot(i < Math.ceil(S.tunnels.count * S.near)), quat, rnd(S.tunnels.scaleMin, S.tunnels.scaleMax))) break;
    }
  }
  if (S.spires.groves > 0) {
    const k = kind('spire', spireShape(), stone()), sp = S.spires, off = new THREE.Vector3();
    for (let i = 0; i < sp.groves; i++) {
      const c = randomSpot(i < Math.ceil(sp.groves * S.near)), lean = new THREE.Euler(rnd(-0.5, 0.5), 0, rnd(-0.5, 0.5));
      let made = 0;
      for (let t = 0; t < sp.perGrove * 14 && made < sp.perGrove; t++) {
        off.set(rnd(-1, 1) * sp.spread, rnd(-0.25, 0.25) * sp.spread, rnd(-1, 1) * sp.spread).add(c);
        const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean.x + rnd(-0.12, 0.12), rnd(0, TAU), lean.z + rnd(-0.12, 0.12)));
        if (place(k, off, quat, rnd(sp.scaleMin, sp.scaleMax))) made++;
      }
    }
  }
  let glowMat = null; const glow = new THREE.Color(S.crystals.color);
  if (S.crystals.count > 0) {
    glowMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: glow.clone() });
    const k = kind('crystal', crystalShape(), glowMat);
    for (let i = 0; i < S.crystals.count; i++) for (let t = 0; t < 40; t++) {
      if (place(k, randomSpot(i < Math.ceil(S.crystals.count * S.near)), randQuat(), rnd(S.crystals.scaleMin, S.crystals.scaleMax))) break;
    }
  }
  for (const k of kinds) {
    if (!k.items.length) { k.shape.geometry.dispose(); k.mat.dispose(); continue; }
    k.mesh = new THREE.InstancedMesh(k.shape.geometry, k.mat, k.items.length);
    k.mesh.name = 'shape:' + k.name; cullEach(k.mesh);
    k.items.forEach((r, i) => k.mesh.setColorAt(i, k.name === 'crystal' ? col.copy(glow).offsetHSL(rnd(-0.05, 0.05), 0, 0.05) : col.setHSL(RC[0], RC[1], RC[2] + 0.05 + rand() * RC[3] * 0.8)));
    scene.add(k.mesh);
  }

  const dummy = new THREE.Object3D();
  return {
    solid,
    update(dt, c) {
      const p = c.ship.position;
      for (const k of kinds) {
        if (!k.mesh) continue;
        k.items.forEach((r, i) => {
          solid.near(r, p, dummy.position);
          dummy.quaternion.copy(r.quat); dummy.scale.setScalar(r.scale); dummy.updateMatrix();
          k.mesh.setMatrixAt(i, dummy.matrix);
        });
        k.mesh.instanceMatrix.needsUpdate = true;
      }
      if (glowMat) glowMat.emissive.copy(glow).multiplyScalar(0.07 + 0.4 * beatNow(c).pulse);
    },
  };
}
