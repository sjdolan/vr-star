// ---------------------------------------------------------------------------
// hulks.js - big derelict starship wrecks to skim past and hide behind.
//
// Seven original designs, each built from simple boxes and cylinders:
//   FRIGATE  broken warship: exposed ribs, a breach you can fly into, engine block, bow stump
//   TRUSS    a cruiser's bare skeleton: four long beams and square frames you can fly through
//   HANGAR   a hollow carrier section: a long tube with breaches and a door at the back
//   plus DREADNOUGHT, RING, CONTAINERS and CARRIER (see hulkDesigns.js)
// They sit in a few tight clusters (lanes to thread, cover to hide behind) with loose wrecks
// in between, and open space for dogfighting.
// Every box is BOTH what you see and what you can hit (compound collision that
// fits the shape, so gaps and trenches are really open). Each wreck is one merged
// mesh = one draw call. They repeat in a wrapping field like the asteroids.
//
// Provides the same "solid" interface as sphereField.js (segmentHit / blocked / contact)
// plus hulks.cover(point) for the AI.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { metalTexture, projectUV } from '../ship/textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { part, dreadnought, ring, containers, carrier } from './hulkDesigns.js';
import { station, drumStation, hubRing, spaceport, panelFrame } from './stationDesign.js';
import { stationCentre, nearCarrier } from './keepout.js';
import { hulkSegments } from './solidKernels.js';
import { rand } from './random.js';

const H = CONFIG.hulks;
const rnd = (a, b) => a + rand() * (b - a);

// --- Designs: lists of parts. Each part: box centre (x,y,z), size (w,h,d), optional rotation (rx,ry,rz), tone ---
// Tones: 0 hull grey, 1 dark, 2 rust, 3 pale plating. cyl=true draws a cylinder (engine nozzle) but still collides as a box.

function frigate() {
  const P = [];
  // Aft hull: top and bottom plates, a left wall, a right wall with a big breach, and a deck inside.
  P.push(part(0, 11, 60, 30, 2, 100, 0), part(0, -11, 60, 30, 2, 100, 1), part(-15, 0, 60, 2, 22, 100, 0));
  P.push(part(15, 0, 22, 2, 22, 28, 2), part(15, 0, 98, 2, 22, 28, 0));
  P.push(part(0, -4, 60, 20, 1.5, 70, 3));
  // Engine block with three nozzles
  P.push(part(0, 0, 122, 34, 26, 24, 1));
  for (const x of [-10, 0, 10]) P.push(part(x, 0, 142, 9, 9, 16, 2, 0, 0, 0, true));
  // Bridge tower and fins
  P.push(part(0, 21, 80, 10, 14, 20, 3), part(0, 30, 82, 15, 3, 17, 0));
  P.push(part(-26, 0, 108, 16, 2, 26, 1, 0, 0, 0.3), part(25, 2, 112, 14, 2, 22, 1, 0, 0, -0.25));
  // Exposed ribs (34 m apart so you can fly between them) joined by long rails
  for (let i = 0; i < 5; i++) {
    const z = -10 - i * 34;
    P.push(part(0, 11, z, 28, 2, 2.5, 0), part(0, -11, z, 28, 2, 2.5, 0), part(-14, 0, z, 2, 24, 2.5, 2), part(14, 0, z, 2, 24, 2.5, 0));
  }
  P.push(part(0, -11, -78, 3, 3, 150, 1), part(-12, 11, -78, 2, 2, 150, 1), part(12, 11, -78, 2, 2, 150, 1));
  // Bow stump and a torn-off plate drifting beside it
  P.push(part(0, 0, -132, 24, 18, 36, 0, 0, 0.15, 0), part(12, 7, -168, 18, 2, 24, 3, 0.1, 0.2, 0.5));
  return { parts: P, length: 330 };
}

function truss() {
  const P = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) P.push(part(sx * 16, sy * 16, 0, 4, 4, 300, 1));
  for (let i = 0; i < 7; i++) { // square frames you can fly through the middle of
    const z = -144 + i * 48;
    P.push(part(0, 16, z, 36, 3, 3, 0), part(0, -16, z, 36, 3, 3, 0), part(16, 0, z, 3, 28, 3, 2), part(-16, 0, z, 3, 28, 3, 0));
  }
  for (let i = 0; i < 4; i++) P.push(part(16, 0, -105 + i * 60, 2, 2, 41, 2, 0.75, 0, 0), part(-16, 0, -75 + i * 60, 2, 2, 41, 2, -0.75, 0, 0)); // diagonal braces (in the side walls, so the middle stays open)
  P.push(part(0, 0, 178, 50, 40, 50, 3)); // surviving armoured stern
  for (const x of [-26, 26]) P.push(part(x, 0, 215, 14, 14, 30, 1, 0, 0, 0, true));
  P.push(part(0, 23, -60, 10, 6, 10, 0), part(0, 25, -76, 2, 2, 22, 1, 0.08, 0, 0)); // turret and barrel
  P.push(part(34, 20, -210, 30, 12, 24, 2, 0.3, 0.5, 0.2)); // torn off chunk of plating
  return { parts: P, length: 330 };
}

function hangar() {
  const P = [];
  P.push(part(0, -25, 0, 70, 4, 160, 1));                                  // floor
  P.push(part(0, 25, -50, 70, 4, 60, 0), part(0, 25, 60, 70, 4, 40, 0));   // roof with a 60 m breach
  P.push(part(-35, 0, 0, 4, 50, 160, 0));                                  // left wall
  P.push(part(35, 10, -45, 4, 30, 70, 2), part(35, -15, 50, 4, 20, 60, 0)); // right wall, ragged
  for (const z of [-60, 0, 60]) // open frames inside
    P.push(part(0, 22, z, 66, 2.5, 2.5, 3), part(0, -22, z, 66, 2.5, 2.5, 3), part(32, 0, z, 2.5, 44, 2.5, 3), part(-32, 0, z, 2.5, 44, 2.5, 3));
  P.push(part(-24, 0, 85, 22, 50, 4, 1), part(24, 0, 85, 22, 50, 4, 1), part(0, 18, 85, 26, 14, 4, 1), part(0, -18, 85, 26, 14, 4, 1)); // rear wall with a door opening
  P.push(part(0, -18, 0, 40, 2, 10, 3));                                   // gantry on the floor
  P.push(part(-20, 36, 30, 2, 22, 2, 0), part(14, 40, -20, 2, 30, 2, 2, 0, 0, 0.4)); // snapped masts
  return { parts: P, length: 170 };
}

const DESIGNS = [frigate, truss, hangar, dreadnought, ring, containers, carrier];
const TONES = [0x8a95a8, 0x566074, 0x94664f, 0xb4bfd0].map((c) => new THREE.Color(c));

function paint(g, color) {
  const n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
const GLOW = [0x35e0ff, 0xff9a3a, 0xdfefff].map((c) => new THREE.Color(c));
const WARM = [0xffd890, 0xffb050, 0xffe8b8, 0x9ad0ff].map((c) => new THREE.Color(c));
const GM = new THREE.Matrix4();
// Scatter small details on the faces of one box (in the box's own space, then moved by `m`): plates, vents,
// pipes, masts with nav lights, and rows of lit windows (the windows go into `lights`, drawn unlit).
function greeble(out, lights, m, w, h, d, base, budget) {
  const dims = [w, h, d], area = [h * d, w * d, w * h];
  let made = 0;
  const put = (list, cx, cy, cz, sx, sy, sz, color, geo) => {
    const g = geo || new THREE.BoxGeometry(sx, sy, sz);
    if (!geo) g.translate(cx, cy, cz); else g.translate(cx, cy, cz);
    g.applyMatrix4(m); paint(g, color); list.push(g.index ? g.toNonIndexed() : g); made++;
  };
  for (let a = 0; a < 3; a++) for (const sgn of [-1, 1]) {
    if (area[a] < 28) continue;
    const n = Math.min(16, Math.floor(area[a] / 40) + 1);
    const t1 = (a + 1) % 3, t2 = (a + 2) % 3;
    for (let k = 0; k < n && made < budget; k++) {
      const u = rnd(-0.42, 0.42) * dims[t1], v = rnd(-0.42, 0.42) * dims[t2], r = rand();
      const pos = [0, 0, 0]; pos[t1] = u; pos[t2] = v;
      const place = (th, s1, s2, color, list = out) => {
        s1 = Math.min(s1, dims[t1] * 0.8); s2 = Math.min(s2, dims[t2] * 0.8);
        const size = [0, 0, 0]; size[a] = th; size[t1] = s1; size[t2] = s2;
        const c = pos.slice(); c[a] = sgn * (dims[a] / 2 + th / 2 - 0.02);
        put(list, c[0], c[1], c[2], size[0], size[1], size[2], color);
      };
      if (r < 0.5) place(rnd(0.3, 0.9), rnd(2.5, 8), rnd(2.5, 8), base.clone().offsetHSL(0, 0, rnd(-0.09, 0.07)));
      else if (r < 0.65) { place(0.9, rnd(2, 3.5), rnd(3, 6), new THREE.Color(0x1d242b)); }
      else if (r < 0.76) { // pipe lying on the surface
        const len = rnd(4, 12), rad = rnd(0.4, 0.9), c = pos.slice(); c[a] = sgn * (dims[a] / 2 + rad * 0.8);
        const geo = new THREE.CylinderGeometry(rad, rad, Math.min(len, dims[t1] * 0.8), 8); // along local Y, so turn it to run along t1
        if (t1 === 0) geo.rotateZ(Math.PI / 2); else if (t1 === 2) geo.rotateX(Math.PI / 2);
        put(out, c[0], c[1], c[2], 0, 0, 0, base.clone().offsetHSL(0, 0, -0.1), geo);
      } else if (r < 0.82) { // mast with a nav light
        const len = rnd(3, 8), c = pos.slice(); c[a] = sgn * (dims[a] / 2 + len / 2);
        const geo = new THREE.CylinderGeometry(0.1, 0.14, len, 5);
        if (a === 0) geo.rotateZ(Math.PI / 2); else if (a === 2) geo.rotateX(Math.PI / 2);
        put(out, c[0], c[1], c[2], 0, 0, 0, new THREE.Color(0x6a7280), geo);
        const lc = pos.slice(); lc[a] = sgn * (dims[a] / 2 + len + 0.2);
        put(lights, lc[0], lc[1], lc[2], 0.5, 0.5, 0.5, new THREE.Color(rand() < 0.5 ? 0xff3a2a : 0x3aff6a));
      } else { // a row of windows
        const cnt = 4 + Math.floor(rand() * 6), gap = 1.7, tone = WARM[(rand() * WARM.length) | 0];
        for (let q = 0; q < cnt && made < budget + 8; q++) {
          if (rand() < 0.3) continue;
          const pp = pos.slice(); pp[t1] = u + (q - cnt / 2) * gap; if (Math.abs(pp[t1]) > dims[t1] * 0.46) continue;
          const size = [0, 0, 0]; size[a] = 0.3; size[t1] = 1.4; size[t2] = 0.9;
          pp[a] = sgn * (dims[a] / 2 + 0.06);
          put(lights, pp[0], pp[1], pp[2], size[0], size[1], size[2], tone.clone().multiplyScalar(0.6 + rand() * 0.5));
        }
      }
    }
  }
  return made;
}

// What a hulk is made of, for flying into (all in hulk space): its collision boxes and how far out they reach. Cheap: spots are tried out with it.
export function hulkShape(design, scale) {
  const parts = [];
  let boundR = 0;
  const e = new THREE.Euler(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const samples = []; // points inside every box (centre + corners), used to check wrecks do not overlap when placed
  const corner = new THREE.Vector3();
  for (const p of design.parts) {
    if (p.glow || p.drum) continue;   // (looks only)
    pos.set(p.x * scale, p.y * scale, p.z * scale);
    q.setFromEuler(e.set(p.rx, p.ry, p.rz));
    m.compose(pos, q, one);
    // Collision box: the same box you see (cylinders collide as a slightly smaller box).
    const k = p.cyl ? 0.85 : 1;
    const half = new THREE.Vector3(p.w * scale * 0.5 * k, p.h * scale * 0.5 * k, p.d * scale * 0.5);
    parts.push({ half, rot: q.clone(), inv: m.clone().invert(), c: pos.clone(), r: half.length() });   // (c, r: a sphere round the box, for focus())
    samples.push(pos.clone());
    for (let k = 0; k < 8; k++) samples.push(corner.set(k & 1 ? half.x : -half.x, k & 2 ? half.y : -half.y, k & 4 ? half.z : -half.z).multiplyScalar(0.95).applyQuaternion(q).add(pos).clone());
    boundR = Math.max(boundR, pos.length() + half.length());
  }
  return { parts, boundR, samples };
}

// Many small geometries into one, a few hundred at a time.
function* mergeSteps(list) {
  const some = [];
  for (let i = 0; i < list.length; i += 250) { some.push(mergeGeometries(list.slice(i, i + 250))); yield; }
  return some.length > 1 ? mergeGeometries(some) : some[0];
}

// Cut the ends of a box (along x) at an angle, wider towards its outside: a side of a ring (stationDesign.js mitred()).
function miter(g, { t, out }, half) {
  const p = g.attributes.position, sign = out === '-z' ? -1 : 1;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 + sign * (out === 'y' ? p.getY(i) : p.getZ(i)) * t / half));
}

// What you see of it: merged geometry, and the lit windows and strips. Slow, so only for wrecks that have found their spot (in steps: steps.js).
export function* hulkModel(design, scale) {
  const gmax = design.greeb || H.greebles;   // visual-only detail pieces per wreck (they are not collidable)
  const geos = [];
  const lights = [];
  let greebCount = 0;
  const e = new THREE.Euler(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  for (const p of design.parts) {
    yield;
    pos.set(p.x * scale, p.y * scale, p.z * scale);
    q.setFromEuler(e.set(p.rx, p.ry, p.rz));
    m.compose(pos, q, one);
    const w = p.w * scale, h = p.h * scale, d = p.d * scale;
    let g;
    if (p.glow) { // a lit strip: bright, unlit, and not solid
      g = new THREE.BoxGeometry(w, h, d); g.applyMatrix4(m); paint(g, GLOW[p.glow - 1].clone().multiplyScalar(1.4)); lights.push(g.index ? g.toNonIndexed() : g);
      continue;
    }
    if (p.drum) { // a smooth drum along z (looks only: its collision is made of separate hidden boxes)
      g = new THREE.CylinderGeometry(w * 0.5, w * 0.5, d, p.drum, 1, false); g.rotateX(Math.PI / 2); g.applyMatrix4(m);
      col.copy(TONES[p.tone]); paint(g, col.clone().multiplyScalar(1.5)); geos.push(g.index ? g.toNonIndexed() : g);
      continue;
    }
    if (p.hidden) continue;   // collision only: nothing to draw
    const minDim = Math.min(w, h, d);
    if (p.cyl) { g = new THREE.CylinderGeometry(w * 0.5, w * 0.62, d, 14); g.rotateX(Math.PI / 2); }
    else if (minDim > 5) g = new RoundedBoxGeometry(w, h, d, 1, Math.min(1.2, minDim * 0.05)); // chamfered edges on the big plates
    else g = new THREE.BoxGeometry(w, h, d);
    if (p.miter) miter(g, p.miter, w / 2);
    col.copy(TONES[p.tone]).offsetHSL(rnd(-0.01, 0.01), 0, rnd(-0.04, 0.04));
    g.applyMatrix4(m);
    paint(g, col.clone().multiplyScalar(1.5));
    geos.push(g.index ? g.toNonIndexed() : g);
    if (!p.cyl && !p.bare && greebCount < gmax) greebCount += greeble(geos, lights, m, w, h, d, col.clone().multiplyScalar(1.5), Math.min(gmax - greebCount, design.perPart || 1e9));
  }
  const geometry = yield* mergeSteps(geos);
  yield; projectUV(geometry, 12);
  yield; geometry.computeBoundingSphere();
  const lightGeo = lights.length ? yield* mergeSteps(lights) : null;
  return { geometry, lightGeo };
}

// Is a point (in a wreck's own space) inside any of its boxes, or within `margin` of one?
const _cl = new THREE.Vector3(), _ps = new THREE.Vector3();
function nearParts(h, lp, margin) {
  for (const p of h.parts) {
    if (p.c.distanceToSquared(lp) > (p.r + margin) * (p.r + margin)) continue;
    _ps.copy(lp).applyMatrix4(p.inv);
    _cl.set(Math.max(-p.half.x, Math.min(p.half.x, _ps.x)), Math.max(-p.half.y, Math.min(p.half.y, _ps.y)), Math.max(-p.half.z, Math.min(p.half.z, _ps.z)));
    if (_cl.distanceToSquared(_ps) < margin * margin || _cl.equals(_ps)) return true;
  }
  return false;
}

// What you can hit: the "solid" of a list of things built from boxes (hulkShape), each repeating every `field` metres.
export function boxSolid(hulks, field) {
  const half = field / 2;
  const wrap = (v) => ((((v + half) % field) + field) % field) - half;
  const c = new THREE.Vector3(), lp = new THREE.Vector3(), ls = new THREE.Vector3(), le = new THREE.Vector3(),
    ps = new THREE.Vector3(), pe = new THREE.Vector3(), pd = new THREE.Vector3(), nl = new THREE.Vector3(), cl = new THREE.Vector3(), dd = new THREE.Vector3();
  const nearCopy = (h, point, out) => out.set(point.x + wrap(h.center.x - point.x), point.y + wrap(h.center.y - point.y), point.z + wrap(h.center.z - point.z));

  const seg = hulkSegments(hulks, field);
  const solid = {
    hulks,
    damageScale: H.damageScale,
    // Where the hulk nearest to `point` is (world), and how big: for the AI's cover-seeking.
    cover(point, maxDist, outCentre) {
      let best = null, bd = maxDist;
      for (const h of hulks) {
        nearCopy(h, point, c);
        const d = c.distanceTo(point) - h.boundR * 0.5;
        if (d < bd) { bd = d; best = h; outCentre.copy(c); }
      }
      return best;
    },
    blocked(point, margin = 0) {
      for (const h of hulks) {
        nearCopy(h, point, c);
        if (c.distanceTo(point) > h.boundR + margin) continue;
        lp.copy(point).sub(c).applyQuaternion(h.invQuat);
        if (nearParts(h, lp, margin)) return true;
      }
      return false;
    },
    // Sphere against all the boxes of all the wrecks.
    contact(pos, radius, out) {
      let best = 0;
      for (const h of hulks) {
        nearCopy(h, pos, c);
        if (c.distanceToSquared(pos) > (h.boundR + radius) * (h.boundR + radius)) continue;
        lp.copy(pos).sub(c).applyQuaternion(h.invQuat);
        for (const p of h.parts) {
          if (p.c.distanceToSquared(lp) > (p.r + radius) * (p.r + radius)) continue;   // (a carrier has 500 boxes)
          ps.copy(lp).applyMatrix4(p.inv);
          cl.set(Math.max(-p.half.x, Math.min(p.half.x, ps.x)), Math.max(-p.half.y, Math.min(p.half.y, ps.y)), Math.max(-p.half.z, Math.min(p.half.z, ps.z)));
          dd.copy(ps).sub(cl);
          const d2 = dd.lengthSq();
          if (d2 >= radius * radius) continue;
          let depth;
          if (d2 > 1e-8) { const d = Math.sqrt(d2); depth = radius - d; nl.copy(dd).divideScalar(d); }
          else { // centre is inside the box: push out through the nearest face
            const px = p.half.x - Math.abs(ps.x), py = p.half.y - Math.abs(ps.y), pz = p.half.z - Math.abs(ps.z);
            nl.set(0, 0, 0);
            if (px <= py && px <= pz) { nl.x = Math.sign(ps.x) || 1; depth = radius + px; }
            else if (py <= pz) { nl.y = Math.sign(ps.y) || 1; depth = radius + py; }
            else { nl.z = Math.sign(ps.z) || 1; depth = radius + pz; }
          }
          if (depth > best) {
            best = depth;
            out.normal.copy(nl).applyQuaternion(p.rot).applyQuaternion(h.quat);
          }
        }
      }
      if (best <= 0) return false;
      out.depth = best; out.damageScale = H.damageScale; out.kind = 'wreck';
      return true;
    },
    focus: seg.focus,
    segmentHit: seg.segmentHit,
    positions: () => hulks.flatMap((h) => h.center.toArray()),   // (for wrecks that move: carriers.js sets solid.dynamic)
    // the data the AI's avoid worker needs to rebuild this solid on another core (avoidWorker.js)
    snapshot: () => ({ type: 'hulk', field, items: hulks.map((h) => ({ center: h.center.toArray(), quat: h.quat.toArray(), boundR: h.boundR,
      parts: h.parts.map((pt) => ({ half: pt.half.toArray(), rot: pt.rot.toArray(), inv: pt.inv.toArray(), c: pt.c.toArray(), r: pt.r })) })) }),
  };
  return solid;
}

// (in steps: world.js runs them all at once, or a few every frame)
export function* hulkSteps(scene) {
  const field = H.fieldSize, half = field / 2;
  const wrap = (v) => ((((v + half) % field) + field) % field) - half;
  const mat = new THREE.MeshLambertMaterial({ map: metalTexture('ship'), vertexColors: true, emissive: 0x20283a });
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

  const hulks = [];
  const tmpF = new THREE.Vector3();
  const tmp = new THREE.Vector3(), tw = new THREE.Vector3();
  const nearC = (h, point, out) => out.set(point.x + wrap(h.center.x - point.x), point.y + wrap(h.center.y - point.y), point.z + wrap(h.center.z - point.z));

  // Do two wrecks (the candidate `a` and the placed `b`) come closer than `gap` metres? Checks sample points inside each against the other's boxes.
  function tooClose(a, b, gap) {
    nearC(b, a.center, tmp); // where b is, nearest to a
    const reach = a.boundR + b.boundR + gap;
    if (tmp.distanceToSquared(a.center) > reach * reach) return false;
    const bc = tmp.clone();
    for (const sm of a.samples) {
      tw.copy(sm).applyQuaternion(a.quat).add(a.center).sub(bc).applyQuaternion(b.invQuat);
      if (nearParts(b, tw, gap)) return true;
    }
    for (const sm of b.samples) {
      tw.copy(sm).applyQuaternion(b.quat).add(bc).sub(a.center).applyQuaternion(a.invQuat);
      if (nearParts(a, tw, gap)) return true;
    }
    return false;
  }

  // Build one wreck of `design` at `center` / `quat`. Returns it (not yet added) so the caller can test the spot first.
  function make(design, center, quat) {
    const sc = (design.scale ? rnd(design.scale[0], design.scale[1]) : rnd(H.scaleMin, H.scaleMax)) * H.sizeFactor;
    const built = hulkShape(design, sc);
    return { scale: sc, center: center.clone(), quat: quat.clone(), invQuat: quat.clone().invert(), parts: built.parts, boundR: built.boundR, samples: built.samples, design, hollow: design.hollow !== false };
  }
  function* add(h) {
    const { geometry, lightGeo } = yield* hulkModel(h.design, h.scale); h.design = null;
    h.mesh = new THREE.Mesh(geometry, mat);
    h.mesh.quaternion.copy(h.quat);
    if (lightGeo) h.mesh.add(new THREE.Mesh(lightGeo, lightMat));
    scene.add(h.mesh);
    hulks.push(h);
  }
  const bag = []; // shuffled bag of designs so every kind turns up
  const nextDesign = () => {
    if (!bag.length) { for (const i of DESIGNS.keys()) bag.splice(Math.floor(rand() * (bag.length + 1)), 0, i); }
    return DESIGNS[bag.pop()]();
  };
  const randQuat = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.6, 0.6), rnd(0, 6.28), rnd(-0.6, 0.6)));
  const startClear = (h) => h.center.length() > h.boundR + 300; // keep the player's start free
  const placeOk = (h) => startClear(h) && !nearCarrier(h.center, h.boundR, field) && hulks.every((o) => !tooClose(h, o, H.laneClearance));

  // 1) Fixed spots near the start so there is something to fly at straight away (the original three designs).
  const fixed = CONFIG.world.carriers ? [] : [[-420, 40, -650], [520, -80, -1050], [60, -300, -1500]];   // (the carriers are there already)
  // The station: the centre piece (it repeats with the field, so one is always within ~1.5 km). Which one depends on the map.
  const kind = CONFIG.station.kind;
  if (kind === 'tunnels') yield* add(make(station(), stationCentre.clone(), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0.35, 0.08))));
  else if (kind === 'cylinder') yield* add(make(drumStation(), stationCentre.clone(), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, 0.9, 0.12))));
  else if (kind === 'hub') { const q = new THREE.Quaternion(); if (CONFIG.planet.mega) q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tmp.set(...CONFIG.planet.mega.towardStar).normalize()); yield* add(make(hubRing(), stationCentre.clone(), q)); }   // (its axis along the tube)
  else if (kind === 'port') yield* add(make(spaceport(), stationCentre.clone(), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.4, 0))));
  else if (kind === 'frame') yield* add(make(panelFrame(), stationCentre.clone(), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, 0.35, 0.1))));
  for (let i = 0; i < Math.min(fixed.length, H.count); i++) yield* add(make(DESIGNS[i](), new THREE.Vector3(...fixed[i]), randQuat()));
  // 2) Loose wrecks scattered around.
  for (let i = fixed.length; i < H.count; i++) {
    for (let t = 0; t < 40; t++) {
      const h = make(nextDesign(), new THREE.Vector3(rnd(-half, half), rnd(-half, half), rnd(-half, half)), randQuat());
      yield;
      if (placeOk(h)) { yield* add(h); break; }
    }
  }
  // 3) Clusters: several wrecks lined up roughly alike, with lanes between them (at least laneClearance wide).
  for (let ci = 0; ci < H.clusters; ci++) {
    const cc = new THREE.Vector3();
    do { cc.set(rnd(-half, half), rnd(-half, half), rnd(-half, half)); } while (cc.length() < H.clusterMinFromStart);
    const base = randQuat();
    const want = Math.round(rnd(H.perClusterMin, H.perClusterMax));
    let placed = 0;
    for (let t = 0; t < 60 && placed < want; t++) {
      const off = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(H.clusterRadius);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(-0.3, 0.3))).premultiply(base);
      const h = make(nextDesign(), cc.clone().add(off), q);
      yield;
      if (placeOk(h)) { yield* add(h); placed++; }
    }
  }

  const solid = boxSolid(hulks, field);

  // Warm work-lights for the station: one point light that follows you when you are near the station (so the tunnels are not black).
  const stationHulk = kind === 'tunnels' ? hulks[0] : null;
  // (only on a map with the tunnel station: even switched down to 0, a light costs every lit pixel on screen some work)
  const glowLight = stationHulk ? new THREE.PointLight(0xffa860, 0, 260, 1.4) : null;
  if (glowLight) scene.add(glowLight);
  return {
    solid,
    update(dt, ctx) {
      const s = ctx.ship.position;
      for (const h of hulks) nearC(h, s, h.mesh.position);
      if (stationHulk) {
        const d = stationHulk.mesh.position.distanceTo(s), k = Math.max(0, Math.min(1, (stationHulk.boundR * 1.05 - d) / 120));
        glowLight.intensity = k * H.station.lightIntensity;
        glowLight.position.copy(s).addScaledVector(tmpF.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion), 40);
      }
    },
  };
}
