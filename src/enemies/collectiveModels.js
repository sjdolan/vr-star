// ---------------------------------------------------------------------------
// collectiveModels.js - the Synthwave Collective's own fighters: 80s wedge shapes, indigo hulls, sunset stripes, a sunset
// reflected in the canopy, and engines that glow like a retro striped sun. Each is shaped like its name:
//   ARP light        three lit winglets a side, climbing like the notes of an arpeggio
//   SAWTOOTH fighter wings cut like a sawtooth wave
//   BASS DROP bomber two subwoofers for wing roots, an equaliser down its back and the bomb slung underneath
//
// All the lit parts of a ship are ONE mesh with painted corners (neon), so a ship is 3 meshes: hull, dark, neon.
// accent = the team colour, on the wingtips and trim lines. Builders return { root, body, hullMats } like shipModels.js.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeBuilder, plate, rbox, cylZ, torusZ, tex } from './shipModels.js';
import { projectUV } from '../ship/textures.js';

const PI = Math.PI;
export const SUNSET = [0xffd84a, 0xff8f3a, 0xff3f8e, 0x8d3dff].map((c) => new THREE.Color(c));   // top of the sun to the bottom
export const NIGHT = new THREE.Color(0x1b1f5e);
const PAINT = {
  arp: { hull: 0xc4ccf2, dark: 0x3a3c7c, emi: 0x1a1c34 },
  sawtooth: { hull: 0x8f82e6, dark: 0x2f2c68, emi: 0x1a1836 },
  bassdrop: { hull: 0x6557c4, dark: 0x25224f, emi: 0x16142e },
  sequencer: { hull: 0x8f82e6, dark: 0x2f2c68, emi: 0x1a1836 },
  lance: { hull: 0x9aa0ee, dark: 0x302f70, emi: 0x1a1a38 },
  bastion: { hull: 0x6d60cc, dark: 0x282556, emi: 0x171532 },
  sustain: { hull: 0xc4ccf2, dark: 0x3a3c7c, emi: 0x1a1c34 },
};
export const builtIn = (cls) => PAINT[{ kestrel: 'arp', talon: 'sawtooth' }[cls] || cls];   // { hull, dark } of a ship as built
// 0..1 down the sunset
export const sunset = (t) => { const k = THREE.MathUtils.clamp(t, 0, 1) * (SUNSET.length - 1), i = Math.min(SUNSET.length - 2, Math.floor(k)); return SUNSET[i].clone().lerp(SUNSET[i + 1], k - i); };

export function kit(paint, accent, panel = 0) {   // panel: size of the painted hull panels in metres (0 = a fighter's)
  const P = PAINT[paint], L = (color) => new THREE.MeshLambertMaterial({ map: tex, color, emissive: P.emi });
  const M = { hull: L(P.hull), dark: L(P.dark) }; M.hull.userData.paint = 'hull'; M.dark.userData.paint = 'dark';   // (ship/paint.js)
  const b = makeBuilder(), lit = [];
  const team = new THREE.Color(accent), m = new THREE.Matrix4(), q = new THREE.Quaternion();
  // a lit part. colour: a THREE.Color, a number, 'team', or a function (x, y, z) -> THREE.Color in the part's own space
  const neon = (geo, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = g.attributes.position, c = new Float32Array(p.count * 3);
    const flat = colour === 'team' ? team : typeof colour === 'number' ? new THREE.Color(colour) : colour;
    for (let i = 0; i < p.count; i++) (typeof flat === 'function' ? flat(p.getX(i), p.getY(i), p.getZ(i)) : flat).toArray(c, i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    lit.push(g);
  };
  const finish = () => {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const parts = [b.build('hull', M.hull), b.build('dark', M.dark)];
    if (panel) for (const m of parts) projectUV(m.geometry, panel);
    body.add(...parts);
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }); glow.userData.paint = 'neon';
    body.add(new THREE.Mesh(mergeGeometries(lit), glow));
    return { root, body, hullMats: [M.hull, M.dark] };
  };
  return { b, neon, finish, M };
}

// A crisp faceted body. stations = [[z, [[x, y], ...]], ...]: at each z the right-hand outline from top centre to bottom centre.
export function loft(stations, smooth = false) {
  const pos = [], rings = stations.map(([z, half]) => {
    const other = half.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
    return [...half, ...other].map(([x, y]) => new THREE.Vector3(x, y, z));
  });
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
// one hull station: flat top wt wide at yt, widest (w) at ym, flat belly wb wide at yb
export const st = (z, wt, w, wb, yt, ym, yb) => [z, [[0, yt], [wt, yt], [w, ym + (yt - ym) * 0.18], [w, ym], [wb, yb], [0, yb]]];

// The canopy: a sunset reflected in dark glass, held by a dark frame. rows = [[z, half width, height], ...], standing on y = sill.
export function canopy({ b, neon }, rows, sill, frames) {
  const half = (w, h) => [[0, sill + h], [w * 0.5, sill + h * 0.9], [w * 0.88, sill + h * 0.5], [w, sill], [0, sill - 0.12]];
  const top = Math.max(...rows.map((r) => r[2]));
  neon(loft(rows.map(([z, w, h]) => [z, half(w, h)])), (x, y) => {   // hard comic bands: night sky, then the sunset low on the glass
    const t = (y - sill) / top; return t > 0.72 ? NIGHT : t > 0.4 ? sunset(1).lerp(NIGHT, 0.35) : sunset(0.62);
  });
  const at = (z) => { let i = 0; while (i < rows.length - 2 && z > rows[i + 1][0]) i++; const t = (z - rows[i][0]) / (rows[i + 1][0] - rows[i][0]); return [1, 2].map((k) => rows[i][k] + t * (rows[i + 1][k] - rows[i][k])); };
  for (const z of frames) { const [w, h] = at(z); b.add('dark', loft([[z - 0.09, half(w + 0.05, h + 0.05)], [z + 0.09, half(w + 0.05, h + 0.05)]])); }
  // the sill round the foot of the glass
  const rim = (o, y) => rows.map(([z, w], i) => [z + (i === 0 ? -o : i === rows.length - 1 ? o : 0), [[0, y], [w + o, y], [w + o + 0.06, y - 0.24], [0, y - 0.24]]]);
  b.add('dark', loft(rim(0.12, sill + 0.05)));
}

// An engine: a round nozzle with a retro sun in it, bulging out of the back and cut by stripes that widen towards the bottom.
export function sunEngine({ b, neon }, x, y, z, r, bulge = 0.5) {
  b.add('dark', new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.1, 18).rotateX(PI / 2), x, y, z);
  b.add('dark', torusZ(r * 1.08, r * 0.13, 6, 20), x, y, z + 0.05);
  for (const [hi, lo] of [[1, 0.26], [0.16, -0.1], [-0.24, -0.44], [-0.6, -0.74]]) {
    const n = 12, g = new THREE.PlaneGeometry(2, 1, n, 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = lo + (p.getY(i) + 0.5) * (hi - lo), u = p.getX(i) * Math.sqrt(Math.max(0, 1 - v * v));
      p.setXYZ(i, u * r, v * r, 0.08 + bulge * r * Math.sqrt(Math.max(0, 1 - u * u - v * v)));
    }
    neon(g, (_, yy) => sunset((1 - yy / r) * 0.42), x, y, z);
  }
}
// A subwoofer facing forward: rubber surround, a deep cone with lit rings, the team colour in the middle. Leave it a hole about 0.5 r deep.
export function subwoofer({ b, neon }, x, y, z, r) {
  b.add('dark', torusZ(r, r * 0.154, 6, 20), x, y, z);
  neon(new THREE.TorusGeometry(r * 0.83, r * 0.046, 5, 24), SUNSET[2], x, y, z - r * 0.09);
  b.add('dark', flat(new THREE.CylinderGeometry(r * 0.31, r * 0.89, r * 0.46, 18, 1, true).rotateX(PI / 2).scale(-1, 1, 1)), x, y, z + r * 0.23);   // the cone, seen from inside
  neon(new THREE.RingGeometry(r * 0.54, r * 0.615, 24), SUNSET[1], x, y, z + r * 0.185);
  neon(new THREE.SphereGeometry(r * 0.323, 12, 8), 'team', x, y, z + r * 0.385, 0, 0, 0, 1, 1, 0.6);
}
// thin flat lit strips along a line of [x, z] points, at height y
export function line({ neon }, pts, y, w, colour, s = 1, at = [0, 0, 0, 0, 0, 0]) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az);
    neon(new THREE.BoxGeometry(L + w, w, w).rotateY(-Math.atan2(bz - az, bx - ax)).translate((ax + bx) / 2, y, (az + bz) / 2), colour, ...at, s, 1, 1);
  }
}
// three sunset stripes side by side across a wing: each runs from the point a to the point c, the next one `step` further on
export function stripes({ neon }, a, c, step, w, y, s, at = [0, 0, 0, 0, 0, 0]) {
  for (let k = 0; k < 3; k++) {
    const o = k * step, sh = new THREE.Shape(); sh.moveTo(a[0], a[1] + o); sh.lineTo(c[0], c[1] + o); sh.lineTo(c[0], c[1] + o + w); sh.lineTo(a[0], a[1] + o + w);
    neon(new THREE.ShapeGeometry(sh).rotateX(PI / 2).translate(0, y, 0), SUNSET[k], ...at, s, 1, 1);
  }
}
export const fin = (b, key, pts, t, x, y, z, lean, s) => b.add(key, plate(pts, t, 0.05), s * x, y, z, 0, 0, s > 0 ? PI / 2 - lean : PI / 2 + lean);
export const octo = (r1, r2, len) => new THREE.CylinderGeometry(r1, r2, len, 8).rotateY(PI / 8).toNonIndexed().rotateX(PI / 2);
export const flat = (g) => { g.computeVertexNormals(); return g; };

// ---- SAWTOOTH: the all-rounder. A low wedge under a long canopy, wings cut like a sawtooth wave, two engines riding on the wings under tall raked fins ----
export function buildSawtooth(accent) {
  const K = kit('sawtooth', accent), { b, neon } = K;
  b.add('hull', loft([st(-10.3, 0.12, 0.3, 0.14, -0.3, -0.42, -0.55), st(-7.6, 0.42, 0.95, 0.4, 0.05, -0.3, -0.72), st(-4.6, 0.7, 1.45, 0.7, 0.42, -0.22, -0.9),
    st(-1.4, 0.95, 1.75, 0.95, 0.62, -0.15, -1.0), st(2.4, 0.95, 1.75, 0.95, 0.66, -0.1, -0.95), st(5.2, 0.7, 1.35, 0.7, 0.5, -0.05, -0.6)]));
  b.add('dark', loft([st(-11.0, 0.05, 0.1, 0.05, -0.38, -0.44, -0.5), st(-9.9, 0.18, 0.4, 0.2, -0.26, -0.42, -0.6)]));                       // nose cap
  canopy(K, [[-5.7, 0.2, 0.05], [-4.3, 0.66, 0.7], [-2.6, 0.82, 1.02], [-0.8, 0.74, 0.95], [0.9, 0.45, 0.5]], 0.5, [-4.3, -2.4, -0.7]);
  b.add('hull', loft([st(0.3, 0.35, 0.7, 0.8, 1.05, 0.7, 0.4), st(1.6, 0.38, 0.75, 0.85, 1.25, 0.75, 0.4), st(5.4, 0.12, 0.35, 0.5, 0.8, 0.55, 0.3)]));   // spine behind the glass
  for (let k = 0; k < 4; k++) b.add('dark', rbox(0.95 - k * 0.12, 0.12, 0.28, 0.03), 0, 1.24 - k * 0.09, 1.7 + k * 0.62, 0.12, 0, 0);          // louvres
  b.add('dark', loft([st(-6.4, 0.3, 0.42, 0.2, -0.7, -0.85, -1.0), st(-3, 0.45, 0.6, 0.35, -0.85, -1.1, -1.35), st(3.4, 0.4, 0.5, 0.3, -0.8, -0.95, -1.1)]));   // keel
  const teeth = [[6.9, 1.7], [6.9, 4.3], [5.2, 2.6], [5.2, 4.7], [3.5, 3.0], [3.5, 5.0]];
  for (const s of [-1, 1]) {
    const W = [0, -0.12, 0, 0, 0, -s * 0.05];
    b.add('hull', plate([[1.2, -4.8], [2.2, -3.6], ...teeth, [1.2, 3.6]], 0.22, 0.07), ...W, s, 1, 1);
    b.add('dark', plate([[1.6, -1.7], [2.6, -1.4], [4.9, 0.9], [4.9, 1.7], [3.3, 2.4], [1.6, 2.4]], 0.05, 0.02), 0, 0.07, 0, 0, 0, -s * 0.05, s, 1, 1);
    for (const y of [0.2, -0.2]) stripes(K, [2.7, -2.55], [6.75, 1.95], 0.5, 0.3, y, s, W);
    line(K, teeth, 0, 0.13, 'team', s, W);                                                                                                        // the wave, lit in the team colour
    // intake under the wing root
    b.add('hull', loft([st(-4.4, 0.3, 0.45, 0.3, 0.3, 0, -0.35), st(-3.4, 0.36, 0.55, 0.36, 0.4, 0, -0.45), st(1.5, 0.2, 0.4, 0.2, 0.3, 0, -0.3)]), s * 1.65, -0.42, 0);
    b.add('dark', rbox(0.62, 0.42, 0.12, 0.04), s * 1.65, -0.45, -4.42);
    // engine on the wing, sun out of the back
    b.add('hull', flat(octo(0.82, 0.98, 3.4)), s * 2.75, 0.62, 2.2); b.add('hull', flat(octo(0.98, 0.84, 2.0)), s * 2.75, 0.62, 4.9);
    b.add('dark', torusZ(0.76, 0.13, 6, 8).rotateZ(PI / 8), s * 2.75, 0.62, 0.5); b.add('dark', new THREE.SphereGeometry(0.62, 8, 6), s * 2.75, 0.62, 0.75, 0, 0, 0, 1, 1, 0.9);
    b.add('dark', flat(octo(1.02, 1.02, 0.35)), s * 2.75, 0.62, 3.0);
    b.add('hull', rbox(0.5, 0.7, 4.4, 0.1), s * 2.75, 0.1, 2.4);
    sunEngine(K, s * 2.75, 0.62, 5.9, 0.78);
    // tall raked fin
    fin(b, 'hull', [[0, 1.2], [3.5, 4.7], [3.6, 5.9], [2.1, 4.9], [2.1, 6.0], [0, 4.6]], 0.14, 2.85, 1.35, 0, 0.22, s);
    fin(b, 'dark', [[0.5, 2.3], [2.6, 4.45], [1.9, 4.45], [0.5, 3.6]], 0.2, 2.85, 1.35, 0, 0.22, s);
    neon(new THREE.BoxGeometry(0.16, 0.16, 1.3), 'team', s * 3.65, 4.95, 5.3);
    // cannon under the wing
    b.add('hull', loft([st(-3.6, 0.12, 0.26, 0.12, 0.24, 0, -0.24), st(-2.4, 0.2, 0.36, 0.2, 0.34, 0, -0.34), st(1.2, 0.1, 0.24, 0.1, 0.24, 0, -0.2)]), s * 3.9, -0.55, 0);
    b.add('dark', cylZ(0.11, 0.13, 3.6, 8), s * 3.9, -0.55, -4.9); b.add('dark', flat(octo(0.2, 0.2, 0.6)), s * 3.9, -0.55, -6.6);
    neon(new THREE.BoxGeometry(0.05, 0.1, 3.8), 0x35e0ff, s * 1.52, 0.02, -2.6, 0, -s * 0.1, 0);                                                   // cyan chine light
  }
  return K.finish();
}

// ---- ARP: a dart. Big glass, one big sun at the back and three winglets a side, each a step higher than the last ----
export function buildArp(accent) {
  const K = kit('arp', accent), { b, neon } = K;
  b.add('hull', loft([st(-6.0, 0.08, 0.2, 0.1, -0.22, -0.32, -0.42), st(-3.8, 0.3, 0.66, 0.3, 0.08, -0.22, -0.52), st(-1.2, 0.5, 0.95, 0.5, 0.34, -0.12, -0.62),
    st(1.4, 0.55, 0.98, 0.55, 0.5, 0, -0.6), st(3.6, 0.5, 0.86, 0.5, 0.72, 0.1, -0.52)]));
  b.add('dark', loft([st(-6.6, 0.03, 0.06, 0.03, -0.3, -0.33, -0.37), st(-5.7, 0.13, 0.28, 0.14, -0.18, -0.32, -0.45)]));
  canopy(K, [[-3.7, 0.14, 0.04], [-2.6, 0.5, 0.52], [-1.3, 0.62, 0.76], [0.1, 0.52, 0.66], [1.3, 0.3, 0.34]], 0.3, [-2.5, -0.9]);
  b.add('dark', rbox(0.5, 0.4, 3.6, 0.08), 0, -0.6, 0.4);
  b.add('hull', flat(octo(0.9, 1.02, 1.6)), 0, 0.1, 3.0); b.add('dark', flat(octo(1.05, 1.05, 0.3)), 0, 0.1, 2.9);
  sunEngine(K, 0, 0.1, 3.85, 0.88, 0.45);
  for (const s of [-1, 1]) {
    // the arpeggio: low, middle, high
    [[0.55, 3.6, -0.32, -0.6, 0], [0.55, 3.15, 0.12, 0.75, 0.2], [0.45, 2.7, 0.55, 2.0, 0.42]].forEach(([x0, span, y, z, up], k) => {
      const at = [s * 0.25, y, z, 0, 0, s * up];
      b.add(k === 1 ? 'dark' : 'hull', plate([[x0, -0.75], [span, 0.95], [span, 1.6], [x0, 0.85]], 0.1, 0.04), ...at, s, 1, 1);
      neon(new THREE.BoxGeometry(0.1, 0.13, 0.85), 'team', s * (0.25 + (span + 0.05) * Math.cos(up)), y + (span + 0.05) * Math.sin(up), z + 1.27, 0, 0, s * up);
      const sh = new THREE.Shape(); sh.moveTo(x0 + 0.5, 0.0); sh.lineTo(span - 0.12, 1.03); sh.lineTo(span - 0.12, 1.3); sh.lineTo(x0 + 0.5, 0.35);
      for (const yy of [0.105, -0.105]) neon(new THREE.ShapeGeometry(sh).rotateX(PI / 2).translate(0, yy, 0), SUNSET[2 - k], ...at, s, 1, 1);
    });
    b.add('hull', loft([st(-2.0, 0.08, 0.17, 0.08, 0.16, 0, -0.16), st(-1.1, 0.12, 0.24, 0.12, 0.22, 0, -0.22), st(1.2, 0.06, 0.14, 0.06, 0.12, 0, -0.12)]), s * 1.22, -0.36, 0);
    b.add('dark', cylZ(0.07, 0.09, 2.2, 8), s * 1.22, -0.36, -2.8); b.add('dark', flat(octo(0.13, 0.13, 0.4)), s * 1.22, -0.36, -3.8);
    neon(new THREE.BoxGeometry(0.04, 0.07, 2.6), 0x35e0ff, s * 0.86, 0.02, -2.4, 0, -s * 0.13, 0);
  }
  return K.finish();
}

// ---- BASS DROP: the bomber. A slab of a wedge between two barrels: a subwoofer in the front of each, a big sun in the back ----
export function buildBassDrop(accent) {
  const K = kit('bassdrop', accent), { b, neon } = K;
  b.add('hull', loft([st(-8.6, 0.55, 0.8, 0.5, -0.12, -0.35, -0.62), st(-6.6, 1.0, 1.45, 0.9, 0.4, -0.25, -0.95), st(-3.0, 1.45, 2.1, 1.3, 0.95, -0.1, -1.2),
    st(1.5, 1.5, 2.2, 1.4, 1.1, 0, -1.2), st(6.0, 1.1, 1.7, 1.0, 0.85, 0.05, -0.8)]));
  b.add('dark', rbox(1.25, 0.3, 0.5, 0.08), 0, -0.36, -8.65);                                                                                     // chin sensor bar
  neon(new THREE.BoxGeometry(1.0, 0.08, 0.08), 0x35e0ff, 0, -0.34, -8.93);
  canopy(K, [[-6.5, 0.6, 0.06], [-5.2, 0.92, 0.72], [-3.7, 0.98, 0.9], [-2.2, 0.8, 0.72], [-1.3, 0.62, 0.45]], 0.72, [-5.2, -3.7, -2.3]);
  // the equaliser down its back
  [0.95, 1.45, 1.15, 1.7, 1.3, 0.85, 0.55].forEach((h, k) => {
    const z = -0.5 + k * 0.95; b.add('dark', rbox(1.5, h, 0.62, 0.06), 0, 0.95 + h / 2 - 0.15, z);
    neon(new THREE.BoxGeometry(1.52, 0.14, 0.64), sunset(1 - h / 1.7), 0, 0.95 + h - 0.24, z); neon(new THREE.BoxGeometry(1.52, 0.1, 0.64), 0x35e0ff, 0, 1.2, z);
  });
  // the bomb in its belly cradle
  b.add('dark', rbox(1.5, 0.5, 5.0, 0.1), 0, -1.3, 0.6);
  neon(new THREE.SphereGeometry(0.72, 14, 10), (x, y) => sunset(0.5 - y / 0.72 * 0.45), 0, -1.85, 0.4, 0, 0, 0, 1, 1, 2.3);
  for (const z of [-0.8, 0.4, 1.6]) b.add('dark', torusZ(0.76, 0.1, 6, 16), 0, -1.85, z);
  for (const s of [-1, 1]) {
    const x = s * 3.55, y = 0;
    // barrel, subwoofer in front, sun behind
    b.add('hull', cylZ(1.42, 1.5, 3.1, 16), x, y, -1.05); b.add('hull', new THREE.CylinderGeometry(1.42, 1.42, 1.0, 16, 1, true).rotateX(PI / 2), x, y, -3.0); b.add('hull', cylZ(1.5, 1.2, 5.0, 16), x, y, 3.0);
    b.add('dark', cylZ(1.56, 1.56, 0.5, 16), x, y, 0.7); b.add('dark', cylZ(1.34, 1.34, 0.4, 16), x, y, 4.6);
    subwoofer(K, x, y, -3.5, 1.3);
    sunEngine(K, x, y, 5.5, 1.16);
    b.add('hull', rbox(1.6, 1.0, 5.4, 0.15), s * 2.2, -0.1, 0.6);                                                                                 // join to the body
    // short thick wing with a cannon under it
    b.add('hull', plate([[4.6, -2.4], [7.1, 0.2], [7.1, 3.0], [4.6, 3.4]], 0.34, 0.08), 0, -0.1, 0, 0, 0, 0, s, 1, 1);
    for (const yy of [0.2, -0.4]) stripes(K, [4.75, -1.3], [6.95, 0.98], 0.6, 0.36, yy, s);
    neon(new THREE.BoxGeometry(0.18, 0.24, 2.6), 'team', s * 7.18, -0.1, 1.6);
    b.add('hull', rbox(0.8, 0.8, 2.8, 0.12), s * 5.7, -0.55, -0.2);
    b.add('dark', cylZ(0.2, 0.24, 4.6, 10), s * 5.7, -0.55, -3.6); b.add('dark', flat(octo(0.36, 0.36, 0.9)), s * 5.7, -0.55, -5.9);
    // raked fin on the barrel
    fin(b, 'hull', [[0, 1.0], [2.5, 3.9], [2.6, 5.7], [0, 4.9]], 0.22, 3.75, 1.3, 0, 0.16, s);
    fin(b, 'dark', [[0.5, 2.2], [2.0, 3.9], [2.0, 4.7], [0.5, 4.2]], 0.3, 3.75, 1.3, 0, 0.16, s);
    neon(new THREE.BoxGeometry(0.2, 0.18, 1.8), 'team', s * 4.2, 3.95, 4.8);
  }
  return K.finish();
}
