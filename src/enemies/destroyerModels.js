// ---------------------------------------------------------------------------
// destroyerModels.js - the two destroyers: turrets only, no forward guns. Original designs.
//   LANCE    a 113 m spear. Four turrets on the centre line: a heavy triple and a twin on the back, two twins
//            on the belly. Bridge tower amidships.
//   BASTION  a 90 m broadside brick (hex-section hull, armoured sponsons). Three turrets on each flank, the
//            middle one of each side a heavy triple. Blind off the nose and the tail.
// The hulls built here are worn by the Authority; the Collective's own are in collectiveCapitals.js, the Syndicate's in
// syndicateCapitals.js, the Choir's in factionModels.js. All of them carry the same turrets in the same places (lanceTurrets, bastionTurrets).
// Ship space: x right, y up, -z forward. Like the corvette, the origin is the pilot's eye in the bridge, so the
// player's own destroyer sits round the camera; the bridge tower is its own mesh ('tower', no ink outline, roof
// left off on the player's ship) so you see out of it.
//
// Each builder returns { root, body, hullMats, turrets, length }. A turret part carries its mount frame:
//   U = out of the hull, F = its "forward" (az 0), R = az +90 (all ship space), yawSign for the yaw group,
//   up = +1 top / -1 belly / 0 flank, heavy (the big triple: flak on the bar line in Rhythm mode), scale, and
//   rules = its blind spots (weapons/turrets.js turretAllows):
//     elMin / elMax  elevation limits (degrees, 0 = flat along the hull, + = away from it)
//     cones          [[x, y, z, deg]]   no fire within deg of this ship-space direction (the engines, the bow)
//     sectors        [[az0, az1, el0, el1]]  no fire inside this box of the turret's own az / el (a tower in the way)
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { makeBuilder, lathe, plate, rbox, cylZ, torusZ, finish, tex } from './shipModels.js';
import { turretGroup } from './corvetteModel.js';
import { CONFIG } from '../config.js';
import * as collective from './collectiveCapitals.js';
import { buildRattletrap, buildRattletrapWide } from './syndicateCapitals.js';
import { dressCapital, buildDiesIrae, buildDiesIraeWide } from './factionModels.js';

export const DESTROYERS = ['lance', 'bastion'];

// a faction's palette (CONFIG.factions, phase 5a)
export const factionPalette = (faction) => CONFIG.factions[faction] || CONFIG.factions.syndicate;
function materials(accent, faction) {
  const P = factionPalette(faction);
  return {
    hull: new THREE.MeshLambertMaterial({ map: tex, color: P.hull, emissive: P.emi }),
    dark: new THREE.MeshLambertMaterial({ map: tex, color: P.dark, emissive: P.emi }),
    glow: new THREE.MeshBasicMaterial({ color: accent, toneMapped: false }),
    fire: new THREE.MeshBasicMaterial({ color: P.fire || 0xffa14a, toneMapped: false }),
    acc: new THREE.MeshBasicMaterial({ color: accent, toneMapped: false }),
  };
}
function engines(b, list, r) {
  for (const [x, y, z] of list) {
    b.add('dark', cylZ(r * 0.95, r * 1.1, 4, 16), x, y, z);
    b.add('dark', torusZ(r * 1.02, 0.3, 8, 22), x, y, z - 2);
    b.add('fire', new THREE.SphereGeometry(r * 0.85, 12, 8), x, y, z + 2.2, 0, 0, 0, 1, 1, 1.4);
  }
}
// Mount frames. Top: identity. Belly: turned over about z (so "forward" still faces the bow). Flank s (+1 = starboard):
// turned about z by -s*90 degrees, so "out" points along +-x and "forward" still faces the bow.
const FRAMES = {
  top: { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, -1], rz: 0, up: 1, yawSign: -1 },
  belly: { U: [0, -1, 0], R: [1, 0, 0], F: [0, 0, -1], rz: Math.PI, up: -1, yawSign: 1 },
  starboard: { U: [1, 0, 0], R: [0, -1, 0], F: [0, 0, -1], rz: -Math.PI / 2, up: 0, yawSign: -1 },
  port: { U: [-1, 0, 0], R: [0, 1, 0], F: [0, 0, -1], rz: Math.PI / 2, up: 0, yawSign: -1 },
};
// Put the turrets on the body (design coordinates) and return their parts in ship space (eye = origin).
export function mountTurrets(body, M, eye, defs) {
  return defs.map((d) => {
    const fr = FRAMES[d.mount];
    const t = turretGroup(M.hull, M.dark, d.scale, d.barrels || 2);
    t.group.position.set(...d.pos); t.group.rotation.z = fr.rz;
    body.add(t.group);
    const base = new THREE.Vector3(...d.pos).sub(eye);
    return {
      id: d.id, label: d.label, up: fr.up, flank: d.mount === 'starboard' ? 1 : d.mount === 'port' ? -1 : 0,
      U: new THREE.Vector3(...fr.U), R: new THREE.Vector3(...fr.R), F: new THREE.Vector3(...fr.F), yawSign: fr.yawSign,
      base, yawGroup: t.yawGroup, pitchGroup: t.pitchGroup, muzzles: t.muzzles, mount: t.group, dome: t.dome,
      scale: d.scale, heavy: !!d.heavy, rules: d.rules, dmg: d.dmg,
    };
  });
}
function done(b, M, eye, kind, turretDefs, length) {
  const out = finish(b, M.hull, M.dark, M.glow, M.fire, M.acc);
  const tower = b.build('tower', M.hull); tower.userData.inkNoOutline = true; out.body.add(tower);
  const turrets = mountTurrets(out.body, M, eye, turretDefs);
  out.body.position.copy(eye).negate();     // the pilot's eye at the origin
  return { root: out.root, body: out.body, hullMats: [M.hull, M.dark], turrets, length };
}

// ---- LANCE ----
export const LANCE_EYE = new THREE.Vector3(0, 10.1, 2.1);
export function lanceTurrets() {
  const aft = [0, 0, 1, 22];
  return [
    // the heavy triple forward on the back: the bridge tower blocks it low over the stern
    { id: 'fore', label: 'FORE', mount: 'top', pos: [0, 5.8, -30], scale: 1.6, barrels: 3, heavy: true, rules: { elMin: -6, elMax: 90, cones: [aft], sectors: [[150, -150, -90, 12]] } },
    // the twin aft on the back: the tower blocks it low over the bow
    { id: 'aft', label: 'AFT', mount: 'top', pos: [0, 5.8, 28], scale: 1.4, rules: { elMin: -6, elMax: 90, cones: [aft], sectors: [[-30, 30, -90, 12]] } },
    { id: 'belly1', label: 'BELLY 1', mount: 'belly', pos: [0, -6.2, -22], scale: 1.4, rules: { elMin: -6, elMax: 90, cones: [aft] } },
    { id: 'belly2', label: 'BELLY 2', mount: 'belly', pos: [0, -6.2, 30], scale: 1.4, rules: { elMin: -6, elMax: 90, cones: [aft] } },
  ];
}
function buildLance(kind, accent, faction) {
  const M = materials(accent, faction), b = makeBuilder(), eye = LANCE_EYE;
  b.add('hull', lathe([[0, -55], [5, -54], [8, -48], [9.5, -30], [9, 0], [7.5, 25], [4.5, 45], [1.5, 55], [0, 58]], 22, 0.55), 0, 0, 0);
  b.add('dark', rbox(4, 2, 56, 0.3), 0, -5.0, 6);                    // keel
  b.add('hull', rbox(5, 1.2, 60, 0.2), 0, 5.2, 0);                   // spine
  for (let k = 0; k < 9; k++) b.add('dark', torusZ(9.3 - Math.abs(k - 4) * 0.25, 0.35, 6, 24), 0, 0, -36 + k * 9, 0, 0, 0, 1, 0.56, 1);
  // bridge tower amidships (you sit in its front: windows are the culled inner faces)
  b.add('tower', rbox(7, 6, 12, 0.4), 0, 8.5, 6);
  if (kind !== 'player') { b.add('dark', rbox(7.4, 0.6, 12.5, 0.2), 0, 11.6, 6); b.add('glow', rbox(6.2, 0.7, 0.2, 0.05), 0, 9.6, -0.05); }
  b.add('dark', rbox(0.8, 4, 0.8, 0.1), 2.2, 13.5, 9); b.add('accent', new THREE.SphereGeometry(0.3, 6, 4), 2.2, 15.7, 9);
  for (const s of [-1, 1]) {
    b.add('hull', plate([[6, 20], [16, 38], [16.5, 46], [6, 44]], 0.6, 0.12), 0, -0.5, 0, 0, 0, 0, s, 1, 1);   // stern wings
    b.add('hull', rbox(0.4, 7, 9, 0.1), s * 16, 2.5, 42, 0, 0, -s * 0.2);                                       // fins
    b.add('glow', new THREE.SphereGeometry(0.5, 8, 6), s * 16.6, 6.3, 40);
    b.add('accent', rbox(0.12, 0.12, 50, 0.02), s * 8.2, 2.6, -8);
    b.add('accent', rbox(0.1, 0.1, 24, 0.02), s * 8.6, -2.2, -14);
  }
  for (let k = 0; k < 6; k++) b.add('dark', rbox(3.0, 0.16, 1.4, 0.04), 0, 5.85, -16 + k * 2.4);   // vents along the spine
  engines(b, [[-5, 0, 53], [5, 0, 53], [0, 4.5, 52], [0, -4, 52]], 2.8);
  return done(b, M, eye, kind, lanceTurrets(), 113);
}

// ---- BASTION ----
export const BASTION_EYE = new THREE.Vector3(0, 10.6, 9.1);
export function bastionTurrets() {
  const ends = [[0, 0, -1, 25], [0, 0, 1, 25]];   // blind off the nose and the tail
  const defs = [];
  for (const [s, mount, name] of [[1, 'starboard', 'STBD'], [-1, 'port', 'PORT']]) {
    for (const [z, k] of [[-16, 1], [4, 2], [24, 3]]) {
      defs.push({ id: `${mount}${k}`, label: `${name} ${k}`, mount, pos: [s * 15.8, 0.5, z], scale: k === 2 ? 1.6 : 1.4, barrels: k === 2 ? 3 : 2, heavy: k === 2, rules: { elMin: -6, elMax: 90, cones: ends } });
    }
  }
  return defs;
}
function buildBastion(kind, accent, faction) {
  const M = materials(accent, faction), b = makeBuilder(), eye = BASTION_EYE;
  b.add('hull', lathe([[0, -48], [6, -46], [11, -36], [12, -20], [12, 30], [10, 40], [0, 42]], 6, 0.55), 0, 0, 0);   // hex-section hull, wedge bow
  b.add('dark', rbox(8, 2, 60, 0.3), 0, -6.8, 2);                  // keel
  for (const s of [-1, 1]) {
    b.add('hull', rbox(6, 7, 56, 0.6), s * 12.5, 0, 4);            // flank sponsons (the turret decks)
    b.add('dark', rbox(0.6, 2.2, 58, 0.1), s * 15.6, -2.4, 4);     // armour belt
    for (let k = 0; k < 7; k++) b.add('dark', rbox(0.5, 6, 1.2, 0.1), s * 15.5, 0.5, -20 + k * 8);
    b.add('accent', rbox(0.12, 0.12, 50, 0.02), s * 15.8, 3.6, 4);
  }
  // squat command block + mast (you sit in its front)
  b.add('tower', rbox(10, 6, 14, 0.5), 0, 9, 14);
  if (kind !== 'player') { b.add('dark', rbox(10.4, 0.5, 14.4, 0.2), 0, 12.2, 14); b.add('glow', rbox(9, 0.7, 0.2, 0.05), 0, 10.2, 6.95); }
  b.add('dark', rbox(1, 6, 1, 0.1), 0, 15, 18); b.add('accent', new THREE.SphereGeometry(0.4, 6, 4), 0, 18.3, 18);
  for (let k = 0; k < 4; k++) b.add('dark', rbox(6, 0.2, 1.6, 0.05), 0, 6.75, -14 + k * 3.2);   // deck plates ahead of the bridge
  engines(b, [[-7, 2, 39], [7, 2, 39], [-7, -3, 39], [7, -3, 39]], 2.6);
  return done(b, M, eye, kind, bastionTurrets(), 90);
}

// faction: a rival faction's dress (phase 5a): its palette, plus its touches on the hull (factionModels.js dressCapital)
export function buildDestroyer(cls, kind, accent, faction = null) {
  if (!faction || faction === 'collective') return (cls === 'bastion' ? collective.buildBastion : collective.buildLance)(kind, accent);
  if (faction === 'syndicate') return (cls === 'bastion' ? buildRattletrapWide : buildRattletrap)(kind, accent);
  if (faction === 'choir') return (cls === 'bastion' ? buildDiesIraeWide : buildDiesIrae)(kind, accent);   // the Choir's own hulls, with the same guns
  const out = cls === 'bastion' ? buildBastion(kind, accent, faction) : buildLance(kind, accent, faction);
  if (kind !== 'player') dressCapital(out, faction, cls === 'bastion' ? { len: 80, w: 15.6, h: 5.5, y: 0, z: 4 } : { len: 100, w: 9.2, h: 5, y: 0, z: -2 }, accent);
  return out;
}
