// ---------------------------------------------------------------------------
// factionModels.js - the rival factions' own ships (design doc phase 5a). All original designs.
//
//   OFF-BEAT SYNDICATE  cobbled together: mismatched plates, odd wings, engines of different sizes, turrets bolted on.
//                       Rust orange, gunmetal, hazard-yellow trim, green neon lights.
//      SCAT light, SHUFFLE fighter (tail turret), LOWDOWN bomber (2 turrets), HI-HAT gunboat (5 turrets)
//   METRONOME AUTHORITY clean, symmetrical, matching panels. White hulls, navy stripes, amber lights.
//      STACCATO light, ALLEGRO fighter, SFORZANDO bomber, TAMBURO gunboat (drum hull, 4 turrets)
//   PULSAR CHOIR        tall spires, cathedral arches, organ-pipe engines, stained-glass canopies.
//                       Bone white, violet glow, GOLD trim round the stained glass.
//      CANTOR light, CHORISTER fighter, REQUIEM bomber, CANTICLE gunboat (bell towers, 3 turrets)
//
// Colours come from CONFIG.factions[faction]. accent = the team colour: it lights the wingtip beads (so you can still tell
// sides apart), the faction's own colour lights the canopy, strips and engines.
// Every builder returns { root, body, hullMats, turrets? } like shipModels.js (turret parts as destroyerModels.js).
// dressCapital() adds each faction's touches to the shared corvette / destroyers / freighter.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { makeBuilder, lathe, plate, rbox, cylZ, torusZ, tex } from './shipModels.js';
import { mountTurrets, LANCE_EYE, BASTION_EYE } from './destroyerModels.js';

const GLASS = [0xc8203c, 0x2a48d8, 0x1fae6a, 0xe8a020, 0x8a3ae0];   // stained glass: ruby, sapphire, emerald, amber, violet
const PI = Math.PI;
const ZERO = new THREE.Vector3();
const fwdCone = (deg) => [0, 0, -1, deg];

export function factionMats(fk, accent) {
  const F = CONFIG.factions[fk] || CONFIG.factions.syndicate;
  const L = (c, e = F.emi) => new THREE.MeshLambertMaterial({ map: tex, color: c, emissive: e });
  const M = {
    hull: L(F.hull), dark: L(F.dark), trim: L(F.trim, new THREE.Color(F.trim).multiplyScalar(0.18)),
    patch: L(fk === 'syndicate' ? 0x7c8288 : F.hull),   // Syndicate: a grey plate that came off another ship
    glow: new THREE.MeshBasicMaterial({ color: F.glow, toneMapped: false }),
    fire: new THREE.MeshBasicMaterial({ color: F.fire, toneMapped: false }),
    acc: new THREE.MeshBasicMaterial({ color: accent, toneMapped: false }),
    glass: GLASS.map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false })),
  };
  return M;
}
function finishF(b, M) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const list = [['hull', M.hull], ['dark', M.dark], ['trim', M.trim], ['patch', M.patch], ['glow', M.glow, false], ['fire', M.fire, false], ['accent', M.acc, false]];
  M.glass.forEach((m, i) => list.push(['g' + i, m, false]));
  for (const [k, m, proj] of list) { const mesh = b.build(k, m, proj !== false); if (mesh) body.add(mesh); }
  // shells you sit inside (your own Dies Irae): you see out through their culled inner faces, so they get no ink outline
  for (const [k, m] of [['shellDark', M.dark], ['shellHull', M.hull], ['shellTrim', M.trim]]) { const mesh = b.build(k, m); if (mesh) { mesh.userData.inkNoOutline = true; body.add(mesh); } }
  return { root, body, hullMats: [M.hull, M.dark, M.trim, M.patch] };
}
// a pointed (gothic) arch outline w wide, h tall, standing on y = 0, extruded t thick along z
function lancetShape(w, h) {
  const s = new THREE.Shape(), hw = w / 2, spring = h - w * 0.9;
  s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, spring);
  s.quadraticCurveTo(hw, h - w * 0.25, 0, h); s.quadraticCurveTo(-hw, h - w * 0.25, -hw, spring); s.lineTo(-hw, 0);
  return s;
}
function lancet(w, h, t) {
  const g = new THREE.ExtrudeGeometry(lancetShape(w, h), { depth: t, bevelEnabled: false });
  g.translate(0, 0, -t / 2); g.computeVertexNormals();
  return g;
}
const lancetFace = (w, h) => new THREE.ShapeGeometry(lancetShape(w, h), 6).rotateY(PI);   // just its front, facing -z
// a stained-glass lancet window facing +-z (or turned with ry): gold frame behind, coloured glass in front
function window(b, x, y, z, w, h, ry = 0, colour = 0, facing = 1) {
  const off = 0.06 * facing;
  b.add('trim', lancet(w * 1.25, h * 1.12, 0.12), x, y - h * 0.06, z, 0, ry, 0);
  const dx = Math.sin(ry) * off, dz = Math.cos(ry) * off;
  b.add('g' + (colour % GLASS.length), lancet(w, h, 0.06), x + dx, y, z + dz, 0, ry, 0);
  b.add('trim', rbox(0.06, h * 0.9, 0.06, 0.01), x + dx * 1.6, y + h * 0.45, z + dz * 1.6, 0, ry, 0);   // the mullion down the middle
}
// a pitched roof (triangular prism along z): base width w, height h, length L
function roof(w, h, L) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false }); g.translate(0, 0, -L / 2); g.computeVertexNormals();
  return g;
}
const coneUp = (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg).translate(0, h / 2, 0);
// organ pipes: a row of tubes of graded length pointing aft, gold rims, violet fire in each mouth
function organPipes(b, x0, y, z, n, r, span, lenMax, lenMin) {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1), x = x0 - span / 2 + t * span;
    const len = lenMin + (lenMax - lenMin) * (1 - Math.abs(t - 0.5) * 2);
    b.add('hull', cylZ(r, r, len, 10), x, y, z + len / 2);
    b.add('trim', torusZ(r * 1.02, r * 0.22, 6, 12), x, y, z + len);
    b.add('fire', new THREE.SphereGeometry(r * 0.85, 8, 6), x, y, z + len + 0.05, 0, 0, 0, 1, 1, 0.9);
  }
}
// small bolted-on turrets for fighters (AI gunner; can't fire forward through the ship's own nose)
function fighterTurrets(out, M, defs) { return mountTurrets(out.body, M, ZERO, defs.map((d) => ({ dmg: 0.5, ...d, rules: d.rules || { elMin: -8, elMax: 90, cones: [fwdCone(32)] } }))); }

// ====================================================================== SYNDICATE ======================================================================

// SCAT: a scrappy light fighter. One big engine off to one side, a straight wing on the left and a swept one on the right.
function buildScat(accent) {
  const M = factionMats('syndicate', accent), b = makeBuilder();
  b.add('hull', rbox(1.5, 1.2, 5.2, 0.15), 0, 0, 0);
  b.add('patch', rbox(1.3, 1.0, 2.2, 0.12), 0, 0.05, -3.4, 0.04, 0, 0);
  b.add('dark', cylZ(0.3, 0.55, 1.8, 8), 0, 0, -5.2);
  b.add('glow', new THREE.SphereGeometry(0.55, 10, 8), -0.15, 0.62, -1.2, 0, 0, 0, 0.9, 0.6, 1.5);
  b.add('dark', rbox(1.2, 0.12, 2.0, 0.04), -0.15, 0.5, -1.2);
  // the big engine, offset to the right, and a small one on the left
  b.add('patch', cylZ(0.85, 0.95, 3.4, 12), 0.55, 0.15, 3.4);
  b.add('dark', torusZ(0.9, 0.12, 6, 16), 0.55, 0.15, 1.8);
  b.add('dark', cylZ(0.7, 0.85, 0.5, 12), 0.55, 0.15, 5.2);
  b.add('fire', new THREE.SphereGeometry(0.7, 10, 8), 0.55, 0.15, 5.4, 0, 0, 0, 1, 1, 1.5);
  b.add('dark', cylZ(0.32, 0.36, 1.6, 8), -0.85, -0.3, 2.9);
  b.add('fire', new THREE.SphereGeometry(0.28, 8, 6), -0.85, -0.3, 3.75);
  // left: a straight plank wing with hazard stripes; right: a swept wing off another ship
  b.add('hull', plate([[0.6, -0.9], [4.0, -0.7], [4.0, 0.7], [0.6, 1.1]], 0.16, 0.04), 0, -0.1, 0, 0, 0, 0, -1, 1, 1);
  for (let k = 0; k < 3; k++) b.add('trim', rbox(0.35, 0.05, 1.4, 0.01), -(1.6 + k * 0.8), 0.0, 0.0, 0, 0.5, 0);
  b.add('patch', plate([[0.6, -0.5], [3.4, 1.8], [3.3, 2.6], [0.6, 1.5]], 0.18, 0.04), 0, -0.05, 0, 0, 0, 0.08, 1, 1, 1);
  b.add('dark', cylZ(0.09, 0.11, 2.6, 8), -3.6, -0.15, -1.4);   // wingtip gun (left) ...
  b.add('dark', cylZ(0.09, 0.11, 2.4, 8), 1.0, -0.5, -3.6);     // ... and one under the nose (right)
  b.add('trim', cylZ(0.38, 0.38, 2.2, 10), -0.9, -0.85, 0.2);   // strapped-on fuel tank
  for (const z of [-0.5, 0.9]) b.add('dark', torusZ(0.4, 0.05, 5, 12), -0.9, -0.85, z);
  b.add('dark', rbox(0.06, 1.3, 0.06, 0.01), 0.4, 0.95, 1.2, 0, 0, 0.35);   // bent antenna
  b.add('glow', rbox(0.04, 0.04, 2.8, 0.01), 0.76, 0.2, 0.2);
  b.add('accent', new THREE.SphereGeometry(0.17, 8, 6), -4.05, 0, 0.1);
  b.add('accent', new THREE.SphereGeometry(0.17, 8, 6), 3.4, -0.05, 2.3);
  b.add('hull', rbox(0.1, 1.2, 1.4, 0.03), -0.55, 0.8, 2.6, 0, 0, 0.15);   // one tail fin, crooked
  return finishF(b, M);
}

// SHUFFLE: a boxy patched-up fighter on twin booms, three engines of different sizes, a turret bolted on the back.
function buildShuffle(accent) {
  const M = factionMats('syndicate', accent), b = makeBuilder();
  b.add('hull', rbox(2.6, 2.0, 8.0, 0.25), 0, 0, 0.5);
  b.add('patch', rbox(2.2, 1.7, 3.2, 0.2), 0, -0.05, -4.6);
  b.add('dark', rbox(1.4, 1.1, 2.0, 0.15), 0, -0.2, -6.9);
  b.add('glow', rbox(1.7, 0.55, 1.3, 0.1), 0, 0.95, -4.4, -0.35, 0, 0);   // flat windscreen
  b.add('dark', rbox(1.9, 0.12, 1.6, 0.04), 0, 0.88, -3.6);
  // mismatched plates riveted on
  b.add('patch', rbox(1.3, 0.12, 2.2, 0.03), 0.55, 1.05, 0.6, 0, 0.12, 0.05);
  b.add('trim', rbox(0.9, 0.12, 1.2, 0.03), -0.6, 1.04, 2.5, 0, -0.2, -0.04);
  b.add('dark', rbox(0.12, 1.2, 3.0, 0.03), 1.33, -0.1, -0.6);
  for (const s of [-1, 1]) {
    const r = s < 0 ? 0.62 : 0.8;   // the booms don't match either
    b.add('hull', rbox(2.6, 0.3, 2.4, 0.06), s * 2.4, 0.0, 0.4);
    b.add(s < 0 ? 'dark' : 'patch', cylZ(r, r, 8.2, 10), s * 3.6, 0, 1.4);
    b.add('dark', cylZ(r * 0.8, r, 0.6, 10), s * 3.6, 0, 5.8);
    b.add('fire', new THREE.SphereGeometry(r * 0.82, 10, 8), s * 3.6, 0, 6.05, 0, 0, 0, 1, 1, 1.5);
    b.add('dark', cylZ(0.11, 0.13, 3.0, 8), s * 3.6, -r - 0.1, -4.0);   // gun under each boom
    b.add('hull', rbox(0.1, 1.6, 1.8, 0.03), s * 3.6, r + 0.7, 4.2, 0, 0, s * 0.1);
  }
  b.add('hull', plate([[4.2, -0.4], [7.0, 0.4], [7.0, 1.6], [4.2, 2.0]], 0.18, 0.04), 0, 0, 0, 0, 0, 0, -1, 1, 1);
  b.add('patch', plate([[4.2, -0.8], [6.6, 1.0], [6.4, 1.8], [4.2, 1.6]], 0.2, 0.04), 0, 0, 0, 0, 0, 0.06, 1, 1, 1);
  for (let k = 0; k < 3; k++) b.add('trim', rbox(0.3, 0.05, 1.6, 0.01), -(4.8 + k * 0.7), 0.13, 0.8, 0, 0.5, 0);
  b.add('dark', cylZ(0.5, 0.6, 1.2, 10), 0, -0.3, 5.0);
  b.add('fire', new THREE.SphereGeometry(0.45, 8, 6), 0, -0.3, 5.65);
  b.add('glow', rbox(0.05, 0.05, 6.5, 0.01), 1.32, 0.6, 0.6); b.add('glow', rbox(0.05, 0.05, 4.5, 0.01), -1.32, 0.6, 1.2);
  b.add('accent', new THREE.SphereGeometry(0.22, 8, 6), -7.0, 0.1, 1.0); b.add('accent', new THREE.SphereGeometry(0.22, 8, 6), 6.6, 0.1, 1.4);
  b.add('dark', rbox(1.6, 0.4, 1.6, 0.08), 0, 1.15, 2.8);   // the turret's bolted-on mounting plate
  const out = finishF(b, M);
  out.turrets = fighterTurrets(out, M, [{ id: 'tail', label: 'TAIL', mount: 'top', pos: [0, 1.3, 2.8], scale: 0.42 }]);
  return out;
}

// LOWDOWN: a fuel tank with guns. Barrel hull with hazard bands, a cab perched on top, stub wings at different angles,
// a bomb rack underneath, four mismatched nozzles and two bolted-on turrets.
function buildLowdown(accent) {
  const M = factionMats('syndicate', accent), b = makeBuilder();
  b.add('hull', cylZ(2.1, 2.1, 11, 16), 0, 0, 0.5);
  b.add('hull', new THREE.SphereGeometry(2.1, 16, 10), 0, 0, -5.0, 0, 0, 0, 1, 1, 0.75);
  for (const z of [-3.4, 1.0, 4.8]) b.add('trim', torusZ(2.14, 0.22, 6, 20), 0, 0, z);
  b.add('patch', rbox(1.8, 0.2, 4.0, 0.05), -1.4, 1.6, 2.4, 0, 0, 0.7);
  b.add('patch', rbox(2.2, 2.2, 0.2, 0.05), 1.3, -0.9, -1.4, 0, 0.3, 0.2);
  // the cab perched on the front
  b.add('patch', rbox(1.9, 1.3, 2.6, 0.15), 0, 2.2, -3.4);
  b.add('glow', rbox(1.7, 0.5, 0.15, 0.05), 0, 2.4, -4.72);
  for (const s of [-1, 1]) b.add('glow', rbox(0.12, 0.45, 1.8, 0.04), s * 0.96, 2.4, -3.4);
  b.add('dark', rbox(0.08, 1.6, 0.08, 0.01), 0.7, 3.5, -2.6, 0, 0, -0.3);
  // bomb rack and a green-lit bomb in it
  b.add('dark', rbox(1.6, 0.6, 5.0, 0.1), 0, -2.4, 0.2);
  b.add('trim', cylZ(0.55, 0.55, 2.6, 12), 0, -2.85, 0.4);
  b.add('glow', new THREE.SphereGeometry(0.5, 10, 8), 0, -2.85, -1.0);
  // stub wings, the left one drooping, gun pods on both
  b.add('dark', rbox(5.4, 0.45, 3.0, 0.08), -4.4, -0.3, 0.4, 0, 0, -0.12);
  b.add('patch', rbox(5.0, 0.5, 2.6, 0.08), 4.2, 0.1, 0.2, 0, 0.05, 0.05);
  for (const [x, y] of [[-6.4, -0.7], [6.2, 0.3]]) {
    b.add('hull', cylZ(0.45, 0.5, 3.0, 10), x, y, -1.6);
    b.add('dark', cylZ(0.16, 0.18, 3.0, 8), x, y, -4.4);
  }
  b.add('accent', new THREE.SphereGeometry(0.3, 8, 6), -7.1, -0.75, 0.6); b.add('accent', new THREE.SphereGeometry(0.3, 8, 6), 6.8, 0.35, 0.6);
  // four nozzles that came from four different ships
  for (const [x, y, r] of [[-1.0, 0.9, 0.85], [1.1, 0.8, 0.7], [-0.9, -1.0, 0.65], [1.0, -0.9, 0.95]]) {
    b.add('dark', cylZ(r * 0.85, r, 1.6, 10), x, y, 6.6);
    b.add('fire', new THREE.SphereGeometry(r * 0.8, 10, 8), x, y, 7.45, 0, 0, 0, 1, 1, 1.4);
  }
  b.add('hull', rbox(0.18, 2.2, 2.6, 0.05), 0, 2.8, 4.4, 0, 0, 0.08);
  b.add('glow', rbox(0.05, 0.05, 6, 0.01), 2.1, 0.0, 0.5);
  b.add('dark', rbox(1.8, 0.4, 1.8, 0.08), 0, 2.15, 1.6);
  b.add('dark', rbox(1.8, 0.4, 1.8, 0.08), 0, -2.15, 4.0);
  const out = finishF(b, M);
  out.turrets = fighterTurrets(out, M, [
    { id: 'top', label: 'TOP', mount: 'top', pos: [0, 2.3, 1.6], scale: 0.48 },
    { id: 'belly', label: 'BELLY', mount: 'belly', pos: [0, -2.3, 4.0], scale: 0.48 },
  ]);
  return out;
}

// HI-HAT: a 42 m gunboat cobbled from cargo pods round a girder spine; five turrets bolted on all over, and a pair of cymbal
// dishes on a mast (its name). No forward guns.
function buildHiHat(accent) {
  const M = factionMats('syndicate', accent), b = makeBuilder();
  for (const [x, y] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) b.add('dark', rbox(0.8, 0.8, 34, 0.1), x, y, 1);
  for (let z = -14; z <= 16; z += 3.5) { b.add('dark', rbox(3.4, 0.4, 0.4, 0.05), 0, 1.3, z); b.add('dark', rbox(0.4, 3.4, 0.4, 0.05), 1.3, 0, z); b.add('dark', rbox(0.4, 3.4, 0.4, 0.05), -1.3, 0, z); }
  // the cab at the bow, built from a box and a cylinder that don't quite line up
  b.add('hull', rbox(8, 6, 8, 0.5), 0, 0.5, -18);
  b.add('patch', cylZ(2.6, 3.2, 4, 12), 0.6, -0.4, -23.5);
  b.add('glow', rbox(7.2, 0.7, 0.2, 0.05), 0, 2.0, -22.05);
  for (const s of [-1, 1]) b.add('glow', rbox(0.2, 0.7, 6, 0.05), s * 4.05, 2.0, -18);
  b.add('trim', rbox(8.2, 0.6, 0.6, 0.05), 0, -2.3, -21.9);
  // cargo pods strapped round the spine, all sizes, all colours
  const pods = [[3.4, 0, -10, 4, 4, 6, 'hull'], [-3.6, 0.4, -9, 4.4, 4.8, 5, 'patch'], [0, 3.8, -5, 5, 3.6, 7, 'trim'], [3.2, -0.4, -2, 3.6, 4, 5, 'dark'],
    [-3.2, -0.6, 2, 3.8, 4.6, 7, 'hull'], [0, -3.8, 4, 5, 3.4, 8, 'patch'], [3.6, 0.6, 7, 4.4, 5, 6, 'trim'], [-3.4, 0.2, 9.5, 4, 4, 4, 'dark']];
  for (const [x, y, z, w, h, d, m] of pods) { b.add(m, rbox(w, h, d, 0.25), x, y, z, 0, 0, (x * 0.013)); b.add('dark', rbox(w * 0.95, 0.22, 0.22, 0.03), x, y + h / 2, z - d * 0.3); }
  for (const z of [-6, 1.5, 8]) b.add('trim', rbox(9.5, 0.35, 0.6, 0.05), 0, 0, z);   // hazard straps
  // the hi-hat: two cymbal dishes on a mast behind the cab
  b.add('dark', rbox(0.5, 9, 0.5, 0.05), 0, 7.5, -13);
  b.add('trim', new THREE.CylinderGeometry(4.2, 4.2, 0.25, 24), 0, 10.4, -13, 0.05, 0, 0);
  b.add('trim', new THREE.CylinderGeometry(4.2, 4.2, 0.25, 24), 0, 11.2, -13, -0.05, 0, 0);
  b.add('glow', new THREE.SphereGeometry(0.5, 8, 6), 0, 12.1, -13);
  // engine block: three nozzles, all different
  b.add('hull', rbox(10, 7, 6, 0.5), 0, 0, 18.5);
  b.add('patch', rbox(4, 4, 4, 0.3), 5.5, 2.5, 17, 0, 0, 0.2);
  for (const [x, y, r] of [[-3, 0.5, 2.2], [2.6, -1.2, 1.7], [0.4, 2.6, 1.3]]) {
    b.add('dark', cylZ(r * 0.85, r, 3, 14), x, y, 22.5);
    b.add('fire', new THREE.SphereGeometry(r * 0.85, 12, 8), x, y, 24.1, 0, 0, 0, 1, 1, 1.4);
  }
  b.add('glow', rbox(0.15, 0.3, 30, 0.03), 2.1, 1.9, 0); b.add('glow', rbox(0.15, 0.3, 22, 0.03), -2.1, -1.9, 3);
  b.add('accent', new THREE.SphereGeometry(0.5, 8, 6), -5.2, 3.6, 19); b.add('accent', new THREE.SphereGeometry(0.5, 8, 6), 5.2, -3.6, 19);
  b.add('accent', new THREE.SphereGeometry(0.4, 8, 6), 4.1, 3.6, -18);
  const out = finishF(b, M);
  const aft = [0, 0, 1, 24];
  out.turrets = mountTurrets(out.body, M, ZERO, [
    { id: 'top1', label: 'TOP FORE', mount: 'top', pos: [0, 5.7, -5], scale: 0.9, rules: { elMin: -6, elMax: 90, cones: [aft], sectors: [[160, -160, -90, 20]] } },
    { id: 'top2', label: 'TOP AFT', mount: 'top', pos: [3.6, 3.2, 7], scale: 0.9, rules: { elMin: -6, elMax: 90, cones: [aft] } },
    { id: 'belly', label: 'BELLY', mount: 'belly', pos: [0, -5.6, 4], scale: 0.9, rules: { elMin: -6, elMax: 90, cones: [aft] } },
    { id: 'port', label: 'PORT', mount: 'port', pos: [-5.5, 0.4, 2], scale: 0.85, rules: { elMin: -6, elMax: 90, cones: [aft] } },
    { id: 'stbd', label: 'STBD', mount: 'starboard', pos: [5.4, 0, -10], scale: 0.85, rules: { elMin: -6, elMax: 90, cones: [aft] } },
  ]);
  out.length = 48;
  return out;
}

// ====================================================================== AUTHORITY ======================================================================

// STACCATO: a crisp arrowhead light fighter. One engine, twin fins, navy stripes along the leading edges, amber lights.
function buildStaccato(accent) {
  const M = factionMats('authority', accent), b = makeBuilder();
  b.add('hull', lathe([[0, -3.4], [0.55, -3.2], [0.72, -2.0], [0.7, 0.6], [0.5, 2.6], [0.24, 4.2], [0, 5.2]], 14, 0.8));
  b.add('glow', new THREE.SphereGeometry(0.55, 12, 8), 0, 0.46, -0.7, 0, 0, 0, 0.75, 0.55, 1.8);
  b.add('hull', rbox(0.85, 0.12, 2.2, 0.05), 0, 0.38, -0.7);
  b.add('dark', rbox(0.18, 0.12, 4.6, 0.03), 0, 0.58, 1.2);   // navy spine stripe
  for (const s of [-1, 1]) {
    b.add('hull', plate([[0.4, -2.6], [3.8, 2.8], [3.4, 3.4], [0.5, 2.6]], 0.14, 0.04), 0, -0.05, 0, 0, 0, 0, s, 1, 1);
    b.add('trim', rbox(0.22, 0.06, 6.2, 0.02), s * 2.05, 0.06, 0.15, 0, s * 0.56, 0);   // leading-edge stripe
    b.add('dark', plate([[0.9, 0.6], [2.6, 2.6], [2.4, 2.9], [0.9, 2.3]], 0.04, 0.01), 0, 0.1, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', cylZ(0.08, 0.1, 2.4, 8), s * 0.95, -0.14, -1.6);
    b.add('hull', rbox(0.08, 1.1, 1.3, 0.03), s * 0.6, 0.75, 3.0, 0, 0, s * 0.18);
    b.add('glow', rbox(0.04, 0.04, 0.9, 0.01), s * 0.62, 1.3, 3.0);
    b.add('accent', new THREE.SphereGeometry(0.15, 8, 6), s * 3.7, -0.05, 3.1);
  }
  b.add('hull', cylZ(0.46, 0.52, 1.6, 12), 0, 0, 3.6);
  b.add('dark', cylZ(0.4, 0.5, 0.4, 12), 0, 0, 4.5);
  b.add('fire', new THREE.SphereGeometry(0.42, 10, 8), 0, 0, 4.65, 0, 0, 0, 1, 1, 1.5);
  b.add('glow', new THREE.SphereGeometry(0.1, 6, 4), 0, -0.6, -2.2);
  return finishF(b, M);
}

// ALLEGRO: the Authority line fighter. Long straight wings with wingtip cannons, twin engines, twin fins, a navy stripe on every panel.
function buildAllegro(accent) {
  const M = factionMats('authority', accent), b = makeBuilder();
  b.add('hull', lathe([[0, -5.2], [0.9, -5.0], [1.2, -3.6], [1.2, -0.6], [1.0, 2.4], [0.7, 4.6], [0.4, 6.4], [0, 7.6]], 16, 0.8));
  b.add('glow', new THREE.SphereGeometry(0.82, 14, 10), 0, 0.78, -1.4, 0, 0, 0, 0.75, 0.55, 1.9);
  b.add('hull', rbox(1.2, 0.14, 3.4, 0.06), 0, 0.68, -1.4);
  b.add('trim', rbox(0.34, 0.08, 6.0, 0.02), 0, 0.98, 1.8);
  b.add('dark', rbox(0.9, 0.7, 2.0, 0.1), 0, -0.85, -3.4);   // chin intake
  b.add('glow', rbox(0.6, 0.12, 0.08, 0.02), 0, -0.82, -4.42);
  for (const s of [-1, 1]) {
    b.add('hull', plate([[1.0, -0.6], [6.6, -0.2], [6.6, 1.4], [1.0, 2.4]], 0.2, 0.05), 0, -0.1, 0, 0, 0, 0, s, 1, 1);
    b.add('trim', plate([[1.6, -0.15], [6.2, 0.15], [6.2, 0.55], [1.6, 0.35]], 0.04, 0.01), 0, 0.08, 0, 0, 0, 0, s, 1, 1);   // navy stripe
    b.add('dark', plate([[2.0, 1.2], [5.8, 1.0], [5.8, 1.3], [2.0, 1.7]], 0.04, 0.01), 0, 0.08, 0, 0, 0, 0, s, 1, 1);
    b.add('hull', cylZ(0.24, 0.26, 2.4, 10), s * 6.75, -0.1, -0.2);   // wingtip cannon
    b.add('dark', cylZ(0.1, 0.12, 3.0, 8), s * 6.75, -0.1, -2.9);
    b.add('accent', new THREE.SphereGeometry(0.2, 8, 6), s * 6.75, -0.1, 1.2);
    b.add('hull', cylZ(0.62, 0.7, 3.4, 14), s * 1.6, 0, 3.6);
    b.add('trim', torusZ(0.66, 0.08, 6, 18), s * 1.6, 0, 2.0);
    b.add('dark', cylZ(0.52, 0.64, 0.5, 14), s * 1.6, 0, 5.5);
    b.add('fire', new THREE.SphereGeometry(0.56, 12, 8), s * 1.6, 0, 5.7, 0, 0, 0, 1, 1, 1.5);
    b.add('hull', rbox(0.12, 1.8, 2.2, 0.04), s * 1.6, 1.4, 4.2);
    b.add('trim', rbox(0.14, 0.3, 2.0, 0.02), s * 1.6, 2.0, 4.2);
    b.add('glow', new THREE.SphereGeometry(0.12, 6, 4), s * 1.6, 2.35, 5.2);
    for (let k = 0; k < 3; k++) b.add('dark', rbox(0.6, 0.04, 0.8, 0.02), s * 0.72, 0.8, 0.2 + k * 1.2, 0, 0, s * 0.4);
  }
  return finishF(b, M);
}

// SFORZANDO: the Authority bomber. A wide flat armoured wedge, a raised centre deck, navy chevrons, twin engine pods, bomb bay.
function buildSforzando(accent) {
  const M = factionMats('authority', accent), b = makeBuilder();
  for (const s of [-1, 1]) {
    b.add('hull', plate([[0, -8.2], [7.2, 3.8], [6.6, 6.0], [0, 5.2]], 1.0, 0.18), 0, 0, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', plate([[0.6, -5.6], [5.4, 2.6], [5.0, 3.4], [0.6, 3.0]], 0.08, 0.02), 0, 0.55, 0, 0, 0, 0, s, 1, 1);
    for (let k = 0; k < 3; k++) b.add('trim', rbox(0.3, 0.06, 2.6, 0.02), s * (1.1 + k * 0.9), 0.62, -3.2 + k * 1.6, 0, s * 0.53, 0);   // navy chevrons
    b.add('hull', cylZ(0.9, 1.0, 4.0, 14), s * 3.4, 0.1, 5.6);
    b.add('dark', cylZ(0.76, 0.9, 0.6, 14), s * 3.4, 0.1, 7.8);
    b.add('fire', new THREE.SphereGeometry(0.8, 12, 8), s * 3.4, 0.1, 8.05, 0, 0, 0, 1, 1, 1.5);
    b.add('hull', cylZ(0.3, 0.32, 2.6, 10), s * 4.2, -0.3, -1.4);
    b.add('dark', cylZ(0.14, 0.16, 2.8, 8), s * 4.2, -0.3, -4.0);
    b.add('hull', rbox(0.16, 1.8, 2.4, 0.05), s * 5.6, 1.0, 4.6);
    b.add('glow', new THREE.SphereGeometry(0.16, 6, 4), s * 5.6, 1.95, 5.6);
    b.add('glow', new THREE.SphereGeometry(0.16, 6, 4), s * 6.3, 0, 4.6);
    b.add('accent', new THREE.SphereGeometry(0.3, 8, 6), s * 7.0, 0.0, 4.0);
  }
  b.add('hull', rbox(2.6, 1.3, 9.0, 0.3), 0, 0.9, -0.2);
  b.add('glow', new THREE.SphereGeometry(0.95, 14, 10), 0, 1.6, -2.6, 0, 0, 0, 0.8, 0.55, 1.7);
  b.add('hull', rbox(1.6, 0.18, 3.4, 0.06), 0, 1.5, -2.6);
  b.add('trim', rbox(0.4, 0.1, 8.6, 0.02), 0, 1.58, 1.6);
  b.add('dark', rbox(1.8, 0.7, 5.4, 0.1), 0, -0.85, 0.6);
  b.add('glow', new THREE.SphereGeometry(0.55, 10, 8), 0, -1.1, -1.4);
  return finishF(b, M);
}

// TAMBURO: a 40 m drum. A short fat cylinder with navy bands, amber light rings, a domed bridge at the front, a ring of six
// nozzles aft, and four turrets round the drum (top, belly, port, starboard). No forward guns.
function buildTamburo(accent) {
  const M = factionMats('authority', accent), b = makeBuilder();
  b.add('hull', cylZ(9, 9, 22, 28), 0, 0, 0);
  for (const z of [-7, 7]) b.add('trim', torusZ(9.05, 0.7, 8, 32), 0, 0, z);
  for (const z of [-10.8, 10.8]) b.add('glow', torusZ(8.7, 0.22, 6, 32), 0, 0, z);
  b.add('dark', cylZ(6.5, 8.4, 4, 28), 0, 0, -12.8);
  b.add('hull', new THREE.SphereGeometry(6.5, 20, 12, 0, PI * 2, 0, PI / 2), 0, 0, -14.6, -PI / 2, 0, 0, 1, 0.55, 1);
  b.add('glow', torusZ(4.6, 0.3, 6, 28), 0, 0, -17.6);
  b.add('glow', rbox(7, 0.6, 0.3, 0.05), 0, 2.2, -17.2);
  b.add('dark', cylZ(7.8, 9, 3, 28), 0, 0, 12.4);
  for (let k = 0; k < 6; k++) {
    const a = k * PI / 3 + PI / 6, x = Math.cos(a) * 5, y = Math.sin(a) * 5;
    b.add('dark', cylZ(1.5, 1.8, 2.6, 14), x, y, 14.6);
    b.add('fire', new THREE.SphereGeometry(1.4, 12, 8), x, y, 16.0, 0, 0, 0, 1, 1, 1.3);
  }
  b.add('fire', new THREE.SphereGeometry(1.8, 12, 8), 0, 0, 15.6, 0, 0, 0, 1, 1, 1.1);
  for (const [x, y, rz] of [[0, 9.6, 0], [0, -9.6, PI], [9.6, 0, -PI / 2], [-9.6, 0, PI / 2]]) {
    b.add('hull', rbox(0.5, 4, 6, 0.1), x * 1.06, y * 1.06, 9.2, 0, 0, rz);   // four fins, all the same
    b.add('trim', rbox(0.55, 1.2, 5.6, 0.05), x * 1.12, y * 1.12, 9.2, 0, 0, rz);
  }
  for (let k = 0; k < 8; k++) { const a = k * PI / 4; b.add('dark', rbox(0.3, 0.3, 10, 0.05), Math.cos(a) * 9.1, Math.sin(a) * 9.1, 0, 0, 0, a); }
  b.add('accent', new THREE.SphereGeometry(0.6, 8, 6), 6.4, 6.4, 0); b.add('accent', new THREE.SphereGeometry(0.6, 8, 6), -6.4, 6.4, 0);
  b.add('accent', new THREE.SphereGeometry(0.6, 8, 6), 6.4, -6.4, 0); b.add('accent', new THREE.SphereGeometry(0.6, 8, 6), -6.4, -6.4, 0);
  const out = finishF(b, M);
  const aft = [0, 0, 1, 22];
  out.turrets = mountTurrets(out.body, M, ZERO, [
    { id: 'top', label: 'TOP', mount: 'top', pos: [0, 9.0, -2], scale: 1.1, rules: { elMin: -4, elMax: 90, cones: [aft] } },
    { id: 'belly', label: 'BELLY', mount: 'belly', pos: [0, -9.0, -2], scale: 1.1, rules: { elMin: -4, elMax: 90, cones: [aft] } },
    { id: 'port', label: 'PORT', mount: 'port', pos: [-9.0, 0, -2], scale: 1.1, rules: { elMin: -4, elMax: 90, cones: [aft] } },
    { id: 'stbd', label: 'STBD', mount: 'starboard', pos: [9.0, 0, -2], scale: 1.1, rules: { elMin: -4, elMax: 90, cones: [aft] } },
  ]);
  out.length = 40;
  return out;
}

// ======================================================================== CHOIR ========================================================================

// a stained-glass canopy: a dome of coloured panes with gold ribs between them
function glassCanopy(b, x, y, z, r, sx, sy, sz, panes = 5) {
  for (let i = 0; i < panes; i++) {
    const a0 = (i / panes) * PI * 2, da = PI * 2 / panes;
    b.add('g' + (i % GLASS.length), new THREE.SphereGeometry(r, 6, 6, a0, da, 0, PI * 0.5), x, y, z, 0, 0, 0, sx, sy, sz);
    b.add('trim', new THREE.SphereGeometry(r * 1.03, 2, 6, a0 - 0.04, 0.08, 0, PI * 0.5), x, y, z, 0, 0, 0, sx, sy, sz);
  }
  b.add('trim', torusZ(r * 1.02, 0.05, 5, 20), x, y, z, PI / 2, 0, 0, sx, sz, 1);
}

// CANTOR: a slim needle with a tall spire, lancet-shaped wings and five organ pipes for engines. The fastest ship there is.
function buildCantor(accent) {
  const M = factionMats('choir', accent), b = makeBuilder();
  b.add('hull', lathe([[0, -3.0], [0.55, -2.8], [0.7, -1.6], [0.62, 0.8], [0.42, 2.8], [0.2, 4.6], [0, 6.0]], 14, 0.9));
  glassCanopy(b, 0, 0.4, -0.4, 0.55, 0.8, 0.75, 1.9, 5);
  b.add('hull', coneUp(0.22, 2.6, 6), 0, 0.5, 1.6);   // the spire
  b.add('trim', coneUp(0.1, 0.6, 6), 0, 3.05, 1.6);
  b.add('glow', new THREE.SphereGeometry(0.09, 6, 4), 0, 3.7, 1.6);
  for (const s of [-1, 1]) {
    b.add('hull', plate([[0.5, 0.2], [2.8, 0.9], [3.5, 2.6], [0.6, 2.2]], 0.12, 0.04), 0, -0.05, 0, 0, 0, 0, s, 1, 1);
    b.add('trim', rbox(0.06, 0.06, 2.5, 0.01), s * 2.2, 0.06, 1.2, 0, s * 0.36, 0);
    b.add('dark', plate([[1.0, 0.9], [2.6, 1.4], [2.9, 2.3], [1.0, 2.0]], 0.04, 0.01), 0, 0.08, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', cylZ(0.07, 0.09, 2.2, 8), s * 0.8, -0.12, -1.6);
    b.add('accent', new THREE.SphereGeometry(0.15, 8, 6), s * 3.5, -0.05, 2.6);
    b.add('hull', coneUp(0.08, 0.9, 5), s * 3.4, 0, 2.5);   // little wingtip spires
  }
  organPipes(b, 0, -0.1, 2.4, 5, 0.2, 1.7, 2.2, 1.0);
  return finishF(b, M);
}

// CHORISTER: the Choir line fighter. Wings braced by gold cathedral arches, a tall spire with two small ones, a stained-glass
// canopy and a bank of seven organ pipes for engines.
function buildChorister(accent) {
  const M = factionMats('choir', accent), b = makeBuilder();
  b.add('hull', lathe([[0, -4.4], [0.9, -4.2], [1.15, -2.8], [1.15, 0.2], [0.95, 2.8], [0.62, 5.0], [0.3, 6.8], [0, 8.2]], 16, 0.88));
  glassCanopy(b, 0, 0.7, -1.4, 0.85, 0.78, 0.7, 1.9, 5);
  b.add('dark', rbox(0.5, 0.6, 4.2, 0.1), 0, 0.95, 2.2);
  b.add('hull', coneUp(0.32, 3.8, 6), 0, 1.1, 2.4);   // the spire
  b.add('trim', coneUp(0.14, 0.8, 6), 0, 4.85, 2.4);
  b.add('glow', new THREE.SphereGeometry(0.12, 6, 4), 0, 5.75, 2.4);
  for (const s of [-1, 1]) {
    b.add('hull', coneUp(0.2, 2.0, 6), s * 0.75, 0.8, 3.6);
    b.add('hull', plate([[0.9, -1.0], [5.8, 1.4], [6.4, 3.6], [1.0, 3.2]], 0.18, 0.05), 0, -0.1, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', plate([[1.5, 0.2], [5.2, 1.9], [5.6, 3.0], [1.5, 2.6]], 0.05, 0.02), 0, 0.08, 0, 0, 0, 0, s, 1, 1);
    // the arch: a pointed gold hoop over each wing, from the root to the tip (a flying buttress)
    b.add('trim', new THREE.TorusGeometry(2.5, 0.12, 6, 18, PI), s * 3.6, 0.1, 1.6, 0, 0, 0, 1, 1.25, 1);
    b.add('hull', coneUp(0.14, 1.0, 5), s * 3.6, 3.15, 1.6);
    b.add('accent', new THREE.SphereGeometry(0.22, 8, 6), s * 6.3, 0, 3.3);
    b.add('dark', cylZ(0.11, 0.13, 3.2, 8), s * 1.9, -0.15, -2.6);
    b.add('hull', rbox(0.42, 0.38, 1.6, 0.08), s * 1.9, -0.15, -0.6);
    b.add('glow', rbox(0.05, 0.05, 3.6, 0.01), s * 4.0, 0.12, 2.2, 0, s * 0.45, 0);
  }
  b.add('hull', rbox(3.2, 1.0, 1.2, 0.1), 0, 0, 4.2);   // the pipe manifold
  organPipes(b, 0, 0, 4.6, 7, 0.24, 2.8, 3.0, 1.2);
  return finishF(b, M);
}

// Half of a smooth hull: rows of [x, y, z] points (x >= 0, one row per station), skinned with its normals facing `dir`. Add it
// twice, the second time with sx = -1, for the whole hull.
function skin(rows, dir = [1, 0, 0]) {
  const n = rows[0].length, pos = [], idx = [];
  for (const row of rows) for (const q of row) pos.push(...q);
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const k = i * n + j; idx.push(k, k + 1, k + n, k + 1, k + n + 1, k + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
  g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal; let out = 0; for (let i = 0; i < N.count; i++) out += N.getX(i) * dir[0] + N.getY(i) * dir[1] + N.getZ(i) * dir[2];
  if (out < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}
// half width at height y of a pointed (gothic) arch w wide each side and h tall. One wider than it is tall would never close at the
// top (it left the keels open underneath), so that is a round arch squashed to fit.
function archX(w, h, y) { if (h < w) { y *= w / h; h = w; } const R = (w * w + h * h) / (2 * w); return Math.max(0, w - R + Math.sqrt(Math.max(0, R * R - y * y))); }
// a smooth curve through [z, value] points
function along(pts) {
  const c = pts.map(([z, v]) => new THREE.Vector2(z, v));
  return (z) => {
    let i = 0; while (i < c.length - 2 && z > c[i + 1].x) i++;
    const t = THREE.MathUtils.clamp((z - c[i].x) / (c[i + 1].x - c[i].x), 0, 1), at = (k) => c[THREE.MathUtils.clamp(k, 0, c.length - 1)].y;
    return THREE.MathUtils.clamp(THREE.MathUtils.lerp(at(i), at(i + 1), t) + 0.5 * t * (1 - t) * ((at(i + 1) - at(i - 1)) * 0.5 * (1 - t) - (at(i + 2) - at(i)) * 0.5 * t), 0.02, 99);
  };
}

// The body of the bigger Choir ships: a smooth blade of a hull with a pointed prow, a swept-back nave (gothic-arch section) on top,
// its front leaning back with a rose window in it, lancet windows down the sides, gold edges and a line of violet light.
//   W, K = half width and keel depth, R = nave height: [z, metres] points; bow, stern = the hull's ends; Z0 = where the nave starts;
//   blend = metres over which the nave's lean fades out; u = size of the trim; rose = { at (metres up the front), r };
//   windows = [{ z, y, w, h }]; n = how many slices the hull is built from;
//   naveEnd = where the nave stops; shell = true: you sit inside the nave (finishF). ridge = false: no gold ridge (it would cross your view). edge = how thick the gold edge of the front is. Returns { W, RW, RT }: hull half width, nave half width and nave height at z.
function bladeHull(b, { W: wp, K: kp, R, bow, stern, Z0, blend, deck: DECK, u, rose, windows, n = 24, naveEnd = stern, shell = null, ridge = true, edge = 0.2 }) {
  const W = along(wp), K = along(kp), RT = along(R), RW = (z) => W(z) * 0.86, RAKE = 1.05, tilt = Math.atan(RAKE);
  const zs = Array.from({ length: n - 2 }, (_, i) => bow + i * (stern - bow) / (n - 3));
  const low = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 1];
  const keelRow = (z) => low.map((t) => [archX(W(z), K(z), t * K(z)), -t * K(z), z]);
  const deckRow = (z) => [0, 0.35, 0.7, 1].map((t) => [W(z) * Math.cos(t * PI / 2), DECK * Math.min(1, W(z) / (2 * u)) * Math.sin(t * PI / 2), z]);
  const keel = skin(zs.map(keelRow)), deck = skin(zs.map(deckRow));
  const [keelEnd, deckEnd] = [keelRow(stern), deckRow(stern)].map((row) => skin([row, row.map(([, y, z]) => [0, y, z])], [0, 0, 1]));   // close the stern round the organ
  const Y0 = 0.3 * u, rake = (z, y) => z + y * RAKE * (1 - THREE.MathUtils.smoothstep(z, Z0, Z0 + blend));
  const up = [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.82, 0.92, 1], rz = Array.from({ length: n }, (_, i) => Z0 + i * (naveEnd - Z0) / (n - 1));
  const roofRow = (z) => up.map((t) => [archX(RW(z), RT(z), t * RT(z)), t * RT(z) + Y0, rake(z, t * RT(z))]);
  const nave = skin(rz.map((z) => roofRow(z)));
  const face = skin([roofRow(Z0), roofRow(Z0).map(([, y, z]) => [0, y, z])], [0, 1, -1]);   // closes the leaning front
  // a lancet window that follows the curve of the nave: gold frame, coloured glass, mullion
  const pane = (z, y0, w, h, off) => skin(Array.from({ length: 9 }, (_, i) => {
    const v = i / 8, hw = (w / 2) * (v < 0.55 ? 1 : archX(1, 1.25, (v - 0.55) / 0.45 * 1.25)), y = y0 + v * h;
    return [-hw, 0, hw].map((d) => { const zz = z + d + y * 0.12; return [archX(RW(zz), RT(zz), y) + off, y + Y0, zz]; });
  }));
  const tube = (pts, n, r, seg = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), n, r, seg);
  for (const s of [-1, 1]) {
    const both = (key, g) => b.add(key, g, 0, 0, 0, 0, 0, 0, s, 1, 1);
    both('hull', keel); both('hull', deck); both('hull', keelEnd); both('hull', deckEnd); both(shell ? 'shellHull' : 'hull', face); both(shell ? 'shellDark' : 'dark', nave);
    both('trim', tube(roofRow(Z0), 12, edge * u));                                          // gold edge round the leaning front
    both('glow', tube(rz.map((z) => [W(z) * 0.98, 0.32 * u, z]), n, 0.13 * u, 5));        // violet light where nave meets hull
    windows.forEach(({ z, y, w, h }, k) => {
      both(shell ? 'shellTrim' : 'trim', pane(z, y, w + 0.45 * u, h + 0.35 * u, 0.06 * u));
      both('g' + ((k + (s > 0 ? 2 : 0)) % GLASS.length), pane(z, y + 0.2 * u, w, h - 0.1 * u, 0.14 * u));
      both(shell ? 'shellTrim' : 'trim', pane(z, y + 0.2 * u, 0.14 * u, h - 0.3 * u, 0.2 * u));
    });
  }
  if (ridge) b.add('trim', tube(rz.map((z) => [0, RT(z) + 0.35 * u, rake(z, RT(z))]), n, 0.18 * u));   // the ridge
  // the rose window. on(v, off): a point v metres up the leaning front, off metres out of it
  const on = (v, off) => [0, Y0 + v * Math.cos(tilt) + off * Math.sin(tilt), Z0 + v * Math.sin(tilt) - off * Math.cos(tilt)], V = rose.at, r = rose.r;
  b.add('trim', torusZ(r + 0.1 * u, 0.22 * u, 6, n + 4), ...on(V, 0.1 * u), tilt, 0, 0);
  for (let k = 0; k < 12; k++) b.add('g' + (k % GLASS.length), new THREE.CircleGeometry(r, 3, k * PI / 6, PI / 6), ...on(V, 0.12 * u), tilt, PI, 0);
  if (!shell) for (let k = 0; k < 6; k++) b.add('trim', rbox(r * 2, 0.1 * u, 0.1 * u, 0.02 * u), ...on(V, 0.17 * u), tilt, 0, k * PI / 6);
  if (!shell) b.add('trim', torusZ(0.7 * u, 0.12 * u, 6, 18), ...on(V, 0.2 * u), tilt, 0, 0);
  b.add('g4', new THREE.CircleGeometry(0.62 * u, 14), ...on(V, 0.25 * u), tilt, PI, 0);
  return { W, RW, RT };
}
// a leaf-shaped column (add it twice, the second time with sx = -1): long at the foot, swept back, `foot` / `top` = half its length
function leafColumn(y0, y1, foot, top, w0, w1, z, sweep) {
  return skin(Array.from({ length: 7 }, (_, i) => {
    const t = i / 6, y = y0 + t * (y1 - y0), half = foot - (foot - top) * Math.sqrt(t), wide = w0 + (w1 - w0) * t * t, zc = z - (1 - t) * sweep;
    return Array.from({ length: 11 }, (_, j) => { const a = j / 10 * PI; return [wide * Math.pow(Math.sin(a), 1.3), y, zc - Math.cos(a) * half]; });
  }));
}
// a flying buttress: a gold arch from the nave at z, height y, out to the wing at x
function buttress(b, s, { RW, RT }, z, y, x, u) {
  b.add('trim', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(archX(RW(z), RT(z), y), y + 0.3 * u, z), new THREE.Vector3(x - 1.8 * u, y + 0.2 * u, z + u), new THREE.Vector3(x, -0.1 * u, z + 2 * u)), 12, 0.2 * u, 6), 0, 0, 0, 0, 0, 0, s, 1, 1);
}

// REQUIEM: the Choir bomber, a chapel swept back into a blade. The same family as the Canticle but broad-winged: one tall raked
// spire on a dorsal fin, crescent wings held by gold buttresses, organ-pipe engines and a glowing bomb slung in a gold cradle.
function buildRequiem(accent) {
  const M = factionMats('choir', accent), b = makeBuilder();
  const H = bladeHull(b, {
    W: [[-9.5, 0.03], [-7.4, 0.8], [-4.6, 1.65], [-1, 2.2], [2.5, 2.15], [6, 1.6]],
    K: [[-9.5, 0.05], [-7.4, 0.6], [-4.6, 1.15], [-1, 1.6], [2.5, 1.5], [6, 0.95]],
    R: [[-4.8, 2.4], [-1, 3.0], [2.5, 2.7], [6, 1.5]],
    bow: -9.5, stern: 6, n: 16, Z0: -4.8, blend: 8.5, deck: 0.4, u: 0.48, rose: { at: 1.28, r: 0.98 },
    windows: [{ z: -0.7, y: 0.25, w: 0.75, h: 2.1 }, { z: 1.2, y: 0.25, w: 0.75, h: 1.9 }, { z: 3.1, y: 0.25, w: 0.75, h: 1.55 }],
  });
  const fin = leafColumn(1.6, 4.6, 2.6, 0.75, 0.42, 0.42, 3.4, 1.1);
  for (const s of [-1, 1]) {
    b.add('hull', fin, 0, 0, 0, 0, 0, 0, s, 1, 1);
    // crescent wings, dark on top, with raked tip spires
    b.add('hull', plate([[1.2, -4.2], [3.4, -1.7], [6.0, 1.6], [7.3, 4.4], [7.4, 6.6], [5.6, 5.0], [3.4, 4.3], [1.2, 4.6]], 0.26, 0.07), 0, -0.2, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', plate([[2.4, -1.6], [3.4, -0.6], [5.7, 2.3], [6.7, 4.6], [5.4, 4.0], [3.4, 3.4], [2.4, 3.4]], 0.06, 0.02), 0, -0.02, 0, 0, 0, 0, s, 1, 1);
    b.add('hull', coneUp(0.2, 2.3, 6), s * 7.25, -0.2, 5.4, 0.5, 0, 0);
    b.add('trim', coneUp(0.09, 0.5, 6), s * 7.25, 1.7, 6.44, 0.5, 0, 0);
    b.add('accent', new THREE.SphereGeometry(0.28, 8, 6), s * 7.3, -0.2, 4.3);
    buttress(b, s, H, -0.1, 2.0, 4.6, 0.55); buttress(b, s, H, 2.0, 1.8, 5.2, 0.55);
    // cannons faired into the wings
    b.add('hull', lathe([[0, -2.6], [0.26, -1.6], [0.42, 0], [0.34, 1.3], [0.2, 1.8]], 10, 1), s * 4.0, -0.45, 0.6);
    b.add('dark', cylZ(0.12, 0.14, 3.2, 8), s * 4.0, -0.45, -2.4);
    b.add('trim', torusZ(0.2, 0.06, 6, 12), s * 4.0, -0.45, -1.1);
  }
  // the spire, raked back off the fin
  b.add('trim', new THREE.CylinderGeometry(0.62, 0.45, 0.2, 12), 0, 4.6, 3.4, 0, 0, 0, 0.75, 1, 1.3);
  b.add('dark', coneUp(0.5, 3.6, 6), 0, 4.6, 3.4, 0.42, 0, 0);
  b.add('trim', coneUp(0.13, 0.7, 6), 0, 7.6, 4.74, 0.42, 0, 0);
  b.add('glow', new THREE.SphereGeometry(0.17, 6, 4), 0, 8.33, 5.07);
  // the organ
  b.add('hull', cylZ(1.55, 1.75, 1.2, 18), 0, 0.2, 5.9, 0, 0, 0, 1, 0.68, 1); b.add('trim', torusZ(1.55, 0.08, 6, 24), 0, 0.2, 6.5, 0, 0, 0, 1, 0.68, 1);
  organPipes(b, 0, 0.58, 6.0, 7, 0.21, 2.4, 2.8, 1.3);
  organPipes(b, 0, -0.15, 6.0, 5, 0.23, 2.0, 2.3, 1.1);
  // the bomb, slung in a gold cradle
  for (const z of [-0.8, 0.9]) b.add('trim', new THREE.TorusGeometry(0.66, 0.09, 6, 18), 0, -1.95, z);
  b.add('trim', rbox(0.3, 0.4, 2.6, 0.06), 0, -1.45, 0);
  b.add('glow', new THREE.SphereGeometry(0.6, 12, 8), 0, -1.95, 0, 0, 0, 0, 1, 1, 2.1);
  return finishF(b, M);
}

// CANTICLE: a 46 m gunboat, a cathedral drawn out into a blade. A long pointed prow, a swept-back nave with a gothic-arch
// section, a raked rose window for a bridge, two slim bell towers that each carry a heavy triple turret, a twin under the belly,
// flying buttresses out to swept wings, raked spires and two banks of organ pipes for engines. No forward guns.
function buildCanticle(accent) {
  const M = factionMats('choir', accent), b = makeBuilder();
  const H = bladeHull(b, {
    W: [[-23, 0.05], [-18, 1.5], [-11, 3.3], [-3, 4.6], [6, 4.8], [13, 4.1], [18, 3.1]],
    K: [[-23, 0.1], [-18, 1.3], [-11, 2.7], [-3, 4.0], [6, 4.4], [13, 3.4], [18, 1.9]],
    R: [[-11, 5.0], [-3, 6.3], [5, 6.4], [12, 5.2], [18, 3.2]],
    bow: -23, stern: 18, Z0: -11, blend: 14, deck: 0.9, u: 1, rose: { at: 2.55, r: 1.95 },
    windows: [0, 1, 2, 3].map((k) => ({ z: 3.2 + k * 3.2, y: 0.45, w: 1.3, h: 4.3 - k * 0.55 })),
  });
  const TX = 5.7, TY = 5.9, TZ = -3, sail = leafColumn(0.2, TY, 5.4, 2.1, 0.75, 1.5, TZ, 1.6);   // the slim bell towers
  for (const s of [-1, 1]) {
    // the bell towers, joined to the hull by a swept root
    b.add('hull', sail, s * TX, 0, 0); b.add('hull', sail, s * TX, 0, 0, 0, 0, 0, -1, 1, 1);
    b.add('trim', new THREE.CylinderGeometry(1.95, 1.4, 0.5, 18), s * TX, TY, TZ, 0, 0, 0, 1, 1, 1.25);
    b.add('hull', plate([[2.5, -13], [6.3, -9.5], [6.5, 3.5], [3, 8]], 0.9, 0.2), 0, 0.2, 0, 0, 0, 0, s, 1, 1);
    // swept wings with raked tip spires, and flying buttresses from the nave out to them
    b.add('hull', plate([[3.5, 1], [11.2, 11], [11.6, 15.5], [3.2, 13]], 0.35, 0.1), 0, -0.3, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', plate([[4.8, 4.2], [10.2, 11.2], [10.5, 13.8], [4.8, 12.2]], 0.08, 0.02), 0, 0, 0, 0, 0, 0, s, 1, 1);
    b.add('hull', coneUp(0.36, 4.4, 6), s * 11.3, -0.3, 13.2, 0.5, 0, 0);
    b.add('trim', coneUp(0.15, 0.9, 6), s * 11.3, 3.35, 15.2, 0.5, 0, 0);
    b.add('accent', new THREE.SphereGeometry(0.45, 8, 6), s * 11.5, -0.35, 11.4);
    buttress(b, s, H, 7, 4.4, 9.4, 1); buttress(b, s, H, 11, 3.6, 9.4, 1);
    // tall stern spires, raked back
    b.add('dark', coneUp(1.0, 11.5, 6), s * 2.1, 3.0, 11, 0.42, 0, 0);
    b.add('trim', coneUp(0.22, 1.5, 6), s * 2.1, 12.6, 15.3, 0.42, 0, 0);
    b.add('glow', new THREE.SphereGeometry(0.32, 8, 6), s * 2.1, 14.1, 15.95);
  }
  // the organ: two banks of pipes out of the tapering stern
  b.add('hull', cylZ(3.3, 3.75, 2.6, 20), 0, 0.4, 17.6, 0, 0, 0, 1, 0.68, 1); b.add('trim', torusZ(3.3, 0.16, 6, 28), 0, 0.4, 18.9, 0, 0, 0, 1, 0.68, 1);
  organPipes(b, 0, 1.2, 17.8, 7, 0.44, 5.2, 5.0, 2.2);
  organPipes(b, 0, -0.4, 17.8, 5, 0.5, 4.2, 4.0, 2.0);
  const out = finishF(b, M);
  const aft = [0, 0, 1, 22];
  out.turrets = mountTurrets(out.body, M, ZERO, [
    { id: 'towerL', label: 'TOWER L', mount: 'top', pos: [-TX, TY + 0.2, TZ], scale: 0.95, barrels: 3, heavy: true, rules: { elMin: -10, elMax: 90, cones: [aft] } },
    { id: 'towerR', label: 'TOWER R', mount: 'top', pos: [TX, TY + 0.2, TZ], scale: 0.95, barrels: 3, heavy: true, rules: { elMin: -10, elMax: 90, cones: [aft] } },
    { id: 'belly', label: 'BELLY', mount: 'belly', pos: [0, -4.2, 2], scale: 1.1, rules: { elMin: -6, elMax: 90, cones: [aft] } },
  ]);
  out.length = 46;
  return out;
}

// DIES IRAE (the Choir's Lance; also their battleship, the MAGNIFICAT): a 113 m cathedral ship on the Lance's guns. A blade of a hull, a cruciform nave between the two deck
// turrets, a leaning rose window, two west towers, transepts with their own windows, a great raked spire over the crossing.
// kind 'player' = your own: the bridge is in the nave, so its walls are see-through from inside. Its crash shape: shipShapes.js 'lance|choir'.
export function buildDiesIrae(kind, accent) {
  const shell = kind === 'player';
  const M = factionMats('choir', accent), b = makeBuilder(), u = 2.1;
  const H = bladeHull(b, {
    W: [[-56, 0.1], [-46, 2.6], [-30, 6.2], [-10, 8.6], [14, 8.8], [36, 7], [50, 5]],
    K: [[-56, 0.1], [-46, 2.2], [-30, 5.0], [-10, 6.6], [14, 6.8], [32, 6.0], [50, 3.4]],
    R: [[-21, 11.5], [-8, 14], [6, 14], [15, 10.5], [22.5, 2.2]],
    bow: -56, stern: 50, naveEnd: 22.5, Z0: -21, blend: 17, deck: 3.2, u, rose: { at: 8.4, r: 3.3 }, n: 28,
    shell, windows: [{ z: -7.4, y: 3.6, w: 1.9, h: 8.2 }, { z: -3.6, y: 3.6, w: 1.9, h: 8.2 }, { z: 9.6, y: 3.6, w: 1.9, h: 7.0 }, { z: 13.2, y: 3.6, w: 1.9, h: 5.4 }],
  });
  // transepts: a gothic arch section run out to each side, closed by a gold-edged wall with a tall window
  const TD = 13, TH = (d) => 12.4 - d * 0.12, ts = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 1];
  const row = (d) => ts.map((t) => [archX(4.3, TH(d), t * TH(d)), t * TH(d), -d - t * -2.2]);
  const arm = skin([0, 4, 9, TD].map(row)), wall = skin([row(TD), row(TD).map(([, y, z]) => [0, y, z])], [0, 0, -1]);
  const west = leafColumn(0.5, 12.5, 5.2, 1.7, 0.9, 1.35, -14, 1.8), fin = leafColumn(11, 19, 5.2, 1.7, 1.0, 1.25, 4, 1.8);
  for (const s of [-1, 1]) {
    for (const m of [-1, 1]) {
      const add = (k, g) => b.add(k, g, 0, 0.6, 3, 0, -s * PI / 2, 0, m, 1, 1);
      add(shell ? 'shellDark' : 'dark', arm); add(shell ? 'shellHull' : 'hull', wall);
      add('trim', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(row(TD).map((q) => new THREE.Vector3(...q))), 14, 0.32, 6));
    }
    for (const [dx, h, c] of [[-1.55, 5.4, 0], [0, 7.4, 3], [1.55, 5.4, 1]]) {   // a triplet of lancets in the wall, leaning with it
      const lean = Math.atan(2.2 / TH(TD)), y = 3.0, at = (off) => -TD + 2.2 * y / TH(TD) - off;
      const add = (k, g, yy, off) => { const q = g.rotateX(lean).translate(dx, yy, at(off)); b.add(k, q, 0, 0.6, 3, 0, -s * PI / 2, 0); };
      add(shell ? 'shellTrim' : 'trim', lancetFace(1.4, h + 0.45), y - 0.2, 0.08); add('g' + c, lancetFace(1.05, h), y, 0.2);
    }
    // one long wing deck down each side, breaking out into swept stern wings
    b.add('hull', plate([[4, -40], [8.6, -25], [11.8, -12], [13.4, 8], [15.6, 24], [21.5, 42], [22, 50], [14, 45.5], [5, 47]], 0.9, 0.2), 0, -0.4, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', plate([[9.6, 12], [13, 16], [14.6, 25], [19.6, 41], [13.6, 41.5], [8.4, 41.5]], 0.12, 0.04), 0, 0.22, 0, 0, 0, 0, s, 1, 1);
    b.add('hull', coneUp(0.8, 10.5, 6), s * 21.4, -0.3, 45.4, 0.5, 0, 0);
    b.add('trim', coneUp(0.3, 2, 6), s * 21.4, 8.1, 50, 0.5, 0, 0);
    b.add('accent', new THREE.SphereGeometry(0.8, 8, 6), s * 21.8, -0.4, 41.4);
    for (const z of [-9.4, 7.6, 11.4]) buttress(b, s, H, z, 8.6 - Math.max(0, z - 7) * 0.4, 12.2, u);
    // west towers with raked spires
    b.add('hull', west, s * 7.4, 0, 0); b.add('hull', west, s * 7.4, 0, 0, 0, 0, 0, -1, 1, 1);
    b.add('trim', new THREE.CylinderGeometry(1.75, 1.35, 0.5, 14), s * 7.4, 12.5, -14, 0, 0, 0, 1, 1, 1.3);
    b.add('dark', coneUp(1.45, 11, 6), s * 7.4, 12.6, -14, 0.34, 0, 0);
    b.add('trim', coneUp(0.32, 2, 6), s * 7.4, 22, -10.7, 0.34, 0, 0);
    b.add('glow', new THREE.SphereGeometry(0.45, 8, 6), s * 7.4, 24.1, -9.95);
    // the great spire over the crossing
    b.add('hull', fin, 0, 0, 0, 0, 0, 0, s, 1, 1);
    b.add('hull', coneUp(0.45, 6, 6), s * 2.6, 13.4, 5, 0.34, 0, 0);
  }
  b.add('trim', new THREE.CylinderGeometry(1.8, 1.3, 0.6, 14), 0, 19, 4, 0, 0, 0, 1, 1, 1.35);
  b.add('dark', coneUp(1.5, 17, 6), 0, 19.1, 4, 0.34, 0, 0);
  b.add('trim', coneUp(0.38, 2.8, 6), 0, 33.6, 9.15, 0.34, 0, 0);
  b.add('glow', new THREE.SphereGeometry(0.65, 8, 6), 0, 36.5, 10.2);
  // gun mounts on the deck, then the organ
  for (const z of [-30, 28]) { b.add('hull', new THREE.CylinderGeometry(3.4, 4.4, 4.0, 18), 0, 3.9, z); b.add('trim', new THREE.CylinderGeometry(3.6, 3.4, 0.4, 18), 0, 5.75, z); }
  b.add('hull', cylZ(5.0, 5.6, 5, 24), 0, 0.2, 50, 0, 0, 0, 1, 0.72, 1); b.add('trim', torusZ(5.0, 0.3, 6, 32), 0, 0.2, 52.5, 0, 0, 0, 1, 0.72, 1);
  organPipes(b, 0, 1.7, 50, 9, 0.62, 7.8, 10, 4); organPipes(b, 0, -0.1, 50, 7, 0.62, 7.0, 8.5, 4); organPipes(b, 0, -1.9, 50, 5, 0.62, 5.0, 7, 4);
  const out = finishF(b, M), aft = [0, 0, 1, 22], R = { elMin: -6, elMax: 90, cones: [aft] };
  // the cathedral stands between the two deck turrets: neither can shoot through it
  out.turrets = mountTurrets(out.body, M, LANCE_EYE, [
    { id: 'fore', label: 'FORE', mount: 'top', pos: [0, 5.8, -30], scale: 1.6, barrels: 3, heavy: true, rules: { ...R, sectors: [[142, -142, -90, 20]] } },
    { id: 'aft', label: 'AFT', mount: 'top', pos: [0, 5.8, 28], scale: 1.4, rules: { ...R, sectors: [[-34, 34, -90, 20]] } },
    { id: 'belly1', label: 'BELLY 1', mount: 'belly', pos: [0, -5.8, -22], scale: 1.4, rules: R },
    { id: 'belly2', label: 'BELLY 2', mount: 'belly', pos: [0, -6.0, 30], scale: 1.4, rules: R },
  ]);
  out.body.position.copy(LANCE_EYE).negate();   // the pilot's eye at the origin, like the Lance
  out.length = 113;
  return out;
}

// DIES IRAE, the wide one (the Bastion's guns: three down each flank): a domed basilica. A great ribbed dome over a drum of
// stained glass, long side aisles carrying the guns, flying buttresses between them and a bell tower at each corner.
export function buildDiesIraeWide(kind, accent) {
  const shell = kind === 'player', K = (k) => (shell ? 'shell' + k[0].toUpperCase() + k.slice(1) : k);   // your own: the bridge is under the dome
  const M = factionMats('choir', accent), b = makeBuilder(), u = 2.1, DZ = 6;
  const H = bladeHull(b, {
    W: [[-48, 0.1], [-40, 3.2], [-26, 8.2], [-8, 10.6], [14, 10.6], [32, 8.6], [42, 6.5]],
    K: [[-48, 0.1], [-40, 2.4], [-26, 5.4], [-8, 7.4], [14, 7.4], [30, 6.4], [42, 4]],
    R: [[-23, 10.5], [-8, 12], [14, 12], [24, 9.5], [33, 2.2]],
    bow: -48, stern: 42, naveEnd: 33, Z0: -23, blend: 14, deck: 3.2, u, rose: { at: 7.2, r: 3.5 }, n: 22,
    shell, ridge: !shell, windows: [-8.5, -4.5, 16.2, 19.8].map((z) => ({ z, y: 4.2, w: 1.9, h: z > 0 ? 4.6 : 5.8 })),
  });
  // the drum and the dome (gothic profile), with gold ribs and a lantern
  const DR = 7.6, DH = 10.5, Y = 9.6, YD = 15.2, prof = Array.from({ length: 11 }, (_, i) => { const y = i / 10 * DH; return new THREE.Vector2(Math.max(0.05, archX(DR, DH, y)), y); });
  b.add(K('hull'), new THREE.CylinderGeometry(DR - 0.2, DR + 0.5, YD - Y, 24, 1, true), 0, (Y + YD) / 2, DZ);
  b.add('trim', new THREE.TorusGeometry(DR + 0.1, 0.4, 5, 24).rotateX(PI / 2), 0, YD, DZ);
  b.add(K('dark'), new THREE.LatheGeometry(prof, 24), 0, YD, DZ);
  for (let k = 0; k < 12; k++) {
    const a = k * PI / 6;
    b.add('trim', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(prof.map((q) => new THREE.Vector3(0, q.y, -q.x - 0.05))), 8, 0.2, 4), 0, YD, DZ, 0, a, 0);
    const w = (k0, g, y, off) => b.add(k0, g.translate(0, y, -DR - off), 0, 0, DZ, 0, a + PI / 12, 0);
    w(K('trim'), lancetFace(2.3, 4.5), 10.2, 0.45); w('g' + (k % GLASS.length), lancetFace(1.8, 3.9), 10.45, 0.6);
  }
  b.add('trim', new THREE.CylinderGeometry(1.5, 1.9, 0.6, 12), 0, YD + DH - 0.9, DZ);
  b.add('glow', new THREE.CylinderGeometry(1.0, 1.0, 2.2, 10), 0, YD + DH + 0.4, DZ);
  for (let k = 0; k < 6; k++) b.add('trim', new THREE.CylinderGeometry(0.16, 0.16, 2.4, 5), Math.sin(k * PI / 3) * 1.25, YD + DH + 0.4, DZ + Math.cos(k * PI / 3) * 1.25);
  b.add('dark', coneUp(1.7, 6.5, 8), 0, YD + DH + 1.5, DZ); b.add('trim', coneUp(0.3, 2.2, 6), 0, YD + DH + 7.2, DZ);
  b.add('glow', new THREE.SphereGeometry(0.5, 8, 6), 0, YD + DH + 9.5, DZ);
  // the aisles: long smooth pods down each flank, pointed at the front, that carry the guns
  const AW = along([[-36, 0.1], [-29, 2.6], [-18, 4.3], [4, 4.7], [26, 4.3], [38, 2.6]]), AX = along([[-36, 7.5], [-24, 10], [-10, 11.2], [20, 11.2], [38, 10.4]]);
  const az = Array.from({ length: 15 }, (_, i) => -36 + i * 74 / 14), ring = (z, w, h, c, d) => Array.from({ length: 11 }, (_, j) => { const a = c + (d - c) * j / 10; return [AX(z) + w * Math.cos(a), h * Math.sin(a), z]; });
  const aisle = skin(az.map((z) => ring(z, AW(z), AW(z) * 0.82, -PI, 0)), [0, -1, 0]), top = skin(az.map((z) => ring(z, AW(z), AW(z) * 0.95, 0, PI)), [0, 1, 0]);
  const cap = skin([ring(38, AW(38), AW(38) * 0.88, -PI, PI), ring(38, 0.01, 0.01, -PI, PI)], [0, 0, 1]);
  const edge = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(az.map((z) => new THREE.Vector3(AX(z) + AW(z), 0, z))), 16, 0.22, 4);
  const tower = leafColumn(0, 11, 3.6, 1.5, 1.0, 1.3, 0, 1.2);
  for (const s of [-1, 1]) {
    const both = (k, g) => b.add(k, g, 0, 0, 0, 0, 0, 0, s, 1, 1);
    both('hull', aisle); both('dark', top); both('hull', cap); both('glow', edge);
    for (const z of [-16, 4, 24]) {   // a round gun chapel for each turret, ringed in gold
      const big = z === 4 ? 1.15 : 1;
      b.add('hull', new THREE.CylinderGeometry(3.1 * big, 3.7 * big, 4, 20).rotateZ(-PI / 2), s * 13.7, 0.5, z, 0, s < 0 ? PI : 0, 0);
      b.add('trim', new THREE.TorusGeometry(3.1 * big, 0.28, 5, 20).rotateY(PI / 2), s * 15.7, 0.5, z);
    }
    for (const z of [-9, -3, 14, 19.5]) buttress(b, s, H, z, 8.4, 12.6, u);
    for (const z of [-22, 31]) {   // the corner towers
      const x = s * AX(z), h = z < 0 ? 0 : -2.5;
      for (const m of [-1, 1]) b.add('hull', tower, x, h, z, 0, 0, 0, m, 1, 1);
      b.add('trim', new THREE.CylinderGeometry(1.65, 1.3, 0.5, 12), x, 11 + h, z, 0, 0, 0, 1, 1, 1.15);
      b.add('dark', coneUp(1.35, 8, 6), x, 11.1 + h, z, 0.3, 0, 0);
      b.add('trim', coneUp(0.3, 1.8, 6), x, 18 + h, z + 2.15, 0.3, 0, 0);
      b.add('glow', new THREE.SphereGeometry(0.4, 8, 6), x, 19.9 + h, z + 2.75);
    }
    // team lights: the tips of the aisles and the stern corners
    b.add('accent', new THREE.SphereGeometry(0.85, 8, 6), s * 7.5, 0, -35.6);
    b.add('accent', rbox(0.5, 0.5, 5, 0.1), s * 13.2, 0.9, 35);
    organPipes(b, s * AX(38), 0, 37, 4, 0.55, 3.2, 7, 5);
  }
  b.add('hull', cylZ(5.6, 6.3, 5, 24), 0, 0, 41.5, 0, 0, 0, 1, 0.72, 1); b.add('trim', torusZ(5.6, 0.3, 6, 32), 0, 0, 44, 0, 0, 0, 1, 0.72, 1);
  organPipes(b, 0, 1.7, 41.5, 9, 0.66, 8.4, 9, 4); organPipes(b, 0, -0.2, 41.5, 7, 0.66, 7.2, 7.5, 4); organPipes(b, 0, -2.1, 41.5, 5, 0.66, 5.2, 6, 4);
  const out = finishF(b, M), defs = [];
  for (const [s, mount, name] of [[1, 'starboard', 'STBD'], [-1, 'port', 'PORT']]) for (const [z, k] of [[-16, 1], [4, 2], [24, 3]])
    defs.push({ id: `${mount}${k}`, label: `${name} ${k}`, mount, pos: [s * 15.8, 0.5, z], scale: k === 2 ? 1.6 : 1.4, barrels: k === 2 ? 3 : 2, heavy: k === 2, rules: { elMin: -6, elMax: 90, cones: [[0, 0, -1, 25], [0, 0, 1, 25]] } });
  out.turrets = mountTurrets(out.body, M, BASTION_EYE, defs);
  out.body.position.copy(BASTION_EYE).negate();
  out.length = 90;
  return out;
}

// VESPER: the Choir corvette, named for the evening prayer. A chapel on a slim hull, two tall candles beside the prow (the forward
// guns), crescent wings with an organ under each, and an open gothic arch over the stern.
// Just the hull, centred on its own axis; corvetteModel.js moves it to the pilot's eye and mounts the two ball turrets.
export function buildVesperHull(kind, accent) {
  const shell = kind === 'player';
  const M = factionMats('choir', accent), b = makeBuilder();
  const H = bladeHull(b, {
    W: [[-26, 0.05], [-20, 1.5], [-12, 3.4], [-3, 5.0], [6, 5.0], [14, 4.2], [20, 2.9]],
    K: [[-26, 0.1], [-20, 1.3], [-12, 2.7], [-3, 3.9], [6, 3.9], [14, 3.2], [20, 1.9]],
    R: [[-9.5, 6.4], [-3, 8.0], [2, 7.6], [7.2, 2.6]],
    bow: -26, stern: 20, naveEnd: 7.2, Z0: -9.5, blend: 8, deck: 2.3, u: 1, rose: { at: 3.9, r: 2.0 }, n: 18,
    shell, ridge: !shell, edge: shell ? 0.07 : 0.2, windows: [{ z: -2.6, y: 1.9, w: 1.25, h: 4.6 }, { z: -0.4, y: 1.9, w: 1.25, h: 4.6 }, { z: 1.8, y: 1.9, w: 1.25, h: 3.9 }],
  });
  const pod = lathe([[1.45, -18.2], [1.6, -17], [1.8, -13], [1.55, -9], [0.7, -6], [0, -4.5]], 16, 1);
  // the stern arch: a gothic arch standing over the stern, leaning back a little
  const AX = 4.4, AH = 12, lean = (y) => 14.6 + y * 0.2, leg = Array.from({ length: 9 }, (_, i) => { const y = i / 8 * AH; return new THREE.Vector3(AX * (1 - Math.pow(y / AH, 2.4)), y + 0.6, lean(y)); });
  const arch = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leg), 12, 0.62, 8), rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leg.map((q) => new THREE.Vector3(Math.max(0, q.x - 0.5), q.y - 0.12, q.z - 0.42))), 12, 0.2, 4);
  for (const s of [-1, 1]) {
    const both = (k, g) => b.add(k, g, 0, 0, 0, 0, 0, 0, s, 1, 1);
    // the candles: white shafts in gold holders, the twin barrels in front, a violet flame on top
    b.add('hull', cylZ(0.62, 0.7, 10.5, 12), s * 3.55, 2.6, -10.8);
    b.add('hull', new THREE.ConeGeometry(0.7, 4, 14).rotateX(PI / 2), s * 3.55, 2.6, -3.6);
    for (const z of [-15.9, -12.4, -8.2]) b.add('trim', torusZ(0.74, 0.17, 5, 14), s * 3.55, 2.6, z);
    b.add('dark', cylZ(0.18, 0.22, 5, 8), s * 3.25, 2.6, -18.2); b.add('dark', cylZ(0.18, 0.22, 5, 8), s * 3.85, 2.6, -18.2);
    b.add('glow', new THREE.SphereGeometry(0.3, 8, 6), s * 3.55, 2.6, -16.3, 0, 0, 0, 1, 1, 2.2);
    b.add('hull', rbox(0.4, 2.2, 4.4, 0.12), s * 3.3, 1.5, -9.8, 0, 0, -s * 0.12);
    // crescent wings, dark inlay, a gold-tipped spire and the team light at each tip
    both('hull', plate([[3.5, -6], [8, -2.5], [11.8, 3], [13.6, 9.5], [13.7, 16], [11.6, 10.8], [8.6, 8.6], [3.5, 9]], 0.5, 0.12));
    b.add('dark', plate([[5, -2.6], [8, 0], [11, 4.6], [12.4, 9], [9.2, 6.6], [5, 6.4]], 0.1, 0.03), 0, 0.33, 0, 0, 0, 0, s, 1, 1);
    b.add('hull', coneUp(0.42, 4.6, 6), s * 13.3, 0, 10.6, 0.5, 0, 0); b.add('trim', coneUp(0.17, 1, 6), s * 13.3, 3.7, 12.65, 0.5, 0, 0);
    b.add('accent', new THREE.SphereGeometry(0.5, 8, 6), s * 13.65, 0, 8.4);
    // an organ under each wing root
    b.add('hull', pod, s * 7.2, -0.3, 0); b.add('trim', torusZ(1.62, 0.2, 6, 20), s * 7.2, -0.3, 17.4);
    organPipes(b, s * 7.2, 0.35, 17.2, 3, 0.45, 1.9, 3.2, 2.2); organPipes(b, s * 7.2, -0.75, 17.2, 2, 0.45, 1.0, 2.4, 2.4);
    buttress(b, s, H, 1.4, 4.6, 7.6, 1); buttress(b, s, H, 4.4, 3.2, 7.6, 1);
    // the arch, with a small spire on each shoulder
    both('hull', arch); both('trim', rim);
    b.add('dark', coneUp(0.62, 5, 6), s * 4.0, 6.0, lean(5.4) + 0.2, 0.25, 0, 0); b.add('trim', coneUp(0.17, 1, 6), s * 4.0, 10.4, lean(5.4) + 1.35, 0.25, 0, 0);
  }
  const top = lean(AH);
  b.add('dark', coneUp(0.85, 5.6, 6), 0, AH + 0.5, top, 0.3, 0, 0); b.add('trim', coneUp(0.2, 1.2, 6), 0, AH + 5.4, top + 1.55, 0.3, 0, 0);
  b.add('glow', new THREE.SphereGeometry(0.34, 8, 6), 0, AH + 6.75, top + 1.95);
  // stern and turret mount
  b.add('hull', cylZ(2.5, 2.9, 2.4, 20), 0, 0, 19.6, 0, 0, 0, 1, 0.7, 1); b.add('trim', torusZ(2.5, 0.16, 6, 24), 0, 0, 20.8, 0, 0, 0, 1, 0.7, 1);
  organPipes(b, 0, 0.5, 19.6, 5, 0.42, 3.6, 4.4, 2.4); organPipes(b, 0, -0.6, 19.6, 3, 0.42, 1.9, 3.2, 2.4);
  b.add('hull', new THREE.CylinderGeometry(2.1, 2.7, 2.2, 18), 0, 2.8, 9.5); b.add('trim', new THREE.CylinderGeometry(2.2, 2.1, 0.25, 18), 0, 3.8, 9.5);
  const out = finishF(b, M);
  return { ...out, M };
}

const BUILDERS = { scat: buildScat, shuffle: buildShuffle, lowdown: buildLowdown, hihat: buildHiHat,
  staccato: buildStaccato, allegro: buildAllegro, sforzando: buildSforzando, tamburo: buildTamburo,
  cantor: buildCantor, chorister: buildChorister, requiem: buildRequiem, canticle: buildCanticle };
export const hasFactionModel = (cls) => !!BUILDERS[cls];
export function buildFactionShip(cls, accent) { return BUILDERS[cls](accent); }

// ---- The shared big ships in faction dress (corvette, Lance / Bastion, freighter) ----
// Their palette comes from the faction (corvetteModel / destroyerModels look it up); this adds each faction's touches on top,
// scaled to the hull: size = { len, w, h, y, z } (length, half width, half height, hull centre height and centre z, ship space).
export function dressCapital(out, fk, size, accent) {
  const F = CONFIG.factions[fk];
  if (!F || fk === 'collective') return;
  const M = factionMats(fk, accent), b = makeBuilder();
  const { len, w, h, y = 0, z = 0 } = size;
  if (fk === 'syndicate') {
    // patch plates bolted on at odd angles, hazard straps, a crooked antenna
    for (let k = 0; k < 6; k++) {
      const s = k % 2 ? 1 : -1, zz = z - len * 0.35 + k * len * 0.13;
      b.add(k % 3 ? 'patch' : 'hull', rbox(len * 0.06, h * 0.5, len * 0.1, 0.2), s * (w + 0.15), y + (k % 3 - 1) * h * 0.25, zz, 0, 0.1 * s, 0.08 * k);
    }
    for (const t of [-0.2, 0.15]) b.add('trim', rbox(w * 2.08, h * 0.12, len * 0.025, 0.05), 0, y + h * 0.95, z + t * len);
    b.add('dark', rbox(0.5, h * 1.2, 0.5, 0.05), w * 0.4, y + h * 1.5, z + len * 0.25, 0, 0, -0.25);
    b.add('glow', new THREE.SphereGeometry(0.5, 6, 4), w * 0.4 + h * 0.3, y + h * 2.1, z + len * 0.25);
  } else if (fk === 'authority') {
    // navy bands round the hull and amber running lights in matched pairs
    for (const t of [-0.3, -0.1, 0.1, 0.3]) b.add('trim', rbox(w * 2.06, h * 0.08, len * 0.03, 0.03), 0, y + h * 1.0, z + t * len);
    for (const s of [-1, 1]) {
      b.add('trim', rbox(0.25, h * 0.25, len * 0.8, 0.03), s * (w + 0.12), y, z);
      for (let k = 0; k < 5; k++) b.add('glow', new THREE.SphereGeometry(0.35, 6, 4), s * (w + 0.3), y - h * 0.35, z - len * 0.35 + k * len * 0.175);
    }
  } else if (fk === 'choir') {
    // spires along the spine with gold tips, lancet windows down the flanks
    for (let k = 0; k < 3; k++) { const zz = z - len * 0.2 + k * len * 0.2, hh = h * (2.8 - Math.abs(k - 1) * 0.9); b.add('hull', rbox(h * 0.6, h * 0.5, h * 0.6, 0.1), 0, y + h * 1.0, zz); b.add('dark', coneUp(h * 0.4, hh, 4), 0, y + h * 1.2, zz, 0, PI / 4, 0); b.add('trim', coneUp(h * 0.1, h * 0.5, 6), 0, y + h * 1.2 + hh, zz); b.add('glow', new THREE.SphereGeometry(h * 0.08, 6, 4), 0, y + h * 1.75 + hh, zz); }
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) window(b, s * (w + 0.1), y - h * 0.3, z - len * 0.3 + k * len * 0.18, Math.min(2.2, h * 0.4), Math.min(5, h * 0.9), s * PI / 2, k + (s > 0 ? 1 : 0), 1);
  }
  const extra = finishF(b, M);
  for (const m of [...extra.body.children]) out.body.add(m);
  out.hullMats.push(M.hull, M.trim, M.patch);
}
