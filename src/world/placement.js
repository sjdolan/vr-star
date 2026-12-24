// placement.js - finds clear spots for the newer obstacles (shapes.js, gates.js, mines.js) among everything already there.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { nearStation } from './keepout.js';
import { rand } from './random.js';

export const rnd = (a, b) => a + rand() * (b - a);
export const randQuat = () => new THREE.Quaternion(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();

// Heights worth using: from just above the planet's danger zone up. (The field repeats, so a copy further down would sit in the ground.)
const LOW = -100, HIGH = 1300, START_CLEAR = 260;

// A random spot: near the middle of the arena (`near` = true) or anywhere in the field.
export function randomSpot(near, out = new THREE.Vector3()) {
  const S = CONFIG.shapes, half = CONFIG.world.asteroidFieldSize / 2;
  if (near) {
    const c = CONFIG.station.kind === 'none' ? CONFIG.world.arenaCentre : CONFIG.station.position, r = S.nearRadius;
    return out.set(c[0] + rnd(-r, r), Math.max(LOW, c[1] + rnd(-r, r) * 0.6), c[2] + rnd(-r, r));
  }
  return out.set(rnd(-half, half), rnd(LOW, Math.min(HIGH, LOW + 2 * half)), rnd(-half, half));
}

// Is a thing made of these spheres (offsets from pos, each with a radius) clear of the start, the station and every solid so far?
const q = new THREE.Vector3();
export function spotOk(ctx, pos, offs, radii, bound, gap, mine = null) {
  if (pos.length() < START_CLEAR + bound || nearStation(pos, bound)) return false;
  for (let i = 0; i < offs.length; i++) {
    q.copy(pos).add(offs[i]);
    if (ctx.solids.blocked(q, radii[i] + gap)) return false;
    if (mine && mine.blocked(q, radii[i] + gap)) return false;
  }
  return true;
}
