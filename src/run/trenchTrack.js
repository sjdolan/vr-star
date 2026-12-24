// ---------------------------------------------------------------------------
// trenchTrack.js - the place of the REACTOR RUN (trench.js): a trench across a giant fortress station, spiralling in from its rim to the
// tower in the middle. The hull itself (floor, rim) is the map's "planet" (world/megastructures.js, 'fortress'); this adds what stands on it.
//
//   const track = createTrack(center, radius, s, paint)      center, radius = the station's (ctx.planet); s = the mission's script; paint = CONFIG.paints[...]
//   track.length, track.half, track.wall     metres: how long the trench is, half its width, how high its walls are
//   track.at(d, x, y, out)                   a point d metres along the trench, x to the right of its middle, y over the floor
//   track.frame(d) -> { t, n, yaw }          the way it runs there, and the way to the right
//   track.near(pos) -> { d, x, y }           the other way round (d < 0: before the mouth; d > length: in the open bowl round the tower). One shared object
//   track.block(d, x, y, hd, hx, hy, look)   something solid across it (half sizes); track.tower() the reactor tower in the middle;  track.skyline(n) buildings on the hull;  track.post(p, half, high) a gun's tower
//   track.build() -> Group                   draws it all: a handful of meshes;  track.pulse(k) lights the strips (k = 1 on the beat)
//   track.ball = { c, r }                    a solid ball: the shield round the reactor (null = none)
//   track.solid                              the solids.js interface: walls, blocks, floor
// On the walls a red strip marks the floor of the safe band and a blue one its roof, so you can read it out of the corner of your eye.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { metalTexture, projectUV } from '../ship/textures.js';
import { hexOut } from '../world/megastructures.js';

const UP = new THREE.Vector3(0, 1, 0), N = 480;
const rand = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createTrack(center, radius, s, paint) {
  const HW = s.half, TH = s.wallThick, WH = s.wall, r0 = radius * s.from, r1 = s.bowl, turn = s.turn;
  // ---- the spiral: the turn eases out, so that the last stretch points straight at the tower ----
  const px = new Float32Array(N + 1), pz = new Float32Array(N + 1), tx = new Float32Array(N + 1), tz = new Float32Array(N + 1), len = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const u = i / N, r = r0 + (r1 - r0) * u, a = turn * (1 - (1 - u) ** 2);
    px[i] = center.x + Math.sin(a) * r; pz[i] = center.z + Math.cos(a) * r;
    const da = 2 * turn * (1 - u), dr = r1 - r0, x = Math.sin(a) * dr + Math.cos(a) * r * da, z = Math.cos(a) * dr - Math.sin(a) * r * da, l = Math.hypot(x, z);
    tx[i] = x / l; tz[i] = z / l;
    if (i) len[i] = len[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
  }
  const length = len[N], Y0 = center.y;
  const spot = (d) => {   // -> [index, share of the step to the next one]
    if (d <= 0) return [0, 0]; if (d >= length) return [N, 0];
    let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= d) lo = m; else hi = m; }
    return [lo, (d - len[lo]) / (len[hi] - len[lo])];
  };
  const F = { t: new THREE.Vector3(), n: new THREE.Vector3(), yaw: 0 };
  function frame(d) {
    const [i, k] = spot(d), j = Math.min(N, i + 1);
    F.t.set(tx[i] + (tx[j] - tx[i]) * k, 0, tz[i] + (tz[j] - tz[i]) * k).normalize(); F.n.set(-F.t.z, 0, F.t.x); F.yaw = Math.atan2(-F.t.x, -F.t.z);
    return F;
  }
  function at(d, x, y, out) {
    const [i, k] = spot(d), j = Math.min(N, i + 1), f = frame(d), over = d < 0 ? d : d > length ? d - length : 0;
    return out.set(px[i] + (px[j] - px[i]) * k + f.n.x * x + f.t.x * over, Y0 + y, pz[i] + (pz[j] - pz[i]) * k + f.n.z * x + f.t.z * over);
  }
  const R = { d: 0, x: 0, y: 0 };
  function near(p) {
    const r = Math.hypot(p.x - center.x, p.z - center.z);
    let i = clamp(Math.round((r0 - r) / (r0 - r1) * N), 0, N), along = 0;
    for (let k = 0; k < 12; k++) {
      along = (p.x - px[i]) * tx[i] + (p.z - pz[i]) * tz[i];
      const [a, k2] = spot(len[i] + along), j = k2 > 0.5 ? a + 1 : a; if (Math.abs(j - i) < 2) break; i = j;   // (next door is near enough: halfway between two it would go to and fro)
    }
    R.d = len[i] + along; R.x = -(p.x - px[i]) * tz[i] + (p.z - pz[i]) * tx[i]; R.y = p.y - Y0;
    return R;
  }

  // ---- what stands in the way ----
  const boxes = [];   // { c, yaw, cos, sin, h: half sizes (across, up, along), bound, look }
  function box(c, yaw, hx, hy, hd, look = 'hull') { boxes.push({ c: c.clone(), yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), h: [hx, hy, hd], bound: Math.hypot(hx, hy, hd), look }); }
  const v = new THREE.Vector3();
  const block = (d, x, y, hd, hx, hy, look) => { const f = frame(d); box(at(d, x, y, v), f.yaw, hx, hy, hd, look); };
  const post = (p, half, high) => box(v.set(p.x, Y0 + high / 2, p.z), Math.PI / 6, half, high / 2, half, 'dark');
  // The tower: two stepped pylons with the reactor hanging between them, and a crown on top. The gap under the crown is wide enough to fly through.
  const lamps = [];   // { c, yaw, h }: lit strips on the buildings, only to look at
  function tower() {
    const f = frame(length), yaw = f.yaw, n = f.n.clone(), t = f.t.clone(), P = (x, y, z) => v.copy(center).addScaledVector(n, x).addScaledVector(t, z).setY(Y0 + y);
    const lamp = (x, y, z, hx, hy, hd) => lamps.push({ c: P(x, y, z).clone(), yaw, h: [hx, hy, hd] });
    for (const m of [-1, 1]) {
      box(P(m * 92, 60, 0), yaw, 48, 60, 74); box(P(m * 80, 165, 0), yaw, 36, 45, 52); box(P(m * 72, 245, 0), yaw, 28, 35, 34, 'dark');   // each step narrower than the last
      box(P(m * 156, 32, 0), yaw, 18, 32, 96, 'dark'); box(P(m * 72, 330, 0), yaw, 5, 50, 5, 'dark');
      for (const z of [-1, 1]) { lamp(m * 92, 112, z * 74.6, 46, 1.6, 0.8); lamp(m * 80, 202, z * 52.6, 34, 1.6, 0.8); lamp(m * 47, 60, z * 74.6, 1.4, 50, 0.8); }
    }
    box(P(0, 172, 0), yaw, 46, 28, 38, 'dark'); box(P(0, 222, 0), yaw, 46, 22, 24); box(P(0, 6, 0), yaw, 140, 6, 120, 'dark');
    for (const z of [-1, 1]) lamp(0, 146, z * 38.6, 42, 1.6, 0.8);
    return { pos: center.clone().setY(Y0 + s.coreAlt) };
  }
  // Buildings on the hull beside the trench: stepped blocks, some with a mast. Clear of the trench, of the way in and of the reactor's yard.
  function skyline(count) {
    const p = new THREE.Vector3();
    for (let i = 0, tries = 0; i < count && tries < count * 40; tries++) {
      const hx = rand(28, 80), hd = rand(28, 80), size = Math.hypot(hx, hd), d = rand(-s.runUp, length - 300), x = (Math.random() < 0.5 ? -1 : 1) * (HW + TH + 60 + size + Math.random() ** 2 * 900);
      at(d, x, 0, p); const X = p.x - center.x, Z = p.z - center.z;
      if (hexOut(X, Z, radius) > -size - 60 || Math.hypot(X, Z) < s.bowl + 250 + size || boxes.some((b) => Math.hypot(b.c.x - p.x, b.c.z - p.z) < b.bound + size + 20)) continue;
      let hit = false; for (let e = -s.runUp; e < length && !hit; e += 40) { at(e, 0, 0, q); hit = Math.hypot(q.x - p.x, q.z - p.z) < HW + TH + 45 + size; } if (hit) continue;   // (the trench bends: another stretch of it may pass here)
      const yaw = Math.round(rand(0, 5)) * Math.PI / 3, h1 = rand(14, 45), h2 = rand(15, 60), k = rand(0.45, 0.75), up = (y, hy, sc, look) => box(v.copy(p).setY(Y0 + y), yaw, hx * sc, hy, hd * sc, look);
      up(h1, h1, 1, 'hull'); up(h1 * 2 + h2, h2, k, i % 3 ? 'dark' : 'hull');
      if (i % 4 === 0) box(v.copy(p).setY(Y0 + (h1 + h2) * 2 + 35), yaw, 4, 35, 4, 'dark');
      lamps.push({ c: p.clone().setY(Y0 + h1 * 2 + h2 * 1.6), yaw, h: [hx * k + 0.6, 1.5, hd * k + 0.6] }); i++;
    }
  }

  // ---- solid ----
  const local = (b, p, o) => { const x = p.x - b.c.x, z = p.z - b.c.z; return o.set(x * b.cos - z * b.sin, p.y - b.c.y, x * b.sin + z * b.cos); };
  const world = (b, o) => { const x = o.x, z = o.z; return o.set(x * b.cos + z * b.sin, o.y, -x * b.sin + z * b.cos); };
  const la = new THREE.Vector3(), lb = new THREE.Vector3(), q = new THREE.Vector3(), inWall = (p) => { if (p.y - Y0 > WH || p.y < Y0) return 0; const g = near(p); return g.d > 0 && g.d < length && Math.abs(g.x) > HW && Math.abs(g.x) < HW + TH ? Math.sign(g.x) : 0; };
  function segmentHit(a, b, normalOut) {
    let best = -1; const set = (u, f) => { if (u >= 0 && u <= 1 && (best < 0 || u < best)) { best = u; if (normalOut) f(normalOut); } };
    if (a.y > Y0 && b.y <= Y0) { const u = (a.y - Y0) / (a.y - b.y); q.copy(a).lerp(b, u); if (hexOut(q.x - center.x, q.z - center.z, radius) < 0) set(u, (o) => o.set(0, 1, 0)); }
    const L = a.distanceTo(b);
    if (Math.min(a.y, b.y) - Y0 < WH && !inWall(a)) {   // (the walls bend, so walk along the line)
      const n = Math.min(160, Math.ceil(L / 9));
      for (let i = 1; i <= n; i++) {
        if (!inWall(q.copy(a).lerp(b, i / n))) continue;
        let lo = (i - 1) / n, hi = i / n; for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (inWall(q.copy(a).lerp(b, m))) hi = m; else lo = m; }
        q.copy(a).lerp(b, hi); const g = near(q), top = WH - g.y < 2 && a.y > b.y, side = -Math.sign(g.x) * (Math.abs(g.x) > HW + TH / 2 ? -1 : 1), f = frame(g.d);
        set(hi, (o) => (top ? o.set(0, 1, 0) : o.copy(f.n).multiplyScalar(side))); break;
      }
    }
    for (const x of boxes) {
      if (Math.min(a.distanceTo(x.c), b.distanceTo(x.c)) > x.bound + L) continue;
      local(x, a, la); local(x, b, lb).sub(la);
      let t0 = 0, t1 = 1, ax = -1, ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        const o = la.getComponent(k), d = lb.getComponent(k), h = x.h[k];
        if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) ok = false; continue; }
        const u0 = (-Math.sign(d) * h - o) / d, u1 = (Math.sign(d) * h - o) / d;
        if (u0 > t0) { t0 = u0; ax = k; } t1 = Math.min(t1, u1); if (t0 > t1) ok = false;
      }
      if (ok && ax >= 0) { const sg = -Math.sign(lb.getComponent(ax)); set(t0, (o) => { o.set(0, 0, 0).setComponent(ax, sg); world(x, o); }); }
    }
    return best;
  }
  const inBox = (x, p, m) => { local(x, p, la); return Math.abs(la.x) < x.h[0] + m && Math.abs(la.y) < x.h[1] + m && Math.abs(la.z) < x.h[2] + m; };
  function blocked(p, m = 0) {
    if (p.y - Y0 < m && hexOut(p.x - center.x, p.z - center.z, radius) < m) return true;
    if (p.y - Y0 < WH + m) { const g = near(p), k = Math.abs(g.x); if (g.d > -m && g.d < length + m && k > HW - m && k < HW + TH + m) return true; }
    return boxes.some((x) => inBox(x, p, m));
  }
  function contact(p, r, out) {
    let best = 0;
    const take = (depth, x, y, z) => { if (depth > best) { best = depth; out.normal.set(x, y, z); } };
    if (p.y - Y0 < WH + r) {
      const g = near(p), k = Math.abs(g.x), sg = Math.sign(g.x) || 1;
      if (g.d > 0 && g.d < length && k > HW - r && k < HW + TH + r) {   // against the wall's cross-section, a box HW..HW+TH wide and WH high
        const dx = k - clamp(k, HW, HW + TH), dy = g.y - Math.min(g.y, WH), e = Math.hypot(dx, dy), f = frame(g.d);
        if (e > 1e-6) take(r - e, f.n.x * sg * dx / e, dy / e, f.n.z * sg * dx / e);
        else { const i = k - HW, o = HW + TH - k, t = WH - g.y; if (t < i && t < o) take(r + t, 0, 1, 0); else if (i < o) take(r + i, -f.n.x * sg, 0, -f.n.z * sg); else take(r + o, f.n.x * sg, 0, f.n.z * sg); }
      }
    }
    for (const x of boxes) {
      if (p.distanceToSquared(x.c) > (x.bound + r) ** 2) continue;
      local(x, p, la); lb.set(clamp(la.x, -x.h[0], x.h[0]), clamp(la.y, -x.h[1], x.h[1]), clamp(la.z, -x.h[2], x.h[2])); q.copy(la).sub(lb);
      const e = q.length(); if (e >= r) continue;
      if (e > 1e-6) { world(x, q.divideScalar(e)); take(r - e, q.x, q.y, q.z); continue; }
      let ax = 0, m = 1e9; for (let k = 0; k < 3; k++) { const w = x.h[k] - Math.abs(la.getComponent(k)); if (w < m) { m = w; ax = k; } }
      q.set(0, 0, 0).setComponent(ax, Math.sign(la.getComponent(ax)) || 1); world(x, q); take(r + m, q.x, q.y, q.z);
    }
    if (best <= 0) return false;
    out.depth = best; out.damageScale = s.crashDamage; out.kind = 'station';
    return true;
  }

  // ---- drawing ----
  const strips = [];
  function strip(points, w, up) {   // a ribbon along the trench: points = (index) -> [x, y] in the cross-section, w = its width there
    const pos = [], ix = [], a = new THREE.Vector3();
    for (let i = 0; i <= N; i += 2) {
      const [x, y] = points(i), d = len[i];
      at(d, up ? x : x - w / 2, up ? y - w / 2 : y, a); pos.push(a.x, a.y, a.z); at(d, up ? x : x + w / 2, up ? y + w / 2 : y, a); pos.push(a.x, a.y, a.z);
      const k = pos.length / 3 - 4; if (i) ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); return g;
  }
  function walls() {   // both walls, each corner of the cross-section its own flat face
    const prof = [[HW, 0], [HW, WH - 16], [HW + 9, WH], [HW + TH - 6, WH], [HW + TH, WH - 10], [HW + TH + 24, 0]], pos = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
    for (const sg of [-1, 1]) for (let i = 0; i < N; i += 2) for (let k = 0; k + 1 < prof.length; k++) {
      const [x0, y0] = prof[k], [x1, y1] = prof[k + 1];
      at(len[i], sg * x0, y0, a); at(len[i + 2], sg * x0, y0, b); at(len[i], sg * x1, y1, c); at(len[i + 2], sg * x1, y1, d);
      for (const p of sg > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]) pos.push(p.x, p.y, p.z);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  }
  const m4 = new THREE.Matrix4(), e = new THREE.Euler(), quat = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
  const brick = (c, yaw, hx, hy, hd) => { const g = new THREE.BoxGeometry(hx * 2, hy * 2, hd * 2).toNonIndexed(); g.deleteAttribute('uv'); return g.applyMatrix4(m4.compose(c, quat.setFromEuler(e.set(0, yaw, 0)), ONE)); };
  function build() {
    const G = new THREE.Group(), hull = [walls()], dark = [], edge = [];
    // plating: ribs up the inside of the walls, and boxes along their feet and tops
    for (let d = 20; d < length - 20; d += s.ribEvery) for (const sg of [-1, 1]) {
      const f = frame(d); dark.push(brick(at(d, sg * (HW - 1.5), WH / 2 - 8, v), f.yaw, 2.5, WH / 2 - 8, 4));
      const dd = d + rand(15, s.ribEvery - 15), g = frame(dd), h = rand(3, 9); dark.push(brick(at(dd, sg * (HW - 3), h, v), g.yaw, rand(3, 7), h, rand(6, 18)));
      if (Math.random() < 0.6) { const w = rand(4, 12); hull.push(brick(at(dd, sg * (HW + TH / 2), WH + w / 2, v), g.yaw, rand(4, 9), w, rand(5, 20))); }
    }
    for (const sg of [-1, 1]) for (const d of [4, length - 4]) hull.push(brick(at(d, sg * (HW + TH / 2 + 4), WH / 2 + 5, v), frame(d).yaw, TH / 2 + 10, WH / 2 + 5, 12));   // the ends of the walls
    for (const x of boxes) {
      (x.look === 'dark' ? dark : hull).push(brick(x.c, x.yaw, ...x.h));
      if (x.look !== 'warn') continue;   // a bright frame round the face you fly at
      const [hx, hy, hd] = x.h, f = { n: new THREE.Vector3(x.cos, 0, -x.sin), t: new THREE.Vector3(-x.sin, 0, -x.cos) };
      for (const [cx, cy, wx, wy] of [[0, hy, hx, 1.2], [0, -hy, hx, 1.2], [hx, 0, 1.2, hy], [-hx, 0, 1.2, hy]]) edge.push(brick(v.copy(x.c).addScaledVector(f.n, cx).addScaledVector(f.t, -hd).addScaledVector(UP, cy), x.yaw, wx, wy, 1.4));
    }
    const lit = (color) => { const m = new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false, side: THREE.DoubleSide }); strips.push({ m, c: new THREE.Color(color) }); return m; };
    const add = (list, mat) => { if (!list.length) return; const g = mergeGeometries(list); if (mat.map) projectUV(g, 46); G.add(new THREE.Mesh(g, mat)); };
    const tex = metalTexture('ship');
    add(hull, new THREE.MeshLambertMaterial({ map: tex, color: paint.hull, emissive: paint.emi })); add(dark, new THREE.MeshLambertMaterial({ map: tex, color: paint.dark, emissive: paint.emi }));
    add(edge, lit(0xffc23a)); add(lamps.map((l) => brick(l.c, l.yaw, ...l.h)), lit(paint.stripe));
    const roof = (i) => s.floor + s.window[0] + (s.window[1] - s.window[0]) * (len[i] / length);
    for (const [color, y, w] of [[0xff2a2a, () => s.floor, 2.2], [0x3aa8ff, roof, 2.2]]) add([-1, 1].map((sg) => strip((i) => [sg * (HW - 4.4), y(i)], w, true)), lit(color));
    add([-1, 1].map((sg) => strip(() => [sg * (HW + 14), WH + 0.6], 3, false)), lit(paint.stripe));
    return G;
  }
  const pulse = (k) => { for (const x of strips) x.m.color.copy(x.c).multiplyScalar(0.55 + 0.75 * k); };
  // (snapshot: nobody else flies here, so the AI's worker gets an empty stand-in)
  // the shield's ball, on top of everything else
  const api = { ball: null };
  function hitAll(a, b, n) {
    const u = segmentHit(a, b, n), B = api.ball; if (!B) return u;
    la.copy(b).sub(a); lb.copy(a).sub(B.c); const A = la.lengthSq(), h = la.dot(lb), k = h * h - A * (lb.lengthSq() - B.r * B.r); if (k < 0 || !A) return u;
    const t = (-h - Math.sqrt(k)) / A; if (t < 0 || t > 1 || (u >= 0 && u < t)) return u;
    if (n) n.copy(lb).addScaledVector(la, t).normalize(); return t;
  }
  function touch(p, r, out) {
    const B = api.ball, e = B ? p.distanceTo(B.c) : 1e9; if (!B || e >= B.r + r || e < 1e-6) return contact(p, r, out);
    out.normal.copy(p).sub(B.c).divideScalar(e); out.depth = B.r + r - e; out.damageScale = s.crashDamage; out.kind = 'station'; return true;
  }
  const solid = { damageScale: s.crashDamage, focus() {}, segmentHit: hitAll, blocked, contact: touch, snapshot: () => ({ type: 'arch', field: 1e8, items: [] }) };
  return Object.assign(api, { length, half: HW, wall: WH, at, frame, near, block, post, tower, skyline, build, pulse, solid, boxes });
}
