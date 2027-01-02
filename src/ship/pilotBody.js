// ---------------------------------------------------------------------------
// pilotBody.js - YOU: a seated pilot in a flight suit and gloves, seen when you look down. Only in VR, never on a PC (Stephen, 1 Jan 2027). No head: that is where your eyes are.
//
//   Hands    follow the controllers, and your fingers show on both: the index finger lies on the trigger, pulls it, or points when you lift it off;
//            the thumb lies on the buttons or sticks up; the others close with the grip (xrInput.fingers). A hand that holds something
//            (hands-on flying: the stick or the throttle; the ejection handle) sits on that instead. A controller that is not there: that hand rests on the
//            stick / throttle.
//   Arms     the headset only knows your head and hands, so the elbow is worked out: two bones of a fixed length reach from shoulder to wrist, and the elbow goes
//            where the back of the hand points, mostly down and outward (the usual way in VR games; three-avatar does it alike).
//   Chest    leans with your head from a pelvis that stays in the seat. The feet rest on the pedals and push them when the ship rolls: shins and knees follow.
//
// It is ONE skinned mesh, so one drawing plus one for its ink outline, whatever moves. Its bones are not in the scene: they are worked out in the seat's own
// space (0,0,0 = your eyes, as in cockpit.js) and the mesh carries them along, so nothing trembles however far out the ship flies.
//
//   const body = createPilotBody(ctx, { ship, rig, camera, xrInput })   body.update(inVR) just before drawing;  ctx.body
//   body.mode: 'male' | 'female' | 'gloves' (hands and cuffs only) | 'off';  body.next() steps through them (SETTINGS, PILOT BODY)
// Tuning: CONFIG.body. The hand's shape: gloveData.js.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { BONES, HAND } from './gloveData.js';
import { PILOT, pick, style } from './style.js';
import { HANDLE_AT, PEDAL as PEDALS, setPedal } from './fittings.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// The suit is painted by its parts, so that the player can choose the colours (ship/style.js): every corner belongs to one of these, and has that part's colour.
const PARTS = ['torso', 'side', 'yoke', 'chest', 'centre', 'shoulder', 'arm', 'fore', 'leg', 'knee', 'pipe', 'gold', 'pad', 'glove', 'boot', 'metal'];
const [TORSO, SIDE, YOKE, CHEST_BAND, CENTRE, SHOULDER, ARM, FOREARM, LEG, KNEE, PIPE, GOLD, PANEL, GLOVE, BOOT, METAL] = PARTS.map((_, i) => i), GLOVE_PAD = PANEL;
// what each cut of the suit gives its second colour, and its piping's colour. The rest is the first colour.
const CUTS = { classic: [['side', 'shoulder', 'knee']], plain: [[]], jacket: [['leg', 'side']], sleeves: [['shoulder', 'arm', 'fore', 'yoke']], stripe: [['side', 'knee'], ['centre']], band: [['side', 'knee', 'yoke'], ['chest']] };
function suitColours() {
  const P = style.pilot, of = (k) => pick(PILOT[k], P[k]).color, [second, bright = []] = CUTS[P.cut];
  return PARTS.map((p, i) => {
    const c = p === 'pad' ? 0xe4e6f5 : p === 'metal' ? 0xb9c2dc : p === 'glove' || p === 'boot' ? of('gloves') : p === 'gold' ? (P.piping === 'pink' ? 0xffb03a : of('piping')) : p === 'pipe' || bright.includes(p) ? of('piping') : of(second.includes(p) ? 'second' : 'suit');
    const col = new THREE.Color(c); col.b += i * 1e-5; return col;   // (never quite the same colour twice: shareCorners.js would take two parts for one)
  });
}

// ---- the bones, in this order in the mesh ----
const PELVIS = 0, CHEST = 1, FOOT = [2, 3], UPPER = [4, 5], FORE = [6, 7], HANDS = [8, 8 + BONES.length], SHIN = [8 + BONES.length * 2, 9 + BONES.length * 2], COUNT = 10 + BONES.length * 2;   // [left, right]
const HIPS = V(0, -0.6, 0.29), NECK = V(0, -0.215, 0.125), PEDAL = PEDALS.at;
const L1 = 0.285, L2 = 0.265;   // upper arm, forearm

// The two figures. torso: rings from the hips (0) to the neck (1): [how far up, half width, half depth, shifted back]; side: where the dark side panels begin;
// shoulder: from the neck; leg, arm, hand: how thick / big (the hand sits on the real one, so it hardly changes).
const FIGURES = {
  male: { side: 0.11, collar: 1, shoulder: V(0.172, -0.062, 0.025), leg: 1, arm: 1, hand: 1,
    torso: [[-0.17, 0.15, 0.1], [-0.05, 0.172, 0.115], [0.07, 0.165, 0.112], [0.09, 0.168, 0.116], [0.15, 0.168, 0.116], [0.17, 0.155, 0.108], [0.4, 0.158, 0.115], [0.66, 0.186, 0.125], [0.84, 0.196, 0.105, 0.01], [0.93, 0.165, 0.09, 0.01], [0.98, 0.11, 0.082, 0.01], [1, 0.085, 0.078, 0.01]] },
  female: { side: 0.1, collar: 0.93, shoulder: V(0.15, -0.062, 0.025), leg: 0.92, arm: 0.87, hand: 0.94, bust: { at: 0.66, x: 0.062, out: 0.034, wide: 0.052, high: 0.058 },
    torso: [[-0.17, 0.155, 0.102], [-0.05, 0.178, 0.117], [0.07, 0.166, 0.111], [0.09, 0.167, 0.114], [0.15, 0.158, 0.11], [0.17, 0.146, 0.102], [0.4, 0.132, 0.097], [0.5, 0.14, 0.1], [0.57, 0.147, 0.103], [0.63, 0.152, 0.104], [0.69, 0.156, 0.104], [0.75, 0.16, 0.103, 0.002], [0.81, 0.163, 0.1, 0.005], [0.87, 0.163, 0.096, 0.008], [0.93, 0.142, 0.086, 0.01], [0.98, 0.098, 0.078, 0.01], [1, 0.079, 0.073, 0.01]] },
};

// Arms are drawn in their bone's own space, each moved aside to a place of its own: the ink outline takes corners at the same spot for one and the same.
const ASIDE = (h, part) => [h ? 3 : -3, part * 3, 0];   // part: 0 upper arm, 1 forearm, 2 hand

// ---- a kit for shapes that follow bones: every corner has a colour and two bones ----
function kit() {
  const list = [], colours = suitColours();
  // paint(x, y, z, number of the triangle) -> which of PARTS; weigh(x, y, z) -> [bone, bone, share of the first]
  const add = (geo, paint, weigh) => {
    const g = geo.index ? geo.toNonIndexed() : geo; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const P = g.attributes.position, n = P.count, c = new Float32Array(n * 3), pt = new Uint8Array(n), si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // a triangle has one colour: that of its middle
      const t = i - i % 3, m = (f) => { const a = P[f](t), b = P[f](t + 1), d = P[f](t + 2); return (Math.min(a, b, d) + Math.max(a, b, d)) / 2; };   // (so that both halves of a square agree)
      pt[i] = typeof paint === 'function' ? paint(m('getX'), m('getY'), m('getZ'), t / 3) : paint; colours[pt[i]].toArray(c, i * 3);
      const [a, b, k] = Array.isArray(weigh) ? weigh : weigh(P.getX(i), P.getY(i), P.getZ(i)); si[i * 4] = a; si[i * 4 + 1] = b; sw[i * 4] = k; sw[i * 4 + 1] = 1 - k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('part', new THREE.BufferAttribute(pt, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); list.push(g);
  };
  // a tube through rings [x, y, z, half width, half depth]; `across`: which way the width runs; shape(p) may move a corner. Ends are closed.
  const loft = (rings, paint, weigh, across = V(1, 0, 0), seg = 10, shape = null) => {
    const pos = [], idx = [], C = rings.map((r) => V(r[0], r[1], r[2])), T = V(0, 0, 0), X = V(0, 0, 0), Z = V(0, 0, 0), p = V(0, 0, 0);
    rings.forEach((r, i) => {
      T.subVectors(C[Math.min(i + 1, C.length - 1)], C[Math.max(i - 1, 0)]).normalize(); X.copy(across).addScaledVector(T, -across.dot(T)).normalize(); Z.crossVectors(X, T);
      for (let k = 0; k < seg; k++) { const a = k / seg * 2 * PI; p.copy(C[i]).addScaledVector(X, Math.cos(a) * r[3]).addScaledVector(Z, Math.sin(a) * r[4]); if (shape) shape(p); pos.push(p.x, p.y, p.z); }
      if (i) for (let k = 0; k < seg; k++) { const a = (i - 1) * seg + k, b = (i - 1) * seg + (k + 1) % seg; idx.push(a, a + seg, b, b, a + seg, b + seg); }
    });
    for (const i of [0, rings.length - 1]) { const c = pos.length / 3; pos.push(...C[i].toArray()); for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg; idx.push(...(i ? [b, a, c] : [a, b, c])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); add(g, paint, weigh);
  };
  const box = (x, y, z, w, h, d, paint, weigh, rx = 0, ry = 0, rz = 0) => add(new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)), paint, weigh);
  return { list, add, loft, box, done: () => mergeGeometries(list) };
}

// ---- the hand: its bones at rest, and its corners ----
const unpack = (s, T) => new T(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
const at = (b, side) => new THREE.Matrix4().compose(V(side * b[0], b[1], b[2]), new THREE.Quaternion(b[3], side * b[4], side * b[5], b[6]), V(1, 1, 1));   // side -1 = mirrored: a left hand
const PARENT = BONES.map((_, i) => (i === 0 ? -1 : (i - 1) % 3 ? i - 1 : 0));
const REST = [-1, 1].map((side) => { const world = BONES.map((b) => at(b, side)); return { world, local: world.map((m, i) => (i ? world[PARENT[i]].clone().invert().multiply(m) : m.clone())) }; });
const WRIST = V(...BONES[0]);

function addHand(K, h) {
  const side = h ? 1 : -1, pos = unpack(HAND.pos, Int16Array), nor = unpack(HAND.nor, Int8Array), bone = unpack(HAND.bone, Uint8Array), tri = unpack(HAND.tri, Uint16Array), b0 = HANDS[h];
  const n = tri.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), from = [];
  for (let i = 0; i < n; i++) {
    const v = tri[side > 0 ? i : i - i % 3 + [0, 2, 1][i % 3]]; from.push(v);   // (mirrored: the corners the other way round)
    for (let c = 0; c < 3; c++) { const s = c ? 1 : side, nn = nor[v * 3 + c] / 127; N[i * 3 + c] = s * nn; P[i * 3 + c] = s * (pos[v * 3 + c] * 1e-5 + nn * 0.0014); }   // (the glove: a little thicker than the skin)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  let i = 0;
  K.add(g, GLOVE, () => { const v = from[i++]; return [b0 + bone[v * 3], b0 + bone[v * 3 + 1], bone[v * 3 + 2] / 255]; });
  // a padded plate on the back, one on every finger, and the cuff
  const W = [b0, b0, 1];
  K.box(side * 0.0565, -0.006, 0.0085, 0.006, 0.04, 0.044, GLOVE_PAD, W); K.box(side * 0.0605, 0.012, 0.0085, 0.003, 0.006, 0.038, PIPE, W);
  for (let f = 0; f < 4; f++) {
    const b = 4 + f * 3, m = REST[h].world[b], geo = new THREE.BoxGeometry(0.0135, 0.006, 0.026).translate(0, 0.0115, -0.021).applyMatrix4(m);
    K.add(geo, f === 0 ? GOLD : PIPE, [b0 + b, b0, 1]);
  }
  const c = (y, r, k = 1) => [side * WRIST.x, y, WRIST.z, r * 0.92, r * k];   // (round at the wrist, so the gauntlet can turn on it)
  K.loft([c(0.022, 0.026, 1.2), c(0.036, 0.0335, 1.12), c(0.05, 0.036, 1.06), c(0.062, 0.0355), c(0.074, 0.03), c(0.083, 0.02)], GLOVE, W, V(1, 0, 0), 12);
}

// The corners lie in this order: male body, gloves, female body. So either body and the gloves are neighbours, and a range of them is all it takes to show one.
function buildAll() {
  const man = buildBody(FIGURES.male), gloves = buildGloves(), woman = buildBody(FIGURES.female), a = man.attributes.position.count, b = a + gloves.attributes.position.count, c = b + woman.attributes.position.count;
  return { all: mergeGeometries([man, gloves, woman]), ranges: { male: [0, b], gloves: [a, b - a], female: [a, c - a] } };
}
const along = (y, w, d = w) => [0, -y, 0, w, d];   // a ring of an arm: each bone lies along its own -Y, from the shoulder / the elbow

function buildGloves() {
  const G = kit(), r = along;
  for (let h = 0; h < 2; h++) {
    const F = [FORE[h], FORE[h], 1];
    const from = G.list.length; addHand(G, h); for (const g of G.list.slice(from)) g.translate(...ASIDE(h, 2));
    // the gauntlet: on the forearm, so that it stays round the sleeve when the wrist bends
    G.loft([r(L2 - 0.082, 0.04), r(L2 - 0.09, 0.044), r(L2 - 0.089, 0.0475), r(L2 - 0.076, 0.047), r(L2 - 0.0755, 0.0445), r(L2 - 0.03, 0.041), r(L2 - 0.0295, 0.0435), r(L2 - 0.014, 0.0425), r(L2 - 0.0135, 0.039), r(L2 + 0.002, 0.033)],
      (x, y) => (y > -L2 + 0.0757 ? PIPE : y < -L2 + 0.0297 && y > -L2 + 0.0137 ? GOLD : GLOVE), F, V(1, 0, 0), 12); G.list[G.list.length - 1].translate(...ASIDE(h, 1));
  }
  return G.done();
}

function buildBody(fig) {
  const B = kit();
  // ---- torso: from the hips to the neck, bending evenly ----
  const spine = (x, y) => { const k = clamp((y - HIPS.y) / (NECK.y - HIPS.y), 0, 1), s = k * k * (3 - 2 * k); return [CHEST, PELVIS, s]; };
  const line = (t, y = HIPS.y + (NECK.y - HIPS.y) * t) => [0, y, HIPS.z + (NECK.z - HIPS.z) * t];
  const ring = (t, w, d, dz = 0) => { const p = line(t); p[2] += dz; return [...p, w, d]; };
  B.loft(fig.torso.map((r) => ring(...r)),
    (x, y) => { const t = (y - HIPS.y) / (NECK.y - HIPS.y); return t > 0.085 && t < 0.16 ? BOOT : Math.abs(x) > fig.side ? SIDE : t > 0.86 ? YOKE : Math.abs(x) < 0.05 ? CENTRE : t > 0.67 && t < 0.83 ? CHEST_BAND : TORSO; }, spine, V(1, 0, 0), fig.bust ? 56 : 16, fig.bust && ((p) => {
      const b = fig.bust, c = line(b.at); if (p.z < c[2]) p.z -= b.out * (Math.exp(-(((p.x - b.x) / b.wide) ** 2)) + Math.exp(-(((p.x + b.x) / b.wide) ** 2))) * Math.exp(-(((p.y - c[1]) / b.high) ** 2));
    }));
  const lean = Math.atan2(NECK.z - HIPS.z, NECK.y - HIPS.y);   // (the chest tips forward by this)
  const front = (x, t, out, w, h, d, colour, rz = 0) => { const p = line(t); B.box(x, p[1], p[2] - out, w, h, d, colour, spine, lean, 0, rz); };
  // the neck ring of the helmet, a belt buckle
  B.add(new THREE.TorusGeometry(0.088 * fig.collar, 0.016, 6, 18).rotateX(PI / 2 + lean * 0.5).translate(0, NECK.y + 0.004, NECK.z + 0.01), METAL, [CHEST, CHEST, 1]);
  front(0, 0.12, 0.122, 0.06, 0.036, 0.016, METAL);
  // ---- legs: thigh, knee pad, shin, boot on the pedal ----
    for (const s of [-1, 1]) {
    const hip = V(s * 0.09, -0.615, 0.25), knee = V(s * 0.16, -0.575, -0.185), heel = V(s * 0.152, -0.9, -0.22), foot = FOOT[s > 0 ? 1 : 0];
    // one bent tube from hip to ankle, round over the knee; the knee pad and the stripes are paint, so nothing sticks out
    const path = new THREE.CatmullRomCurve3([hip.clone().lerp(knee, -0.1), hip.clone().lerp(knee, 0.3), hip.clone().lerp(knee, 0.72), V(knee.x, knee.y - 0.008, knee.z + 0.012), knee.clone().lerp(heel, 0.3).add(V(0, 0, 0.004)), knee.clone().lerp(heel, 0.65), heel], false, 'centripetal');
    const R = new THREE.SplineCurve([[0, 0.078], [0.15, 0.083], [0.35, 0.073], [0.5, 0.063], [0.6, 0.061], [0.7, 0.057], [0.85, 0.046], [1, 0.042]].map((p) => new THREE.Vector2(...p))), rings = [], N = 20;
    for (let k = 0; k <= N; k++) { const t = k / N, p = path.getPointAt(t); let r = 0; for (let q = 0; q < 1; q += 0.01) { const c = R.getPoint(q); if (c.x <= t) r = c.y; } r *= fig.leg; rings.push([p.x, p.y, p.z, r, r]); }
    B.loft(rings, (x, y, z, tri) => {
      const quad = tri >> 1, row = Math.floor(quad / 14), c = quad % 14, col = s > 0 ? c : (20 - c) % 14;   // (col: 0 = the outer side, 3 = the top of the thigh and the front of the shin)
      return z < 0 && y < knee.y - 0.2 ? BOOT : row > 9 && row < 14 && col > 0 && col < 6 ? KNEE : row === 9 && col > 0 && col < 6 ? PIPE : col === 0 && row < 9 ? PIPE : LEG;
    }, (x, y, z) => { const k = clamp(y < knee.y - 0.06 ? 0.45 + 0.55 * (knee.y - 0.06 - y) / 0.24 : 0.45 * (0.25 - z) / 0.41, 0, 1); return [SHIN[s > 0 ? 1 : 0], PELVIS, k * k * (3 - 2 * k)]; }, V(1, 0, 0), 14);   // (the ankle goes where the foot goes, the knee some of the way)
    // the boot, flat on the pedal (tilted like it)
    const tilt = new THREE.Matrix4().makeRotationX(PEDALS.tilt).setPosition(s * PEDAL.x, PEDAL.y, PEDAL.z), b = (y, z, w, h) => { const p = V(0, y, z).applyMatrix4(tilt); return [p.x, p.y, p.z, w, h]; };
    B.loft([b(0.05, 0.075, 0.03, 0.032), b(0.052, 0.06, 0.04, 0.041), b(0.05, 0.0, 0.043, 0.04), b(0.044, -0.06, 0.046, 0.033), b(0.038, -0.11, 0.042, 0.026), b(0.034, -0.135, 0.028, 0.018)], BOOT, [foot, foot, 1], V(1, 0, 0), 10);
  }
  // ---- arms (how thick: setArm) ----
  for (let h = 0; h < 2; h++) {
    const s = h ? 1 : -1, U = [UPPER[h], UPPER[h], 1], F = [FORE[h], FORE[h], 1], r = along, first = B.list.length;
    const dome = (a, b) => [[a - b * 0.94, b * 0.36], [a - b * 0.7, b * 0.72], [a - b * 0.3, b * 0.95]];   // a round start
    B.loft([...dome(0, 0.072).map(([y, w]) => r(y, w)), r(0.03, 0.071), r(0.1, 0.06), r(0.108, 0.064), r(0.122, 0.064), r(0.13, 0.058), r(0.22, 0.051), r(L1, 0.049), r(L1 + 0.034, 0.034)], (x, y) => (y < -0.107 && y > -0.123 ? PIPE : s * x > 0.03 && y > -0.1 ? SHOULDER : ARM), U, V(1, 0, 0), 12);
    B.loft([...dome(0, 0.05).map(([y, w]) => r(y, w)), r(0.02, 0.0505), r(0.08, 0.05), r(0.13, 0.045), r(0.136, 0.048), r(0.15, 0.048), r(0.156, 0.043), r(L2 - 0.09, 0.041), r(L2 - 0.05, 0.037), r(L2 - 0.01, 0.031)], (x, y) => (y < -0.135 && y > -0.151 ? GOLD : FOREARM), F, V(1, 0, 0), 12);
    B.box(0, 0.005, 0.045, 0.05, 0.07, 0.02, PANEL, F);   // elbow pad, on the outside of the bend (+Z)
    for (const [i, g] of B.list.slice(first).entries()) g.translate(...ASIDE(h, i ? 1 : 0));
  }
  return B.done();
}

// ---- how a hand closes ----
// Each finger bends joint by joint until it lies against a rod of radius r along the fist (Z through 0,0,0). Worked out once for the right hand; the left is its mirror.
const SKIN = 0.0095, X_AXIS = V(1, 0, 0);
function wrap(r, closed = 1, [cx, cy] = [-0.001, -0.004]) {
  const out = new Float32Array(BONES.length), L = REST[1].local, m = new THREE.Matrix4(), t = new THREE.Matrix4(), p = V(0, 0, 0);
  for (let f = 0; f < 4; f++) {
    const base = new THREE.Matrix4().copy(REST[1].world[0]);
    for (let k = 0; k < 3; k++) {
      const b = 4 + f * 3 + k, next = k < 2 ? V(0, 0, 0).setFromMatrixPosition(L[b + 1]) : V(0, 0, -0.02); base.multiply(L[b]);
      let best = 0, near = 9;
      for (let a = 0; a >= -1.85; a -= 0.03) {
        p.copy(next).applyMatrix4(t.makeRotationX(a)).applyMatrix4(base); const d = Math.abs(Math.hypot(p.x - cx, p.y - cy) - r - SKIN);
        if (d < near) { near = d; best = a; } else if (near < 0.002) break;
      }
      out[b] = best * closed; base.multiply(m.makeRotationX(best));
    }
  }
  return out;
}
const pose = (r, index, thumb, closed) => { const o = wrap(r, closed); if (index) index.forEach((a, k) => { o[4 + k] = a; }); thumb.forEach((a, k) => { o[1 + k] = a; }); return o; };
// A hand in the handle's space: round the upright stick with the thumb on top; over the throttle's crossbar, palm down, thumb inward. Both knuckles ahead.
const HOLD = { stick: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, 0, 1), V(0, -1, 0))), throttle: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, 1), V(-1, 0, 0))) };
const TH = [-0.1, -0.35, -0.6];
const POSES = {
  loose: pose(0.02, [-0.7, -0.75, -0.4], [-0.03, -0.25, -0.3], 0.62),   // round a controller, the finger resting on the trigger
  fist: pose(0.016, null, TH, 1),
  stick: pose(0.022, [-0.85, -0.75, -0.35], [-0.05, -0.3, -0.35], 1),
  throttle: pose(0.027, null, [0.05, -0.25, -0.3], 1),
  loop: pose(0.0125, null, [-0.15, -0.5, -0.7], 1),
};

const INDEX_UP = [-0.08, -0.1, -0.08], THUMB_UP = [0.3, 0.12, 0.1];   // off the trigger: pointing; off the buttons and the thumbstick

export function createPilotBody(ctx, { ship, rig, camera, xrInput }) {
  const C = CONFIG.body, KEY = 'vrstar.body', MODES = ['male', 'female', 'gloves', 'off'];
  let mode = C.mode; try { const s = localStorage.getItem(KEY); if (MODES.includes(s)) mode = s; } catch (e) { /* fine */ }

  const { all, ranges } = buildAll(), parts = all.attributes.part.array; all.deleteAttribute('part');
  const wear = (colors, from = 0) => { const cs = suitColours(); for (let i = 0; i < colors.count; i++) cs[parts[from + i]].toArray(colors.array, i * 3); colors.needsUpdate = true; };
  style.on(() => wear(all.attributes.color));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x1c1d2a });
  // ---- skeleton: the corners of the torso, legs and hands are where they are at rest, those of the arms in the bone's own space (ASIDE) ----
  const bones = Array.from({ length: COUNT }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }), inverse = bones.map(() => new THREE.Matrix4());
  inverse[PELVIS].makeTranslation(-HIPS.x, -HIPS.y, -HIPS.z); inverse[CHEST].makeTranslation(-NECK.x, -NECK.y, -NECK.z);
  for (let h = 0; h < 2; h++) { setPedal(inverse[FOOT[h]], h ? 1 : -1, 0).invert(); REST[h].world.forEach((m, i) => inverse[HANDS[h] + i].copy(m).invert().multiply(new THREE.Matrix4().makeTranslation(...ASIDE(h, 2).map((x) => -x)))); }
  for (let h = 0; h < 2; h++) { inverse[UPPER[h]].makeTranslation(...ASIDE(h, 0).map((x) => -x)); inverse[FORE[h]].makeTranslation(...ASIDE(h, 1).map((x) => -x)); }
  const mesh = new THREE.SkinnedMesh(all, mat); mesh.name = 'pilotBody';
  mesh.bindMode = THREE.DetachedBindMode; mesh.bind(new THREE.Skeleton(bones, inverse), new THREE.Matrix4());   // (its bones are in its own space, not the scene's)
  mesh.frustumCulled = false; mesh.raycast = () => {}; all.computeBoundingSphere(); ship.add(mesh);

  // ---- each frame ----
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), v = V(0, 0, 0), m = new THREE.Matrix4(), ONE = V(1, 1, 1);
  const head = V(0, 0, 0), headQ = new THREE.Quaternion(), neck = V(0, 0, 0), chestQ = new THREE.Quaternion(), seatInv = new THREE.Quaternion(), seatAt = V(0, 0, 0), spine0 = NECK.clone().sub(HIPS).normalize(), hips = HIPS.clone();
  const hand = [0, 1].map(() => ({ pos: V(0, 0, 0), quat: new THREE.Quaternion(), M: new THREE.Matrix4(), curl: POSES.loose.slice(), goal: new Float32Array(BONES.length), hold: null, k: 1, fromP: V(0, 0, 0), fromQ: new THREE.Quaternion() }));
  const S = V(0, 0, 0), W = V(0, 0, 0), D = V(0, 0, 0), E = V(0, 0, 0), pole = V(0, 0, 0), X = V(0, 0, 0), Y = V(0, 0, 0), Z = V(0, 0, 0), T = V(0, 0, 0), tq = new THREE.Quaternion();
  let last = 0, fig = FIGURES[mode] || FIGURES.male;   // (gloves only: the hands of the body you had last)

  // ship space -> the seat's space (the same for a pilot; a turret seat is turned)
  const toSeat = (p) => p.sub(seatAt).applyQuaternion(seatInv);
  const mix = (out, a, b, k) => { for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * k; };
  function onHandle(h, out, outQ) {
    const which = h ? 'stick' : 'throttle', M = ctx.cockpitHandles.frame(which, m), G = C[which];   // (the handle's own space: +Y along the lever, -Z ahead)
    out.set(...G.at).applyMatrix4(M); outQ.setFromRotationMatrix(M).multiply(HOLD[which]).multiply(q2.setFromEuler(e.set(G.turn[0] * PI / 180, G.turn[1] * PI / 180, G.turn[2] * PI / 180, 'YXZ')));
  }
  function onLoop(h, out, outQ) {   // the ejection handle over your head: palm ahead, thumb inward
    out.copy(HANDLE_AT); out.y += 0.004 - (ctx.eject.pull || 0) * CONFIG.eject.pull; out.x = (h ? 1 : -1) * 0.018;
    outQ.setFromRotationMatrix(m.makeBasis(X.set(0, 0, h ? 1 : -1), Y.set(0, -1, 0), Z.set(h ? 1 : -1, 0, 0)));
  }

  function setHand(h, dt, still = false) {   // still: for the portrait, at rest on the stick and the throttle
    const H = hand[h], side = h ? 'right' : 'left', space = xrInput.spaceOf(side), F = xrInput.fingers(side);
    const held = ctx.grab && ctx.grab[h ? 'stick' : 'throttle'].held, loop = ctx.eject.holds(side);
    const hold = still ? (h ? 'stick' : 'throttle') : loop ? 'loop' : held || !space || !space.visible ? (h ? 'stick' : 'throttle') : null;
    if (hold !== H.hold) { H.hold = hold; H.k = last ? 0 : 1; H.fromP.copy(H.pos); H.fromQ.copy(H.quat); }   // (it glides there and back)
    if (hold === 'loop') onLoop(h, T, tq); else if (hold) onHandle(h, T, tq);
    else {
      toSeat(T.copy(space.position).applyQuaternion(rig.quaternion).add(rig.position)); tq.copy(seatInv).multiply(rig.quaternion).multiply(space.quaternion);
      const o = C.grip; T.add(v.set((h ? 1 : -1) * o.at[0], o.at[1], o.at[2]).applyQuaternion(tq)); tq.multiply(q2.setFromEuler(e.set(o.tilt * PI / 180, 0, 0)));
    }
    H.k = Math.min(1, H.k + dt / C.glide);
    if (H.k < 1) { const k = H.k * H.k * (3 - 2 * H.k); H.pos.lerpVectors(H.fromP, T, k); H.quat.slerpQuaternions(H.fromQ, tq, k); } else { H.pos.copy(T); H.quat.copy(tq); }
    // the fingers
    const G = H.goal;
    if (hold) { G.set(POSES[hold]); if (hold === 'stick' && ctx.controls.fire) { G[4] -= 0.12; G[5] -= 0.35; G[6] -= 0.2; } }
    else {
      mix(G, POSES.loose, POSES.fist, F.grip);
      for (let i = 0; i < 3; i++) G[4 + i] = F.index ? POSES.loose[4 + i] + (POSES.fist[4 + i] - POSES.loose[4 + i]) * F.trigger : INDEX_UP[i];
    }
    if (!F.thumb && hold !== 'loop') for (let i = 0; i < 3; i++) G[1 + i] = THUMB_UP[i];
    mix(H.curl, H.curl, G, 1 - Math.exp(-dt * 22));
    // ...and its bones
    H.M.compose(H.pos, H.quat, v.setScalar(fig.hand));
    const R = REST[h].local, b0 = HANDS[h];
    bones[b0].matrixWorld.multiplyMatrices(H.M, R[0]);
    for (let i = 1; i < BONES.length; i++) bones[b0 + i].matrixWorld.multiplyMatrices(bones[b0 + PARENT[i]].matrixWorld, R[i]).multiply(m.makeRotationX(H.curl[i]));
  }

  // A bone along -Y from a to b; `bend` = where the outside of the elbow points (+Z)
  function limb(bone, a, b, len, bend) {
    Y.subVectors(a, b); const l = Y.length() || 1; Y.divideScalar(l); Z.copy(bend).addScaledVector(Y, -bend.dot(Y)).normalize(); X.crossVectors(Y, Z);
    bones[bone].matrixWorld.makeBasis(X, Y, Z).scale(v.set(fig.arm, l / len, fig.arm)).setPosition(a);
  }
  function setArm(h) {
    const s = h ? 1 : -1, H = hand[h];
    S.copy(fig.shoulder); S.x *= s; S.applyQuaternion(chestQ).add(neck); W.copy(WRIST); W.x *= s; W.applyMatrix4(H.M);
    D.subVectors(W, S); let d = D.length();
    const full = (L1 + L2) * 0.97, far = clamp(d - full, 0, C.shoulderReach); S.addScaledVector(D, far / d); d -= far; D.subVectors(W, S).normalize();   // (the shoulder comes along)
    const k = Math.max(1, d / full), a = L1 * k, b = L2 * k; d = Math.max(d, Math.abs(a - b) + 0.02);
    // the elbow: down and outward, and toward where the heel of the hand points
    pole.set(s * C.elbow[0], C.elbow[1], C.elbow[2]).addScaledVector(Y.set(0, 1, 0).applyQuaternion(H.quat), C.elbowFollowsHand); pole.addScaledVector(D, -pole.dot(D)).normalize();
    const c = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1); E.copy(S).addScaledVector(D, a * c).addScaledVector(pole, a * Math.sqrt(1 - c * c));
    limb(UPPER[h], S, E, L1, pole); limb(FORE[h], E, W, L2, pole);
  }

  const api = {
    mesh, hand, bones,
    get mode() { return mode; }, set mode(x) { mode = MODES.includes(x) ? x : 'male'; fig = FIGURES[mode] || fig; try { localStorage.setItem(KEY, mode); } catch (er) { /* fine */ } },
    get label() { return { male: 'MALE', female: 'FEMALE', gloves: 'GLOVES ONLY', off: 'OFF' }[mode]; },
    next() { api.mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length]; },
    wear, ranges,
    // You as others see you, in both figures (run/garage.js): { male, female } shapes in the seat's space, hands on the stick and the throttle; hands = where those are
    portrait() {
      const was = fig, out = {}, M = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Matrix4(), B2 = new THREE.Matrix4();
      for (const who of ['male', 'female']) {
        fig = FIGURES[who]; head.set(0, 0, 0); headQ.identity(); neck.copy(NECK); hips.copy(HIPS); chestQ.identity();
        bones[PELVIS].matrixWorld.makeTranslation(hips.x, hips.y, hips.z); bones[CHEST].matrixWorld.makeTranslation(neck.x, neck.y, neck.z);
        for (let h = 0; h < 2; h++) { setPedal(bones[FOOT[h]].matrixWorld, h ? 1 : -1, 0); bones[SHIN[h]].matrixWorld.identity(); setHand(h, 1, true); setArm(h); }
        // (the gloves lie between the two bodies: PILOT's ranges)
        const [from, n] = ranges[who], A = all.attributes, P = new Float32Array(n * 3), Q = new Float32Array(n * 3), I = A.skinIndex, W4 = A.skinWeight;
        for (let i = 0; i < n; i++) {
          const k = from + i, a = I.getX(k), b = I.getY(k), w = W4.getX(k);
          B.multiplyMatrices(bones[a].matrixWorld, inverse[a]); if (b !== a) { B2.multiplyMatrices(bones[b].matrixWorld, inverse[b]); for (let q = 0; q < 16; q++) B.elements[q] = B.elements[q] * w + B2.elements[q] * (1 - w); }
          M.fromBufferAttribute(A.position, k).applyMatrix4(B).toArray(P, i * 3); N.fromBufferAttribute(A.normal, k).transformDirection(B).toArray(Q, i * 3);
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        out[who] = { geo: g, from, wear: () => wear(g.attributes.color, from) }; out[who].wear();
      }
      out.hands = hand.map((H) => H.pos.clone()); fig = was; last = 0; for (const H of hand) H.hold = null;
      return out;
    },
    update(inVR) {
      const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      const gunner = !!(ctx.seats && ctx.seats.gunner);
      mesh.visible = inVR && mode !== 'off';
      if (!mesh.visible) { last = 0; return; }
      const range = ranges[mode]; all.setDrawRange(...range); for (const o of mesh.children) o.geometry.setDrawRange(...range);   // (an index keeps that order: shareCorners.js)
      const seat = CONFIG.seat; seatAt.set(seat.x, seat.y, seat.z); if (seat.q) seatInv.copy(seat.q).invert(); else seatInv.identity();
      mesh.position.copy(seatAt); mesh.quaternion.copy(seatInv).invert();
      // head, neck, chest
      toSeat(head.copy(camera.position).applyQuaternion(rig.quaternion).add(rig.position)); headQ.copy(seatInv).multiply(rig.quaternion).multiply(camera.quaternion);
      neck.set(0, -0.085, 0.1).applyQuaternion(headQ).add(head); neck.y += NECK.y + 0.085; neck.z += NECK.z - 0.1;   // (looking down moves the eyes, not the chest)
      hips.copy(HIPS); D.subVectors(neck, HIPS); const l = D.length(), l0 = HIPS.distanceTo(NECK); if (l > l0 * 1.18) hips.addScaledVector(D, 1 - l0 * 1.18 / l);   // (you stand up, or sit far out: the hips come along)
      D.normalize(); e.setFromQuaternion(headQ, 'YXZ'); chestQ.setFromUnitVectors(spine0, D).multiply(q.setFromAxisAngle(Y.set(0, 1, 0), clamp(e.y, -1.4, 1.4) * C.chestTurns));
      bones[PELVIS].matrixWorld.makeTranslation(hips.x, hips.y, hips.z); bones[CHEST].matrixWorld.compose(neck, chestQ, ONE);
      const roll = gunner ? 0 : ctx.cockpitHandles.pedals;
      for (let h = 0; h < 2; h++) { const s = h ? 1 : -1; setPedal(bones[FOOT[h]].matrixWorld, s, roll); bones[SHIN[h]].matrixWorld.makeTranslation(0, 0, -s * roll * PEDALS.push); setHand(h, dt); setArm(h); }
      last = now;
    },
  };
  ctx.body = api;
  return api;
}
