// ---------------------------------------------------------------------------
// corvetteModel.js - the corvettes. The Collective's is the Sequencer (collectiveCapitals.js), the Choir's the Vesper (factionModels.js),
// the Syndicate's the Backbeat (syndicateCapitals.js).
// Built here: the shared hull that the Authority wears, the "Bulwark": a 46 m gunship with a bridge tower, two bow gun
// sponsons, big twin engines, and two ball turrets (dorsal on the back, ventral under the belly).
// An original design. Ship space: x right, y up, -z forward. The pilot's eyes (0,0,0) sit inside
// the bridge tower, so from inside the hull's inner faces are culled and you see out through the
// "windows" over the bow deck. The same model is used for AI corvettes (seen from outside).
//
// Returns { root, body, hullMats, turrets: [{ id, base, up, yawGroup, pitchGroup, muzzles }] }.
// The turret groups are separate so they can swing (see weapons/turrets.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeBuilder, lathe, plate, rbox, cylZ, torusZ, finish, tex } from './shipModels.js';
import { factionPalette } from './destroyerModels.js';
import { dressCapital, buildVesperHull } from './factionModels.js';
import { buildSequencer } from './collectiveCapitals.js';
import { buildBackbeat } from './syndicateCapitals.js';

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
  if (faction === 'choir') {   // the Choir's own hull, with the same guns in the same places
    const v = buildVesperHull(kind, accent); v.body.children.forEach((m) => { m.position.y += HULL_Y; });
    const turrets = ballTurrets(v.body, v.M.hull, v.M.dark);
    turrets[0].blocked = [[-22, 22, -90, 27], [152, -152, -90, 64]];   // the dorsal turret stands between the nave and the stern arch
    return { root: v.root, body: v.body, hullMats: v.hullMats, turrets, length: 50 };
  }
  const P = factionPalette(faction);
  const hull = new THREE.MeshLambertMaterial({ map: tex, color: P.hull, emissive: P.emi });
  const dark = new THREE.MeshLambertMaterial({ map: tex, color: P.dark, emissive: P.emi });
  const glow = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
  const fire = new THREE.MeshBasicMaterial({ color: P.fire || 0xffa14a, toneMapped: false });
  const acc = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
  const b = makeBuilder();
  const Y = HULL_Y;

  // main hull: a long, slightly squashed spindle, blunt stern, wedge bow
  b.add('hull', lathe([[0, -20.5], [3.0, -20.2], [5.0, -17], [5.9, -9], [6.1, 0], [5.6, 9], [4.3, 16], [2.4, 22], [0.9, 25.5], [0, 27]], 20, 0.62), 0, Y, 0);
  // belly keel and dorsal spine plates
  b.add('dark', rbox(2.4, 1.2, 30, 0.2), 0, Y - 3.4, -2);
  b.add('hull', rbox(3.6, 0.7, 22, 0.15), 0, Y + 3.6, 6);
  // armour ribs round the hull
  for (let k = 0; k < 7; k++) b.add('dark', torusZ(6.0 - Math.abs(k - 3) * 0.12, 0.28, 6, 22), 0, Y, -10 + k * 5.2, 0, 0, 0, 1, 0.62, 1);
  // bridge tower: the pilot sits in the front of it (inner faces are culled from inside, so it reads as windows)
  // (its own mesh, 'tower', with no ink outline: an outline is a black back-face shell, which from inside would
  // paint over the windows. On the player's own corvette the roof plate is left off so the bridge skylight sees out.)
  b.add('tower', rbox(5.2, 3.6, 7.5, 0.35), 0, -0.4, 1.6);
  if (kind !== 'player') b.add('dark', rbox(5.6, 0.5, 8.0, 0.2), 0, 1.5, 1.7);   // roof plate
  b.add('dark', cylZ(0.05, 0.05, 3, 5), 1.4, 3.0, 3.6); b.add('accent', new THREE.SphereGeometry(0.14, 6, 4), 1.4, 4.5, 3.6);
  b.add('dark', rbox(0.6, 2.0, 0.5, 0.1), -1.8, 2.4, 4.0);               // sensor mast
  // forward deck + sponsons carrying the pilot's guns (muzzles near x = +/-3.2, y = -2.6, z = -16)
  for (const s of [-1, 1]) {
    b.add('hull', rbox(1.7, 1.4, 12, 0.25), s * 4.2, -3.0, -13);
    b.add('dark', cylZ(0.2, 0.24, 6.0, 10), s * 3.2, -2.6, -18.2);
    b.add('dark', cylZ(0.2, 0.24, 6.0, 10), s * 3.9, -2.6, -18.2);
    b.add('glow', new THREE.SphereGeometry(0.2, 8, 6), s * 3.55, -2.6, -21.2);
    // wings: short swept sponsons, with the engine pods at the back
    b.add('hull', plate([[5, -6], [13.5, 5], [13.8, 9], [5, 11]], 0.55, 0.12), s * 0, Y + 0.4, 0, 0, 0, 0, s, 1, 1);
    b.add('dark', plate([[6, -2], [12.4, 5.5], [12.6, 7], [6, 8.5]], 0.14, 0.04), 0, Y + 0.95, 0, 0, 0, 0, s, 1, 1);
    b.add('hull', rbox(0.3, 3.4, 5.0, 0.1), s * 13.6, Y + 1.6, 8, 0, 0, -s * 0.18);   // wingtip fin
    b.add('glow', new THREE.SphereGeometry(0.35, 8, 6), s * 13.7, Y + 3.2, 6);
    // engines: big nacelles with intake rings, nozzles and a hot core
    b.add('hull', cylZ(1.9, 2.2, 11, 16), s * 7.2, Y + 0.2, 13);
    b.add('dark', torusZ(2.0, 0.22, 8, 22), s * 7.2, Y + 0.2, 7.8);
    b.add('dark', cylZ(1.6, 2.0, 1.6, 16), s * 7.2, Y + 0.2, 19);
    b.add('fire', new THREE.SphereGeometry(1.7, 12, 8), s * 7.2, Y + 0.2, 19.5, 0, 0, 0, 1, 1, 1.4);
    b.add('hull', rbox(0.25, 3.8, 3.6, 0.08), s * 7.2, Y + 2.9, 15.5);              // tail fin
    // lit hull strips and red/accent panel lines
    b.add('accent', rbox(0.1, 0.1, 18, 0.02), s * 4.7, Y + 2.3, -2);
    b.add('accent', rbox(0.1, 0.1, 9, 0.02), s * 5.4, Y + 0.9, 8);
  }
  // little greebles: vents and plates along the back
  for (let k = 0; k < 5; k++) b.add('dark', rbox(2.0, 0.14, 1.3, 0.04), 0, Y + 3.97, 3.5 + k * 2.1);
  const out = finish(b, hull, dark, glow, fire, acc);
  const tower = b.build('tower', hull); tower.userData.inkNoOutline = true; out.body.add(tower);

  const turrets = ballTurrets(out.body, hull, dark);
  const res = { root: out.root, body: out.body, hullMats: [hull, dark], turrets, length: 47 };
  if (kind !== 'player') dressCapital(res, faction, { len: 40, w: 4.6, h: 3.6, y: HULL_Y, z: -2.5 }, accent);
  return res;
}
