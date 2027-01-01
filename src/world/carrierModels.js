// ---------------------------------------------------------------------------
// carrierModels.js - the four factions' carriers, each about 2.3 km long:
//   LOOP STATION  Synthwave Collective  a wedge flying through a giant striped ring
//   SYMPHONY      Metronome Authority   three hulls abreast in perfect order, runways on the outer two
//   JUKEBOX       Off-Beat Syndicate    stolen hulls welded round one tunnel, an engine as big as a ship
//   ORATORIO      Pulsar Choir          a gothic warship: a split ram of a bow, gun decks between buttresses, a castle at the stern
//
// They share the way they are flown. In a carrier's own space z runs along the hull (bow at -z) and +x is the side that faces the enemy:
//   TUNNEL    90 m square, from bow to stern along x = y = 0, through the REACTOR CHAMBER in the middle (the core hangs from its roof)
//   BAYS      three on the far side (-x), open boxes you can fly into; where they are differs from ship to ship
//   BIG GUNS  four on the side that faces the enemy
//   DOMES     three shield domes: the hardpoints to come
//
//   carrierModel(faction, accent, without)  (without = main parts the Loop Station does not have yet, 'engine' | 'domes' | 'guns': run/carrierBuild.js)  a generator (steps.js) that returns { root, parts, bays, tunnel }: two meshes (painted, lit), the boxes you
//                                  can hit (as in hulkDesigns.js), [{ x, y, z, len, h, depth }] and [z of the bow mouth, z of the stern mouth]
// What you can hit is worked out from the shapes themselves (solidify.js), with the tunnel, the chamber and the bays cut out of it.
// K.deco(...) = like K.add(...), but looks only. Sizes in metres; accent = the team colour. All four side by side: scripts/lineup/carriers.html.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeBuilder, plate, torusZ, tex } from '../enemies/shipModels.js';
import { projectUV } from '../ship/textures.js';
import { boxesOf, place, carve, prune } from './solidify.js';
import { ownDepth } from './carrierDepth.js';
import { bySize, partSize } from './carrierDetail.js';
import { loft, st, sunset, SUNSET, NIGHT, sunEngine } from '../enemies/collectiveModels.js';

const PI = Math.PI, B = 45, CHAMBER = [130, 90, 130], C = (c) => new THREE.Color(c);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// Seen from afar the depth buffer cannot tell a plate from the hull a few metres under it, and the two flicker. So every paint has a layer, and a higher
// one is drawn that many times STEPS of the buffer's smallest steps nearer: centimetres close by, metres where nobody can tell. The lit parts lie on top of all.
const STEPS = 2, LAYER = { dark: 1, gold: 2 };   // (any other paint: 0)
function kit(paint, team, layer = LAYER) {
  const b = makeBuilder(), sizes = {}, litSizes = [], put0 = b.add, note = (list, geo, put) => list.push([(geo.index || geo.attributes.position).count / 3, partSize(geo, put)]);   // (how big each part is: carrierDetail.js)
  b.add = (key, geo, ...put) => { note(sizes[key] || (sizes[key] = []), geo, put); put0(key, geo, ...put); };
  const lit = [], shapes = [], extra = [], bays = [], guns = [], domes = [], tunnel = [0, 0], m = new THREE.Matrix4(), q = new THREE.Quaternion(), T = C(team);
  const neon = (geo, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    note(litSizes, geo, [x, y, z, rx, ry, rz, sx, sy, sz]);
    const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = g.attributes.position, c = new Float32Array(p.count * 3);
    const flat = colour === 'team' ? T : typeof colour === 'number' ? C(colour) : colour;
    for (let i = 0; i < p.count; i++) (typeof flat === 'function' ? flat(p.getX(i), p.getY(i), p.getZ(i)) : flat).toArray(c, i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    lit.push(g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz))));
  };
  const LOOKS = ['TorusGeometry', 'TubeGeometry', 'PlaneGeometry', 'IcosahedronGeometry'];
  const add = (key, geo, ...put) => { if (!LOOKS.includes(geo.type)) shapes.push([geo, put]); b.add(key, geo, ...put); };
  const solid = (x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => extra.push({ x, y, z, w, h, d, rx, ry, rz });   // a box by hand
  function* finish() {
    yield; let boxes = []; for (const [geo, put] of shapes) boxes.push(...place(boxesOf(geo), put));
    yield; const [cx, cy, cz] = CHAMBER;
    boxes = carve(boxes, -B, B, -B, B, tunnel[0] - 80, tunnel[1] + 40); boxes = carve(boxes, -cx, cx, -cy, cy, -cz, cz);
    for (const y of bays) boxes = carve(boxes, ...[y.s * (y.x + 30), y.s * (y.x - y.depth + 6)].sort((a, c) => a - c), y.y - y.h / 2, y.y + y.h / 2, y.z - y.len / 2, y.z + y.len / 2);
    boxes = prune([...boxes, ...extra]);
    yield; const root = new THREE.Group(), parts = [], order = [];
    for (const key of Object.keys(paint)) {
      const mesh = b.build(key, null); if (!mesh) continue;
      yield; const g = mesh.geometry, n = g.attributes.position.count, c = new Float32Array(n * 3), cc = C(paint[key]);
      projectUV(g, 60); for (let i = 0; i < n; i++) cc.toArray(c, i * 3);
      g.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(n).fill(layer[key] || 0), 1));
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g); order.push(...sizes[key]);
    }
    const near = { value: 0 };   // (carrierDepth.js)
    const hull = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, emissive: 0x505050 }); hull.userData.paintGlow = true; hull.defines = { LAYERS: 1 };   // (the define: a shader of its own)
    hull.onBeforeCompile = (sh) => ownDepth(sh, near, 'layer', STEPS * 2 / 2 ** 24, 'attribute float layer;\n');
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -3 * STEPS });
    glow.onBeforeCompile = (sh) => ownDepth(sh, near, '3.0', 0); glow.customProgramCacheKey = () => 'carrier-lit';
    hull.userData.ownDepth = near;   // (its ink outline too: inkStyle.js)
    const shape = bySize(mergeGeometries(parts), order); yield; root.add(new THREE.Mesh(shape, hull), new THREE.Mesh(bySize(mergeGeometries(lit), litSizes), glow));
    return { root, near, parts: boxes, bays, guns, domes, tunnel };
  }
  return { b: { ...b, add }, add, deco: b.add, solid, bays, guns, domes, tunnel, neon, finish };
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
const strut = (K, key, a, c, w, d) => { const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], L = Math.hypot(dx, dy, dz), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize()); K.deco(key, box(w, L, d).applyQuaternion(q), (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2); if (Math.min(w, d) > 7) { const e = new THREE.Euler().setFromQuaternion(q); K.solid((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, w, L, d, e.x, e.y, e.z); } };

// ---- what every carrier has ----
// the inside: tunnel walls with light rings, the reactor chamber and its core. walls = where the walls start and stop: at the inner edge of the frame round
// each mouth (mouth()), whose own sides go on in the same plane
function inside(K, z0, z1, wall, ringCol, coreCol, walls = [z0, z1]) {
  const [cx, cy, cz] = CHAMBER; K.tunnel[0] = z0; K.tunnel[1] = z1;
  for (const [a, c, p, q] of [[z0, -cz, walls[0], -cz], [cz, z1, cz, walls[1]]]) {
    for (const s of [-1, 1]) { K.add(wall, new THREE.PlaneGeometry(2 * B, q - p).rotateX(s > 0 ? PI / 2 : -PI / 2), 0, s * B, (p + q) / 2); K.add(wall, new THREE.PlaneGeometry(q - p, 2 * B).rotateY(s > 0 ? -PI / 2 : PI / 2), s * B, 0, (p + q) / 2); }
    for (let z = a + 55; z < c; z += 110) for (const s of [-1, 1]) { K.neon(box(2 * B, 1.5, 4), ringCol, 0, s * (B - 1), z); K.neon(box(1.5, 2 * B, 4), ringCol, s * (B - 1), 0, z); }
  }
  for (const s of [-1, 1]) {
    K.add(wall, new THREE.PlaneGeometry(2 * cx, 2 * cz).rotateX(s > 0 ? PI / 2 : -PI / 2), 0, s * cy, 0); K.add(wall, new THREE.PlaneGeometry(2 * cz, 2 * cy).rotateY(s > 0 ? -PI / 2 : PI / 2), s * cx, 0, 0);
  }
  for (const q of [-1, 1]) for (const e of [-1, 1]) {   // the end walls, round the two ways out
    const turn = q > 0 ? PI : 0; K.add(wall, new THREE.PlaneGeometry(2 * cx, cy - B).rotateY(turn), 0, e * (cy + B) / 2, q * cz); K.add(wall, new THREE.PlaneGeometry(cx - B, 2 * B).rotateY(turn), e * (cx + B) / 2, 0, q * cz);
    K.neon(box(2 * B + 14, 5, 2), ringCol, 0, e * (B + 4), q * (cz - 1)); K.neon(box(5, 2 * B, 2), ringCol, e * (B + 4), 0, q * (cz - 1));
  }
  // (walls of the chamber where the hull is narrower than it, and the core)
  for (const s of [-1, 1]) { K.solid(s * (cx + 8), 0, 0, 16, 2 * cy, 2 * cz); K.solid(0, s * (cy + 8), 0, 2 * cx, 16, 2 * cz); for (const q of [-1, 1]) { K.solid(s * (cx + B) / 2, 0, q * (cz + 6), cx - B, 2 * cy, 12); K.solid(0, s * (cy + B) / 2, q * (cz + 6), 2 * B, cy - B, 12); } }
  K.solid(0, 68, 0, 42, 44, 42); K.deco(wall, box(50, 12, 50), 0, 85, 0); K.neon(new THREE.IcosahedronGeometry(18, 1), coreCol, 0, 66, 0);
}
// the frame round a mouth of the tunnel at z
function mouth(K, z, key, t, d, colour) {
  for (const s of [-1, 1]) {
    K.add(key, box(2 * B + 2 * t, t, d), 0, s * (B + t / 2), z); K.add(key, box(t, 2 * B, d), s * (B + t / 2), 0, z);
    for (const f of [-1, 1]) { K.neon(box(2 * B + 6, 5, 1), colour, 0, s * (B + 3), z + f * (d / 2 + 0.6)); K.neon(box(5, 2 * B, 1), colour, s * (B + 3), 0, z + f * (d / 2 + 0.6)); }
  }
}
// a launch bay: a deep box open on the side `s`, its inside lit. x = where its mouth is. s = 1: the main deck, beside the big guns, open towards the enemy;
// it comes first (bays[0]), and a lip with guide lights sticks out under its door
function bay(K, s, x, y, z, len, h, depth, key, dark, light, floor) {
  K.bays.push({ s, x, y, z, len, h, depth });
  if (s > 0) {
    K.add(key, box(70, 12, len + 28), x + 34, y - h / 2 - 8, z);
    for (let k = 0; k < 3; k++) K.neon(box(60, 2, 6), floor, x + 34, y - h / 2 - 1, z + (k - 1) * len * 0.3);
    K.neon(box(3, 5, len + 20), 'team', x + 70, y - h / 2 - 7, z);
  }
  const xm = s * (x - depth / 2);
  for (const v of [-1, 1]) { K.add(key, box(depth, 14, len + 28), xm, y + v * (h / 2 + 7), z); K.add(key, box(depth, h, 14), xm, y, z + v * (len / 2 + 7)); }
  K.add(dark, box(6, h, len), s * (x - depth + 3), y, z);
  K.neon(box(1, h * 0.5, len * 0.94), light, s * (x - depth + 7), y + h * 0.04, z);
  for (const v of [-1, 1]) { K.neon(box(1.4, 5, len + 10), 'team', s * (x + 0.6), y + v * (h / 2 + 3), z); K.neon(box(1.4, h + 10, 5), 'team', s * (x + 0.6), y, z + v * (len / 2 + 3)); }
  for (let k = 0; k < 3; k++) K.neon(box(depth * 0.8, 0.8, 5), floor, xm, y - h / 2 + 0.6, z + (k - 1) * len * 0.3);
}
// a big gun on the side that faces the enemy (+x): a stepped turret and two very long barrels
function bigGun(K, x, y, z, k, key, dark, light) {
  K.guns.push({ x, y, z, k });   // (its barrels: from x + 62k to x + 202k)
  K.add(dark, new THREE.CylinderGeometry(40 * k, 48 * k, 22 * k, 12).rotateZ(-PI / 2), x + 8 * k, y, z);
  K.add(key, loft([sec(-40 * k, 26 * k, 26 * k), sec(-18 * k, 36 * k, 34 * k), sec(30 * k, 30 * k, 30 * k)]).rotateY(-PI / 2 + PI), x + 40 * k, y, z);
  for (const s of [-1, 1]) { K.add(dark, turned([[8, 0], [8, 40], [6, 42], [6, 118], [9, 120], [9, 140], [0, 140]].map(([r, d]) => [r * k, d * k]), 10).rotateY(PI / 2), x + 62 * k, y, z + s * 15 * k); K.neon(torusZ(7.4 * k, 1.8 * k, 4, 10).rotateY(PI / 2), light, x + 122 * k, y, z + s * 15 * k); }
}
// a shield dome (one of the three hardpoints)
function dome(K, x, y, z, r, key, light, up = 1) {
  K.domes.push({ x, y, z, r, up });   // (the dome itself: from y + 0.45 r up)
  K.add(key, new THREE.CylinderGeometry(r * 1.15, r * 1.35, r * 0.5, 12), x, y + up * r * 0.2, z, up < 0 ? PI : 0);
  K.neon(new THREE.CylinderGeometry(r * 1.06, r * 1.06, r * 0.16, 16), light, x, y + up * r * 0.52, z);
  K.add(key, new THREE.SphereGeometry(r, 12, 6, 0, PI * 2, 0, PI / 2), x, y + up * r * 0.58, z, up < 0 ? PI : 0);
}
const windows = (K, x, y, z0, z1, step, colour, h = 5, on = 0.72) => { let r = 7; for (let z = z0; z < z1; z += step) for (const s of [-1, 1]) { r = (r * 73 + 41) % 101; if (r / 101 < on) K.neon(box(1.5, h, step * 0.55), colour, s * (typeof x === 'function' ? x(z) : x), y, z); } };

// ======== LOOP STATION: Synthwave Collective. A wedge flying through a giant loop ========
function* loopStation(team, without) {
  const has = (part) => !without || !without.includes(part);
  const K = kit({ hull: 0x8f82e6, deep: 0x5a4db4, dark: 0x2c2963 }, team), { add, neon } = K;
  add('hull', hollow([st(-900, 80, 130, 75, 78, 0, -78), st(-560, 115, 205, 105, 112, 0, -100), st(-60, 130, 250, 125, 128, 0, -118), st(620, 130, 250, 125, 128, 0, -118), st(900, 105, 180, 95, 98, 0, -92)]));
  inside(K, -905, 905, 'dark', C(0x35e0ff), C(0xff3f8e), [-885, 885]); mouth(K, -905, 'dark', 26, 40, 'team'); mouth(K, 905, 'dark', 26, 40, SUNSET[1]);
  // the bow: two long blades either side of the mouth, joined under it
  for (const s of [-1, 1]) {
    add('hull', loft([st(-1330, 2, 5, 2, 8, 0, -8), st(-1120, 12, 26, 12, 34, 0, -34), st(-895, 26, 44, 26, 74, 0, -74)]), s * 98, 0, 0);
    neon(box(4, 5, 440), 'team', s * 126, 0, -1110, 0, s * 0.045, 0);
    for (let k = 0; k < 3; k++) neon(box(7, 2, 190), SUNSET[k], s * (84 + k * 14), 62 - k * 3, -985, -0.2, 0, 0);
  }
  // the deck climbs in lit steps to the bridge
  [[-820, 92, 78], [-640, 108, 100], [-430, 116, 122], [-190, 111, 144], [70, 105, 166]].forEach(([z, w, y], k) => {
    const zb = 640 - k * 24; add(k % 2 ? 'deep' : 'hull', loft([[z, [[0, y + 34], [w * 0.72, y + 34], [w, y + 20], [w, y - 20], [0, y - 20]]], [zb, [[0, y + 34], [w * 0.72, y + 34], [w, y + 20], [w, y - 20], [0, y - 20]]]]));
    neon(box(w * 1.45, 9, 2), sunset(k / 4), 0, y + 16, z - 1);
  });
  // two rows of raised plates and stripes on the foredeck
  yield;
  // the loop itself, on four arms: you can fly between it and the hull
  const LZ = 150; K.deco('hull', solidRing(425, 492, 120, 28), 0, 0, LZ); K.deco('dark', solidRing(415, 502, 62, 28), 0, 0, LZ);
  for (let k = 0; k < 28; k++) { const a = (k + 0.5) / 28 * PI * 2; K.solid(Math.cos(a) * 457, Math.sin(a) * 457, LZ, 72, 2 * 492 * Math.tan(PI / 28), 118, 0, 0, a); }
  for (const f of [-1, 1]) for (let k = 0; k < 3; k++) neon(new THREE.RingGeometry(436 + k * 18, 446 + k * 18, 56), SUNSET[k], 0, 0, LZ + f * 61);
  neon(new THREE.CylinderGeometry(503, 503, 10, 56, 1, true).rotateX(PI / 2), 'team', 0, 0, LZ);
  for (let k = 0; k < 24; k++) { const a = (k + 0.5) / 24 * PI * 2; if (k % 3) K.deco('deep', box(40, 30, 96), Math.cos(a) * 503, Math.sin(a) * 499, LZ, 0, 0, a + PI / 2); }
  for (const a of [0.55, PI - 0.55, PI + 0.55, -0.55]) { const u = [Math.cos(a), Math.sin(a)]; strut(K, 'dark', [u[0] * 150, u[1] * 150, LZ + 60], [u[0] * 430, u[1] * 430, LZ], 26, 90); neon(box(5, 230, 3), SUNSET[2], u[0] * 320, u[1] * 320, LZ - 24, 0, 0, a - PI / 2); }
  // bridge
  add('hull', loft([sec(330, 60, 34, 0.75, 0.4, 234), sec(360, 74, 44, 0.75, 0.4, 244), sec(540, 66, 40, 0.75, 0.4, 240)])); neon(box(104, 24, 3), (x, y) => (y > 4 ? sunset(0.95) : sunset(0.6)), 0, 254, 342, -0.42, 0, 0); add('dark', box(120, 9, 170), 0, 292, 440); add('dark', box(8, 90, 24), 0, 340, 480); neon(box(10, 6, 40), 'team', 0, 386, 480);
  for (const s of [-1, 1]) neon(box(2, 9, 110), SUNSET[2], s * 74, 252, 440);
  yield;
  // engines: two great striped suns out on wings, two smaller ones on the hull
  for (const s of has('engine') ? [-1, 1] : []) {
    add('hull', plate([[200, 330], [420, 560], [420, 800], [200, 860]], 40, 8), 0, 0, 0, 0, 0, 0, s, 1, 1); for (let k = 0; k < 3; k++) neon(plate([[250, 440 + k * 44], [340, 535 + k * 44], [340, 555 + k * 44], [250, 460 + k * 44]], 44, 0), SUNSET[k], 0, 0, 0, 0, 0, 0, s, 1, 1);
    add('hull', turned([[0, 440], [70, 452], [104, 540], [118, 700], [112, 930], [0, 930]], 8).toNonIndexed(), s * 440, 0, 0); add('dark', turned([[122, 640], [124, 645], [124, 690], [122, 695]], 8), s * 440, 0, 0);
    add('dark', turned([[0, 434], [64, 436], [74, 456]], 8), s * 440, 0, 0); sunEngine({ b: K.b, neon }, s * 440, 0, 932, 98); sunEngine({ b: K.b, neon }, s * 122, -10, 905, 46);
    const F = [[0, 640], [190, 830], [200, 930], [120, 880], [0, 900]]; add('hull', plate(F, 16, 3), s * 440, 105, 0, 0, 0, s > 0 ? PI / 2 - 0.3 : PI / 2 + 0.3); neon(box(20, 12, 100), 'team', s * 499, 296, 880, 0, 0, -s * 0.3);
    add('deep', plate([[0, 700], [110, 830], [115, 900], [0, 890]], 14, 3), s * 440, -105, 0, 0, 0, s > 0 ? -PI / 2 + 0.3 : -PI / 2 - 0.3);
  }
  bay(K, 1, 290, 4, -755, 150, 80, 100, 'deep', 'dark', C(0xffb060), SUNSET[0]); bay(K, -1, 344, 0, -120, 130, 76, 92, 'deep', 'dark', C(0xffb060), SUNSET[0]); bay(K, -1, 348, 0, 300, 130, 76, 92, 'deep', 'dark', C(0xffb060), SUNSET[0]);
  if (has('guns')) for (const [z, x] of [[-560, 198], [-300, 228], [-60, 246], [370, 246]]) bigGun(K, x, 0, z, 1.15, 'deep', 'dark', SUNSET[1]);
  if (has('domes')) { dome(K, 0, 112, -735, 30, 'dark', SUNSET[2]); dome(K, 0, 208, 200, 34, 'dark', SUNSET[2]); dome(K, 0, -140, -120, 40, 'dark', SUNSET[2], -1); }
  add('deep', loft([st(-640, 20, 44, 20, -90, -104, -122), st(-240, 60, 84, 60, -100, -120, -140), st(700, 60, 84, 60, -100, -120, -140), st(820, 30, 50, 30, -80, -100, -118)])); for (let k = 0; k < 3; k++) for (const s of [-1, 1]) neon(box(9, 3, 560), SUNSET[k], s * (18 + k * 17), -141, 330);
  windows(K, (z) => (z < -60 ? 205 + (z + 560) * 0.09 : 250) - 24, 62, -540, 600, 34, C(0xffd9a0)); windows(K, 238, -62, -40, 600, 34, C(0xff8fd0));
  return yield* K.finish();
}

// ======== SYMPHONY: Metronome Authority. Three hulls abreast in perfect order, runways on the outer two ========
function* symphony(team) {
  const K = kit({ hull: 0xf6f8ff, navy: 0x3550a8, dark: 0x39415e }, team, { hull: 1, dark: 2 }), { add, neon } = K, AM = C(0xffa21f), HOT = C(0xfff0bf), DEEP = C(0xc9620a);
  const slots = (x, y, z, w, h, n, t) => { neon(new THREE.PlaneGeometry(2 * w, 2 * h, 1, 6), (_, yy) => (Math.abs(yy) < h * 0.4 ? HOT : Math.abs(yy) < h * 0.8 ? AM : DEEP), x, y, z); for (const s of [-1, 1]) { add('dark', box(2 * w + 2 * t, t, t * 3), x, y + s * (h + t / 2), z); add('dark', box(t, 2 * h, t * 3), x + s * (w + t / 2), y, z); } for (let k = 1; k < n; k++) add('dark', box(t * 0.7, 2 * h, t * 2.4), x - w + 2 * w * k / n, y, z); };
  add('navy', hollow([sec(-820, 112, 98), sec(-760, 146, 118), sec(780, 146, 118), sec(860, 116, 100)]));
  inside(K, -845, 885, 'dark', AM, HOT, [-800, 840]); mouth(K, -830, 'hull', 34, 60, AM); mouth(K, 870, 'hull', 34, 60, AM);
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
    for (const z of [-560, 0, 560]) { add('hull', loft([sec(z - 70, 68, 30), sec(z + 70, 68, 30)]), s * 203, 0, 0); add('navy', loft([sec(z - 22, 68, 33), sec(z + 22, 68, 33)]), s * 203, 0, 0); neon(box(110, 5, 3), AM, s * 190, 14, z - 71); }
    // fins
    const F = [[0, 640], [150, 760], [150, 850], [0, 840]]; for (const v of [1, -1]) { add('hull', plate(F, 16, 3), s * (OX + 80), v * 70, 0, 0, 0, v * (PI / 2 - s * 0.12) ); neon(box(20, 12, 94), 'team', s * (OX + 80) + s * Math.sin(0.12) * 156, v * 224, 805, 0, 0, -s * v * 0.12); }
    for (let k = 0; k < 40; k++) neon(box(2, k % 4 ? 9 : 22, 9), AM, s * (OX - W - 10), -6, -860 + k * 40);
  }
  slots(-85, 0, 866, 22, 60, 2, 8); slots(85, 0, 866, 22, 60, 2, 8);
  yield;
  // the tower, in tiers
  const tier = (key, y, h, w, z0, z1, k = 0.86) => add(key, loft([[y, [[0, -z0], [w * 0.7, -z0], [w, -z0 - w * 0.3], [w, -z1 + w * 0.2], [w * 0.8, -z1], [0, -z1]]], [y + h, [[0, -z0 - h * 0.3], [w * 0.7 * k, -z0 - h * 0.3], [w * k, -z0 - w * 0.3 - h * 0.3], [w * k, -z1 + w * 0.2], [w * 0.8 * k, -z1], [0, -z1]]]]).rotateX(-PI / 2));
  tier('hull', 128, 70, 108, 180, 520); tier('navy', 196, 14, 96, 206, 520, 1); tier('hull', 210, 70, 84, 226, 480); tier('dark', 278, 8, 80, 236, 472, 1); neon(loft([[284, [[0, -248], [48, -248], [68, -266], [68, -440], [54, -456], [0, -456]]], [306, [[0, -254], [48, -254], [68, -272], [68, -440], [54, -456], [0, -456]]]]).rotateX(-PI / 2), AM); tier('dark', 304, 8, 78, 238, 470, 1); tier('hull', 311, 36, 62, 262, 440);
  for (const y of [160, 236]) windows(K, y < 200 ? 103 : 78, y, 250, 470, 24, HOT, 9, 1); neon(box(100, 9, 3), HOT, 0, 160, 186); neon(box(80, 9, 3), HOT, 0, 236, 231);
  add('dark', box(9, 130, 14), 0, 405, 380); for (const [y, w] of [[400, 90], [430, 60], [455, 34]]) add('dark', box(w, 6, 9), 0, y, 380); neon(box(18, 10, 26), 'team', 0, 474, 380);
  bay(K, 1, OX + W + 80, -4, -850, 160, 80, 74, 'navy', 'dark', HOT, AM); bay(K, -1, OX + W + 80, -4, -74, 100, 78, 74, 'navy', 'dark', HOT, AM); bay(K, -1, OX + W + 80, -4, 496, 150, 78, 74, 'navy', 'dark', HOT, AM);
  for (const z of [-645, -265, 115, 495]) bigGun(K, OX + W + 6, 0, z, 1.2, 'hull', 'dark', AM);
  dome(K, 0, 132, -560, 36, 'navy', AM); dome(K, 0, 132, -130, 36, 'navy', AM); dome(K, 0, -132, 200, 40, 'navy', AM, -1);
  return yield* K.finish();
}

// ======== JUKEBOX: Off-Beat Syndicate. Four stolen hulls welded round one tunnel, an engine as big as a ship ========
function* jukebox(team) {
  const K = kit({ rust: 0xc06a38, maroon: 0x8e3a30, teal: 0x3f9488, steel: 0x8b98a6, dark: 0x453f42, brass: 0xe0a434, yellow: 0xf0c21c, white: 0xeef0f4, navy: 0x2a3e7a, violet: 0x8f82e6 }, team, { navy: 1, teal: 1, rust: 1, maroon: 1, brass: 2, dark: 2, yellow: 3 }), { add, neon } = K;
  const N = C(0x9dff3a), HOTG = C(0xf0ffc0), MID = C(0x4fb026);
  const jet = (x, y, z, R, L, key) => { add(key, turned([[R * 0.7, -L], [R, -L + R * 0.7], [R * 1.05, -L * 0.5], [R, -R * 0.6]], 14), x, y, z); add('dark', turned([[R, -R * 0.62], [R * 1.04, -R * 0.45], [R * 0.84, 0], [R * 0.72, -R * 0.4]], 14), x, y, z); add('brass', torusZ(R * 1.05, R * 0.07, 4, 16), x, y, z - R * 0.62); neon(new THREE.SphereGeometry(R * 0.76, 16, 10).rotateX(PI / 2).scale(1, 1, 0.5), (a, c) => { const d = Math.hypot(a, c) / R; return d < 0.25 ? HOTG : d < 0.55 ? N : MID; }, x, y, z - R * 0.2); add('dark', turned([[0, -L + R * 0.35], [R * 0.7, -L]], 14).scale(1, 1, 1), x, y, z); };
  const band = (key, z, w, h, d, x = 0, y = 0) => { for (const s of [-1, 1]) { add(key, box(2 * w + 16, 10, d), x, y + s * h, z); add(key, box(10, 2 * h, d), x + s * w, y, z); } };
  // fore: a maroon warship's bow; aft: a rusty hauler. Between them the reactor shows through a cage of girders.
  add('maroon', hollow([st(-900, 74, 112, 70, 74, 0, -74), st(-620, 105, 170, 100, 112, 0, -108), st(-190, 118, 186, 112, 122, 0, -118)])); add('rust', hollow([st(190, 130, 196, 124, 128, 0, -124), st(620, 130, 196, 124, 128, 0, -124), st(900, 84, 126, 80, 88, 0, -86)]));
  inside(K, -905, 905, 'dark', N, HOTG, [-882, 882]); mouth(K, -905, 'steel', 30, 46, N); mouth(K, 905, 'steel', 30, 46, N);
  add('dark', box(270, 6, 380), 0, 95, 0); add('dark', box(270, 6, 380), 0, -95, 0); for (const s of [-1, 1]) add('dark', box(6, 190, 380), s * 134, 0, 0); for (const s of [-1, 1]) for (const v of [-1, 0, 1]) neon(box(3, 20, 330), v ? MID : N, s * 139, v * 50, 0); neon(box(200, 3, 330), N, 0, 100, 0);
  for (const s of [-1, 1]) for (const v of [-1, 1]) { add('steel', box(20, 20, 400), s * 172, v * 112, 0); for (let k = 0; k < 4; k++) strut(K, 'steel', [s * (172 + v * 5), -112, -190 + k * 95 + (v > 0 ? 95 : 0)], [s * (172 + v * 5), 112, -190 + k * 95 + (v > 0 ? 0 : 95)], 8, 8); }
  for (const z of [-140, -47, 47, 140]) add('steel', box(344, 14, 14), 0, 112, z);
  for (const [k, z, w, h] of [['yellow', -560, 178, 116], ['dark', -300, 190, 124], ['yellow', 260, 202, 131], ['dark', 560, 202, 131]]) band(k, z, w, h, 30);
  // a jaw: a scrap ram under the mouth and a broken spike over it
  add('steel', loft([[-1240, [[0, -66], [6, -66], [10, -76], [0, -90]]], [-1040, [[0, -52], [60, -52], [74, -78], [0, -112]]], [-890, [[0, -48], [96, -48], [110, -80], [0, -118]]]])); add('maroon', loft([[-1110, [[0, 66], [4, 66], [5, 56], [0, 50]]], [-890, [[0, 96], [44, 92], [56, 56], [0, 48]]]]), -36, 0, 0); for (let k = 0; k < 4; k++) add('yellow', box(100 - k * 14, 3, 14), 0, -50, -920 - k * 46, 0.06, 0.4, 0);
  // stolen Authority escort slung under the right side, a Collective wedge on top, a tanker strapped to the left
  add('white', loft([sec(-700, 14, 60), sec(-560, 58, 62), sec(250, 62, 66), sec(330, 46, 50)]), 232, -118, 0); for (const z of [-400, -60, 200]) add('navy', loft([sec(z, 66, 70), sec(z + 44, 66, 70)]), 232, -118, 0); jet(232, -118, 420, 42, 120, 'navy'); add('teal', box(4, 60, 170), 299, -110, -230);
  add('violet', loft([st(-560, 6, 14, 6, 14, 0, -10), st(-330, 60, 100, 56, 46, 0, -40), st(-60, 64, 110, 60, 52, 0, -40)]), 24, 158, -120, 0, 0.1, 0); for (let k = 0; k < 2; k++) neon(box(8, 3, 180), k ? SUNSET[1] : SUNSET[2], 0 + k * 40, 206, -330, -0.09, 0.1, 0);
  add('teal', turned([[0, -640], [60, -632], [98, -580], [104, -540], [104, 60], [98, 100], [50, 150], [0, 156]], 14), -262, 122, 0); for (const z of [-520, -330, -140, 40]) add('brass', torusZ(106, 9, 4, 18), -262, 122, z); for (const z of [-460, -40]) strut(K, 'dark', [-150, 60, z], [-250, 122, z], 26, 40); neon(box(3, 12, 420), N, -368, 126, -240);
  yield;
  // cargo stacked on the back
  let r = 3; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { r = (r * 31 + 17) % 97; if (r % 5 === 0) continue; add(['rust', 'teal', 'yellow', 'steel', 'maroon', 'navy'][r % 6], box(92, 62, 84), -100 + j * 98, 162 + (r % 3) * 4, 260 + i * 92, 0, ((r % 7) - 3) * 0.02, 0); if (r % 2) add(['maroon', 'steel', 'teal'][r % 3], box(88, 54, 80), -100 + j * 98, 222, 260 + i * 92, 0, ((r % 5) - 2) * 0.04, 0); }
  // the bridge, off to one side on a stalk, with cranes and a dish
  add('steel', box(60, 130, 70), 96, 250, 440); add('maroon', loft([sec(360, 62, 26, 0.8, 0.5), sec(390, 84, 34, 0.8, 0.5), sec(560, 80, 34, 0.8, 0.5)]), 96, 334, 0); neon(loft([sec(368, 60, 13), sec(392, 86, 13), sec(540, 83, 13)]), (x, y) => (y > 0 ? N : MID), 96, 342, 0); add('dark', box(176, 9, 200), 96, 373, 462); add('dark', box(8, 120, 8), 140, 430, 520); neon(new THREE.OctahedronGeometry(11), 'team', 140, 494, 520); add('steel', new THREE.CylinderGeometry(50, 12, 18, 14), 50, 410, 500, 0.7, 0, 0.4);
  for (const [x, z, a] of [[-120, 700, 0.5], [60, 180, -0.8]]) { add('yellow', box(16, 150, 16), x, 200, z); const u = [Math.sin(a), Math.cos(a)]; strut(K, 'yellow', [x - u[0] * 60, 272, z - u[1] * 60], [x + u[0] * 230, 296, z + u[1] * 230], 12, 12); strut(K, 'dark', [x + u[0] * 200, 292, z + u[1] * 200], [x + u[0] * 200, 220, z + u[1] * 200], 3, 3); }
  yield;
  // one engine as big as a ship, and what was left for the other side
  jet(366, 40, 1120, 178, 760, 'steel'); for (const [k, z] of [['rust', 480], ['maroon', 700], ['yellow', 850]]) add(k, turned([[186, z - 34], [192, z - 28], [192, z + 28], [186, z + 34]], 14), 366, 40, 0); strut(K, 'dark', [160, 0, 520], [240, 30, 520], 60, 130); strut(K, 'dark', [160, 0, 760], [240, 30, 760], 60, 90); neon(box(4, 12, 260), 'team', 552, 40, 610);
  jet(-190, 40, 1010, 74, 360, 'rust'); jet(-176, -104, 960, 52, 300, 'steel'); jet(110, -124, 990, 46, 240, 'brass');
  add('maroon', plate([[0, 700], [230, 890], [230, 980], [0, 940]], 18, 3), -110, 120, 0, 0, 0, PI / 2 + 0.3); neon(box(22, 12, 90), 'team', -182, 352, 936, 0, 0, 0.3); add('violet', plate([[0, 760], [170, 900], [170, 960], [130, 930], [130, 980], [84, 950], [84, 1000], [0, 960]], 16, 3), 366, 210, 0, 0, 0, PI / 2 - 0.25);
  // the launch bays: no two alike. A scrap flight deck sticks out under the big one
  bay(K, 1, 262, 26, -790, 150, 84, 100, 'rust', 'dark', N, N); bay(K, -1, 300, -30, 400, 200, 90, 98, 'yellow', 'dark', N, N); bay(K, -1, 284, -46, 604, 80, 70, 86, 'steel', 'dark', N, N);
  add('steel', box(130, 10, 250), -345, -88, 400, 0, 0, 0.03); for (let k = 0; k < 6; k++) add(k % 2 ? 'dark' : 'yellow', box(16, 4, 41), -404, -83, 298 + k * 41, 0, 0, 0.03);
  bigGun(K, 172, 40, -640, 1.0, 'rust', 'dark', N); bigGun(K, 184, 44, -400, 1.4, 'steel', 'dark', N); bigGun(K, 188, 40, -160, 0.95, 'teal', 'dark', N); bigGun(K, 176, 60, 180, 1.2, 'maroon', 'dark', N);
  dome(K, 0, 104, -720, 32, 'brass', N); dome(K, -104, 128, 215, 30, 'steel', N); dome(K, 0, -120, 380, 44, 'brass', N, -1);
  windows(K, (z) => 152 + (z + 620) * 0.03, 62, -600, -230, 30, N, 6, 0.6); windows(K, 192, -40, 230, 640, 30, C(0xffd98a), 6, 0.6);
  return yield* K.finish();
}

// ======== ORATORIO: Pulsar Choir. A gothic warship: a split ram of a bow, gun decks between buttresses, a castle at the stern ========
function* oratorio(team) {
  const K = kit({ stone: 0xe9e2d0, shade: 0xb9ae9c, slate: 0x5a4478, gold: 0xd4a838, dark: 0x2e2540 }, team), { add, neon } = K, V = C(0xb06aff), CANDLE = C(0xffc86a), GL = [0xc8203c, 0x2a48d8, 0x1fae6a, 0xe8a020, 0x8a3ae0].map(C);
  const lancet = (w, h) => { const q = new THREE.Shape(), a = w / 2, sp = h - w * 0.9; q.moveTo(-a, 0); q.lineTo(a, 0); q.lineTo(a, sp); q.quadraticCurveTo(a, h - w * 0.25, 0, h); q.quadraticCurveTo(-a, h - w * 0.25, -a, sp); return q; };
  const pane = (w, h, colour, x, y, z, ry, frame = true) => { const dx = Math.sin(ry), dz = Math.cos(ry); if (frame) K.deco('gold', new THREE.ShapeGeometry(lancet(w * 1.3, h * 1.08), 2), x + dx * 4, y - h * 0.03, z + dz * 4, 0, ry, 0); neon(new THREE.ShapeGeometry(lancet(w, h), 2), colour, x + dx * 5, y, z + dz * 5, 0, ry, 0); };
  const rib = (pts, d) => { const q = new THREE.Shape(); pts.forEach(([x, y], k) => (k ? q.lineTo(x, y) : q.moveTo(x, y))); return new THREE.ExtrudeGeometry(q, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2); };
  const both = (f) => { for (const e of [-1, 1]) f(e); };
  const spike = (x, y, z, r, h, lean = 0) => { add('gold', new THREE.CylinderGeometry(r * 1.15, r, r * 0.5, 6), x, y, z); add('slate', new THREE.ConeGeometry(r * 0.95, h, 6).translate(0, h / 2, 0), x, y, z, lean, 0, 0); neon(new THREE.OctahedronGeometry(r * 0.3).translate(0, h * 1.03, 0), V, x, y, z, lean, 0, 0); };
  // the hull: a long armoured slab that swells into the engine block
  add('slate', hollow([sec(-820, 118, 122, 0.6, 0.45), sec(-700, 150, 128, 0.62, 0.5), sec(420, 156, 132, 0.62, 0.5), sec(560, 205, 150, 0.7, 0.55), sec(840, 205, 150, 0.7, 0.55), sec(900, 170, 124, 0.7, 0.55)]));
  inside(K, -935, 905, 'dark', V, C(0xffe9a0), [-935, 892]); mouth(K, 905, 'gold', 14, 26, V);
  // the bow: a tall armoured cowl with a pointed arch for a mouth, split by a ram above and below it
  add('stone', hollow([sec(-930, 78, 150, 0.42, 0.3), sec(-860, 116, 158, 0.5, 0.4), sec(-690, 160, 150, 0.6, 0.45), sec(-600, 162, 142, 0.6, 0.45)]));
  for (const z of [-800, -660]) add('gold', hollow([sec(z, z < -700 ? 134 : 165, z < -700 ? 159 : 151, 0.54, 0.42), sec(z + 22, z < -700 ? 141 : 166, z < -700 ? 158 : 149, 0.55, 0.42)]));
  const blade = (rows) => loft(rows.map(([z, w, y0, y1]) => [z, [[0, y1], [w * 0.5, y1 - 4], [w, (y0 + y1) / 2], [w * 0.5, y0 + 4], [0, y0]]]));
  const RAM = [[-1350, 2, -214, -168], [-1290, 9, -212, -104], [-1160, 24, -206, -62], [-930, 74, -196, -50], [-760, 96, -176, -60], [-520, 40, -150, -100]], CREST = [[-1180, 2, 116, 134], [-1125, 8, 78, 143], [-1040, 20, 60, 162], [-920, 58, 52, 196], [-740, 70, 90, 196], [-480, 30, 110, 160]];
  const on = (R, z) => { let i = 0; while (i < R.length - 2 && z > R[i + 1][0]) i++; const t = (z - R[i][0]) / (R[i + 1][0] - R[i][0]); return R[i].map((v, k) => v + t * (R[i + 1][k] - v)); };
  add('stone', blade(RAM)); add('stone', blade(CREST));   // the ram, and the crest over the mouth
  for (const [R, zs] of [[RAM, [-1270, -1190, -1110, -1030, -950]], [CREST, [-1110, -1030, -950]]]) for (const z of zs) add('gold', blade([z, z + 11].map((q) => { const [, w, y0, y1] = on(R, q); return [q, w + 3, y0 - 3, y1 + 3]; })));   // gold bands round both
  const seam = (put, a, c, w) => { const A = new THREE.Vector3(...a), D = new THREE.Vector3(...c).sub(A), L = D.length(); put(box(w, w, L + w).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), D.normalize())).translate(...A.add(new THREE.Vector3(...c)).multiplyScalar(0.5).toArray())); };
  for (let i = 0; i < 4; i++) { const [a, c] = [CREST[i], CREST[i + 1]]; seam((g) => add('gold', g), [0, a[3] + 1, a[0]], [0, c[3] + 1, c[0]], 6); }
  both((e) => {
    for (let i = 0; i < 3; i++) { const [a, c] = [RAM[i], RAM[i + 1]]; seam((g) => neon(g, V), [e * a[1] * 0.5, a[3] - 3, a[0]], [e * c[1] * 0.5, c[3] - 3, c[0]], 4); }
    pane(20, 92, GL[e > 0 ? 0 : 1], e * 70, -20, -934, PI);   // glass either side of the mouth
  });
  for (let k = 0; k < 12; k++) neon(new THREE.RingGeometry(66, 74, 3, 1, k / 12 * PI * 2 + 0.05, PI / 6 - 0.1), GL[k % 5], 0, 0, -932);
  add('gold', torusZ(64.5, 3.5, 4, 28), 0, 0, -932); add('gold', torusZ(77, 3.5, 4, 28), 0, 0, -932);
  yield;
  // the gun decks: buttresses down both flanks, lit galleries of tall windows between them
  const HW = 152, flank = [[HW - 62, 128], [HW - 22, 126], [HW + 20, 78], [HW + 26, -40], [HW + 48, -84], [HW + 40, -104], [HW - 10, -112], [HW - 40, -60], [HW - 40, 70]];
  const BAY = [[30, 130], [300, 190]], GUN = [-470, -230, 10, 250], ribs = []; for (let z = -590; z <= 415; z += 120) ribs.push(z);
  both((e) => {
    for (const z of ribs) if (e > 0 || !BAY.some(([c, L]) => Math.abs(z - c) < L / 2 + 30)) { add('stone', rib(flank, 26), 0, 0, z, 0, 0, 0, e, 1, 1); add('gold', box(10, 8, 32), e * (HW + 24), 70, z); spike(e * (HW + 6), 100, z, 11, 62); }
    for (let k = 0; k < ribs.length - 1; k++) { const zc = ribs[k] + 60; if (e < 0 && BAY.some(([c, L]) => Math.abs(zc - c) < L / 2 + 52)) continue; if (e > 0 && GUN.includes(zc)) continue; for (let j = -1; j <= 1; j++) pane(17, 74, j ? CANDLE : GL[(k + 4) % 5], e * (HW + 5), -28, zc + j * 27, e * PI / 2); }
    add('shade', box(26, 12, 1040), e * (HW + 2), 62, -90); add('stone', box(34, 16, 1060), e * (HW + 14), -96, -90); neon(box(3, 4, 1040), V, e * (HW + 32), -92, -90);
    add('shade', loft([sec(-600, 22, 14), sec(166, 22, 14)]), e * 96, 134, 0);   // parapets along the deck
  });
  yield;
  // the castle: it climbs in steps towards the stern
  const tier = (z0, z1, w, y0, y1, n, h) => { const t = 0.86; add('stone', loft([[y0, [[0, -z0], [w * 0.6, -z0], [w, -z0 - w * 0.5], [w, -z1], [0, -z1]]], [y1, [[0, -z0 - (y1 - y0) * 0.5], [w * 0.6 * t, -z0 - (y1 - y0) * 0.5], [w * t, -z0 - w * 0.5 - (y1 - y0) * 0.4], [w * t, -z1], [0, -z1]]]]).rotateX(-PI / 2)); add('slate', box(w * 1.8, 9, z1 - z0 - w * 0.55), 0, y1 + 2, (z0 + z1) / 2 + w * 0.28);
    const a = z0 + w * 0.5 + (y1 - y0) * 0.4 + 18, st = (z1 - a - 8) / n; both((e) => { for (let k = 0; k < n; k++) { const z = a + (k + 0.5) * st; pane(st * 0.34, h, k % 3 === 1 ? GL[(k + n) % 5] : CANDLE, e * (w * 0.95 + 2), y0 + (y1 - y0) * 0.16, z, e * PI / 2); if (k) add('gold', box(9, (y1 - y0) * 0.96, 9), e * (w * 0.93 + 3), (y0 + y1) / 2, z - st / 2, 0, 0, e * 0.06); } }); };
  tier(110, 860, 122, 122, 200, 9, 50); tier(270, 830, 96, 200, 274, 7, 46); tier(430, 780, 70, 274, 356, 5, 52);
  // the command tower: a raked front of stained glass under an armoured brow
  add('stone', loft([[350, [[0, -520], [46, -520], [54, -550], [54, -700], [0, -700]]], [470, [[0, -566], [38, -566], [46, -592], [46, -690], [0, -690]]]]).rotateX(-PI / 2)); add('dark', loft([[-10, [[0, 8], [44, 8], [56, -6], [0, -6]]], [130, [[0, 8], [44, 8], [56, -6], [0, -6]]]]), 0, 478, 556);
  for (let k = -2; k <= 2; k++) neon(new THREE.ShapeGeometry(lancet(13, 74 - Math.abs(k) * 10), 3).rotateY(PI).rotateX(0.366), GL[(k + 7) % 5], k * 16, 378, 528); for (let k = -3; k <= 2; k++) add('gold', box(2.6, 84, 3).rotateX(0.366), k * 16 + 8, 414, 541);
  both((e) => { pane(16, 60, CANDLE, e * 53, 372, 620, e * PI / 2); pane(16, 60, CANDLE, e * 53, 372, 655, e * PI / 2); });
  // spires, swept back like fins
  spike(0, 484, 640, 24, 230, 0.32); both((e) => { spike(e * 58, 358, 740, 17, 180, 0.32); spike(e * 84, 276, 800, 16, 150, 0.32); spike(e * 60, 276, 330, 11, 80, 0.2); spike(e * 92, 202, 180, 12, 74, 0.2); add('stone', new THREE.CylinderGeometry(24, 30, 175, 6), e * 58, 280, 742); add('stone', new THREE.CylinderGeometry(22, 28, 170, 6), e * 84, 195, 800); });
  // flying buttresses from the castle down to the engine block
  both((e) => { for (const z of [560, 660, 760]) K.deco('gold', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(84, 262, z), new THREE.Vector3(172, 252, z + 10), new THREE.Vector3(190, 128, z + 20)), 8, 8, 5), 0, 0, 0, 0, 0, 0, e, 1, 1); });
  // a spine of fins along the foredeck
  for (let k = 0; k < 6; k++) add(k % 2 ? 'gold' : 'stone', plate([[0, 0], [34 + k * 4, 30], [34 + k * 4, 52], [0, 74]], 12, 2), 0, 126, -440 + k * 92, 0, 0, PI / 2);
  yield;
  // the engine block: armoured cowls, four great engines round the way out and one more on each side
  const jet = (x, y, z, r, L) => { add('stone', turned([[r * 0.9, -L], [r * 1.16, -L * 0.8], [r * 1.2, -L * 0.3], [r * 1.08, 0]], 8), x, y, z); add('gold', torusZ(r * 1.08, r * 0.1, 4, 16), x, y, z); add('dark', turned([[r * 1.04, -4], [r * 0.95, 26], [r * 0.8, 26], [r * 0.7, -4]], 16), x, y, z); neon(new THREE.CircleGeometry(r * 0.82, 20), V, x, y, z + 5); neon(new THREE.CircleGeometry(r * 0.52, 16), C(0xd9b4ff), x, y, z + 7); neon(new THREE.CircleGeometry(r * 0.24, 12), C(0xffffff), x, y, z + 9); };
  both((e) => {
    for (const y of [-1, 1]) jet(e * 122, y * 74, 930, 50, 170); jet(e * 252, 0, 960, 74, 420);
    add('stone', loft([sec(470, 14, 40), sec(590, 62, 96, 0.6, 0.5), sec(820, 66, 100, 0.6, 0.5)]), e * 246, 0, 0); for (const z of [610, 770]) add('gold', loft([sec(z, 68, 102, 0.6, 0.5), sec(z + 18, 68, 102, 0.6, 0.5)]), e * 246, 0, 0); for (const z of [660, 700, 740]) pane(15, 66, GL[(z / 40 | 0) % 5], e * 313, -34, z, e * PI / 2);
    add('slate', plate([[0, 560], [150, 800], [190, 1010], [150, 980], [0, 850]], 16, 3), e * 290, -30, 0, 0, 0, e > 0 ? -0.22 : 0.22, e, 1, 1); neon(box(12, 12, 170), 'team', e * 458, -66, 900, 0, e * 0.19, 0);
    add('stone', plate([[0, 620], [120, 800], [130, 920], [0, 850]], 14, 3), e * 250, -90, 0, 0, 0, e > 0 ? -PI / 2 + 0.25 : -PI / 2 - 0.25);
  });
  // the keel: armour in plates, a violet line
  for (let k = 0; k < 7; k++) add('stone', loft([[-560 + k * 150, [[0, 10], [70, 10], [92, 0], [0, 0]]], [-430 + k * 150, [[0, 10], [70, 10], [92, 0], [0, 0]]]]), 0, -134, 0, 0, 0, PI); neon(box(8, 3, 1000), V, 0, -145, -60);
  bay(K, 1, 262, 0, -712, 160, 84, 100, 'stone', 'dark', CANDLE, V); bay(K, -1, 262, -6, 30, 130, 80, 100, 'stone', 'dark', CANDLE, V); bay(K, -1, 262, -6, 300, 190, 80, 100, 'stone', 'dark', CANDLE, V);
  both((v) => { for (const [z, L] of BAY) for (const e of [-1, 1]) if (v > 0) spike(-250, 48, z + e * (L / 2 + 6), 10, 56); });
  for (const z of GUN) bigGun(K, 158, -4, z, 1.15, 'stone', 'gold', V);
  dome(K, 0, 134, -520, 34, 'gold', V); dome(K, 0, 134, 60, 34, 'gold', V); dome(K, 0, -146, 120, 40, 'gold', V, -1);
  return yield* K.finish();
}

const BUILD = { collective: loopStation, authority: symphony, syndicate: jukebox, choir: oratorio };
export function* carrierModel(faction, accent, without = null) { return yield* (BUILD[faction] || loopStation)(accent, without); }
