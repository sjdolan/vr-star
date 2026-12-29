// ---------------------------------------------------------------------------
// lanes.js - fixed routes for the AI pilots round, through and into the carriers (world/carriers.js).
//
// The pilots' normal obstacle avoidance is made for rocks: it steers round what is just ahead, and a 2 km hull with a hole in it only
// ever looks like a wall. So for a carrier a pilot is given a LANE:
//   go      round the hulls to a gathering point well outside the opening (shortest way over a net of points round both carriers)
//   line    onto the middle line of the opening. Too far off it near the door: back out to the gathering point, and try again
//   in      down the middle, avoidance off
//   out     (tunnel) clear of the far end: done     dock (bay) taken in: fighter.js hides the ship, repairs it and launches it again
//   launch  straight out of the bay
//   run     (strike) at a part of the enemy carrier, along a clear line slanting down to it     off   over it and away: done
//
//   startStrike(ctx, f, carrier, part)         one attack run on a part (carrierBattle.js) -> a lane, or null
//   startLane(ctx, f, kind, carrier, radius)   kind 'tunnel' | 'bay' -> a lane, or null: no way, or somebody is using them all
//   stepLane(ctx, L, f, dt)                    fills L.to (fly there), L.speed, L.free (avoidance off) -> null | 'done' | 'dock' | 'failed'
//   launchLane(L)                              the way out of the bay it docked in
// One AI ship at a time in each tunnel and each bay. Tuning: CONFIG.ai.lanes.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const nets = new WeakMap();   // ctx.carriers -> the net of points round them (worked out once)
const v = new THREE.Vector3(), d = new THREE.Vector3();

// Does the straight line a-b pass through the box?
function crosses(a, b, box) {
  let t0 = 0, t1 = 1;
  for (const k of ['x', 'y', 'z']) {
    const s = b[k] - a[k];
    if (Math.abs(s) < 1e-6) { if (a[k] < box.min[k] || a[k] > box.max[k]) return false; continue; }
    let u = (box.min[k] - a[k]) / s, w = (box.max[k] - a[k]) / s; if (u > w) [u, w] = [w, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, w); if (t0 > t1) return false;
  }
  return true;
}
const tooLow = (ctx, p) => !!ctx.planet && ctx.planet.altitude(p) < ctx.planet.entryAlt + CONFIG.planet.aiMargin;

function netOf(ctx) {
  const list = ctx.carriers.list;
  let net = nets.get(ctx.carriers); if (net && net.at.every((p, i) => p.distanceTo(list[i].center) < 60)) return net;   // (the carriers move: a fresh one now and then)
  const N = CONFIG.ai.lanes, walls = [], points = [];
  for (const h of list) {
    if (!h.box) { h.mesh.updateMatrixWorld(true); h.box = new THREE.Box3().setFromObject(h.mesh).translate(v.copy(h.center).negate()); }
    const hull = h.box.clone().translate(h.center), far = hull.clone().expandByScalar(N.berth), mid = far.getCenter(new THREE.Vector3());
    h.hull = hull; walls.push(hull.clone().expandByScalar(N.berth * 0.6));
    // the corners of a box round the carrier, and the middles of its edges
    for (const x of [far.min.x, mid.x, far.max.x]) for (const y of [far.min.y, mid.y, far.max.y]) for (const z of [far.min.z, mid.z, far.max.z]) {
      if ((x === mid.x) + (y === mid.y) + (z === mid.z) > 1) continue;
      const p = new THREE.Vector3(x, y, z); if (!tooLow(ctx, p)) points.push(p);
    }
  }
  const clear = (a, b) => walls.every((w) => !crosses(a, b, w)), n = points.length, links = points.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (clear(points[i], points[j])) { const m = points[i].distanceTo(points[j]); links[i].push([j, m]); links[j].push([i, m]); }
  net = { walls, points, links, clear, at: list.map((h) => h.center.clone()) }; nets.set(ctx.carriers, net); return net;
}

// The shortest way from a to b round the hulls: { path: [points, b last], length }, or null.
export function wayRound(ctx, from, b) {
  const { walls, points, links, clear } = netOf(ctx), path = []; let a = from, head = 0;
  // close to a hull (inside its box): first straight out through the nearest side
  for (const w of walls) if (w.containsPoint(a)) {
    let best = Infinity, out = null;
    for (const k of ['x', 'y', 'z']) for (const s of ['min', 'max']) { const m = Math.abs(w[s][k] - a[k]); if (m < best) { const p = a.clone(); p[k] = w[s][k] + (s === 'max' ? 30 : -30); if (!tooLow(ctx, p)) { best = m; out = p; } } }
    if (!out) return null;
    path.push(out); head = a.distanceTo(out); a = out; break;
  }
  if (clear(a, b)) return { path: [...path, b.clone()], length: head + a.distanceTo(b) };
  const n = points.length, cost = points.map((p) => (clear(a, p) ? a.distanceTo(p) : Infinity)), back = new Int16Array(n).fill(-1), shut = new Uint8Array(n);
  let end = -1, total = Infinity;
  for (;;) {
    let i = -1; for (let k = 0; k < n; k++) if (!shut[k] && cost[k] < (i < 0 ? total : cost[i])) i = k;
    if (i < 0) break;
    shut[i] = 1;
    const last = cost[i] + points[i].distanceTo(b); if (last < total && clear(points[i], b)) { total = last; end = i; }
    for (const [j, m] of links[i]) if (cost[i] + m < cost[j]) { cost[j] = cost[i] + m; back[j] = i; }
  }
  if (end < 0) return null;
  const via = []; for (let i = end; i >= 0; i = back[i]) via.unshift(points[i].clone());
  return { path: [...path, ...via, b.clone()], length: head + total };
}

// The openings of a carrier: its two tunnel mouths, or its bays. door = the middle of the opening, dir = the way in, half = half its width (the narrow way).
function openings(h, kind) {
  const world = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(h.quat).add(h.center), way = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(h.quat);
  if (kind === 'tunnel') { const [a, b] = h.tunnel; return [0, 1].map((i) => ({ key: 'tunnel', door: world(0, 0, i ? b : a), dir: way(0, 0, i ? -1 : 1), half: 45, deep: b - a })); }
  return h.bays.map((y, i) => ({ key: 'bay' + i, bay: y, door: world(y.s * y.x, y.y, y.z), dir: way(-y.s, 0, 0), half: Math.min(y.h, y.len) / 2, deep: y.depth })).filter((o) => !o.bay.dead);   // (dead: shot to pieces)
}

export function startLane(ctx, f, kind, carrier, radius) {
  const h = ctx.carriers && ctx.carriers.list[carrier]; if (!h) return null;
  const N = CONFIG.ai.lanes; netOf(ctx);
  let best = null;
  for (const o of openings(h, kind)) {
    if (ctx.fighters.all.some((s) => s !== f && s.active && s.lane && s.lane.carrier === carrier && s.lane.key === o.key)) continue;
    // gather on the middle line, clear of everything that sticks out round the opening
    const gather = o.door.clone(); let m = N.gather;
    do gather.copy(o.door).addScaledVector(o.dir, -m); while (h.hull.distanceToPoint(gather) < N.berth && (m += 40) < 2000);
    const way = wayRound(ctx, f.position, gather);
    if (way && (!best || way.length < best.length)) best = { ...o, kind, carrier, fit: o.half - radius - N.spare, gather, from: m, path: way.path, length: way.length };
  }
  return best && Object.assign(best, { net: netOf(ctx), at: h.center.clone(), phase: 'go', step: 0, tries: 0, time: 0, to: best.path[0].clone(), speed: Infinity, free: false, off: 0 });
}
// A lane out of a bay of its own carrier that nobody is using, for a ship fresh from the hangar (world/carrierBattle.js): null = all busy, false = this ship is too big for a bay.
export function homeLane(ctx, f, carrier) {
  if (f.radius > 10) return false;
  const h = ctx.carriers.list[carrier], free = openings(h, 'bay').filter((o) => !ctx.fighters.all.some((s) => s !== f && s.active && s.lane && s.lane.carrier === carrier && s.lane.key === o.key));
  if (!free.length) return null;
  const o = free[0].key === 'bay0' && Math.random() < 0.6 ? free[0] : free[Math.floor(Math.random() * free.length)];   // (mostly the main deck, that faces the enemy)
  return { ...o, kind: 'bay', carrier, fit: o.half, gather: o.door.clone(), from: 0, path: [o.door.clone()], at: h.center.clone(), step: 0, tries: 0, time: 0, to: o.door.clone(), speed: Infinity, free: false, off: 0 };
}
// A ship that has chased somebody into a tunnel: out by the end it is heading for. null = it is not in one.
export function exitLane(ctx, f) {
  for (const [carrier, h] of ctx.carriers.list.entries()) {
    v.copy(f.position).sub(h.center).applyQuaternion(h.invQuat); if (v.z < h.tunnel[0] || v.z > h.tunnel[1] || Math.abs(v.x) > 130 || Math.abs(v.y) > (Math.abs(v.z) < 130 ? 90 : 45) || (Math.abs(v.x) > 45 && Math.abs(v.z) > 130)) continue;
    const o = openings(h, 'tunnel').sort((a, b) => b.dir.dot(f.velocity) - a.dir.dot(f.velocity))[0];
    return { ...o, key: 'exit', kind: 'exit', carrier, fit: o.half, gather: o.door.clone(), from: 0, path: [o.door.clone()], at: h.center.clone(), phase: 'in', step: 0, tries: 0, time: 0, to: o.door.clone(), speed: Infinity, free: true, off: 0 };
  }
  return null;
}
// One run at a part of the enemy carrier: from a point well clear of the hull, along a line that nothing is in the way of, and away over it.
export function startStrike(ctx, f, carrier, part) {
  const N = CONFIG.ai.lanes, h = ctx.carriers.list[carrier], p = part.position, n = part.normal, net = netOf(ctx), free = (a, b) => ctx.solids.segmentHit(a, b, null) < 0;
  for (let k = 0; k < 30; k++) {   // (mostly at 45 degrees; if that is blocked, any way there is)
    const t = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5); t.addScaledVector(n, -t.dot(n)).normalize();
    const steep = k < 6 ? 0.8 : 0.35 + Math.random() * 1.1, way = n.clone().multiplyScalar(Math.sin(steep)).addScaledVector(t, Math.cos(steep)).normalize(), side = new THREE.Vector3().crossVectors(way, n).normalize();
    let m = N.strike.from; const gather = p.clone().addScaledVector(way, m); while (h.hull.distanceToPoint(gather) < 60 && (m += 40) < 1400) gather.copy(p).addScaledVector(way, m);
    if (tooLow(ctx, gather)) continue;
    const near = p.clone().addScaledVector(way, N.strike.off * 0.8), away = new THREE.Vector3();
    if (![-22, 0, 22].every((s) => free(d.copy(gather).addScaledVector(side, s), v.copy(near).addScaledVector(side, s))) || ![[0.85, -0.53, 0], [0.85, 0.1, 0.53], [0.85, 0.1, -0.53], [0.4, -0.9, 0], [0.4, 0, 0.9], [0.4, 0, -0.9]].some(([a, b, c]) => free(near, away.copy(p).addScaledVector(n, a * 480).addScaledVector(t, b * 480).addScaledVector(side, c * 480)))) continue;
    const path = wayRound(ctx, f.position, gather); if (!path) continue;
    return { kind: 'strike', key: 'strike', carrier, part, mark: part, door: p.clone(), dir: way.negate(), away, gather, path: path.path, net, at: h.center.clone(), phase: 'go', step: 0, tries: 0, time: 0, to: path.path[0].clone(), speed: Infinity, free: false, off: 0 };
  }
  return null;
}
export function launchLane(L) { L.phase = 'launch'; L.time = 0; }

export function stepLane(ctx, L, f, dt) {
  const N = CONFIG.ai.lanes, p = f.position;
  L.time += dt; L.free = false;
  const c = ctx.carriers.list[L.carrier].center;
  if (!c.equals(L.at)) {   // the carrier has moved: the whole lane with it
    d.copy(c).sub(L.at); L.at.copy(c); for (const x of [L.door, L.gather, ...(L.away ? [L.away] : []), ...L.path]) x.add(d);
    const net = netOf(ctx); if (L.phase === 'go' && L.net && L.net !== net) { L.net = net; const way = wayRound(ctx, p, L.gather); if (way) { L.path = way.path; L.step = 0; } }
  }
  if (L.time > N.maxTime) return 'failed';
  if (L.bay && L.bay.dead && L.phase !== 'launch') return 'failed';
  if (L.kind === 'strike' && L.phase !== 'go' && L.phase !== 'line') {
    if (L.phase === 'run') { L.to.copy(L.door); L.speed = N.strike.speed; L.free = true; if (p.distanceTo(L.door) < N.strike.off || L.part.dead) { L.phase = 'off'; L.left = 4; } return null; }
    L.to.copy(L.away); L.speed = Infinity; return p.distanceTo(L.away) < 120 || (L.left -= dt) < 0 ? 'done' : null;
  }
  if (L.kind === 'strike' && L.part.dead) return 'done';
  if (L.phase === 'go') {
    const at = L.path[L.step], last = L.step === L.path.length - 1, m = p.distanceTo(at);
    if (m < (last ? N.near : N.near * 1.5)) { if (last) L.phase = 'line'; else L.step++; }
    L.to.copy(L.path[L.step]); L.speed = last && m < 350 ? N.lineSpeed : Infinity;
    if (L.phase === 'go') return null;
    if (L.kind === 'strike') { L.phase = 'run'; return null; }
  }
  const along = d.copy(p).sub(L.door).dot(L.dir);                              // metres past the door (negative: still outside)
  L.off = v.copy(d).addScaledVector(L.dir, -along).length();                   // metres off the middle line
  if (L.phase === 'launch') {
    L.to.copy(L.door).addScaledVector(L.dir, Math.min(along, 0) - 120); L.speed = N.lineSpeed; L.free = along > -60;
    return along < -N.clear ? 'done' : null;
  }
  // close in on the middle line while moving along it
  L.to.copy(L.door).addScaledVector(L.dir, along + Math.min(250, Math.max(60, L.off * 1.3)));
  L.speed = L.kind === 'bay' && along > -220 ? N.baySpeed : N.lineSpeed;
  if (L.phase === 'line') {
    const room = L.fit + Math.max(0, -along) * N.funnel;
    L.free = L.off < room && along > -L.from;
    if (along > -200 && L.off > room) {                                        // it will not make the opening
      if (++L.tries >= N.tries) return L.kind === 'bay' && L.off < 200 ? 'dock' : 'failed';
      L.phase = 'go'; L.path = [L.gather.clone()]; L.step = 0; L.to.copy(L.gather); L.free = false; return null;
    }
    if (along > 0) L.phase = 'in';
    return null;
  }
  L.free = true;
  if (L.kind === 'bay') return along > Math.min(L.deep * 0.4, 45) ? 'dock' : null;
  return along > L.deep + N.clear ? 'done' : null;
}
