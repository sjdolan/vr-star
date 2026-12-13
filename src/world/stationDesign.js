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
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { part, moveGroup } from './hulkDesigns.js';

// A lit strip: drawn unlit and bright, never collides. c: 0 cyan, 1 orange, 2 white.
const glow = (x, y, z, w, h, d, c = 0) => ({ ...part(x, y, z, w, h, d, 0), glow: c + 1 });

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
  const G = []; // one arm along +z: hub face frame + tunnel + collar
  const mid = (half + ob) / 2, sl = half - ob, zf = half - WALL / 2;
  G.push(part(0, mid, zf, HUB, sl, WALL, 0), part(0, -mid, zf, HUB, sl, WALL, 1), part(-mid, 0, zf, sl, OPEN, WALL, 0), part(mid, 0, zf, sl, OPEN, WALL, 1)); // frame round the opening
  const zi = half - WALL - 0.3;                                                                                                                               // lit edge of the opening, inside the hub
  G.push(glow(0, ob - 0.6, zi, OPEN, 1, 0.6, 0), glow(0, -ob + 0.6, zi, OPEN, 1, 0.6, 0), glow(ob - 0.6, 0, zi, 1, OPEN - 2, 0.6, 0), glow(-ob + 0.6, 0, zi, 1, OPEN - 2, 0.6, 0));
  const zc = half + TL / 2;
  for (const p of tunnelZ(TL, TO, TW)) G.push({ ...p, z: p.z + zc });
  const ze = half + TL;                                                                                                                                       // the collar at the far end
  const CO = 170, CW = (CO - OPEN) / 2, cm = (CO - CW) / 2;
  G.push(part(0, cm, ze, CO, CW, 26, 3), part(0, -cm, ze, CO, CW, 26, 1), part(-cm, 0, ze, CW, OPEN, 26, 3), part(cm, 0, ze, CW, OPEN, 26, 1));
  G.push(glow(0, ob + 1, ze + 13.3, OPEN + 6, 3, 0.6, 0), glow(0, -ob - 1, ze + 13.3, OPEN + 6, 3, 0.6, 0), glow(ob + 1, 0, ze + 13.3, 3, OPEN + 6, 0.6, 0), glow(-ob - 1, 0, ze + 13.3, 3, OPEN + 6, 0.6, 0));

  const P = [];
  const H = Math.PI / 2;
  for (const o of [{}, { yaw: Math.PI }, { yaw: H }, { yaw: -H }, { pitch: -H }, { pitch: H }]) P.push(...moveGroup(G, o));

  // Hub interior: four columns round the middle, so the cavern has cover but the six axes stay open.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P.push(part(sx * 78, 0, sz * 78, 24, 170, 24, 1));                 // in the corners, flush with the walls: no narrow gaps to get stuck in
    P.push(glow(sx * 78 - sx * 12.2, 0, sz * 78, 0.5, 150, 3, 2));
  }

  // Ring round the equator (16 segments, wider than the tunnels' ends), on four diagonal spokes.
  const R = 480, n = 16, tang = 2 * R * Math.sin(Math.PI / n) * 1.04;
  for (let k = 0; k < n; k++) {
    if (k % 4 === 0) continue; // the ring is open in front of each tunnel mouth
    const a = (k / n) * Math.PI * 2;
    P.push(part(R * Math.cos(a), 0, R * Math.sin(a), tang, 44, 18, k % 2 ? 0 : 3, 0, -(a + H), 0));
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
    P.push(mk(R + 75, 0, -22, 110, 8, 140, 0), mk(R + 140, 0, 0, 110, 52, 8, 1));      // floor, back wall
    P.push(mk(R + 75, -51, 0, 8, 52, 140, 3), mk(R + 75, 51, 0, 8, 52, 140, 3));       // side walls
    const v = out.clone().multiplyScalar(R + 135).setY(-17);
    P.push({ ...glow(v.x, v.y, v.z, 100, 0.8, 1, 1), ry });
  }
  // Long braces joining the tunnel ends (an octahedron of beams) - gaps to dive through, lots of cover.
  const E = 433, ends = [[E, 0, 0], [-E, 0, 0], [0, E, 0], [0, -E, 0], [0, 0, E], [0, 0, -E]].map((v) => new THREE.Vector3(...v));
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
    if (ends[i].dot(ends[j]) !== 0) continue; // only neighbouring ends (not opposite ones)
    const a = ends[i].clone().multiplyScalar(0.8).addScaledVector(ends[j].clone().normalize(), 66);   // start on the outside of one tunnel...
    const b = ends[j].clone().multiplyScalar(0.8).addScaledVector(ends[i].clone().normalize(), 66);   // ...end on the outside of the next
    P.push(beam(a, b, 10, (i + j) % 2 ? 1 : 2));
  }
  // Solar fins on the lower tunnel.
  P.push(part(110, -320, 0, 140, 3, 70, 3, 0, 0, 0.25), part(-110, -320, 0, 140, 3, 70, 3, 0, 0, -0.25));
  return { parts: P, scale: [1, 1], greeb: 420, perPart: 7 };
}
