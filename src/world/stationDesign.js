// ---------------------------------------------------------------------------
// stationDesign.js - the big space station: the centre piece of the arena (inspired by CQC-style arenas).
//
//   A hollow cube HUB (a cavern you can fly around in, with four support columns) with an 80 m opening
//   in each of its six faces. Out of every opening runs a 280 m square TUNNEL (80 m inside, so fighters fit easily),
//   ending in a collar. The tunnels line up in pairs, so you can fly 800 m straight through the station.
//   Substructures: a big ring round the equator on spokes, four open docking bays on the ring, an octahedron of
//   long braces joining the tunnel ends (cover and gaps), and solar fins.
//   Lit strips (cyan / orange / white) run along the tunnels and round the openings (look only, no collision).
// Every box except the lit strips is both what you see and what you can hit (see hulks.js).
// Two boxes must never share a surface (it flickers), and long pieces must not run through each other (nothing marks where one ends, and it
// looks like a mistake): let them pass clear of each other, or end in something. scripts/test-crossings.mjs checks it.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { part, moveGroup } from './hulkDesigns.js';

// A lit strip: drawn unlit and bright, never collides. c: 0 cyan, 1 orange, 2 white.
const glow = (x, y, z, w, h, d, c = 0, rx = 0, ry = 0, rz = 0) => ({ ...part(x, y, z, w, h, d, 0, rx, ry, rz), glow: c + 1 });
// One side of a ring of n, R from the middle: its ends (along x) are cut at an angle, so that it meets the next one cleanly. out = the part's own
// axis that points away from the middle: 'y', 'z' or '-z'. (What you can hit stays a plain box.) gap = metres left off each end.
const mitred = (p, R, n, out, gap = 0) => ({ ...p, w: 2 * (R * Math.tan(Math.PI / n) - gap), miter: { t: Math.tan(Math.PI / n), out } });

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _z = new THREE.Vector3(0, 0, 1);
// A long thin box from point a to point b.
function beam(a, b, t, tone = 1) {
  const d = b.clone().sub(a), len = d.length(), c = a.clone().add(b).multiplyScalar(0.5);
  _q.setFromUnitVectors(_z, d.normalize()); _e.setFromQuaternion(_q);
  return part(c.x, c.y, c.z, t, t, len, tone, _e.x, _e.y, _e.z);
}

// A square tunnel along z, centred on the origin: four walls plus lit strips.
function tunnelZ(len, outer, wall) {
  const P = [], inner = outer - 2 * wall, c = (outer - wall) / 2, ih = inner / 2 - 0.3;
  P.push(part(0, c, 0, outer, wall, len, 0), part(0, -c, 0, outer, wall, len, 1), part(-c, 0, 0, wall, inner, len, 0), part(c, 0, 0, wall, inner, len, 1));
  for (const s of [-1, 1]) {
    P.push(glow(s * inner * 0.3, ih, 0, 1.2, 0.5, len - 8, 0));    // ceiling strips
    P.push(glow(s * inner * 0.3, -ih, 0, 1.2, 0.5, len - 8, 1));   // floor strips
    P.push(glow(s * ih, 0, 0, 0.5, 1.2, len - 8, 2));              // wall strips
  }
  for (let z = -len / 2 + 24; z < len / 2 - 12; z += 44) {         // light rings round the tunnel
    P.push(glow(0, ih, z, inner * 0.8, 0.5, 1.2, 0), glow(0, -ih, z, inner * 0.8, 0.5, 1.2, 0));
    P.push(glow(ih, 0, z, 0.5, inner * 0.8, 1.2, 0), glow(-ih, 0, z, 0.5, inner * 0.8, 1.2, 0));
  }
  return P;
}

export function station() {
  const HUB = 240, WALL = 30, OPEN = 80, TL = 280, TO = 120, TW = 20, half = HUB / 2, ob = OPEN / 2;
  const G = []; // one arm along +z: lit opening + tunnel + collar
  // The hub's face round that opening, W wide and H high: the faces fit inside one another at the edges of the cube, so no two share a surface.
  const zf = half - WALL / 2, face = (W, H) => { const w = W / 2 - ob, h = H / 2 - ob; return [part(0, ob + h / 2, zf, W, h, WALL, 0), part(0, -ob - h / 2, zf, W, h, WALL, 1), part(-ob - w / 2, 0, zf, w, OPEN, WALL, 0), part(ob + w / 2, 0, zf, w, OPEN, WALL, 1)]; };
  const zi = half - WALL - 0.3;                                                                                                                               // lit edge of the opening, inside the hub
  G.push(glow(0, ob - 0.6, zi, OPEN, 1, 0.6, 0), glow(0, -ob + 0.6, zi, OPEN, 1, 0.6, 0), glow(ob - 0.6, 0, zi, 1, OPEN - 2, 0.6, 0), glow(-ob + 0.6, 0, zi, 1, OPEN - 2, 0.6, 0));
  const COLLAR = 26, tl = TL - COLLAR / 2, zc = half + tl / 2;                                                                                                 // (the tunnel stops where the collar begins)
  for (const p of tunnelZ(tl, TO, TW)) G.push({ ...p, z: p.z + zc });
  const ze = half + TL;                                                                                                                                       // the collar at the far end
  const CO = 170, CW = (CO - OPEN) / 2, cm = (CO - CW) / 2;
  G.push(part(0, cm, ze, CO, CW, COLLAR, 3), part(0, -cm, ze, CO, CW, COLLAR, 1), part(-cm, 0, ze, CW, OPEN, COLLAR, 3), part(cm, 0, ze, CW, OPEN, COLLAR, 1));
  G.push(glow(0, ob + 1, ze + 13.3, OPEN + 6, 3, 0.6, 0), glow(0, -ob - 1, ze + 13.3, OPEN + 6, 3, 0.6, 0), glow(ob + 1, 0, ze + 13.3, 3, OPEN + 6, 0.6, 0), glow(-ob - 1, 0, ze + 13.3, 3, OPEN + 6, 0.6, 0));

  const P = [];
  const H = Math.PI / 2;
  const IN = HUB - 2 * WALL;
  for (const [o, w, h] of [[{}, HUB, HUB], [{ yaw: Math.PI }, HUB, HUB], [{ yaw: H }, IN, HUB], [{ yaw: -H }, IN, HUB], [{ pitch: -H }, IN, IN], [{ pitch: H }, IN, IN]]) P.push(...moveGroup([...face(w, h), ...G], o));

  // Hub interior: four columns round the middle, so the cavern has cover but the six axes stay open.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P.push(part(sx * 78, 0, sz * 78, 24, 170, 24, 1));                 // in the corners, flush with the walls: no narrow gaps to get stuck in
    P.push(glow(sx * 78 - sx * 12.2, 0, sz * 78, 0.5, 150, 3, 2));
  }

  // Ring round the equator (16 segments, wider than the tunnels' ends), on four diagonal spokes.
  const R = 480, n = 16, tang = 2 * R * Math.tan(Math.PI / n);
  for (let k = 0; k < n; k++) {
    if (k % 4 === 0) continue; // the ring is open in front of each tunnel mouth
    const a = (k / n) * Math.PI * 2;
    P.push(mitred(part(R * Math.cos(a), 0, R * Math.sin(a), tang, 44, 18, k % 2 ? 0 : 3, 0, -(a + H), 0), R, n, '-z'));
    P.push(glow(R * Math.cos(a) * 0.985, 23, R * Math.sin(a) * 0.985, tang * 0.9, 0.8, 1, k % 2 ? 1 : 0, 0, -(a + H), 0));
  }
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * H;
    P.push(beam(new THREE.Vector3(Math.cos(a) * 160, 0, Math.sin(a) * 160), new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R), 14, 1));
  }
  // Four open docking bays on the ring: floor, back wall and two side walls, open towards the front and the top.
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * H, out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const ry = H - a; // turns a box's own z axis to point outwards
    const mk = (r, s, y, w, h, d, tone) => { const v = out.clone().multiplyScalar(r).addScaledVector(side, s).setY(y); return part(v.x, v.y, v.z, w, h, d, tone, 0, ry, 0); };
    P.push(mk(R + 70.5, 0, -22, 94, 8, 131, 0), mk(R + 140, 0, 0, 110, 52, 8, 1));     // floor (between the walls), back wall
    P.push(mk(R + 70.5, -51, 0, 8, 52, 131, 3), mk(R + 70.5, 51, 0, 8, 52, 131, 3));   // side walls
    const v = out.clone().multiplyScalar(R + 135).setY(-17);
    P.push(glow(v.x, v.y, v.z, 92, 0.8, 1, 1, 0, ry));
  }
  // Long braces joining the tunnel ends (an octahedron of beams) - gaps to dive through, lots of cover.
  const E = 433, ends = [[E, 0, 0], [-E, 0, 0], [0, E, 0], [0, -E, 0], [0, 0, E], [0, 0, -E]].map((v) => new THREE.Vector3(...v));
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
    if (ends[i].dot(ends[j]) !== 0) continue; // only neighbouring ends (not opposite ones)
    const u = ends[i].clone().normalize(), v = ends[j].clone().normalize(), up = u.y || v.y ? 0 : 32;    // (the four that lie flat pass over the ring's spokes)
    const at = (p, q, out, along) => p.clone().multiplyScalar(along).addScaledVector(q, out).setY((p.y * along + q.y * out) + up);
    P.push(beam(at(u, v, 54, 358.4), at(v, u, 54, 358.4), 10, (i + j) % 2 ? 1 : 2));                    // from inside the wall of one tunnel to inside the wall of the next...
    for (const [p, q] of [[u, v], [v, u]]) {                                                             // ...with a mounting plate where it goes in
      const c = at(p, q, TO / 2 + 2, 350), size = (k) => (Math.abs(q[k]) > 0.5 ? 4 : Math.abs(p[k]) > 0.5 ? 32 : 24);
      P.push({ ...part(c.x, c.y, c.z, size('x'), size('y'), size('z'), 3), bare: true, socket: true });
    }
  }
  // Solar fins on the lower tunnel, below the braces' feet.
  P.push(part(114, -374, 0, 140, 3, 70, 3, 0, 0, 0.25), part(-114, -374, 0, 140, 3, 70, 3, 0, 0, -0.25));
  return { parts: P, scale: [1, 1], greeb: 420, perPart: 7 };
}

// ---------------------------------------------------------------------------
// The ICE GIANT map's station: a huge rotating-habitat DRUM (300 m across, 560 m long), no tunnels.
// A smooth pale drum with raised bands and rows of lit windows, closed end caps, a docking spine out of the
// front with a ring and a solar-panel cross-arm, a reactor block at the back and four big radiator fins.
// The drum's collision is a ring of hidden flat slabs (and four crossed boxes per cap), so it is solid all round.
// ---------------------------------------------------------------------------
export function drumStation() {
  const P = [], R = 150, L = 560, hz = L / 2, n = 16, H = Math.PI / 2;
  const hidden = (x, y, z, w, h, d, rz = 0) => ({ ...part(x, y, z, w, h, d, 0, 0, 0, rz), hidden: true });
  const drum = (z, r, len, tone, seg = 48) => ({ ...part(0, 0, z, r * 2, r * 2, len, tone), drum: seg });
  P.push(drum(0, R, L, 3));                                                   // the hull
  for (let k = 0; k < n; k++) {                                               // its collision: 16 slabs round the inside of the skin
    const a = (k / n) * Math.PI * 2;
    P.push(hidden((R - 10) * Math.cos(a), (R - 10) * Math.sin(a), 0, 2 * R * Math.tan(Math.PI / n) * 1.06, 20, L, a - H));
  }
  for (const z of [-hz + 30, -hz / 2 + 10, 0, hz / 2 - 10, hz - 30]) P.push(drum(z, R + 3, 12, 1));   // raised bands
  // Rows of lit windows between the bands (warm white / orange), short dashes all the way round.
  for (const zc of [-hz / 2 - 60, -70, 70, hz / 2 + 60]) {
    for (let k = 0; k < 28; k++) {
      if ((k * 7 + zc) % 5 === 0) continue;
      const a = (k / 28) * Math.PI * 2, x = (R + 0.5) * Math.cos(a), y = (R + 0.5) * Math.sin(a);
      for (const dz of [-22, 0, 22]) P.push(glow(x, y, zc + dz, 7, 0.6, 14, (k + dz) % 3 === 0 ? 1 : 2, 0, 0, a - H));
    }
  }
  // End caps (visual drums) with crossed collision boxes that cover the whole disc.
  for (const s of [-1, 1]) {
    const zc = s * (hz + 12);
    P.push(drum(zc, R + 10, 24, 1));
    for (const rz of [0, Math.PI / 4, H, 3 * Math.PI / 4]) P.push(hidden(0, 0, zc, (R + 10) * 1.9, (R + 10) * 0.8, 24, rz));
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; P.push(glow((R + 2) * Math.cos(a), (R + 2) * Math.sin(a), zc + s * 12.4, 10, 10, 0.6, 0)); }   // cap marker lights
  }
  // Docking spine out of the front, with a ring at its end and a cross-arm of solar panels.
  const fz = -(hz + 24);
  P.push(part(0, 0, fz - 110, 46, 46, 220, 0));
  P.push(drum(fz - 220, 80, 16, 1, 32), part(0, 0, fz - 222, 60, 60, 24, 0));
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; P.push(glow(83 * Math.cos(a), 83 * Math.sin(a), fz - 220, 6, 6, 8, 0)); }
  P.push(glow(0, 23.4, fz - 110, 3, 0.5, 200, 0), glow(0, -23.4, fz - 110, 3, 0.5, 200, 1));
  P.push(part(0, 0, fz - 120, 720, 8, 8, 1));                                 // cross-arm
  for (const sx of [-1, 1]) for (const x of [150, 280]) P.push(part(sx * x, 0, fz - 120, 110, 3, 70, 1, 0.12 * sx, 0, 0));   // solar panels (dark blue-grey)
  // Reactor block at the back, four nozzles.
  const bz = hz + 24;
  P.push(part(0, 0, bz + 45, 120, 120, 90, 1));
  for (const [x, y] of [[-30, -30], [30, -30], [-30, 30], [30, 30]]) P.push(part(x, y, bz + 105, 26, 26, 30, 2, 0, 0, 0, true));
  // Four radiator fins along the back half of the drum (big flat cover to fight round).
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * H;
    P.push(part((R + 88) * Math.cos(a), (R + 88) * Math.sin(a), hz / 2 - 20, 6, 170, 230, k % 2 ? 0 : 3, 0, 0, a - H));
    P.push(glow((R + 174) * Math.cos(a), (R + 174) * Math.sin(a), hz / 2 - 20, 8, 1.2, 226, 1, 0, 0, a - H));
  }
  return { parts: P, scale: [1, 1], greeb: 260, perPart: 8, hollow: false };
}

// --- The centre pieces of the megastructure maps ---
const ringOf = (n, f) => { for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; f(a, Math.cos(a), Math.sin(a), k); } };

// TOPOPOLIS: the hub ring round the tube's axis (z): an 18-sided ring you can fly through, an inner ring, six spokes and four masts.
export function hubRing() {
  const P = [], R = 330, n = 18, side = 2 * R * Math.tan(Math.PI / n);
  const turned = (x, y, z, w, h, d, c, rz) => ({ ...part(x, y, z, w, h, d, 0, 0, 0, rz), glow: c + 1 });
  ringOf(n, (a, c, s, k) => {
    P.push(mitred(part(R * c, R * s, 0, side, 44, 120, k % 3 ? 0 : 3, 0, 0, a - Math.PI / 2), R, n, 'y'));
    for (const z of [-40, 40]) P.push(turned((R - 22.4) * c, (R - 22.4) * s, z, side * 0.9, 0.6, 3, 0, a - Math.PI / 2));
    if (k % 3 === 0) P.push(turned((R + 22.6) * c, (R + 22.6) * s, 0, 30, 0.6, 70, 1, a - Math.PI / 2));
  });
  ringOf(8, (a, c, s) => P.push(mitred(part(110 * c, 110 * s, 0, 96, 20, 50, 1, 0, 0, a - Math.PI / 2), 110, 8, 'y')));
  ringOf(6, (a, c, s) => P.push(part(214 * c, 214 * s, 0, 190, 14, 20, 2, 0, 0, a), turned(214 * c, 214 * s, 10.4, 170, 2, 0.6, 2, a)));   // spokes, along their own x
  ringOf(4, (a, c, s) => P.push(part((R + 82) * Math.cos(a + 0.4), (R + 82) * Math.sin(a + 0.4), 0, 124, 16, 16, 1, 0, 0, a + 0.4)));
  return { parts: P, scale: [1, 1], greeb: 240, perPart: 8, hollow: false };
}

// RING WORLD: a spaceport: a tall mast with three docking rings round it and landing arms.
export function spaceport() {
  const P = [part(0, 0, 0, 44, 760, 44, 0), part(0, 395, 0, 12, 90, 12, 1), part(0, -395, 0, 90, 60, 90, 1)];
  for (const s of [-1, 1]) P.push(glow(s * 22.4, 0, 0, 0.6, 700, 3, 0), glow(0, 0, s * 22.4, 3, 700, 0.6, 1));
  [[-190, 210, 12], [60, 150, 10], [260, 100, 8]].forEach(([y, R, n], j) => {
    const side = 2 * R * Math.tan(Math.PI / n);
    ringOf(n, (a, c, s, k) => {
      const ry = Math.PI / 2 - a;
      P.push(mitred(part(R * c, y, R * s, side, 26, 30, k % 2 ? 0 : 3, 0, ry, 0), R, n, 'z'), { ...part((R + 15.4) * c, y, (R + 15.4) * s, side * 0.8, 3, 0.6, 0, 0, ry, 0), glow: 1 + (j % 2) });
    });
    ringOf(4, (a, c, s) => P.push(part((R / 2 + 5) * c, y, (R / 2 + 5) * s, R - 34, 9, 12, 2, 0, -a, 0)));
  });
  for (const s of [-1, 1]) P.push(part(s * 270, -190, 0, 100, 6, 70, 1), glow(s * 270, -186.8, 0, 80, 0.5, 3, 2), glow(s * 270, -186.8, 0, 3, 0.5, 50, 2));
  return { parts: P, scale: [1, 1], greeb: 240, perPart: 8, hollow: false };
}

// DYSON SPHERE: a hexagonal frame waiting for its panel, one third plated; you can fly through the open part.
export function panelFrame() {
  const P = [], V3 = (x, y, z) => new THREE.Vector3(x, y, z), R = 480, at = (k, r = R, z = 0) => V3(r * Math.cos(k * Math.PI / 3), r * Math.sin(k * Math.PI / 3), z);
  for (let k = 0; k < 6; k++) {
    for (const z of [-34, 34]) P.push(beam(at(k, R, z), at(k + 1, R, z), 20, z > 0 ? 0 : 1));
    for (let j = 0; j < 5; j++) { const a = at(k).lerp(at(k + 1), (j + 0.5) / 5); P.push(beam(a.clone().setZ(-34), a.clone().setZ(34), 9, 2)); }
    P.push(part(at(k).x, at(k).y, 0, 64, 64, 110, 3, 0, 0, k * Math.PI / 3));                        // corner blocks
    const m = at(k).lerp(at(k + 1), 0.5); m.multiplyScalar(1 - 11 / m.length()); P.push({ ...part(m.x, m.y, 34, 380, 1, 3, 0, 0, 0, (k + 0.5) * Math.PI / 3 - Math.PI / 2), glow: 2 });
  }
  P.push(part(0, 0, 0, 56, 56, 34, 3, 0, 0, 0, true));                                                  // the hub in the middle...
  for (let k = 0; k < 6; k++) P.push(beam(at(k, 16), at(k), 16, 1));                                    // ...the girders from it to the corners
  ringOf(6, (a, c, s) => P.push({ ...mitred(part(60 * c, 60 * s, 0, 70, 24, 40, 0, 0, 0, a - Math.PI / 2), 60, 6, 'y'), socket: true }));
  for (const k of [0, 1]) for (let i = 0; i < 4; i++) {                                                 // two of the six triangles already plated, in strips
    const m = at(k, 150 + i * 88).lerp(at(k + 1, 150 + i * 88), 0.5);
    P.push(mitred(part(m.x, m.y, 0, 1, 72, 8, i % 2 ? 1 : 0, 0, 0, (k + 0.5) * Math.PI / 3 - Math.PI / 2), m.length(), 6, 'y', 10.5));   // (cut to fit between the girders)
  }
  return { parts: P, scale: [1, 1], greeb: 240, perPart: 8, hollow: false };
}
