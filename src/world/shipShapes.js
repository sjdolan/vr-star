// ---------------------------------------------------------------------------
// shipShapes.js - collision shapes for ship-to-ship crashes, in each ship's own space (x right, y up, -z forward).
//   probes: spheres [x, y, z, r] that are tested against the OTHER ship's solid parts
//   boxes:  boxes   [cx, cy, cz, hx, hy, hz] (centre + half sizes) that make a big ship solid; a ship with no boxes is
//           solid by its probe spheres
// The corvette is a compound: hull, wing/sponson slab, bridge tower, engine block (so a fighter can fly
// under the wings or over the deck, but not through the hull). Fighters are a few spheres.
// The corvette's origin is the pilot's eye, high in the bridge tower: the hull's centre line sits ~5 m below it.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const shapes = {
  talon: {
    probes: [[0, 0, -6, 2.4], [0, 0, -1, 3.2], [0, 0, 4, 2.8], [-4.6, 0, 2, 2.2], [4.6, 0, 2, 2.2]],
  },
  kestrel: {
    probes: [[0, 0.2, -3.5, 2.0], [0, 0.2, 1.2, 2.4], [-2.4, 0, 2.5, 1.4], [2.4, 0, 2.5, 1.4]],
  },
  corvette: {
    boxes: [
      [0, -5.2, -2.5, 9.5, 4.2, 22.5],   // main hull
      [0, -2.3, -7.5, 14, 1.2, 14],      // wing / sponson slab
      [0, 0.1, 0.8, 5.4, 4.5, 11.8],     // bridge tower
      [0, -5.1, 19.5, 9, 2.2, 2.6],      // engine block
    ],
    probes: [],
  },
};
// corvette probes: spheres covering its boxes (for corvette-against-corvette)
for (const z of [-21, -13, -5, 3, 11, 18]) shapes.corvette.probes.push([-4.5, -5.2, z, 5.5], [4.5, -5.2, z, 5.5]);
for (const z of [-17, -9, -1]) shapes.corvette.probes.push([-10.5, -2.3, z, 3.5], [10.5, -2.3, z, 3.5]);
shapes.corvette.probes.push([0, 0.5, -6, 5], [0, 0.5, 6, 5]);

for (const s of Object.values(shapes)) {
  s.boxes = s.boxes || null;
  let r = 0;
  for (const [x, y, z, rr] of s.probes) r = Math.max(r, Math.hypot(x, y, z) + rr);
  if (s.boxes) for (const [x, y, z, hx, hy, hz] of s.boxes) r = Math.max(r, Math.hypot(Math.abs(x) + hx, Math.abs(y) + hy, Math.abs(z) + hz));
  s.bound = r;   // everything fits inside this sphere round the origin
}

export function shipShape(cls) { return shapes[cls] || shapes.talon; }

// Deepest overlap between two ships. a/b = { pos, quat, shape }. Fills out.depth, out.normal (pointing from b toward a)
// and out.point (world contact point). Returns false if they do not touch.
const cw = new THREE.Vector3(), loc = new THREE.Vector3(), cl = new THREE.Vector3(), iq = new THREE.Quaternion(), nn = new THREE.Vector3();
function probeAgainst(p, q, probes, other, sign, out) {
  const o = other.shape;
  let found = false;
  for (const [x, y, z, r] of probes) {
    cw.set(x, y, z).applyQuaternion(q).add(p);
    if (cw.distanceToSquared(other.pos) > (o.bound + r) * (o.bound + r)) continue;
    if (o.boxes) {
      iq.copy(other.quat).invert();
      loc.copy(cw).sub(other.pos).applyQuaternion(iq);
      for (const [bx, by, bz, hx, hy, hz] of o.boxes) {
        const dx = loc.x - bx, dy = loc.y - by, dz = loc.z - bz;
        cl.set(Math.max(-hx, Math.min(hx, dx)), Math.max(-hy, Math.min(hy, dy)), Math.max(-hz, Math.min(hz, dz)));
        nn.set(dx - cl.x, dy - cl.y, dz - cl.z);
        let d = nn.length(), depth;
        if (d > 1e-4) { if (d >= r) continue; depth = r - d; nn.divideScalar(d); }
        else {   // centre inside the box: push out along the shallowest side
          const px = hx - Math.abs(dx), py = hy - Math.abs(dy), pz = hz - Math.abs(dz);
          if (px <= py && px <= pz) { nn.set(Math.sign(dx) || 1, 0, 0); depth = px + r; }
          else if (py <= pz) { nn.set(0, Math.sign(dy) || 1, 0); depth = py + r; }
          else { nn.set(0, 0, Math.sign(dz) || 1); depth = pz + r; }
        }
        if (!found || depth > out.depth) {
          found = true; out.depth = depth;
          out.normal.copy(nn).applyQuaternion(other.quat).multiplyScalar(sign);
          out.point.copy(cw).addScaledVector(out.normal, -sign * r);
        }
      }
    } else {
      for (const [x2, y2, z2, r2] of o.probes) {
        loc.set(x2, y2, z2).applyQuaternion(other.quat).add(other.pos);
        nn.copy(cw).sub(loc);
        const d = nn.length();
        if (d >= r + r2) continue;
        const depth = r + r2 - d;
        if (d > 1e-4) nn.divideScalar(d); else nn.set(0, 1, 0);
        if (!found || depth > out.depth) {
          found = true; out.depth = depth;
          out.normal.copy(nn).multiplyScalar(sign);
          out.point.copy(loc).addScaledVector(nn, r2);
        }
      }
    }
  }
  return found;
}
const tmp = { depth: 0, normal: new THREE.Vector3(), point: new THREE.Vector3() };
export function shipContact(a, b, out) {
  const rr = a.shape.bound + b.shape.bound;
  if (a.pos.distanceToSquared(b.pos) > rr * rr) return false;
  let found = probeAgainst(a.pos, a.quat, a.shape.probes, b, 1, out);
  // and the other way round (b's probes against a's solid parts); the normal still points toward a
  if (probeAgainst(b.pos, b.quat, b.shape.probes, a, -1, tmp) && (!found || tmp.depth > out.depth)) {
    found = true; out.depth = tmp.depth; out.normal.copy(tmp.normal); out.point.copy(tmp.point);
  }
  return found;
}
