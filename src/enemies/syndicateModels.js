// ---------------------------------------------------------------------------
// syndicateModels.js - the Off-Beat Syndicate's own fighters: crooked hot rods, half 1930s getaway car, half brass band, bolted
// together from whatever fell off somebody else's ship. Green neon under a brass horn for an engine. Each is shaped like its name:
//   SCAT light        a loud little singer: an old stage microphone for a nose and one huge horn, off to one side
//   SHUFFLE fighter   a sedan with a hand of cards for one wing and a stolen Sawtooth wing for the other
//   LOWDOWN bomber    a low-slung bootlegger: sedan grille, fat mudguards over the guns, a tuba in the back, the barrel underneath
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
// The engine: a brass horn blowing green. (x, y, z) = the middle of its mouth, R = mouth radius, L = length forward from there
function horn(K, x, y, z, R, L, rx = 0, ry = 0) {
  const pr = [], N = 7; for (let i = 0; i <= N; i++) { const t = i / N; pr.push([R * (0.36 + 0.12 * t + 0.52 * t ** 5), -L + L * t]); }
  K.add('brass', turned(pr, 18), x, y, z, rx, ry); K.add('brassIn', turned(pr.slice(3).map(([r, zz]) => [r * 0.96, zz + 0.01]), 18, true), x, y, z, rx, ry);
  K.add('brass', torusZ(R, R * 0.07, 6, 24), x, y, z, rx, ry);
  const at = new THREE.Vector3(0, 0, -L * 0.72).applyEuler(new THREE.Euler(rx, ry, 0));
  K.add('dark', torusZ(R * 0.42, R * 0.09, 6, 16), x + at.x, y + at.y, z + at.z, rx, ry);
  const fire = lamp(R * 0.7, 10, 18).scale(1, 1, 0.62).translate(0, 0, -R * 0.12);
  K.neon(fire, (a, b, c) => { const d = Math.hypot(a, b) / R; return c < -R * 0.12 ? 0x2c7a1c : d < 0.2 ? 0xf6ffd0 : d < 0.4 ? 0xc8ff4a : d < 0.55 ? NEON : 0x4fb026; }, x, y, z, rx, ry);
}
// a 1930s radiator grille facing forward, w wide, h high, centred on (x, y), front at z
function grille(K, x, y, z, w, h, bars, rx = 0) {
  const sh = (k) => plate([[-w * 0.5 * k, h * 0.38 * k], [-w * 0.36 * k, h * 0.5 * k], [w * 0.36 * k, h * 0.5 * k], [w * 0.5 * k, h * 0.38 * k], [w * 0.38 * k, -h * 0.5 * k], [-w * 0.38 * k, -h * 0.5 * k]], 0.22, 0.04).rotateX(-PI / 2);
  K.add('brass', sh(1), x, y, z + 0.1, rx); K.add('dark', sh(0.84), x, y, z - 0.02, rx);
  for (let i = 0; i < bars; i++) { const t = bars === 1 ? 0 : i / (bars - 1) * 2 - 1; K.add('cream', rbox(w * 0.045, h * (0.8 - Math.abs(t) * 0.1), 0.1, 0.02), x + t * w * 0.3, y, z - 0.18, rx, 0, -t * 0.12); }
}
function headlight(K, x, y, z, r, colour, key = 'brass') {
  K.add(key, turned([[0.01, r * 1.7], [r * 0.6, r * 1.3], [r * 0.95, r * 0.5], [r * 1.05, 0]], 14), x, y, z); K.add('dark', torusZ(r, r * 0.16, 6, 14), x, y, z);
  K.neon(lamp(r * 0.95, 6).scale(1, 1, 0.4), (a, b) => (Math.hypot(a, b) < r * 0.5 ? 0xfffbe0 : colour), x, y, z);
}
// a car cab: windows lit green from inside, held by pillars, under a rounded roof. rows as car(): [z, half width, height]
function cab(K, x, y, z, w, h, L, paint) {
  const half = (ww, y0, y1) => [[0, y1], [ww * 0.9, y1], [ww, y0], [0, y0]];
  K.neon(loft([[-L * 0.5, half(w * 0.86, 0, 0.05)], [-L * 0.24, half(w * 0.86, 0, h * 0.8)], [L * 0.36, half(w * 0.88, 0, h * 0.8)], [L * 0.5, half(w * 0.8, 0, h * 0.5)]]),
    (a, b, c) => (b > h * 0.52 ? 0x14402c : b > h * 0.3 ? 0x2f8a2c : NEON), x, y, z);
  K.add(paint, loft([[-L * 0.3, [[0, h * 0.94], [w * 0.7, h * 0.92], [w * 0.92, h * 0.76], [0, h * 0.74]]], [-L * 0.05, [[0, h * 1.14], [w * 0.62, h * 1.1], [w * 0.95, h * 0.78], [0, h * 0.74]]],
    [L * 0.32, [[0, h * 1.08], [w * 0.6, h * 1.02], [w * 0.95, h * 0.76], [0, h * 0.74]]], [L * 0.54, [[0, h * 0.5], [w * 0.5, h * 0.46], [w * 0.88, h * 0.3], [0, 0]]]]), x, y, z);
  const slope = Math.atan2(h * 0.78, L * 0.26), len = Math.hypot(h * 0.78, L * 0.26);
  for (const s of [-0.86, 0, 0.86]) K.add('dark', rbox(0.1, 0.1, len, 0.02), x + s * w * 0.95, y + h * 0.42, z - L * 0.37, -slope);
  for (const s of [-1, 1]) for (const zz of [-0.22, 0.1, 0.38]) K.add('dark', rbox(0.1, h * 0.84, 0.13, 0.02), x + s * w * 0.87, y + h * 0.4, z + L * zz, 0, 0, s * 0.06);
  K.add('dark', loft([[-L * 0.54, half(w * 0.92, -0.1, 0.06)], [L * 0.54, half(w * 0.92, -0.1, 0.06)]]), x, y, z);
}
function gun(K, x, y, z, r, L) { K.add('dark', cylZ(r, r * 1.15, L, 8), x, y, z + L / 2); K.add('brass', turned([[r * 1.2, 0.7], [r * 1.25, 0.25], [r * 2.1, 0]], 10), x, y, z); K.add('dark', cylZ(r * 1.9, r * 1.9, 0.06, 10), x, y, z + 0.04); }
// hazard stripes painted across a flat panel lying on the wing (x0..x1 by z0..z1 at height y)
function hazard(K, x0, x1, z0, z1, y, n) {
  const step = (x1 - x0) / n, sl = step * 0.9;
  for (let i = 0; i < n; i++) { const a = x0 + i * step; K.add('yellow', plate([[a, z0], [a + step * 0.5, z0], [a + step * 0.5 + sl * 0.5, z1], [a + sl * 0.5, z1]], 0.03, 0.01), 0, y, 0); }
}
// a neon tube on a bent wire
const tube = (K, pts, r = 0.06, colour = NEON) => K.neon(pipe(pts, r, 12, 5), colour);
const SUITS = {
  diamond: flatShape([[0, 0.62], [0.42, 0], [0, -0.62], [-0.42, 0]]),
  spade: flatShape([[0, 0.62], [0.24, 0.26], [0.48, 0.0], [0.44, -0.24], [0.2, -0.28], [0.07, -0.18], [0.2, -0.58], [-0.2, -0.58], [-0.07, -0.18], [-0.2, -0.28], [-0.44, -0.24], [-0.48, 0.0], [-0.24, 0.26]]),
  heart: flatShape([[0, -0.6], [0.44, -0.02], [0.48, 0.28], [0.3, 0.48], [0.1, 0.44], [0, 0.26], [-0.1, 0.44], [-0.3, 0.48], [-0.48, 0.28], [-0.44, -0.02]]),
};

const fighterTurrets = (out, defs) => mountTurrets(out.body, out.M, ZERO, defs.map((d) => ({ dmg: 0.5, rules: { elMin: -8, elMax: 90, cones: [[0, 0, -1, 32]] }, ...d })));

// ---- SCAT: a stage microphone with an engine. One huge horn off to the right, everything else hung on the left to balance it ----
export function buildScat(accent) {
  const K = kit(accent), { add, neon } = K;
  // the microphone: a ribbed chrome capsule in a brass band
  add('dark', turned([[0.01, -6.7], [0.5, -6.55], [0.78, -6.1], [0.84, -5.4], [0.76, -4.7], [0.5, -4.3]], 16));
  for (let i = 0; i < 6; i++) { const a = i / 6 * PI; add('steel', new THREE.TorusGeometry(1, 0.075, 4, 18).rotateY(PI / 2).scale(1, 0.88, 1.22), 0, 0, -5.5, 0, 0, a); }
  add('brass', torusZ(0.88, 0.13, 6, 20), 0, 0, -5.5); for (const [r, z] of [[0.62, -6.38], [0.83, -5.98], [0.84, -5.0], [0.66, -4.6]]) add('steel', torusZ(r, 0.07, 4, 16), 0, 0, z);
  add('brass', turned([[0.85, -4.75], [0.72, -4.4], [0.62, -3.9], [0.8, -3.6]], 16));
  // body: a turquoise hot-rod shell with a rusty tail welded on
  add('teal', loft([car(-3.9, 0.62, -0.5, 0.42, 0.25), car(-2.6, 0.92, -0.7, 0.62, 0.3), car(-0.4, 1.05, -0.75, 0.72, 0.3), car(0.9, 1.0, -0.75, 0.7, 0.3)]));
  add('dark', loft([car(0.86, 1.08, -0.82, 0.78, 0.3), car(1.12, 1.08, -0.82, 0.78, 0.3)]));
  add('rust', loft([car(1.1, 0.98, -0.75, 0.68, 0.3), car(3.4, 0.8, -0.6, 0.6, 0.25), car(4.7, 0.45, -0.35, 0.4, 0.15)]), 0, 0.02, 0);
  add('yellow', rbox(0.05, 0.5, 1.2, 0.02), -1.05, 0.0, -0.6); add('steel', rbox(0.9, 0.06, 1.2, 0.02), -0.2, 0.68, 2.2, -0.05, 0.25);
  cab(K, -0.1, 0.62, -1.5, 0.92, 1.0, 2.9, 'maroon');
  // the horn, and the valves and pipework feeding it
  add('dark', cylZ(0.72, 0.6, 1.0, 14), 1.35, 0.1, -0.5); add('steel', turned([[0.55, -1.15], [0.8, -0.95], [0.8, -0.65]], 16), 1.35, 0.1, 0.0);
  neon(new THREE.CircleGeometry(0.5, 16), 0x2f8a2c, 1.35, 0.1, -1.02);
  add('rust', cylZ(0.74, 0.7, 1.9, 14), 1.35, 0.1, 0.8);
  horn(K, 1.35, 0.1, 5.7, 1.5, 4.4);
  for (let i = 0; i < 3; i++) { add('brass', new THREE.CylinderGeometry(0.17, 0.17, 0.9, 10), 1.35, 0.95, 0.4 + i * 0.5); add('cream', new THREE.CylinderGeometry(0.13, 0.13, 0.14, 10), 1.35, 1.46 - (i === 1 ? 0.12 : 0), 0.4 + i * 0.5); }
  // left: a plank wing with hazard paint and a gun on its end. right: a clean swept wing, lifted off an Authority ship
  add('rust', plate([[0.8, -0.9], [4.1, -0.6], [4.1, 0.8], [0.8, 1.3]], 0.17, 0.04), 0, -0.15, 0, 0, 0, 0.05, -1, 1, 1);
  hazard(K, -3.7, -1.5, -0.55, 0.75, -0.0, 4); add('dark', rbox(0.25, 0.4, 2.0, 0.05), -4.2, -0.3, 0.1); gun(K, -4.2, -0.5, -3.2, 0.11, 2.9);
  neon(rbox(0.12, 0.2, 1.7, 0.02), 'team', -4.38, -0.26, 0.15);
  add('white', plate([[1.9, 0.0], [4.5, 2.5], [4.5, 3.6], [1.9, 2.4]], 0.18, 0.04), 0, -0.1, 0, 0, 0, 0.12);
  add('navy', plate([[2.3, 0.6], [4.3, 2.55], [4.3, 2.9], [2.3, 1.1]], 0.24, 0.01), 0, -0.1, 0, 0, 0, 0.12); neon(rbox(0.14, 0.2, 1.2, 0.02), 'team', 4.52, 0.44, 3.05, 0, 0, 0.12);
  gun(K, 0.95, -0.75, -4.4, 0.11, 3.4); add('dark', rbox(0.35, 0.3, 1.4, 0.05), 0.9, -0.66, -1.4);
  // a jerrycan strapped underneath, and a little second pipe
  add('yellow', cylZ(0.42, 0.42, 2.4, 12), -0.8, -1.05, 0.5); for (const z of [-0.2, 1.2]) add('dark', torusZ(0.44, 0.06, 5, 14), -0.8, -1.05, z);
  add('brass', pipe([[-0.9, 0.1, 1.4], [-1.5, 0.1, 1.9], [-1.55, 0.1, 2.8], [-1.5, 0.15, 4.4]], 0.2)); neon(new THREE.SphereGeometry(0.17, 8, 6), NEON, -1.5, 0.15, 4.42);
  // the crooked tail fin, with a neon quaver on it
  add('maroon', plate([[0, 0], [2.3, 1.5], [2.3, 2.5], [0, 2.2]], 0.14, 0.04), -0.45, 0.55, 2.3, 0, 0, PI / 2 + 0.14);
  tube(K, [[-0.72, 1.35, 3.3], [-0.84, 2.0, 3.45], [-0.95, 2.6, 3.6]], 0.05); tube(K, [[-0.95, 2.6, 3.6], [-0.92, 2.42, 3.95], [-0.86, 2.12, 4.05]], 0.05); neon(new THREE.SphereGeometry(0.2, 10, 8), NEON, -0.7, 1.32, 3.15, 0, 0, 0, 0.4, 0.8, 1);
  tube(K, [[-1.08, 0.3, -3.0], [-1.12, 0.32, -1.6], [-1.1, 0.3, 0.7]], 0.045);
  add('dark', rbox(0.05, 1.5, 0.05, 0.01), 0.3, 1.3, 1.6, 0, 0, -0.35);
  return K.finish();
}

// ---- SHUFFLE: a getaway car between two engines that don't match, a hand of cards for one wing, somebody else's wing for the other ----
export function buildShuffle(accent) {
  const K = kit(accent), { add, neon } = K;
  // bonnet, cabin, boot
  add('maroon', loft([car(-7.6, 0.8, -0.75, 0.55, 0.3), car(-6.6, 0.98, -0.9, 0.72, 0.35), car(-3.4, 1.3, -0.95, 0.85, 0.4)]));
  add('dark', loft([car(-3.45, 1.4, -1.02, 0.92, 0.4), car(-3.2, 1.4, -1.02, 0.92, 0.4)]));
  add('rust', loft([car(-3.2, 1.36, -1.0, 0.88, 0.35), car(1.0, 1.4, -1.05, 0.95, 0.35), car(3.8, 1.25, -0.95, 0.9, 0.35), car(5.2, 0.8, -0.6, 0.6, 0.3)]));
  grille(K, 0, -0.1, -7.72, 1.7, 1.55, 5);
  headlight(K, -1.15, 0.2, -7.05, 0.42, AMBER); headlight(K, 1.12, 0.12, -7.1, 0.34, NEON, 'steel');
  add('brass', rbox(0.07, 0.1, 3.6, 0.02), 0, 0.76, -5.1, -0.075); add('steel', rbox(2.5, 0.22, 0.24, 0.06), 0, -0.98, -7.75, 0, 0, 0.05);   // bonnet line, a bent bumper
  cab(K, 0, 0.86, -2.0, 1.22, 1.35, 3.9, 'maroon');
  // hot-rod exhausts out of both sides of the bonnet
  for (const s of [-1, 1]) for (let i = 0; i < (s < 0 ? 4 : 3); i++) {
    const z = -6.0 + i * 0.62; add('brass', pipe([[s * 0.9, 0.35, z], [s * 1.45, 0.3, z + 0.1], [s * 1.6, -0.1, z + 0.6], [s * 1.62, -0.3 - i * 0.02, z + 1.7]], 0.13, 6, 5)); neon(new THREE.SphereGeometry(0.11, 5, 3), NEON, s * 1.62, -0.31 - i * 0.02, z + 1.72);
  }
  add('steel', rbox(1.1, 0.08, 1.4, 0.02), 0.7, 0.98, 1.0, 0, 0.2, -0.04); add('bone', rbox(0.08, 1.0, 1.9, 0.02), 1.4, -0.05, 1.7, 0.07); add('gold', rbox(0.1, 0.14, 1.9, 0.02), 1.41, 0.42, 1.67, 0.07);
  // struts out to the engines
  add('dark', plate([[-3.6, -0.3], [3.6, -0.6], [3.6, 1.7], [-3.6, 1.5]], 0.42, 0.06), 0, -0.1, 0.4);
  // left: a clean Authority engine, stripes and all, already dented and patched
  add('white', turned([[0.6, -3.2], [0.8, -2.6], [0.82, 1.5], [0.66, 4.0]], 16), -3.6, 0, 0.4); add('navy', turned([[0.835, -1.6], [0.84, -1.0]], 16), -3.6, 0, 0.4); add('navy', turned([[0.835, 0.6], [0.84, 0.95]], 16), -3.6, 0, 0.4);
  add('dark', torusZ(0.62, 0.12, 6, 16), -3.6, 0, -2.8); add('dark', cylZ(0.5, 0.58, 0.8, 12), -3.6, 0, -2.4); add('rust', rbox(0.9, 0.08, 1.2, 0.02), -3.75, 0.82, 0.3, 0, 0.3);
  horn(K, -3.6, 0, 6.0, 0.95, 2.4);
  // right: the big one, home made
  add('steel', turned([[0.75, -3.4], [1.0, -2.9], [1.02, 0.4]], 16), 3.6, 0, 0.4); add('rust', turned([[1.02, 0.4], [0.98, 1.2], [0.72, 2.9]], 16), 3.6, 0, 0.4);
  for (const z of [-2.2, 0.8]) add('yellow', torusZ(1.03, 0.11, 6, 18), 3.6, 0, z);
  add('dark', turned([[0.72, 0], [0.2, 0.5], [0.01, 0.5]], 14, true), 3.6, 0, -3.0); add('dark', torusZ(0.78, 0.12, 6, 16), 3.6, 0, -3.0);
  horn(K, 3.6, 0, 6.6, 1.35, 3.6);
  gun(K, -3.6, -1.05, -5.6, 0.13, 3.8); gun(K, 3.6, -1.25, -5.4, 0.16, 3.8); add('dark', rbox(0.4, 0.5, 2.0, 0.08), -3.6, -0.95, -1.2); add('dark', rbox(0.5, 0.5, 2.2, 0.08), 3.6, -1.1, -1.2);
  // left wing: a hand of cards, fanned
  const wC = 0.98, lC = 4.3, c = 0.22;
  [['heart', RED], ['spade', INK], ['diamond', RED]].forEach(([suit, colour], i) => {   // front card first; each one behind sits higher and further back
    const turn = -0.12 + i * 0.5, at = [-3.85, 0.1 + i * 0.1, 0.2 + i * 0.12, 0, turn, -0.04 - i * 0.24, 1, 1, 1];
    const card = (o, t) => plate([[-lC - o, -wC + c], [-lC + c, -wC - o], [0.4, -wC - o], [0.4, wC + o], [-lC + c, wC + o], [-lC - o, wC - c]], t, 0.02);
    add('dark', card(0.07, 0.07), ...at); add('cream', card(-0.03, 0.13), ...at);
    const mark = (fx, fz, k) => { for (const yy of [0.1, -0.1]) neon(new THREE.ShapeGeometry(SUITS[suit]).scale(k, k, 1).rotateZ(PI / 2).rotateX(-PI / 2).translate(fx, yy, fz), colour, ...at); };
    mark(-lC + 1.45, 0, 1.2); mark(-lC + 0.45, wC - 0.38, 0.42); mark(-lC + 0.45, -wC + 0.38, 0.42);
    neon(rbox(0.12, 0.2, wC * 1.5, 0.02).translate(-lC - 0.1, 0, 0), 'team', ...at);
  });
  // right wing: sawn off a Sawtooth, its stripes painted over with hazard yellow
  add('violet', plate([[4.3, -1.3], [7.7, 1.1], [7.7, 2.6], [6.9, 2.0], [6.9, 3.0], [6.1, 2.3], [6.1, 3.3], [5.2, 2.5], [4.3, 2.6]], 0.2, 0.05), 0, 0, 0, 0, 0, 0.07);
  for (let i = 0; i < 4; i++) add('yellow', plate([[4.9 + i * 0.62, -0.35 + i * 0.44], [5.2 + i * 0.62, -0.14 + i * 0.44], [5.2 + i * 0.62, 1.5 + i * 0.16], [4.9 + i * 0.62, 1.5 + i * 0.16]], 0.36, 0.01), 0, 0, 0, 0, 0, 0.07);
  neon(rbox(0.13, 0.2, 1.4, 0.02), 'team', 7.75, 0.55, 1.85, 0, 0, 0.07);
  // tail fins that never met before
  add('white', plate([[0, 0], [2.4, 1.3], [2.4, 2.2], [0, 2.1]], 0.14, 0.04), -3.6, 0.6, 2.2, 0, 0, PI / 2 + 0.1); add('navy', plate([[1.5, 0.8], [2.0, 1.1], [2.0, 2.22], [1.5, 2.2]], 0.2, 0.01), -3.6, 0.6, 2.2, 0, 0, PI / 2 + 0.1);
  add('rust', plate([[0, 0], [1.5, 0.3], [1.9, 1.0], [1.7, 2.4], [0, 2.4]], 0.16, 0.04), 3.6, 0.85, 1.6, 0, 0, PI / 2 - 0.16);
  tube(K, [[-1.45, 0.3, -3.0], [-1.5, 0.32, -0.6], [-1.42, 0.3, 3.6]], 0.05); tube(K, [[1.45, 0.62, -3.0], [1.5, 0.6, -0.6], [1.42, 0.62, 3.6]], 0.05);
  // the boot: a turret bolted through the lid
  add('steel', rbox(1.8, 0.5, 1.8, 0.1), 0, 1.05, 2.8, 0, 0.12); add('yellow', rbox(1.9, 0.12, 0.3, 0.03), 0, 1.22, 1.85, 0, 0.12);
  const out = K.finish();
  out.turrets = fighterTurrets(out, [{ id: 'tail', label: 'TAIL', mount: 'top', pos: [0, 1.3, 2.8], scale: 0.42 }]);
  return out;
}

// ---- LOWDOWN: a bootlegger's low rider. A fat tank behind a sedan face, mudguards over the guns, a tuba in the back and the barrel underneath ----
export function buildLowdown(accent) {
  const K = kit(accent), { add, neon } = K;
  // the tank
  add('rust', turned([[1.75, -4.6], [2.1, -3.9], [2.2, -1.5], [2.2, 3.2], [2.0, 4.8], [1.4, 5.8], [0.01, 5.9]], 20), 0, 0, 0, 0, 0, 0, 1.12, 0.92, 1);
  for (const z of [-2.6, 0.2, 3.0]) add('yellow', torusZ(2.22, 0.17, 6, 24), 0, 0, z, 0, 0, 0, 1.12, 0.92, 1);
  // the face: a long low bonnet with a big grille, bug eyes and a bumper
  add('maroon', loft([car(-8.3, 1.15, -1.25, 0.75, 0.4), car(-7.2, 1.45, -1.45, 1.0, 0.5), car(-4.6, 1.95, -1.6, 1.35, 0.6), car(-3.6, 2.05, -1.6, 1.45, 0.6)]));
  add('dark', loft([car(-4.0, 2.14, -1.7, 1.52, 0.6), car(-3.65, 2.2, -1.75, 1.58, 0.6)]));
  grille(K, 0, -0.2, -8.42, 2.4, 2.1, 7); add('steel', rbox(4.4, 0.3, 0.32, 0.08), 0, -1.4, -8.4, 0, 0, -0.03); for (const s of [-1, 1]) add('steel', rbox(0.22, 0.75, 0.3, 0.06), s * 0.8, -1.3, -8.55);
  headlight(K, -1.72, 0.35, -7.5, 0.56, AMBER); headlight(K, 1.72, 0.35, -7.5, 0.56, AMBER);
  add('brass', rbox(0.1, 0.14, 3.6, 0.03), 0, 1.12, -6.2, -0.13);
  cab(K, 0, 1.4, -3.2, 1.7, 1.45, 4.0, 'maroon');
  // mudguards: long teardrops over the guns, one of them off another car
  for (const s of [-1, 1]) {
    const x = s * 5.0, y = s < 0 ? -0.75 : -0.35, key = s < 0 ? 'maroon' : 'teal';
    add(s < 0 ? 'dark' : 'steel', plate([[1.8, -2.2], [5.2, -1.6], [5.2, 2.2], [1.8, 3.0]], 0.5, 0.06), 0, y * 0.5, 0, 0, 0, s < 0 ? 0.1 : 0.03, s, 1, 1);
    const f = (z, w, t) => [z, [[0, t], [w * 0.6, t * 0.86], [w * 0.95, t * 0.45], [w, -0.35], [w * 0.8, -0.35], [0, -0.3]]];
    add(key, loft([f(-3.6, 0.35, 0.1), f(-2.9, 0.85, 0.75), f(-1.4, 1.1, 1.15), f(0.6, 1.05, 1.0), f(2.8, 0.7, 0.5), f(4.6, 0.15, 0.02)]), x, y, 0);
    add('dark', cylZ(0.62, 0.62, 3.0, 12), x, y - 0.4, -0.9); add('brass', torusZ(0.64, 0.1, 6, 14), x, y - 0.4, -2.4); gun(K, x, y - 0.4, -6.2, 0.22, 4.2);
    neon(rbox(0.14, 0.26, 2.6, 0.03), 'team', x + s * 1.1, y - 0.12, -0.3); 
  }
  // running boards full of exhaust
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const z = -7.0 + i * 0.75; add('brass', pipe([[s * 1.4, 0.3, z], [s * 2.15, 0.2, z + 0.15], [s * 2.45, -0.5, z + 0.7], [s * 2.55, -0.9, z + 2.0]], 0.17, 6, 5)); neon(new THREE.SphereGeometry(0.15, 5, 3), NEON, s * 2.55, -0.91, z + 2.03); }
  // the tuba: a coil of brass on the tank's back feeding one enormous horn
  horn(K, 0.75, 0.75, 8.4, 2.35, 4.6, -0.1);
  add('brass', new THREE.TorusGeometry(1.35, 0.3, 6, 20), 2.5, 0.9, 2.2, 0, PI / 2 - 0.12, 0); add('brass', new THREE.TorusGeometry(0.85, 0.2, 5, 16), 2.72, 0.9, 2.2, 0, PI / 2 - 0.12, 0);
  add('brass', pipe([[2.45, 2.2, 2.2], [2.0, 2.25, 3.0], [1.2, 1.7, 3.8], [0.8, 0.9, 4.6]], 0.3)); for (let i = 0; i < 3; i++) add('steel', new THREE.CylinderGeometry(0.17, 0.17, 1.2, 10), 2.72, 0.9, 1.75 + i * 0.45);
  horn(K, -1.75, 0.6, 7.0, 0.85, 2.6, 0, -0.05); horn(K, -1.5, -1.1, 6.8, 1.0, 2.8);
  // a chapel window it has no business owning
  add('bone', rbox(0.2, 1.5, 2.2, 0.05), -2.42, 0.15, 1.6, 0.06); for (let i = 0; i < 2; i++) { const w = flatShape([[-0.3, -0.5], [0.3, -0.5], [0.3, 0.15], [0.17, 0.42], [0, 0.6], [-0.17, 0.42], [-0.3, 0.15]]); neon(new THREE.ShapeGeometry(w).rotateY(-PI / 2), i ? 0x2a48d8 : 0xe8a020, -2.54, 0.12, 1.15 + i * 0.9); }
  add('steel', rbox(1.6, 0.1, 1.8, 0.03), -1.35, 1.65, 3.9, 0.12, 0.2, 0.5);
  // the goods: a moonshine barrel full of something green
  add('dark', rbox(1.7, 0.5, 5.2, 0.1), 0, -2.05, 0.2);
  const zB = 0.2, yB = -2.85; add('rust', turned([[0.62, -1.7], [0.82, -0.8], [0.88, 0], [0.82, 0.8], [0.62, 1.7]], 16), 0, yB, zB); for (const [z, r] of [[-1.3, 0.74], [-0.45, 0.87], [0.45, 0.87], [1.3, 0.74]]) add('steel', torusZ(r, 0.08, 5, 18), 0, yB, zB + z);
  neon(lamp(0.6, 6).scale(1, 1, 0.45), (a, b) => (Math.hypot(a, b) < 0.28 ? 0xf6ffd0 : NEON), 0, yB, zB - 1.7); neon(new THREE.CircleGeometry(0.6, 14), NEON, 0, yB, zB + 1.72);
  // the speakeasy sign: a neon arrow pointing down
  const arrow = [[-0.42, 1.5], [0.42, 1.5], [0.42, 0.2], [1.0, 0.2], [0, -1.15], [-1.0, 0.2], [-0.42, 0.2]], sx = -0.95, sy = 3.75, sz = 4.2;
  add('dark', plate(arrow.map(([a, b]) => [a * 1.18, b * 1.14]), 0.16, 0.04).rotateX(-PI / 2).rotateY(PI / 2), sx, sy, sz, 0, 0, 0.09); add('dark', cylZ(0.1, 0.14, 2.2, 8).rotateX(PI / 2), sx + 0.1, 2.3, sz + 0.0, 0, 0, 0.09);
  for (const o of [-0.13, 0.13]) { for (let i = 0; i < 7; i++) { const [a, b] = arrow[i], [c, d] = arrow[(i + 1) % 7], L = Math.hypot(c - a, d - b); neon(new THREE.BoxGeometry(0.08, 0.1, L + 0.08).rotateX(-Math.atan2(d - b, c - a)).translate(o, (b + d) / 2, (a + c) / 2), NEON, sx, sy, sz, 0, 0, 0.09); }
    for (const yy of [1.05, 0.5, -0.05, -0.55]) neon(new THREE.SphereGeometry(0.13, 8, 6).translate(o, yy, 0), AMBER, sx, sy, sz, 0, 0, 0.09); }
  add('steel', rbox(1.9, 0.5, 1.9, 0.1), 0, 2.12, 1.4, 0, 0.1); add('dark', rbox(1.9, 0.5, 1.9, 0.1), 0, -2.05, 4.0);
  const out = K.finish();
  out.turrets = fighterTurrets(out, [{ id: 'top', label: 'TOP', mount: 'top', pos: [0, 2.35, 1.4], scale: 0.48 }, { id: 'belly', label: 'BELLY', mount: 'belly', pos: [0, -2.3, 4.0], scale: 0.48 }]);
  return out;
}
