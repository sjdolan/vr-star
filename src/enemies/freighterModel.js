// ---------------------------------------------------------------------------
// freighterModel.js - the cargo freighter (design doc phase 4): a 74 m hauler. An original design.
//   A bridge block at the bow, a long open spine girder with four rings of cargo containers clamped round it, and a wide
//   engine block with three nozzles at the stern. One light ball turret on the back of the bridge for self-defence.
// Ship space: x right, y up, -z forward, origin at the middle of the spine (the player never flies it).
//
// FACTION PAINT SLOT: buildFreighter(paintKey, accent) takes its colours from CONFIG.paints[paintKey]
//   { name, hull, dark, emi, cargo: [colours of the containers], stripe }. The hull built
//   here is worn by the Choir's OFFERTORY; the other factions have their own (SUSTAIN, BOOTLEG, CONTINUO).
// Returns { root, body, hullMats, turrets, length } like the corvette.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { makeBuilder, rbox, cylZ, torusZ, finish, tex } from './shipModels.js';
import { turretGroup } from './corvetteModel.js';
import { CONFIG } from '../config.js';
import { dressCapital } from './factionModels.js';
import { buildSustain } from './collectiveCapitals.js';
import { buildBootleg } from './syndicateCapitals.js';
import { buildContinuo } from './authorityModels.js';

export const FREIGHTER_LENGTH = 74;

export function paintOf(key) {
  const P = CONFIG.paints || {};
  return P[key] || P[CONFIG.freighter && CONFIG.freighter.defaultPaint] || Object.values(P)[0];
}

export function buildFreighter(paintKey = 'collective', accent = 0x35e0ff) {
  const P = paintOf(paintKey);
  if (P === CONFIG.paints.collective) return { ...buildSustain(accent), length: FREIGHTER_LENGTH, paint: P };   // the Collective's own hull
  if (P === CONFIG.paints.syndicate) return { ...buildBootleg(accent), length: FREIGHTER_LENGTH, paint: P };   // the Syndicate's
  if (P === CONFIG.paints.authority) return { ...buildContinuo(accent), length: FREIGHTER_LENGTH, paint: P };   // the Authority's
  const hull = new THREE.MeshLambertMaterial({ map: tex, color: P.hull, emissive: P.emi });
  const dark = new THREE.MeshLambertMaterial({ map: tex, color: P.dark, emissive: P.emi });
  const glow = new THREE.MeshBasicMaterial({ color: P.stripe, toneMapped: false });
  const fire = new THREE.MeshBasicMaterial({ color: (CONFIG.factions[paintKey] && CONFIG.factions[paintKey].fire) || 0xffa14a, toneMapped: false });
  const acc = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
  const cargoMats = P.cargo.map((c) => new THREE.MeshLambertMaterial({ map: tex, color: c, emissive: new THREE.Color(c).multiplyScalar(0.12) }));
  const b = makeBuilder();

  // --- bridge block at the bow: a stepped wedge with a lit window band ---
  b.add('hull', rbox(12, 8, 12, 0.6), 0, 1, -30);
  b.add('hull', rbox(9, 5, 6, 0.5), 0, 0, -38);                    // the nose step
  b.add('dark', rbox(13, 1.2, 13, 0.3), 0, 5.4, -30);              // roof plate
  b.add('glow', rbox(12.4, 0.7, 0.2, 0.05), 0, 2.6, -36.05);        // window band, front
  for (const s of [-1, 1]) b.add('glow', rbox(0.2, 0.7, 9, 0.05), s * 6.1, 2.6, -31);   // window bands, sides
  b.add('dark', rbox(1.0, 4.5, 1.0, 0.1), 3.5, 8, -27);            // comms mast
  b.add('accent', new THREE.SphereGeometry(0.4, 8, 6), 3.5, 10.5, -27);
  b.add('dark', cylZ(2.6, 2.6, 0.6, 16), -2.5, 6.4, -26, Math.PI / 2, 0, 0);   // dish base
  // --- the spine: an open girder (four rails and cross braces) from the bridge to the engines ---
  for (const [x, y] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) b.add('dark', rbox(0.9, 0.9, 50, 0.1), x, y, 1);
  for (let z = -22; z <= 24; z += 4) { b.add('dark', rbox(4.2, 0.5, 0.5, 0.05), 0, 1.6, z); b.add('dark', rbox(4.2, 0.5, 0.5, 0.05), 0, -1.6, z); b.add('dark', rbox(0.5, 4.2, 0.5, 0.05), 1.6, 0, z); b.add('dark', rbox(0.5, 4.2, 0.5, 0.05), -1.6, 0, z); }
  // --- cargo: four rings of containers round the spine (top, bottom, left, right), the paint's colours mixed ---
  const cargo = cargoMats.map(() => []);
  const rings = [-16, -5.5, 5, 15.5];
  let k = 0;
  rings.forEach((z, ri) => {
    b.add('hull', rbox(16, 16, 1.2, 0.2), 0, 0, z - 5.2);           // clamp frame in front of each ring
    for (const [x, y, w, h] of [[0, 5.6, 9, 6], [0, -5.6, 9, 6], [5.6, 0, 6, 9], [-5.6, 0, 6, 9]]) {
      if (ri === 2 && x < 0) continue;                               // one slot empty: it reads as a working ship, not a block
      const m = (k++ * 7 + ri) % cargo.length;
      cargo[m].push([rbox(w, h, 9, 0.25), x, y, z]);
      b.add('dark', rbox(w * 0.92, 0.25, 0.25, 0.03), x, y + h / 2 + 0.05, z - 3);   // a rib or two on top
      b.add('dark', rbox(w * 0.92, 0.25, 0.25, 0.03), x, y + h / 2 + 0.05, z + 3);
    }
  });
  // the paint stripe: a lit band down both sides of the bridge and along the spine
  for (const s of [-1, 1]) { b.add('glow', rbox(0.15, 0.35, 44, 0.03), s * 2.1, 0, 1); b.add('accent', rbox(0.2, 0.6, 5, 0.05), s * 6.1, -1.5, -30); }
  // --- engine block at the stern ---
  b.add('hull', rbox(16, 9, 9, 0.6), 0, 0, 29);
  b.add('dark', rbox(17, 2, 10, 0.3), 0, -4.4, 29);
  for (const s of [-1, 1]) b.add('hull', rbox(0.6, 8, 6, 0.15), s * 8.4, 3.5, 30, 0, 0, s * 0.2);   // fins
  for (const x of [-5, 0, 5]) {
    b.add('dark', cylZ(2.2, 2.7, 4, 16), x, 0, 35);
    b.add('dark', torusZ(2.6, 0.25, 8, 22), x, 0, 33.2);
    b.add('fire', new THREE.SphereGeometry(2.0, 12, 8), x, 0, 36.8, 0, 0, 0, 1, 1, 1.3);
  }
  b.add('glow', rbox(16.2, 0.4, 0.2, 0.05), 0, 2.5, 24.45);        // a lit band across the engine block
  // lights on the corners (red port, green starboard)
  const port = new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false }), stbd = new THREE.MeshBasicMaterial({ color: 0x3aff6a, toneMapped: false });

  const out = finish(b, hull, dark, glow, fire, acc);
  // the containers: one mesh per paint colour
  cargo.forEach((list, i) => {
    if (!list.length) return;
    const cb = makeBuilder();
    for (const [g, x, y, z] of list) cb.add('c', g, x, y, z);
    out.body.add(cb.build('c', cargoMats[i]));
  });
  for (const [m, x] of [[port, -8.2], [stbd, 8.2]]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), m); l.position.set(x, 4.6, 33); out.body.add(l); const l2 = l.clone(); l2.position.set(x * 0.75, 4, -30); out.body.add(l2); }

  // --- one light turret on the back of the bridge ---
  const turrets = [];
  const t = turretGroup(hull, dark, 0.8);
  const pos = [0, 6.0, -23.5];
  t.group.position.set(...pos);
  out.body.add(t.group);
  turrets.push({ id: 'dorsal', up: 1, base: new THREE.Vector3(...pos), yawGroup: t.yawGroup, pitchGroup: t.pitchGroup, muzzles: t.muzzles, mount: t.group, dome: t.dome });
  const res = { root: out.root, body: out.body, hullMats: [hull, dark, ...cargoMats], turrets, length: FREIGHTER_LENGTH, paint: P };
  if (CONFIG.factions[paintKey]) dressCapital(res, paintKey, { len: 52, w: 8.8, h: 5, y: 0, z: 0 }, accent);   // the faction's own touches (phase 5a)
  return res;
}
