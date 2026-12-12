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

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// A box with its centre at `p` and size `s` (a, b, c).
function box(p, s) {
  const g = new THREE.BoxGeometry(s[0], s[1], s[2]);
  g.translate(p[0], p[1], p[2]);
  return g;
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

  const hullMat = new THREE.MeshLambertMaterial({ color: 0x3a4454, emissive: 0x141a24 });
  const trimMat = new THREE.MeshLambertMaterial({ color: 0x6b7a92, emissive: 0x1c2433 });

  // --- Hull: struts, seat, floor and side consoles, merged into ONE mesh ---
  const hull = [];
  const struts = [
    [[-0.65, -0.32, -0.75], [-0.40, 0.50, -0.30]],   // front pillar (left)
    [[-0.425, 0.42, -0.48], [0.425, 0.42, -0.48]],   // front header (above the line of sight)
    [[0, 0.42, -0.48], [0, 0.55, 0.40]],             // roof spine
    [[-0.40, 0.50, -0.30], [-0.55, 0.30, 0.50]],     // roof side rail (left)
    [[-0.55, 0.30, 0.50], [-0.60, -0.40, 0.50]],     // rear pillar (left)
    [[-0.55, 0.30, 0.50], [0.55, 0.30, 0.50]],       // rear bow
    [[-0.65, -0.32, -0.75], [-0.72, -0.32, 0.50]],   // side sill (left)
  ];
  for (const [a, b] of struts) {
    hull.push(strut(a, b));
    if (a[0] !== 0 || b[0] !== 0) { // mirror onto the right side (skip centre/cross pieces)
      if (!(a[0] === -b[0] && a[1] === b[1])) hull.push(strut(mirrorX(a), mirrorX(b)));
    }
  }
  hull.push(
    box([0, -1.1, -0.1], [1.5, 0.04, 1.8]),        // floor
    box([0, -0.72, 0.25], [0.55, 0.1, 0.6]),       // seat cushion
    box([0, -0.2, 0.55], [0.5, 1.0, 0.1]),         // seat back
    box([0, 0.2, 0.6], [0.3, 0.22, 0.1]),          // headrest
    box([0, -0.72, -0.6], [1.2, 0.8, 0.5]),        // console under the dash
    box([-0.64, -0.36, 0.0], [0.2, 0.08, 0.8]),    // side console (left)
    box([0.64, -0.36, 0.0], [0.2, 0.08, 0.8]),     // side console (right)
  );
  root.add(new THREE.Mesh(mergeGeometries(hull), hullMat));

  // --- Dash: tilted slab below the line of sight, with glowing gauges ---
  const dash = new THREE.Group();
  dash.position.set(0, -0.34, -0.62);
  dash.rotation.x = 0.4; // tilt the top face toward the pilot
  root.add(dash);
  dash.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.4), trimMat));

  const dark = new THREE.MeshBasicMaterial({ color: 0x0b0e12 });
  const flat = (w, h, mat, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.rotation.x = -Math.PI / 2; // lie flat on top of the dash
    m.position.set(x, 0.052, z);
    dash.add(m);
    return m;
  };

  // A horizontal bar gauge. Returns a function setValue(0..1).
  function barGauge(x, z, width, color) {
    flat(width + 0.02, 0.055, dark, x, z);
    const mat = new THREE.MeshBasicMaterial({ color });
    const fill = flat(1, 0.035, mat, x - width / 2, z);
    fill.position.y = 0.055;
    fill.geometry.translate(0.5, 0, 0); // grow from the left edge
    fill.scale.x = 0.001;
    // tick marks
    const tickMat = new THREE.MeshBasicMaterial({ color: 0x8aa0b8 });
    for (let i = 0; i <= 4; i++) flat(0.004, 0.02, tickMat, x - width / 2 + (width * i) / 4, z + 0.05).position.y = 0.055;
    return { set: (v) => { fill.scale.x = Math.max(0.001, v * width); }, mat };
  }

  const speedBar = barGauge(-0.28, 0.0, 0.4, 0x35e0ff);
  const throttleBar = barGauge(0.28, 0.0, 0.4, 0x7dff6b);
  // Boost lamp in the middle: dim when idle, bright amber when the afterburner is on.
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x3a2a10 });
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.035, 20), lampMat);
  lamp.rotation.x = -Math.PI / 2; lamp.position.set(0, 0.055, 0); dash.add(lamp);

  const idle = new THREE.Color(0x3a2a10), hot = new THREE.Color(0xffa31a);
  return {
    object: root,
    // Called every frame by the entity list.
    update(dt, ctx) {
      const s = ctx.flight.state;
      speedBar.set(s.speedFraction);
      throttleBar.set(s.throttle);
      lampMat.color.copy(s.boosting ? hot : idle);
    },
  };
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
