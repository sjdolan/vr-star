// ---------------------------------------------------------------------------
// shareCorners.js - lets the triangles of a model share their corners.
//
// Our models are glued together from loose triangles: a corner where six of them meet was stored, and worked out by the graphics chip, six times
// over (in VR for both eyes, and again for the ink outline). An index that points every triangle at the first of the identical corners gives exactly
// the same picture for a third to a sixth of the work. Nothing is moved or removed: whoever reads the corners still finds them where they were.
//
//   yield* shareCorners(geo)   a little at a time (loading.js); only if it is worth it, and only once for each geometry
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const LEAST = 90, done = new WeakSet();   // (fewer corners than this: not worth it)

export const indexOf = (of) => new THREE.BufferAttribute(of.every((v) => v < 65535) ? new Uint16Array(of) : new Uint32Array(of), 1);

export function* shareCorners(geo) {
  if (done.has(geo)) return; done.add(geo);
  const all = Object.values(geo.attributes), n = geo.attributes.position ? geo.attributes.position.count : 0;
  if (geo.index || n < LEAST || Object.keys(geo.morphAttributes).length) return;
  if (all.some((a) => a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.count !== n || a.usage !== THREE.StaticDrawUsage)) return;   // (corners that move on their own stay on their own)
  // every number of a corner as raw bits: only truly identical ones are shared
  const parts = all.map((a) => { const k = a.itemSize * a.array.BYTES_PER_ELEMENT, bytes = new Uint8Array(a.array.buffer, a.array.byteOffset, n * k); return k % 4 === 0 && a.array.byteOffset % 4 === 0 ? [new Uint32Array(a.array.buffer, a.array.byteOffset, n * k / 4), k / 4] : [bytes, k]; });
  let size = 16; while (size < n * 2) size *= 2;
  const slot = new Int32Array(size).fill(-1), of = new Uint32Array(n); let left = 0;
  const same = (i, j) => { for (const [a, k] of parts) for (let q = 0; q < k; q++) if (a[i * k + q] !== a[j * k + q]) return false; return true; };
  for (let i = 0; i < n; i++) {
    if (i % 3000 === 2999) yield;
    let h = 0; for (const [a, k] of parts) for (let q = 0; q < k; q++) h = Math.imul(h ^ a[i * k + q], 0x9e3779b1) ^ (h >>> 13);
    h = (h ^ (h >>> 16)) & (size - 1);
    let f; while ((f = slot[h]) >= 0 && !same(f, i)) h = (h + 1) & (size - 1);
    if (f < 0) { f = slot[h] = i; left++; }
    of[i] = f;
  }
  if (left < n * 0.85) geo.setIndex(indexOf(of));
}
