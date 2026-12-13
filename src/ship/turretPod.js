// ---------------------------------------------------------------------------
// turretPod.js - the gunner's cockpit round your eyes in a corvette turret (same style as the bridge: armoured
// ribs, light strips, a seat). It is fixed to the ship (not to the swinging barrels), so in VR it never moves with
// the gun, and from inside the turret dome it frames your view. One pod per turret, shown only while you sit in it.
// Built in "up" space (+y = away from the hull); the ventral pod is turned upside down.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { metalTexture, uvBox } from './textures.js';

const flat = (g) => (g.index ? g.toNonIndexed() : g);
function box(p, s) { const g = uvBox(new THREE.BoxGeometry(s[0], s[1], s[2]), s[0], s[1], s[2]); g.translate(p[0], p[1], p[2]); return flat(g); }

export function createTurretPod(ship, glowMat, eye, up) {
  const root = new THREE.Group(); root.name = 'turretPod';
  root.position.copy(eye);
  if (up < 0) root.rotation.z = Math.PI;
  ship.add(root);
  const mat = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xdfe8f2, emissive: 0x1a2028 });
  const parts = [], glow = [];
  const R = 0.95;
  // canopy frame: 6 ribs rising from the rim to a small apex ring (the top stays open, so nothing converges where you look when aiming up)
  const top = 1.13;   // radians (65 degrees)
  for (let k = 0; k < 6; k++) {
    const g = new THREE.TorusGeometry(R, 0.028, 5, 10, top);   // arc in the XY plane from +x upward
    g.rotateY((k / 6) * Math.PI * 2);
    parts.push(flat(g));
  }
  for (const a of [0.55, top]) { const g = new THREE.TorusGeometry(R * Math.cos(a), 0.025, 5, 24); g.rotateX(Math.PI / 2); g.translate(0, R * Math.sin(a), 0); parts.push(flat(g)); }
  { const g = new THREE.TorusGeometry(R, 0.05, 6, 28); g.rotateX(Math.PI / 2); parts.push(flat(g)); }   // rim ring
  // floor, seat, armrests, side consoles with light strips
  parts.push(box([0, -0.82, 0.05], [1.5, 0.05, 1.5]), box([0, -0.55, 0.2], [0.5, 0.08, 0.5]), box([0, -0.2, 0.5], [0.46, 0.7, 0.08]), box([0, 0.2, 0.52], [0.26, 0.2, 0.08]));
  for (const s of [-1, 1]) {
    parts.push(box([s * 0.62, -0.5, -0.1], [0.22, 0.3, 0.9]), box([s * 0.62, -0.33, -0.1], [0.24, 0.04, 0.9]));
    glow.push(box([s * 0.62, -0.3, -0.1], [0.12, 0.012, 0.6]));
  }
  glow.push(box([0, -0.8, -0.5], [0.9, 0.012, 0.012]));
  const gm = new THREE.Mesh(mergeGeometries(glow), glowMat);
  root.add(new THREE.Mesh(mergeGeometries(parts), mat), gm);
  root.visible = false;
  return root;
}
