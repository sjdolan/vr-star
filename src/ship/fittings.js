// ---------------------------------------------------------------------------
// fittings.js - the things in a fighter's cockpit made for a pilot's body: the stick, the throttle, the seat and the pedals.
// Looks only: instruments.js moves the stick and throttle, cockpitDetail.js the pedals.
//
//   stickParts()    { base, grip, lit }   grip + lit turn about (0,0,0) = the gimbal
//   throttleParts() { base, baseLit, lever }   lever turns about (0,0,0) = the hinge
//   mountParts(which) { shell, lit }   what the stick ('stick') or throttle ('throttle') stands on: a bracket that grows out of the dash
//   seatParts(look) { shell, soft }       shell: bare geometry for the painted hull metal; look = SEAT_LOOKS key
//   handleParts() the ejection handle, on its own because it moves (eject.js); handleBoxParts() what it hangs from
//   dashTrimParts() the lower dash
//   pedalParts()    one pedal, hinged at (0,0,0)
// Everything but `shell` carries its colours in the corners, so each is one mesh. fittingMat() is the shared paint for them.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { uvBox } from './textures.js';

const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z);
const GRIP = 0x9298bc, DARK = 0x323648, METAL = 0xd2d9ee, RUBBER = 0x474b60, RED = 0xff3b30, AMBER = 0xffa52e, YELLOW = 0xf2c230, CYAN = 0x58d8ff;
// pad = cushions, pipe = the piping round them
export const SEAT_LOOKS = {
  classic: { pad: 0x3b3f4c, pipe: 0xff8c1a },
  talon: { pad: 0x35306e, pipe: 0xff3f8e },
  kestrel: { pad: 0x4c5090, pipe: 0xffb03a },
  bassdrop: { pad: 0x2b2558, pipe: 0xffd84a },
};

// A box with cut edges: 44 triangles (a rounded one has 108 or more, and an outline doubles that).
function cutBox(w, h, d, r) {
  const H = [w / 2, h / 2, d / 2], c = Math.min(r * 0.7, ...H.map((v) => v * 0.95)), pos = [], A = V(0, 0, 0), B = V(0, 0, 0);
  const pt = (s, ax) => V(...[0, 1, 2].map((k) => s[k] * (k === ax ? H[k] : H[k] - c)));   // the corner with signs s, on the face of axis ax
  const tri = (a, b, e) => { A.subVectors(b, a); B.subVectors(e, a); A.cross(B); if (A.dot(a) < 0) [b, e] = [e, b]; pos.push(...a.toArray(), ...b.toArray(), ...e.toArray()); };
  const quad = (a, b, e, f) => { tri(a, b, e); tri(a, e, f); };
  for (let ax = 0; ax < 3; ax++) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, S = (a, b, e) => { const s = [0, 0, 0]; s[ax] = a; s[u] = b; s[v] = e; return s; };
    for (const a of [-1, 1]) quad(pt(S(a, -1, -1), ax), pt(S(a, 1, -1), ax), pt(S(a, 1, 1), ax), pt(S(a, -1, 1), ax));
    for (const b of [-1, 1]) for (const e of [-1, 1]) quad(pt(S(-1, b, e), u), pt(S(1, b, e), u), pt(S(1, b, e), v), pt(S(-1, b, e), v));
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(...[0, 1, 2].map((k) => pt([x, y, z], k)));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
const padShape = (w, h, d, r) => { const m = Math.max(w, h, d); return m < 0.022 ? new THREE.BoxGeometry(w, h, d) : r >= 0.028 ? new RoundedBoxGeometry(w, h, d, 1, r) : cutBox(w, h, d, r); };

let shared = null;
export function fittingMat() { return shared || (shared = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x1c1d2a })); }

// ---- a small kit: parts are painted, placed and merged ----
function kit() {
  const list = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), one = V(1, 1, 1);
  const add = (geo, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.applyMatrix4(M.compose(V(x, y, z), Q.setFromEuler(new THREE.Euler(rx, ry, rz)), one)); list.push(g);
  };
  return {
    add,
    pad: (w, h, d, r, colour, ...at) => add(padShape(w, h, d, r), colour, ...at),
    cyl: (r0, r1, len, colour, ...at) => add(new THREE.CylinderGeometry(r0, r1, len, r1 < 0.012 ? 6 : r1 < 0.03 ? 9 : 14), colour, ...at),
    tube: (pts, r, colour, seg = 14) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), seg, r, 5, false), colour),
    done: () => mergeGeometries(list),
  };
}

// A hand grip: oval rings up a leaning centre line, with finger grooves on the front (-Z). rings = [y, half width, half depth, z of the centre]
function handGrip(rings, grooves) {
  const seg = 12, N = grooves ? 20 : 4, pos = [], idx = [], curve = [1, 2, 3].map((k) => new THREE.SplineCurve(rings.map((r, i) => new THREE.Vector2(i / (rings.length - 1), r[k]))));
  const ys = new THREE.SplineCurve(rings.map((r, i) => new THREE.Vector2(i / (rings.length - 1), r[0])));
  for (let i = 0; i <= N; i++) {
    const t = i / N, y = ys.getPoint(t).y, [w, d, cz] = curve.map((c) => c.getPoint(t).y);
    for (let j = 0; j < seg; j++) {
      const a = j / seg * 2 * PI, front = Math.max(0, -Math.sin(a)) ** 2;
      const g = grooves ? front * 0.0035 * Math.cos(t * grooves * 2 * PI) : 0;
      pos.push(Math.cos(a) * w, y, cz + Math.sin(a) * (d + g));
      if (i < N) { const p = i * seg + j, q = i * seg + (j + 1) % seg; idx.push(p, p + seg, q, q, p + seg, q + seg); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---- THE STICK: a fighter's side-grip on a sprung gimbal in a rubber boot ----
export function stickParts() {
  const B = kit(), G = kit(), L = kit();
  B.pad(0.17, 0.03, 0.17, 0.012, DARK, 0, -0.045, 0);
  B.cyl(0.066, 0.074, 0.026, METAL, 0, -0.022, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) B.cyl(0.007, 0.007, 0.008, METAL, x * 0.069, -0.028, z * 0.069);
  const boot = []; for (let i = 0; i <= 10; i++) boot.push(new THREE.Vector2(0.058 - i * 0.0042 + (i % 2 ? 0.006 : 0), -0.012 + i * 0.0075));   // bellows
  B.add(new THREE.LatheGeometry(boot, 14), RUBBER);
  B.add(new THREE.SphereGeometry(0.03, 10, 3, 0, 2 * PI, 0, 0.9), DARK, 0, 0.04, 0);   // the ball it turns on, filling the top of the boot: the shaft leaves through it at any angle
  // the moving part: y = 0 is the gimbal
  G.cyl(0.0095, 0.012, 0.08, METAL, 0, 0.03, 0);
  G.cyl(0.019, 0.016, 0.014, DARK, 0, 0.055, 0);
  G.pad(0.062, 0.012, 0.066, 0.006, DARK, -0.004, 0.066, 0.004, 0.12, 0, 0.06);                      // the shelf the hand rests on
  G.add(handGrip([[0.066, 0.019, 0.0225, 0.002], [0.09, 0.0205, 0.025, 0], [0.12, 0.022, 0.0265, -0.004], [0.15, 0.0195, 0.0235, -0.011], [0.176, 0.0185, 0.0225, -0.02]], 4), GRIP);
  for (const s of [-1, 1]) G.pad(0.004, 0.07, 0.026, 0.0018, DARK, s * 0.0205, 0.115, -0.002, 0.12, 0, 0);   // rubber side panels
  G.pad(0.052, 0.042, 0.06, 0.012, GRIP, 0, 0.196, -0.03, -0.42, 0, 0);                               // the head, tipped forward
  G.pad(0.044, 0.006, 0.044, 0.003, DARK, 0, 0.2165, -0.019, -0.42 + 0.75, 0, 0);                     // its thumb plate, facing the pilot
  // on the plate: a hat switch, two buttons
  G.cyl(0.0085, 0.0095, 0.008, METAL, -0.011, 0.2215, -0.022, 0.33, 0, 0); G.pad(0.017, 0.005, 0.0055, 0.002, DARK, -0.011, 0.2265, -0.0205, 0.33, 0, 0); G.pad(0.0055, 0.005, 0.017, 0.002, DARK, -0.011, 0.2265, -0.0205, 0.33, 0, 0);
  G.cyl(0.006, 0.006, 0.006, YELLOW, 0.012, 0.2155, -0.006, 0.33, 0, 0);
  // trigger in its guard
  G.pad(0.011, 0.034, 0.011, 0.004, RED, 0, 0.166, -0.05, 0.3, 0, 0);
  G.tube([[0, 0.182, -0.057], [0, 0.17, -0.069], [0, 0.148, -0.063], [0, 0.138, -0.041]], 0.0026, METAL, 12);
  G.pad(0.008, 0.016, 0.014, 0.003, RED, -0.024, 0.186, -0.022);                                        // side button under the thumb
  L.cyl(0.0085, 0.0085, 0.008, 0xffffff, 0.012, 0.2225, -0.026, 0.33, 0, 0);                              // the weapon button: lights up as you fire
  L.cyl(0.0215, 0.0215, 0.006, 0xffffff, 0, 0.051, 0);                                   // ...and so does the ring under the hand
  return { base: B.done(), grip: G.done(), lit: L.done() };
}

// ---- THE THROTTLE: a twin lever on a quadrant, with a split hand grip ----
export function throttleParts() {
  const B = kit(), S = kit(), G = kit(), L = kit(), z0 = 0.02;
  B.pad(0.104, 0.05, 0.3, 0.014, DARK, 0, -0.035, 0);
  B.pad(0.092, 0.012, 0.28, 0.005, GRIP, 0, -0.01, 0);
  // the quadrant: a ribbed half drum the levers ride over, between two metal cheeks
  B.cyl(0.056, 0.056, 0.056, RUBBER, 0, -0.012, z0, 0, 0, PI / 2);
  for (const s of [-1, 1]) B.cyl(0.066, 0.066, 0.009, METAL, s * 0.038, -0.012, z0, 0, 0, PI / 2);
  for (let k = 0; k < 9; k++) { const a = -1.15 + k * 0.29; B.pad(0.05, 0.004, 0.005, 0.0015, METAL, 0, -0.012 + Math.cos(a) * 0.057, z0 - Math.sin(a) * 0.057, -a, 0, 0); }
  // ahead: a trim wheel and two guarded switches; behind: a friction knob
  B.cyl(0.02, 0.02, 0.014, METAL, -0.026, -0.004, -0.105, 0, 0, PI / 2); for (let k = 0; k < 7; k++) { const a = -1.2 + k * 0.4; B.pad(0.015, 0.003, 0.003, 0.001, DARK, -0.026, -0.004 + Math.cos(a) * 0.0205, -0.105 + Math.sin(a) * 0.0205); }
  for (const x of [0.008, 0.03]) { B.pad(0.014, 0.006, 0.026, 0.002, RED, x, 0.0, -0.105); B.cyl(0.0032, 0.004, 0.022, METAL, x, 0.012, -0.105, 0.4, 0, 0); }
  B.cyl(0.018, 0.021, 0.014, GRIP, 0, 0.002, 0.118); B.pad(0.004, 0.004, 0.016, 0.001, AMBER, 0, 0.0105, 0.112);
  // the lit scale on both cheeks: idle at the back, full ahead
  for (const s of [-1, 1]) for (let k = 0; k < 7; k++) { const a = -0.3 + k * 0.17; S.add(new THREE.BoxGeometry(0.011, 0.0035, 0.0055), k === 6 ? RED : AMBER, s * 0.038, -0.012 + Math.cos(a) * 0.0665, z0 - Math.sin(a) * 0.0665, -a, 0, 0); }
  // the lever: two arms, a grip in two halves (one an engine), shaped for the palm
  for (const s of [-1, 1]) {
    G.pad(0.011, 0.125, 0.024, 0.004, METAL, s * 0.014, 0.08, 0); G.pad(0.012, 0.05, 0.014, 0.004, DARK, s * 0.014, 0.075, 0);
    const half = handGrip([[0, 0.016, 0.02, 0], [0.012, 0.021, 0.027, 0], [0.026, 0.0225, 0.029, 0], [0.04, 0.019, 0.025, 0]], 0);
    G.add(half, GRIP, s * 0.0015, 0.156, 0, 0, 0, -s * PI / 2);
    G.add(new THREE.SphereGeometry(0.0195, 14, 8).scale(0.45, 1, 1.28), GRIP, s * 0.0415, 0.156, 0);
    G.pad(0.028, 0.004, 0.03, 0.0018, DARK, s * 0.022, 0.1775, 0.002);                                    // rubber on top
  }
  G.cyl(0.0075, 0.0085, 0.008, METAL, 0.026, 0.166, 0.024, 1.0, 0, 0); G.cyl(0.0055, 0.0055, 0.006, RED, 0.008, 0.166, 0.0275, 1.0, 0, 0);   // thumb switches
  G.pad(0.012, 0.008, 0.012, 0.003, CYAN, -0.024, 0.166, 0.0265, 1.0, 0, 0);
  L.pad(0.02, 0.005, 0.008, 0.002, 0xffffff, 0.022, 0.181, -0.012); L.pad(0.02, 0.005, 0.008, 0.002, 0xffffff, -0.022, 0.181, -0.012);          // lit in boost
  return { base: B.done(), baseLit: S.done(), lever: G.done(), lit: L.done(), hinge: [0, -0.012, z0] };
}

// ---- THE MOUNTS: a faceted bracket out of the slope of the dash under each control, so neither hangs in the air ----
// In the same space as the control's base. shell: bare geometry for the dash's own paint (it is merged into the dash); lit: a light line round its lip.
// top: its flat top, just under the top of the control's base plate; w: half width; front: how far it reaches toward you; foot: where its underside meets the dash [y, z]
const MOUNTS = {
  stick: { top: -0.041, w: 0.105, front: 0.118, foot: [-0.195, 0.055] },
  throttle: { top: -0.034, w: 0.084, front: 0.178, foot: [-0.195, 0.055] },
};
export function mountParts(which) {
  const { top, w, front, foot: [fy, fz] } = MOUNTS[which], LIP = 0.034, CUT = 0.036, BACK = -0.3;   // BACK: well inside the dash
  const ring = (y, hw, z, cut) => [[-hw, BACK], [-hw, z - cut], [-hw + cut, z], [hw - cut, z], [hw, z - cut], [hw, BACK]].map(([x, zz]) => V(x, y, zz));
  const rows = [ring(top, w - 0.008, front - 0.008, CUT), ring(top - 0.008, w, front, CUT), ring(top - LIP, w, front, CUT), ring(fy, w * 0.72, fz, CUT * 0.5)], pts = [];
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < 5; i++) { const [a, b, c, d] = [rows[r][i], rows[r + 1][i], rows[r + 1][i + 1], rows[r][i + 1]]; pts.push(a, b, c, a, c, d); }
  for (let i = 1; i < 5; i++) { pts.push(rows[0][0], rows[0][i], rows[0][i + 1]); pts.push(rows[3][0], rows[3][i + 1], rows[3][i]); }
  const shell = new THREE.BufferGeometry().setFromPoints(pts); shell.computeVertexNormals();
  const L = kit(), edge = rows[1];
  for (let i = 0; i < 5; i++) {
    const a = edge[i], b = edge[i + 1], dx = b.x - a.x, dz = b.z - a.z;
    L.add(new THREE.BoxGeometry(Math.hypot(dx, dz), 0.005, 0.004), AMBER, (a.x + b.x) / 2, top - 0.022, (a.z + b.z) / 2, 0, Math.atan2(-dz, dx), 0);
  }
  return { shell, lit: L.done() };
}

// ---- THE SEAT: an ejection seat. A painted shell on rails, stitched cushions ----
export function seatParts(look = 'classic', free = false) {   // free: a chair on its own post (bridges, turrets): no rails, legs or hose
  const C = SEAT_LOOKS[look] || SEAT_LOOKS.classic, K = kit(), shell = [];
  const plate = (x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => {
    const g = uvBox(new THREE.BoxGeometry(w, h, d), w, h, d).toNonIndexed(); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); shell.push(g);
  };
  const LEAN = 0.1;   // the back tips away a little
  const zb = (y) => 0.5 + (y + 0.62) * LEAN * 0.55;   // the front of the back shell at height y
  // the shell: pan, side guards that rise to the hips, a back that narrows to the head box
  plate(0, -0.79, 0.24, 0.54, 0.05, 0.6); plate(0, -0.765, -0.05, 0.46, 0.05, 0.06, 0.5);
  const back = new THREE.Shape(); [[-0.27, -0.8], [-0.29, -0.2], [-0.25, 0.02], [-0.16, 0.1], [-0.16, 0.34], [-0.11, 0.39], [0.11, 0.39], [0.16, 0.34], [0.16, 0.1], [0.25, 0.02], [0.29, -0.2], [0.27, -0.8]].forEach(([x, y], i) => back[i ? 'lineTo' : 'moveTo'](x, y));
  const bg = new THREE.ExtrudeGeometry(back, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 });
  { const uv = bg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.5, uv.getY(i) / 0.5); }
  bg.applyMatrix4(new THREE.Matrix4().makeRotationX(LEAN * 0.55).setPosition(0, 0, 0.555)); shell.push(bg);
  for (const s of [-1, 1]) {
    const side = new THREE.Shape(); [[-0.52, -0.8], [0.03, -0.8], [0.06, -0.7], [-0.12, -0.64], [-0.36, -0.58], [-0.48, -0.4], [-0.56, -0.36]].forEach(([x, y], i) => side[i ? 'lineTo' : 'moveTo'](x, y));   // x = -z
    const g = new THREE.ExtrudeGeometry(side, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 1 });
    { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.4, uv.getY(i) / 0.4); }
    g.rotateY(PI / 2).translate(s * 0.29 - 0.011, 0, 0); shell.push(g);
    K.tube([[s * 0.29, -0.352, 0.55], [s * 0.29, -0.4, 0.475], [s * 0.29, -0.572, 0.36], [s * 0.29, -0.632, 0.12], [s * 0.29, -0.69, -0.055]], 0.009, C.pipe);   // piping along its edge
    if (free) continue;
    // the rails it would leave on, bolted to the bulkhead, and the feet
    K.pad(0.035, 1.5, 0.04, 0.008, METAL, s * 0.2, -0.33, 0.68, LEAN * 0.55); for (let k = 0; k < 6; k++) K.pad(0.06, 0.03, 0.05, 0.006, DARK, s * 0.2, -0.95 + k * 0.25, 0.66 + k * 0.014);
    plate(s * 0.17, -0.95, 0.26, 0.05, 0.28, 0.42); K.pad(0.08, 0.03, 0.56, 0.008, METAL, s * 0.17, -1.07, 0.26);
    K.cyl(0.016, 0.016, 0.3, METAL, s * 0.09, -0.93, 0.1, 0.5); K.cyl(0.024, 0.024, 0.16, DARK, s * 0.09, -0.96, 0.085, 0.5);                                    // dampers
  }
  // cushions: two thigh pads with a gap for the handle, a seat pad, bolsters
  for (const s of [-1, 1]) {
    K.pad(0.2, 0.085, 0.3, 0.036, C.pad, s * 0.113, -0.735, 0.105, -0.1); K.pad(0.05, 0.1, 0.46, 0.022, C.pad, s * 0.245, -0.715, 0.22, -0.05);
    K.pad(0.075, 0.42, 0.1, 0.032, C.pad, s * 0.222, -0.4, zb(-0.4) + 0.005, LEAN * 0.55, -s * 0.45);                                                            // back bolsters
    K.pad(0.07, 0.17, 0.09, 0.028, C.pad, s * 0.185, -0.075, zb(-0.075) + 0.01, LEAN * 0.55, -s * 0.35, s * 0.3);                                                 // shoulders
    K.pad(0.05, 0.19, 0.11, 0.02, C.pad, s * 0.135, 0.235, zb(0.235) - 0.005, LEAN * 0.55, -s * 0.4);                                                            // beside the head
  }
  K.pad(0.4, 0.08, 0.24, 0.034, C.pad, 0, -0.738, 0.37, 0.04);
  for (let k = 0; k < 5; k++) K.pad(0.35 - (k > 3 ? 0.05 : 0), 0.108, 0.07, 0.03, C.pad, 0, -0.62 + k * 0.113, zb(-0.62 + k * 0.113), LEAN * 0.55);              // ribbed back
  K.pad(0.2, 0.17, 0.075, 0.032, C.pad, 0, 0.235, zb(0.235), LEAN * 0.55); K.tube([[-0.085, 0.165, zb(0.165) - 0.037], [0, 0.158, zb(0.158) - 0.042], [0.085, 0.165, zb(0.165) - 0.037]], 0.005, C.pipe, 8);
  for (const s of [-1, 1]) K.tube([[s * 0.113 - 0.075, -0.695, -0.035], [s * 0.113, -0.69, -0.044], [s * 0.113 + 0.075, -0.695, -0.035]], 0.005, C.pipe, 8);
  if (free) return { shell, soft: K.done() };
  // the oxygen hose and radio lead, from the seat to the right wall
  { const P = [[0.3, -0.5, 0.5], [0.37, -0.64, 0.4], [0.5, -0.72, 0.32], [0.66, -0.66, 0.42], [0.86, -0.62, 0.5]]; K.tube(P, 0.017, 0x4a4e60, 18);
    const c = new THREE.CatmullRomCurve3(P.map((p) => V(...p))); for (let k = 1; k < 12; k++) { const p = c.getPoint(k / 12), t = c.getTangent(k / 12), g = new THREE.CylinderGeometry(0.0215, 0.0215, 0.007, 7, 1, true).rotateX(PI / 2); g.applyMatrix4(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), t), V(1, 1, 1))); K.add(g, DARK); }
    K.pad(0.05, 0.06, 0.05, 0.01, METAL, 0.3, -0.49, 0.5); }
  return { shell, soft: K.done() };
}

// ---- THE EJECTION HANDLE: a striped loop that hangs over your head, in every seat (eject.js moves it) ----
// Overhead, because a real chair hides whatever sits at seat height (Stephen, 28 Dec). The bottom of the loop is (0,0,0), at HANDLE_AT seen from your head.
export const HANDLE_AT = V(0, 0.35, -0.36);
const LOOP = 0.085, BOX = 0.036;   // how tall the loop is, and the box it hangs from
export const HANDLE_TOP = LOOP + BOX;   // the top of that box, above HANDLE_AT: from there a post goes up to the roof
export function handleParts() {
  const K = kit(), n = 11;
  const c = new THREE.CatmullRomCurve3([[-0.05, LOOP, 0], [-0.075, 0.042, 0], [-0.045, 0.004, 0], [0, 0, 0], [0.045, 0.004, 0], [0.075, 0.042, 0], [0.05, LOOP, 0]].map((p) => V(...p)));
  for (let k = 0; k < n; k++) {
    const a = c.getPointAt(k / n), b = c.getPointAt((k + 1) / n), g = new THREE.CylinderGeometry(0.0125, 0.0125, a.distanceTo(b) * 1.1, 7);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), V(1, 1, 1))); K.add(g, k % 2 ? 0xffb014 : 0x16141e);
  }
  return K.done();
}
export function handleBoxParts() {   // the box, seen from where the handle hangs: red, with a dark slot the loop comes out of
  const K = kit(), y = LOOP + BOX / 2;
  K.pad(0.17, BOX, 0.075, 0.01, 0xa81f26, 0, y, 0); K.pad(0.136, 0.006, 0.04, 0.002, 0x16141e, 0, LOOP, 0);
  for (const s of [-1, 1]) K.cyl(0.006, 0.006, 0.006, METAL, s * 0.075, LOOP - 0.001, 0);
  return K.done();
}

// ---- THE GUN YOKE: a turret gunner's two hand grips on a column, round a hooded display ----
export function yokeParts() {
  const K = kit();
  K.pad(0.2, 0.03, 0.2, 0.01, DARK, 0, -0.8, -0.42); K.cyl(0.032, 0.045, 0.4, METAL, 0, -0.62, -0.42); K.cyl(0.05, 0.05, 0.05, DARK, 0, -0.43, -0.42);
  K.pad(0.4, 0.05, 0.06, 0.014, GRIP, 0, -0.405, -0.42);
  for (const s of [-1, 1]) {
    K.pad(0.05, 0.06, 0.07, 0.012, METAL, s * 0.215, -0.395, -0.42);
    K.add(handGrip([[-0.38, 0.019, 0.023, 0.004], [-0.345, 0.021, 0.026, 0], [-0.31, 0.0215, 0.026, -0.004], [-0.27, 0.0185, 0.0225, -0.012]], 4), GRIP, s * 0.24, 0, -0.42);
    K.pad(0.05, 0.036, 0.056, 0.011, GRIP, s * 0.24, -0.252, -0.44, -0.3); K.pad(0.034, 0.006, 0.034, 0.002, DARK, s * 0.24, -0.234, -0.432, 0.2);
    K.cyl(0.008, 0.009, 0.01, RED, s * 0.24, -0.229, -0.432, 0.2); K.pad(0.011, 0.034, 0.011, 0.004, RED, s * 0.24, -0.285, -0.462, 0.3);
    K.pad(0.014, 0.21, 0.09, 0.005, DARK, s * 0.155, -0.27, -0.435, -0.35);
  }
  K.pad(0.31, 0.21, 0.035, 0.012, DARK, 0, -0.277, -0.452, -0.35); K.pad(0.32, 0.014, 0.1, 0.005, DARK, 0, -0.172, -0.445, -0.35);
  return K.done();
}

// ---- TRIM for the lower dash (cockpit space): an air vent and two knobs under the lit tiles, knee pads either side of the pedals ----
export function dashTrimParts() {
  const K = kit(), a = 0.547;
  K.pad(0.24, 0.014, 0.075, 0.006, DARK, 0, -0.607, -0.505, a);
  for (let k = 0; k < 5; k++) { const u = (k - 2) * 0.0125; K.pad(0.2, 0.008, 0.005, 0.002, METAL, 0, -0.607 + u * Math.sin(a) + 0.009 * Math.cos(a), -0.505 - u * Math.cos(a) + 0.009 * Math.sin(a), a); }
  for (const s of [-1, 1]) {
    K.cyl(0.018, 0.021, 0.02, GRIP, s * 0.142, -0.6, -0.505, a); K.pad(0.004, 0.004, 0.018, 0.0015, AMBER, s * 0.142, -0.588, -0.518, a);
    K.pad(0.3, 0.24, 0.05, 0.02, RUBBER, s * 0.4, -0.82, -0.44); for (const y of [-0.77, -0.82, -0.87]) K.pad(0.26, 0.012, 0.012, 0.004, DARK, s * 0.4, y, -0.413);
  }
  return K.done();
}

// ---- A RUDDER PEDAL: a ribbed plate with a toe bar and a heel cup on a forked arm. Hinged at (0,0,0) ----
// They do the roll: roll right = the right one goes ahead and the left one comes back. PEDAL.at: the right one at rest; setPedal(out, side, roll) puts a matrix where it is now.
export const PEDAL = { at: V(0.15, -0.9, -0.275), tilt: 0.5, push: 0.04, turn: 0.2 };   // (push: metres; turn: how far it tips, radians. The toe bar stays just clear of the dash)
export function setPedal(out, side, roll) { const k = side * roll; return out.makeRotationX(PEDAL.tilt - k * PEDAL.turn).setPosition(side * PEDAL.at.x, PEDAL.at.y, PEDAL.at.z - k * PEDAL.push); }
export function pedalParts() {
  const K = kit();
  K.pad(0.115, 0.014, 0.17, 0.006, GRIP, 0, 0, -0.05);
  for (let k = 0; k < 5; k++) K.pad(0.092, 0.008, 0.012, 0.003, DARK, 0, 0.01, -0.105 + k * 0.027);
  K.pad(0.125, 0.034, 0.018, 0.007, METAL, 0, 0.014, -0.135); K.pad(0.125, 0.022, 0.014, 0.006, METAL, 0, 0.008, 0.033);
  for (const s of [-1, 1]) { K.pad(0.01, 0.034, 0.15, 0.004, METAL, s * 0.061, 0.01, -0.052); K.cyl(0.0085, 0.0085, 0.27, METAL, s * 0.036, -0.12, 0.04, 0.4); }
  K.cyl(0.014, 0.014, 0.1, DARK, 0, -0.012, -0.02, 0, 0, PI / 2);
  return K.done();
}
