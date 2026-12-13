// ---------------------------------------------------------------------------
// cockpit.js - the original "Kestrel" cockpit, built from simple boxes.
//
// Everything is a child of the ship, so it never moves relative to the player:
// a steady frame of reference is the best cure for VR motion sickness.
// The pilot's eyes are at (0,0,0) and the front of the ship is -Z.
// Nothing is placed straight ahead of the eyes, so the view is clear.
//
// Also here: seat calibration (moves the VR play-space so your real head sits in
// the seat) and simple hand models that follow the controllers.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { metalTexture, uvBox } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// A box with its centre at `p` and size `s` (a, b, c).
function box(p, s) {
  const g = uvBox(new THREE.BoxGeometry(s[0], s[1], s[2]), s[0], s[1], s[2]);
  g.translate(p[0], p[1], p[2]);
  return g;
}

// A chunky octagonal tube from a to b with ribbed collars along it: the armoured cockpit struts.
const UP = V(0, 1, 0);
function tube(a, b, t) {
  const A = V(...a), B = V(...b), len = A.distanceTo(B), r = t * 0.55;
  const q = new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize());
  const mid = A.clone().add(B).multiplyScalar(0.5);
  const M = new THREE.Matrix4().compose(mid, q, V(1, 1, 1));
  const parts = [];
  const mk = (rad, l, y) => {
    const g = new THREE.CylinderGeometry(rad, rad, l, 8);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rad * 6.28 / 0.3, uv.getY(i) * l / 0.3);
    g.translate(0, y, 0); g.applyMatrix4(M); return g;
  };
  parts.push(mk(r, len, 0));
  if (t >= 0.045) {
    const n = Math.max(1, Math.floor(len / 0.2));
    for (let k = 1; k <= n; k++) parts.push(mk(r * 1.28, 0.028, -len / 2 + (k / (n + 1)) * len));   // ribbed collars
    parts.push(mk(r * 1.4, 0.07, -len / 2 + 0.035), mk(r * 1.4, 0.07, len / 2 - 0.035));            // end sleeves
  }
  return parts;
}

// A thin beam from point a to point b (a canopy strut).
function strut(a, b, t = 0.035) {
  const A = V(...a), B = V(...b);
  const g = new THREE.BoxGeometry(t, t, A.distanceTo(B));
  const m = new THREE.Matrix4().lookAt(B, A, V(0, 1, 0)); // aims local +Z at A->B... rotation only
  g.applyMatrix4(m.setPosition(A.clone().add(B).multiplyScalar(0.5)));
  return g;
}
const mirrorX = (v) => [-v[0], v[1], v[2]];

export function createCockpit(ship) {
  const root = new THREE.Group();
  root.name = 'cockpit';
  ship.add(root);

  const hullMat = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xf0f8f6, emissive: 0x1d2625 });

  // --- Hull: canopy beams, seat, floor, walls and roof, merged into ONE mesh ---
  // Built so it looks right in every direction in VR: beams all round the canopy, a solid roof, a rear
  // bulkhead and lower side walls (no void behind or below you). Nothing sits in the forward view.
  const hull = [], glow = [];
  // [from, to, thickness]: the front pillars are chunky like armoured A-pillars.
  const struts = [
    [[-1.0, -0.4, -0.85], [-0.42, 0.52, -0.30], 0.07],    // front pillar (left): the big armoured A-pillar
    [[0, 0.58, -0.30], [0, 0.58, 0.62], 0.05],            // roof spine
    [[-0.42, 0.52, -0.30], [-0.55, 0.30, 0.62], 0.065],   // roof side rail (left)
    [[-0.55, 0.30, 0.62], [-0.82, -0.4, 0.62], 0.065],   // rear pillar (left)
    [[-0.55, 0.30, 0.62], [0.55, 0.30, 0.62], 0.055],     // rear bow
    [[-1.0, -0.4, -0.85], [-0.9, -0.4, 0.62], 0.075],      // side sill (left)
    [[-0.42, 0.52, -0.30], [0.42, 0.52, -0.30], 0.055],   // roof bow / brow (joins the pillar tops, above the view)
    [[-0.5, 0.40, 0.0], [0.5, 0.40, 0.0], 0.03],          // roof rib (middle)
    [[-0.5, 0.35, 0.3], [0.5, 0.35, 0.3], 0.03],          // roof rib (rear)
    [[-0.9, -0.4, 0.0], [-0.47, 0.42, 0.0], 0.06],         // mid side pillar (left)
  ];
  for (const [a, b, t] of struts) {
    hull.push(...tube(a, b, t));
    const cross = a[0] === -b[0] && a[1] === b[1]; // centre cross-pieces are not mirrored
    if (!cross && (a[0] !== 0 || b[0] !== 0)) hull.push(...tube(mirrorX(a), mirrorX(b), t));
    // A thin glowing light strip along the inside of the big beams (toward the pilot).
    if (t >= 0.06) {
      const o = t * 0.6; // sits on the skin of the thicker tube, facing the pilot
      const off = (v, sx) => [v[0] + sx * o * 0.75, v[1], v[2] + o * 0.65];
      glow.push(strut(off(a, 1), off(b, 1), 0.008));
      if (!cross && (a[0] !== 0 || b[0] !== 0)) glow.push(strut(off(mirrorX(a), -1), off(mirrorX(b), -1), 0.008));
    }
  }
  hull.push(
    box([0, -1.1, -0.1], [1.9, 0.04, 2.0]),        // floor
    box([0, -0.72, 0.25], [0.55, 0.1, 0.6]),       // seat cushion
    box([0, -0.2, 0.55], [0.5, 1.0, 0.1]),         // seat back
    box([0, 0.2, 0.6], [0.3, 0.22, 0.1]),          // headrest
    box([0, 0.0, 0.92], [1.9, 2.3, 0.06]),         // rear bulkhead (behind the seat)
    box([0, 0.60, 0.3], [1.15, 0.04, 1.35]),       // roof panel (starts behind the front header)
    box([-0.93, -0.75, 0.1], [0.06, 0.7, 1.9]),    // lower side wall (left) below the sill
    box([0.93, -0.75, 0.1], [0.06, 0.7, 1.9]),     // lower side wall (right)
        box([-0.93, -0.4, 0.1], [0.08, 0.04, 1.9]),    // armrest ledge (left)
    box([0.93, -0.4, 0.1], [0.08, 0.04, 1.9]),     // armrest ledge (right)
    box([-0.5, 0.0, 0.88], [0.04, 1.9, 0.04]),     // rear bulkhead ribs
    box([0.5, 0.0, 0.88], [0.04, 1.9, 0.04]),
  );
  root.add(new THREE.Mesh(mergeGeometries(hull), hullMat));
  // light strips: along the beams, the roof edge and the rear bulkhead (dim orange, always visible)
  glow.push(box([-0.3, 0.575, 0.3], [0.03, 0.008, 1.2]), box([0.3, 0.575, 0.3], [0.03, 0.008, 1.2]), box([0, -0.5, 0.88], [1.2, 0.01, 0.01]), box([0, 0.4, 0.88], [1.2, 0.01, 0.01]));
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x9a4f0e, toneMapped: false });
  root.add(new THREE.Mesh(mergeGeometries(glow), glowMat));

  // The dash, instrument panels, flight stick and throttle live in instruments.js.
  return { object: root, glowMat, update() {} }; // glowMat: the light strips (rhythm mode pulses them)
}

// Little stylised "hands" that follow the controllers (stick / throttle grips).
export function addHandModels(grips) {
  const mat = new THREE.MeshLambertMaterial({ color: 0x8794a8 });
  const knob = new THREE.MeshLambertMaterial({ color: 0xff8c1a });
  for (const grip of grips) {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.12, 10), mat);
    handle.rotation.x = Math.PI / 2; // lie along the pointing direction
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), knob);
    top.position.z = -0.065;
    g.add(handle, top);
    grip.add(g);
  }
}

// In VR the player's real head position is wherever they sit. This slides the
// whole play-space (the rig) so that the head lands exactly on the cockpit seat.
// It waits for the headset to report a real height, and can be redone any time.
export function createSeatCalibration(rig, camera) {
  let pending = true;
  const seat = CONFIG.seat;
  return {
    restart() { pending = true; rig.position.set(0, 0, 0); },
    update(requested) {
      if (requested) pending = true;
      if (!pending) return;
      if (camera.position.y < 0.3) return; // headset not tracking yet; try next frame
      rig.position.set(seat.x - camera.position.x, seat.y - camera.position.y, seat.z - camera.position.z);
      pending = false;
    },
  };
}
