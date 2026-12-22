// ---------------------------------------------------------------------------
// cover.js - helpers for the AI: where to hide from a shooter, and which rock-arch to fly through.
// Everything works on the real solids (rocks, arches, wrecks): a hiding spot is only accepted when
// ctx.solids says the line from the threat to that spot is really blocked.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { stationCentre } from '../world/keepout.js';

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
  if (ctx.hulks) for (const h of ctx.hulks.hulks) add(h.center, from, HF, h.boundR, h.hollow !== false);   // (the ice giant's drum station is solid)
  const extra = []; // spots inside the station (tunnels, hub)
  stationHideSpots(ctx, from, (p) => { if (p.distanceTo(from) < maxDist + 200) extra.push(p.clone()); });
  const objs = pool.slice(0, n).sort((a, b) => a.d - b.d).slice(0, 9);
  let best = Infinity, found = false;
  const tryCand = () => {
    if (ctx.solids.blocked(cand, 30)) return;
    if (ctx.planet && ctx.planet.altitude(cand) < ctx.planet.entryAlt + CONFIG.planet.aiMargin) return;
    const u = ctx.solids.segmentHit(threat, cand, null);
    if (u < 0 || u > 0.97) return;
    if (ctx.solids.segmentHit(from, cand, null) >= 0) return;
    toC.copy(cand).sub(from); const d = toC.length();
    if (d > maxDist || toC.dot(fwd) < CONFIG.ai.cover.minAhead * d) return;
    const score = d * (1 + 0.5 * (1 - toC.dot(fwd) / (d || 1))) * 0.8; // station spots are a bit favoured: real cover
    if (score < best) { best = score; out.copy(cand); found = true; }
  };
  for (const p of extra) { cand.copy(p); tryCand(); }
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
      if (d > maxDist || toC.dot(fwd) < CONFIG.ai.cover.minAhead * d) continue;   // must be reachable: near, and not far behind the nose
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

// --- The station: its tunnels are long corridors to run through (or hide in) ---
const sc = new THREE.Vector3(), sax = new THREE.Vector3(), sto = new THREE.Vector3();
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// The copy of the station nearest to `from` (it repeats every 3 km). Returns false if there is no station.
export function stationNear(ctx, from, out) {
  if (!ctx.station) return false;
  near(stationCentre, from, CONFIG.world.asteroidFieldSize, out);
  return true;
}
// Where the opposing teams gather at the start: the station (nearest copy), or the map's arena centre when it has no station.
export function arenaNear(ctx, from, out) {
  if (stationNear(ctx, from, out)) return true;
  if (!ctx.arenaCentre) return false;
  near(ctx.arenaCentre, from, CONFIG.world.asteroidFieldSize, out);
  return true;
}
// Fills out = { centre, axis, scale, exit } for the tunnel mouth that is best lined up ahead of `from`; the ship then flies the whole way through
// the station along that axis (axis points from the station towards the ship; `exit` = how far past the middle it has to get).
export function findTunnel(ctx, from, fwd, maxDist, minDist, out, wide = false) {
  if (!stationNear(ctx, from, sc)) return false;
  const T = CONFIG.ai.thread;
  let best = Infinity, found = false;
  for (const a of AXES) {
    sax.set(a[0], a[1], a[2]).applyQuaternion(ctx.station.quat);
    sto.copy(sc).addScaledVector(sax, 446).sub(from);                    // from the ship to the mouth
    const d = sto.length();
    if (d > maxDist || d < minDist) continue;
    sto.divideScalar(d);
    const rel = toC.copy(from).sub(sc), along = rel.dot(sax);
    const lat = rel.addScaledVector(sax, -along).length();
    if (along < 500 || lat > (wide ? Math.min(350, along * 0.6) : Math.min(220, along * 0.5))) continue;       // must be outside the mouth and not far off its axis
    if (-sto.dot(sax) < (wide ? 0.8 : 0.9) || sto.dot(fwd) < (wide ? -0.3 : 0.3)) continue;              // lined up, and roughly where we are looking
    if (ctx.planet && ctx.planet.altitude(sc.clone().addScaledVector(sax, -446)) < ctx.planet.entryAlt + CONFIG.planet.aiMargin + 60) continue;
    const score = d * (2 + lat / 200);
    if (score < best) { best = score; out.centre.copy(sc); out.axis.copy(sax); out.scale = 0; out.exit = 640; found = true; }
  }
  return found;
}
// The tunnel to go IN by for a ship outside that is after someone inside: the mouth nearest `from`, preferring one that is not in `taken`
// (the axes other ships are using) and never the pair with an end down in the atmosphere (it flies in at one end and out at the other). Fills out = { centre, axis } (axis points out).
export function stationWay(ctx, from, taken, out) {
  if (!stationNear(ctx, from, sc)) return false;
  let best = Infinity;
  for (const a of AXES) {
    sax.set(a[0], a[1], a[2]).applyQuaternion(ctx.station.quat);
    const low = (p) => ctx.planet && ctx.planet.altitude(p) < ctx.planet.entryAlt + CONFIG.planet.aiMargin;
    if (low(sto.copy(sc).addScaledVector(sax, -CONFIG.ai.siege.start)) || low(sto.copy(sc).addScaledVector(sax, CONFIG.ai.siege.start))) continue;
    const d = sto.distanceTo(from) + (taken.some((t) => t.dot(sax) > 0.9) ? 1500 : 0);
    if (d < best) { best = d; out.centre.copy(sc); out.axis.copy(sax); }
  }
  return best < Infinity;
}
// Hiding places inside the station: the middle of each tunnel and the hub. Added to the candidates for findHide.
export function stationHideSpots(ctx, from, fn) {
  if (!stationNear(ctx, from, sc)) return;
  fn(sc);
  for (const a of AXES) { sax.set(a[0], a[1], a[2]).applyQuaternion(ctx.station.quat); fn(sto.copy(sc).addScaledVector(sax, 260)); }
}

// Really inside the station: in the hub cavern or down one of the tunnels (not just flying past close to its outside walls).
export function inStationVoid(ctx, pos) {
  if (!insideStation(ctx, pos, sc)) return false;
  rel.copy(pos).sub(sc);
  let hubMax = 0;
  for (const a of AXES) {
    sax.set(a[0], a[1], a[2]).applyQuaternion(ctx.station.quat);
    const along = rel.dot(sax);
    sto.copy(rel).addScaledVector(sax, -along);
    hubMax = Math.max(hubMax, Math.abs(along));
    if (along > 85 && sto.length() < 56) return true;   // in this tunnel
  }
  return hubMax < 105;                                  // in the hub
}
// Is `pos` near the station (within 440 m of its middle)? Fills out with the station centre (the copy nearest to `pos`).
export function insideStation(ctx, pos, out) {
  if (!stationNear(ctx, pos, out)) return false;
  return pos.distanceTo(out) < 440;
}
// The way out of the station for a ship inside it: the tunnel it is already in, or (in the hub) the tunnel it is pointing at most.
// Fills out = { centre, axis } (axis points from the station out through that tunnel mouth). Returns false if none.
const rel = new THREE.Vector3();
export function stationExit(ctx, pos, fwd, out) {
  if (!insideStation(ctx, pos, sc)) return false;
  rel.copy(pos).sub(sc);
  let best = -Infinity, found = false, inTunnel = null, hubMax = 0, tunIn = false;
  for (const a of AXES) {
    sax.set(a[0], a[1], a[2]).applyQuaternion(ctx.station.quat);
    const along = rel.dot(sax);
    sto.copy(rel).addScaledVector(sax, -along);
    hubMax = Math.max(hubMax, Math.abs(along));
    if (along > 88 && sto.length() < 52) inTunnel = a;             // already in the tunnel on this side
    if (along > 90 && sto.length() < 48) tunIn = true;
  }
  for (const a of AXES) {
    if (inTunnel && a !== inTunnel) continue;
    sax.set(a[0], a[1], a[2]).applyQuaternion(ctx.station.quat);
    const lowExit = ctx.planet && !inTunnel && ctx.planet.altitude(sto.copy(sc).addScaledVector(sax, 520)) < ctx.planet.entryAlt + CONFIG.planet.aiMargin;   // that tunnel points down into the atmosphere
    const al = rel.dot(sax), score = (lowExit ? -5 : 0) + fwd.dot(sax) - sto.copy(rel).addScaledVector(sax, -al).length() / 120 + (inTunnel ? 10 : 0);   // pointing that way, and not far off its axis
    if (score > best) { best = score; out.centre.copy(sc); out.axis.copy(sax); found = true; }
  }
  out.radial = !(hubMax < 100 || tunIn);       // outside the walls (between the tunnels): just get away from the middle
  return found;
}
