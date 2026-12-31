// ---------------------------------------------------------------------------
// cullInstances.js - draws only those rocks, bits of debris, mines... that are in view.
//
// Each kind is one InstancedMesh with a copy in every direction round you, and the graphics card used to get them all, most of them behind
// you, and once more for their ink outlines. Now, just before a picture is drawn, the copies this camera can see are packed into a list of
// their own, and the mesh draws from that one; afterwards it has its own numbers back, so that nothing else in the game notices.
// It works for every camera: both eyes in VR (in view of either is enough), the turret windows, a second picture.
//
//   const cull = createInstanceCuller(scene, renderer)
//   cullEach(mesh)      in the file that makes the mesh (its matrices may change every frame)
//   cull.on = false     draw them all (loading.js: everything once, so that it is on the graphics card; the tests)
// The game's own list never goes to the graphics card, only the packed one.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const kinds = new Set();   // { mesh, own, ... } of every mesh that asked for it

export function cullEach(mesh) {
  const k = { mesh, matrix: null, colour: null, drawn: [], n: 0, seenM: -1, seenC: -1, keep: null };
  mesh.frustumCulled = false; mesh.userData.cullEach = k;
  kinds.add(k);
  mesh.addEventListener('dispose', () => { kinds.delete(k); if (k.matrix) { mesh.instanceMatrix = k.matrix; if (k.colour) mesh.instanceColor = k.colour; } });   // (so that three.js frees the lists it has on the card)
  return mesh;
}

export function createInstanceCuller(scene, renderer) {
  const cull = { on: true, drawn: 0, of: 0 };
  if (!renderer.isWebGLRenderer) return cull;   // (the both-eyes trial draws everything)
  const pv = new THREE.Matrix4(), frustums = [new THREE.Frustum(), new THREE.Frustum()], inWorld = new THREE.Matrix4(), out = [];
  const inScene = (o) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };

  const inView = (planes, x, y, z, r) => { for (let p = 0; p < 6; p++) { const P = planes[p], v = P.normal; if (v.x * x + v.y * y + v.z * z + P.constant < -r) return false; } return true; };
  function pack(k, eyes, eye) {
    const mesh = k.mesh, src = mesh.instanceMatrix, col = mesh.instanceColor, n = mesh.count, a = src.array, g = mesh.geometry;
    if (!k.matrix) k.matrix = new THREE.InstancedBufferAttribute(new Float32Array(a.length), 16).setUsage(THREE.DynamicDrawUsage);
    if (col && !k.colour) k.colour = new THREE.InstancedBufferAttribute(new Float32Array(col.array.length), col.itemSize).setUsage(THREE.DynamicDrawUsage);
    if (!g.boundingSphere) g.computeBoundingSphere();
    const c = g.boundingSphere.center, R = g.boundingSphere.radius, w = inWorld.copy(mesh.matrixWorld).elements, ws = mesh.matrixWorld.getMaxScaleOnAxis();
    const dst = k.matrix.array, list = k.drawn; let m = 0, same = src.version === k.seenM && (!col || col.version === k.seenC);
    for (let i = 0; i < n; i++) {
      const o = i * 16, lx = a[o] * c.x + a[o + 4] * c.y + a[o + 8] * c.z + a[o + 12], ly = a[o + 1] * c.x + a[o + 5] * c.y + a[o + 9] * c.z + a[o + 13], lz = a[o + 2] * c.x + a[o + 6] * c.y + a[o + 10] * c.z + a[o + 14];
      const x = w[0] * lx + w[4] * ly + w[8] * lz + w[12], y = w[1] * lx + w[5] * ly + w[9] * lz + w[13], z = w[2] * lx + w[6] * ly + w[10] * lz + w[14];
      const s = Math.max(a[o] * a[o] + a[o + 1] * a[o + 1] + a[o + 2] * a[o + 2], a[o + 4] * a[o + 4] + a[o + 5] * a[o + 5] + a[o + 6] * a[o + 6], a[o + 8] * a[o + 8] + a[o + 9] * a[o + 9] + a[o + 10] * a[o + 10]);
      if (s === 0) continue;   // (a mine that has gone off)
      const r = R * Math.sqrt(s) * ws + 0.02 * (Math.abs(x - eye.x) + Math.abs(y - eye.y) + Math.abs(z - eye.z));   // (and room for the ink line, a few pixels wide at any distance)
      if (cull.on && !inView(frustums[0].planes, x, y, z, r) && !(eyes > 1 && inView(frustums[1].planes, x, y, z, r))) continue;
      if (list[m] !== i) { list[m] = i; same = false; }
      m++;
    }
    if (m !== k.n) same = false;
    if (!same) {
      for (let j = 0; j < m; j++) { const o = list[j] * 16, d = j * 16; for (let q = 0; q < 16; q++) dst[d + q] = a[o + q]; }
      k.matrix.clearUpdateRanges(); if (m) { k.matrix.addUpdateRange(0, m * 16); k.matrix.needsUpdate = true; }
      if (col) {
        const s = col.itemSize, b = col.array, e = k.colour.array;
        for (let j = 0; j < m; j++) for (let q = 0; q < s; q++) e[j * s + q] = b[list[j] * s + q];
        k.colour.clearUpdateRanges(); if (m) { k.colour.addUpdateRange(0, m * s); k.colour.needsUpdate = true; }
      }
      k.n = m; k.seenM = src.version; k.seenC = col ? col.version : -1;
    }
    return m;
  }

  function restore() {
    for (const k of out) { k.mesh.instanceMatrix = k.keep.matrix; k.mesh.instanceColor = k.keep.colour; k.mesh.count = k.keep.count; for (const o of k.mesh.children) if (o.userData.inkOutline) o.instanceMatrix = k.keep.matrix; k.keep = null; }
    out.length = 0;
  }
  const eye = new THREE.Vector3();
  scene.onBeforeRender = (r, s, camera) => {
    if (out.length) restore();   // (the last picture broke off half-way)
    const two = camera.isArrayCamera && camera.cameras.length === 2, look = (f, c) => f.setFromProjectionMatrix(pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
    if (two) camera.cameras.forEach((c, i) => look(frustums[i], c)); else look(frustums[0], camera);
    eye.setFromMatrixPosition(camera.matrixWorld); cull.drawn = cull.of = 0;
    for (const k of kinds) {
      const mesh = k.mesh; if (!mesh.count || !inScene(mesh)) continue;
      const n = pack(k, two ? 2 : 1, eye); cull.drawn += n; cull.of += mesh.count;
      k.keep = { matrix: mesh.instanceMatrix, colour: mesh.instanceColor, count: mesh.count }; out.push(k);
      mesh.instanceMatrix = k.matrix; if (k.colour) mesh.instanceColor = k.colour; mesh.count = n;
      for (const o of mesh.children) if (o.userData.inkOutline) o.instanceMatrix = k.matrix;   // (its count follows by itself: inkStyle.js)
    }
  };
  scene.onAfterRender = restore;
  return cull;
}
