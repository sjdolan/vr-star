// ---------------------------------------------------------------------------
// corvetteModel.js - the corvettes. The Collective's is the Sequencer (collectiveCapitals.js), the Choir's the Vesper (factionModels.js),
// the Syndicate's the Backbeat (syndicateCapitals.js), the Authority's the Marcato (authorityModels.js). Built here: the ball turrets
// they all carry in the same places, dorsal on the back and ventral under the belly. Ship space: x right, y up, -z forward. The pilot's eyes (0,0,0) sit inside
// the bridge tower, so from inside the hull's inner faces are culled and you see out through the
// "windows" over the bow deck. The same model is used for AI corvettes (seen from outside).
//
// Returns { root, body, hullMats, turrets: [{ id, base, up, yawGroup, pitchGroup, muzzles }] }.
// The turret groups are separate so they can swing (see weapons/turrets.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildVesperHull } from './factionModels.js';
import { buildSequencer } from './collectiveCapitals.js';
import { buildBackbeat } from './syndicateCapitals.js';
import { buildMarcato } from './authorityModels.js';

export const HULL_Y = -5.3; // hull centre line, metres below the pilot's eyes

// A ball turret: base ring + dome + barrels, pointing -z at yaw 0; local +y is "out of the hull".
// scale: 1 = the corvette's; barrels: 2 (twin) or 3 (a heavy triple). Exported for the destroyers.
export function turretGroup(hullMat, darkMat, scale = 1, barrels = 2) {
  const s = scale;
  const yawGroup = new THREE.Group(), pitchGroup = new THREE.Group();
  yawGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(1.7 * s, 2.0 * s, 0.6 * s, 14).translate(0, 0.3 * s, 0), darkMat));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.15 * s, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), hullMat);
  dome.position.y = 0.6 * s;
  pitchGroup.position.y = 1.15 * s;
  const geos = [], muzzles = [];
  for (let i = 0; i < barrels; i++) {
    const x = (i - (barrels - 1) / 2) * (barrels > 2 ? 0.75 : 1.7) * s;
    geos.push(new THREE.CylinderGeometry(0.11 * s, 0.15 * s, 3.6 * s, 8).rotateX(Math.PI / 2).translate(x, 0, -3.3 * s));
    muzzles.push(new THREE.Vector3(x, 0, -5.0 * s));
  }
  pitchGroup.add(new THREE.Mesh(mergeGeometries(geos.map((g) => g.index ? g.toNonIndexed() : g)), darkMat));
  yawGroup.add(dome, pitchGroup);
  const g = new THREE.Group();
  g.add(yawGroup);
  return { yawGroup, pitchGroup, muzzles, group: g, dome };
}

// the two ball turrets: separate groups so they can swing
export function ballTurrets(body, hull, dark) {
  const turrets = [];
  const mounts = [
    { id: 'dorsal', pos: [0, HULL_Y + 3.9, 9.5], up: 1 },
    { id: 'ventral', pos: [0, HULL_Y - 3.95, -1.5], up: -1 },
  ];
  for (const m of mounts) {
    const t = turretGroup(hull, dark);
    t.group.position.set(...m.pos);
    if (m.up < 0) t.group.rotation.z = Math.PI;   // hangs under the belly: its "up" points down (turned over sideways, so its "forward" still faces the bow)
    body.add(t.group);
    turrets.push({ id: m.id, up: m.up, base: new THREE.Vector3(...m.pos), yawGroup: t.yawGroup, pitchGroup: t.pitchGroup, muzzles: t.muzzles, mount: t.group, dome: t.dome });
  }
  return turrets;
}

export function buildCorvette(kind = 'foe', accent = 0xc24bff, faction = null) {
  if (!faction || faction === 'collective') return buildSequencer(kind, accent);
  if (faction === 'syndicate') return buildBackbeat(kind, accent);
  if (faction === 'authority') return buildMarcato(kind, accent);
  // the Choir's own hull, with the same guns in the same places
  const v = buildVesperHull(kind, accent); v.body.children.forEach((m) => { m.position.y += HULL_Y; });
  const turrets = ballTurrets(v.body, v.M.hull, v.M.dark);
  turrets[0].blocked = [[-22, 22, -90, 27], [152, -152, -90, 64]];   // the dorsal turret stands between the nave and the stern arch
  return { root: v.root, body: v.body, hullMats: v.hullMats, turrets, length: 50 };
}
