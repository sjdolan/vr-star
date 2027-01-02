// ---------------------------------------------------------------------------
// deckDetail.js - the small things in the hangar, for a player who sits still and looks around: what is on the walls, the floor, the crates and the
// parked ships. Everything goes into the meshes of deckModel.js, so it costs corners, but no drawings of its own.
//   A(colour, geometry, x, y, z, rx, ry, rz) paints a part, N(...) one that shines, sign(name, width, x, y, z, rx, ry) puts up a sign (deckTextures.js).
//   a(...) is A for parts too small to get ink round them (a slat, a rung): half of all corners would be ink.
//   crate / tank / trolley / leg({ A, N, sign }, ...)   roomDetail(...)   shipDetail(model, rnd): small parts that lie on a ship's own skin
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const PI = Math.PI, DARK = 0x2c2963, STEEL = 0x8d8ab0, CREAM = 0xd8d2f0, AMBER = 0xffc72e, PINK = 0xff3f8e, CYAN = 0x35e0ff, DEEP = 0x5a4db4, RUBBER = 0x1d1a38;
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), rod = (r, l, n = 10) => new THREE.CylinderGeometry(r, r, l, n);
const hose = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), pts.length * 7, r, 7);
// parts of a thing that is turned as a whole: f(put) with put(colour, geometry, x, y, z, rx) in its own space
const turned = (A, x, y, z, turn) => { const c = Math.cos(turn), s = Math.sin(turn); return (colour, geo, px, py, pz, rx = 0) => A(colour, rx ? geo.rotateX(rx) : geo, x + px * c + pz * s, y + py, z - px * s + pz * c, 0, turn); };

export function crate({ A, a, N, sign }, colour, w, x, y, z, turn, kind) {   // y = its underside
  const h = w * 0.8, put = turned(A, x, y, z, turn), fine = turned(a, x, y, z, turn), b = w * 0.07;
  put(colour, box(w - 0.08, h - 0.16, w - 0.08), 0, h / 2, 0);
  for (const s of [-1, 1]) { fine(RUBBER, box(w * 0.16, 0.12, w), s * w * 0.3, 0.06, 0); for (const e of [-1, 1]) put(STEEL, box(b, h - 0.12, b), s * (w - b) / 2, h / 2 + 0.05, e * (w - b) / 2); }
  put(STEEL, box(w, 0.1, w), 0, h - 0.07, 0); put(colour, box(w * 0.82, 0.06, w * 0.82), 0, h + 0.01, 0);
  for (const e of [-1, 1]) { put(DARK, box(w * 0.3, 0.09, 0.07), 0, h * 0.72, e * w / 2); fine(STEEL, box(0.12, 0.22, 0.08), w * 0.32, h * 0.86, e * w / 2); fine(STEEL, box(0.12, 0.22, 0.08), -w * 0.32, h * 0.86, e * w / 2); }
  const name = ['SPARE PARTS', 'LOUD', 'THIS SIDE UP', 'STAY ON THE BEAT'][kind % 4];
  for (const e of [0, 1]) { const t = turn + e * PI, o = w / 2 - 0.03; sign(name, w * 0.66, x + Math.sin(t) * o, y + h * 0.42, z + Math.cos(t) * o, 0, t); }
}

export function tank({ A, N, sign }, x, floor, z, facing) {
  A(CREAM, rod(1.7, 6.2, 24), x, floor + 3.9, z); A(CREAM, new THREE.SphereGeometry(1.7, 24, 8, 0, 2 * PI, 0, PI / 2).scale(1, 0.45, 1), x, floor + 7, z);
  A(DARK, rod(1.82, 0.5, 24), x, floor + 0.55, z); for (const y of [2.4, 6.6]) A(STEEL, rod(1.76, 0.16, 24), x, floor + y, z); N(PINK, rod(1.74, 0.5, 24), x, floor + 5, z);
  for (let k = 0; k < 4; k++) A(STEEL, box(0.3, 0.9, 0.3), x + Math.cos(k * PI / 2 + 0.785) * 1.55, floor + 0.3, z + Math.sin(k * PI / 2 + 0.785) * 1.55);
  A(STEEL, rod(0.2, 0.7), x, floor + 7.9, z); A(PINK, new THREE.TorusGeometry(0.34, 0.06, 6, 16).rotateX(PI / 2), x, floor + 8.2, z);
  sign('FUEL', 1.9, x + facing * 1.78, floor + 3.6, z, 0, facing * PI / 2);
}

// a tool trolley: drawers, a worktop with things on it, four wheels
export function trolley({ A, N }, x, y, z, turn, colour = PINK) {
  const put = turned(A, x, y, z, turn);
  put(colour, box(1.5, 0.82, 0.75), 0, 0.6, 0); put(DARK, box(1.6, 0.06, 0.85), 0, 1.04, 0); put(DARK, box(1.6, 0.06, 0.85), 0, 0.2, 0);
  for (let k = 0; k < 4; k++) { put(colour, box(1.36, 0.16, 0.05), 0, 0.33 + k * 0.19, 0.39); put(STEEL, box(0.5, 0.03, 0.05), 0, 0.36 + k * 0.19, 0.43); }
  for (const s of [-1, 1]) { for (const e of [-1, 1]) put(RUBBER, rod(0.1, 0.07, 12).rotateZ(PI / 2), s * 0.62, 0.1, e * 0.3); put(STEEL, box(0.04, 0.3, 0.04), 0.78, 1.15, s * 0.3); } put(STEEL, box(0.05, 0.05, 0.66), 0.78, 1.3, 0);
  put(AMBER, box(0.42, 0.2, 0.26), -0.45, 1.17, -0.1); put(STEEL, rod(0.03, 0.5, 8).rotateZ(PI / 2), 0.15, 1.1, 0.15); put(STEEL, rod(0.025, 0.4, 8).rotateZ(PI / 2), 0.2, 1.1, 0.02); put(CYAN, rod(0.07, 0.18, 10), 0.45, 1.16, -0.18);
}

// one leg of a parked ship: a sleeve, a bright piston and a foot with chocks. k = how stout
export function leg({ A }, x, floor, z, height, k) {
  A(DARK, box(0.55 * k, height * 0.55, 0.72 * k), x, floor + height * 0.725, z); A(STEEL, box(0.68 * k, 0.14, 0.85 * k), x, floor + height * 0.46, z);
  A(CREAM, rod(0.17 * k, height * 0.5, 14), x, floor + height * 0.26, z); A(DARK, rod(0.25 * k, 0.22 * k, 14), x, floor + 0.42 * k, z);
  A(STEEL, new THREE.CylinderGeometry(0.5 * k, 0.72 * k, 0.16 * k, 16), x, floor + 0.25 * k, z); A(RUBBER, rod(0.78 * k, 0.18 * k, 16), x, floor + 0.09 * k, z);
  A(PINK, box(0.1, 0.5 * k, 0.02), x + 0.3 * k, floor + height * 0.5, z + 0.4 * k);   // (a ribbon: take it off before you fly)
  for (const e of [-1, 1]) A(AMBER, box(0.7 * k, 0.2 * k, 0.24 * k), x, floor + 0.1 * k, z + e * 0.95 * k);
}

export function roomDetail({ A, a, N, sign }, { X, F, T, Z0, Z1, ribs, lane }) {
  const L = Z0 - Z1, midZ = (Z0 + Z1) / 2;
  for (const s of [-1, 1]) {
    const at = (d) => s * (X - d), ry = -s * PI / 2;
    // the walkway: a second rail, a kick board, posts, and a bracket under it every 6 m
    A(AMBER, rod(0.035, L - 10, 8).rotateX(PI / 2), at(5.5), F + 11.78, midZ); A(STEEL, box(0.06, 0.22, L - 10), at(5.48), F + 11.41, midZ);
    for (let z = Z0 - 5; z > Z1 + 8; z -= 6) { a(STEEL, box(0.24, 0.05, 0.28), at(5.45), F + 11.33, z); A(STEEL, box(3.6, 0.35, 0.22), at(3.4), F + 10.55, z); A(STEEL, box(0.2, 3.6, 0.2), at(1.7), F + 9.3, z, 0, 0, -s * 0.85); }
    N(CREAM, box(0.12, 0.06, L - 30), at(5.2), F + 10.66, midZ);   // (a thin line of light under its edge)
    // pipes get clamps, and cables run along under them
    for (let z = Z0 - 10; z > Z1 + 8; z -= 8) for (const [y, r] of [[T - 11, 0.7], [T - 13, 0.45]]) { A(DARK, rod(r + 0.09, 0.4, 12).rotateX(PI / 2), at(1.2), y, z); a(DARK, box(1, 0.18, 0.3), at(0.5), y, z); }
    for (const [y, c] of [[9.9, PINK], [9.7, CYAN], [9.5, RUBBER]]) a(c, rod(0.07, L - 12, 6).rotateX(PI / 2), at(0.3), F + y, midZ);
    ribs.forEach((z, i) => {
      // ribs: bands round them, a foot, hazard paint, the number of the bay
      for (const y of [5.5, 9, 17.5]) A(STEEL, box(3.24, 0.5, 4.24), at(1.5), F + y, z); A(DARK, box(3.7, 1.1, 4.7), at(1.6), F + 0.55, z);
      for (const e of [-1, 1]) { A(DEEP, box(2.2, 2.4, 0.3), at(1.6), F + 2.2, z + e * 2.1); A(STEEL, box(0.5, 6, 0.5), at(2.7), F + 7.2, z + e * 1.7); }
      sign('hazard', 3.6, at(3.06), F + 2.1, z, 0, ry); if (i) sign(['01', '02', '03', '04'][i % 4], 3.4, at(3.3), F + 20, z - 0.01, 0, ry);
      if (i === ribs.length - 1) return;
      const m = z - 12;   // the bay between this rib and the next
      // under the walkway: a locker, a box of fuses with its cables, a fire point, a ladder up
      for (let k = 0; k < 4; k++) { const q = m - 6 + k * 1.35; A(k % 2 ? DEEP : STEEL, box(0.9, 2.5, 1.25), at(1.1), F + 1.35, q); a(DARK, box(0.08, 0.3, 0.1), at(1.6), F + 1.4, q + 0.4); for (let j = 0; j < 3; j++) a(DARK, box(0.06, 0.05, 0.7), at(1.57), F + 2.1 + j * 0.13, q); }
      A(CREAM, box(0.5, 1.6, 1.2), at(0.85), F + 2.6, m + 1.4); A(DARK, box(0.08, 1.3, 0.9), at(1.12), F + 2.6, m + 1.4); N(CYAN, box(0.06, 0.1, 0.1), at(1.18), F + 3.1, m + 1.1); N(PINK, box(0.06, 0.1, 0.1), at(1.18), F + 3.1, m + 1.35); N(AMBER, box(0.06, 0.1, 0.1), at(1.18), F + 3.1, m + 1.6);
      for (const e of [-0.3, 0, 0.3]) a(RUBBER, rod(0.06, 6, 6), at(0.75), F + 6.3, m + 1.4 + e);
      A(PINK, rod(0.17, 0.75, 12), at(1), F + 1.3, m + 3.4); A(PINK, rod(0.17, 0.75, 12), at(1), F + 1.3, m + 3.85); A(STEEL, box(0.3, 0.1, 1), at(0.9), F + 0.88, m + 3.6); sign('RESCUE', 1.5, at(0.66), F + 2.5, m + 3.6, 0, ry);
      for (const e of [-0.35, 0.35]) A(AMBER, box(0.09, 11.2, 0.09), at(5.9), F + 5.7, m + 7 + e); for (let y = 0.4; y < 11; y += 0.45) a(AMBER, rod(0.035, 0.7, 6).rotateX(PI / 2), at(5.9), F + y, m + 7);
      // over it: ducts with grilles, and what the place is called
      A(STEEL, box(1, 1.3, 14), at(0.6), F + 18.6, m); for (let k = -2; k <= 2; k++) { A(DARK, box(0.1, 0.8, 1.6), at(1.12), F + 18.6, m + k * 2.7); for (let j = -2; j <= 2; j++) a(STEEL, box(0.08, 0.05, 1.5), at(1.2), F + 18.6 + j * 0.15, m + k * 2.7); }
      for (let k = -1; k <= 1; k++) { for (const e of [-1, 1]) { a(STEEL, box(0.34, 0.16, 2.9), at(0.35), F + 15.5 + e * 0.88, m + k * 4); a(STEEL, box(0.34, 1.9, 0.16), at(0.35), F + 15.5, m + k * 4 + e * 1.3); } a(DARK, box(0.12, 1.6, 0.08), at(0.46), F + 15.5, m + k * 4); }
      sign(i % 2 ? 'LOOP STATION' : 'DECK 7', i % 2 ? 7 : 6, at(0.66), F + 6, m - 3.5, 0, ry);
      A(DARK, box(1.3, 0.5, 2.4), at(0.7), F + 13.6, m + 5.8);
    });
  }
  // the roof: two rails for the crane, cross beams, ducts
  for (const s of [-1, 1]) { A(STEEL, box(0.7, 1.1, L - 8), s * 20, T - 3.6, midZ); A(DARK, box(1.5, 0.2, L - 8), s * 20, T - 4.2, midZ); A(DARK, rod(0.9, L - 20, 14).rotateX(PI / 2), s * 32, T - 1.1, midZ); A(CREAM, rod(0.35, L - 20, 10).rotateX(PI / 2), s * 29.8, T - 0.7, midZ); }
  for (let z = Z0 - 6; z > Z1 + 8; z -= 6) if (!ribs.some((r) => Math.abs(r - z) < 3)) A(DEEP, box(2 * X - 2, 0.6, 0.5), 0, T - 0.3, z);
  A(AMBER, box(42, 1.3, 1.6), 0, T - 5, -64); A(DARK, box(3, 1.6, 2.6), 9, T - 6, -64); A(STEEL, rod(0.08, 7, 6), 9, T - 10, -64); A(AMBER, box(0.9, 1.2, 0.6), 9, T - 14, -64); A(STEEL, new THREE.TorusGeometry(0.5, 0.13, 8, 16, PI * 1.5).rotateZ(-PI * 0.9), 9, T - 15, -64); sign('KEEP CLEAR', 5, 0, T - 5, -63.17, 0, 0);
  // the floor: lamps in the edge of the runway, grates beside it, words for the pilots
  for (const s of [-1, 1]) for (let z = Z0 - 12; z > Z1 + 6; z -= 8) { A(STEEL, box(0.7, 0.16, 0.7), s * (lane + 4), F + 0.08, z); N(CYAN, rod(0.2, 0.1, 12), s * (lane + 4), F + 0.19, z); }
  for (const s of [-1, 1]) for (let z = Z0 - 20; z > Z1 + 10; z -= 24) { A(RUBBER, box(1.6, 0.06, 6), s * (lane + 6), F + 0.02, z); for (let k = 0; k < 15; k++) a(STEEL, box(1.5, 0.07, 0.1), s * (lane + 6), F + 0.04, z - 2.8 + k * 0.4); }
  sign('DANGER: JET BLAST', 7, 0, F + 0.14, -9, -PI / 2, 0); sign('STAY ON THE BEAT', 9, 0, F + 0.14, -46, -PI / 2, 0);
  // a hose across the floor, from the fuel to the ships
  A(RUBBER, hose([[-41, F + 0.13, -50], [-36, F + 0.13, -46], [-33, F + 0.13, -38], [-27, F + 0.13, -33], [-24, F + 0.13, -26], [-20, F + 0.3, -22], [-19.6, F + 2.9, -20.5]], 0.13), 0, 0, 0);
  A(RUBBER, hose([[44, F + 0.13, -6], [38, F + 0.13, -9], [34, F + 0.13, -4], [28, F + 0.13, -6], [23, F + 0.3, -8], [21.6, F + 2.8, -9.4]], 0.13), 0, 0, 0);
}

// Flush plates, vents, lights and aerials on the upper and lower side of a ship, found by looking for its skin. Returns [colour, geometry] in the model's own space.
export function shipDetail(model, rnd, tone = STEEL) {
  const skins = [], ray = new THREE.Raycaster(), from = new THREE.Vector3(), n = new THREE.Vector3(), out = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), all = [];
  model.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(model), inv = model.matrixWorld.clone().invert(), k = model.matrixWorld.getMaxScaleOnAxis();
  model.traverse((o) => { if (o.isMesh && !o.userData.inkOutline) { all.push(o); if (o.material.isMeshLambertMaterial) skins.push(o); } });
  const lie = (o) => { n.copy(o.face.normal).transformDirection(o.object.matrixWorld); return n; };
  // the skin under all four corners must be one flat face, or it would stick out
  const probe = (x, z, s) => { from.set(x, s > 0 ? b.max.y + 5 : b.min.y - 5, z); ray.set(from, new THREE.Vector3(0, -s, 0)); return ray.intersectObjects(all, false)[0]; };
  const size = b.getSize(new THREE.Vector3()), mid = b.getCenter(new THREE.Vector3()), want = Math.round(20 + size.z * 1.1);
  for (let i = 0, made = 0; i < want * 7 && made < want; i++) {
    const s = rnd() < 0.62 ? 1 : -1, x = rnd() * size.x / 2, z = mid.z + (rnd() - 0.5) * size.z * 0.9, w = 0.18 + rnd() * 0.34, d = 0.25 + rnd() * 0.7, kind = Math.floor(rnd() * 5); let any = false;
    for (const e of [-1, 1]) {
      const c = probe(mid.x + e * x, z, s); if (!c || !skins.includes(c.object)) continue;
      const nn = lie(c).clone(); if (nn.y * s < 0.8) continue;
      const flat = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([u, v]) => { const h = probe(mid.x + e * x + u * w * 0.6, z + v * d * 0.6, s); return h && skins.includes(h.object) && Math.abs(nn.dot(h.point.clone().sub(c.point))) < 0.02; }); if (!flat) continue;
      q.setFromUnitVectors(up, nn); m.compose(c.point, q, new THREE.Vector3(1, 1, 1)).premultiply(inv);
      const put = (colour, g, px = 0, py = 0, pz = 0) => { g.translate(px, py, pz); g.applyMatrix4(m); g.userData.size = k; out.push([colour, g]); };
      if (kind === 0) { put(DARK, box(w, 0.03, d)); for (let j = 0; j < 4; j++) put(tone, box(w * 0.9, 0.05, d * 0.09), 0, 0.01, (j - 1.5) * d * 0.22); }
      else if (kind === 1) { put(tone, box(w, 0.05, d)); put(DARK, box(w * 0.5, 0.06, 0.05), 0, 0.005, d * 0.3); }
      else if (kind === 2) { put(tone, rod(w * 0.4, 0.06, 14)); put(DARK, rod(w * 0.25, 0.08, 14)); }
      else if (kind === 3 && made % 3 === 0) { put(DARK, box(0.1, 0.06, 0.3)); put(DARK, box(0.03, 0.55, 0.12), 0, 0.27, 0.05); }
      else { put(tone, box(w * 1.2, 0.035, d * 0.6)); put(tone, box(w * 0.5, 0.07, d * 0.3)); }
      any = true;
    }
    if (any) made++;
  }
  return out;
}
