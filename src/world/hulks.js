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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { part, dreadnought, ring, containers, carrier } from './hulkDesigns.js';

const H = CONFIG.hulks;
const rnd = (a, b) => a + Math.random() * (b - a);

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
  // Exposed ribs (20 m apart so you can fly between them) joined by long rails
  for (let i = 0; i < 6; i++) {
    const z = -10 - i * 20;
    P.push(part(0, 11, z, 28, 2, 2.5, 0), part(0, -11, z, 28, 2, 2.5, 0), part(-14, 0, z, 2, 24, 2.5, 2), part(14, 0, z, 2, 24, 2.5, 0));
  }
  P.push(part(0, -11, -60, 3, 3, 110, 1), part(-12, 11, -60, 2, 2, 110, 1), part(12, 11, -60, 2, 2, 110, 1));
  // Bow stump and a torn-off plate drifting beside it
  P.push(part(0, 0, -132, 24, 18, 36, 0, 0, 0.15, 0), part(12, 7, -168, 18, 2, 24, 3, 0.1, 0.2, 0.5));
  return { parts: P, length: 330 };
}

function truss() {
  const P = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) P.push(part(sx * 16, sy * 16, 0, 4, 4, 300, 1));
  for (let i = 0; i < 10; i++) { // square frames you can fly through the middle of
    const z = -135 + i * 30;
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

// Builds one hulk: merged visual geometry + collision parts (all in hulk space).
function buildHulk(design, scale) {
  const geos = [];
  const parts = [];
  let boundR = 0;
  const e = new THREE.Euler(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  const samples = []; // points inside every box (centre + corners), used to check wrecks do not overlap when placed
  const corner = new THREE.Vector3();
  for (const p of design.parts) {
    pos.set(p.x * scale, p.y * scale, p.z * scale);
    q.setFromEuler(e.set(p.rx, p.ry, p.rz));
    m.compose(pos, q, one);
    const w = p.w * scale, h = p.h * scale, d = p.d * scale;
    let g;
    if (p.cyl) { g = new THREE.CylinderGeometry(w * 0.5, w * 0.62, d, 10); g.rotateX(Math.PI / 2); }
    else g = new THREE.BoxGeometry(w, h, d);
    g.applyMatrix4(m);
    col.copy(TONES[p.tone]).offsetHSL(rnd(-0.01, 0.01), 0, rnd(-0.04, 0.04));
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.deleteAttribute('uv');
    geos.push(g);
    // Collision box: the same box (cylinders collide as a slightly smaller box).
    const k = p.cyl ? 0.85 : 1;
    const half = new THREE.Vector3(w * 0.5 * k, h * 0.5 * k, d * 0.5);
    parts.push({ half, rot: q.clone(), inv: m.clone().invert() });
    samples.push(pos.clone());
    for (let k = 0; k < 8; k++) samples.push(corner.set(k & 1 ? half.x : -half.x, k & 2 ? half.y : -half.y, k & 4 ? half.z : -half.z).multiplyScalar(0.95).applyQuaternion(q).add(pos).clone());
    boundR = Math.max(boundR, pos.length() + half.length());
  }
  const geometry = mergeGeometries(geos);
  geometry.computeBoundingSphere();
  return { geometry, parts, boundR, samples };
}

// Is a point (in a wreck's own space) inside any of its boxes, or within `margin` of one?
const _cl = new THREE.Vector3(), _ps = new THREE.Vector3();
function nearParts(h, lp, margin) {
  for (const p of h.parts) {
    _ps.copy(lp).applyMatrix4(p.inv);
    _cl.set(Math.max(-p.half.x, Math.min(p.half.x, _ps.x)), Math.max(-p.half.y, Math.min(p.half.y, _ps.y)), Math.max(-p.half.z, Math.min(p.half.z, _ps.z)));
    if (_cl.distanceToSquared(_ps) < margin * margin || _cl.equals(_ps)) return true;
  }
  return false;
}

export function createHulks(scene) {
  const field = H.fieldSize, half = field / 2;
  const wrap = (v) => ((((v + half) % field) + field) % field) - half;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x11151d });

  const hulks = [];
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
    const sc = design.scale ? rnd(design.scale[0], design.scale[1]) : rnd(H.scaleMin, H.scaleMax);
    const built = buildHulk(design, sc);
    return { scale: sc, center: center.clone(), quat: quat.clone(), invQuat: quat.clone().invert(), parts: built.parts, boundR: built.boundR, samples: built.samples, geometry: built.geometry };
  }
  function add(h) {
    h.mesh = new THREE.Mesh(h.geometry, mat);
    h.mesh.quaternion.copy(h.quat);
    scene.add(h.mesh);
    hulks.push(h);
  }
  const bag = []; // shuffled bag of designs so every kind turns up
  const nextDesign = () => {
    if (!bag.length) bag.push(...DESIGNS.map((_, i) => i).sort(() => Math.random() - 0.5));
    return DESIGNS[bag.pop()]();
  };
  const randQuat = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.6, 0.6), rnd(0, 6.28), rnd(-0.6, 0.6)));
  const startClear = (h) => h.center.length() > h.boundR + 300; // keep the player's start free
  const placeOk = (h) => startClear(h) && hulks.every((o) => !tooClose(h, o, H.laneClearance));

  // 1) Fixed spots near the start so there is something to fly at straight away (the original three designs).
  const fixed = [[-420, 40, -650], [520, -80, -1050], [60, -300, -1500]];
  for (let i = 0; i < Math.min(fixed.length, H.count); i++) add(make(DESIGNS[i](), new THREE.Vector3(...fixed[i]), randQuat()));
  // 2) Loose wrecks scattered around.
  for (let i = fixed.length; i < H.count; i++) {
    for (let t = 0; t < 40; t++) {
      const h = make(nextDesign(), new THREE.Vector3(rnd(-half, half), rnd(-half, half), rnd(-half, half)), randQuat());
      if (placeOk(h)) { add(h); break; }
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
      if (placeOk(h)) { add(h); placed++; }
    }
  }

  const c = new THREE.Vector3(), lp = new THREE.Vector3(), ls = new THREE.Vector3(), le = new THREE.Vector3(),
    ps = new THREE.Vector3(), pe = new THREE.Vector3(), pd = new THREE.Vector3(), nl = new THREE.Vector3(), cl = new THREE.Vector3(), dd = new THREE.Vector3();
  const nearCopy = (h, point, out) => out.set(point.x + wrap(h.center.x - point.x), point.y + wrap(h.center.y - point.y), point.z + wrap(h.center.z - point.z));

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
      out.depth = best; out.damageScale = H.damageScale;
      return true;
    },
    // Line a -> b against all the boxes (slab test). Returns 0..1 of first contact or -1.
    segmentHit(a, b, normalOut) {
      let best = -1;
      for (const h of hulks) {
        nearCopy(h, a, c);
        // quick reject: is the segment anywhere near this wreck?
        dd.subVectors(b, a);
        const len2 = dd.lengthSq();
        if (len2 < 1e-9) return best;
        lp.copy(c).sub(a);
        const u0 = Math.max(0, Math.min(1, lp.dot(dd) / len2));
        cl.copy(dd).multiplyScalar(u0).sub(lp);
        if (cl.lengthSq() > h.boundR * h.boundR) continue;
        ls.copy(a).sub(c).applyQuaternion(h.invQuat);
        le.copy(b).sub(c).applyQuaternion(h.invQuat);
        for (const p of h.parts) {
          ps.copy(ls).applyMatrix4(p.inv);
          pe.copy(le).applyMatrix4(p.inv);
          pd.subVectors(pe, ps);
          let tmin = 0, tmax = 1, axis = -1, sgn = 0, ok = true;
          for (let k = 0; k < 3; k++) {
            const s = k === 0 ? ps.x : k === 1 ? ps.y : ps.z, d = k === 0 ? pd.x : k === 1 ? pd.y : pd.z;
            const hf = k === 0 ? p.half.x : k === 1 ? p.half.y : p.half.z;
            if (Math.abs(d) < 1e-9) { if (Math.abs(s) > hf) { ok = false; break; } continue; }
            let t1 = (-hf - s) / d, t2 = (hf - s) / d;
            if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
            if (t1 > tmin) { tmin = t1; axis = k; sgn = d > 0 ? -1 : 1; }
            if (t2 < tmax) tmax = t2;
            if (tmin > tmax) { ok = false; break; }
          }
          if (!ok) continue;
          if (best < 0 || tmin < best) {
            best = tmin;
            if (normalOut) {
              nl.set(0, 0, 0);
              if (axis === 0) nl.x = sgn; else if (axis === 1) nl.y = sgn; else if (axis === 2) nl.z = sgn; else nl.copy(pd).normalize().negate();
              normalOut.copy(nl).applyQuaternion(p.rot).applyQuaternion(h.quat);
            }
          }
        }
      }
      return best;
    },
  };

  return {
    solid,
    update(dt, ctx) {
      const s = ctx.ship.position;
      for (const h of hulks) nearCopy(h, s, h.mesh.position);
    },
  };
}
