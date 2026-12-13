// ---------------------------------------------------------------------------
// bridge.js - the corvette's bridge: the pilot's seat when you fly the Bulwark corvette.
// Replaces the Talon cockpit shell (the dash, panels, stick and throttle stay). Wider and taller:
// broad side windows, thick front mullions, an overhead rib, side consoles and a rear bulkhead.
// Everything is a child of the ship, nothing sits in the forward view, and it is one merged mesh.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { metalTexture, uvBox } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function box(p, s) { const g = uvBox(new THREE.BoxGeometry(s[0], s[1], s[2]), s[0], s[1], s[2]); g.translate(p[0], p[1], p[2]); return g; }
function beam(a, b, t) {
  const A = V(...a), B = V(...b), len = A.distanceTo(B);
  const g = uvBox(new THREE.BoxGeometry(t, t, len), t, t, len);
  const m = new THREE.Matrix4().lookAt(B, A, V(0, 1, 0)); g.applyMatrix4(m.setPosition(A.clone().add(B).multiplyScalar(0.5)));
  return g;
}

export function createBridge(ship, glowMat) {
  const root = new THREE.Group(); root.name = 'bridge'; ship.add(root);
  const mat = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xdfe8f2, emissive: 0x1a2028 });
  const parts = [], glow = [];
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
  parts.push(box([0, 1.12, 0.5], [3.8, 0.05, 2.8]));                              // roof
  parts.push(box([0, -1.3, 0.4], [3.9, 0.05, 3.4]));                              // floor
  parts.push(box([0, 0, 1.95], [3.9, 2.6, 0.06]));                                // rear bulkhead
  parts.push(box([0, -0.75, 0.9], [0.62, 0.12, 0.7]), box([0, -0.35, 1.2], [0.6, 1.0, 0.1]), box([0, 0.2, 1.22], [0.34, 0.24, 0.1])); // pilot seat
  glow.push(box([0, 1.08, 0.5], [0.05, 0.01, 2.4]), box([0, 0.95, 1.9], [2.4, 0.012, 0.012]));
  root.add(new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), mat));
  root.add(new THREE.Mesh(mergeGeometries(glow.map((g) => (g.index ? g.toNonIndexed() : g))), glowMat));
  root.visible = false;
  return { root };
}
