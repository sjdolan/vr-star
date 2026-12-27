// ---------------------------------------------------------------------------
// carriers.js - the two carriers of the carrier battle: hulls about 2 km long that you can fly through.
// STEP 1: rough shapes only, standing still side by side (no shields, guns, stock or phases yet).
//
//   In a carrier's own space z runs along the hull (bow at -z), +x is the side that faces the enemy, -x the far side:
//     TUNNEL    a 90 m square bore from bow to stern, through the REACTOR CHAMBER in the middle (the core hangs above the way through)
//     BAYS      open pockets in the far side: two launch bays and a small emergency bay
//     BIG GUNS  four on the side that faces the enemy
//     CHANNELS  between long ridges on the deck and the belly: cover on the way in
//   As with the wrecks (hulks.js), every box is both what you see and what you can hit; the lit strips are looks only.
//   A carrier never repeats like the wrecks do. Where they lie: CONFIG.world.carriers (src/maps.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { metalTexture } from '../ship/textures.js';
import { part } from './hulkDesigns.js';
import { boxSolid, hulkShape, hulkModel } from './hulks.js';

const glow = (x, y, z, w, h, d, c) => ({ ...part(x, y, z, w, h, d), glow: c + 1 });   // c: 0 cyan, 1 orange, 2 white
const NO_REPEAT = 1e7;   // the period of the "repeating" field: so long that there is only ever one

export const CARRIER = { bore: 45, half: [170, 110, 900], chamber: [130, 90, 130], bays: [[-500, -340], [195, 265], [340, 500]], bayDepth: 100, guns: [-600, -200, 200, 600] };

function carrierDesign() {
  const P = [], { bore: b, half: [X, Y, Z], chamber: [cx, cy, cz], bays, bayDepth, guns } = CARRIER;
  const box = (x0, x1, y0, y1, z0, z1, tone) => P.push(part((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, tone));

  // The hull round the tunnel, fore and aft of the chamber: deck, belly, the wall facing the enemy.
  for (const [z0, z1] of [[-Z, -cz], [cz, Z]]) {
    box(-X, X, b, Y, z0, z1, 0); box(-X, X, -Y, -b, z0, z1, 1); box(b, X, -b, b, z0, z1, 3);
  }
  // The wall on the far side, with the bays cut out of it (each keeps a back wall towards the tunnel).
  const cuts = [...bays, [-cz, cz]].sort((p, q) => p[0] - q[0]); let z = -Z;
  for (const [z0, z1] of [...cuts, [Z, Z]]) { if (z0 > z) box(-X, -b, -b, b, z, z0, 3); z = z1; }
  for (const [z0, z1] of bays) {
    const zc = (z0 + z1) / 2, d = z1 - z0;
    box(-X + bayDepth, -b, -b, b, z0, z1, 1);
    for (const s of [-1, 1]) P.push(glow(-X - 0.5, s * (b + 2), zc, 1, 3, d + 8, 0), glow(-X - 0.5, 0, zc + s * (d / 2 + 2), 1, 2 * b, 3, 0), glow(-X + bayDepth / 2, s * (b - 0.4), zc, bayDepth - 8, 0.8, 3, 1));
    P.push(glow(-X + bayDepth - 0.5, 0, zc, 1, 6, d - 16, 2));
  }
  // The reactor chamber, and the core hanging from its roof.
  for (const s of [-1, 1]) {
    box(s < 0 ? -X : cx, s < 0 ? -cx : X, -cy, cy, -cz, cz, 3); box(-X, X, s < 0 ? -Y : cy, s < 0 ? -cy : Y, -cz, cz, 0);
    P.push(glow(s * (cx - 0.5), 0, 0, 1, 5, 2 * cz - 20, 1), glow(0, 62, s * 31, 44, 34, 1, 1), glow(s * 31, 62, 0, 1, 34, 44, 1));
  }
  box(-30, 30, 40, cy, -30, 30, 2);
  // Bow and stern: a narrower collar round the mouth of the tunnel; engines at the stern.
  for (const s of [-1, 1]) {
    const z0 = s < 0 ? -Z - 100 : Z, z1 = z0 + 100, f = s * (Z + 100.5);
    box(-125, 125, b, 85, z0, z1, 1); box(-125, 125, -85, -b, z0, z1, 1); box(-125, -b, -b, b, z0, z1, 0); box(b, 125, -b, b, z0, z1, 0);
    for (const q of [-1, 1]) P.push(glow(0, q * (b + 3), f, 2 * b + 12, 4, 1, s < 0 ? 0 : 1), glow(q * (b + 3), 0, f, 4, 2 * b + 12, 1, s < 0 ? 0 : 1));
  }
  for (const x of [-95, 95]) for (const y of [-65, 65]) P.push(part(x, y, Z + 125, 40, 40, 50, 2, 0, 0, 0, true));
  // Lights along the tunnel: a ring every 110 m and a strip on each wall.
  for (const [z0, z1] of [[-Z - 90, -cz - 10], [cz + 10, Z + 90]]) for (const s of [-1, 1]) {
    P.push(glow(0, s * (b - 0.4), (z0 + z1) / 2, 2, 0.8, z1 - z0, s < 0 ? 1 : 0), glow(s * (b - 0.4), 0, (z0 + z1) / 2, 0.8, 2, z1 - z0, 2));
    for (let k = z0 + 40; k < z1; k += 110) P.push(glow(0, s * (b - 0.4), k, 70, 0.8, 2, 0), glow(s * (b - 0.4), 0, k, 0.8, 70, 2, 0));
  }
  // Ridges on deck and belly, in pieces, with a channel between them.
  for (const s of [-1, 1]) for (const x of [-115, 115]) for (const [z0, z1] of [[-860, -560], [-500, -180], [-120, 140], [200, 520], [580, 860]]) {
    box(x - 32, x + 32, s < 0 ? -Y - 26 : Y, s < 0 ? -Y : Y + 26, z0, z1, (z0 / 20 | 0) % 2 ? 0 : 3);
    P.push(glow(x - Math.sign(x) * 32.5, s * (Y + 14), (z0 + z1) / 2, 1, 2, z1 - z0 - 20, 2));
  }
  // The bridge, at the aft end of the deck.
  box(-60, 0, Y, Y + 60, 380, 500, 3); box(-75, 15, Y + 60, Y + 84, 390, 470, 0); box(-34, -26, Y + 84, Y + 130, 440, 450, 1);
  P.push(glow(-30, Y + 72, 389.5, 84, 7, 1, 2), glow(-75.5, Y + 72, 430, 1, 7, 70, 2), glow(15.5, Y + 72, 430, 1, 7, 70, 2));
  // The big guns: a turret and two barrels each.
  for (const g of guns) {
    box(X, X + 36, -34, 34, g - 45, g + 45, 1);
    for (const y of [-14, 14]) P.push(part(X + 90, y, g, 16, 16, 110, 2, 0, -Math.PI / 2, 0, true));
    P.push(glow(X + 36.5, 0, g, 1, 5, 70, 1));
  }
  // Rows of windows down both sides.
  for (const s of [-1, 1]) for (const y of [-80, 72, 92]) for (let k = -870; k < 860; k += 60) if ((k * 7 + y) % 4) P.push(glow(s * (X + 0.4), y, k + 20, 0.8, 3, 34, 2));
  return { parts: P, greeb: 700, perPart: 60 };
}

export function* carrierSteps(scene) {
  const C = CONFIG.world.carriers, design = carrierDesign(), shape = hulkShape(design, 1), list = [];
  const { geometry, lightGeo } = yield* hulkModel(design, 1);
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  for (const [i, at] of C.at.entries()) {
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), C.yawDeg[i] * Math.PI / 180);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: metalTexture('ship'), vertexColors: true, emissive: 0x20283a, color: C.tint[i] }));
    mesh.position.set(...at); mesh.quaternion.copy(quat);
    mesh.add(new THREE.Mesh(lightGeo, lightMat));
    scene.add(mesh);
    list.push({ center: mesh.position.clone(), quat, invQuat: quat.clone().invert(), parts: shape.parts, boundR: shape.boundR, samples: shape.samples, mesh });
    yield;
  }
  return { list, solid: boxSolid(list, NO_REPEAT) };
}
