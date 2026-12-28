// ---------------------------------------------------------------------------
// solidify.js - collision boxes worked out from a model's own shapes, for things too big and too varied to box in by hand (the carriers).
//
//   boxesOf(geo)            boxes ({ min, max }, in the geometry's own space) that fill a shape. It is looked at along its thinnest side, on a
//                           grid of cells about CELL metres wide: each cell is as thick as the shape is at the cell's middle, and
//                           neighbours that are nearly alike become one box. Made for shapes without holes in the way we look.
//   place(boxes, put)       the same boxes as hulk parts (hulkDesigns.js), put = [x, y, z, rx, ry, rz, sx, sy, sz] as in makeBuilder's add()
//   carve(parts, x0, x1, y0, y1, z0, z1)   cuts a room out of the parts that are not turned
//   prune(parts)            drops parts that lie wholly inside another one
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const CELL = 34, SAME = 6, THIN = 7, SMALL = 22;   // SAME: metres two cells may differ and still be one box; thinner / smaller than THIN / SMALL: looks only
const get = [(p, i) => p.getX(i), (p, i) => p.getY(i), (p, i) => p.getZ(i)];

export function boxesOf(geo) {
  geo.computeBoundingBox(); const lo = geo.boundingBox.min.toArray(), hi = geo.boundingBox.max.toArray(), size = lo.map((v, k) => hi[k] - v), order = [0, 1, 2].sort((i, j) => size[i] - size[j]);
  if (size[order[0]] < THIN || size[order[1]] < SMALL / 2 || size[order[2]] < SMALL) return [];
  if (geo.type === 'BoxGeometry') return [{ min: lo, max: hi }];
  const [a, u, v] = order, nu = Math.min(24, Math.ceil(size[u] / CELL)), nv = Math.min(48, Math.ceil(size[v] / CELL)), du = size[u] / nu, dv = size[v] / nv;
  const near = new Float32Array(nu * nv).fill(1e9), far = new Float32Array(nu * nv).fill(-1e9), p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, T = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let t = 0; t < n; t += 3) {
    for (let k = 0; k < 3; k++) { const i = ix ? ix.getX(t + k) : t + k; T[k][0] = get[a](p, i); T[k][1] = (get[u](p, i) - lo[u]) / du - 0.5; T[k][2] = (get[v](p, i) - lo[v]) / dv - 0.5; }
    const [A, B, C] = T, D = (B[1] - A[1]) * (C[2] - A[2]) - (C[1] - A[1]) * (B[2] - A[2]); if (Math.abs(D) < 1e-9) continue;
    const i0 = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]) - 1e-4)), i1 = Math.min(nu - 1, Math.floor(Math.max(A[1], B[1], C[1]) + 1e-4)), j0 = Math.max(0, Math.ceil(Math.min(A[2], B[2], C[2]) - 1e-4)), j1 = Math.min(nv - 1, Math.floor(Math.max(A[2], B[2], C[2]) + 1e-4));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const b = ((i - A[1]) * (C[2] - A[2]) - (C[1] - A[1]) * (j - A[2])) / D, c = ((B[1] - A[1]) * (j - A[2]) - (i - A[1]) * (B[2] - A[2])) / D; if (b < -1e-4 || c < -1e-4 || b + c > 1.0002) continue;
      const h = A[0] + b * (B[0] - A[0]) + c * (C[0] - A[0]), k = i * nv + j; if (h < near[k]) near[k] = h; if (h > far[k]) far[k] = h;
    }
  }
  // rows of like cells along v, then like rows side by side
  const runs = [], out = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv;) {
    const k = i * nv + j; if (far[k] - near[k] < THIN) { j++; continue; }
    let e = j + 1, n0 = near[k], n1 = near[k], f0 = far[k], f1 = far[k], sn = near[k], sf = far[k];
    for (; e < nv; e++) { const q = i * nv + e; if (far[q] - near[q] < THIN || Math.max(n1, near[q]) - Math.min(n0, near[q]) > SAME || Math.max(f1, far[q]) - Math.min(f0, far[q]) > SAME) break; n0 = Math.min(n0, near[q]); n1 = Math.max(n1, near[q]); f0 = Math.min(f0, far[q]); f1 = Math.max(f1, far[q]); sn += near[q]; sf += far[q]; }
    runs.push({ i, w: 1, j, e, near: sn / (e - j), far: sf / (e - j) }); j = e;
  }
  for (const r of runs) { const m = out.find((o) => o.i + o.w === r.i && o.j === r.j && o.e === r.e && Math.abs(o.near - r.near) < SAME / 2 && Math.abs(o.far - r.far) < SAME / 2); if (m) m.w++; else out.push(r); }
  return out.map((r) => { const min = [0, 0, 0], max = [0, 0, 0]; min[a] = r.near; max[a] = r.far; min[u] = lo[u] + r.i * du; max[u] = lo[u] + (r.i + r.w) * du; min[v] = lo[v] + r.j * dv; max[v] = lo[v] + r.e * dv; return { min, max }; });
}

export function place(boxes, [x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1]) {
  const e = new THREE.Euler(rx, ry, rz), c = new THREE.Vector3();
  return boxes.map(({ min, max }) => {
    c.set((min[0] + max[0]) / 2 * sx, (min[1] + max[1]) / 2 * sy, (min[2] + max[2]) / 2 * sz).applyEuler(e);
    return { x: x + c.x, y: y + c.y, z: z + c.z, w: (max[0] - min[0]) * Math.abs(sx), h: (max[1] - min[1]) * Math.abs(sy), d: (max[2] - min[2]) * Math.abs(sz), rx, ry, rz };
  });
}

const AX = [['x', 'w'], ['y', 'h'], ['z', 'd']], turned = (p) => Math.abs(p.rx) + Math.abs(p.ry) + Math.abs(p.rz) > 1e-6;
const span = (p) => AX.map(([c, s]) => [p[c] - p[s] / 2, p[c] + p[s] / 2]);
export function carve(parts, ...room) {
  const R = [[room[0], room[1]], [room[2], room[3]], [room[4], room[5]]], out = [];
  for (const p of parts) {
    const S = span(p); if (turned(p) || S.some(([a, b], k) => b <= R[k][0] || a >= R[k][1])) { out.push(p); continue; }
    for (let k = 0; k < 3; k++) for (const [a, b] of [[S[k][0], R[k][0]], [R[k][1], S[k][1]]]) if (b - a > 2) {   // what sticks out on this side; then go on with the rest
      const q = S.map((s) => s.slice()); q[k] = [a, b]; for (let m = 0; m < k; m++) q[m] = [Math.max(S[m][0], R[m][0]), Math.min(S[m][1], R[m][1])];
      out.push({ ...p, x: (q[0][0] + q[0][1]) / 2, y: (q[1][0] + q[1][1]) / 2, z: (q[2][0] + q[2][1]) / 2, w: q[0][1] - q[0][0], h: q[1][1] - q[1][0], d: q[2][1] - q[2][0] });
    }
  }
  return out;
}
export function prune(parts) {
  const S = parts.map(span), vol = parts.map((p) => p.w * p.h * p.d), c = new THREE.Vector3(), e = new THREE.Euler();
  const holds = (i, j) => {   // does part i (not turned) hold all eight corners of part j?
    e.set(parts[j].rx, parts[j].ry, parts[j].rz);
    for (let k = 0; k < 8; k++) { c.set((k & 1 ? 0.5 : -0.5) * parts[j].w, (k & 2 ? 0.5 : -0.5) * parts[j].h, (k & 4 ? 0.5 : -0.5) * parts[j].d).applyEuler(e); const q = [parts[j].x + c.x, parts[j].y + c.y, parts[j].z + c.z]; if (q.some((v, m) => v < S[i][m][0] - 1 || v > S[i][m][1] + 1)) return false; }
    return true;
  };
  return parts.filter((p, j) => !parts.some((o, i) => i !== j && !turned(o) && (vol[i] > vol[j] || (vol[i] === vol[j] && i < j)) && holds(i, j)));
}
