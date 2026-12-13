// ---------------------------------------------------------------------------
// cover.js - helpers for the AI: where to hide from a shooter, and which rock-arch to fly through.
// Everything works on the real solids (rocks, arches, wrecks): a hiding spot is only accepted when
// ctx.solids says the line from the threat to that spot is really blocked.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const near = (p, ref, size, out) => out.set(
  ref.x + ((((p.x - ref.x + size / 2) % size) + size) % size) - size / 2,
  ref.y + ((((p.y - ref.y + size / 2) % size) + size) % size) - size / 2,
  ref.z + ((((p.z - ref.z + size / 2) % size) + size) % size) - size / 2);

const pool = [];
for (let i = 0; i < 400; i++) pool.push({ c: new THREE.Vector3(), r: 0, hollow: false, d: 0 });
const dirT = new THREE.Vector3(), cand = new THREE.Vector3(), toC = new THREE.Vector3();

// Fills `out` (a Vector3) with a hiding point near `from`, out of sight of `threat`. Returns true if one was found.
// `fwd` (unit) is the ship's heading: spots ahead are preferred (turning round costs time).
export function findHide(ctx, from, fwd, threat, maxDist, out) {
  const AF = CONFIG.world.asteroidFieldSize, HF = CONFIG.hulks.fieldSize;
  let n = 0;
  const add = (p, ref, size, r, hollow) => {
    if (n >= pool.length) return;
    const o = pool[n]; near(p, ref, size, o.c);
    o.d = o.c.distanceTo(from);
    if (o.d - r > maxDist) return;
    o.r = r; o.hollow = hollow; n++;
  };
  if (ctx.asteroids) for (const r of ctx.asteroids.list) if (r.radius > 14) add(r.pos, from, AF, r.radius, false);
  if (ctx.arches) for (const r of ctx.arches.list) add(r.pos, from, AF, r.bound, true);
  if (ctx.hulks) for (const h of ctx.hulks.hulks) add(h.center, from, HF, h.boundR, true);
  const objs = pool.slice(0, n).sort((a, b) => a.d - b.d).slice(0, 9);
  let best = Infinity, found = false;
  for (const o of objs) {
    dirT.copy(o.c).sub(threat); const len = dirT.length(); if (len < 1) continue; dirT.divideScalar(len);
    const mults = o.hollow ? [0.2, 0.5, 0.8] : [1.0, 1.25];
    for (const m of mults) {
      cand.copy(o.c).addScaledVector(dirT, o.r * m + (o.hollow ? 0 : 35));
      if (ctx.solids.blocked(cand, 30)) continue;                       // inside something
      if (ctx.planet && ctx.planet.altitude(cand) < ctx.planet.entryAlt + CONFIG.planet.aiMargin) continue;
      const u = ctx.solids.segmentHit(threat, cand, null);
      if (u < 0 || u > 0.97) continue;                                   // the shooter can still see it
      if (ctx.solids.segmentHit(from, cand, null) >= 0) continue;       // the run there is not clear
      toC.copy(cand).sub(from); const d = toC.length();
      const score = d * (1 + 0.5 * (1 - toC.dot(fwd) / (d || 1)));
      if (score < best) { best = score; out.copy(cand); found = true; }
    }
  }
  return found;
}

// The arch whose hole is easiest to dive through from `from`. Fills out = { centre, axis (towards the near side), scale }.
const ac = new THREE.Vector3(), ax = new THREE.Vector3();
export function findArch(ctx, from, fwd, maxDist, minDist, out) {
  if (!ctx.arches) return false;
  const AF = CONFIG.world.asteroidFieldSize;
  let best = Infinity, found = false;
  for (const r of ctx.arches.list) {
    near(r.pos, from, AF, ac);
    const d = ac.distanceTo(from);
    if (d > maxDist || d < minDist) continue;
    if (ctx.planet && ctx.planet.altitude(ac) < ctx.planet.entryAlt + CONFIG.planet.aiMargin + 150) continue; // the AI keeps out of the atmosphere
    ax.set(0, 0, 1).applyQuaternion(r.quat);
    const side = Math.sign(ax.dot(toC.copy(from).sub(ac))) || 1;     // which face we come from
    ax.multiplyScalar(side);                                            // points from the hole towards us
    toC.copy(ac).sub(from).normalize();
    const align = -toC.dot(ax);                                         // 1 = flying straight at the hole
    if (align < CONFIG.ai.thread.minAlign || toC.dot(fwd) < 0.2) continue;                  // too sideways, or behind us
    const score = d * (2 - align);
    if (score < best) { best = score; out.centre.copy(ac); out.axis.copy(ax); out.scale = r.scale; found = true; }
  }
  return found;
}
