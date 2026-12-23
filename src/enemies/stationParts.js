// ---------------------------------------------------------------------------
// stationParts.js - the parts of a station you can shoot in the HARDPOINTS mission (run/assault.js). Original designs.
//   stgen   a shield generator: a glowing ball held by four claws     stgun   a gun battery: one big twin ball turret
//   stvent  a weak point: an open reactor vent, glowing hot           stcore  the station's core: a burning ball in a cage
// Part space: y points out of the hull it is bolted to, origin at the middle of its hit sphere (CONFIG.classes.list[cls].hitRadius);
// the foot lies FOOT[cls] below that. Returns { root, body, hullMats, turrets? } like the ships.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { makeBuilder, rbox, finish, tex } from './shipModels.js';
import { turretGroup } from './corvetteModel.js';
import { CONFIG } from '../config.js';

export const FOOT = { stgen: 11, stgun: 6, stvent: 5, stcore: 0 };

const cyl = (r1, r2, h, seg = 8) => new THREE.CylinderGeometry(r1, r2, h, seg);
const ringY = (R, r) => new THREE.TorusGeometry(R, r, 6, 28).rotateX(Math.PI / 2);

export function buildStationPart(cls, accent, faction) {
  const F = CONFIG.factions[faction] || {}, P = CONFIG.paints[faction] || CONFIG.paints.syndicate;
  const hull = new THREE.MeshLambertMaterial({ map: tex, color: P.hull, emissive: P.emi }), dark = new THREE.MeshLambertMaterial({ map: tex, color: P.dark, emissive: P.emi });
  const lit = (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const b = makeBuilder(), foot = -FOOT[cls], turrets = [];
  const around = (n, f) => { for (let k = 0; k < n; k++) { const a = (k + 0.5) / n * Math.PI * 2; f(Math.cos(a), Math.sin(a), a); } };
  if (cls === 'stgen') {
    b.add('dark', cyl(13, 15, 4), 0, foot + 1, 0);
    b.add('hull', cyl(8, 11, 5), 0, foot + 5, 0);
    b.add('glow', new THREE.SphereGeometry(6.5, 18, 12), 0, 2, 0);
    around(4, (x, z, a) => { b.add('hull', rbox(2.4, 15, 3.4, 0.3), x * 10, foot + 9.5, z * 10, 0, -a, 0); b.add('dark', rbox(6, 2.2, 2.6, 0.3), x * 7.8, foot + 17, z * 7.8, 0, -a, 0); });
    b.add('accent', ringY(8.6, 0.5), 0, 2, 0);
  } else if (cls === 'stgun') {
    b.add('dark', cyl(9.5, 11, 4), 0, foot + 1, 0);
    b.add('hull', cyl(7, 9, 3), 0, foot + 4.2, 0);
    around(4, (x, z, a) => b.add('hull', rbox(3, 5, 4, 0.3), x * 8.6, foot + 4, z * 8.6, 0, -a, 0));
    b.add('accent', ringY(7.6, 0.35), 0, foot + 5.6, 0);
  } else if (cls === 'stvent') {
    b.add('dark', cyl(13, 15, 5), 0, foot + 1.5, 0);
    b.add('fire', cyl(8.5, 8.5, 1), 0, foot + 4.4, 0);
    around(8, (x, z, a) => b.add('hull', rbox(3, 6, 5.5, 0.3), x * 11, foot + 5, z * 11, 0, -a, 0.35));
    for (const x of [-4.4, 0, 4.4]) b.add('dark', rbox(0.9, 0.9, 16, 0.1), x, foot + 5.4, 0);
    b.add('fire', new THREE.SphereGeometry(4.5, 14, 10), 0, foot + 7, 0);
  } else {
    b.add('fire', new THREE.IcosahedronGeometry(12, 2));
    for (const [x, z] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) b.add('hull', new THREE.TorusGeometry(16.5, 1.3, 8, 40), 0, 0, 0, x, z, 0);
    for (const s of [-1, 1]) { b.add('dark', cyl(5, 7, 6), 0, s * 17, 0); b.add('dark', cyl(7, 5, 6), 0, s * 17, 0, Math.PI / 2, 0, 0); }
    b.add('accent', ringY(19, 0.4));
  }
  const out = finish(b, hull, dark, lit(P.stripe), lit(cls === 'stcore' ? 0xff5a2a : F.fire || 0xffa14a), lit(accent));
  if (cls === 'stgun') {
    const scale = 2.2, t = turretGroup(hull, dark, scale), base = new THREE.Vector3(0, foot + 5.4, 0);
    t.group.position.copy(base); out.body.add(t.group);
    turrets.push({ id: 'battery', up: 1, scale, base, yawGroup: t.yawGroup, pitchGroup: t.pitchGroup, muzzles: t.muzzles, mount: t.group, dome: t.dome });
  }
  return { root: out.root, body: out.body, hullMats: [hull, dark], turrets: turrets.length ? turrets : null };
}
