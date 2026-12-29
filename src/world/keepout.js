// keepout.js - rocks, arches, debris and wrecks must stay clear of the big station.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const S = CONFIG.station;
export const stationCentre = new THREE.Vector3(...S.position);
// Is a thing at `pos` (radius r) too close to the station? `field` = the period the thing repeats with.
export function nearStation(pos, r, field = CONFIG.world.asteroidFieldSize) {
  if (nearCarrier(pos, r, field)) return true;
  if (S.kind === 'none') return false;
  const w = (v) => ((((v + field / 2) % field) + field) % field) - field / 2;
  const dx = w(pos.x - stationCentre.x), dy = w(pos.y - stationCentre.y), dz = w(pos.z - stationCentre.z);
  const lim = S.radius + S.keepOut + r;
  return dx * dx + dy * dy + dz * dz < lim * lim;
}

// ...or to one of the two carriers (carriers.js), or to where one may jump in later (world.visitor, run/oratorio.js)? A box round each hull, turned with it, all along the way it moves.
export function nearCarrier(pos, r, field = CONFIG.world.asteroidFieldSize) {
  return nearHull(CONFIG.world.carriers, pos, r, field) || nearHull(CONFIG.world.visitor, pos, r, field);
}
function nearHull(C, pos, r, field) {
  if (!C) return false;
  const w = (v) => ((((v + field / 2) % field) + field) % field) - field / 2, lim = C.keepOut + r;
  for (const [i, end] of C.at.entries()) for (const k of C.from ? [0, 0.33, 0.67, 1] : [1]) {
    const from = C.from ? C.from[i] : end, p = end.map((e, n) => from[n] + (e - from[n]) * k), a = C.yawDeg[i] * Math.PI / 180, dx = w(pos.x - p[0]), dy = w(pos.y - p[1]), dz = w(pos.z - p[2]);
    const across = dx * Math.cos(a) - dz * Math.sin(a), along = dx * Math.sin(a) + dz * Math.cos(a);   // (the hull's own x and z)
    if (Math.abs(across) < C.size[0] / 2 + lim && Math.abs(dy) < C.size[1] / 2 + lim && Math.abs(along) < C.size[2] / 2 + lim) return true;
  }
  return false;
}
