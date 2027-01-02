// ---------------------------------------------------------------------------
// fixedInk.js - ink lines that are part of the model: thin dark strips lying on both sides of every hard edge, so many millimetres wide.
//
// The usual outline (inkStyle.js) is drawn round whatever the eye sees, always as wide on the screen: right for a ship flying past, but next to you in
// a headset it swells and wanders as you move your head. These lines stay where they are, like paint. For things you see from close by and that never
// bend: the hangar (deck/deckModel.js). Set userData.inkFixed = true on a group, and inkStyle.js draws everything in it this way.
//
//   const geo = yield* inkStrips(geometry, scale)   a little at a time; scale = the size the model is shown at. null: it has no hard edges
//   fixedInkMaterial(colour)   its material: far away, where a strip is thinner than a pixel, it fades instead of flickering
// Numbers: CONFIG.ink.fixed.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export function* inkStrips(geo, scale = 1) {
  const C = CONFIG.ink.fixed, pos = geo.attributes.position, ix = geo.index, count = Math.min(geo.drawRange.count, ix ? ix.count : pos.count), T = Math.floor(count / 3);
  // corners at the same spot (to the millimetre) are one
  const ids = new Map(), P = [], id = (i) => { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = `${Math.round(x * 1e3)},${Math.round(y * 1e3)},${Math.round(z * 1e3)}`; let n = ids.get(k); if (n === undefined) { n = P.length / 3; ids.set(k, n); P.push(x, y, z); } return n; };
  const tri = new Int32Array(T * 3), N = new Float32Array(T * 3), high = new Float32Array(T), edges = new Map(), spread = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), at = (o, n) => o.set(P[n * 3], P[n * 3 + 1], P[n * 3 + 2]);
  const faceKey = (t) => `${Math.round(N[t * 3] * 20)},${Math.round(N[t * 3 + 1] * 20)},${Math.round(N[t * 3 + 2] * 20)}`;
  for (let t = 0; t < T; t++) {
    if (t % 1500 === 1499) yield;
    const q = [0, 1, 2].map((k) => id(ix ? ix.getX(t * 3 + k) : t * 3 + k)); tri[t * 3] = q[0]; tri[t * 3 + 1] = q[1]; tri[t * 3 + 2] = q[2];
    at(a, q[0]); at(b, q[1]); at(c, q[2]); u.subVectors(b, a).cross(v.subVectors(c, a)); const area = u.length(); if (area < 1e-9) { high[t] = 0; continue; }
    u.divideScalar(area).toArray(N, t * 3); high[t] = area / Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
    const face = faceKey(t);
    for (let k = 0; k < 3; k++) {
      const i = q[k], j = q[(k + 1) % 3], h = q[(k + 2) % 3], e = i < j ? `${i},${j}` : `${j},${i}`; if (!edges.has(e)) edges.set(e, []); edges.get(e).push(t);
      at(a, i); u.subVectors(at(b, j), a).normalize(); v.subVectors(at(c, h), a).normalize(); const s = `${i}|${face}`; spread.set(s, (spread.get(s) || 0) + Math.acos(Math.max(-1, Math.min(1, u.dot(v)))));   // the angle of the whole flat face at this corner
    }
  }
  yield;
  const out = [], wide = [], hard = Math.cos(C.angle * Math.PI / 180), dir = new THREE.Vector3(), inn = new THREE.Vector3(), n = new THREE.Vector3(); let done = 0;
  for (const [e, ts] of edges) {
    if (++done % 1500 === 0) yield;
    const open = ts.length === 1;
    if (!open && ts.every((t) => N[t * 3] * N[ts[0] * 3] + N[t * 3 + 1] * N[ts[0] * 3 + 1] + N[t * 3 + 2] * N[ts[0] * 3 + 2] > hard)) continue;
    if (open && !C.open) continue;
    const [i, j] = e.split(',').map(Number); at(a, i); at(b, j); const len = a.distanceTo(b); if (len * scale < C.shortest) continue;
    dir.subVectors(b, a).divideScalar(len);
    const w0 = Math.min(...ts.map((t) => high[t] * scale * C.share));
    const w = Math.max(C.least, Math.min(C.most, w0)) / scale;
    for (const t of ts) {
      n.fromArray(N, t * 3); const h = [0, 1, 2].map((k) => tri[t * 3 + k]).find((q) => q !== i && q !== j); if (h === undefined) continue;
      inn.subVectors(at(c, h), a); inn.addScaledVector(dir, -inn.dot(dir)).normalize();   // across the face, away from the edge
      const face = faceKey(t), cut = (q) => Math.max(-w, Math.min(len * 0.45, w / Math.tan(Math.max(0.15, Math.min(6, spread.get(`${q}|${face}`) || 1.57)) / 2)));   // mitred, to stay on the face
      const p0 = a.clone(), p1 = b.clone(), p2 = b.clone().addScaledVector(inn, w).addScaledVector(dir, -cut(j)), p3 = a.clone().addScaledVector(inn, w).addScaledVector(dir, cut(i));
      const turn = u.subVectors(p1, p0).cross(v.subVectors(p2, p0)).dot(n) > 0;
      for (const p of turn ? [p0, p1, p2, p0, p2, p3] : [p0, p2, p1, p0, p3, p2]) { out.push(p.x + n.x * 0.001 / scale, p.y + n.y * 0.001 / scale, p.z + n.z * 0.001 / scale); wide.push(w * scale); }
    }
  }
  if (!out.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.setAttribute('wide', new THREE.Float32BufferAttribute(wide, 1)); g.computeBoundingSphere();
  return g;
}

export function fixedInkMaterial(color) {
  const C = CONFIG.ink.fixed, m = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFade = { value: new THREE.Vector2(...C.fade) };
    sh.vertexShader = 'attribute float wide;\nuniform vec2 uFade;\nvarying float vInk;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vInk = clamp( ( wide / max( length( mvPosition.xyz ), 0.01 ) - uFade.x ) / ( uFade.y - uFade.x ), 0.0, 1.0 );`);
    sh.fragmentShader = 'varying float vInk;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vInk;');
  };
  m.customProgramCacheKey = () => 'ink-fixed';
  return m;
}
