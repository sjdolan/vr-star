// ---------------------------------------------------------------------------
// authorityModels.js - the Metronome Authority's own ships. One drill-ground style: white armour in crisp matching plates over a navy core, everything mirrored and evenly spaced, amber visors,
// engines that are plain rectangular slots standing in a row, and rows of amber marks at exact intervals along the flanks.
//   STACCATO light        an arrowhead whose wings stand clear of the body on short struts
//   ALLEGRO fighter       forward-swept wings with a long cannon on each tip
//   SFORZANDO bomber      a broad armoured flying wing with a hammer of a bow
//   TAMBURO gunboat       a short octagonal fort, the same gun deck on all four sides
//   MARCATO corvette      a slab-sided warship with an upright ram bow
//   FORTISSIMO destroyer  a long hull split into two blades at the bow (Lance guns); a broad three-hulled one (Bastion guns)
//   CONTINUO freighter    identical containers in perfect rank and file
// All the painted parts of a ship are ONE mesh with coloured corners and all the lit parts another, so a ship is 2 meshes + turrets.
// accent = the team colour, on wingtips and fin tops. Builders return { root, body, hullMats, turrets? } like shipModels.js.
// kind 'player' = your own ship: you sit in its bridge, so the bridge is only its outer shell (seen through from inside).
// Guns and turrets sit where the other factions' ships have them. Crash shapes: world/shipShapes.js 'class|authority'.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeBuilder, plate, rbox, cylZ, tex } from './shipModels.js';
import { projectUV } from '../ship/textures.js';
import { mountTurrets, LANCE_EYE, BASTION_EYE, lanceTurrets, bastionTurrets } from './destroyerModels.js';
import { ballTurrets, turretGroup, HULL_Y } from './corvetteModel.js';
import { loft, octo, flat } from './collectiveModels.js';

const PI = Math.PI;
const PAINT = { hull: 0xf6f8ff, navy: 0x3550a8, dark: 0x39415e };
const AMBER = new THREE.Color(0xffa21f), HOT = new THREE.Color(0xfff0bf), DEEP = new THREE.Color(0xc9620a), SMOKE = new THREE.Color(0x3a2230);

function kit(accent, panel = 0) {
  const b = makeBuilder(), lit = [];
  const team = new THREE.Color(accent), m = new THREE.Matrix4(), q = new THREE.Quaternion();
  const neon = (geo, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {   // colour: a Color, 'team' or (x, y, z) -> Color
    const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = g.attributes.position, c = new Float32Array(p.count * 3), col = colour === 'team' ? team : colour;
    for (let i = 0; i < p.count; i++) (typeof col === 'function' ? col(p.getX(i), p.getY(i), p.getZ(i)) : col).toArray(c, i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    lit.push(g);
  };
  const finish = () => {
    const root = new THREE.Group(), body = new THREE.Group(), parts = []; root.add(body);
    for (const key of ['hull', 'navy', 'dark']) {
      const mesh = b.build(key, null); if (!mesh) continue;
      const g = mesh.geometry, n = g.attributes.position.count, c = new Float32Array(n * 3), cc = new THREE.Color(PAINT[key]);
      if (panel) projectUV(g, panel);
      for (let i = 0; i < n; i++) cc.toArray(c, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g);
    }
    const hull = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, emissive: 0x505050 }); hull.userData.paintGlow = true;   // (inkStyle.js: the shadow side glows in each corner's paint)
    body.add(new THREE.Mesh(mergeGeometries(parts), hull));
    body.add(new THREE.Mesh(mergeGeometries(lit), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide })));
    const L = (color) => { const mat = new THREE.MeshLambertMaterial({ map: tex, color }); mat.emissive.copy(mat.color).multiplyScalar(0.24); mat.userData.restGlow = mat.emissive.clone(); return mat; };
    const M = { hull: L(PAINT.hull), dark: L(PAINT.dark) };   // the turrets
    // the see-through bridge of your own ship: you look out through its culled inner faces, so it gets no ink outline
    const shell = b.build('shell', M.hull); if (shell) { shell.userData.inkNoOutline = true; body.add(shell); }
    return { root, body, hullMats: [hull, M.hull, M.dark], M };
  };
  return { b, neon, finish };
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// A slab-sided hull section at z: top wt wide at yt, upright flanks w wide from y1 down to y2, belly wb wide at yb
const S = (z, wt, w, wb, yt, y1, y2, yb) => [z, [[0, yt], [wt, yt], [w, y1], [w, y2], [wb, yb], [0, yb]]];
const R = (z, w, h, y = 0, c = 0.75, v = 0.6) => S(z, w * c, w, w * c, y + h, y + h * v, y - h * v, y - h);   // a chamfered box
// the outline of a hull at any z between its stations, grown by o
function cut(hull, z, o) {
  let i = 0; while (i < hull.length - 2 && z > hull[i + 1][0]) i++;
  const [a, c] = [hull[i], hull[i + 1]], t = (z - a[0]) / (c[0] - a[0]), ps = a[1].map((p, k) => [p[0] + t * (c[1][k][0] - p[0]), p[1] + t * (c[1][k][1] - p[1])]);
  const cy = (ps[0][1] + ps[ps.length - 1][1]) / 2;
  return [z, ps.map(([x, y]) => [x > 0 ? x + o : 0, y + (y > cy ? o : -o)])];
}
// a sleeve of armour round a hull from z0 to z1, standing o proud of it
const sleeve = (hull, z0, z1, o) => loft([cut(hull, z0, o), ...hull.filter(([z]) => z > z0 && z < z1).map(([z]) => cut(hull, z, o)), cut(hull, z1, o)]);

// the canopy: faceted amber glass in a navy frame. rows = [[z, half width, height], ...] standing on y = sill
function visor({ b, neon }, rows, sill, frames) {
  const half = (w, h) => [[0, sill + h], [w * 0.55, sill + h], [w * 0.92, sill + h * 0.5], [w, sill], [0, sill - 0.1]], top = Math.max(...rows.map((r) => r[2]));
  neon(loft(rows.map(([z, w, h]) => [z, half(w, h)])), (x, y) => { const t = (y - sill) / top; return t > 0.8 ? DEEP : t > 0.35 ? AMBER : HOT; });
  const at = (z) => { let i = 0; while (i < rows.length - 2 && z > rows[i + 1][0]) i++; const t = (z - rows[i][0]) / (rows[i + 1][0] - rows[i][0]); return [1, 2].map((k) => rows[i][k] + t * (rows[i + 1][k] - rows[i][k])); };
  for (const z of frames) { const [w, h] = at(z); b.add('navy', loft([[z - 0.08, half(w + 0.05, h + 0.05)], [z + 0.08, half(w + 0.05, h + 0.05)]])); }
  const rim = rows.map(([z, w], i) => [z + (i === 0 ? -0.14 : i === rows.length - 1 ? 0.14 : 0), [[0, sill + 0.06], [w + 0.1, sill + 0.06], [w + 0.18, sill - 0.2], [0, sill - 0.2]]]);
  b.add('navy', loft(rim));
}
// The engines: n equal upright slots in one rectangular frame, facing aft. w, h = half sizes, t = thickness of the frame.
function slots({ b, neon }, x, y, z, w, h, n, t) {
  const g = new THREE.PlaneGeometry(2 * w, 2 * h, 1, 6);
  neon(g, (_, yy) => (Math.abs(yy) < h * 0.4 ? HOT : Math.abs(yy) < h * 0.8 ? AMBER : DEEP), x, y, z);
  for (const s of [-1, 1]) { b.add('dark', box(2 * w + 2 * t, t, t * 3), x, y + s * (h + t / 2), z); b.add('dark', box(t, 2 * h, t * 3), x + s * (w + t / 2), y, z); }
  for (let k = 1; k < n; k++) b.add('dark', box(t * 0.7, 2 * h, t * 2.4), x - w + (2 * w * k) / n, y, z);
}
// amber marks at exact intervals along both flanks: every fourth one is taller
function marks({ neon }, x, y, z0, z1, n, h, w) {
  for (let k = 0; k < n; k++) { const tall = k % 4 === 0 ? 2.1 : 1, z = z0 + (z1 - z0) * k / (n - 1); for (const s of [-1, 1]) neon(box(w * 0.7, h * tall, w), AMBER, s * (typeof x === 'function' ? x(z) : x), y + h * tall / 2, z); }
}
// an upright fin: pts = [[height, z], ...], its foot at (x, y), leaning out by `lean`; a navy panel and a team-colour cap
function fin({ b, neon }, pts, t, x, y, lean, s) {
  const add = (key, p, tt) => b.add(key, plate(p, tt, t * 0.2), s * x, y, 0, 0, 0, s > 0 ? PI / 2 - lean : PI / 2 + lean);
  add('hull', pts, t);
  const [a, c, d, e] = pts, mid = (p, r, k) => [p[0] + (r[0] - p[0]) * k, p[1] + (r[1] - p[1]) * k];
  const lo1 = mid(a, c, 0.5), lo2 = mid(e, d, 0.5), hi1 = mid(a, c, 0.76), hi2 = mid(e, d, 0.76);
  add('navy', [lo1, hi1, hi2, lo2], t * 1.35);
  const H = c[0] + t * 0.5; neon(box(t * 1.5, t * 1.2, d[1] - c[1] + t * 0.4), 'team', s * (x + Math.sin(lean) * H), y + Math.cos(lean) * H, (c[1] + d[1]) / 2, 0, 0, -s * lean);
}
// a bridge tower that tapers as it rises, with one band of amber windows all round. levels: y up from its foot, half width w, from z0 back to z1
function towerSlice(y0, y1, w0, w1, a0, a1, c0, c1, ch) {
  const f = (y, w, z0, z1) => [y, [[0, -z0], [w - ch, -z0], [w, -z0 - ch], [w, -z1 + ch], [w - ch, -z1], [0, -z1]]];
  return loft([f(y0, w0, a0, c0), f(y1, w1, a1, c1)]).rotateX(-PI / 2);
}
function bridge({ b, neon }, y, z0, z1, w, h, kind = 'foe') {
  const T = (key, u0, u1, o, col) => {   // the tower between heights u0 and u1 (0..1), grown by o
    const W = (u) => w * (1 - 0.3 * u) + o, A = (u) => z0 + h * 0.42 * u - o, C = (u) => z1 - h * 0.18 * u + o, g = towerSlice(y + u0 * h, y + u1 * h, W(u0), W(u1), A(u0), A(u1), C(u0), C(u1), w * 0.26);
    if (col) neon(g, col); else b.add(key, g);
  };
  if (kind === 'player') { T('shell', 0, 1, 0); return; }
  T('hull', 0, 0.6, 0); T('navy', 0.22, 0.32, w * 0.02); T('dark', 0.58, 0.64, w * 0.05);
  T(null, 0.62, 0.8, -w * 0.03, (x, yy) => (yy > y + h * 0.7 ? AMBER : HOT));
  T('dark', 0.79, 0.85, w * 0.06); T('hull', 0.84, 1, -w * 0.05);
  const zf = z0 + h * 0.42 * 0.71, W = w * (1 - 0.3 * 0.71);
  for (let k = -2; k <= 2; k++) b.add('dark', box(w * 0.05, h * 0.2, w * 0.05), k * W * 0.3, y + h * 0.71, zf, 0.4, 0, 0);
  const zb = z1 - h * 0.18 * 0.71; for (const s of [-1, 1]) for (let k = 0; k < 4; k++) b.add('dark', box(w * 0.05, h * 0.2, w * 0.05), s * W, y + h * 0.71, zf + (zb - zf) * (0.2 + k * 0.2));
  b.add('hull', box(W * 1.5, h * 0.2, w * 0.25), 0, y + h * 0.71, zb);   // no windows aft
}
function mast({ b, neon }, y, z, h) { b.add('dark', loft([R(-h * 0.1, h * 0.06, h * 0.5), R(h * 0.1, h * 0.06, h * 0.5)]), 0, y + h * 0.5, z); for (const [k, w] of [[0.55, 0.5], [0.8, 0.34]]) b.add('dark', box(h * w, h * 0.05, h * 0.09), 0, y + h * k, z); neon(box(h * 0.16, h * 0.07, h * 0.24), 'team', 0, y + h * 1.03, z); }
// a cannon: a square white housing, a long barrel and a square muzzle brake
function cannon({ b }, x, y, z, r, len) { b.add('dark', cylZ(r * 0.8, r, len, 8), x, y, z - len / 2); b.add('dark', rbox(r * 3, r * 3, r * 6, r * 0.4), x, y, z - len + r * 3); }

// ---- STACCATO: short and sharp. A needle, and two wings that stand clear of it on struts ----
export function buildStaccato(accent) {
  const K = kit(accent), { b, neon } = K;
  const hull = [S(-6.4, 0.04, 0.1, 0.04, -0.12, -0.18, -0.24, -0.3), S(-4.2, 0.26, 0.5, 0.26, 0.16, -0.08, -0.32, -0.46), S(-1.6, 0.46, 0.8, 0.44, 0.44, 0.08, -0.36, -0.6), S(1.6, 0.5, 0.84, 0.46, 0.58, 0.14, -0.34, -0.58), S(4.0, 0.5, 0.72, 0.46, 0.5, 0.2, -0.24, -0.44)];
  b.add('hull', loft(hull));
  b.add('dark', sleeve(hull, -6.46, -5.5, 0.03)); b.add('navy', sleeve(hull, 1.5, 2.2, 0.04)); b.add('navy', sleeve(hull, 2.5, 2.75, 0.04));
  visor(K, [[-3.9, 0.16, 0.05], [-2.9, 0.44, 0.44], [-1.5, 0.5, 0.58], [0.4, 0.42, 0.4], [1.1, 0.3, 0.16]], 0.3, [-2.6, -0.9]);
  b.add('navy', loft([S(1.0, 0.12, 0.2, 0.3, 0.86, 0.76, 0.56, 0.4), S(3.6, 0.1, 0.16, 0.3, 0.7, 0.6, 0.5, 0.4)]));
  slots(K, 0, 0.02, 4.1, 0.56, 0.3, 3, 0.13);
  for (const s of [-1, 1]) {
    const tilt = [0, 0.02, 0, 0, 0, -s * 0.1];
    for (const z of [0.5, 2.5]) b.add('dark', rbox(1.0, 0.16, 0.5, 0.04), s * 1.1, -0.06, z);
    b.add('hull', plate([[1.35, -3.0], [1.75, -3.0], [4.2, 2.6], [4.2, 3.5], [1.35, 3.2]], 0.16, 0.05), ...tilt, s, 1, 1);
    b.add('navy', plate([[2.25, -1.1], [3.95, 2.75], [3.3, 2.75], [2.25, 0.4]], 0.24, 0.02), ...tilt, s, 1, 1);
    neon(box(0.07, 0.1, 5.4), AMBER, s * 1.3, -0.1, 0.3);
    neon(box(0.13, 0.22, 1.0), 'team', s * 4.22, -0.4, 3.05);
    fin(K, [[0, 1.0], [1.5, 2.5], [1.5, 3.5], [0, 3.1]], 0.13, 1.75, -0.12, 0.28, s);
    cannon(K, s * 1.55, -0.32, -1.2, 0.09, 3.4); b.add('dark', rbox(0.34, 0.34, 1.8, 0.05), s * 1.55, -0.32, -0.8);
  }
  return K.finish();
}

// ---- ALLEGRO: the line fighter. Forward-swept wings, a long cannon on each tip, a square engine block under two upright fins ----
export function buildAllegro(accent) {
  const K = kit(accent), { b, neon } = K;
  const hull = [S(-8.6, 0.16, 0.28, 0.14, -0.2, -0.32, -0.5, -0.62), S(-5.4, 0.6, 0.92, 0.5, 0.3, 0, -0.55, -0.86), S(-2.0, 0.8, 1.2, 0.72, 0.72, 0.22, -0.6, -1.02), S(2.0, 0.9, 1.3, 0.8, 0.86, 0.3, -0.6, -1.0), S(4.4, 0.9, 1.2, 0.8, 0.8, 0.35, -0.5, -0.8)];
  b.add('hull', loft(hull));
  b.add('dark', sleeve(hull, -8.7, -7.6, 0.04)); b.add('navy', sleeve(hull, -5.9, -5.3, 0.05)); b.add('navy', sleeve(hull, 1.2, 2.0, 0.05)); b.add('navy', sleeve(hull, 2.35, 2.65, 0.05));
  visor(K, [[-5.1, 0.24, 0.08], [-4.0, 0.62, 0.62], [-2.3, 0.7, 0.86], [-0.4, 0.6, 0.66], [0.9, 0.4, 0.26]], 0.5, [-3.8, -1.9, -0.3]);
  b.add('hull', loft([S(0.7, 0.18, 0.3, 0.5, 1.25, 1.1, 0.8, 0.6), S(4.2, 0.16, 0.26, 0.5, 1.1, 0.95, 0.8, 0.6)]));
  for (let k = 0; k < 4; k++) b.add('dark', rbox(0.66, 0.12, 0.3, 0.03), 0, 1.24 - k * 0.04, 1.3 + k * 0.7);
  for (const s of [-1, 1]) {
    // intake and engine block, one straight box each side
    b.add('hull', loft([R(-1.6, 0.52, 0.56), R(-1.0, 0.62, 0.68), R(5.0, 0.62, 0.68)]), s * 1.75, -0.05, 0);
    b.add('dark', rbox(0.86, 0.9, 0.2, 0.05), s * 1.75, -0.05, -1.62);
    b.add('navy', loft([R(2.9, 0.67, 0.73), R(3.7, 0.67, 0.73)]), s * 1.75, -0.05, 0);
    slots(K, s * 1.75, -0.05, 5.15, 0.46, 0.5, 2, 0.15);
    // the wing sweeps forward to its cannon
    const W = [0, -0.1, 0, 0, 0, -s * 0.05];
    b.add('hull', plate([[2.1, 0.0], [6.4, -3.0], [6.4, -1.0], [4.2, 2.2], [2.1, 3.6]], 0.2, 0.06), ...W, s, 1, 1);
    b.add('navy', plate([[2.9, 0.35], [6.0, -1.85], [6.0, -1.0], [2.9, 1.5]], 0.29, 0.02), ...W, s, 1, 1);
    b.add('dark', plate([[2.6, 2.0], [4.1, 1.05], [4.1, 1.35], [2.6, 2.6]], 0.27, 0.01), ...W, s, 1, 1);
    b.add('hull', loft([R(-3.9, 0.2, 0.22), R(-3.2, 0.32, 0.34), R(-0.7, 0.32, 0.34), R(0.1, 0.16, 0.18)]), s * 6.6, -0.42, 0);
    b.add('navy', loft([R(-2.3, 0.35, 0.37), R(-1.8, 0.35, 0.37)]), s * 6.6, -0.42, 0);
    cannon(K, s * 6.6, -0.42, -3.7, 0.12, 3.2);
    neon(box(0.12, 0.26, 2.0), 'team', s * 6.93, -0.42, -1.6);
    fin(K, [[0, 1.8], [2.7, 4.3], [2.7, 5.9], [0, 5.0]], 0.17, 2.0, 0.5, 0.12, s);
  }
  marks(K, (z) => 1.02 + (z + 4.6) * 0.075, -0.42, -4.7, -2.3, 5, 0.12, 0.1);
  return K.finish();
}

// ---- SFORZANDO: the bomber. An armoured flying wing in three stacked plates, a hammer of a bow, one bank of engine slots across the whole stern ----
export function buildSforzando(accent) {
  const K = kit(accent), { b, neon } = K;
  const hull = [S(-9.0, 1.1, 1.5, 1.0, 0.14, -0.08, -0.5, -0.74), S(-7.4, 1.5, 2.0, 1.4, 0.5, 0.1, -0.66, -1.0), S(-2.0, 1.7, 2.4, 1.6, 1.15, 0.5, -0.7, -1.2), S(5.6, 1.6, 2.2, 1.5, 1.1, 0.5, -0.6, -0.95)];
  b.add('hull', loft(hull));
  b.add('dark', loft([S(-9.35, 1.5, 1.72, 1.4, 0.06, -0.08, -0.5, -0.62), S(-8.5, 1.7, 1.95, 1.6, 0.34, 0.1, -0.62, -0.86)]));
  neon(box(2.5, 0.12, 0.1), AMBER, 0, -0.28, -9.37);
  b.add('navy', sleeve(hull, -7.0, -6.2, 0.05)); b.add('navy', sleeve(hull, 1.4, 2.3, 0.06)); b.add('navy', sleeve(hull, 2.7, 3.0, 0.06));
  visor(K, [[-5.6, 0.6, 0.08], [-4.4, 0.96, 0.7], [-2.6, 1.02, 0.86], [-0.9, 0.86, 0.62], [0.2, 0.6, 0.3]], 0.86, [-4.3, -2.6, -0.9]);
  b.add('hull', loft([S(0.0, 0.5, 0.7, 1.0, 1.6, 1.4, 1.1, 0.9), S(1.2, 0.6, 0.85, 1.1, 1.8, 1.55, 1.1, 0.9), S(5.4, 0.5, 0.75, 1.0, 1.5, 1.3, 1.0, 0.8)]));
  for (let k = 0; k < 5; k++) b.add('dark', rbox(1.3, 0.14, 0.34, 0.03), 0, 1.76 - k * 0.06, 1.7 + k * 0.72);
  for (const s of [-1, 1]) {
    const w1 = [[1.6, -5.4], [2.4, -5.4], [7.4, 1.0], [7.4, 4.6], [6.4, 5.4], [1.6, 5.4]], w2 = [[1.6, -3.5], [2.5, -3.5], [6.3, 1.4], [6.3, 4.2], [1.6, 4.6]], w3 = [[1.6, -1.6], [2.6, -1.6], [5.0, 1.6], [5.0, 3.8], [1.6, 4.2]];
    b.add('hull', plate(w1, 0.7, 0.14), 0, -0.2, 0, 0, 0, 0, s, 1, 1); b.add('navy', plate(w2, 0.4, 0.05), 0, 0.28, 0, 0, 0, 0, s, 1, 1); b.add('hull', plate(w3, 0.4, 0.1), 0, 0.52, 0, 0, 0, 0, s, 1, 1);
    b.add('navy', plate(w2, 0.3, 0.05), 0, -0.6, 0, 0, 0, 0, s, 1, 1);
    // engine bank
    b.add('hull', loft([R(1.6, 1.3, 0.5), R(2.6, 1.5, 0.75), R(6.0, 1.5, 0.75)]), s * 3.9, 0.1, 0);
    slots(K, s * 3.9, 0.1, 6.15, 1.28, 0.52, 4, 0.18);
    cannon(K, s * 5.0, -0.75, -2.4, 0.18, 4.2); b.add('hull', loft([R(-3.4, 0.4, 0.42), R(-2.6, 0.52, 0.52), R(1.6, 0.4, 0.42)]), s * 5.0, -0.75, 0);
    neon(box(0.18, 0.34, 3.2), 'team', s * 7.58, -0.2, 2.8);
    fin(K, [[0, 2.2], [2.5, 4.6], [2.5, 6.4], [0, 5.6]], 0.22, 6.2, 0.1, 0.1, s);
    for (let k = 0; k < 6; k++) { const t = 0.12 + k * 0.15; neon(box(0.32, 0.14, 0.08), AMBER, s * (2.4 + 5.0 * t + 0.13), -0.2, -5.4 + 6.4 * t - 0.12, 0, -s * 0.907, 0); }
  }
  // the bomb, lit amber in an open belly bay
  b.add('dark', rbox(1.9, 0.5, 5.2, 0.1), 0, -1.25, 0.6);
  neon(loft([R(-1.5, 0.3, 0.3, 0, 0.6, 0.5), R(-0.9, 0.62, 0.62, 0, 0.6, 0.5), R(1.9, 0.62, 0.62, 0, 0.6, 0.5), R(2.4, 0.4, 0.4, 0, 0.6, 0.5)]), (x, y) => (y < 0 ? HOT : AMBER), 0, -1.8, 0.2);
  for (const z of [-0.5, 0.65, 1.8]) b.add('navy', loft([R(z - 0.12, 0.7, 0.7, 0, 0.6, 0.5), R(z + 0.12, 0.7, 0.7, 0, 0.6, 0.5)]), 0, -1.8, 0.2);
  return K.finish();
}

// ---- TAMBURO: the gunboat. A short octagonal fort with the same gun deck on all four sides ----
export function buildTamburo(accent) {
  const K = kit(accent, 5), { b, neon } = K, oct = (z, r) => R(z, r, r, 0, 0.42, 0.42);
  const core = [oct(-20, 2.6), oct(-17.5, 4.2), oct(-9, 7.0), oct(11, 7.0), oct(15, 5.8)];
  b.add('hull', loft(core)); b.add('dark', sleeve(core, -20.2, -18.6, 0.15));
  neon(box(3.6, 0.5, 0.3), AMBER, 0, 0, -20.3);
  b.add('navy', sleeve(core, -12.6, -11.0, 0.25)); b.add('navy', sleeve(core, 11.4, 12.6, 0.3));
  neon(sleeve(core, 9.9, 10.3, 0.12), AMBER);
  for (let q = 0; q < 4; q++) {
    const rz = q * PI / 2, at = (key, g, z = 0) => b.add(key, g, 0, 0, z, 0, 0, rz);
    at('hull', loft([S(-12.5, 2.0, 2.6, 2.6, 7.4, 7.0, 5, 4), S(-8.5, 2.7, 3.4, 3.4, 8.8, 8.2, 5, 4), S(7, 2.7, 3.4, 3.4, 8.8, 8.2, 5, 4), S(10, 2.2, 2.8, 2.8, 7.6, 7.2, 5, 4)]));   // gun deck, with its turret on top
    at('navy', loft([S(3.6, 2.78, 3.5, 3.5, 8.95, 8.3, 5, 4), S(5.4, 2.78, 3.5, 3.5, 8.95, 8.3, 5, 4)]));
    at('dark', new THREE.CylinderGeometry(2.55, 2.7, 0.5, 8).translate(0, 8.95, -2));
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) neon(box(0.12, k % 4 ? 0.5 : 0.9, 0.4).translate(s * 3.42, 7.2, -7.5 + k * 2.2), AMBER, 0, 0, 0, 0, 0, rz);
    // engine slots and a stabiliser on each diagonal
    const a = rz + PI / 4;
    b.add('hull', plate([[6.2, 4], [11.5, 11], [11.5, 16], [6.2, 14]], 0.5, 0.12), 0, 0, 0, 0, 0, a); b.add('navy', plate([[8.2, 7.3], [9.7, 9.2], [9.7, 14.9], [8.2, 14.4]], 0.72, 0.05), 0, 0, 0, 0, 0, a);
    neon(box(0.4, 0.75, 5.4), 'team', Math.cos(a) * 11.65, Math.sin(a) * 11.65, 13.5, 0, 0, a);
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) { b.add('hull', loft([R(13, 2.5, 2.1), R(17, 2.5, 2.1)]), x * 2.75, y * 2.35, 0); slots(K, x * 2.75, y * 2.35, 17.2, 1.95, 1.5, 3, 0.45); }
  const out = K.finish(), rules = { elMin: -4, elMax: 90, cones: [[0, 0, 1, 22]] };
  out.turrets = mountTurrets(out.body, out.M, new THREE.Vector3(), [['top', 0, 9.0], ['belly', 0, -9.0], ['port', -9.0, 0], ['starboard', 9.0, 0]].map(([mount, x, y]) => ({ id: mount, label: mount.toUpperCase(), mount, pos: [x, y, -2], scale: 1.1, rules })));
  out.length = 40;
  return out;
}

// matching armour plates down both flanks, n of them, the navy hull showing between them
function flankPlates({ b, neon }, x, y, z0, z1, n, h, t) {
  const p = (z1 - z0) / n, L = p * 0.84;
  for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
    const z = z0 + p * (k + 0.5);
    b.add('hull', loft([S(-L / 2, t * 0.4, t * 0.5, t * 0.4, h * 0.86, h * 0.6, -h * 0.6, -h * 0.86), S(-L / 2 + t, t * 0.5, t, t * 0.5, h, h * 0.72, -h * 0.72, -h), S(L / 2 - t, t * 0.5, t, t * 0.5, h, h * 0.72, -h * 0.72, -h), S(L / 2, t * 0.4, t * 0.5, t * 0.4, h * 0.86, h * 0.6, -h * 0.6, -h * 0.86)]), s * x, y, z);
    neon(box(0.1, h * 0.36, h * 0.12), AMBER, s * (x + t + 0.03), y, z);
  }
}

// ---- MARCATO: the corvette, drawn round its hull centre and moved down so the pilot's eye in the bridge is the origin ----
export function buildMarcato(kind, accent) {
  const K = kit(accent, 5.5), { b, neon } = K;
  const hull = [S(-27, 0.25, 0.5, 0.4, 1.5, 1.0, -1.8, -2.4), S(-18, 1.9, 2.9, 1.6, 2.2, 1.2, -1.8, -2.9), S(-8, 3.2, 4.9, 2.8, 3.1, 1.6, -1.8, -3.5), S(11, 3.4, 5.2, 3.2, 3.5, 1.8, -1.8, -3.6), S(18, 2.9, 4.4, 2.8, 2.9, 1.5, -1.5, -2.8)];
  b.add('navy', loft(hull));
  b.add('hull', sleeve(hull, -26.95, -10, 0.12)); b.add('navy', sleeve(hull, -14.2, -13, 0.25)); b.add('navy', sleeve(hull, -12.4, -11.9, 0.25));
  b.add('dark', sleeve(hull, -27.7, -25.2, 0.24));   // the ram bow
  flankPlates(K, 5.0, 0, -9.5, 11.5, 5, 1.5, 0.45);
  b.add('hull', loft([S(-9.5, 2.9, 3.1, 3.2, 3.6, 3.4, 3.1, 2.5), S(12, 3.1, 3.4, 3.5, 4.0, 3.8, 3.3, 2.5), S(17.5, 2.6, 2.9, 3.1, 3.2, 3.0, 2.6, 2.0)]));                // the deck
  for (let k = 0; k < 5; k++) b.add('navy', rbox(3.4 - k * 0.1, 0.22, 0.7, 0.05), 0, 2.45 + 0.08 * k, -17.6 + k * 1.5, -0.07, 0, 0);
  for (const s of [-1, 1]) {
    b.add('hull', loft([R(-16, 0.8, 0.7), R(-14.6, 1.05, 0.95), R(-2, 1.05, 0.95), R(0, 0.7, 0.6)]), s * 3.75, 2.7, 0); b.add('navy', loft([R(-7, 1.12, 1.02), R(-5.4, 1.12, 1.02)]), s * 3.75, 2.7, 0);
    for (const x of [3.4, 4.1]) cannon(K, s * x, 2.7, -15.5, 0.17, 6.2);
    // engine blocks held off the hull on two struts
    for (const z of [6, 13]) b.add('dark', rbox(4, 1.0, 2.2, 0.2), s * 6.2, 0, z);
    b.add('hull', loft([R(1, 1.0, 1.7), R(3.5, 1.7, 2.6), R(18, 1.7, 2.6)]), s * 9.2, 0, 0); b.add('dark', rbox(1.7, 2.8, 0.5, 0.1), s * 9.2, 0, 1.0);
    b.add('navy', loft([R(11.6, 1.8, 2.7), R(13.8, 1.8, 2.7)]), s * 9.2, 0, 0); b.add('navy', loft([R(14.6, 1.8, 2.7), R(15.2, 1.8, 2.7)]), s * 9.2, 0, 0);
    slots(K, s * 9.2, 0, 18.3, 1.25, 2.1, 2, 0.4);
    b.add('hull', plate([[10.6, 4.5], [15, 9.5], [15, 14], [10.6, 15.5]], 0.45, 0.12), 0, 0, 0, 0, 0, 0, s, 1, 1); b.add('navy', plate([[11.8, 7.1], [13.6, 9.2], [13.6, 13.6], [11.8, 14.2]], 0.62, 0.04), 0, 0, 0, 0, 0, 0, s, 1, 1);
    neon(box(0.35, 0.6, 4.8), 'team', s * 15.2, 0, 11.75);
    fin(K, [[0, 8.5], [5.4, 13.5], [5.4, 17.5], [0, 16.5]], 0.4, 9.4, 2.4, 0.1, s);
    for (let k = 0; k < 5; k++) neon(box(0.1, k % 4 ? 0.5 : 0.95, 0.3), AMBER, s * 10.93, 0, 4.6 + k * 1.5);
  }
  slots(K, 0, 0.1, 18.2, 2.6, 1.3, 4, 0.4);
  bridge(K, 3.6, -5, 5.6, 3.0, 5.4, kind); mast(K, 8.9, 3.4, 3.2);
  const out = K.finish();
  for (const m of out.body.children) m.position.y += HULL_Y;
  out.turrets = ballTurrets(out.body, out.M.hull, out.M.dark); out.length = 47;
  out.turrets[0].blocked = [[-6, 6, -90, 50], [-22, 22, -90, 39], [-32, 32, -90, 3], [95, 125, -90, 14], [-125, -95, -90, 14]];   // (the dorsal turret: the bridge and its mast, the fins)
  return out;
}

// ---- FORTISSIMO, on the Lance's guns: a long hull that splits into two blades at the bow ----
export function buildFortissimo(kind, accent) {
  const K = kit(accent, 9), { b, neon } = K;
  const hull = [S(-41, 4.6, 6.2, 4.2, 3.4, 2.2, -2.2, -4.2), S(-36, 5.6, 7.6, 5.2, 5.2, 3.0, -3.0, -5.4), S(36, 5.8, 8.0, 5.4, 5.4, 3.0, -3.0, -5.7), S(47, 5.0, 7.0, 4.8, 4.6, 2.6, -2.6, -4.6)];
  b.add('navy', loft(hull));
  b.add('hull', sleeve(hull, -40.9, -23, 0.2)); b.add('navy', sleeve(hull, -27.4, -25.4, 0.4)); b.add('navy', sleeve(hull, -24.8, -24.1, 0.4));
  // the two blades, and the lit slot between them
  const blade = [S(-61, 0.15, 0.3, 0.2, 0.9, 0.6, -0.9, -1.3), S(-52, 0.8, 1.3, 0.8, 2.3, 1.5, -1.7, -2.8), S(-39, 1.5, 2.2, 1.4, 3.7, 2.4, -2.4, -4.3)];
  for (const s of [-1, 1]) {
    b.add('hull', loft(blade), s * 4.0, 0, 0);
    b.add('dark', sleeve(blade, -61.5, -57, 0.15), s * 4.0, 0, 0);
    b.add('navy', loft([S(-48.6, 1.1, 1.72, 1.1, 2.95, 1.95, -2.05, -3.5), S(-46.6, 1.2, 1.85, 1.2, 3.2, 2.1, -2.15, -3.7)]), s * 4.0, 0, 0);
    neon(box(0.15, 1.0, 13), AMBER, s * 2.0, 0, -47);
  }
  neon(box(3.6, 2.4, 0.3), HOT, 0, 0, -41.1);
  flankPlates(K, 7.7, 0, -22.5, 36, 9, 2.7, 0.7);
  b.add('hull', loft([S(-37, 4.4, 4.9, 5.2, 5.5, 5.2, 4.8, 4.5), S(37, 4.6, 5.1, 5.4, 5.9, 5.6, 5.0, 4.5)])); b.add('hull', loft([S(-34, 4.0, 4.8, 4.8, -4.5, -5.2, -5.6, -6.1), S(40, 4.0, 4.8, 4.8, -4.5, -5.2, -5.8, -6.2)]));   // deck and keel
  for (let k = 0; k < 8; k++) b.add('navy', rbox(6.4, 0.3, 1.1, 0.08), 0, 5.75, -21.5 + k * 2.2);
  for (const [z, y, r] of [[-30, 5.6, 4], [28, 5.75, 3.6]]) b.add('dark', new THREE.CylinderGeometry(r, r * 1.05, 0.5, 8).rotateY(PI / 8), 0, y, z);
  bridge(K, 5.7, -3, 13, 4.4, 8.6, kind); mast(K, 14.2, 9, 5);
  for (const s of [-1, 1]) {
    for (const z of [24, 38]) b.add('dark', rbox(5, 1.6, 4, 0.3), s * 9.5, 0, z);
    b.add('hull', loft([R(15, 1.4, 2.6), R(19, 2.4, 4.2), R(49, 2.4, 4.2)]), s * 13, 0, 0); b.add('dark', rbox(2.6, 4.6, 0.7, 0.1), s * 13, 0, 15);
    b.add('navy', loft([R(36, 2.52, 4.35), R(40, 2.52, 4.35)]), s * 13, 0, 0); b.add('navy', loft([R(41.4, 2.52, 4.35), R(42.6, 2.52, 4.35)]), s * 13, 0, 0);
    slots(K, s * 13, 0, 49.5, 1.8, 3.4, 2, 0.6);
    for (let k = 0; k < 9; k++) neon(box(0.14, k % 4 ? 0.8 : 1.6, 0.5), AMBER, s * 15.44, 0, 20.5 + k * 1.75);
    fin(K, [[0, 31], [9.5, 41], [9.5, 48], [0, 46.5]], 0.6, 13.2, 3.9, 0.06, s);
    neon(box(0.3, 0.5, 26), 'team', s * 13, 4.25, 27);
  }
  slots(K, 0, 0, 47.4, 4.6, 2.9, 5, 0.7);
  const out = K.finish(), defs = lanceTurrets();
  defs[1].rules.sectors = [[-6, 6, -90, 32], [-30, 30, -90, 20], [115, 145, -90, 14], [-145, -115, -90, 14]];   // (the aft turret: the bridge and its mast, the fins)
  defs[3].rules.sectors = [[-15, 15, -90, -4]];   // (the turret in front of it)
  out.turrets = mountTurrets(out.body, out.M, LANCE_EYE, defs); out.body.position.copy(LANCE_EYE).negate(); out.length = 113;
  return out;
}

// ---- FORTISSIMO, wide, on the Bastion's guns: three hulls abreast, the outer two carrying the broadsides ----
export function buildFortissimoWide(kind, accent) {
  const K = kit(accent, 9), { b, neon } = K;
  const mid = [S(-52, 1.2, 2.0, 1.4, 1.6, 0.9, -2.2, -3.2), S(-38, 4.6, 6.4, 4.2, 4.2, 2.4, -3.0, -5.6), S(-24, 6.0, 8.0, 5.6, 6.0, 3.4, -3.4, -6.6), S(34, 6.0, 8.0, 5.6, 6.2, 3.4, -3.4, -6.6), S(41, 5.4, 7.2, 5.0, 5.2, 3.0, -3.0, -5.4)];
  b.add('hull', loft(mid)); b.add('dark', sleeve(mid, -53, -48.2, 0.18)); neon(box(2.6, 0.4, 0.3), AMBER, 0, -0.8, -53.05);
  b.add('navy', sleeve(mid, -34, -30.6, 0.2)); b.add('navy', sleeve(mid, -29.6, -28.4, 0.2)); b.add('navy', sleeve(mid, 27, 31, 0.2));
  b.add('hull', loft([S(-40, 2.6, 3.0, 3.4, 5.0, 4.6, 4.0, 3.2), S(-22, 4.2, 4.7, 5.0, 7.0, 6.7, 6.0, 5), S(1, 4.2, 4.7, 5.0, 7.0, 6.7, 6.0, 5)]));
  for (let k = 0; k < 8; k++) b.add('navy', rbox(6.2, 0.35, 1.3, 0.08), 0, 7.0, -20 + k * 2.6);
  bridge(K, 6.1, 3, 22, 5.6, 9.4, kind); mast(K, 15.4, 17, 5.5);
  for (const s of [-1, 1]) {
    for (const z of [-14, 5, 24]) b.add('dark', rbox(5, 4, 7, 0.4), s * 8.6, 0, z);
    const side = [S(-40, 0.4, 0.8, 0.6, 1.8, 1.1, -1.6, -2.6), S(-28, 2.0, 3.0, 2.0, 4.2, 2.6, -2.6, -4.4), S(-23, 2.6, 3.7, 2.6, 4.7, 3.2, -3.0, -4.9), S(33, 2.6, 3.7, 2.6, 4.7, 3.2, -3.0, -4.9), S(38, 2.2, 3.2, 2.2, 4.0, 2.6, -2.6, -4.2)];
    b.add('navy', loft(side), s * 12, 0, 0); b.add('hull', sleeve(side, -39.95, -24.4, 0.15), s * 12, 0, 0); b.add('hull', sleeve(side, 32, 37.9, 0.15), s * 12, 0, 0); b.add('dark', sleeve(side, -40.7, -36.8, 0.3), s * 12, 0, 0);
    // three gun bays, all alike, each round one turret
    for (const z of [-16, 4, 24]) {
      b.add('hull', loft([S(-8.6, 2.6, 3.0, 2.6, 4.9, 3.4, -3.2, -5.1), S(-7, 2.8, 3.95, 2.8, 5.2, 3.6, -3.4, -5.4), S(7, 2.8, 3.95, 2.8, 5.2, 3.6, -3.4, -5.4), S(8.6, 2.6, 3.0, 2.6, 4.9, 3.4, -3.2, -5.1)]), s * 12, 0, z);
      b.add('dark', new THREE.CylinderGeometry(3.3, 3.4, 0.5, 8).rotateY(PI / 8).rotateZ(PI / 2), s * 15.85, 0.5, z);
      for (const d of [-5.6, 5.6]) for (const e of [-0.6, 0.6]) neon(box(0.12, 2.4, 0.45), AMBER, s * 16.0, 0.2, z + d + e);
      b.add('navy', rbox(3.6, 0.35, 8.5, 0.08), s * 12, 5.25, z);
    }
    slots(K, s * 12, 0, 38.4, 2.4, 2.9, 3, 0.6);
    fin(K, [[0, 20], [10, 30.5], [10, 38], [0, 36]], 0.65, 13, 4.6, 0.12, s);
    neon(box(0.4, 0.6, 10), 'team', s * 14.05, 0, -34, 0, s * 0.182, 0);
  }
  slots(K, 0, 0, 41.4, 5.0, 3.4, 5, 0.75);
  const out = K.finish();
  out.turrets = mountTurrets(out.body, out.M, BASTION_EYE, bastionTurrets()); out.body.position.copy(BASTION_EYE).negate(); out.length = 95;
  return out;
}

// ---- CONTINUO: the freighter. Identical containers in rank and file along a spine, a warship's bow in front ----
export function buildContinuo(accent) {
  const K = kit(accent, 6), { b, neon } = K;
  const bow = [S(-41, 2.4, 3.0, 2.2, 0.2, -0.4, -2.2, -3.2), S(-34, 4.8, 6.2, 4.4, 2.2, 0.8, -2.6, -4.6), S(-24, 5.6, 7.2, 5.2, 3.2, 1.4, -2.8, -5.2)];
  b.add('hull', loft(bow)); b.add('dark', sleeve(bow, -41.5, -39.2, 0.14)); neon(box(4.2, 0.3, 0.3), AMBER, 0, -1.4, -41.55);
  b.add('navy', sleeve(bow, -34.6, -33.2, 0.15)); b.add('navy', sleeve(bow, -32.6, -32.1, 0.15));
  bridge(K, 2.6, -32.5, -22, 4.6, 5.4);
  b.add('dark', loft([R(-24, 1.9, 1.9), R(26, 1.9, 1.9)]));
  for (let ri = 0; ri < 5; ri++) {
    const z = -16.6 + ri * 8.6;
    b.add('hull', loft([R(z - 4.75, 8.6, 6.6, 0, 0.8, 0.7), R(z - 3.95, 8.6, 6.6, 0, 0.8, 0.7)]));                    // the rack
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      b.add(ri % 2 ? 'hull' : 'navy', loft([R(z - 3.7, 3.7, 2.75, 0, 0.86, 0.8), R(z + 3.7, 3.7, 2.75, 0, 0.86, 0.8)]), x * 4.25, y * 3.15, 0);
      for (const d of [-1.8, 1.8]) b.add('dark', loft([R(z + d - 0.18, 3.8, 2.85, 0, 0.86, 0.8), R(z + d + 0.18, 3.8, 2.85, 0, 0.86, 0.8)]), x * 4.25, y * 3.15, 0);
      neon(box(0.12, 1.3, 0.4), AMBER, x * 8.08, y * 3.15, z);
    }
  }
  const eng = [R(22.2, 7.4, 5.4), R(24.6, 8.8, 6.4), R(33, 8.8, 6.4), R(35.4, 7.8, 5.4)]; b.add('hull', loft(eng)); b.add('navy', sleeve(eng, 27, 29.6, 0.15)); b.add('navy', sleeve(eng, 30.6, 31.3, 0.15));
  for (const x of [-4.9, 0, 4.9]) slots(K, x, 0, 35.8, 1.8, 3.6, 2, 0.5);
  for (const s of [-1, 1]) { fin(K, [[0, 24], [6, 30], [6, 34.6], [0, 33.5]], 0.45, 7.4, 5.4, 0.12, s); neon(box(0.2, 0.45, 8.6), 'team', s * 6.78, -0.8, -28.6, 0, s * 0.1, 0); }
  const out = K.finish(), pos = [0, 7.95, -26.4], t = turretGroup(out.M.hull, out.M.dark, 0.8);   // one light turret on the bridge roof
  t.group.position.set(...pos); out.body.add(t.group);
  out.turrets = [{ id: 'dorsal', up: 1, base: new THREE.Vector3(...pos), yawGroup: t.yawGroup, pitchGroup: t.pitchGroup, muzzles: t.muzzles, mount: t.group, dome: t.dome }];
  return out;
}
