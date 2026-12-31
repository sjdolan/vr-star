// ---------------------------------------------------------------------------
// diveLane.js - shows the pilot the safe window of the PLANET DIVE (dive.js).
//   - In space: a red grid where the hull starts to burn and a blue one where the hunters see you, running ahead of the ship toward the next
//     marker. From inside the window they look like the floor and the roof of a corridor.
//   - Left of the crosshair: a height gauge. Red = burning, green = safe, blue = seen; the white arrow is your ship.
//
//   const lane = createDiveLane(ctx);   lane.update(dt, { floor, roof, alt, to, on, hidden });   lane.hide()
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180, RED = 0xff2020, BLUE = 0x3aa8ff, GREEN = 0x5dff8a;
const LONG = 900, STEP = 60, HALF = 150, SIDE = 50;   // metres: how far ahead, between cross lines, half the width, between long lines

export function createDiveLane(ctx) {
  // One flat grid of thin strips (wider further out, so they do not thin away to nothing), solid near the ship's line of flight and fading out ahead and to the sides (see-through vertex colours).
  function gridGeometry() {
    const pos = [], col = [], idx = [];
    const lit = (x, z) => Math.max(0, 1 + z / LONG) ** 0.6 * (1 - Math.abs(x) / (HALF * 1.15));
    const strip = (x0, z0, x1, z1) => {   // (along x or along z)
      const n = pos.length / 3, along = x0 === x1;
      for (const [x, z] of [[x0, z0], [x1, z1]]) for (const k of [-1, 1]) { const w = 0.5 - z * (along ? 0.0022 : 0.007), dx = along ? w : 0, dz = along ? 0 : w; pos.push(x + dx * k, 0, z + dz * k); col.push(1, 1, 1, lit(x, z)); }
      idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    };
    for (let x = -HALF; x <= HALF; x += SIDE) for (let z = 0; z > -LONG; z -= STEP * 3) strip(x, z, x, z - STEP * 3);
    for (let z = 0; z >= -LONG; z -= STEP) for (let x = -HALF; x < HALF; x += SIDE) strip(x, z, x + SIDE, z);
    const g = new THREE.BufferGeometry(); g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    return g;
  }
  let grids = null, gauge = null, arrow = null, bars = null;
  function build() {
    const geo = gridGeometry();
    grids = [RED, BLUE].map((color) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, toneMapped: false, fog: false }));
      m.frustumCulled = false; m.visible = false; ctx.scene.add(m); return m;
    });
    // the gauge: three plain blocks and an arrow, no texture to upload
    const dist = CONFIG.weapons.convergence, u = dist * Math.tan(DEG);   // u = one degree of view
    gauge = new THREE.Group(); gauge.position.set(-14 * u, 0, -dist); gauge.visible = false; ctx.ship.add(gauge);
    const flat = (g, color, opacity) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true })); m.renderOrder = 1004; gauge.add(m); return m; };
    bars = [[RED, -3], [GREEN, 0], [BLUE, 3]].map(([c, y]) => { const m = flat(new THREE.PlaneGeometry(1 * u, 2.9 * u), c, 0.55); m.position.y = y * u; return m; });
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([0.55 * u, 0, 0, 1.7 * u, 0.6 * u, 0, 1.7 * u, -0.6 * u, 0], 3));
    arrow = flat(tri, 0xffffff, 1); arrow.renderOrder = 1005; arrow.userData.u = u;
  }
  const up = new THREE.Vector3(), dir = new THREE.Vector3(), want = new THREE.Vector3(), side = new THREE.Vector3(), m4 = new THREE.Matrix4();
  let fresh = true, blink = 0;

  return {
    update(dt, { floor, roof, alt, to, on, hidden }) {
      if (!grids) build();
      const P = ctx.ship.position, PL = ctx.planet;
      gauge.visible = on; for (const g of grids) g.visible = on;
      if (!on) { fresh = true; return; }
      // the lane points at the next marker, level with the ground, and swings round to a new one
      PL.up(P, up);
      want.copy(to).sub(P); want.addScaledVector(up, -want.dot(up));
      if (want.lengthSq() < 60 * 60) want.copy(fresh ? want.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion) : dir); // (right on top of the marker: keep the heading)
      want.normalize();
      if (fresh) dir.copy(want); else dir.lerp(want, Math.min(1, dt * 2));
      fresh = false;
      dir.addScaledVector(up, -dir.dot(up)).normalize(); side.crossVectors(dir, up).normalize();
      m4.makeBasis(side, up, want.copy(dir).negate());
      const slip = ((P.dot(dir) % STEP) + STEP) % STEP;   // the cross lines stay put in space while you fly over them
      grids.forEach((g, i) => {
        g.quaternion.setFromRotationMatrix(m4);
        g.position.copy(P).addScaledVector(up, (i ? roof : floor) - alt).addScaledVector(dir, STEP - slip);
      });
      // the gauge: the green block is the window, whatever its height in metres
      blink += dt;
      const k = (alt - floor) / (roof - floor), u = arrow.userData.u, zone = k < 0 ? 0 : k > 1 ? 2 : 1;
      arrow.position.y = Math.max(-4.4, Math.min(4.4, (k - 0.5) * 2.9)) * u;
      bars.forEach((b, i) => { b.material.opacity = i !== zone ? 0.35 : i === 1 ? (hidden ? 0.95 : 0.7) : 0.65 + 0.35 * Math.sin(blink * 12); });
      grids[0].material.opacity = zone === 0 ? 1 : 0.8; grids[1].material.opacity = zone === 2 ? 1 : 0.8;
    },
    hide() { if (grids) { gauge.visible = false; for (const g of grids) g.visible = false; } fresh = true; },
  };
}
