// ---------------------------------------------------------------------------
// collectiveCockpit.js - the canopies of the Synthwave Collective's fighters, made to match the ships from outside
// (enemies/collectiveModels.js): the same faceted hoops over the same shape of glass, sunset stripes and team-colour light,
// and your own ship around you: the nose ahead, the wings, engines and fins when you look over your shoulder.
//
//   buildCollectiveShell(kind, frameMat, glowMat, tub) -> the finished cockpit   kind: 'talon' (Sawtooth) | 'kestrel' (Arp) | 'bassdrop'
//   tub(bulk) adds the seat, walls and floor and returns their { glow, glass }, so lights and glass are one draw call each.
//
// The pilot's eye is at (0,0,0), forward is -Z, the canopy sill is at y = -0.4 (see cockpit.js, which adds the seat, walls and floor).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildArp, buildSawtooth, buildBassDrop, SUNSET } from '../enemies/collectiveModels.js';
import { uvBox } from './textures.js';
import { sunsetGlassMesh } from './glass.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SILL = -0.4, TEAM = 0x35e0ff;

// hoops: [z at the sill, half width, height, how far the top leans back, band width, thickness]. The glass is stretched over them, front to back.
// tip: where the glass meets the nose. eye: the pilot's place in the ship's model, scale: model metres -> cockpit metres.
// canopy: [z from, z to] of the model's own (painted) glass, which is taken off.
export const SHIPS = {
  talon: {
    build: buildSawtooth, scale: 1.15, eye: [0, 1.02, -2.4], canopy: [-6.0, 1.2], sill: 0.5,
    tip: { w: 0.62, h: 0.1, z: -1.5 },
    hoops: [[-0.95, 0.99, 0.98, 0.5, 0.1, 0.05], [0.12, 1.0, 1.06, 0.12, 0.08, 0.045], [0.72, 0.94, 0.94, 0, 0.1, 0.05]], tail: 0.94,
  },
  kestrel: {
    build: buildArp, scale: 1.56, eye: [0, 0.64, -1.25], canopy: [-3.9, 1.5], sill: 0.3,
    tip: { w: 0.55, h: 0.08, z: -1.75 },
    hoops: [[0.5, 0.98, 1.08, 0.12, 0.09, 0.045]], glassHoops: [[-0.9, 0.97, 0.85, 0.42]], tail: 0.94,
  },
  bassdrop: {
    build: buildBassDrop, scale: 1.15, eye: [0, 1.36, -3.6], canopy: [-6.8, -1.1], sill: 0.72,
    tip: { w: 0.85, h: 0.1, z: -1.4 },
    hoops: [[-0.8, 1.06, 1.06, 0.36, 0.17, 0.085], [0.02, 1.08, 1.12, 0, 0.15, 0.075], [0.72, 1.02, 1.04, 0, 0.17, 0.08]], tail: 0.94, spine: true,
  },
};

// the right half of a hoop, sill to top: the same corners as the canopies outside
function hoopPoints([z, w, h, lean]) {
  return [[w, 0], [w * 0.9, h * 0.52], [w * 0.52, h * 0.92], [0, h]].map(([x, y]) => V(x, SILL + y, z + lean * (y / h)));
}
const whole = (half) => [...half, ...half.slice(0, -1).reverse().map((p) => V(-p.x, p.y, p.z))];   // right sill, over the top, left sill
export const flat = (g) => (g.index ? g.toNonIndexed() : g);
// one flat colour in the corners of a shape (for the lit sunset parts: bare geometry, no texture)
export function painted(geo, c) {
  const g = flat(geo), col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(a, i * 3);
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}

// A flat armoured band from a to b: `wide` along the ship, `thick` toward the pilot; plus its light strip on the inside.
export function band(a, b, wide, thick, hull, glow) {
  const Y = b.clone().sub(a), len = Y.length(); Y.normalize();
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const X = V(0, 0, 0.1).sub(mid); X.addScaledVector(Y, -X.dot(Y)).normalize();   // toward the pilot
  const Z = X.clone().cross(Y), M = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(mid);
  const add = (list, w, l, d, off) => list.push(flat(uvBox(new THREE.BoxGeometry(w, l, d), w, l, d)).translate(off, 0, 0).applyMatrix4(M));
  add(hull, thick, len, wide, 0); add(hull, thick * 0.5, len * 0.92, wide * 0.6, thick * 0.6);
  add(glow, 0.01, len * 0.9, Math.min(0.02, wide * 0.2), thick * 0.85 + 0.004);
}
// a shape without texture coordinates (glass)
export const bare = (q) => { q = flat(q); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; };
// a strip of glass between two rows of points
export function skin(A, B, out) {
  for (let i = 0; i < A.length - 1; i++) out.push(A[i], B[i], A[i + 1], A[i + 1], B[i], B[i + 1]);
}

export function buildCollectiveShell(kind, frameMat, glowMat, tub) {
  const S = SHIPS[kind], group = new THREE.Group(); group.name = 'shell-collective-' + kind;
  const hull = [], glow = [], neon = [], pts = [];
  const lit = (geo, c) => neon.push(painted(geo, c));
  const block = (x, y, z, w, h, d) => hull.push(flat(uvBox(new THREE.BoxGeometry(w, h, d), w, h, d)).translate(x, y, z));

  // ---- the hoops, with a knuckle at each corner ----
  for (const H of S.hoops) {
    const P = whole(hoopPoints(H)), [, , , , wide, thick] = H;
    for (let i = 0; i < P.length - 1; i++) band(P[i], P[i + 1], wide, thick, hull, glow);
    for (let i = 1; i < P.length - 1; i++) hull.push(flat(new THREE.CylinderGeometry(thick * 0.75, thick * 0.75, wide * 1.15, 8).rotateX(Math.PI / 2)).translate(P[i].x, P[i].y, P[i].z));
    for (const s of [0, P.length - 1]) block(P[s].x, SILL, P[s].z, thick * 2.1, 0.1, wide * 1.6);   // (a hair wider than the armrest ledge: level with it, the two flicker)
  }
  // ---- the sill: a rail round the foot of the glass, light along the inside, meeting ahead of the dash ----
  const w0 = S.hoops[0][1], tip = S.tip;
  for (const s of [-1, 1]) {
    band(V(s * w0, SILL, -0.95), V(s * w0, SILL, S.tail), 0.12, 0.07, hull, glow);
    band(V(s * w0, SILL, -0.95), V(s * tip.w, SILL, tip.z), 0.1, 0.06, hull, glow);
  }
  band(V(-tip.w, SILL, tip.z), V(tip.w, SILL, tip.z), 0.1, 0.06, hull, []);
  if (S.spine) for (const s of [-1, 1]) for (let i = 0; i < S.hoops.length - 1; i++) {   // the bomber's roof and shoulder rails
    const A = hoopPoints(S.hoops[i]), B = hoopPoints(S.hoops[i + 1]);
    for (const k of [1, 2]) band(V(s * A[k].x, A[k].y, A[k].z), V(s * B[k].x, B[k].y, B[k].z), 0.09, 0.06, hull, glow);
  }
  // ---- glass ----
  const nose = hoopPoints([tip.z, tip.w, tip.h, 0]);
  const rows = [nose, ...[...(S.glassHoops || []), ...S.hoops].map(hoopPoints)].map(whole);
  const last = rows[rows.length - 1]; if (last[0].z < S.tail) rows.push(last.map((p) => V(p.x, p.y, S.tail)));
  // only overhead: the windscreen and the lower side panes are left clear, because blending over the whole view costs the Quest frame rate
  for (let i = 1; i < rows.length - 1; i++) skin(rows[i].slice(1, -1), rows[i + 1].slice(1, -1), pts);
  const bare0 = (S.glassHoops || []).length, panes = [rows.slice(0, bare0 + 2)];   // where the glass can crack (canopyDamage.js): from frame to frame
  for (let i = bare0 + 1; i < rows.length - 1; i++) panes.push([rows[i], rows[i + 1]]);

  // ---- sunset stripes: along the top of the dash and down the side walls ----
  for (let k = 0; k < 3; k++) {
    lit(new THREE.BoxGeometry(1.66, 0.012, 0.026).translate(0, -0.236 + k * 0.013, -0.925 - k * 0.045), SUNSET[2 - k]);
    for (const s of [-1, 1]) lit(new THREE.BoxGeometry(0.004, 0.026, 1.5).translate(s * 0.878, -0.86 - k * 0.045, 0.02), SUNSET[k]);
  }

  const mesh = (list, mat) => { const m = new THREE.Mesh(mergeGeometries(list.map(flat)), mat); group.add(m); return m; };
  const rear = whole(hoopPoints(S.hoops[S.hoops.length - 1])), T = tub(group, rear.map((p) => [p.x, p.y]));   // (the bulkhead is cut to the last hoop)
  mesh(hull, frameMat); mesh([...glow, ...T.glow], glowMat);
  const g = new THREE.BufferGeometry().setFromPoints(pts); g.computeVertexNormals();
  group.add(sunsetGlassMesh(mergeGeometries([g, ...T.glass].map(bare))));

  // ---- your own ship outside, one mesh for the hull (its two paints in the corners), one for everything lit ----
  const own = S.build(TEAM).body, [ex, ey, ez] = S.eye;
  const skinParts = [];
  own.children.forEach((m, i) => {
    const wide = w0 / S.scale, cut = [[-wide, wide, -99, 99, ez - 1.12 / S.scale, ez + 0.97 / S.scale]];   // a shaft for the cockpit, open above and below
    cut.push([-1.9, 1.9, -99, ey - 1.35 / S.scale, ez - 3, ez + 3]);                                                // the belly near you: nothing may hide the view through the glass floor
    if (i > 0) cut.push([-1.6, 1.6, S.sill - 0.26, 9, ...S.canopy]);                                          // the painted glass and its frame
    let geo = m.geometry; for (const c of cut) geo = cutBox(geo, c);
    geo.translate(-ex, -ey, -ez).scale(S.scale, S.scale, S.scale); geo.computeBoundingSphere();
    if (i < 2) {
      const n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) m.material.color.toArray(a, k * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); skinParts.push(geo);
    }
    else neon.push(geo);
  });
  const paint = own.children[0].material.clone(); paint.color.setHex(0xffffff); paint.vertexColors = true; paint.userData.paint = 'own'; paint.userData.paints = own.children.slice(0, 2).map((m) => m.material.color.getHex());
  mesh(skinParts, paint).name = 'ownHull';
  const nm = mesh(neon, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide })); nm.name = 'neon'; nm.material.userData.paint = 'neon';
  group.userData.panes = panes;
  return group;
}

// Cut a box-shaped hole [x0, x1, y0, y1, z0, z1] in a (non-indexed) mesh: triangles are split at the box's faces and the pieces inside dropped.
export function cutBox(geo, box) {
  const names = Object.keys(geo.attributes), size = names.map((n) => geo.attributes[n].itemSize), out = names.map(() => []);
  const at = names.map((n) => geo.attributes[n].array), N = geo.attributes.position.count, pi = names.indexOf('position');
  const keep = (poly) => { for (let k = 1; k < poly.length - 1; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) v.forEach((a, n) => out[n].push(...a)); };
  const mix = (a, b, t) => a.map((arr, n) => arr.map((x, i) => x + (b[n][i] - x) * t));
  for (let i = 0; i < N; i += 3) {
    let poly = [0, 1, 2].map((k) => at.map((arr, n) => Array.from(arr.slice((i + k) * size[n], (i + k + 1) * size[n]))));
    if ([0, 1, 2].some((ax) => poly.every((v) => v[pi][ax] <= box[ax * 2]) || poly.every((v) => v[pi][ax] >= box[ax * 2 + 1]))) { keep(poly); continue; }   // clear of the box
    for (let f = 0; f < 6 && poly.length > 2; f++) {
      const ax = f >> 1, sg = f % 2 ? 1 : -1, d = poly.map((v) => sg * (v[pi][ax] - box[f])), inside = [], outside = [];   // d > 0: beyond this face
      poly.forEach((v, k) => {
        const j = (k + 1) % poly.length; (d[k] > 0 ? outside : inside).push(v);
        if ((d[k] > 0) !== (d[j] > 0)) { const m = mix(v, poly[j], d[k] / (d[k] - d[j])); inside.push(m); outside.push(m); }
      });
      if (outside.length > 2) keep(outside);
      poly = inside;
    }
  }
  const g = new THREE.BufferGeometry(); names.forEach((n, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(out[k], size[k]))); return g;
}
