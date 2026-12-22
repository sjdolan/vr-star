// ---------------------------------------------------------------------------
// shipModels.js - the detailed fighter models: the hostile "Talon" and your wingman, the "Sabre".
// Smooth lathe-turned fuselages, bevelled swept wings, engine nacelles with intake rings and
// nozzles, cannon pods, fins, panel plates and antennas. All original shapes.
//
// Each model is a handful of merged meshes (one per material), so a ship costs only a few draw
// calls. Hull materials are MeshLambertMaterial with a painted-metal texture; the cockpit target
// display draws a wireframe copy of just those hull meshes, and hit flashes use their emissive.
// Both builders return { root, body, hullMats }, exactly like the old simple models.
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

// ---- Talon: a predatory forward-swept raider, violet-grey with a glowing canopy and wingtips ----
export function buildTalon(accent) {
  const hull = new THREE.MeshLambertMaterial({ map: tex, color: 0x9c98c4, emissive: 0x1c1a2c });
  const dark = new THREE.MeshLambertMaterial({ map: tex, color: 0x57547a, emissive: 0x100f1a });
  const glow = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
  const fire = new THREE.MeshBasicMaterial({ color: 0xffa14a, toneMapped: false });
  const b = makeBuilder();

  // fuselage: blunt tail, swelling mid-section, long needle nose
  b.add('hull', lathe([[0.0, -5.7], [0.8, -5.5], [1.2, -4.4], [1.35, -2.2], [1.25, 0.2], [1.05, 2.8], [0.8, 5.0], [0.52, 7.0], [0.26, 8.7], [0.0, 9.7]], 16, 0.78));
  b.add('dark', lathe([[0.0, 6.2], [0.3, 7.0], [0.34, 8.6], [0.18, 9.7], [0.0, 10.4]], 10, 1)); // sensor spike
  // canopy: glowing glass with a hull frame around it
  b.add('glow', new THREE.SphereGeometry(0.9, 14, 10), 0, 0.82, -1.7, 0, 0, 0, 0.8, 0.55, 1.9);
  b.add('hull', rbox(1.25, 0.18, 3.6, 0.08), 0, 0.72, -1.7);
  b.add('dark', rbox(0.2, 0.35, 3.8, 0.05), 0, 1.15, -1.5);
  // dorsal spine, keel and sensor blisters
  b.add('hull', rbox(0.45, 0.55, 5.6, 0.1), 0, 1.0, 2.3, -0.06, 0, 0);
  b.add('dark', rbox(0.5, 0.45, 4.4, 0.08), 0, -0.95, 0.6);
  b.add('hull', new THREE.SphereGeometry(0.28, 8, 6), 0, -1.2, -3.4);
  b.add('dark', cylZ(0.02, 0.02, 2.2, 5), 0.3, 1.55, 4.3); b.add('accent', new THREE.SphereGeometry(0.06, 6, 4), 0.3, 1.55, 5.4);
  for (const s of [-1, 1]) {
    // air intakes either side of the cockpit
    b.add('hull', rbox(0.7, 0.75, 2.2, 0.12), s * 1.25, -0.1, -2.9);
    b.add('dark', rbox(0.5, 0.55, 0.2, 0.05), s * 1.25, -0.1, -4.0);
    // forward-swept wing, bevelled
    b.add('hull', plate([[0.8, -0.4], [6.4, -3.4], [6.7, -1.7], [1.4, 3.2]], 0.2, 0.06), s * 0.0 + 0, -0.1, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', plate([[1.2, 0.2], [5.4, -2.0], [5.5, -1.4], [1.6, 1.9]], 0.06, 0.02), 0, 0.12, 0, 0, 0, 0, s, 1, 1); // dark panel on top
    b.add('dark', rbox(0.22, 0.14, 4.4, 0.04), s * 3.6, -0.02, -1.1, 0, s * 0.43, 0);                                    // leading-edge rail
    // wing cannons
    b.add('dark', cylZ(0.12, 0.14, 4.4, 10), s * 3.3, -0.12, -3.1);
    b.add('hull', rbox(0.45, 0.4, 1.8, 0.08), s * 3.3, -0.12, -1.0);
    b.add('hull', cylZ(0.2, 0.2, 0.35, 10), s * 3.3, -0.12, -4.9);
    // wingtip fin + glowing bead
    b.add('hull', rbox(0.14, 1.9, 2.4, 0.05), s * 6.5, 0.3, -0.5, 0, 0, -s * 0.22);
    b.add('glow', new THREE.SphereGeometry(0.3, 10, 8), s * 6.7, -0.5, -1.9);
    // engine nacelles: casing, intake ring, nozzle and fire
    b.add('hull', cylZ(0.68, 0.78, 3.6, 14), s * 1.75, 0.0, 3.6);
    b.add('dark', torusZ(0.7, 0.09), s * 1.75, 0.0, 1.85);
    b.add('dark', cylZ(0.55, 0.7, 0.5, 14), s * 1.75, 0.0, 5.6);
    b.add('fire', new THREE.SphereGeometry(0.62, 12, 8), s * 1.75, 0, 5.75, 0, 0, 0, 1, 1, 1.6);
    b.add('hull', rbox(0.1, 1.5, 1.8, 0.04), s * 2.3, 0.75, 4.4, 0, 0, s * 0.35);                                        // canted tail fin
    // greeble plates and vents on the fuselage and wing roots
    for (let k = 0; k < 4; k++) { b.add('dark', rbox(0.5, 0.05, 0.7, 0.02), s * 0.62, 0.78, -0.6 + k * 1.1, 0, 0, s * 0.5); b.add('dark', rbox(0.04, 0.35, 0.5, 0.02), s * 1.28, 0.1, 0.8 + k * 0.9); }
    b.add('accent', rbox(0.05, 0.05, 2.6, 0.01), s * 1.12, 0.35, 0.8);
  }
  const { root, body } = finish(b, hull, dark, glow, fire, new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false }));
  return { root, body, hullMats: [hull, dark] };
}

// ---- Kestrel: a light interceptor. Small and sharp: a slim dart with short swept-back wings, a bubble canopy and twin engines ----
export function buildKestrel(accent) {
  const hull = new THREE.MeshLambertMaterial({ map: tex, color: 0xb8c4cc, emissive: 0x1a2024 });
  const dark = new THREE.MeshLambertMaterial({ map: tex, color: 0x5d6a74, emissive: 0x0e1215 });
  const glow = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
  const fire = new THREE.MeshBasicMaterial({ color: 0xffa14a, toneMapped: false });
  const b = makeBuilder();
  b.add('hull', lathe([[0.0, -3.6], [0.55, -3.4], [0.8, -2.4], [0.8, -0.4], [0.62, 1.6], [0.4, 3.2], [0.18, 4.6], [0.0, 5.6]], 14, 0.8));   // slim fuselage, needle nose
  b.add('dark', lathe([[0.0, 3.4], [0.16, 4.2], [0.1, 5.4], [0.0, 6.0]], 8, 1));
  b.add('glow', new THREE.SphereGeometry(0.6, 12, 8), 0, 0.5, -0.6, 0, 0, 0, 0.75, 0.6, 1.9);                                                    // bubble canopy
  b.add('hull', rbox(0.9, 0.12, 2.4, 0.06), 0, 0.42, -0.6);
  b.add('dark', rbox(0.3, 0.3, 3.0, 0.05), 0, -0.55, 0.2);
  for (const s of [-1, 1]) {
    b.add('hull', plate([[0.5, 0.2], [3.5, 2.4], [3.4, 3.2], [0.7, 2.6]], 0.14, 0.04), 0, -0.05, 0, 0, 0, 0, s, 1, 1);                          // short swept-back wing
    b.add('dark', plate([[0.9, 0.8], [3.0, 2.3], [2.9, 2.7], [1.0, 2.2]], 0.05, 0.02), 0, 0.1, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', cylZ(0.08, 0.1, 2.6, 8), s * 1.3, -0.12, -1.7);                                                                                // wing-root cannons
    b.add('hull', cylZ(0.34, 0.4, 2.4, 12), s * 0.95, 0.0, 2.6);                                                                                 // twin engines
    b.add('dark', cylZ(0.3, 0.4, 0.4, 12), s * 0.95, 0.0, 3.9);
    b.add('fire', new THREE.SphereGeometry(0.34, 10, 8), s * 0.95, 0, 4.0, 0, 0, 0, 1, 1, 1.5);
    b.add('hull', rbox(0.08, 1.2, 1.4, 0.03), s * 1.15, 0.7, 3.0, 0, 0, s * 0.4);                                                                // canted tail fin
    b.add('glow', new THREE.SphereGeometry(0.16, 8, 6), s * 3.45, -0.05, 3.1);                                                                    // wingtip bead
  }
  const { root, body } = finish(b, hull, dark, glow, fire, new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false }));
  return { root, body, hullMats: [hull, dark] };
}

// ---- Bass Drop: the heavy fighter / bomber. A broad, blunt armoured hull with a bomb bay slung under the nose, short thick wings carrying
// big cannon pods, and two huge engine barrels at the back. Warm bronze-grey so it reads apart from the violet Talon. ----
export function buildBassDrop(accent) {
  const hull = new THREE.MeshLambertMaterial({ map: tex, color: 0xc2a58a, emissive: 0x241a12 });
  const dark = new THREE.MeshLambertMaterial({ map: tex, color: 0x5c4a3c, emissive: 0x120d09 });
  const glow = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
  const fire = new THREE.MeshBasicMaterial({ color: 0xffa14a, toneMapped: false });
  const b = makeBuilder();
  // fat fuselage with a blunt snub nose
  b.add('hull', lathe([[0.0, -6.4], [1.2, -6.2], [1.9, -4.8], [2.1, -2.0], [2.0, 1.0], [1.6, 4.0], [1.1, 6.2], [0.6, 7.6], [0.0, 8.2]], 18, 0.72));
  b.add('dark', rbox(2.4, 0.5, 6.2, 0.1), 0, 1.15, -1.0);                                    // dorsal armour deck
  b.add('glow', new THREE.SphereGeometry(1.0, 14, 10), 0, 1.05, -1.9, 0, 0, 0, 0.85, 0.6, 1.7); // canopy
  b.add('hull', rbox(1.5, 0.2, 3.4, 0.08), 0, 0.95, -1.9);
  b.add('dark', rbox(0.25, 0.4, 3.6, 0.05), 0, 1.4, -1.8);
  // the bomb bay: a recessed belly cradle with a fat glowing bomb in it
  b.add('dark', rbox(1.7, 0.7, 5.6, 0.1), 0, -1.45, 0.6);
  b.add('hull', cylZ(0.62, 0.62, 3.8, 14), 0, -1.55, 0.5);
  b.add('glow', new THREE.SphereGeometry(0.6, 12, 8), 0, -1.55, -1.4, 0, 0, 0, 1, 1, 1.0);
  b.add('glow', new THREE.SphereGeometry(0.2, 8, 6), 0, -1.55, 2.5);
  for (const z of [-0.8, 0.5, 1.8]) b.add('dark', torusZ(0.66, 0.06, 6, 16), 0, -1.55, z);
  // sensor spike and dorsal fins
  b.add('dark', lathe([[0.0, 6.4], [0.26, 7.2], [0.14, 8.6], [0.0, 9.4]], 8, 1));
  b.add('hull', rbox(0.2, 1.0, 2.6, 0.05), 0, 1.9, 3.0, -0.1, 0, 0);
  for (const s of [-1, 1]) {
    // short thick wings with cannon pods on the leading edge
    b.add('hull', plate([[1.3, -2.0], [7.0, -0.6], [7.0, 1.6], [1.6, 3.4]], 0.38, 0.08), 0, -0.2, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', plate([[1.9, -0.6], [6.0, 0.4], [6.0, 1.0], [2.0, 2.2]], 0.08, 0.02), 0, 0.2, 0, 0, 0, 0, s, 1, 1);
    b.add('hull', cylZ(0.42, 0.46, 3.2, 12), s * 3.6, -0.3, -3.6);                          // cannon pod
    b.add('dark', cylZ(0.18, 0.2, 3.4, 10), s * 3.6, -0.3, -5.9);
    b.add('hull', cylZ(0.3, 0.3, 0.3, 10), s * 3.6, -0.3, -7.6);
    b.add('hull', rbox(0.9, 0.7, 2.4, 0.1), s * 3.6, -0.3, -2.0);
    b.add('glow', new THREE.SphereGeometry(0.32, 10, 8), s * 7.0, -0.2, 0.5);               // wingtip bead
    // twin engine barrels
    b.add('hull', cylZ(0.95, 1.1, 5.4, 16), s * 2.5, 0.0, 4.6);
    b.add('dark', torusZ(0.98, 0.13, 8, 20), s * 2.5, 0.0, 1.9);
    b.add('dark', cylZ(0.8, 0.98, 0.7, 16), s * 2.5, 0.0, 7.5);
    b.add('fire', new THREE.SphereGeometry(0.88, 12, 8), s * 2.5, 0, 7.7, 0, 0, 0, 1, 1, 1.7);
    // upright tail fins and armour plating
    b.add('hull', rbox(0.18, 2.2, 2.8, 0.06), s * 3.2, 1.3, 5.4, 0, 0, s * 0.15);
    b.add('glow', rbox(0.06, 0.06, 1.8, 0.02), s * 3.3, 2.4, 5.4);
    for (let k = 0; k < 4; k++) b.add('dark', rbox(0.7, 0.07, 0.9, 0.03), s * 1.0, 0.82, -3.6 + k * 1.4, 0, 0, s * 0.35);
    b.add('accent', rbox(0.06, 0.06, 3.0, 0.01), s * 1.7, 0.2, 0.0);
  }
  const { root, body } = finish(b, hull, dark, glow, fire, new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false }));
  return { root, body, hullMats: [hull, dark] };
}

// ---- Sabre: a sleek pale delta with teal trim and one big ring engine ----
export function buildSabre() {
  const hull = new THREE.MeshLambertMaterial({ map: tex, color: 0xf4fbfc, emissive: 0x14202a, side: THREE.DoubleSide });
  const trim = new THREE.MeshLambertMaterial({ map: tex, color: 0x2fb89c, emissive: 0x0a2a24 });
  const glow = new THREE.MeshBasicMaterial({ color: 0x3affb0, toneMapped: false });
  const fire = new THREE.MeshBasicMaterial({ color: 0x8fefff, toneMapped: false });
  const b = makeBuilder();

  b.add('hull', lathe([[0.0, -4.4], [0.9, -4.2], [1.2, -3.0], [1.2, -0.4], [1.0, 2.4], [0.72, 4.8], [0.42, 6.7], [0.2, 8.2], [0.0, 9.3]], 16, 0.8));
  b.add('trim', lathe([[0.0, 6.0], [0.38, 6.8], [0.3, 8.2], [0.0, 9.9]], 10, 1));
  b.add('glow', new THREE.SphereGeometry(0.85, 14, 10), 0, 0.82, -1.7, 0, 0, 0, 0.75, 0.55, 2.0);
  b.add('hull', rbox(1.2, 0.16, 3.7, 0.08), 0, 0.7, -1.7);
  b.add('trim', rbox(0.3, 0.12, 5.0, 0.05), 0, 0.98, 2.3);
  b.add('trim', rbox(0.9, 0.08, 6.0, 0.04), 0, -0.9, 0.2);
  // big ring engine with spokes and a glowing core
  b.add('trim', torusZ(1.2, 0.3, 10, 26), 0, 0, 5.2);
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; b.add('hull', rbox(0.12, 1.05, 0.2, 0.03), Math.sin(a) * 0.6, Math.cos(a) * 0.6, 5.1, 0, 0, -a); }
  b.add('fire', new THREE.SphereGeometry(0.95, 12, 8), 0, 0, 5.3, 0, 0, 0, 1, 1, 0.8);
  b.add('hull', cylZ(0.9, 0.7, 1.0, 14), 0, 0, 4.2);
  for (const s of [-1, 1]) {
    // swept delta wing + trim edge + root cannon pod
    b.add('hull', plate([[0.7, -3.2], [7.2, 3.6], [7.4, 4.8], [0.9, 4.4]], 0.24, 0.06), 0, -0.1, 0, 0, 0, 0, s, 1, 1);
    b.add('trim', plate([[1.4, -1.6], [6.2, 3.0], [6.4, 3.9], [1.5, 2.6]], 0.05, 0.02), 0, 0.085, 0, 0, 0, 0, s, 1, 1);
    b.add('trim', rbox(0.28, 0.12, 8.3, 0.04), s * 4.0, 0.0, 0.4, 0, s * 0.74, 0);
    b.add('dark', cylZ(0.1, 0.12, 3.6, 10), s * 2.2, -0.12, -3.4);
    b.add('hull', rbox(0.5, 0.42, 2.0, 0.08), s * 2.2, -0.12, -1.6);
    b.add('glow', new THREE.SphereGeometry(0.3, 10, 8), s * 7.3, 0, 4.7);
    // canted tail fins
    b.add('trim', rbox(0.16, 2.5, 2.8, 0.05), s * 0.8, 1.0, 2.9, 0, 0, -s * 0.28);
    // side thrusters and panel greebles
    b.add('hull', cylZ(0.28, 0.34, 1.4, 10), s * 1.35, -0.3, 3.6);
    b.add('fire', new THREE.SphereGeometry(0.24, 8, 6), s * 1.35, -0.3, 4.35);
    for (let k = 0; k < 4; k++) b.add('trim', rbox(0.55, 0.05, 0.7, 0.02), s * 0.65, 0.78, -0.5 + k * 1.1, 0, 0, s * 0.5);
  }
  const { root, body } = finish(b, hull, trim, glow, fire, new THREE.MeshBasicMaterial({ color: 0x3affb0, toneMapped: false }));
  return { root, body, hullMats: [hull, trim] };
}
