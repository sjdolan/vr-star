// ---------------------------------------------------------------------------
// destroyerModels.js - the two destroyers: turrets only, no forward guns. Original designs.
//   LANCE    a 113 m spear. Four turrets on the centre line: a heavy triple and a twin on the back, two twins
//            on the belly. Bridge tower amidships.
//   BASTION  a 90 m broadside brick (hex-section hull, armoured sponsons). Three turrets on each flank, the
//            middle one of each side a heavy triple. Blind off the nose and the tail.
// Every faction has its own hulls: the Collective's in collectiveCapitals.js, the Syndicate's in syndicateCapitals.js, the Authority's in
// authorityModels.js, the Choir's in factionModels.js. All of them carry the same turrets in the same places (lanceTurrets, bastionTurrets).
// Ship space: x right, y up, -z forward. Like the corvette, the origin is the pilot's eye in the bridge, so the
// player's own destroyer sits round the camera; the bridge tower is its own mesh there (no ink outline)
// so you see out of it.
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
import { turretGroup } from './corvetteModel.js';
import * as collective from './collectiveCapitals.js';
import { buildRattletrap, buildRattletrapWide } from './syndicateCapitals.js';
import { buildFortissimo, buildFortissimoWide } from './authorityModels.js';
import { buildDiesIrae, buildDiesIraeWide } from './factionModels.js';

export const DESTROYERS = ['lance', 'bastion'];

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

export function buildDestroyer(cls, kind, accent, faction = null) {
  if (!faction || faction === 'collective') return (cls === 'bastion' ? collective.buildBastion : collective.buildLance)(kind, accent);
  if (faction === 'syndicate') return (cls === 'bastion' ? buildRattletrapWide : buildRattletrap)(kind, accent);
  if (faction === 'authority') return (cls === 'bastion' ? buildFortissimoWide : buildFortissimo)(kind, accent);
  return (cls === 'bastion' ? buildDiesIraeWide : buildDiesIrae)(kind, accent);   // the Choir's
}
