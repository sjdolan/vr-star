// ---------------------------------------------------------------------------
// destroyerBridge.js - the destroyers' bridge (Lance and Bastion): a small battleship bridge wrapped in glass,
// so in VR you can turn your head and see (and pick) targets almost all the way round.
//
//   - a raked front: the windows lean outward at the top, in five facets that wrap round the bow corners
//   - full-height glass side walls running back past the chair, and glass bridge wings that stick out
//     over the hull on both sides (lean into one to look straight down the flank)
//   - a glass roof on light beams, and glass floor panels in the forward crew pit and beside the walkway
//   - you sit on a raised command dais at the back; the crew pit in front sits a step lower, with two
//     helm / gunnery stations at the windows and a glowing plot table, all kept below your line of sight
// Origin = the pilot's eye, -z forward. One merged mesh for the frame, one for the glow strips, one for the glass.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { metalTexture, uvBox } from './textures.js';
import { glassPane, glassMesh } from './glass.js';
import { createBeamLog } from './litStrip.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function box(p, s) { const g = uvBox(new THREE.BoxGeometry(s[0], s[1], s[2]), s[0], s[1], s[2]); g.translate(p[0], p[1], p[2]); return g; }
let beamLog = createBeamLog();
function beam(a, b, t) {
  beamLog.add(a, b, t);
  const A = a.isVector3 ? a : V(...a), B = b.isVector3 ? b : V(...b), len = A.distanceTo(B);
  const g = uvBox(new THREE.BoxGeometry(t, t, len), t, t, len);
  const up = Math.abs(B.clone().sub(A).normalize().y) > 0.98 ? V(0, 0, 1) : V(0, 1, 0);
  const m = new THREE.Matrix4().lookAt(B, A, up); g.applyMatrix4(m.setPosition(A.clone().add(B).multiplyScalar(0.5)));
  return g;
}
// a glass quad through four corners (any orientation)
function quad(a, b, c, d) {
  const g = new THREE.BufferGeometry();
  const p = [a, b, c, a, c, d].flatMap((v) => [v.x, v.y, v.z]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  g.computeVertexNormals();
  return g;
}

// Sizes per ship (metres): hw = half-width of the room, wing = how far the bridge wings stick out.
const SPECS = {
  lance: { hw: 3.2, back: 2.9, wing: 1.3, title: 'LANCE' },
  bastion: { hw: 4.4, back: 3.2, wing: 1.6, title: 'BASTION' },
};

export function createDestroyerBridge(ship, glowMat, cls) {
  beamLog = createBeamLog();
  const S = SPECS[cls] || SPECS.lance;
  const root = new THREE.Group(); root.name = 'destroyerBridge'; ship.add(root);
  const mat = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xd6dee8, emissive: 0x161b22 });
  const dark = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0x5a6470, emissive: 0x0b0e12 });
  const parts = [], darks = [], glow = [], glass = [], screens = [];
  const HW = S.hw, TOP = 1.55, DAIS = -1.35, PIT = -2.35, BACK = S.back, RAKE = 0.75;

  // ---- the raked front: five facets round the bow, bottom edge on the pit floor, top edge leaning out ----
  const plan = [[-HW, -0.9], [-HW * 0.72, -2.25], [-HW * 0.28, -2.75], [HW * 0.28, -2.75], [HW * 0.72, -2.25], [HW, -0.9]];
  const bot = plan.map(([x, z]) => V(x, PIT, z));
  const top = plan.map(([x, z], i) => {   // push each corner outward (away from the room centre) by the rake
    if (i === 0 || i === plan.length - 1) return V(x, TOP, z);   // (the corners meet the upright side walls)
    const out = V(x, 0, z + 0.4).normalize().multiplyScalar(RAKE);
    return V(x + out.x, TOP, z + out.z);
  });
  for (let i = 0; i < plan.length - 1; i++) {
    const a = bot[i], b = bot[i + 1], c = top[i + 1], d = top[i];
    glass.push(quad(a, b, c, d));
    parts.push(beam(a, d, 0.09));                                              // facet pillar
    // a thin mullion down the middle of the wide facets
    if (a.distanceTo(b) > 1.6) parts.push(beam(a.clone().lerp(b, 0.5), d.clone().lerp(c, 0.5), 0.045));
    // a low transom (below your line of sight) and the sill
    const t = (-1.05 - PIT) / (TOP - PIT);
    parts.push(beam(a.clone().lerp(d, t), b.clone().lerp(c, t), 0.05));
    parts.push(beam(a, b, 0.14));
    parts.push(beam(d, c, 0.1));                                              // header
  }
  parts.push(beam(bot[plan.length - 1], top[plan.length - 1], 0.09));
  glow.push(...bot.slice(0, -1).map((a, i) => beam(a.clone().add(V(0, 0.09, 0)), bot[i + 1].clone().add(V(0, 0.09, 0)), 0.02)));   // sill light

  // ---- side walls: floor-to-ceiling glass from the bow corner back to the rear bulkhead ----
  for (const s of [-1, 1]) {
    const fz = -0.9;
    const zs = [fz, -0.1, 0.9, 1.9, BACK];
    for (let k = 0; k < zs.length - 1; k++) {
      const z0 = zs[k], z1 = zs[k + 1];
      if (k === 0 || k === 2) continue;   // (the wings are cut into these two bays, below)
      const x0 = s * HW, x1 = s * HW;
      glass.push(quad(V(x0, PIT + (z0 < -0.4 ? 0 : 1.0), z0), V(x1, PIT + (z1 < -0.4 ? 0 : 1.0), z1), V(x1, TOP, z1), V(x0, TOP, z0)));
    }
    for (const z of zs) parts.push(beam([s * HW, z < -0.4 ? PIT : DAIS, z], [s * HW, TOP, z], z === BACK ? 0.12 : 0.08));   // side pillars
    parts.push(beam([s * HW, TOP, fz], [s * HW, TOP, BACK], 0.1));             // roof rail
    parts.push(beam([s * HW, DAIS, -0.4], [s * HW, DAIS, BACK], 0.12));        // side sill (dais level)
    // under the dais the side is solid (the pit's back wall)
    darks.push(box([s * (HW - 0.02), (PIT + DAIS) / 2, 1.3], [0.05, DAIS - PIT, BACK - (-0.4) + 0.4]));

    // ---- bridge wings: a glass bay sticking out over the hull on each side (in the first and third bays) ----
    for (const [z0, z1] of [[-0.9, -0.1], [0.9, 1.9]]) {
      const xo = s * HW, xw = s * (HW + S.wing), y0 = z0 < -0.4 ? PIT : DAIS;
      glass.push(quad(V(xw, y0, z0), V(xw, y0, z1), V(xw, TOP - 0.15, z1), V(xw, TOP - 0.15, z0)));   // outer wall
      glass.push(quad(V(xo, y0, z0), V(xw, y0, z0), V(xw, TOP - 0.15, z0), V(xo, TOP, z0)));            // front cheek
      glass.push(quad(V(xo, y0, z1), V(xw, y0, z1), V(xw, TOP - 0.15, z1), V(xo, TOP, z1)));            // rear cheek
      glass.push(quad(V(xo, TOP, z0), V(xw, TOP - 0.15, z0), V(xw, TOP - 0.15, z1), V(xo, TOP, z1)));   // roof
      glass.push(quad(V(xo, y0, z0), V(xw, y0, z0), V(xw, y0, z1), V(xo, y0, z1)));                     // glass floor: look straight down
      for (const z of [z0, z1]) { parts.push(beam([xw, y0, z], [xw, TOP - 0.15, z], 0.07)); parts.push(beam([xo, TOP, z], [xw, TOP - 0.15, z], 0.06)); parts.push(beam([xo, y0, z], [xw, y0, z], 0.08)); }
      parts.push(beam([xw, y0, z0], [xw, y0, z1], 0.08), beam([xw, TOP - 0.15, z0], [xw, TOP - 0.15, z1], 0.06));
      glow.push(beam([xw - s * 0.06, y0 + 0.06, z0 + 0.05], [xw - s * 0.06, y0 + 0.06, z1 - 0.05], 0.02));
    }
  }

  // ---- the roof: glass on light beams, solid only over the back of the dais ----
  const roofFront = -2.75 - RAKE * 0.9;
  for (let z = -2.4; z < BACK - 0.8; z += 1.05) parts.push(beam([-HW, TOP + 0.02, z], [HW, TOP + 0.02, z], 0.07));
  parts.push(beam([0, TOP + 0.02, roofFront + 0.3], [0, TOP + 0.02, BACK], 0.08));
  // the roof outline follows the raked front's top edge
  for (let i = 0; i < plan.length - 1; i++) glass.push(quad(top[i], top[i + 1], V(top[i + 1].x, TOP, BACK - 0.8), V(top[i].x, TOP, BACK - 0.8)));
  glass.push(quad(V(-HW, TOP, top[0].z), top[0], V(top[0].x, TOP, BACK - 0.8), V(-HW, TOP, BACK - 0.8)));
  glass.push(quad(top[plan.length - 1], V(HW, TOP, top[plan.length - 1].z), V(HW, TOP, BACK - 0.8), V(top[plan.length - 1].x, TOP, BACK - 0.8)));
  parts.push(box([0, TOP + 0.05, BACK - 0.4], [HW * 2, 0.08, 0.8]));
  glow.push(box([0, TOP - 0.03, BACK - 0.82], [HW * 1.6, 0.012, 0.03]));

  // ---- floors: the raised command dais (you) and the crew pit a step lower in front ----
  parts.push(box([0, DAIS - 0.03, 1.0], [1.0, 0.06, 2.8]));                      // dais walkway under the chair
  parts.push(box([0, DAIS - 0.03, BACK - 0.35], [HW * 2, 0.06, 0.7]));            // rear deck strip
  for (const s of [-1, 1]) {
    glass.push(glassPane([s * (HW + 0.5) / 2, DAIS - 0.04, 0.9], HW - 0.5, 2.6));   // glass floor beside the walkway
    parts.push(beam([s * 0.5, DAIS - 0.05, -0.4], [s * 0.5, DAIS - 0.05, BACK], 0.06));
    glow.push(box([s * 0.52, DAIS + 0.01, 1.0], [0.012, 0.01, 2.6]));
  }
  parts.push(box([0, (DAIS + PIT) / 2, -0.42], [HW * 2, DAIS - PIT, 0.06]));      // step face
  glow.push(box([0, DAIS + 0.005, -0.44], [HW * 2 - 0.2, 0.012, 0.03]));          // glowing step edge
  // dais rail: low (well below the eye) so it never cuts the view of the pit and the bow
  for (const s of [-1, 1]) {
    parts.push(beam([s * 0.7, DAIS, -0.38], [s * 0.7, -0.55, -0.38], 0.04), beam([s * (HW - 0.2), DAIS, -0.38], [s * (HW - 0.2), -0.55, -0.38], 0.04));
    parts.push(beam([s * 0.7, -0.55, -0.38], [s * (HW - 0.2), -0.55, -0.38], 0.045));
  }
  // pit floor: a solid strip down the middle and round the front, glass either side
  darks.push(box([0, PIT - 0.03, -1.55], [1.2, 0.06, 2.4]));
  for (const s of [-1, 1]) glass.push(glassPane([s * (HW + 0.6) / 2.2, PIT - 0.04, -1.45], HW * 0.8, 1.8));

  // ---- the command chair (as on the corvette, bigger and on a pedestal) ----
  parts.push(box([0, -0.75, 0.9], [0.7, 0.12, 0.72]), box([0, -0.28, 1.24], [0.68, 1.15, 0.12]), box([0, 0.36, 1.26], [0.4, 0.3, 0.1]));
  for (const s of [-1, 1]) {
    parts.push(box([s * 0.38, -0.25, 1.17], [0.08, 1.05, 0.22]));
    parts.push(box([s * 0.46, -0.5, 0.72], [0.16, 0.09, 0.8]), box([s * 0.46, -0.62, 1.0], [0.08, 0.22, 0.1]));
    glow.push(box([s * 0.46, -0.452, 0.58], [0.1, 0.008, 0.34]));
  }
  parts.push(box([0, -1.05, 0.95], [0.32, 0.6, 0.32]));
  // helm console in front of the chair: wide, low and sloped (its top stays under the dash instruments)
  darks.push(box([0, -1.1, -0.15], [1.7, 0.5, 0.35]));
  parts.push(box([0, -0.86, -0.18], [1.8, 0.05, 0.45]));
  glow.push(box([0, -0.83, -0.18], [1.5, 0.008, 0.02]));

  // ---- the crew pit: two stations at the windows and a plot table in the middle ----
  for (const s of [-1, 1]) {
    const x = s * HW * 0.5, z = -2.05;
    darks.push(box([x, PIT + 0.4, z], [1.3, 0.8, 0.45]));                          // station desk
    parts.push(box([x, PIT + 0.82, z + 0.05], [1.4, 0.05, 0.55]));
    parts.push(box([x, PIT + 0.25, z + 0.8], [0.12, 0.5, 0.12]), box([x, PIT + 0.52, z + 0.8], [0.45, 0.07, 0.42]), box([x, PIT + 0.75, z + 1.0], [0.42, 0.45, 0.07]));   // crew seat
    screens.push([x, PIT + 1.0, z - 0.05, s]);
    glow.push(box([x, PIT + 0.85, z + 0.25], [1.2, 0.008, 0.02]));
  }
  darks.push(new THREE.CylinderGeometry(0.55, 0.65, 0.75, 16).translate(0, PIT + 0.375, -1.25));   // plot table
  const holo = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ map: plotTexture(), transparent: true, toneMapped: false, depthWrite: false }));
  holo.rotation.x = -Math.PI / 2; holo.position.set(0, PIT + 0.77, -1.25); root.add(holo);

  // ---- rear bulkhead: tactical plot, a hatch and status lights ----
  darks.push(box([0, (PIT + TOP) / 2 + 0.5, BACK + 0.03], [HW * 2 + 0.2, TOP - DAIS + 0.2, 0.06]));
  parts.push(box([0, -0.35, BACK - 0.02], [0.95, 2.0, 0.04]));                    // hatch
  glow.push(box([0, 0.7, BACK - 0.05], [0.95, 0.02, 0.012]), box([0, 1.25, BACK - 0.05], [HW * 1.4, 0.012, 0.012]));
  for (const s of [-1, 1]) screens.push([s * (HW * 0.55 + 0.4), 0.3, BACK - 0.06, 0, true, s]);

  root.add(new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), mat));
  root.add(new THREE.Mesh(mergeGeometries(darks.map((g) => (g.index ? g.toNonIndexed() : g))), dark));
  // light strips on the frame: pillars, rails and headers (not the pit floor), pulsing with the glow material
  glow.push(...beamLog.strips(0.08, (a, b) => Math.max(a.y, b.y) < -1.5));
  root.add(new THREE.Mesh(mergeGeometries(glow.map((g) => (g.index ? g.toNonIndexed() : g))), glowMat));
  root.add(glassMesh(mergeGeometries(glass.map((g) => (g.index ? g.toNonIndexed() : g)))));
  for (const [x, y, z, s, rear, side] of screens) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(rear ? 1.4 : 0.9, rear ? 0.8 : 0.42),
      new THREE.MeshBasicMaterial({ map: screenTexture(rear ? (side < 0 ? `${S.title}  TURRETS` : 'TACTICAL') : s < 0 ? 'HELM' : 'GUNNERY'), toneMapped: false }));
    m.position.set(x, y, z);
    if (rear) m.rotation.y = Math.PI; else m.rotation.x = -0.75;
    root.add(m);
  }
  // where the glass can crack (canopyDamage.js): the front above the consoles, and the side walls
  const low = (-0.75 - PIT) / (TOP - PIT);
  root.userData.panes = [[bot.map((p, i) => p.clone().lerp(top[i], low)), top], ...[-1, 1].map((s) => [-0.6, TOP].map((y) => [-0.9, 0.5, BACK].map((z) => V(s * HW, y, z))))];
  root.visible = false;
  return { root };
}

// A code-drawn station display: a grid, range rings, a few contacts and a title.
function screenTexture(title) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 192;
  const g = c.getContext('2d'), W = c.width, H = c.height;
  g.fillStyle = '#06121a'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(88,216,255,0.18)'; g.lineWidth = 1;
  for (let x = 0; x < W; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.strokeStyle = 'rgba(88,216,255,0.6)'; g.lineWidth = 2;
  for (const r of [0.2, 0.35, 0.5]) { g.beginPath(); g.arc(W / 2, H / 2 + 10, r * H * 1.2, 0, Math.PI * 2); g.stroke(); }
  for (let k = 0; k < 7; k++) { g.fillStyle = k < 2 ? '#3affb0' : '#ff4a3a'; g.fillRect(W * (0.2 + 0.6 * Math.abs(Math.sin(k * 2.1))) - 3, H * (0.3 + 0.55 * Math.abs(Math.cos(k * 1.3))) - 3, 6, 6); }
  g.fillStyle = '#ff9d2e'; g.font = 'bold 24px monospace'; g.fillText(title, 10, 30);
  g.strokeStyle = '#ff9d2e'; g.lineWidth = 3; g.strokeRect(2, 2, W - 4, H - 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// The plot table's round hologram.
function plotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128); grd.addColorStop(0, 'rgba(53,224,255,0.35)'); grd.addColorStop(1, 'rgba(53,224,255,0.05)');
  g.fillStyle = grd; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(120,240,255,0.8)'; g.lineWidth = 2;
  for (const r of [40, 75, 110]) { g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.stroke(); }
  g.beginPath(); g.moveTo(128, 10); g.lineTo(128, 246); g.moveTo(10, 128); g.lineTo(246, 128); g.stroke();
  for (let k = 0; k < 8; k++) { g.fillStyle = k < 3 ? '#3affb0' : '#ff4a3a'; const a = k * 2.4, r = 30 + (k * 37) % 90; g.fillRect(128 + Math.cos(a) * r - 4, 128 + Math.sin(a) * r - 4, 8, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
