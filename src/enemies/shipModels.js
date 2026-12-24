// ---------------------------------------------------------------------------
// shipModels.js - the building blocks every ship model is made of: a builder that merges parts into one mesh per material
// (so a ship costs only a few draw calls), and the basic shapes (turned bodies, bevelled plates, rounded boxes, tubes, rings).
//
// Hull materials are MeshLambertMaterial with a painted-metal texture; the cockpit target display draws a wireframe copy of just
// those hull meshes, and hit flashes use their emissive. Ship builders return { root, body, hullMats, turrets? }.
// The Collective's fighters are in collectiveModels.js, the other factions' in factionModels.js.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { metalTexture, projectUV } from '../ship/textures.js';

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();

export function makeBuilder() {
  const buckets = {};
  return {
    add(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
      let g = geo.index ? geo.toNonIndexed() : geo.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      g.applyMatrix4(M4.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz)));
      if (sx * sy * sz < 0) { // a mirrored copy turns inside-out: swap two corners of every triangle to fix the winding
        for (const name of ['position', 'normal', 'uv']) {
          const at = g.attributes[name], n = at.itemSize, arr = at.array;
          for (let i = 0; i < at.count; i += 3) for (let k = 0; k < n; k++) { const t = arr[(i + 1) * n + k]; arr[(i + 1) * n + k] = arr[(i + 2) * n + k]; arr[(i + 2) * n + k] = t; }
        }
      }
      (buckets[key] || (buckets[key] = [])).push(g);
    },
    build(key, mat, project = true) {
      const list = buckets[key]; if (!list) return null;
      const g = mergeGeometries(list);
      if (project) { projectUV(g, 2.4); }
      return new THREE.Mesh(g, mat);
    },
  };
}

// Smooth body of revolution along Z. profile: [[radius, forwardDistance], ...], nose at the largest distance.
export function lathe(profile, segs = 14, squashY = 0.8) {
  const pts = new THREE.SplineCurve(profile.map(([r, f]) => new THREE.Vector2(r, f))).getPoints(profile.length * 5);
  const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(Math.max(p.x, 0), p.y)), segs);
  g.rotateX(-Math.PI / 2); // forward distance becomes -z
  g.scale(1, squashY, 1);
  g.computeVertexNormals();
  return g;
}
// A flat wing / fin from an outline of [x, zBack] points, thickness t, bevelled.
export function plate(points, t, bevel = 0.05) {
  const sh = new THREE.Shape(); sh.moveTo(points[0][0], points[0][1]); for (const p of points.slice(1)) sh.lineTo(p[0], p[1]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  g.rotateX(Math.PI / 2); g.translate(0, t / 2, 0); // shape y -> +z (towards the tail), thickness centred on y = 0
  g.computeVertexNormals();
  return g;
}
export const rbox = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 1, r);
export const cylZ = (r1, r2, len, seg = 12) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateX(Math.PI / 2);
export const torusZ = (R, r, rs = 8, ts = 24) => new THREE.TorusGeometry(R, r, rs, ts);

export function finish(b, hullMat, darkMat, glowMat, fireMat, accentMat) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  for (const m of [b.build('hull', hullMat), b.build('dark', darkMat), b.build('glow', glowMat, false), b.build('fire', fireMat, false), b.build('accent', accentMat, false)]) if (m) body.add(m);
  return { root, body };
}
export const tex = metalTexture('ship');
