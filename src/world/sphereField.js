// ---------------------------------------------------------------------------
// sphereField.js - a wrapping field of solid spheres (asteroids, debris).
//
// The field repeats in every direction, so the nearest copy of each sphere is
// always around whoever is asking. A "solid" provider has this shape, so the
// collision code (world/solids.js) can treat spheres and hulks the same way:
//   segmentHit(a, b, normalOut)  -> 0..1 along the line a->b of the first contact, or -1
//   blocked(point, margin)       -> is this point inside / near a solid?
//   contact(pos, radius, out)    -> deepest overlap of a sphere with a solid (fills out.depth, out.normal), or false
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export function createSphereField(list, fieldSize, damageScale = 1, kind = 'rock') {
  const half = fieldSize / 2;
  const wrap = (v) => ((((v + half) % fieldSize) + fieldSize) % fieldSize) - half;
  const c = new THREE.Vector3(), d = new THREE.Vector3();
  // focus(): the spheres that reach into a ball (see solids.js). Only segmentHit uses it.
  let sub = new Int32Array(0), subN = -1;

  const field = {
    list,
    damageScale,
    // the data the AI's avoid worker needs to rebuild this field on another core (avoidWorker.js);
    // positions(): just the centres, for a field that moves (debris sets field.dynamic = true)
    snapshot: () => ({ type: 'sphere', fieldSize, pos: field.positions(), rad: list.map((r) => r.radius), damageScale, kind }),
    positions(out) {
      const a = out && out.length === list.length * 3 ? out : new Float64Array(list.length * 3);
      for (let i = 0; i < list.length; i++) { const p = list[i].pos; a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.z; }
      return a;
    },
    // The copy of sphere i that is closest to `point`.
    near(i, point, out) {
      const r = list[i];
      return out.set(point.x + wrap(r.pos.x - point.x), point.y + wrap(r.pos.y - point.y), point.z + wrap(r.pos.z - point.z));
    },
    blocked(point, margin = 0) {
      for (let i = 0; i < list.length; i++) {
        field.near(i, point, c);
        const rr = list[i].radius + margin;
        if (c.distanceToSquared(point) < rr * rr) return true;
      }
      return false;
    },
    focus(centre, R) {
      subN = -1;
      if (!centre) return;
      if (sub.length < list.length) sub = new Int32Array(list.length);
      let n = 0;
      for (let i = 0; i < list.length; i++) {
        const reach = R + list[i].radius;
        if (reach >= half) return;                   // too big a ball for the wrapping field: test everything
        field.near(i, centre, c);
        if (c.distanceToSquared(centre) <= reach * reach) sub[n++] = i;
      }
      subN = n;
    },
    segmentHit(a, b, normalOut) {
      d.subVectors(b, a);
      const len2 = d.lengthSq();
      if (len2 < 1e-9) return -1;
      let best = -1;
      const n = subN >= 0 ? subN : list.length;
      for (let j = 0; j < n; j++) {
        const i = subN >= 0 ? sub[j] : j;
        field.near(i, a, c);
        c.sub(a);                                   // centre relative to the start
        const r = list[i].radius;
        if (r <= 0) continue;                       // (a mine that has gone off)
        const u0 = Math.max(0, Math.min(1, c.dot(d) / len2));
        const dx = d.x * u0 - c.x, dy = d.y * u0 - c.y, dz = d.z * u0 - c.z;
        if (dx * dx + dy * dy + dz * dz > r * r) continue; // misses
        const B = c.dot(d) / len2, C = (c.lengthSq() - r * r) / len2;
        const u = C <= 0 ? 0 : B - Math.sqrt(Math.max(0, B * B - C)); // entry point
        if (best < 0 || u < best) {
          best = u;
          if (normalOut) normalOut.copy(d).multiplyScalar(u).sub(c).normalize(); // from the centre out to the hit point
        }
      }
      return best;
    },
    contact(pos, radius, out) {
      let bestDepth = 0;
      for (let i = 0; i < list.length; i++) {
        field.near(i, pos, c);
        const reach = list[i].radius + radius;
        const d2 = c.distanceToSquared(pos);
        if (d2 >= reach * reach) continue;
        const depth = reach - Math.sqrt(d2);
        if (depth > bestDepth) {
          bestDepth = depth;
          out.normal.copy(pos).sub(c);
          if (out.normal.lengthSq() < 1e-6) out.normal.set(0, 1, 0);
          out.normal.normalize();
        }
      }
      if (bestDepth <= 0) return false;
      out.depth = bestDepth; out.damageScale = damageScale; out.kind = kind;
      return true;
    },
  };
  return field;
}
