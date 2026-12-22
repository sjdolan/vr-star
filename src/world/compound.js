// ---------------------------------------------------------------------------
// compound.js - solids made of several overlapping spheres (holed rocks, rock tunnels, spires, crystals, gate frames)
// in a wrapping field. List items: { pos, world: [offsets], sr, bound, radii } (Vector3s; radii: one per sphere, or
// leave it out when every sphere is `sr`). Same "solid" interface as sphereField.js, plus snapshot() for the avoid worker.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { archSegments } from './solidKernels.js';

export function createCompound(list, field, damageScale, kind) {
  const half = field / 2;
  const wrap = (v) => ((((v + half) % field) + field) % field) - half;
  const near = (r, p, out) => out.set(p.x + wrap(r.pos.x - p.x), p.y + wrap(r.pos.y - p.y), p.z + wrap(r.pos.z - p.z));
  const c = new THREE.Vector3(), s = new THREE.Vector3();
  const seg = archSegments(list, field);
  return {
    list,
    damageScale,
    near,
    focus: seg.focus,
    segmentHit: seg.segmentHit,
    blocked(point, margin = 0) {
      for (const r of list) {
        near(r, point, c);
        if (c.distanceTo(point) > r.bound + margin) continue;
        for (let k = 0; k < r.world.length; k++) {
          const rr = (r.radii ? r.radii[k] : r.sr) + margin;
          if (s.copy(c).add(r.world[k]).distanceToSquared(point) < rr * rr) return true;
        }
      }
      return false;
    },
    contact(pos, radius, out) {
      let bestDepth = 0;
      for (const r of list) {
        near(r, pos, c);
        if (c.distanceTo(pos) > r.bound + radius) continue;
        for (let k = 0; k < r.world.length; k++) {
          s.copy(c).add(r.world[k]);
          const reach = (r.radii ? r.radii[k] : r.sr) + radius, d2 = s.distanceToSquared(pos);
          if (d2 >= reach * reach) continue;
          const depth = reach - Math.sqrt(d2);
          if (depth > bestDepth) {
            bestDepth = depth;
            out.normal.copy(pos).sub(s);
            if (out.normal.lengthSq() < 1e-6) out.normal.set(0, 1, 0);
            out.normal.normalize();
          }
        }
      }
      if (bestDepth <= 0) return false;
      out.depth = bestDepth; out.damageScale = damageScale; out.kind = kind;
      return true;
    },
    // the data the AI's avoid worker needs to rebuild this solid on another core (avoidWorker.js)
    snapshot: () => ({ type: 'arch', field, items: list.map((r) => ({ pos: r.pos.toArray(), world: r.world.map((w) => w.toArray()), sr: r.sr, radii: r.radii, bound: r.bound })) }),
  };
}
