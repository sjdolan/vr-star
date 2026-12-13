// keepout.js - rocks, arches, debris and wrecks must stay clear of the big station.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const S = CONFIG.station;
export const stationCentre = new THREE.Vector3(...S.position);
// Is a thing at `pos` (radius r) too close to the station? `field` = the period the thing repeats with.
export function nearStation(pos, r, field = CONFIG.world.asteroidFieldSize) {
  if (S.kind === 'none') return false;
  const w = (v) => ((((v + field / 2) % field) + field) % field) - field / 2;
  const dx = w(pos.x - stationCentre.x), dy = w(pos.y - stationCentre.y), dz = w(pos.z - stationCentre.z);
  const lim = S.radius + S.keepOut + r;
  return dx * dx + dy * dy + dz * dz < lim * lim;
}
