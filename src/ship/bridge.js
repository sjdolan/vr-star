// ---------------------------------------------------------------------------
// bridge.js - the corvette's bridge: the pilot's seat when you fly the Bulwark corvette.
// Replaces the Talon cockpit shell (the dash, panels, stick and throttle stay). Wider and taller:
// broad side windows, thick front mullions, an overhead rib, side consoles and a rear bulkhead.
// Everything is a child of the ship, nothing sits in the forward view, and it is one merged mesh.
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
  const A = V(...a), B = V(...b), len = A.distanceTo(B);
  const g = uvBox(new THREE.BoxGeometry(t, t, len), t, t, len);
  const m = new THREE.Matrix4().lookAt(B, A, V(0, 1, 0)); g.applyMatrix4(m.setPosition(A.clone().add(B).multiplyScalar(0.5)));
  return g;
}

export function createBridge(ship, glowMat) {
  beamLog = createBeamLog();
  const root = new THREE.Group(); root.name = 'bridge'; ship.add(root);
  const mat = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xdfe8f2, emissive: 0x1a2028 });
  const parts = [], glow = [], glass = [], screens = [];
  const W = 1.9; // half-width of the window frame
  // front mullions (slanted, chunky), brow and sill
  for (const s of [-1, 1]) {
    parts.push(beam([s * W, -0.55, -1.2], [s * 1.25, 1.05, -0.9], 0.12));        // outer front pillar
    parts.push(beam([s * 0.62, -0.5, -1.15], [s * 0.55, 1.05, -0.9], 0.07));    // inner pillar either side of the centre
    parts.push(beam([s * W, 1.05, -0.9], [s * W, 1.05, 1.9], 0.09));            // roof side rail
    parts.push(beam([s * W, -0.55, -1.2], [s * W, -0.55, 1.9], 0.1));           // side sill
    parts.push(beam([s * W, -0.55, 0.3], [s * W, 1.05, 0.3], 0.08));            // side mullion
    parts.push(beam([s * W, -0.55, 1.9], [s * W, 1.05, 1.9], 0.09));            // rear pillar
    parts.push(box([s * 1.55, -0.78, 0.4], [0.7, 0.28, 1.6]));                   // side console
    parts.push(box([s * 1.55, -0.62, 0.0], [0.62, 0.04, 0.9]));                  // its sloped top
    glow.push(box([s * 1.55, -0.6, 0.0], [0.5, 0.012, 0.7]));
    glow.push(beam([s * (W - 0.06), 1.0, -0.8], [s * (W - 0.06), 1.0, 1.8], 0.02));
  }
  parts.push(beam([-W, 1.05, -0.9], [W, 1.05, -0.9], 0.12));                      // brow
  parts.push(beam([-W, 1.05, 0.3], [W, 1.05, 0.3], 0.07), beam([-W, 1.05, 1.1], [W, 1.05, 1.1], 0.07));
  // roof: a framed skylight over the command chair, solid roof only at the back
  parts.push(box([0, 1.12, 1.55], [3.8, 0.05, 0.7]));                              // solid rear roof
  parts.push(beam([0, 1.1, -0.9], [0, 1.1, 1.2], 0.07));                           // skylight spine
  glass.push(glassPane([0, 1.11, 0.15], 3.7, 2.1));
  // floor: a raised walkway down the middle and under the chair; glass panes either side to look down past the hull
  parts.push(box([0, -1.3, 0.4], [0.9, 0.05, 3.4]));                               // central walkway
  parts.push(box([0, -1.3, 1.85], [3.9, 0.05, 0.5]));                              // rear deck strip
  for (const s of [-1, 1]) {
    parts.push(beam([s * 0.45, -1.33, -1.2], [s * 0.45, -1.33, 1.6], 0.06));       // walkway edge
    parts.push(beam([s * 0.45, -1.33, 0.3], [s * W, -1.33, 0.3], 0.05));            // floor frame cross-beam
    glass.push(glassPane([s * 1.175, -1.34, 0.2], 1.45, 2.8));
    glow.push(box([s * 0.47, -1.27, 0.2], [0.012, 0.01, 2.6]));                      // walkway edge lights
    parts.push(box([s * 1.55, -1.1, 0.4], [0.3, 0.4, 1.2]));                         // side console pedestal
  }
  parts.push(box([0, 0, 1.95], [3.9, 2.6, 0.06]));                                // rear bulkhead
  // the command chair: high back, wings, armrests with control pads, on a pedestal
  parts.push(box([0, -0.75, 0.9], [0.66, 0.12, 0.7]), box([0, -0.3, 1.22], [0.64, 1.1, 0.12]), box([0, 0.32, 1.24], [0.38, 0.28, 0.1]));
  for (const s of [-1, 1]) {
    parts.push(box([s * 0.36, -0.25, 1.15], [0.08, 1.0, 0.2]));                    // back wings
    parts.push(box([s * 0.42, -0.5, 0.75], [0.14, 0.08, 0.75]));                   // armrest
    parts.push(box([s * 0.42, -0.6, 1.0], [0.08, 0.2, 0.1]));                      // armrest post
    glow.push(box([s * 0.42, -0.455, 0.6], [0.09, 0.008, 0.3]));                   // armrest control pad
  }
  parts.push(box([0, -1.05, 0.95], [0.3, 0.5, 0.3]), box([0, -1.27, 0.95], [0.7, 0.05, 0.7]));   // chair pedestal + foot
  // two forward crew stations (empty: the crew is at the turrets), low so they never block the view ahead
  for (const s of [-1, 1]) {
    const x = s * 1.15, z = -0.55;
    parts.push(box([x, -0.95, z], [0.55, 0.4, 0.4]), box([x, -0.72, z - 0.02], [0.6, 0.05, 0.45]));   // desk
    parts.push(box([x, -1.05, z + 0.55], [0.12, 0.45, 0.12]), box([x, -0.82, z + 0.55], [0.42, 0.07, 0.4]), box([x, -0.62, z + 0.74], [0.4, 0.4, 0.07]));   // crew seat
    screens.push([x, -0.6, z - 0.12, s]);
    glow.push(box([x, -0.69, z + 0.15], [0.5, 0.008, 0.02]));
  }
  glow.push(box([0, 0.95, 1.9], [2.4, 0.012, 0.012]), box([0, 1.08, 1.4], [3.4, 0.01, 0.03]));
  root.add(new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), mat));
  // light strips along the frame (the chunky pillars, rails and mullions), pulsing with the glow material
  glow.push(...beamLog.strips(0.07, (a, b) => Math.max(a.y, b.y) < -1.0));
  root.add(new THREE.Mesh(mergeGeometries(glow.map((g) => (g.index ? g.toNonIndexed() : g))), glowMat));
  root.add(glassMesh(mergeGeometries(glass)));
  // crew station screens (tilted up toward their empty seats) and a big tactical plot on the rear bulkhead
  for (const [x, y, z, s] of screens) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), new THREE.MeshBasicMaterial({ map: stationScreen(s < 0 ? 'NAV / HELM' : 'SENSORS'), toneMapped: false }));
    m.position.set(x, y, z); m.rotation.x = -0.6; root.add(m);
  }
  const plot = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.0), new THREE.MeshBasicMaterial({ map: stationScreen('TACTICAL', true), toneMapped: false }));
  plot.position.set(0, 0.35, 1.91); plot.rotation.y = Math.PI; root.add(plot);
  // where the glass can crack (canopyDamage.js): the front, the side windows and the skylight
  root.userData.panes = [
    [[V(-W, -0.55, -1.2), V(W, -0.55, -1.2)], [V(-1.25, 1.05, -0.9), V(1.25, 1.05, -0.9)]],
    ...[-1, 1].flatMap((s) => [[-1.2, 0.3], [0.3, 1.9]].map(([a, b]) => [-0.55, 1.05].map((y) => [V(s * W, y, a), V(s * W, y, b)]))),
    [[V(-1.85, 1.11, -0.9), V(1.85, 1.11, -0.9)], [V(-1.85, 1.11, 1.2), V(1.85, 1.11, 1.2)]],
  ];
  root.visible = false;
  return { root };
}

// A code-drawn station display: a grid, range rings, a few contacts and a title.
function stationScreen(title, wide = false) {
  const c = document.createElement('canvas'); c.width = wide ? 512 : 256; c.height = wide ? 256 : 160;
  const g = c.getContext('2d'), W = c.width, H = c.height;
  g.fillStyle = '#06121a'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(88,216,255,0.18)'; g.lineWidth = 1;
  for (let x = 0; x < W; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.strokeStyle = 'rgba(88,216,255,0.6)'; g.lineWidth = 2;
  for (const r of [0.18, 0.32, 0.46]) { g.beginPath(); g.arc(W / 2, H / 2 + 8, r * H * 1.3, 0, Math.PI * 2); g.stroke(); }
  const blip = (x, y, col) => { g.fillStyle = col; g.fillRect(x - 3, y - 3, 6, 6); };
  for (let k = 0; k < 6; k++) blip(W * (0.25 + 0.5 * Math.abs(Math.sin(k * 2.3))), H * (0.3 + 0.5 * Math.abs(Math.cos(k * 1.7))), k < 2 ? '#3affb0' : '#ff4a3a');
  g.fillStyle = '#ff9d2e'; g.font = `bold ${wide ? 26 : 20}px monospace`; g.fillText(title, 10, wide ? 32 : 24);
  g.strokeStyle = '#ff9d2e'; g.lineWidth = 3; g.strokeRect(2, 2, W - 4, H - 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
