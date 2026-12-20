// ---------------------------------------------------------------------------
// solids.js - one place to ask "is something solid here?" across everything:
// asteroids, debris and hulks. Lasers, collisions and the Talon's AI all use it.
//   ctx.solids.segmentHit(a, b, normalOut) -> 0..1 first contact on the line a->b, or -1
//   ctx.solids.blocked(point, margin)      -> true if the point is in or near any solid
//   ctx.solids.contact(pos, radius, out)   -> deepest overlap with a solid sphere; fills out.depth,
//                                             out.normal (pointing away from the solid), out.damageScale
//   ctx.solids.focus(centre, radius) ... ctx.solids.unfocus()
//       a speed-up for many segment tests in one small area (the AI's avoidance fans: up to ~1,000 a tick).
//       Between the two calls, segmentHit only looks at solids that reach into that ball, so EVERY segment
//       tested must lie inside it. Same answers as without, much less work (the field holds hundreds of solids).
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export function createSolids(providers) {
  const n = new THREE.Vector3(), o = { depth: 0, normal: new THREE.Vector3(), damageScale: 1 };
  return {
    providers,
    focus(centre, radius) { for (const p of providers) if (p.focus) p.focus(centre, radius); },
    unfocus() { for (const p of providers) if (p.focus) p.focus(null); },
    segmentHit(a, b, normalOut) {
      let best = -1;
      for (const p of providers) {
        const u = p.segmentHit(a, b, normalOut ? n : null);
        if (u >= 0 && (best < 0 || u < best)) { best = u; if (normalOut) normalOut.copy(n); }
      }
      return best;
    },
    blocked(point, margin = 0) {
      for (const p of providers) if (p.blocked(point, margin)) return true;
      return false;
    },
    contact(pos, radius, out) {
      let found = false;
      for (const p of providers) {
        if (p.contact(pos, radius, o) && (!found || o.depth > out.depth)) {
          found = true;
          out.depth = o.depth; out.damageScale = o.damageScale; out.kind = o.kind; out.normal.copy(o.normal);
        }
      }
      return found;
    },
  };
}
