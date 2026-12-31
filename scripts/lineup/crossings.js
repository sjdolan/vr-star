// Finds ugly places in the stations and carriers (test-crossings.mjs):
//   shared()   two pieces with a surface in the same plane, facing the same way, in different colours: it flickers, or shows in patches
//   through()  a long beam that goes in one side of a thin piece and out of the other (a beam through a thick block is fine; `socket` = a piece made for a beam to go into)
import * as THREE from 'three';
import * as D from '/src/world/stationDesign.js';
import { hulkModel } from '/src/world/hulks.js';
import { carrierModel } from '/src/world/carrierModels.js';
import { drain } from '/src/steps.js';

export const STATIONS = ['station', 'drumStation', 'hubRing', 'spaceport', 'panelFrame'], CARRIERS = ['collective', 'authority', 'syndicate', 'choir'];
const round = (v) => v.toArray().map(Math.round);

// Area (m2) where two triangles in one plane overlap, and the middle of it.
function overlap(A, T, n) {
  let poly = A;
  for (let k = 0; k < 3 && poly.length; k++) {
    const a = T[k], inn = n.clone().cross(T[(k + 1) % 3].clone().sub(a)), out = [];
    poly.forEach((P, q) => { const Q = poly[(q + 1) % poly.length], s = inn.dot(P.clone().sub(a)), t = inn.dot(Q.clone().sub(a)); if (s >= 0) out.push(P); if ((s >= 0) !== (t >= 0)) out.push(P.clone().lerp(Q, s / (s - t))); });
    poly = out;
  }
  if (poly.length < 3) return [0];
  let area = 0; const c = poly.reduce((v, p) => v.add(p), new THREE.Vector3()).divideScalar(poly.length);
  for (let q = 1; q < poly.length - 1; q++) area += poly[q].clone().sub(poly[0]).cross(poly[q + 1].clone().sub(poly[0])).length() / 2;
  return [area, c];
}

function shared(geo, layered) {
  const pos = geo.attributes.position, col = geo.attributes.color, lay = geo.attributes.layer, ix = geo.index && geo.index.array, n = (ix ? ix.length : pos.count) / 3, at = (k) => (ix ? ix[k] : k), T = [];
  for (let i = 0; i < n; i++) T.push([0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(pos, at(i * 3 + j))));
  // pieces = triangles joined by their corners
  const up = Int32Array.from({ length: n }, (_, i) => i), find = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; }, seen = new Map();
  T.forEach((t, i) => t.forEach((v) => { const k = v.toArray().map((x) => Math.round(x * 50)).join(); if (seen.has(k)) up[find(i)] = find(seen.get(k)); else seen.set(k, i); }));
  const planes = {}, spots = {};
  T.forEach((t, i) => {
    const m = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0])); if (m.length() < 8) return; m.normalize();
    const c = [col.getX(at(i * 3)), col.getY(at(i * 3)), col.getZ(at(i * 3))].map((x) => x.toFixed(3)).join() + (layered ? '|' + lay.getX(at(i * 3)) : '');
    (planes[m.toArray().map((x) => Math.round(x * 200)).join() + '|' + Math.round(m.dot(t[0]) / 0.5)] ||= []).push({ t, i, n: m, c, layer: layered ? lay.getX(at(i * 3)) : 0 });
  });
  for (const L of Object.values(planes)) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j]; if (a.c === b.c || find(a.i) === find(b.i)) continue;
    const [area, c] = overlap(a.t, b.t, a.n); if (area < 15) continue;
    const e = spots[[find(a.i), find(b.i)].sort().join() + a.n.toArray().map((v) => v.toFixed(1))] ||= { area: 0, at: round(c), facing: a.n.toArray().map((v) => +v.toFixed(1)).join(), layers: `${a.layer}/${b.layer}` }; e.area = Math.round(e.area + area);
  }
  return Object.values(spots).sort((a, b) => b.area - a.area);
}

function through(parts) {
  const B = parts.filter((p) => !p.glow && !p.hidden && !p.drum && !p.socket).map((p) => { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx, p.ry, p.rz)); return { p, c: new THREE.Vector3(p.x, p.y, p.z), q, s: [p.w, p.h, p.d] }; }), out = [];
  for (const b of B) {
    const S = [...b.s].sort((x, y) => x - y); if (S[2] < 100 || S[2] < S[1] * 8) continue;
    const ax = new THREE.Vector3(...b.s.map((x) => (x === S[2] ? 0.5 * x : 0))).applyQuaternion(b.q), ends = [b.c.clone().add(ax), b.c.clone().sub(ax)];
    for (const o of B) {
      if (o === b || Math.min(...o.s) >= 3 * S[1]) continue;
      const [e, f] = ends.map((v) => v.clone().sub(o.c).applyQuaternion(o.q.clone().invert()).toArray()); let t0 = 0, t1 = 1;
      for (let k = 0; k < 3; k++) { const h = o.s[k] / 2 + S[0] / 2, d = f[k] - e[k]; if (Math.abs(d) < 1e-6) { if (Math.abs(e[k]) > h) t1 = -1; continue; } const u = (-h - e[k]) / d, v = (h - e[k]) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
      if (t1 <= t0 || t0 <= 0.001 || t1 >= 0.999) continue;
      const mid = e.map((x, k) => x + (f[k] - x) * (t0 + t1) / 2), long = o.s.indexOf(Math.max(...o.s)), thin = o.s.indexOf(Math.min(...o.s)), dir = Math.abs(f[thin] - e[thin]) / S[2];
      if (Math.abs(mid[long]) > o.s[long] * 0.4) continue;                                       // (it only ends there: a strut that meets the beam)
      if ([...o.s].sort((x, y) => x - y)[1] > 3 * o.s[thin] && dir < 0.3) continue;              // (the beam lies along a plate: solar panels on their arm)
      out.push({ beam: b.s.map(Math.round).join('x'), piece: o.s.map(Math.round).join('x'), at: round(ends[0].clone().lerp(ends[1], (t0 + t1) / 2)) });
    }
  }
  return out;
}

export function check(name) {
  if (CARRIERS.includes(name)) return { shared: shared(drain(carrierModel(name, 0x35e0ff)).root.children[0].geometry, true), through: [] };
  const d = D[name](); d.parts.forEach((p) => { p.bare = true; });   // (without the small details stuck on it)
  return { shared: shared(drain(hulkModel(d, 1)).geometry), through: through(d.parts) };
}
