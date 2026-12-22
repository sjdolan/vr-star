// ---------------------------------------------------------------------------
// solidKernels.js - the segment tests of the holed rocks (arches) and the wrecks, as plain code over plain lists,
// so the same tests run in the game (arches.js / hulks.js) and in the AI's avoid worker (avoidWorker.js).
//   archSegments(list, field)  list items: { pos, world: [offsets], sr, bound, radii }  (Vector3s; radii: one per sphere, or leave it out = all sr)
//   hulkSegments(hulks, field) items: { center, quat, invQuat, boundR, parts: [{ half, rot, inv (Matrix4), c, r }] }
// Each returns { focus(centre, R), segmentHit(a, b, normalOut) } with the solids.js meaning.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export function archSegments(list, field) {
  const half = field / 2;
  const wrap = (v) => ((((v + half) % field) + field) % field) - half;
  const near = (r, p, out) => out.set(p.x + wrap(r.pos.x - p.x), p.y + wrap(r.pos.y - p.y), p.z + wrap(r.pos.z - p.z));
  const c = new THREE.Vector3(), d = new THREE.Vector3(), s = new THREE.Vector3(), rel = new THREE.Vector3(), cc0 = new THREE.Vector3();
  const focusList = []; let focusN = -1;
  // focus(): only the arches that reach into a ball (see solids.js) for segmentHit, until focus(null).
  function focus(centre, R) {
    focusN = -1;
    if (!centre) return;
    let n = 0;
    for (const r of list) {
      const reach = R + r.bound;
      if (reach >= half) return;
      near(r, centre, c);
      if (c.distanceToSquared(centre) <= reach * reach) focusList[n++] = r;
    }
    focusN = n;
  }
  function segmentHit(a, b, normalOut) {
    d.subVectors(b, a);
    const len2 = d.lengthSq();
    if (len2 < 1e-9) return -1;
    let best = -1;
    const n = focusN >= 0 ? focusN : list.length;
    for (let j = 0; j < n; j++) {
      const r = focusN >= 0 ? focusList[j] : list[j];
      near(r, a, c);
      rel.copy(c).sub(a);
      const u0 = Math.max(0, Math.min(1, rel.dot(d) / len2));
      s.copy(d).multiplyScalar(u0).sub(rel);
      if (s.lengthSq() > r.bound * r.bound) continue;
      const rw = r.world, rr = r.radii;
      for (let k = 0; k < rw.length; k++) {
        const cc = cc0.copy(rel).add(rw[k]); // sphere centre relative to a (reused vector: no garbage per test)
        const sr = rr ? rr[k] : r.sr, B = cc.dot(d) / len2, C = (cc.lengthSq() - sr * sr) / len2;
        const disc = B * B - C;
        if (disc < 0) continue;
        const u = C <= 0 ? 0 : B - Math.sqrt(disc);
        if (u < 0 || u > 1) continue;
        if (best < 0 || u < best) {
          best = u;
          if (normalOut) normalOut.copy(d).multiplyScalar(u).sub(cc).normalize();
        }
      }
    }
    return best;
  }
  return { focus, segmentHit };
}

export function hulkSegments(hulks, field) {
  const half = field / 2;
  const wrap = (v) => ((((v + half) % field) + field) % field) - half;
  const nearCopy = (h, point, out) => out.set(point.x + wrap(h.center.x - point.x), point.y + wrap(h.center.y - point.y), point.z + wrap(h.center.z - point.z));
  const c = new THREE.Vector3(), lp = new THREE.Vector3(), ls = new THREE.Vector3(), le = new THREE.Vector3(),
    ps = new THREE.Vector3(), pe = new THREE.Vector3(), pd = new THREE.Vector3(), nl = new THREE.Vector3(), cl = new THREE.Vector3(), dd = new THREE.Vector3();
  const focusList = [], focusParts = []; let focusN = -1;
  // focus(): only the wrecks that reach into a ball (see solids.js) for segmentHit, until focus(null).
  function focus(centre, R) {
    focusN = -1;
    if (!centre) return;
    let n = 0;
    for (const h of hulks) {
      const reach = R + h.boundR;
      if (reach >= half) return;                   // too big for the wrapping field: test everything
      nearCopy(h, centre, c);
      if (c.distanceToSquared(centre) > reach * reach) continue;
      // ...and of that wreck only the boxes that reach into the ball (the station has 120+)
      lp.copy(centre).sub(c).applyQuaternion(h.invQuat);
      const fp = focusParts[n] || (focusParts[n] = []); fp.length = 0;
      for (const pt of h.parts) { const rr = R + pt.r; if (pt.c.distanceToSquared(lp) <= rr * rr) fp.push(pt); }
      if (fp.length) focusList[n++] = h;
    }
    focusN = n;
  }
  // Line a -> b against all the boxes (slab test). Returns 0..1 of first contact or -1.
  function segmentHit(a, b, normalOut) {
    let best = -1;
    const n = focusN >= 0 ? focusN : hulks.length;
    for (let j = 0; j < n; j++) {
      const h = focusN >= 0 ? focusList[j] : hulks[j], hp = focusN >= 0 ? focusParts[j] : h.parts;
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
      for (const p of hp) {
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
  }
  return { focus, segmentHit };
}
