// carrierMocks.js - MOCK-UPS of the four factions' carriers for the carrier battle (not in the game). See carriers.html.
// All four share the flying layout of src/world/carriers.js: a 90 m square tunnel along z (bow at -z) with the reactor chamber in the
// middle, launch bays on the far side (-x), four big guns on the side that faces the enemy (+x). Sizes in metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeBuilder, plate, torusZ, tex } from '/src/enemies/shipModels.js';
import { projectUV } from '/src/ship/textures.js';
import { loft, st, sunset, SUNSET, NIGHT, sunEngine } from '/src/enemies/collectiveModels.js';

const PI = Math.PI, B = 45, C = (c) => new THREE.Color(c);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

function kit(paint, team) {
  const b = makeBuilder(), lit = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), T = C(team);
  const neon = (geo, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = g.attributes.position, c = new Float32Array(p.count * 3);
    const flat = colour === 'team' ? T : typeof colour === 'number' ? C(colour) : colour;
    for (let i = 0; i < p.count; i++) (typeof flat === 'function' ? flat(p.getX(i), p.getY(i), p.getZ(i)) : flat).toArray(c, i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    lit.push(g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz))));
  };
  const finish = () => {
    const root = new THREE.Group(), parts = [];
    for (const key of Object.keys(paint)) {
      const mesh = b.build(key, null); if (!mesh) continue;
      const g = mesh.geometry, n = g.attributes.position.count, c = new Float32Array(n * 3), cc = C(paint[key]);
      projectUV(g, 60); for (let i = 0; i < n; i++) cc.toArray(c, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g);
    }
    const hull = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, emissive: 0x505050 }); hull.userData.paintGlow = true;
    root.add(new THREE.Mesh(mergeGeometries(parts), hull), new THREE.Mesh(mergeGeometries(lit), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide })));
    return { root };
  };
  return { b, add: b.add, neon, finish };
}

// ---- shapes ----
const full = (half) => [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
// a hull with the tunnel through it: stations as for loft(); its ends have the square hole of the tunnel in them
function hollow(rows) {
  const pos = [], R = rows.map(([z, h]) => full(h).map(([x, y]) => [x, y, z])), n = R[0].length;
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; pos.push(...R[i][j], ...R[i + 1][j], ...R[i][k], ...R[i][k], ...R[i + 1][j], ...R[i + 1][k]); }
  const side = new THREE.BufferGeometry(); side.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); side.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); side.computeVertexNormals();
  const cap = ([z, h], back) => {
    const s = new THREE.Shape(full(h).map((p) => new THREE.Vector2(...p))), o = new THREE.Path(); o.moveTo(-B, -B); o.lineTo(B, -B); o.lineTo(B, B); o.lineTo(-B, B); o.lineTo(-B, -B); s.holes.push(o);
    const g = new THREE.ShapeGeometry(s); if (!back) g.rotateY(PI); return g.translate(0, 0, z).toNonIndexed();
  };
  return mergeGeometries([side, cap(rows[0], false), cap(rows[rows.length - 1], true)]);
}
const sec = (z, w, h, c = 0.75, v = 0.6, y = 0) => [z, [[0, y + h], [w * c, y + h], [w, y + h * v], [w, y - h * v], [w * c, y - h], [0, y - h]]];   // a chamfered box
const turned = (prof, segs = 18) => { const g = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(Math.max(r, 0.01), z)), segs); return g.rotateX(PI / 2); };   // [radius, z] pairs
const solidRing = (R0, R1, d, segs) => { const s = new THREE.Shape(); s.absarc(0, 0, R1, 0, PI * 2); const o = new THREE.Path(); o.absarc(0, 0, R0, 0, PI * 2, true); s.holes.push(o); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: segs }).translate(0, 0, -d / 2); };
const strut = (K, key, a, c, w, d) => { const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], L = Math.hypot(dx, dy, dz), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize()); K.add(key, box(w, L, d).applyQuaternion(q), (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2); };

// ---- what every carrier has ----
// the inside: tunnel walls with light rings, the reactor chamber and its core
function inside(K, z0, z1, wall, ringCol, coreCol) {
  const cz = 130, cx = 130, cy = 90;
  for (const [a, c] of [[z0, -cz], [cz, z1]]) {
    for (const s of [-1, 1]) { K.add(wall, new THREE.PlaneGeometry(2 * B, c - a).rotateX(s > 0 ? PI / 2 : -PI / 2), 0, s * B, (a + c) / 2); K.add(wall, new THREE.PlaneGeometry(c - a, 2 * B).rotateY(s > 0 ? -PI / 2 : PI / 2), s * B, 0, (a + c) / 2); }
    for (let z = a + 55; z < c; z += 110) for (const s of [-1, 1]) { K.neon(box(2 * B, 1.5, 4), ringCol, 0, s * (B - 1), z); K.neon(box(1.5, 2 * B, 4), ringCol, s * (B - 1), 0, z); }
  }
  for (const s of [-1, 1]) {
    K.add(wall, new THREE.PlaneGeometry(2 * cx, 2 * cz).rotateX(s > 0 ? PI / 2 : -PI / 2), 0, s * cy, 0); K.add(wall, new THREE.PlaneGeometry(2 * cz, 2 * cy).rotateY(s > 0 ? -PI / 2 : PI / 2), s * cx, 0, 0);
  }
  K.add(wall, box(50, 12, 50), 0, 85, 0); K.neon(new THREE.IcosahedronGeometry(18, 1), coreCol, 0, 66, 0);
}
// the frame round a mouth of the tunnel at z
function mouth(K, z, key, t, d, colour) {
  for (const s of [-1, 1]) {
    K.add(key, box(2 * B + 2 * t, t, d), 0, s * (B + t / 2), z); K.add(key, box(t, 2 * B, d), s * (B + t / 2), 0, z);
    for (const f of [-1, 1]) { K.neon(box(2 * B + 6, 5, 1), colour, 0, s * (B + 3), z + f * (d / 2 + 0.6)); K.neon(box(5, 2 * B, 1), colour, s * (B + 3), 0, z + f * (d / 2 + 0.6)); }
  }
}
// a launch bay: a deep box open on the side `s`, its inside lit. x = where its mouth is
export const BAYS = []; let current = '';   // (for the check in carriers.html)
function bay(K, s, x, y, z, len, h, depth, key, dark, light, floor) {
  BAYS.push({ k: current, x, y, z, len, h });
  const xm = s * (x - depth / 2);
  for (const v of [-1, 1]) { K.add(key, box(depth, 14, len + 28), xm, y + v * (h / 2 + 7), z); K.add(key, box(depth, h, 14), xm, y, z + v * (len / 2 + 7)); }
  K.add(dark, box(6, h, len), s * (x - depth + 3), y, z);
  K.neon(box(1, h * 0.5, len * 0.94), light, s * (x - depth + 7), y + h * 0.04, z);
  for (const v of [-1, 1]) { K.neon(box(1.4, 5, len + 10), 'team', s * (x + 0.6), y + v * (h / 2 + 3), z); K.neon(box(1.4, h + 10, 5), 'team', s * (x + 0.6), y, z + v * (len / 2 + 3)); }
  for (let k = 0; k < 3; k++) K.neon(box(depth * 0.8, 0.8, 5), floor, xm, y - h / 2 + 0.6, z + (k - 1) * len * 0.3);
}
// a big gun on the side that faces the enemy (+x): a stepped turret and two very long barrels
function bigGun(K, x, y, z, k, key, dark, light) {
  K.add(dark, new THREE.CylinderGeometry(40 * k, 48 * k, 22 * k, 12).rotateZ(-PI / 2), x + 8 * k, y, z);
  K.add(key, loft([sec(-40 * k, 26 * k, 26 * k), sec(-18 * k, 36 * k, 34 * k), sec(30 * k, 30 * k, 30 * k)]).rotateY(-PI / 2 + PI), x + 40 * k, y, z);
  for (const s of [-1, 1]) { K.add(dark, turned([[8, 0], [8, 40], [6, 42], [6, 118], [9, 120], [9, 140], [0, 140]].map(([r, d]) => [r * k, d * k]), 10).rotateY(PI / 2), x + 62 * k, y, z + s * 15 * k); K.neon(torusZ(7.4 * k, 1.8 * k, 4, 10).rotateY(PI / 2), light, x + 122 * k, y, z + s * 15 * k); }
}
// a shield dome (one of the three hardpoints)
function dome(K, x, y, z, r, key, light, up = 1) {
  K.add(key, new THREE.CylinderGeometry(r * 1.15, r * 1.35, r * 0.5, 12), x, y + up * r * 0.2, z, up < 0 ? PI : 0);
  K.neon(new THREE.CylinderGeometry(r * 1.06, r * 1.06, r * 0.16, 16), light, x, y + up * r * 0.52, z);
  K.add(key, new THREE.SphereGeometry(r, 12, 6, 0, PI * 2, 0, PI / 2), x, y + up * r * 0.58, z, up < 0 ? PI : 0);
}
const windows = (K, x, y, z0, z1, step, colour, h = 5, on = 0.72) => { let r = 7; for (let z = z0; z < z1; z += step) for (const s of [-1, 1]) { r = (r * 73 + 41) % 101; if (r / 101 < on) K.neon(box(1.5, h, step * 0.55), colour, s * (typeof x === 'function' ? x(z) : x), y, z); } };

// ======== LOOP STATION: Synthwave Collective. A wedge flying through a giant loop ========
export function loopStation(team = 0x35e0ff) {
  current = 'loopStation'; BAYS.length = 0;
  const K = kit({ hull: 0x8f82e6, deep: 0x5a4db4, dark: 0x2c2963 }, team), { add, neon } = K;
  add('hull', hollow([st(-900, 80, 130, 75, 78, 0, -78), st(-560, 115, 205, 105, 112, 0, -100), st(-60, 130, 250, 125, 128, 0, -118), st(620, 130, 250, 125, 128, 0, -118), st(900, 105, 180, 95, 98, 0, -92)]));
  inside(K, -905, 905, 'dark', C(0x35e0ff), C(0xff3f8e)); mouth(K, -905, 'dark', 26, 40, 'team'); mouth(K, 905, 'dark', 26, 40, SUNSET[1]);
  // the bow: two long blades either side of the mouth, joined under it
  for (const s of [-1, 1]) {
    add('hull', loft([st(-1330, 2, 5, 2, 8, 0, -8), st(-1120, 12, 26, 12, 34, 0, -34), st(-895, 26, 44, 26, 74, 0, -74)]), s * 98, 0, 0);
    neon(box(4, 5, 440), 'team', s * 126, 0, -1110, 0, s * 0.045, 0);
    for (let k = 0; k < 3; k++) neon(box(7, 2, 190), SUNSET[k], s * (84 + k * 14), 62 - k * 3, -985, -0.2, 0, 0);
  }
  // the deck climbs in lit steps to the bridge
  [[-820, 92, 78], [-640, 108, 100], [-430, 116, 122], [-190, 116, 144], [70, 112, 166]].forEach(([z, w, y], k) => {
    const zb = 640 - k * 24; add(k % 2 ? 'deep' : 'hull', loft([[z, [[0, y + 34], [w * 0.72, y + 34], [w, y + 20], [w, y - 20], [0, y - 20]]], [zb, [[0, y + 34], [w * 0.72, y + 34], [w, y + 20], [w, y - 20], [0, y - 20]]]]));
    neon(box(w * 1.45, 9, 2), sunset(k / 4), 0, y + 16, z - 1);
  });
  // two rows of raised plates and stripes on the foredeck
  // the loop itself, on four arms: you can fly between it and the hull
  const LZ = 150; add('hull', solidRing(425, 492, 120, 28), 0, 0, LZ); add('dark', solidRing(415, 502, 62, 28), 0, 0, LZ);
  for (const f of [-1, 1]) for (let k = 0; k < 3; k++) neon(new THREE.RingGeometry(436 + k * 18, 446 + k * 18, 56), SUNSET[k], 0, 0, LZ + f * 61);
  neon(new THREE.CylinderGeometry(503, 503, 10, 56, 1, true).rotateX(PI / 2), 'team', 0, 0, LZ);
  for (let k = 0; k < 24; k++) { const a = (k + 0.5) / 24 * PI * 2; if (k % 3) add('deep', box(40, 16, 96), Math.cos(a) * 499, Math.sin(a) * 499, LZ, 0, 0, a + PI / 2); }
  for (const a of [0.55, PI - 0.55, PI + 0.55, -0.55]) { const u = [Math.cos(a), Math.sin(a)]; strut(K, 'dark', [u[0] * 150, u[1] * 150, LZ + 60], [u[0] * 430, u[1] * 430, LZ], 26, 90); neon(box(5, 230, 3), SUNSET[2], u[0] * 320, u[1] * 320, LZ - 24, 0, 0, a - PI / 2); }
  // bridge
  add('hull', loft([sec(330, 60, 34, 0.75, 0.4, 234), sec(360, 74, 44, 0.75, 0.4, 244), sec(540, 66, 40, 0.75, 0.4, 240)])); neon(box(104, 24, 3), (x, y) => (y > 4 ? sunset(0.95) : sunset(0.6)), 0, 254, 342, -0.42, 0, 0); add('dark', box(120, 9, 170), 0, 292, 440); add('dark', box(8, 90, 24), 0, 340, 480); neon(box(10, 6, 40), 'team', 0, 386, 480);
  for (const s of [-1, 1]) neon(box(2, 9, 110), SUNSET[2], s * 74, 252, 440);
  // engines: two great striped suns out on wings, two smaller ones on the hull
  for (const s of [-1, 1]) {
    add('hull', plate([[200, 330], [420, 560], [420, 800], [200, 860]], 40, 8), 0, 0, 0, 0, 0, 0, s, 1, 1); for (let k = 0; k < 3; k++) neon(plate([[250, 440 + k * 44], [340, 535 + k * 44], [340, 555 + k * 44], [250, 460 + k * 44]], 44, 0), SUNSET[k], 0, 0, 0, 0, 0, 0, s, 1, 1);
    add('hull', turned([[0, 440], [70, 452], [104, 540], [118, 700], [112, 930], [0, 930]], 8).toNonIndexed(), s * 440, 0, 0); add('dark', turned([[122, 640], [124, 645], [124, 690], [122, 695]], 8), s * 440, 0, 0);
    add('dark', turned([[0, 434], [64, 436], [74, 456]], 8), s * 440, 0, 0); sunEngine({ b: K.b, neon }, s * 440, 0, 932, 98); sunEngine({ b: K.b, neon }, s * 122, -10, 905, 46);
    const F = [[0, 640], [190, 830], [200, 930], [120, 880], [0, 900]]; add('hull', plate(F, 16, 3), s * 440, 105, 0, 0, 0, s > 0 ? PI / 2 - 0.3 : PI / 2 + 0.3); neon(box(20, 12, 100), 'team', s * 499, 296, 880, 0, 0, -s * 0.3);
    add('deep', plate([[0, 700], [110, 830], [115, 900], [0, 890]], 14, 3), s * 440, -105, 0, 0, 0, s > 0 ? -PI / 2 + 0.3 : -PI / 2 - 0.3);
  }
  bay(K, -1, 330, 0, -420, 190, 76, 104, 'deep', 'dark', C(0xffb060), SUNSET[0]); bay(K, -1, 344, 0, -120, 130, 76, 92, 'deep', 'dark', C(0xffb060), SUNSET[0]); bay(K, -1, 348, 0, 300, 130, 76, 92, 'deep', 'dark', C(0xffb060), SUNSET[0]);
  for (const [z, x] of [[-560, 198], [-300, 228], [-60, 246], [370, 246]]) bigGun(K, x, 0, z, 1.15, 'deep', 'dark', SUNSET[1]);
  dome(K, 0, 112, -735, 30, 'dark', SUNSET[2]); dome(K, 0, 208, 200, 34, 'dark', SUNSET[2]); dome(K, 0, -140, -120, 40, 'dark', SUNSET[2], -1);
  add('deep', loft([st(-640, 20, 44, 20, -90, -104, -122), st(-240, 60, 84, 60, -100, -120, -140), st(700, 60, 84, 60, -100, -120, -140), st(820, 30, 50, 30, -80, -100, -118)])); for (let k = 0; k < 3; k++) for (const s of [-1, 1]) neon(box(9, 3, 560), SUNSET[k], s * (18 + k * 17), -141, 330);
  windows(K, (z) => (z < -60 ? 205 + (z + 560) * 0.09 : 250) - 24, 62, -540, 600, 34, C(0xffd9a0)); windows(K, 238, -62, -40, 600, 34, C(0xff8fd0));
  return K.finish();
}

// ======== SYMPHONY: Metronome Authority. Three hulls abreast in perfect order, runways on the outer two ========
export function symphony(team = 0xff4a3a) {
  current = 'symphony'; BAYS.length = 0;
  const K = kit({ hull: 0xf6f8ff, navy: 0x3550a8, dark: 0x39415e }, team), { add, neon } = K, AM = C(0xffa21f), HOT = C(0xfff0bf), DEEP = C(0xc9620a);
  const slots = (x, y, z, w, h, n, t) => { neon(new THREE.PlaneGeometry(2 * w, 2 * h, 1, 6), (_, yy) => (Math.abs(yy) < h * 0.4 ? HOT : Math.abs(yy) < h * 0.8 ? AM : DEEP), x, y, z); for (const s of [-1, 1]) { add('dark', box(2 * w + 2 * t, t, t * 3), x, y + s * (h + t / 2), z); add('dark', box(t, 2 * h, t * 3), x + s * (w + t / 2), y, z); } for (let k = 1; k < n; k++) add('dark', box(t * 0.7, 2 * h, t * 2.4), x - w + 2 * w * k / n, y, z); };
  add('navy', hollow([sec(-820, 112, 98), sec(-760, 146, 118), sec(780, 146, 118), sec(860, 116, 100)]));
  inside(K, -845, 885, 'dark', AM, HOT); mouth(K, -830, 'hull', 34, 60, AM); mouth(K, 870, 'hull', 34, 60, AM);
  for (let k = 0; k < 8; k++) for (const v of [-1, 1]) add('hull', loft([[-735 + k * 190, [[0, 14], [92, 14], [112, 0], [0, 0]]], [-575 + k * 190, [[0, 14], [92, 14], [112, 0], [0, 0]]]]), 0, v * 118, 0, 0, 0, v < 0 ? PI : 0);
  const OX = 350, W = 92, H = 74;
  for (const s of [-1, 1]) {
    // an outer hull: upright ram bow, armour in equal plates over a navy core
    add('navy', loft([sec(-1000, W * 0.9, H * 0.9), sec(-960, W, H), sec(780, W, H), sec(840, W * 0.85, H * 0.85)]), s * OX, 0, 0);
    add('hull', loft([[-1200, [[0, 96], [2, 96], [5, 60], [5, -80], [2, -100], [0, -100]]], [-1080, [[0, 90], [36, 90], [52, 50], [52, -56], [36, -88], [0, -88]]], [-960, [[0, 82], [74, 82], [98, 48], [98, -48], [74, -82], [0, -82]]]]), s * OX, 0, 0);
    neon(box(5, 120, 4), 'team', s * OX, -8, -1203);
    for (let k = 0; k < 9; k++) if (!(s < 0 && [1, 4, 7].includes(k))) add('hull', loft([sec(-930 + k * 190, W + 9, H + 8), sec(-770 + k * 190, W + 9, H + 8)]), s * OX, 0, 0);
    // the runway: a flat deck, a centre line of marks at exact intervals, team-colour edges
    add('hull', box(214, 12, 1720), s * OX, H + 14, -70); add('dark', box(150, 3, 1660), s * OX, H + 21, -70);
    for (let k = 0; k < 24; k++) neon(box(k % 4 ? 6 : 60, 1.4, k % 4 ? 34 : 8), k % 4 ? AM : HOT, s * OX, H + 23.5, -860 + k * 68);
    for (const e of [-1, 1]) neon(box(4, 4, 1700), 'team', s * OX + e * 107, H + 18, -70);
    slots(s * OX, 0, 850, 66, 48, 5, 12);
    for (const z of [-560, 0, 560]) { add('hull', loft([sec(z - 70, 70, 30), sec(z + 70, 70, 30)]), s * 200, 0, 0); add('navy', loft([sec(z - 22, 70, 33), sec(z + 22, 70, 33)]), s * 200, 0, 0); neon(box(110, 5, 3), AM, s * 190, 14, z - 71); }
    // fins
    const F = [[0, 640], [150, 760], [150, 850], [0, 840]]; for (const v of [1, -1]) { add('hull', plate(F, 16, 3), s * (OX + 80), v * 70, 0, 0, 0, v * (PI / 2 - s * 0.12) ); neon(box(20, 12, 94), 'team', s * (OX + 80) + s * Math.sin(0.12) * 156, v * 224, 805, 0, 0, -s * v * 0.12); }
    for (let k = 0; k < 40; k++) neon(box(2, k % 4 ? 9 : 22, 9), AM, s * (OX - W - 10), -6, -860 + k * 40);
  }
  slots(-85, 0, 866, 22, 60, 2, 8); slots(85, 0, 866, 22, 60, 2, 8);
  // the tower, in tiers
  const tier = (key, y, h, w, z0, z1, k = 0.86) => add(key, loft([[y, [[0, -z0], [w * 0.7, -z0], [w, -z0 - w * 0.3], [w, -z1 + w * 0.2], [w * 0.8, -z1], [0, -z1]]], [y + h, [[0, -z0 - h * 0.3], [w * 0.7 * k, -z0 - h * 0.3], [w * k, -z0 - w * 0.3 - h * 0.3], [w * k, -z1 + w * 0.2], [w * 0.8 * k, -z1], [0, -z1]]]]).rotateX(-PI / 2));
  tier('hull', 128, 70, 108, 180, 520); tier('navy', 196, 14, 96, 206, 520, 1); tier('hull', 210, 70, 84, 226, 480); tier('dark', 278, 8, 80, 236, 472, 1); neon(loft([[284, [[0, -248], [48, -248], [68, -266], [68, -440], [54, -456], [0, -456]]], [306, [[0, -254], [48, -254], [68, -272], [68, -440], [54, -456], [0, -456]]]]).rotateX(-PI / 2), AM); tier('dark', 304, 8, 78, 238, 470, 1); tier('hull', 311, 36, 62, 262, 440);
  for (const y of [160, 236]) windows(K, y < 200 ? 103 : 78, y, 250, 470, 24, HOT, 9, 1); neon(box(100, 9, 3), HOT, 0, 160, 186); neon(box(80, 9, 3), HOT, 0, 236, 231);
  add('dark', box(9, 130, 14), 0, 405, 380); for (const [y, w] of [[400, 90], [430, 60], [455, 34]]) add('dark', box(w, 6, 9), 0, y, 380); neon(box(18, 10, 26), 'team', 0, 474, 380);
  bay(K, -1, OX + W + 80, -4, -644, 150, 78, 74, 'navy', 'dark', HOT, AM); bay(K, -1, OX + W + 80, -4, -74, 100, 78, 74, 'navy', 'dark', HOT, AM); bay(K, -1, OX + W + 80, -4, 496, 150, 78, 74, 'navy', 'dark', HOT, AM);
  for (const z of [-645, -265, 115, 495]) bigGun(K, OX + W + 6, 0, z, 1.2, 'hull', 'dark', AM);
  dome(K, 0, 132, -560, 36, 'navy', AM); dome(K, 0, 132, -130, 36, 'navy', AM); dome(K, 0, -132, 200, 40, 'navy', AM, -1);
  return K.finish();
}

// ======== JUKEBOX: Off-Beat Syndicate. Four stolen hulls welded round one tunnel, an engine as big as a ship ========
export function jukebox(team = 0xffc23a) {
  current = 'jukebox'; BAYS.length = 0;
  const K = kit({ rust: 0xc06a38, maroon: 0x8e3a30, teal: 0x3f9488, steel: 0x8b98a6, dark: 0x453f42, brass: 0xe0a434, yellow: 0xf0c21c, white: 0xeef0f4, navy: 0x2a3e7a, violet: 0x8f82e6 }, team), { add, neon } = K;
  const N = C(0x9dff3a), HOTG = C(0xf0ffc0), MID = C(0x4fb026);
  const jet = (x, y, z, R, L, key) => { add(key, turned([[R * 0.7, -L], [R, -L + R * 0.7], [R * 1.05, -L * 0.5], [R, -R * 0.6]], 14), x, y, z); add('dark', turned([[R, -R * 0.62], [R * 1.04, -R * 0.45], [R * 0.84, 0], [R * 0.72, -R * 0.4]], 14), x, y, z); add('brass', torusZ(R * 1.05, R * 0.07, 4, 16), x, y, z - R * 0.62); neon(new THREE.SphereGeometry(R * 0.76, 16, 10).rotateX(PI / 2).scale(1, 1, 0.5), (a, c) => { const d = Math.hypot(a, c) / R; return d < 0.25 ? HOTG : d < 0.55 ? N : MID; }, x, y, z - R * 0.2); add('dark', turned([[0, -L + R * 0.35], [R * 0.7, -L]], 14).scale(1, 1, 1), x, y, z); };
  const band = (key, z, w, h, d, x = 0, y = 0) => { for (const s of [-1, 1]) { add(key, box(2 * w + 16, 10, d), x, y + s * h, z); add(key, box(10, 2 * h, d), x + s * w, y, z); } };
  // fore: a maroon warship's bow; aft: a rusty hauler. Between them the reactor shows through a cage of girders.
  add('maroon', hollow([st(-900, 74, 112, 70, 74, 0, -74), st(-620, 105, 170, 100, 112, 0, -108), st(-190, 118, 186, 112, 122, 0, -118)])); add('rust', hollow([st(190, 130, 196, 124, 128, 0, -124), st(620, 130, 196, 124, 128, 0, -124), st(900, 84, 126, 80, 88, 0, -86)]));
  inside(K, -905, 905, 'dark', N, HOTG); mouth(K, -905, 'steel', 30, 46, N); mouth(K, 905, 'steel', 30, 46, N);
  add('dark', box(270, 6, 380), 0, 95, 0); add('dark', box(270, 6, 380), 0, -95, 0); for (const s of [-1, 1]) add('dark', box(6, 190, 380), s * 134, 0, 0); for (const s of [-1, 1]) for (const v of [-1, 0, 1]) neon(box(3, 20, 330), v ? MID : N, s * 139, v * 50, 0); neon(box(200, 3, 330), N, 0, 100, 0);
  for (const s of [-1, 1]) for (const v of [-1, 1]) { add('steel', box(20, 20, 400), s * 172, v * 112, 0); for (let k = 0; k < 4; k++) strut(K, 'steel', [s * 172, -112, -190 + k * 95 + (v > 0 ? 95 : 0)], [s * 172, 112, -190 + k * 95 + (v > 0 ? 0 : 95)], 10, 10); }
  for (const z of [-140, -47, 47, 140]) add('steel', box(344, 14, 14), 0, 112, z);
  for (const [k, z, w, h] of [['yellow', -560, 178, 116], ['dark', -300, 190, 124], ['yellow', 260, 202, 131], ['dark', 560, 202, 131]]) band(k, z, w, h, 30);
  // a jaw: a scrap ram under the mouth and a broken spike over it
  add('steel', loft([[-1240, [[0, -66], [6, -66], [10, -76], [0, -90]]], [-1040, [[0, -52], [60, -52], [74, -78], [0, -112]]], [-890, [[0, -48], [96, -48], [110, -80], [0, -118]]]])); add('maroon', loft([[-1110, [[0, 66], [4, 66], [5, 56], [0, 50]]], [-890, [[0, 96], [44, 92], [56, 56], [0, 48]]]]), -36, 0, 0); for (let k = 0; k < 4; k++) add('yellow', box(100 - k * 14, 3, 14), 0, -50, -920 - k * 46, 0.06, 0.4, 0);
  // stolen Authority escort slung under the right side, a Collective wedge on top, a tanker strapped to the left
  add('white', loft([sec(-700, 14, 60), sec(-560, 58, 62), sec(250, 62, 66), sec(330, 46, 50)]), 232, -118, 0); for (const z of [-400, -60, 200]) add('navy', loft([sec(z, 66, 70), sec(z + 44, 66, 70)]), 232, -118, 0); jet(232, -118, 420, 42, 120, 'navy'); add('teal', box(4, 60, 170), 299, -110, -230);
  add('violet', loft([st(-560, 6, 14, 6, 14, 0, -10), st(-330, 60, 100, 56, 46, 0, -40), st(-60, 64, 110, 60, 52, 0, -40)]), 24, 158, -120, 0, 0.1, 0); for (let k = 0; k < 2; k++) neon(box(8, 3, 180), k ? SUNSET[1] : SUNSET[2], 0 + k * 40, 206, -330, -0.09, 0.1, 0);
  add('teal', turned([[0, -640], [60, -632], [98, -580], [104, -540], [104, 60], [98, 100], [50, 150], [0, 156]], 14), -262, 122, 0); for (const z of [-520, -330, -140, 40]) add('brass', torusZ(106, 9, 4, 18), -262, 122, z); for (const z of [-460, -40]) strut(K, 'dark', [-150, 60, z], [-250, 122, z], 26, 40); neon(box(3, 12, 420), N, -368, 126, -240);
  // cargo stacked on the back
  let r = 3; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { r = (r * 31 + 17) % 97; if (r % 5 === 0) continue; add(['rust', 'teal', 'yellow', 'steel', 'maroon', 'navy'][r % 6], box(92, 62, 84), -100 + j * 98, 162 + (r % 3) * 4, 260 + i * 92, 0, ((r % 7) - 3) * 0.02, 0); if (r % 2) add(['maroon', 'steel', 'teal'][r % 3], box(88, 54, 80), -100 + j * 98, 222, 260 + i * 92, 0, ((r % 5) - 2) * 0.04, 0); }
  // the bridge, off to one side on a stalk, with cranes and a dish
  add('steel', box(60, 130, 70), 96, 250, 440); add('maroon', loft([sec(360, 62, 26, 0.8, 0.5), sec(390, 84, 34, 0.8, 0.5), sec(560, 80, 34, 0.8, 0.5)]), 96, 334, 0); neon(loft([sec(368, 60, 13), sec(392, 86, 13), sec(540, 83, 13)]), (x, y) => (y > 0 ? N : MID), 96, 342, 0); add('dark', box(176, 9, 200), 96, 373, 462); add('dark', box(8, 120, 8), 140, 430, 520); neon(new THREE.OctahedronGeometry(11), 'team', 140, 494, 520); add('steel', new THREE.CylinderGeometry(50, 12, 18, 14), 50, 410, 500, 0.7, 0, 0.4);
  for (const [x, z, a] of [[-120, 700, 0.5], [60, 180, -0.8]]) { add('yellow', box(16, 150, 16), x, 200, z); const u = [Math.sin(a), Math.cos(a)]; strut(K, 'yellow', [x - u[0] * 60, 272, z - u[1] * 60], [x + u[0] * 230, 296, z + u[1] * 230], 12, 12); strut(K, 'dark', [x + u[0] * 200, 292, z + u[1] * 200], [x + u[0] * 200, 220, z + u[1] * 200], 3, 3); }
  // one engine as big as a ship, and what was left for the other side
  jet(366, 40, 1120, 178, 760, 'steel'); for (const [k, z] of [['rust', 480], ['maroon', 700], ['yellow', 850]]) add(k, turned([[186, z - 34], [192, z - 28], [192, z + 28], [186, z + 34]], 14), 366, 40, 0); strut(K, 'dark', [160, 0, 520], [240, 30, 520], 60, 130); strut(K, 'dark', [160, 0, 760], [240, 30, 760], 60, 90); neon(box(4, 12, 260), 'team', 552, 40, 610);
  jet(-190, 40, 1010, 74, 360, 'rust'); jet(-176, -104, 960, 52, 300, 'steel'); jet(110, -124, 990, 46, 240, 'brass');
  add('maroon', plate([[0, 700], [230, 890], [230, 980], [0, 940]], 18, 3), -110, 120, 0, 0, 0, PI / 2 + 0.3); neon(box(22, 12, 90), 'team', -182, 352, 936, 0, 0, 0.3); add('violet', plate([[0, 760], [170, 900], [170, 960], [130, 930], [130, 980], [84, 950], [84, 1000], [0, 960]], 16, 3), 366, 210, 0, 0, 0, PI / 2 - 0.25);
  // the launch bays: no two alike. A scrap flight deck sticks out under the big one
  bay(K, -1, 300, -30, 400, 200, 90, 98, 'yellow', 'dark', N, N); bay(K, -1, 280, -40, -430, 170, 78, 98, 'rust', 'dark', N, N); bay(K, -1, 284, -46, 604, 80, 70, 86, 'steel', 'dark', N, N);
  add('steel', box(130, 10, 250), -345, -88, 400, 0, 0, 0.03); for (let k = 0; k < 6; k++) add(k % 2 ? 'dark' : 'yellow', box(16, 4, 41), -404, -83, 298 + k * 41, 0, 0, 0.03);
  bigGun(K, 172, 40, -640, 1.0, 'rust', 'dark', N); bigGun(K, 184, 44, -400, 1.4, 'steel', 'dark', N); bigGun(K, 188, 40, -160, 0.95, 'teal', 'dark', N); bigGun(K, 176, 60, 180, 1.2, 'maroon', 'dark', N);
  dome(K, 0, 104, -720, 32, 'brass', N); dome(K, -104, 128, 215, 30, 'steel', N); dome(K, 0, -120, 380, 44, 'brass', N, -1);
  windows(K, (z) => 152 + (z + 620) * 0.03, 62, -600, -230, 30, N, 6, 0.6); windows(K, 192, -40, 230, 640, 30, C(0xffd98a), 6, 0.6);
  return K.finish();
}

// ======== ORATORIO: Pulsar Choir. A flying cathedral; the tunnel is its nave and you enter through the rose window ========
export function oratorio(team = 0xb06aff) {
  current = 'oratorio'; BAYS.length = 0;
  const K = kit({ stone: 0xe9e2d0, slate: 0x5a4478, gold: 0xd4a838, dark: 0x2e2540 }, team), { add, neon } = K, V = C(0xb06aff), GL = [0xc8203c, 0x2a48d8, 0x1fae6a, 0xe8a020, 0x8a3ae0].map(C);
  const arch = (w, h, y) => { if (h < w) { y *= w / h; h = w; } const R = (w * w + h * h) / (2 * w); return Math.max(0, w - R + Math.sqrt(Math.max(0, R * R - y * y))); };
  const U = [1, 0.92, 0.8, 0.64, 0.46, 0.26, 0.1, 0], body = (z, w, h, y0, k) => [z, [...U.map((t) => [t === 1 ? 0 : arch(w, h, t * h), y0 + t * h]), [w * 1.05, y0 - 12], [w * 0.92, y0 - k * 0.45], [w * 0.55, y0 - k * 0.85], [0, y0 - k]]];
  const Y0 = -30, prof = [[-760, 128, 250, 100], [-400, 150, 262, 120], [0, 158, 266, 128], [420, 150, 256, 122], [760, 120, 206, 100], [900, 92, 130, 78]], at = (z, i) => { let j = 0; while (j < prof.length - 2 && z > prof[j + 1][0]) j++; const t = (z - prof[j][0]) / (prof[j + 1][0] - prof[j][0]); return prof[j][i] + t * (prof[j + 1][i] - prof[j][i]); };
  // stone below, slate roof above: two skins, one just inside the other
  add('stone', hollow(prof.map(([z, w, h, k]) => body(z, w, h, Y0, k))));
  for (const s of [-1, 1]) for (let i = 0; i < prof.length - 2; i++) { const pos = [], P = (z, t) => [s * (arch(at(z, 1), at(z, 2), t * at(z, 2)) + 3), Y0 + t * at(z, 2) + 2, z], ts = [0.64, 0.8, 0.92, 1], a = prof[i][0], c = prof[i + 1][0]; for (let k = 0; k < 3; k++) { const q = [P(a, ts[k]), P(c, ts[k]), P(a, ts[k + 1]), P(c, ts[k + 1])]; pos.push(...(s > 0 ? [q[0], q[2], q[1], q[1], q[2], q[3]] : [q[0], q[1], q[2], q[1], q[3], q[2]]).flat()); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); g.computeVertexNormals(); add('slate', g); }
  inside(K, -790, 905, 'dark', V, C(0xffe9a0)); mouth(K, 905, 'gold', 16, 30, V);
  const lancet = (w, h) => { const s = new THREE.Shape(), a = w / 2, sp = h - w * 0.9; s.moveTo(-a, 0); s.lineTo(a, 0); s.lineTo(a, sp); s.quadraticCurveTo(a, h - w * 0.25, 0, h); s.quadraticCurveTo(-a, h - w * 0.25, -a, sp); return s; };
  // the west front: the way in is the eye of a rose window
  const Z = -775; add('stone', new THREE.ExtrudeGeometry((() => { const s = lancet(330, 400); const o = new THREE.Path(); o.absarc(0, 150, 62, 0, PI * 2, true); s.holes.push(o); return s; })(), { depth: 50, bevelEnabled: false, curveSegments: 8 }), 0, -150, Z - 25);
  for (let k = 0; k < 16; k++) for (const [r0, r1, o] of [[72, 100, 0], [104, 134, 2]]) neon(new THREE.RingGeometry(r0, r1, 2, 1, k / 16 * PI * 2 + 0.03, PI / 8 - 0.06), GL[(k + o) % 5], 0, 0, Z - 27);
  for (const r of [66, 102, 138]) add('gold', torusZ(r, 5, 4, 32), 0, 0, Z - 27); for (let k = 0; k < 16; k++) add('gold', box(72, 4, 5).translate(102, 0, 0), 0, 0, Z - 28, 0, 0, k / 16 * PI * 2);
  neon(torusZ(60, 3, 4, 32), V, 0, 0, Z - 30);
  const spire = (x, y, z, r, h, n = 8) => { add('gold', new THREE.CylinderGeometry(r * 1.12, r * 0.98, r * 0.24, n), x, y, z); add('slate', new THREE.ConeGeometry(r * 0.94, h, n), x, y + h / 2, z); add('gold', new THREE.ConeGeometry(r * 0.16, h * 0.16, 6), x, y + h * 0.99, z); neon(new THREE.OctahedronGeometry(r * 0.22), V, x, y + h * 1.1, z); };
  const glass = (w, h, colour, x, y, z, ry) => { const f = 0.5, dx = Math.sin(ry), dz = Math.cos(ry); add('gold', new THREE.ExtrudeGeometry(lancet(w * 1.22, h * 1.07), { depth: 5, bevelEnabled: false, curveSegments: 4 }), x, y - h * 0.03, z, 0, ry, 0); neon(new THREE.ShapeGeometry(lancet(w, h), 4), GL[colour % 5], x + dx * 6, y, z + dz * 6, 0, ry, 0); add('gold', box(2.5, h * 0.9, 2.5), x + dx * 7, y + h * 0.45, z + dz * 7, 0, ry, 0); };
  for (const s of [-1, 1]) {
    // the two west towers
    add('stone', new THREE.CylinderGeometry(58, 74, 470, 8), s * 205, 90, Z + 30); add('gold', new THREE.CylinderGeometry(70, 70, 10, 8), s * 205, 130, Z + 30); spire(s * 205, 330, Z + 30, 60, 360); glass(44, 150, s > 0 ? 0 : 1, s * 205, -60, Z - 38, PI); glass(34, 110, s > 0 ? 3 : 4, s * 205, 170, Z - 30, PI); add('stone', new THREE.ConeGeometry(74, 150, 8), s * 205, -218, Z + 30, PI);
    // the wing decks, drawn out into crescent tips at the stern
    add('stone', plate([[120, -700], [215, -560], [262, -300], [280, 200], [330, 540], [470, 900], [480, 1040], [330, 900], [110, 860]], 26, 5), 0, -44, 0, 0, 0, 0, s, 1, 1); add('slate', plate([[200, -420], [240, -300], [258, 200], [305, 540], [420, 850], [330, 840], [180, 780]], 6, 1), 0, -28, 0, 0, 0, 0, s, 1, 1);
    neon(box(4, 6, 480), V, s * 272, -44, -50, 0, s * 0.036, 0); spire(s * 462, -26, 960, 26, 210); neon(box(12, 12, 110), 'team', s * 478, -44, 985);
    // flying buttresses and the great windows between them
    for (let k = 0; k < 9; k++) {
      const z = -640 + k * 160, w = at(z, 1), h = at(z, 2); if (Math.abs(z) > 90) { const y = h * 0.62, c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(arch(w, h, y), y + Y0, z), new THREE.Vector3(w + 62, y + Y0 - 6, z), new THREE.Vector3(w + 74, -40, z)); add('gold', new THREE.TubeGeometry(c, 8, 8, 5), 0, 0, 0, 0, 0, 0, s, 1, 1); add('stone', box(20, 90, 34), s * (w + 74), -4, z); add('slate', new THREE.ConeGeometry(16, 62, 4), s * (w + 74), 72, z, 0, PI / 4); }
      const zz = z + 80; if (k < 8 && Math.abs(zz) > 130) { const ww = at(zz, 1), hh = at(zz, 2), lean = 0.25; add('gold', new THREE.ExtrudeGeometry(lancet(70, 150), { depth: 6, bevelEnabled: false, curveSegments: 4 }).rotateX(-lean).rotateY(s * PI / 2), s * (arch(ww, hh, 30) + 2), 0, zz); for (let j = 0; j < 2; j++) neon(new THREE.ShapeGeometry(lancet(25, 126), 4).rotateX(-lean).rotateY(s * PI / 2), GL[(k + j) % 5], s * (arch(ww, hh, 30) + 10), 7, zz + (j ? 15 : -15)); }
    }
    // transepts either side of the reactor
    add('stone', loft([[132, [[0, 205], [50, 130], [66, 60], [66, -80], [40, -120], [0, -128]]], [255, [[0, 205], [50, 130], [66, 60], [66, -80], [40, -120], [0, -128]]]]).rotateY(s * PI / 2), 0, 0, 0); add('slate', loft([[120, [[0, 214], [56, 130], [58, 122], [0, 122]]], [262, [[0, 214], [56, 130], [58, 122], [0, 122]]]]).rotateY(s * PI / 2)); glass(60, 170, 3, s * 256, -40, 0, s * PI / 2); for (const z of [-58, 58]) { add('stone', new THREE.CylinderGeometry(18, 18, 250, 6), s * 246, 43, z); spire(s * 246, 168, z, 18, 120, 6); }
  }
  // the crossing: a great spire over the reactor
  add('stone', new THREE.CylinderGeometry(62, 86, 150, 8), 0, 280, 0); for (let k = 0; k < 8; k++) neon(new THREE.ShapeGeometry(lancet(26, 84), 4), GL[k % 5], Math.sin(k * PI / 4) * 70, 250, Math.cos(k * PI / 4) * 70, 0, k * PI / 4, 0); spire(0, 356, 0, 66, 560); for (const x of [-1, 1]) for (const z of [-1, 1]) { add('stone', new THREE.CylinderGeometry(15, 15, 130, 6), x * 66, 265, z * 66); spire(x * 66, 330, z * 66, 15, 130, 6); }
  spire(0, 226, 420, 28, 240); add('gold', box(9, 12, 1080), 0, 232, -200);
  // the prow: a long blade of a keel reaching out under the way in
  add('stone', loft([[-1330, [[0, -74], [2, -76], [3, -80], [0, -84]]], [-1060, [[0, -70], [70, -74], [78, -84], [0, -130]]], [-740, [[0, -66], [170, -72], [180, -90], [0, -160]]], [-560, [[0, -66], [130, -72], [140, -100], [0, -150]]]])); add('slate', plate([[0, -1250], [52, -1050], [112, -830], [0, -830]], 4, 1), 0, -68, 0); add('slate', plate([[0, -1250], [52, -1050], [112, -830], [0, -830]], 4, 1), 0, -68, 0, 0, 0, 0, -1, 1, 1); for (const s of [-1, 1]) neon(box(4, 4, 330), V, s * 104, -72, -930, 0, s * 0.3, 0);
  for (let k = 0; k < 7; k++) add('gold', box(230, 8, 12), 0, Y0 - at(-420 + k * 160, 3) + 3, -420 + k * 160); neon(box(8, 4, 900), V, 0, Y0 - 132, 60);
  // the organ: ranks of pipes round the way out
  for (let k = 0; k < 14; k++) { const a = (k + 0.5) / 14 * PI * 2, x = Math.cos(a) * 108, y = Math.sin(a) * 96 - 4, L = 170 + 90 * Math.abs(Math.cos(a * 1)) + (k % 2) * 40; add('stone', turned([[19, 0], [19, L], [23, L + 14], [14, L + 14]], 8), x, y, 830); add('gold', torusZ(22, 4, 4, 10), x, y, 830 + L); neon(new THREE.SphereGeometry(15, 8, 6), (p, q) => (Math.hypot(p, q) < 7 ? C(0xf4e0ff) : V), x, y, 836 + L); }
  bay(K, -1, 330, -103, -300, 190, 74, 160, 'stone', 'dark', C(0xffe0a0), V); bay(K, -1, 340, -103, 250, 130, 74, 160, 'stone', 'dark', C(0xffe0a0), V); bay(K, -1, 380, -103, 500, 190, 74, 190, 'stone', 'dark', C(0xffe0a0), V);
  for (const [z, x] of [[-420, 236], [-170, 262], [180, 272], [440, 300]]) bigGun(K, x, -80, z, 1.1, 'stone', 'gold', V);
  dome(K, 0, -158, -560, 40, 'gold', V, -1); dome(K, 0, -156, 300, 40, 'gold', V, -1); dome(K, 0, 214, 640, 28, 'gold', V);
  return K.finish();
}
