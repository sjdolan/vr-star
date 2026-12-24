// ---------------------------------------------------------------------------
// syndicateModels.js - the Off-Beat Syndicate's own fighters: fast smugglers' ships bolted together from whatever fell off somebody
// else's. Spaceships first; under the patches they share a look: sharp mismatched hulls, green-lit cockpits, exposed side
// exhausts, barred intakes, one engine always bigger than the others, green fire.
//   SCAT light        a dart with an engine far too big for it, hung off one side
//   SHUFFLE fighter   twin engines that don't match, one wing of overlapping scrap plates, the other sawn off a Sawtooth
//   LOWDOWN bomber    a broad, low tanker with armoured gun pods, a glowing bomb canister underneath
//   HI-HAT gunboat, BACKBEAT corvette, RATTLETRAP destroyers (long / wide), BOOTLEG freighter: see THE BIG SHIPS below
//
// All the painted parts of a ship are ONE mesh with coloured corners and all the lit parts another, so a ship is 2 meshes + turrets.
// accent = the team colour, on wingtips. Builders return { root, body, hullMats, turrets? } like shipModels.js.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeBuilder, plate, rbox as roundBox, cylZ, torusZ as torus, tex } from './shipModels.js';
import { mountTurrets } from './destroyerModels.js';

const PI = Math.PI, ZERO = new THREE.Vector3();
const PAINT = {
  rust: 0xc06a38, maroon: 0x8e3a30, teal: 0x3f9488, steel: 0x8b98a6, dark: 0x453f42, brass: 0xe0a434, brassIn: 0x8a5a20, yellow: 0xf0c21c, cream: 0xf2e6c8,
  white: 0xeef0f4, navy: 0x2a3e7a, violet: 0x8f82e6, bone: 0xe9e2d0, gold: 0xd4a838,   // stolen: Authority, Collective, Choir
};
const NEON = 0x9dff3a, AMBER = 0xffc040, RED = 0xe0283c, INK = 0x18141c;
// kept light for the headset: thin things are plain boxes, rings have few sides
const rbox = (w, h, d, r) => (Math.min(w, h, d) < 0.45 ? new THREE.BoxGeometry(w, h, d) : roundBox(w, h, d, r));
const torusZ = (R, r, rs, ts) => torus(R, r, Math.min(rs, 4), Math.min(ts, 16));
// a round lamp facing +-z, its rings round z so the colours fall in clean bands
const lamp = (r, rings, segs = 14) => new THREE.SphereGeometry(r, segs, rings).rotateX(PI / 2);
const col = (c) => new THREE.Color(c);

function kit(accent) {
  const b = makeBuilder(), lit = [], team = col(accent), m = new THREE.Matrix4(), q = new THREE.Quaternion();
  const add = b.add;
  // a lit part. colour: a number, 'team', or a function (x, y, z) -> number in the part's own space
  const neon = (geo, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = g.attributes.position, c = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {   // one colour per triangle: hard comic bands
      v.set(0, 0, 0); for (let k = 0; k < 3; k++) v.add(new THREE.Vector3().fromBufferAttribute(p, i + k)); v.divideScalar(3);
      const cc = colour === 'team' ? team : col(typeof colour === 'function' ? colour(v.x, v.y, v.z) : colour);
      for (let k = 0; k < 3; k++) cc.toArray(c, (i + k) * 3);
    }
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    lit.push(g);
  };
  const finish = () => {
    const root = new THREE.Group(), body = new THREE.Group(), parts = []; root.add(body);
    for (const key of Object.keys(PAINT)) {
      const mesh = b.build(key, null); if (!mesh) continue;
      const g = mesh.geometry, n = g.attributes.position.count, c = new Float32Array(n * 3), cc = col(PAINT[key]);
      for (let i = 0; i < n; i++) cc.toArray(c, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g);
    }
    const L = (o) => new THREE.MeshLambertMaterial({ map: tex, emissive: 0x24180e, ...o }), hull = L({ vertexColors: true });
    body.add(new THREE.Mesh(mergeGeometries(parts), hull));
    body.add(new THREE.Mesh(mergeGeometries(lit), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide })));
    const M = { hull: L({ color: PAINT.brass }), dark: L({ color: PAINT.dark }) };
    return { root, body, hullMats: [hull, M.hull, M.dark], M };
  };
  return { add, neon, finish };
}

// ---- shapes ----
// A crisp faceted body. stations = [[z, [[x, y], ...]], ...]: at each z the right-hand outline from top centre to bottom centre.
function loft(stations) {
  const pos = [], rings = stations.map(([z, half]) => [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector3(x, y, z)));
  const n = rings[0].length, mid = rings.map((r) => r.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(n));
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), out = new THREE.Vector3();
  const tri = (a, c, d, from) => {   // always facing away from `from`
    ab.subVectors(c, a); ac.subVectors(d, a); if (ab.cross(ac).lengthSq() < 1e-10) return;
    out.copy(a).add(c).add(d).divideScalar(3).sub(from);
    for (const p of ab.dot(out) >= 0 ? [a, c, d] : [a, d, c]) pos.push(p.x, p.y, p.z);
  };
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
    const k = (j + 1) % n, from = mid[i].clone().add(mid[i + 1]).multiplyScalar(0.5);
    tri(rings[i][j], rings[i][k], rings[i + 1][j], from); tri(rings[i][k], rings[i + 1][k], rings[i + 1][j], from);
  }
  for (const [i, o] of [[0, 1], [rings.length - 1, rings.length - 2]]) for (let j = 0; j < n; j++) tri(mid[i], rings[i][j], rings[i][(j + 1) % n], mid[o]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}
// a car-body station: half width w, from y0 up to y1, corners rounded off by c
const car = (z, w, y0, y1, c = 0.3, tuck = 0.8) => [z, [[0, y1], [w - c, y1], [w - c * 0.3, y1 - c * 0.3], [w, y1 - c], [w, y0 + c], [w * tuck, y0], [0, y0]]];
// a smooth turned shape along z. profile = [[radius, z], ...]; inside = seen from within
function turned(profile, segs = 18, inside = false) {
  const pos = [], idx = [], n = profile.length;
  for (const [r, z] of profile) for (let k = 0; k < segs; k++) pos.push(Math.cos(k / segs * 2 * PI) * r, Math.sin(k / segs * 2 * PI) * r, z);
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < segs; k++) {
    const a = i * segs + k, c = i * segs + (k + 1) % segs, d = a + segs, e = c + segs;
    if (inside) idx.push(a, d, c, c, d, e); else idx.push(a, c, d, c, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const pipe = (pts, r, segs = 9, sides = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), segs, r, sides);
const flatShape = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); return s; };

// ---- parts they all share ----
// The engine: a tapered nozzle in a heat-stained ring, blowing green. (x, y, z) = the middle of its mouth, R = radius, L = length forward from there
function nozzle(K, x, y, z, R, L, paint = 'steel') {
  K.add(paint, turned([[R * 0.86, -L], [R * 1.06, -L * 0.72], [R * 1.08, -L * 0.42], [R * 1.0, -R * 0.75]], 16), x, y, z);
  K.add('dark', turned([[R * 1.0, -R * 0.75], [R * 1.02, -R * 0.55], [R * 0.84, 0]], 16), x, y, z); K.add('dark', turned([[R * 0.74, -R * 0.5], [R * 0.84, 0]], 16, true), x, y, z);
  K.add('brass', torusZ(R * 1.06, R * 0.07, 4, 16), x, y, z - R * 0.72);
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * 2 * PI; K.add('steel', new THREE.BoxGeometry(R * 0.3, R * 0.1, R * 0.62).rotateX(0.27).translate(0, R * 0.94, -R * 0.28), x, y, z, 0, 0, a); }
  K.neon(lamp(R * 0.76, 10, 16).scale(1, 1, 0.55).translate(0, 0, -R * 0.14), (a, b, c) => { const d = Math.hypot(a, b) / R; return c < -R * 0.14 ? 0x2c7a1c : d < 0.24 ? 0xf6ffd0 : d < 0.46 ? 0xc8ff4a : d < 0.62 ? NEON : 0x4fb026; }, x, y, z);
}
// a round air intake at the front of an engine
function intake(K, x, y, z, R) { K.add('dark', turned([[R, 0], [R * 0.35, R * 0.6], [0.01, R * 0.35]], 14, true), x, y, z); K.add('dark', torusZ(R * 1.02, R * 0.13, 4, 16), x, y, z); }
// a barred intake facing forward, w wide, h high, centred on (x, y), front at z
function scoop(K, x, y, z, w, h, bars) {
  const sh = (k, y0) => loft([[0, [[0, h * 0.5 * k], [w * 0.5 * k, h * 0.36 * k], [w * 0.4 * k, -h * 0.5 * k], [0, -h * 0.5 * k]]], [y0, [[0, h * 0.5 * k], [w * 0.5 * k, h * 0.36 * k], [w * 0.4 * k, -h * 0.5 * k], [0, -h * 0.5 * k]]]]);
  K.add('steel', sh(1, 0.5), x, y, z); K.add('dark', sh(0.82, 0.3), x, y, z - 0.03);
  for (let i = 0; i < bars; i++) { const t = bars === 1 ? 0 : i / (bars - 1) * 2 - 1; K.add('steel', rbox(w * 0.05, h * 0.78, 0.08), x + t * w * 0.28, y, z - 0.05); }
}
// a faceted cockpit lit green from inside. rows = [[z, half width, height], ...] standing on y = 0
function cockpit(K, x, y, z, rows, frames, paint = 'dark') {
  const half = (w, h) => [[0, h], [w * 0.55, h * 0.88], [w * 0.92, h * 0.45], [w, 0], [0, -0.1]], top = Math.max(...rows.map((r) => r[2]));
  K.neon(loft(rows.map(([zz, w, h]) => [zz, half(w, h)])), (a, b) => (b > top * 0.62 ? 0x123a28 : b > top * 0.3 ? 0x2f8a2c : NEON), x, y, z);
  const at = (zz) => { let i = 0; while (i < rows.length - 2 && zz > rows[i + 1][0]) i++; const t = (zz - rows[i][0]) / (rows[i + 1][0] - rows[i][0]); return [1, 2].map((k) => rows[i][k] + t * (rows[i + 1][k] - rows[i][k])); };
  for (const zz of frames) { const [w, h] = at(zz); K.add(paint, loft([[zz - 0.09, half(w + 0.05, h + 0.06)], [zz + 0.09, half(w + 0.05, h + 0.06)]]), x, y, z); }
  K.add(paint, loft(rows.map(([zz, w], i) => [zz + (i === 0 ? -0.14 : i === rows.length - 1 ? 0.14 : 0), [[0, 0.06], [w + 0.12, 0.06], [w + 0.2, -0.2], [0, -0.2]]])), x, y, z);
}
function gun(K, x, y, z, r, L) { K.add('dark', cylZ(r, r * 1.15, L, 8), x, y, z + L / 2); K.add('brass', turned([[r * 1.2, 0.7], [r * 1.25, 0.25], [r * 2.1, 0]], 10), x, y, z); K.add('dark', cylZ(r * 1.9, r * 1.9, 0.06, 10), x, y, z + 0.04); }
// hazard stripes painted across a flat panel lying on the wing (x0..x1 by z0..z1 at height y)
function hazard(K, x0, x1, z0, z1, y, n) {
  const step = (x1 - x0) / n, sl = step * 0.9;
  for (let i = 0; i < n; i++) { const a = x0 + i * step; K.add('yellow', plate([[a, z0], [a + step * 0.5, z0], [a + step * 0.5 + sl * 0.5, z1], [a + sl * 0.5, z1]], 0.03, 0.01), 0, y, 0); }
}
// a neon tube on a bent wire
const tube = (K, pts, r = 0.06, colour = NEON) => K.neon(pipe(pts, r, 12, 5), colour);
const fighterTurrets = (out, defs) => mountTurrets(out.body, out.M, ZERO, defs.map((d) => ({ dmg: 0.5, rules: { elMin: -8, elMax: 90, cones: [[0, 0, -1, 32]] }, ...d })));

// a hull station with a flat top (wt wide at yt), a hard edge (w wide at ym) and a flat belly (wb wide at yb)
const st = (z, wt, w, wb, yt, ym, yb) => [z, [[0, yt], [wt, yt], [w, ym + (yt - ym) * 0.2], [w, ym], [wb, yb], [0, yb]]];
// hot-rod exhausts out of one flank
function exhausts(K, s, n, x, y, z, k = 1) {
  for (let i = 0; i < n; i++) { const zz = z + i * 0.62 * k; K.add('brass', pipe([[s * x, y, zz], [s * (x + 0.4 * k), y, zz + 0.12 * k], [s * (x + 0.5 * k), y - 0.12 * k, zz + 0.6 * k], [s * (x + 0.5 * k), y - 0.14 * k, zz + 1.4 * k]], 0.12 * k, 6, 5)); K.neon(new THREE.SphereGeometry(0.1 * k, 5, 3), NEON, s * (x + 0.5 * k), y - 0.14 * k, zz + 1.42 * k); }
}

// ---- SCAT: a dart with an engine far too big for it, hung off the right side ----
export function buildScat(accent) {
  const K = kit(accent), { add, neon } = K;
  add('dark', loft([st(-7.0, 0.05, 0.12, 0.06, -0.12, -0.2, -0.28), st(-5.9, 0.2, 0.42, 0.2, 0.06, -0.18, -0.42)]));
  add('teal', loft([st(-5.95, 0.2, 0.42, 0.2, 0.06, -0.18, -0.42), st(-3.6, 0.5, 0.92, 0.45, 0.42, -0.12, -0.62), st(-0.4, 0.7, 1.18, 0.6, 0.62, -0.08, -0.72), st(0.9, 0.7, 1.12, 0.6, 0.62, -0.08, -0.72)]));
  add('dark', loft([st(0.84, 0.76, 1.2, 0.66, 0.69, -0.08, -0.79), st(1.1, 0.76, 1.2, 0.66, 0.69, -0.08, -0.79)]));
  add('rust', loft([st(1.08, 0.7, 1.1, 0.6, 0.62, -0.08, -0.7), st(3.4, 0.6, 0.9, 0.5, 0.55, -0.05, -0.55), st(4.7, 0.35, 0.55, 0.3, 0.35, 0, -0.35)]));
  cockpit(K, 0, 0.42, 0, [[-4.1, 0.2, -0.05], [-3.2, 0.52, 0.42], [-2.0, 0.62, 0.72], [-0.7, 0.56, 0.62], [0.5, 0.3, 0.24]], [-3.1, -1.9, -0.7]);
  // patches, an exposed bay with pipework, side exhausts
  add('rust', rbox(0.06, 0.42, 1.3), -1.0, -0.16, -2.2, 0, 0.1, -0.25); add('steel', rbox(0.9, 0.08, 1.1), -0.25, 0.63, 2.0, -0.03, 0.25); add('yellow', rbox(0.7, 0.06, 0.24), -0.2, 0.6, 3.1, -0.06);
  exhausts(K, -1, 3, 0.95, 0.12, 0.4);
  // the big engine, on a strut
  add('dark', rbox(1.0, 0.5, 2.4, 0.08), 1.25, 0.1, 1.6);
  add('steel', turned([[0.72, -1.3], [0.98, -0.9], [1.05, 0.4]], 16), 1.95, 0.2, 0); add('rust', turned([[1.05, 0.4], [1.1, 1.0], [1.08, 2.4]], 16), 1.95, 0.2, 0); intake(K, 1.95, 0.2, -1.32, 0.72);
  for (const z of [0.4, 2.35]) add('dark', torusZ(1.07, 0.09, 4, 16), 1.95, 0.2, z); add('yellow', torusZ(1.09, 0.07, 4, 16), 1.95, 0.2, 0.75);
  nozzle(K, 1.95, 0.2, 5.3, 1.1, 3.0); nozzle(K, -0.55, 0.05, 5.1, 0.36, 1.2);
  add('brass', pipe([[1.1, 0.75, -0.1], [1.35, 1.25, 0.6], [1.7, 1.35, 1.6], [1.9, 1.2, 2.6]], 0.13)); add('brass', pipe([[0.8, 0.65, 0.4], [1.0, 1.2, 1.1], [1.35, 1.3, 2.0], [1.6, 1.15, 2.7]], 0.1));
  // left: a long home-made wing with hazard paint. right: a clean swept wing, lifted off an Authority ship
  add('rust', plate([[0.9, -1.4], [4.5, 1.0], [4.5, 2.1], [0.9, 2.2]], 0.16, 0.04), 0, -0.12, 0, 0, 0, 0.06, -1, 1, 1); add('steel', plate([[1.6, -0.5], [2.9, 0.37], [2.7, 1.5], [1.5, 1.3]], 0.24, 0.01), 0, -0.12, 0, 0, 0, 0.06, -1, 1, 1);
  for (let i = 0; i < 3; i++) add('yellow', plate([[3.2 + i * 0.4, 0.3 + i * 0.27], [3.42 + i * 0.4, 0.45 + i * 0.27], [3.42 + i * 0.4, 2.0], [3.2 + i * 0.4, 2.0]], 0.26, 0.005), 0, -0.12, 0, 0, 0, 0.06, -1, 1, 1);
  neon(rbox(0.13, 0.2, 1.2), 'team', -4.55, -0.4, 1.55); add('dark', rbox(0.3, 0.34, 2.2, 0.05), -3.0, -0.45, 0.6); gun(K, -3.0, -0.5, -3.0, 0.1, 3.0);
  add('white', plate([[2.9, 0.4], [5.0, 2.7], [5.0, 3.6], [2.9, 2.5]], 0.17, 0.04), 0, 0, 0, 0, 0, 0.1); add('navy', plate([[3.1, 0.85], [4.85, 2.75], [4.85, 3.05], [3.1, 1.3]], 0.27, 0.005), 0, 0, 0, 0, 0, 0.1); neon(rbox(0.13, 0.2, 1.0), 'team', 5.02, 0.5, 3.12, 0, 0, 0.1);
  gun(K, 0.85, -0.72, -4.6, 0.1, 3.4); add('dark', rbox(0.32, 0.3, 1.5), 0.82, -0.64, -1.5);
  // tail fin, leaning, with a lit edge; a strapped-on fuel pod
  add('maroon', plate([[0, 0], [2.1, 2.0], [2.1, 2.9], [0.8, 2.6], [0, 2.4]], 0.13, 0.04), -0.5, 0.5, 2.2, 0, 0, PI / 2 + 0.2); neon(rbox(0.05, 0.05, 2.3).rotateX(-0.76), NEON, -0.71, 1.55, 3.12, 0, 0, 0.2);
  add('steel', turned([[0.05, -1.5], [0.32, -1.0], [0.36, 0.8], [0.2, 1.3]], 12), -0.75, -0.95, 0.9); for (const z of [0.1, 1.4]) add('yellow', torusZ(0.36, 0.05, 4, 12), -0.75, -0.95, z);
  add('dark', rbox(0.05, 1.1, 0.05), 0.2, 1.05, 1.5, 0, 0, -0.3);
  return K.finish();
}

// ---- SHUFFLE: twin engines that don't match, a wing of overlapping scrap plates, and another sawn off a Sawtooth ----
export function buildShuffle(accent) {
  const K = kit(accent), { add, neon } = K;
  add('dark', loft([st(-8.2, 0.15, 0.32, 0.18, -0.2, -0.32, -0.46), st(-7.3, 0.32, 0.62, 0.34, -0.02, -0.28, -0.62)]));
  add('maroon', loft([st(-7.35, 0.32, 0.62, 0.34, -0.02, -0.28, -0.62), st(-5.0, 0.7, 1.12, 0.62, 0.45, -0.18, -0.85), st(-3.2, 0.9, 1.4, 0.8, 0.72, -0.12, -0.98)]));
  add('dark', loft([st(-3.25, 1.0, 1.5, 0.88, 0.8, -0.12, -1.06), st(-2.95, 1.0, 1.5, 0.88, 0.8, -0.12, -1.06)]));
  add('rust', loft([st(-3.0, 0.94, 1.42, 0.82, 0.74, -0.12, -1.0), st(0.6, 1.1, 1.6, 0.95, 0.88, -0.08, -1.05), st(3.8, 1.05, 1.4, 0.85, 0.86, -0.05, -0.9), st(5.4, 0.6, 0.85, 0.5, 0.5, 0, -0.5)]));
  cockpit(K, 0, 0.55, 0, [[-5.1, 0.28, -0.05], [-4.1, 0.66, 0.6], [-2.7, 0.8, 0.98], [-1.2, 0.72, 0.86], [0.3, 0.42, 0.35]], [-4.0, -2.6, -1.2]);
  scoop(K, 0, -0.95, -4.4, 1.3, 0.75, 4); add('dark', loft([[-4.0, [[0, -0.7], [0.55, -0.72], [0.45, -1.28], [0, -1.28]]], [-1.2, [[0, -0.8], [0.5, -0.8], [0.3, -1.05], [0, -1.05]]]]));
  exhausts(K, -1, 4, 1.1, 0.1, -4.6); exhausts(K, 1, 3, 1.1, 0.1, -4.6);
  add('steel', rbox(1.2, 0.08, 1.4), 0.55, 0.92, 1.0, 0, 0.18, -0.03); add('bone', rbox(0.1, 0.5, 1.7), 1.42, 0.35, 2.2, 0.03, 0.06, 0.45); add('yellow', rbox(0.06, 0.4, 0.9), -1.52, -0.3, 0.6, 0, 0, 0.3);
  add('dark', plate([[-3.6, -0.6], [3.6, -0.9], [3.6, 1.8], [-3.6, 1.4]], 0.36, 0.06), 0, -0.1, 0.4); add('rust', plate([[1.5, -1.1], [3.0, -0.8], [3.0, 1.2], [1.5, 1.6]], 0.46, 0.02), 0, -0.1, 0.4);
  // left engine: slim, white, somebody's navy bands still on it. right engine: the big home-made one
  add('white', turned([[0.62, -3.3], [0.82, -2.6], [0.85, 1.6], [0.72, 2.6]], 16), -3.6, 0, 0.4); for (const [a, z] of [[-1.5, -0.9], [0.8, 1.1]]) add('navy', turned([[0.87, a], [0.87, z]], 16), -3.6, 0, 0.4); intake(K, -3.6, 0, -2.92, 0.64);
  add('rust', rbox(0.9, 0.08, 1.2), -3.7, 0.84, 0.3, 0, 0.3, 0.05); nozzle(K, -3.6, 0, 5.0, 0.78, 2.1, 'navy');
  add('steel', turned([[0.85, -3.5], [1.12, -2.9], [1.15, 0.2]], 16), 3.6, 0, 0.4); add('rust', turned([[1.15, 0.2], [1.2, 0.8], [1.15, 2.2]], 16), 3.6, 0, 0.4); intake(K, 3.6, 0, -3.12, 0.87);
  add('dark', torusZ(1.17, 0.1, 4, 16), 3.6, 0, 0.6); add('yellow', torusZ(1.16, 0.08, 4, 16), 3.6, 0, -1.9); nozzle(K, 3.6, 0, 5.9, 1.2, 3.4); nozzle(K, 0, -0.05, 6.1, 0.5, 1.4);
  add('brass', pipe([[2.7, 0.6, -1.6], [2.75, 0.95, -0.6], [2.75, 0.95, 1.4], [2.95, 0.8, 2.4]], 0.12));
  gun(K, -3.6, -1.1, -5.6, 0.13, 3.8); gun(K, 3.6, -1.4, -5.6, 0.16, 3.8); add('dark', rbox(0.4, 0.5, 2.2, 0.08), -3.6, -0.98, -1.0); add('dark', rbox(0.5, 0.55, 2.4, 0.08), 3.6, -1.28, -1.0);
  // left wing: three scrap plates, overlapped like slates and swept back
  [['rust', 3.9, -1.0, 0.0], ['steel', 3.5, 0.15, 0.13], ['maroon', 2.9, 1.25, 0.26]].forEach(([key, len, z, y], i) => {
    const at = [-4.2, 0.02 - y, z, 0, 0, -0.03, -1, 1, 1], tip = 1.75 - i * 0.12;
    add(key, plate([[0, -0.6], [len, tip - 0.45], [len, tip + 0.75], [0, 1.35]], 0.12, 0.04), ...at); neon(rbox(0.13, 0.18, 1.0), 'team', -4.2 - len - 0.04, 0.12 - y, z + tip + 0.15);
  });
  // right wing: sawn off a Sawtooth, hazard tape over its stripes
  add('violet', plate([[4.5, -1.6], [8.0, 1.0], [8.0, 2.5], [7.2, 1.95], [7.2, 2.95], [6.4, 2.3], [6.4, 3.3], [5.5, 2.5], [4.5, 2.6]], 0.2, 0.05), 0, 0, 0, 0, 0, 0.05); add('dark', plate([[4.5, -1.65], [4.95, -1.3], [4.95, 2.65], [4.5, 2.65]], 0.34, 0.02), 0, 0, 0, 0, 0, 0.05);
  for (let i = 0; i < 2; i++) add('yellow', plate([[5.5 + i * 0.7, -0.55 + i * 0.52], [5.78 + i * 0.7, -0.35 + i * 0.52], [5.78 + i * 0.7, 1.9], [5.5 + i * 0.7, 1.9]], 0.33, 0.005), 0, 0, 0, 0, 0, 0.05);
  neon(rbox(0.13, 0.22, 1.4), 'team', 8.06, 0.4, 1.75, 0, 0, 0.05);
  add('white', plate([[0, 0], [2.3, 1.7], [2.3, 2.6], [0, 2.3]], 0.14, 0.04), -3.6, 0.7, 1.4, 0, 0, PI / 2 + 0.16); add('navy', plate([[1.5, 1.2], [1.9, 1.5], [1.9, 2.5], [1.5, 2.46]], 0.24, 0.005), -3.6, 0.7, 1.4, 0, 0, PI / 2 + 0.16);
  add('rust', plate([[0, 0], [1.6, 1.1], [1.9, 2.6], [0, 2.7]], 0.16, 0.04), 3.6, 1.05, 1.0, 0, 0, PI / 2 - 0.2);
  tube(K, [[-1.5, 0.32, -2.8], [-1.64, 0.36, 0.6], [-1.42, 0.36, 3.7]], 0.045);
  add('steel', rbox(1.8, 0.5, 1.8, 0.1), 0, 1.0, 2.8, 0, 0.12); add('yellow', rbox(1.9, 0.1, 0.26), 0, 1.18, 1.85, 0, 0.12);
  const out = K.finish();
  out.turrets = fighterTurrets(out, [{ id: 'tail', label: 'TAIL', mount: 'top', pos: [0, 1.3, 2.8], scale: 0.42 }]);
  return out;
}

// ---- LOWDOWN: a broad, low armoured tanker. Gun pods on stub wings, one huge engine and two small ones, a glowing bomb canister underneath ----
export function buildLowdown(accent) {
  const K = kit(accent), { add, neon } = K;
  add('dark', loft([st(-8.7, 0.7, 1.0, 0.75, -0.15, -0.45, -0.85), st(-7.7, 1.1, 1.5, 1.05, 0.2, -0.35, -1.15)]));
  add('maroon', loft([st(-7.75, 1.1, 1.5, 1.05, 0.2, -0.35, -1.15), st(-5.6, 1.5, 2.1, 1.4, 0.95, -0.25, -1.5), st(-3.4, 1.8, 2.5, 1.6, 1.45, -0.2, -1.7)]));
  add('dark', loft([st(-3.5, 1.9, 2.62, 1.7, 1.55, -0.2, -1.8), st(-3.1, 1.9, 2.62, 1.7, 1.55, -0.2, -1.8)]));
  add('rust', loft([st(-3.2, 1.8, 2.5, 1.6, 1.45, -0.2, -1.7), st(0.5, 1.9, 2.65, 1.7, 1.6, -0.2, -1.8), st(4.2, 1.7, 2.35, 1.5, 1.4, -0.15, -1.6), st(6.2, 1.1, 1.6, 1.0, 0.9, -0.1, -1.1)]));
  for (const z of [0.0, 3.4]) { const k = z ? 0.93 : 1.0; add('yellow', loft([st(z, 1.94 * k, 2.72 * k, 1.75 * k, 1.66 * k, -0.2, -1.86 * k), st(z + 0.3, 1.94 * k, 2.72 * k, 1.75 * k, 1.66 * k, -0.2, -1.86 * k)])); }
  cockpit(K, 0, 0.95, 0, [[-6.0, 0.5, -0.1], [-4.9, 0.95, 0.72], [-3.6, 1.1, 1.15], [-2.0, 1.0, 1.1], [-0.6, 0.65, 0.62]], [-4.8, -3.5, -2.1]);
  for (const s of [-1, 1]) scoop(K, s * 1.75, -0.35, -6.4, 1.0, 1.0, 3);
  for (const s of [-1, 1]) add('dark', loft([st(-6.0, 0.35, 0.48, 0.35, 0.4, 0, -0.45), st(-3.6, 0.2, 0.4, 0.2, 0.3, 0, -0.35)]), s * 1.85, -0.35, 0);
  exhausts(K, -1, 3, 2.3, 0.35, -2.4, 1.3); exhausts(K, 1, 3, 2.3, 0.35, -2.4, 1.3);
  // armoured gun pods, one of them off another ship
  for (const s of [-1, 1]) {
    const x = s * 5.4, y = s < 0 ? -0.6 : -0.3, key = s < 0 ? 'maroon' : 'teal';
    add(s < 0 ? 'rust' : 'steel', plate([[2.0, -2.0], [5.4, -0.9], [5.4, 2.4], [2.0, 3.4]], 0.45, 0.06), 0, y * 0.6, 0, 0, 0, s < 0 ? 0.07 : 0.02, s, 1, 1);
    add(key, loft([st(-3.4, 0.3, 0.55, 0.35, 0.25, 0, -0.45), st(-1.8, 0.55, 0.95, 0.6, 0.62, 0, -0.75), st(1.8, 0.55, 0.95, 0.6, 0.62, 0, -0.75), st(4.0, 0.2, 0.4, 0.2, 0.3, 0, -0.3)]), x, y, 0);
    add('dark', loft([st(-0.6, 0.58, 0.99, 0.63, 0.67, 0, -0.8), st(0.0, 0.58, 0.99, 0.63, 0.67, 0, -0.8)]), x, y, 0);
    gun(K, x, y - 0.1, -6.8, 0.22, 3.6); neon(rbox(0.12, 0.26, 2.2), 'team', x + s * 0.97, y + 0.02, 1.2);
  }
  // one huge engine and two that came off smaller ships
  add('dark', turned([[1.5, -1.6], [1.85, 0]], 16), 0.75, 0.35, 5.6); nozzle(K, 0.75, 0.35, 8.6, 1.75, 3.6); nozzle(K, -1.7, 0.5, 7.4, 0.75, 2.4, 'navy'); nozzle(K, -1.55, -0.95, 7.3, 0.62, 2.2);
  add('brass', pipe([[2.2, 0.9, 1.4], [2.75, 1.2, 2.4], [2.55, 1.3, 4.0], [2.0, 1.2, 5.6]], 0.2)); add('brass', pipe([[2.4, 0.5, 1.4], [2.95, 0.7, 2.4], [2.8, 0.75, 4.0], [2.3, 0.6, 5.6]], 0.16));
  add('bone', rbox(0.12, 1.0, 2.0), -2.3, 0.86, 1.9, 0, 0, -0.48); add('steel', rbox(1.5, 0.1, 1.6), -1.0, 1.6, 2.6, 0.03, 0.2); add('teal', rbox(1.2, 0.1, 1.5), 1.0, 1.58, -0.9, -0.03, -0.15);
  // the bomb: a banded canister of something green
  add('dark', rbox(1.7, 0.5, 5.0, 0.1), 0, -1.95, 0.0);
  const yB = -2.65; add('steel', turned([[0.62, -1.7], [0.82, -1.3], [0.82, 1.3], [0.62, 1.7]], 14), 0, yB, 0); for (const z of [-0.9, 0.9]) add('yellow', torusZ(0.82, 0.08, 4, 16), 0, yB, z);
  neon(turned([[0.845, -0.45], [0.845, 0.45]], 14), NEON, 0, yB, 0); neon(lamp(0.6, 6).scale(1, 1, 0.5), (a, b) => (Math.hypot(a, b) < 0.28 ? 0xf6ffd0 : NEON), 0, yB, -1.7);
  // two tail fins that never met before
  add('maroon', plate([[0, 0], [2.6, 1.9], [2.6, 3.1], [0, 3.0]], 0.2, 0.05), -1.7, 1.1, 2.9, 0, 0, PI / 2 + 0.28); neon(rbox(0.07, 0.07, 2.8).rotateX(-0.94), NEON, -2.07, 2.42, 3.8, 0, 0, 0.28);
  add('white', plate([[0, 0], [1.7, 1.4], [1.7, 2.5], [0, 2.6]], 0.18, 0.05), 1.75, 1.1, 2.9, 0, 0, PI / 2 - 0.35); add('navy', plate([[1.0, 0.9], [1.35, 1.2], [1.35, 2.48], [1.0, 2.5]], 0.3, 0.005), 1.75, 1.1, 2.9, 0, 0, PI / 2 - 0.35);
  add('steel', rbox(1.9, 0.5, 1.9, 0.1), 0, 1.85, 1.4, 0, 0.1); add('dark', rbox(1.9, 0.5, 1.9, 0.1), 0, -1.85, 4.0);
  const out = K.finish();
  out.turrets = fighterTurrets(out, [{ id: 'top', label: 'TOP', mount: 'top', pos: [0, 2.1, 1.4], scale: 0.48 }, { id: 'belly', label: 'BELLY', mount: 'belly', pos: [0, -2.1, 4.0], scale: 0.48 }]);
  return out;
}

// ====================================================================== THE BIG SHIPS ======================================================================
// Same guns in the same places as the hulls they replace. Coordinates: the corvette's y = 0 is its hull line (5.3 m below the pilot's
// eyes); the destroyers use the design coordinates of LANCE_EYE / BASTION_EYE; the freighter's origin is the middle of its spine.

// a deck or roof slab, narrower at the front: half width w, from y0 to y1, L long
const slab = (w, y0, y1, L, front = 0.62) => loft([[-L / 2, [[0, y1], [w * front, y1], [w * front, y0], [0, y0]]], [-L * 0.24, [[0, y1], [w, y1], [w, y0], [0, y0]]], [L / 2, [[0, y1], [w * 0.92, y1], [w * 0.92, y0], [0, y0]]]]);
// a command bridge: armoured base, a band of green windows with posts, an overhanging roof
function bridge(K, x, y, z, w, h, L, paint, roof = 'dark') {
  K.add(paint, slab(w, 0, h * 0.5, L), x, y, z); K.add('dark', slab(w * 1.05, h * 0.44, h * 0.51, L * 1.03), x, y, z);
  K.neon(slab(w * 0.95, h * 0.5, h * 0.64, L * 0.97), NEON, x, y, z); K.neon(slab(w * 0.95, h * 0.64, h * 0.78, L * 0.97), 0x2f8a2c, x, y, z);
  K.add(roof, slab(w * 1.08, h * 0.76, h * 0.88, L * 1.06), x, y, z); K.add(paint, slab(w * 0.7, h * 0.86, h, L * 0.7), x, y, z + L * 0.06);
  const t = w * 0.06;
  for (const f of [-0.6, -0.2, 0.2, 0.6]) K.add('dark', rbox(t, h * 0.3, t), x + f * w * 0.95, y + h * 0.64, z - L * 0.488);
  for (const s of [-1, 1]) { K.add('dark', rbox(t, h * 0.3, t), x + s * w * 0.79, y + h * 0.64, z - L * 0.37); for (const f of [-0.23, -0.02, 0.2, 0.42]) K.add('dark', rbox(t, h * 0.3, t), x + s * w * 0.94, y + h * 0.64, z + f * L); }
}
// a cargo box with its corners cut off and two ribs round it
function crate(K, key, x, y, z, w, h, d, rz = 0, ribs = 'dark') {
  const c = Math.min(w, h) * 0.16, box = (o, z0, z1) => { const W = w / 2 + o, H = h / 2 + o, q = [[0, H], [W - c, H], [W, H - c], [W, -H + c], [W - c, -H], [0, -H]]; return loft([[z0, q], [z1, q]]); };
  K.add(key, box(0, -d / 2, d / 2), x, y, z, 0, 0, rz); for (const f of [-0.3, 0.3]) K.add(ribs, box(0.12, d * f - d * 0.035, d * f + d * 0.035), x, y, z, 0, 0, rz);
}
// an open girder along z: four rails, frames and diagonals
function girder(K, x, y, z0, z1, w, h, t, bays) {
  const L = z1 - z0, zm = (z0 + z1) / 2, d = L / bays;
  for (const a of [-1, 1]) for (const c of [-1, 1]) K.add('dark', new THREE.BoxGeometry(t, t, L), x + a * w / 2, y + c * h / 2, zm);
  for (let i = 0; i <= bays; i++) { const z = z0 + i * d; for (const c of [-1, 1]) { K.add('dark', new THREE.BoxGeometry(w, t * 0.7, t * 0.7), x, y + c * h / 2, z); K.add('dark', new THREE.BoxGeometry(t * 0.7, h, t * 0.7), x + c * w / 2, y, z); } }
  for (let i = 0; i < bays; i++) for (const c of [-1, 1]) K.add('steel', new THREE.BoxGeometry(t * 0.5, t * 0.5, Math.hypot(d, h)), x + c * w / 2, y, z0 + (i + 0.5) * d, Math.atan2(h, d) * (i % 2 ? 1 : -1));
}
// a wing of overlapping scrap plates on side s; rows = [[paint, length, z], ...]
function slats(K, s, x, y, z, k, rows, sweep = 0.45) {
  rows.forEach(([key, len, dz], i) => {
    const at = [s * x, y - i * 0.24 * k, z + dz, 0, 0, s * 0.03, s, 1, 1], tip = len * sweep;
    K.add(key, plate([[0, -0.6 * k], [len, tip - 0.45 * k], [len, tip + 0.75 * k], [0, 1.35 * k]], 0.2 * k, 0.04 * k), ...at);
    K.neon(new THREE.BoxGeometry(0.13 * k, 0.26 * k, 1.0 * k), 'team', s * (x + len + 0.04 * k), y - i * 0.24 * k + len * 0.03, z + dz + tip + 0.15 * k);
  });
}
// a long engine body from its intake to its nozzle; bands = [[paint, z0, z1], ...] from front to back, mouth at zEnd
function engine(K, x, y, R, z0, zEnd, paints, tail = 'steel', ring = 'yellow') {
  const zN = zEnd - R * 2.3, n = paints.length;
  paints.forEach((p, i) => { const a = z0 + (zN - z0) * i / n, c = z0 + (zN - z0) * (i + 1) / n; K.add(p, turned(i === 0 ? [[R * 0.76, a], [R * 1.0, a + R * 0.5], [R * 1.04, c]] : [[R * 1.04, a], [R * 1.07, (a + c) / 2], [R * 1.04, c]], 16), x, y, 0); if (i) K.add('dark', torusZ(R * 1.06, R * 0.07, 4, 16), x, y, a); });
  intake(K, x, y, z0 - 0.02, R * 0.76); K.add(ring, torusZ(R * 1.05, R * 0.06, 4, 16), x, y, z0 + R * 0.9); nozzle(K, x, y, zEnd, R, R * 2.5, tail);
}
const mast = (K, x, y, z, h, t) => { K.add('dark', new THREE.BoxGeometry(t, h, t), x, y + h / 2, z); for (const [f, L, d] of [[0.5, 0.3, 1], [0.66, 0.2, -1], [0.8, 0.14, 1]]) K.add('dark', new THREE.BoxGeometry(t * 0.6, t * 0.6, h * L), x, y + h * f, z + d * h * L * 0.5, -0.12 * d); K.neon(new THREE.OctahedronGeometry(t * 0.9), 'team', x, y + h + t * 0.6, z); };
const boxAt = (K, key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => K.add(key, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);

// ---- HI-HAT: a gunboat. A tug with a hammerhead cab, cargo pods welded along its sides and five turrets bolted on wherever they fitted ----
export function buildHiHat(accent) {
  const K = kit(accent), { add, neon } = K;
  // the spine hull
  add('rust', loft([st(-14, 2.2, 3.4, 2.0, 2.6, 0, -2.6), st(-4, 2.6, 4.0, 2.4, 3.2, 0, -3.2), st(8, 2.6, 4.0, 2.4, 3.2, 0, -3.2), st(17, 2.0, 3.2, 1.8, 2.4, 0, -2.4)]));
  // the cab: a wide armoured head, one cheek longer than the other
  add('dark', loft([st(-26, 1.6, 2.6, 1.7, 0.2, -0.6, -1.9), st(-24, 2.6, 3.9, 2.7, 1.2, -0.4, -2.5)]), 0.3, 0, 0);
  add('maroon', loft([st(-24.1, 2.6, 3.9, 2.7, 1.2, -0.4, -2.5), st(-19, 3.6, 5.1, 3.4, 2.6, -0.2, -3.1), st(-13.5, 3.4, 4.8, 3.2, 2.9, -0.1, -3.0)]), 0.3, 0, 0); add('dark', loft([st(-13.6, 3.6, 5.0, 3.4, 3.1, -0.1, -3.2), st(-12.7, 3.6, 5.0, 3.4, 3.1, -0.1, -3.2)]), 0.3, 0, 0);
  bridge(K, 0.3, 2.3, -17.6, 3.1, 4.0, 7.4, 'rust'); scoop(K, 0.3, -1.3, -25.4, 3.2, 1.6, 5);
  boxAt(K, 'yellow', 0.2, 0.7, 4.6, -4.6, 1.1, -17.6, 0, 0.06, 0.35); boxAt(K, 'steel', 0.24, 1.6, 3.4, 5.35, -0.6, -17.4, 0, -0.05, -0.2);
  // pods
  crate(K, 'steel', 0, 3.6, -5, 5.4, 3.6, 7.4, 0.03); crate(K, 'maroon', -4.0, 0.3, 2, 3.0, 5.4, 7.6, 0.04); crate(K, 'teal', 3.9, 0, -9.6, 3.0, 5.0, 6.4, -0.03);
  crate(K, 'rust', 3.6, 0.9, 7.2, 4.0, 4.2, 6.2, -0.04, 'yellow'); crate(K, 'steel', 0, -4.0, 4, 4.8, 3.0, 7.8, 0); crate(K, 'white', 3.9, -0.6, -0.9, 2.8, 4.0, 5.4, 0.02); boxAt(K, 'navy', 0.12, 1.0, 5.45, 5.32, -0.4, -0.9, 0, 0, 0.02);
  // struts up to the outsized engine on the right, two little ones on the left
  add('dark', plate([[1.5, 9], [8, 11], [8, 17], [1.5, 17]], 1.0, 0.1), 0, 0.2, 0); engine(K, 7.6, 0.4, 3.1, 7.6, 27, ['steel', 'rust']); engine(K, -3.4, 1.9, 1.35, 11, 24.5, ['white'], 'navy'); engine(K, -3.0, -1.7, 1.6, 10, 24, ['steel'], 'steel', 'brass');
  add('dark', loft([st(16.8, 2.1, 3.3, 1.9, 2.5, 0, -2.5), st(20, 1.4, 2.4, 1.3, 1.7, 0, -1.7)])); nozzle(K, 0.6, 0, 22.6, 1.2, 3.2);
  // a stolen Sawtooth wing on the left, plates on the right
  add('violet', plate([[4.6, 7], [11.4, 12.4], [11.4, 16.0], [9.8, 14.6], [9.8, 17.2], [8.2, 15.6], [8.2, 18], [6.4, 16.2], [4.6, 16.6]], 0.42, 0.1), 0, 0.2, 0, 0, 0, -0.08, -1, 1, 1); neon(new THREE.BoxGeometry(0.3, 0.5, 3.2), 'team', -11.3, 1.15, 14.2, 0, 0, -0.08);
  neon(new THREE.BoxGeometry(0.3, 0.5, 3.4), 'team', 10.85, 0.6, 12.6);
  exhausts(K, -1, 4, 3.0, 2.4, -11.6, 2.0); add('brass', pipe([[2.6, 3.0, 1.6], [4.6, 3.9, 4.4], [6.4, 4.0, 8.6], [7.2, 3.4, 12]], 0.34)); add('brass', pipe([[2.2, 3.2, 1.8], [3.8, 4.4, 5.6], [5.6, 4.6, 10.0], [6.6, 3.7, 14]], 0.26));
  // sensor dish and mast
  add('steel', new THREE.CylinderGeometry(1.9, 0.5, 0.7, 14), -2.6, 6.2, -12.2, 0.7, 0, 0.35); add('dark', new THREE.BoxGeometry(0.4, 3.4, 0.4), -2.4, 4.4, -12.0); mast(K, 2.4, 6.0, -15.2, 4.6, 0.3);
  add('maroon', plate([[0, 0], [5.0, 3.6], [5.0, 5.8], [0, 5.4]], 0.36, 0.08), -1.2, 3.0, 10.6, 0, 0, PI / 2 + 0.22); tube(K, [[-2.9, -2.6, -11], [-3.6, -2.4, -4], [-3.4, -2.5, 10]], 0.12);
  boxAt(K, 'dark', 3.6, 0.5, 3.6, 0, 5.5, -5); boxAt(K, 'dark', 3.4, 0.5, 3.4, 3.6, 3.1, 7); boxAt(K, 'dark', 3.4, 0.5, 3.4, 0, -5.5, 4);
  const out = K.finish(), aft = [0, 0, 1, 24];
  out.turrets = mountTurrets(out.body, out.M, ZERO, [
    { id: 'top1', label: 'TOP FORE', mount: 'top', pos: [0, 5.7, -5], scale: 0.9, rules: { elMin: -6, elMax: 90, cones: [aft], sectors: [[-20, 20, -90, 12]] } },
    { id: 'top2', label: 'TOP AFT', mount: 'top', pos: [3.6, 3.3, 7], scale: 0.9, rules: { elMin: -6, elMax: 90, cones: [aft] } },
    { id: 'belly', label: 'BELLY', mount: 'belly', pos: [0, -5.7, 4], scale: 0.9, rules: { elMin: -6, elMax: 90, cones: [aft] } },
    { id: 'port', label: 'PORT', mount: 'port', pos: [-5.55, 0.4, 2], scale: 0.85, rules: { elMin: -6, elMax: 90, cones: [aft] } },
    { id: 'stbd', label: 'STBD', mount: 'starboard', pos: [5.45, 0, -10], scale: 0.85, rules: { elMin: -6, elMax: 90, cones: [aft] } },
  ]);
  out.length = 53;
  return out;
}

// ---- BACKBEAT: a corvette. A long raked blade of a hull, gun housings on its shoulders, one great engine against two small ones ----
export function buildBackbeat(accent) {
  const K = kit(accent), { add, neon } = K;
  add('dark', loft([st(-27, 0.3, 0.7, 0.35, -0.5, -0.8, -1.2), st(-23, 0.9, 1.7, 0.95, 0.35, -0.6, -1.7)]));
  add('maroon', loft([st(-23.1, 0.9, 1.7, 0.95, 0.35, -0.6, -1.7), st(-14, 2.1, 3.7, 2.1, 1.9, -0.4, -2.7), st(-7, 2.9, 4.8, 2.8, 3.0, -0.2, -3.3)]));
  add('dark', loft([st(-7.2, 3.1, 5.05, 3.0, 3.25, -0.2, -3.5), st(-6.2, 3.1, 5.05, 3.0, 3.25, -0.2, -3.5)]));
  add('rust', loft([st(-6.4, 2.9, 4.8, 2.8, 3.0, -0.2, -3.3), st(2, 3.2, 5.2, 3.0, 3.4, 0, -3.6), st(10, 3.0, 4.8, 2.8, 3.4, 0, -3.3), st(12, 2.8, 4.5, 2.6, 3.2, 0, -3.1)])); add('yellow', loft([st(4.4, 3.26, 5.28, 3.06, 3.5, 0, -3.68), st(5.0, 3.26, 5.28, 3.06, 3.5, 0, -3.68)]));
  add('steel', loft([st(11.9, 2.7, 4.3, 2.5, 3.05, 0, -3.0), st(19, 1.6, 2.8, 1.5, 1.9, 0, -1.8)])); add('dark', loft([st(11.6, 2.95, 4.7, 2.75, 3.35, 0, -3.25), st(12.4, 2.95, 4.7, 2.75, 3.35, 0, -3.25)]));
  bridge(K, 0, 3.0, 1.4, 2.6, 4.1, 7.6, 'maroon'); mast(K, 1.5, 6.9, 3.6, 3.2, 0.2);
  // gun housings, one from another ship
  for (const s of [-1, 1]) {
    add(s < 0 ? 'rust' : 'teal', loft([st(-16, 0.5, 0.85, 0.5, 0.5, 0, -0.6), st(-13.5, 0.7, 1.15, 0.7, 0.8, 0, -0.9), st(-5, 0.6, 1.0, 0.6, 0.6, 0, -0.9)]), s * 3.6, 2.4, 0); add('dark', loft([st(-11.6, 0.76, 1.22, 0.76, 0.86, 0, -0.96), st(-10.8, 0.76, 1.22, 0.76, 0.86, 0, -0.96)]), s * 3.6, 2.4, 0);
    boxAt(K, 'dark', 0.8, 1.8, 6, s * 3.1, 1.4, -9.5); gun(K, s * 3.2, 2.5, -21.4, 0.2, 5.6); gun(K, s * 4.0, 2.5, -20.9, 0.2, 5.1); neon(new THREE.BoxGeometry(0.12, 0.3, 5), 'team', s * 4.72, 2.4, -10.4);
  }
  scoop(K, 0, -2.6, -15.4, 2.4, 1.3, 5); add('dark', loft([[-15, [[0, -2], [1.05, -2], [0.85, -3.2], [0, -3.2]]], [-6, [[0, -2], [1.05, -2], [0.6, -3.2], [0, -3.2]]]]));
  exhausts(K, -1, 4, 4.5, 0.9, -4.6, 2.0); exhausts(K, 1, 3, 4.5, 0.9, -4.6, 2.0);
  // engines
  add('dark', plate([[2, 3], [9, 5], [9, 15], [2, 15]], 1.2, 0.12), 0, 0, 0); add('dark', plate([[2, 5], [7, 7], [7, 15], [2, 15]], 1.2, 0.12), 0, 0, 0, 0, 0, 0, -1, 1, 1);
  engine(K, 8.0, 0.3, 2.9, 1.6, 24.5, ['steel', 'rust', 'steel']); engine(K, -6.9, 1.7, 1.45, 5.0, 21.5, ['white', 'white'], 'navy', 'brass'); add('navy', turned([[1.55, 9.4], [1.55, 10.2]], 16), -6.9, 1.7, 0); engine(K, -7.0, -1.6, 1.6, 4.0, 20.8, ['rust', 'steel']); nozzle(K, 0, 0, 21.4, 1.2, 3.0);
  add('brass', pipe([[3.6, 2.6, 0.6], [5.4, 3.7, 3.0], [6.8, 3.9, 6.6], [7.6, 3.3, 10]], 0.32)); add('brass', pipe([[3.4, 2.9, 2.0], [4.8, 4.2, 4.6], [6.2, 4.4, 8.6], [7.1, 3.5, 12]], 0.24));
  // wings: plates on the left, an Authority wing on the right
  slats(K, -1, 7.6, 0.4, 7.4, 2.4, [['rust', 6.6, -2.4], ['steel', 5.8, 0.6], ['maroon', 4.8, 3.4]], 0.5);
  add('white', plate([[9.6, 3], [15.4, 10], [15.4, 13.4], [9.6, 12.6]], 0.45, 0.1), 0, 0.1, 0, 0, 0, 0.06); add('navy', plate([[10.4, 4.6], [15, 10.2], [15, 11.2], [10.4, 6.2]], 0.7, 0.01), 0, 0.1, 0, 0, 0, 0.06); neon(new THREE.BoxGeometry(0.3, 0.5, 3), 'team', 15.45, 1.05, 11.7, 0, 0, 0.06);
  add('maroon', plate([[0, 0], [5.4, 4.2], [5.4, 6.6], [0, 6.2]], 0.36, 0.08), -6.9, 3.0, 9.0, 0, 0, PI / 2 + 0.24); add('rust', plate([[0, 0], [3.6, 2.8], [3.6, 5.0], [0, 5.4]], 0.4, 0.08), 8.2, 3.0, 9.6, 0, 0, PI / 2 - 0.2);
  // patches
  boxAt(K, 'bone', 0.2, 1.5, 3.4, -4.35, 1.5, 7.6, 0, 0.03, -0.45); boxAt(K, 'steel', 0.2, 1.6, 3.0, 4.35, 1.35, -3.4, 0, 0, 0.45); boxAt(K, 'steel', 2.6, 0.16, 3.0, -0.6, 2.55, -10.2, -0.16, 0.2); boxAt(K, 'yellow', 1.6, 0.16, 0.6, 0.9, 1.95, -13.2, -0.17, 0.1);
  tube(K, [[-4.7, -1.2, -7], [-5.1, -1.1, 0], [-4.7, -1.1, 10]], 0.12); tube(K, [[4.7, -1.2, -7], [5.1, -1.1, 0], [4.9, -1.1, 4]], 0.12);
  add('steel', new THREE.CylinderGeometry(2.0, 2.4, 0.7, 14), 0, 3.6, 9.5); add('steel', new THREE.CylinderGeometry(2.4, 2.0, 0.7, 14), 0, -3.65, -1.5);
  const out = K.finish(), id = { elMin: -6, elMax: 90, cones: [] };
  out.turrets = mountTurrets(out.body, out.M, ZERO, [{ id: 'dorsal', label: 'DORSAL', mount: 'top', pos: [0, 3.9, 9.5], scale: 1, rules: id }, { id: 'ventral', label: 'VENTRAL', mount: 'belly', pos: [0, -3.95, -1.5], scale: 1, rules: id }]);
  out.length = 52;
  return out;
}

// ---- RATTLETRAP (the Lance's guns): the front half of one ship and the back half of another, joined by a girder that was meant to be temporary ----
export function buildRattletrap(accent) {
  const K = kit(accent), { add, neon } = K;
  // the front half
  add('dark', loft([st(-62, 0.5, 1.2, 0.6, -0.8, -1.6, -2.6), st(-54, 1.8, 3.4, 2.0, 1.1, -1.2, -3.6)]));
  add('maroon', loft([st(-54.2, 1.8, 3.4, 2.0, 1.1, -1.2, -3.6), st(-42, 3.8, 6.6, 4.0, 3.8, -0.6, -4.8), st(-30, 5.0, 8.4, 5.0, 5.3, -0.2, -5.6), st(-17, 5.0, 8.2, 5.0, 5.3, 0, -5.6)]));
  for (const z of [-41, -18]) { const k = z < -30 ? 0.8 : 1; add('dark', loft([st(z, 5.2 * k, 8.6 * k, 5.2 * k, 5.6 * k, -0.2, -5.9 * k), st(z + 1.6, 5.2 * (k + 0.01), 8.6 * (k + 0.02), 5.2 * (k + 0.01), 5.6 * (k + 0.02), -0.2, -5.9 * k)])); }
  add('steel', loft([st(-29, 1.6, 2.8, 1.6, 1.8, 0, -1.8), st(-25, 2.0, 3.2, 2.0, 2.2, 0, -2.2), st(-19, 2.0, 3.2, 2.0, 2.2, 0, -2.2)]), 8.2, -0.4, 0);
  scoop(K, 0, -5.0, -44, 5.0, 2.6, 7); add('dark', loft([[-43.5, [[0, -3.6], [2.2, -3.6], [1.8, -6.2], [0, -6.2]]], [-30, [[0, -3.6], [2.2, -3.6], [1.4, -5.8], [0, -5.8]]]]));
  // the join
  girder(K, 0, 0, -17, -6, 9, 7.4, 1.0, 3); neon(cylZ(1.7, 1.7, 11, 10), (a, b) => (b > 0.6 ? 0xc8ff4a : b > -0.6 ? NEON : 0x2f8a2c), 0, 0, -11.5); for (const z of [-14.5, -11.5, -8.5]) add('dark', torusZ(1.9, 0.35, 4, 14), 0, 0, z);
  add('brass', pipe([[-5, 3.6, -18], [-6.4, 4.6, -14], [-6.4, 4.6, -9], [-5, 3.6, -5]], 0.55)); add('brass', pipe([[5.4, 2.2, -18], [7.2, 2.6, -14], [7.2, 2.6, -9], [5.6, 2.2, -5]], 0.7)); add('brass', pipe([[3.4, -4, -18], [4.4, -5.2, -14], [4.4, -5.2, -9], [3.4, -4, -5]], 0.5)); boxAt(K, 'yellow', 3.2, 0.5, 13.4, 2.6, 4.7, -11.5, 0.02, 0.06);
  // the back half
  add('dark', loft([st(-6.6, 5.4, 9.2, 5.4, 5.7, 0, -6.0), st(-5, 5.4, 9.2, 5.4, 5.7, 0, -6.0)]));
  add('rust', loft([st(-5.2, 5.2, 8.8, 5.2, 5.3, 0, -5.6), st(12, 5.6, 9.6, 5.6, 5.4, 0, -5.8), st(30, 5.2, 8.8, 5.2, 5.4, 0, -5.7)])); add('yellow', loft([st(15, 5.68, 9.7, 5.68, 5.52, 0, -5.92), st(16.4, 5.68, 9.7, 5.68, 5.52, 0, -5.92)]));
  add('steel', loft([st(29.8, 5.0, 8.4, 5.0, 5.2, 0, -5.5), st(44, 3.2, 5.6, 3.2, 3.6, 0, -3.8)])); add('dark', loft([st(29, 5.4, 9.1, 5.4, 5.6, 0, -5.9), st(30.8, 5.4, 9.1, 5.4, 5.6, 0, -5.9)]));
  bridge(K, 0, 5.0, 6.4, 4.0, 7.4, 13, 'maroon'); mast(K, 2.4, 11.8, 9.4, 6.4, 0.5); add('steel', new THREE.CylinderGeometry(2.2, 0.6, 0.9, 14), -1.8, 14.2, 8.6, 0.7, 0, 0.3); boxAt(K, 'dark', 0.5, 2.6, 0.5, -1.8, 12.8, 8.9);
  exhausts(K, -1, 5, 8.4, 1.4, -3.4, 3.4); exhausts(K, 1, 3, 8.4, 1.4, -3.4, 3.4);
  // one engine nearly as big as the ship, and what was left for the other side
  add('dark', plate([[4, 14], [15, 18], [15, 42], [4, 42]], 2.6, 0.2), 0, 0.2, 0); engine(K, 13.6, 0.6, 5.6, 11, 62, ['steel', 'rust', 'steel', 'maroon']);
  engine(K, -5.4, 2.2, 2.6, 34, 56, ['steel']); engine(K, -5.8, -3.0, 2.0, 35, 53, ['rust'], 'steel', 'brass'); nozzle(K, 0.6, 0, 52, 2.9, 8); add('brass', pipe([[6, 5, 14], [9.4, 7.6, 18], [12, 7.8, 25], [13, 6.4, 32]], 0.8)); add('brass', pipe([[5.4, 5.2, 17], [8, 8.4, 22], [10.4, 8.6, 30], [12, 6.6, 38]], 0.6));
  // an Authority escort's hull, bolted on as an outrigger
  for (const z of [6, 22]) add('dark', plate([[7, z], [16, z + 2], [16, z + 6], [7, z + 5]], 1.1, 0.1), 0, -0.4, 0, 0, 0, 0, -1, 1, 1);
  add('white', loft([st(-8, 0.4, 0.9, 0.4, 0.3, 0, -0.6), st(2, 1.6, 2.7, 1.6, 1.8, 0, -2), st(26, 1.7, 2.8, 1.7, 2.0, 0, -2.1), st(34, 1.1, 1.9, 1.1, 1.3, 0, -1.4)]), -17, -0.4, 0); for (const z of [3.4, 18]) add('navy', loft([st(z, 1.78, 2.9, 1.78, 2.1, 0, -2.2), st(z + 2.2, 1.78, 2.9, 1.78, 2.1, 0, -2.2)]), -17, -0.4, 0); nozzle(K, -17, -0.4, 39, 1.7, 5.4, 'navy');
  add('rust', loft([st(9, 1.8, 2.94, 1.8, 2.16, 0, -2.24), st(14, 1.8, 2.94, 1.8, 2.16, 0, -2.24)]), -17, -0.4, 0); neon(new THREE.BoxGeometry(0.3, 0.7, 14), 'team', -19.95, -0.4, 14); neon(new THREE.BoxGeometry(0.3, 0.8, 14), 'team', 19.7, 0.6, 27);
  // fins
  add('maroon', plate([[0, 0], [10, 8], [10, 12.6], [0, 12]], 0.7, 0.14), -4.2, 4.2, 31, 0, 0, PI / 2 + 0.26); neon(new THREE.BoxGeometry(0.22, 0.22, 11.6).rotateX(-0.9), NEON, -5.55, 9.4, 34.8, 0, 0, 0.26); add('violet', plate([[0, 0], [8, 6], [8, 9.4], [6.4, 8.2], [6.4, 11], [4.4, 9.6], [4.4, 12], [0, 12]], 0.7, 0.14), 13.6, 5.8, 29, 0, 0, PI / 2 - 0.2);
  // patches and lines
  boxAt(K, 'steel', 0.4, 3.2, 8, -7.4, 2.4, -30, 0, 0.0, -0.55); boxAt(K, 'bone', 0.4, 3.0, 6, -7.7, 2.5, 20.6, 0, 0, -0.62); boxAt(K, 'teal', 0.4, 3.0, 8, 7.2, 2.6, -36, 0, 0.06, 0.55); boxAt(K, 'steel', 6, 0.4, 7, 1.0, 5.35, 21, 0, 0.12); boxAt(K, 'yellow', 5, 0.4, 1.4, 0, 4.6, -36.6, -0.12);
  tube(K, [[-8.4, -1.4, -30], [-8.7, -1.2, -22], [-8.4, -1.2, -17.6]], 0.22); tube(K, [[-9.2, -1.4, -4], [-9.9, -1.2, 12], [-9.1, -1.2, 29]], 0.22); tube(K, [[9.2, -1.4, -4], [9.9, -1.2, 6], [9.8, -1.2, 14]], 0.22);
  for (const z of [-30, 28]) add('steel', new THREE.CylinderGeometry(z < 0 ? 3.6 : 3.1, 4.2, 0.9, 14), 0, 5.4, z); for (const z of [-22, 30]) add('steel', new THREE.CylinderGeometry(3.6, 3.1, 0.9, 14), 0, -5.8, z);
  const out = K.finish(), rules = { elMin: -6, elMax: 90, cones: [[0, 0, 1, 22]] };
  out.turrets = mountTurrets(out.body, out.M, ZERO, [{ id: 'fore', label: 'FORE', mount: 'top', pos: [0, 5.8, -30], scale: 1.6, barrels: 3, heavy: true, rules }, { id: 'aft', label: 'AFT', mount: 'top', pos: [0, 5.8, 28], scale: 1.4, rules },
    { id: 'belly1', label: 'BELLY 1', mount: 'belly', pos: [0, -6.2, -22], scale: 1.4, rules }, { id: 'belly2', label: 'BELLY 2', mount: 'belly', pos: [0, -6.2, 30], scale: 1.4, rules }]);
  out.length = 122;
  return out;
}

// ---- RATTLETRAP, WIDE (the Bastion's guns): two old hulls of different lengths lashed side by side, a bridge on the deck between them ----
export function buildRattletrapWide(accent) {
  const K = kit(accent), { add, neon } = K, P = -10, S = 10;
  // the left hull: long, sharp
  add('dark', loft([st(-58, 0.6, 1.3, 0.7, -0.4, -1.2, -2.2), st(-49, 1.8, 3.2, 1.9, 1.6, -0.8, -3.4)]), P, 0, 0); add('maroon', loft([st(-49.2, 1.8, 3.2, 1.9, 1.6, -0.8, -3.4), st(-34, 3.4, 5.4, 3.4, 4.2, -0.3, -4.8), st(-22, 3.6, 5.6, 3.6, 4.8, 0, -5.0)]), P, 0, 0);
  add('dark', loft([st(-22.6, 3.8, 5.9, 3.8, 5.1, 0, -5.3), st(-21, 3.8, 5.9, 3.8, 5.1, 0, -5.3)]), P, 0, 0); add('rust', loft([st(-21.2, 3.6, 5.6, 3.6, 4.8, 0, -5.0), st(32, 3.6, 5.6, 3.6, 4.8, 0, -5.0)]), P, 0, 0);
  // the right hull: short, blunt, off something clean
  add('dark', loft([st(-42, 2.4, 3.8, 2.4, 1.0, -0.6, -3.0), st(-38, 3.2, 5.0, 3.2, 3.0, -0.3, -4.2)]), S, 0, 0); add('white', loft([st(-38.2, 3.2, 5.0, 3.2, 3.0, -0.3, -4.2), st(-32, 3.8, 5.6, 3.8, 4.6, 0, -4.8), st(-23, 3.8, 5.6, 3.8, 4.8, 0, -4.9)]), S, 0, 0); add('navy', loft([st(-30.4, 3.9, 5.75, 3.9, 4.85, 0, -4.98), st(-28, 3.9, 5.75, 3.9, 4.92, 0, -5.02)]), S, 0, 0);
  add('dark', loft([st(-23.6, 4.0, 5.9, 4.0, 5.1, 0, -5.2), st(-22, 4.0, 5.9, 4.0, 5.1, 0, -5.2)]), S, 0, 0); add('steel', loft([st(-22.2, 3.8, 5.6, 3.8, 4.8, 0, -4.9), st(10, 3.8, 5.6, 3.8, 4.8, 0, -4.9)]), S, 0, 0); add('rust', loft([st(9.8, 3.9, 5.7, 3.9, 4.95, 0, -5.0), st(32, 3.6, 5.6, 3.6, 4.6, 0, -4.8)]), S, 0, 0);
  // what holds them together
  add('dark', loft([st(-20, 4.6, 5.4, 4.6, 2.6, 0, -3.0), st(34, 4.6, 5.4, 4.6, 3.4, 0, -3.4)])); scoop(K, 0, -0.2, -21, 8.4, 4.6, 7); neon(new THREE.PlaneGeometry(6.6, 3.0), 0x2f8a2c, 0, -0.2, -21.06);
  girder(K, 0, 0.4, -36, -29, 10.5, 3.4, 0.9, 1); for (const z of [-17, -9, 27]) { boxAt(K, 'yellow', 13, 0.7, 1.4, 0, 4.7, z, 0, z === -9 ? 0.06 : 0); } add('brass', pipe([[-5, 4.6, -13], [-2.4, 5.4, -12.6], [2.4, 5.4, -13.4], [5.4, 4.6, -13]], 0.6)); 
  crate(K, 'teal', -2.2, 4.4, -4, 4.6, 3.4, 7, 0.0); crate(K, 'rust', 2.8, 4.2, -3.2, 4.2, 3.0, 6, 0.02, 'yellow');
  bridge(K, 0, 3.4, 14, 5.2, 9.2, 14, 'rust'); mast(K, 2.6, 11.8, 17, 7, 0.6); add('steel', new THREE.CylinderGeometry(2.6, 0.7, 1.0, 14), -2.4, 14.6, 17, 0.7, 0, 0.3); boxAt(K, 'dark', 0.6, 3, 0.6, -2.4, 12.9, 17.3);
  // engines: one giant, two mediums, two small
  engine(K, P, 0.4, 4.7, 30, 56, ['steel']); engine(K, 7.6, 2.0, 2.6, 30, 49, ['rust'], 'steel', 'brass'); engine(K, 12.8, -1.4, 3.0, 29, 50, ['white'], 'navy'); nozzle(K, -1.6, -0.4, 40, 1.9, 7); nozzle(K, 2.6, 0.6, 39, 1.6, 6);
  // flank armour and turret plates
  for (const s of [-1, 1]) { for (const z of [-16, 4, 24]) add(s < 0 ? 'steel' : 'maroon', new THREE.CylinderGeometry(z === 4 ? 3.5 : 3.1, z === 4 ? 4.1 : 3.7, 0.9, 12).rotateZ(-PI / 2 * s), s * 15.5, 0.5, z); neon(new THREE.BoxGeometry(0.3, 0.6, 9), 'team', s * 15.62, 0.4, -6); neon(new THREE.BoxGeometry(0.3, 0.6, 8), 'team', s * 15.62, 0.4, 14); }
  exhausts(K, -1, 4, 14.6, 2.4, -34, 2.8); exhausts(K, 1, 3, 14.8, 2.4, -6, 2.6);
  // fins, patches, lines
  add('maroon', plate([[0, 0], [9, 7], [9, 11], [0, 11]], 0.7, 0.14), P - 1.6, 4.4, 24, 0, 0, PI / 2 + 0.24); neon(new THREE.BoxGeometry(0.22, 0.22, 10.4).rotateX(-0.92), NEON, P - 2.8, 9.0, 27.2, 0, 0, 0.24); add('white', plate([[0, 0], [6, 4.6], [6, 8], [0, 8.6]], 0.7, 0.14), S + 1.8, 4.4, 24, 0, 0, PI / 2 - 0.26); add('navy', plate([[3.4, 2.7], [4.6, 3.6], [4.6, 8.0], [3.4, 8.2]], 1.0, 0.01), S + 1.8, 4.4, 24, 0, 0, PI / 2 - 0.26);
  boxAt(K, 'steel', 5, 0.4, 8, P + 0.4, 4.9, -9, 0, 0.14); boxAt(K, 'teal', 4, 0.4, 5, P - 0.4, 4.9, 6, 0, -0.1); boxAt(K, 'rust', 5, 0.4, 7, S, 4.9, -14, 0, -0.12); boxAt(K, 'yellow', 5.6, 0.4, 1.4, S, 5.0, 3); boxAt(K, 'yellow', 0.4, 2.6, 1.2, P - 4.2, 2.6, -26, 0, 0, -0.45); boxAt(K, 'bone', 0.4, 2.6, 6, S + 4.9, -2.9, 14, 0, 0, -0.45);
  tube(K, [[P - 5.3, -1.4, -34], [P - 5.8, -1.6, -20], [P - 5.75, -1.8, 30]], 0.2); tube(K, [[S + 5.75, -1.8, -20], [S + 5.8, -1.8, 4], [S + 5.8, -1.8, 28]], 0.2);
  const out = K.finish(), rules = { elMin: -6, elMax: 90, cones: [[0, 0, -1, 25], [0, 0, 1, 25]] }, defs = [];
  for (const [s, mount, name] of [[1, 'starboard', 'STBD'], [-1, 'port', 'PORT']]) for (const [z, k] of [[-16, 1], [4, 2], [24, 3]]) defs.push({ id: `${mount}${k}`, label: `${name} ${k}`, mount, pos: [s * 15.8, 0.5, z], scale: k === 2 ? 1.6 : 1.4, barrels: k === 2 ? 3 : 2, heavy: k === 2, rules });
  out.turrets = mountTurrets(out.body, out.M, ZERO, defs); out.length = 112;
  return out;
}

// ---- BOOTLEG: the freighter. A tug's head on a long girder hung with whatever is worth moving, no two boxes the same ----
export function buildBootleg(accent) {
  const K = kit(accent), { add, neon } = K;
  add('dark', loft([st(-45, 1.8, 3.0, 2.0, -0.4, -1.2, -2.8), st(-41, 3.2, 4.8, 3.2, 1.4, -0.8, -3.8)])); add('maroon', loft([st(-41.2, 3.2, 4.8, 3.2, 1.4, -0.8, -3.8), st(-33, 4.6, 6.6, 4.4, 4.0, -0.4, -4.6), st(-24, 4.4, 6.2, 4.2, 4.6, 0, -4.4)]));
  add('dark', loft([st(-24.4, 4.7, 6.6, 4.5, 4.9, 0, -4.7), st(-22.8, 4.7, 6.6, 4.5, 4.9, 0, -4.7)])); bridge(K, 0, 3.4, -31.4, 4.2, 6.0, 9.6, 'rust'); mast(K, 2.8, 8.6, -29, 5.4, 0.5); scoop(K, 0, -2.4, -43.6, 4.2, 1.9, 6);
  boxAt(K, 'steel', 0.4, 2.8, 5, -6.0, 1.6, -31, 0, 0.1, -0.35); boxAt(K, 'teal', 0.4, 2.8, 4, 6.0, 1.6, -29, 0, 0, 0.35); neon(new THREE.BoxGeometry(0.3, 0.6, 6), 'team', -6.75, -0.5, -30); neon(new THREE.BoxGeometry(0.3, 0.6, 6), 'team', 6.75, -0.5, -30); exhausts(K, -1, 3, 5.6, -2.2, -36, 2.4);
  girder(K, 0, 0, -23, 24, 4.4, 4.4, 0.8, 9); neon(new THREE.BoxGeometry(0.5, 0.5, 46), NEON, 0, 0, 0.5);
  // clamps, then the goods
  for (const z of [-21, -10.4, 0.4, 11, 21.4]) { const f = (w, h) => [[0, h], [w - 2.4, h], [w, h - 2.4], [w, -h + 2.4], [w - 2.4, -h], [0, -h]]; add(z === 0.4 ? 'yellow' : 'steel', loft([[z - 0.5, f(5.6, 5.6)], [z + 0.5, f(5.6, 5.6)]])); }
  const goods = [['rust', 0, 5.8, -15.8, 8, 6, 9], ['teal', 6.0, 0.2, -16, 6, 8, 8.6], ['steel', -5.8, 0, -15.6, 5.6, 9, 9], ['yellow', 0, -5.6, -15.8, 7, 5.4, 8], ['steel', 0, 6.4, -5, 9, 7.2, 9], ['maroon', 5.7, -0.3, -5, 5.6, 9, 9.2], ['rust', -6.2, 0.4, -5, 6.4, 7.4, 8.4], ['teal', 0, -5.8, -5, 8, 5.8, 9.2],
    ['maroon', 0, 5.4, 5.8, 7, 5, 8.6], ['rust', 0, -5.8, 5.6, 9, 6, 9], ['steel', 6.3, 0.6, 16.2, 6.6, 8.4, 8.6], ['rust', 0, 6.0, 16.4, 8.6, 6.4, 9], ['maroon', 0, -5.4, 16, 7, 5, 8.4], ['yellow', -5.6, -0.4, 16.2, 5.4, 7, 7.6]];
  goods.forEach(([key, x, y, z, w, h, d], i) => crate(K, key, x, y, z, w, h, d, (i % 3 - 1) * 0.035, key === 'yellow' || i % 4 ? 'dark' : 'yellow'));
  // in place of one box, a tank of something that glows; in place of another, most of an Authority engine
  add('steel', turned([[1.4, -4.2], [2.7, -3.2], [2.7, 3.2], [1.4, 4.2]], 14), 5.6, 0, 5.8); neon(turned([[2.76, -1.7], [2.76, 1.7]], 14), (a, b) => (b > 1.2 ? 0xc8ff4a : NEON), 5.6, 0, 5.8); for (const z of [-1.9, 0, 1.9]) add('dark', torusZ(2.8, 0.22, 4, 16), 5.6, 0, 5.8 + z);
  engine(K, -5.8, 0.2, 2.5, 0.4, 13.4, ['white'], 'navy'); add('navy', turned([[2.66, 3.4], [2.66, 4.8]], 16), -5.8, 0.2, 0);
  // the stern
  add('rust', loft([st(22.6, 4.6, 7.0, 4.4, 5.0, 0, -4.8), st(31, 4.4, 6.8, 4.2, 4.6, 0, -4.4), st(35, 3.2, 5.2, 3.2, 3.4, 0, -3.2)])); add('dark', loft([st(22.2, 4.8, 7.3, 4.6, 5.3, 0, -5.1), st(23.6, 4.8, 7.3, 4.6, 5.3, 0, -5.1)]));
  engine(K, 8.2, 0.4, 3.9, 23, 45, ['steel', 'rust']); engine(K, -7.6, 1.8, 2.2, 24, 41, ['steel'], 'steel', 'brass'); engine(K, -7.0, -2.9, 1.9, 25, 40, ['maroon']); nozzle(K, 0, 0, 40, 2.4, 6.4); add('brass', pipe([[3, 4.8, 23.4], [5, 6.2, 25], [7.2, 6.0, 28.6], [8, 4.6, 32]], 0.5));
  add('maroon', plate([[0, 0], [6.6, 5], [6.6, 8.4], [0, 8.4]], 0.6, 0.12), -2.8, 4.2, 24.6, 0, 0, PI / 2 + 0.24); neon(new THREE.BoxGeometry(0.2, 0.2, 7.6).rotateX(-0.92), NEON, -3.8, 7.6, 26.9, 0, 0, 0.24); neon(new THREE.BoxGeometry(0.3, 0.7, 6), 'team', 12.35, 0.4, 32); neon(new THREE.BoxGeometry(0.3, 0.6, 5), 'team', -9.95, 1.8, 30);
  boxAt(K, 'dark', 3.4, 1.2, 3.4, 0, 5.3, -23.5);
  const out = K.finish();
  out.turrets = mountTurrets(out.body, out.M, ZERO, [{ id: 'dorsal', label: 'DORSAL', mount: 'top', pos: [0, 6, -23.5], scale: 0.8, rules: { elMin: -6, elMax: 90, cones: [] } }]);
  out.length = 90;
  return out;
}
