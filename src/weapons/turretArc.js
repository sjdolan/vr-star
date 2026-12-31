// ---------------------------------------------------------------------------
// turretArc.js - the edge of what a turret can reach (turrets.js turretAllows): worked out once per turret, then used for two things.
//   arcOf(t)              { t, points, segments }: the outline of the arc, as directions in ship space
//   nearestAllowed(t, d)  where the gun should point when you point somewhere it cannot reach: the closest direction that it can,
//                         so the barrels slide along the edge of the arc instead of stopping dead
//   createArcEdge()       the glowing line you see along that edge in the gunner's seat, with a red haze on the side you cannot reach
// The outline is found on a grid of triangles laid over the turret's sky (the middle = straight out of the hull); every triangle with
// one corner inside the arc and one outside gives a short piece of the line, and its ends are then moved exactly onto the edge.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { turretAllows, dirOf } from './turrets.js';

const DEG = Math.PI / 180, STEP = 3, REACH = 129;   // degrees: the grid, and how far from straight out it goes
const mid = new THREE.Vector3();

// The last direction the turret reaches on the way from a (inside its arc) to b (outside).
function edgeBetween(t, a, b, out, rounds = 8) {
  const lo = out.copy(a), hi = b.clone();
  for (let i = 0; i < rounds; i++) { mid.copy(lo).add(hi).normalize(); if (turretAllows(t, mid)) lo.copy(mid); else hi.copy(mid); }
  return out;
}

export function arcOf(t) {
  if (t.arc) return t.arc;
  const N = REACH / STEP, W = 2 * N + 1, dirs = [], ok = [];
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = (i - N) * STEP, y = (j - N) * STEP, d = dirOf(t, Math.atan2(x, y), (90 - Math.hypot(x, y)) * DEG, new THREE.Vector3());
    dirs.push(d); ok.push(Math.hypot(x, y) < 180 && turretAllows(t, d));
  }
  const segments = [], points = [];
  const triangle = (a, b, c) => {
    const n = ok[a] + ok[b] + ok[c]; if (n === 0 || n === 3) return;
    const odd = [a, b, c].find((k) => ok[k] === (n === 1)), rest = [a, b, c].filter((k) => k !== odd);   // the corner that differs from the other two
    const [p, q] = rest.map((k) => edgeBetween(t, dirs[ok[odd] ? odd : k], dirs[ok[odd] ? k : odd], new THREE.Vector3()));
    if (p.distanceToSquared(q) < 1e-8) return;
    segments.push({ a: p, b: q, out: (ok[odd] ? dirs[rest[0]].clone().add(dirs[rest[1]]).normalize() : dirs[odd]) });   // out: a direction on the side it cannot reach
    points.push(p, q);
  };
  for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) { const k = j * W + i; triangle(k, k + 1, k + W); triangle(k + 1, k + W + 1, k + W); }
  return (t.arc = { t, points, segments });
}

const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), trial = new THREE.Vector3(), best = new THREE.Vector3(), near = new THREE.Vector3(), from = new THREE.Vector3();
// Feel around from p (inside the arc) for spots closer to d, in steps from `step` degrees down, so the gun glides along the edge.
function slide(t, p, d, step) {
  let c = p.dot(d);
  for (; step > 0.05; step /= 2) {
    e1.crossVectors(p, Math.abs(p.y) < 0.9 ? from.set(0, 1, 0) : from.set(1, 0, 0)).normalize(); e2.crossVectors(p, e1);
    from.copy(p);
    for (let k = 0; k < 8; k++) {
      trial.copy(from).addScaledVector(e1, Math.cos(k * Math.PI / 4) * step * DEG).addScaledVector(e2, Math.sin(k * Math.PI / 4) * step * DEG).normalize();
      const n = trial.dot(d);
      if (n > c && turretAllows(t, trial)) { c = n; p.copy(trial); }
    }
  }
  return Math.acos(Math.min(1, c)) / DEG;
}
// out: the last answer goes in, the new one comes out. Deep in a blind spot two edges can be about as near: it only crosses over to
// another one when that is KEEP degrees nearer, so a shaky hand does not throw the gun from side to side.
const KEEP = 5;
export function nearestAllowed(t, d, out) {
  if (turretAllows(t, d)) return out.copy(d);
  const { points } = arcOf(t);
  if (!points.length) return out.copy(t.aim);
  let bd = -2;
  for (const p of points) { const c = p.dot(d); if (c > bd) { bd = c; best.copy(p); } }
  const off = slide(t, best, d, 1.5);
  if (out.lengthSq() > 0.5 && turretAllows(t, out) && slide(t, near.copy(out), d, 6) < off + KEEP) return out.copy(near);
  return out.copy(best);
}

export function createArcEdge(parent) {
  const E = CONFIG.turrets.edge, R = E.distance, line = new THREE.Color(E.color), haze = new THREE.Color(E.haze);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: E.rest, side: THREE.DoubleSide, forceSinglePass: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  let mesh = null, shown = null;
  const n = new THREE.Vector3(), p = new THREE.Vector3();
  function build(t) {
    const pos = [], col = [];
    const quad = (a, b, w0, w1, c, a0, a1) => {   // a strip along a-b, from w0 to w1 degrees out from the edge
      const at = (d, w, al) => { p.copy(d).addScaledVector(n, Math.tan(w * DEG)).normalize().multiplyScalar(R); pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b, al); };
      at(a, w0, a0); at(b, w0, a0); at(b, w1, a1); at(a, w0, a0); at(b, w1, a1); at(a, w1, a1);
    };
    for (const s of arcOf(t).segments) {
      n.crossVectors(s.a, s.b).normalize(); if (n.dot(s.out) < 0) n.negate();
      quad(s.a, s.b, 0, E.lineDeg, line, 1, 1); quad(s.a, s.b, E.lineDeg, E.hazeDeg, haze, 0.45, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    return g;
  }
  return {
    show(t, eye) {
      if (!mesh) { mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.name = 'arcEdge'; mesh.renderOrder = 900; mesh.frustumCulled = false; mesh.userData.noInk = true; parent.add(mesh); }
      if (shown !== t) { mesh.geometry.dispose(); mesh.geometry = build(t); shown = t; }
      mesh.position.copy(eye); mesh.visible = true;
    },
    hide() { if (mesh) mesh.visible = false; },
    // brighter while you push against it
    update(dt, pushing) { mat.opacity += ((pushing ? 1 : E.rest) - mat.opacity) * Math.min(1, dt * 10); },
  };
}
