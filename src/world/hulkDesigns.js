// ---------------------------------------------------------------------------
// hulkDesigns.js - the newer wreck designs. All original, all built from boxes
// (and a few cylinders). Every box is both what you see and what you can hit.
//
//   DREADNOUGHT  a capital ship snapped in two: a long trench between tall armoured
//                slabs (fly along it, under the girders), and the bow half twisted away
//   RING         a broken station ring pair: fly through the middle or out through the gaps
//   CONTAINERS   a cargo stack with lanes between the crates (some crates missing)
//   CARRIER      a gutted carrier: flat deck, ribs underneath to weave between, island tower
//
// A part is { x, y, z, w, h, d, tone, rx, ry, rz, cyl }. Tones: 0 hull grey, 1 dark, 2 rust, 3 pale plating.
// Designs are rebuilt for every wreck, so the random bits (missing crates, ring breaks) differ each time.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { rand } from './random.js';

export const part = (x, y, z, w, h, d, tone = 0, rx = 0, ry = 0, rz = 0, cyl = false) => ({ x, y, z, w, h, d, tone, rx, ry, rz, cyl });
const rnd = (a, b) => a + rand() * (b - a);
const pick = (...a) => a[Math.floor(rand() * a.length)];

// Move and turn a group of parts as one (used to twist the broken-off bow of the dreadnought).
export function moveGroup(parts, { x = 0, y = 0, z = 0, yaw = 0, roll = 0, pitch = 0 }) {
  const g = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll));
  const qp = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  return parts.map((p) => {
    v.set(p.x, p.y, p.z).applyQuaternion(g);
    qp.setFromEuler(e.set(p.rx, p.ry, p.rz)).premultiply(g);
    e.setFromQuaternion(qp);
    return { ...p, x: v.x + x, y: v.y + y, z: v.z + z, rx: e.x, ry: e.y, rz: e.z };
  });
}
// A run of boxes along z with gaps between them: segs = [[zStart, zEnd], ...]
const run = (P, x, y, w, h, segs, tone) => { for (const [a, b] of segs) P.push(part(x, y, (a + b) / 2, w, h, b - a, tone)); };

export function dreadnought() {
  const P = [];
  // Stern half (z 0..180). Lower hull, two tall slabs with breaches, and a 48 m trench between them.
  P.push(part(0, -26, 90, 100, 24, 180, 1));
  run(P, -42, 8, 36, 44, [[0, 58], [76, 180]], 0);
  run(P, 42, 8, 36, 44, [[0, 28], [48, 118], [134, 180]], 3);
  for (const z of [30, 95, 150]) P.push(part(0, 28, z, 52, 3, 3, 2));      // girders across the trench (fly under them)
  P.push(part(0, -12, 90, 6, 3, 170, 3));                                    // rail along the trench floor
  P.push(part(-42, 33, 30, 12, 6, 12, 0), part(-42, 35, 12, 2.5, 2.5, 26, 1, 0.06, 0, 0)); // turret and barrel
  P.push(part(42, 33, 95, 12, 6, 12, 3), part(42, 45, 150, 12, 22, 24, 3), part(42, 62, 150, 3, 14, 3, 1)); // turret, bridge spire
  P.push(part(0, -12, 192, 84, 44, 24, 1));                                  // engine block
  for (const x of [-30, -10, 10, 30]) P.push(part(x, -12, 212, 12, 12, 18, 2, 0, 0, 0, true));
  // Bow half (z -10 .. -215), torn loose: ragged, then twisted away from the stern.
  const B = [];
  B.push(part(0, -26, -120, 100, 24, 100, 1), part(-25, -26, -35, 50, 24, 50, 1));
  run(B, -42, 8, 36, 44, [[-170, -120], [-100, -60]], 0);
  run(B, 42, 8, 36, 44, [[-170, -90]], 3);
  for (const z of [-30, -55]) B.push(part(42, 8, z, 3, 44, 3, 2), part(42, 30, z, 44, 3, 3, 0)); // bare ribs
  B.push(part(0, -10, -185, 60, 40, 40, 0), part(0, -12, -215, 30, 24, 30, 0, 0, 0.3, 0));        // prow
  P.push(...moveGroup(B, { x: -30, y: 14, z: -50, yaw: 0.2, roll: 0.12 }));
  P.push(part(72, 40, -30, 22, 3, 28, 3, 0.4, 0.6, 0.3), part(-70, -24, -90, 26, 3, 20, 2, 0.2, 0.9, 0.5)); // loose plating
  return { parts: P, scale: [0.7, 1.0] };
}

export function ring() {
  const P = [];
  const R = 80, n = 14, tang = 2 * R * Math.sin(Math.PI / n) * 1.04;
  const missing = [new Set(), new Set()];
  for (let i = 0; i < 2; i++) while (missing[i].size < 3 + i) missing[i].add(Math.floor(rand() * n)); // 3 and 4 segments broken out
  [-60, 60].forEach((z, ri) => {
    for (let k = 0; k < n; k++) {
      if (missing[ri].has(k)) continue;
      const a = k * 2 * Math.PI / n;
      P.push(part(R * Math.cos(a), R * Math.sin(a), z, 8, tang, 18, pick(0, 0, 3), 0, 0, a));
    }
  });
  for (let k = 0; k < n; k++) { // struts joining the rings and the odd wall panel
    const a = k * 2 * Math.PI / n;
    if (k % 4 === 0) P.push(part(R * Math.cos(a), R * Math.sin(a), 0, 3, 3, 120, 1, 0, 0, a));
    else if (k % 2 === 1 && rand() < 0.6) P.push(part(R * Math.cos(a), R * Math.sin(a), 0, 2, tang, 100, pick(0, 2, 3), 0, 0, a));
  }
  const a0 = rnd(0, 6.28); // two broken spokes on the front ring
  for (const a of [a0, a0 + 2.1]) P.push(part(56 * Math.cos(a), 56 * Math.sin(a), -60, 44, 6, 6, 1, 0, 0, a));
  P.push(part(R + 30, 0, -60, 60, 8, 8, 3), part(R + 65, 0, -60, 16, 16, 16, 2)); // docking arm and pod
  return { parts: P, scale: [1.0, 1.4] };
}

export function containers() {
  const P = [];
  const nx = 4, ny = 3, nz = 3;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
    if (rand() < 0.38) continue; // missing crate = a lane through the stack
    P.push(part((i - (nx - 1) / 2) * 64, (j - (ny - 1) / 2) * 54, (k - (nz - 1) / 2) * 98, 24, 16, 60, pick(0, 1, 2, 2, 3)));
  }
  for (const sx of [-1, 1]) P.push(part(sx * 125, -78, 0, 3, 3, 290, 1)); // gantry rails the crates were clamped to
  P.push(part(-125, -78, -110, 3, 100, 3, 1), part(125, -78, 110, 3, 100, 3, 1));
  P.push(part(150, 20, -70, 24, 16, 60, 2, 0.5, 0.3, 0.4), part(-145, -10, 150, 24, 16, 60, 1, 0.2, 1.1, 0.6)); // loose crates
  return { parts: P, scale: [1.0, 1.5] };
}

export function carrier() {
  const P = [];
  // Flight deck in three strips, with the middle one holed.
  P.push(part(-45, 0, 0, 50, 6, 320, 0), part(45, 0, 0, 50, 6, 320, 0));
  run(P, 0, 0, 40, 6, [[-160, -60], [80, 160]], 3);
  // Gutted underside: ribs 55 m apart you can weave between, under the deck
  for (let i = 0; i < 6; i++) {
    const z = -137 + i * 55;
    P.push(part(-46, -16, z, 3, 28, 3, 2), part(46, -16, z, 3, 28, 3, 1), part(0, -30, z, 95, 3, 3, 0));
  }
  P.push(part(-46, -30, 0, 3, 3, 320, 1), part(46, -30, 0, 3, 3, 320, 1));
  // Island tower, mast and a tilted radar dish
  P.push(part(62, 22, 40, 18, 40, 44, 3), part(62, 55, 40, 3, 30, 3, 1), part(62, 72, 40, 24, 2, 24, 0, 0.6, 0, 0));
  P.push(part(-80, -4, -40, 20, 4, 50, 1, 0, 0, 0.1));                 // sponson
  P.push(part(0, -10, 175, 100, 30, 24, 1));                           // stern
  for (const x of [-30, -10, 10, 30]) P.push(part(x, -10, 195, 12, 12, 18, 2, 0, 0, 0, true));
  for (let i = 0; i < 6; i++) P.push(part(rnd(-55, 55), 6, rnd(-150, 150), 8, 5, 12, pick(1, 2), 0, rnd(0, 3), 0)); // wrecked fighters on deck
  return { parts: P, scale: [0.8, 1.1] };
}
