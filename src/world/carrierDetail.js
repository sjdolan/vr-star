// ---------------------------------------------------------------------------
// carrierDetail.js - draws only what you can see of a carrier: from afar its smallest parts are left out, long before they are gone from view.
//
//   const g = bySize(geometry, sizes)   the same shape with its parts in order, the biggest first, and corners shared where they are the same
//                                       (less work for the headset). sizes = [[triangles, size in metres], ...] in the order they were merged
//   drawFrom(g, size)                   draw only the parts at least this big (0 = everything). g may also be a geometry that shares g's corners
//   partSize(geometry, put)             how big a part looks: the middle one of its length, width and height (a long thin bar is as big as it is thick)
// A part is something added to the ship in one go (carrierModels.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export function partSize(geo, [, , , , , , sx = 1, sy = 1, sz = 1] = []) {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const s = geo.boundingBox.getSize(new THREE.Vector3()); return [s.x * Math.abs(sx), s.y * Math.abs(sy), s.z * Math.abs(sz)].sort((a, b) => a - b)[1];
}

export function bySize(geo, sizes) {
  let at = 0; const parts = sizes.map(([n, size]) => { const x = { from: at, n: n * 3, size }; at += n * 3; return x; }).sort((a, b) => b.size - a.size);
  const names = Object.keys(geo.attributes), src = names.map((k) => geo.attributes[k]), count = src[0].count; if (at !== count) throw new Error(`carrierDetail: ${at} corners listed, ${count} there`);
  const wide = src.reduce((n, a) => n + a.itemSize, 0), nums = new Float32Array(count * wide), bits = new Int32Array(nums.buffer), index = new Uint32Array(count), cuts = [];
  let size = 16; while (size < count * 2) size *= 2; const slot = new Int32Array(size).fill(-1); let made = 0, done = 0;
  for (const x of parts) {
    for (let i = x.from; i < x.from + x.n; i++) {
      const o = made * wide; let k = o, h = 0; for (const a of src) for (let j = 0; j < a.itemSize; j++) nums[k++] = Math.fround(a.array[i * a.itemSize + j]) || 0;
      for (let j = 0; j < wide; j++) h = Math.imul(h ^ bits[o + j], 16777619) ^ (h >>> 13); h = (h ^ (h >>> 16)) & (size - 1);
      let f; same: while ((f = slot[h]) >= 0) { let j = 0; while (j < wide && bits[f * wide + j] === bits[o + j]) j++; if (j === wide) break same; h = (h + 1) & (size - 1); }
      if (f < 0) f = slot[h] = made++;
      index[done++] = f;
    }
    cuts.push([x.size, done]);
  }
  const g = new THREE.BufferGeometry(); let off = 0;
  for (const [n, a] of src.entries()) { const w = a.itemSize, out = new Float32Array(made * w); for (let i = 0; i < made; i++) for (let j = 0; j < w; j++) out[i * w + j] = nums[i * wide + off + j]; g.setAttribute(names[n], new THREE.BufferAttribute(out, w)); off += w; }
  g.setIndex(new THREE.BufferAttribute(made < 65536 ? new Uint16Array(index) : index, 1)); g.userData.cuts = cuts; return g;
}

export function drawFrom(g, size, cuts = g.userData.cuts) {
  if (!cuts) return; let lo = 0, hi = cuts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (cuts[m][0] >= size) lo = m + 1; else hi = m; }
  g.setDrawRange(0, lo ? cuts[lo - 1][1] : 0);
}
