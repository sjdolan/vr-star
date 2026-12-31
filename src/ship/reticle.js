// ---------------------------------------------------------------------------
// reticle.js - the aiming crosshair.
// It is fixed to the ship (like a heads-up display projected on the canopy)
// at the distance where the cannons' bolts meet, so it shows where shots go.
// It is drawn on top of everything and flashes red when a shot hits.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';

export function createReticle(ship) {
  const W = CONFIG.weapons;
  const dist = W.convergence;
  const r = dist * Math.tan((W.reticleAngleDeg * Math.PI) / 180); // ring radius in metres
  const mat = new THREE.MeshBasicMaterial({
    color: 0x7dff6b, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false, fog: false });

  const g = new THREE.Group();       // the crosshair itself: slides to where the cannons are aimed
  g.position.set(0, 0, -dist);
  // A tiny fixed dot at the nose for reference (where the cannons point when the gimbal is off).
  const nose = new THREE.Mesh(new THREE.CircleGeometry(r * 0.1, 10), new THREE.MeshBasicMaterial({
    color: 0x7dff6b, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  nose.position.set(0, 0, -dist); nose.renderOrder = 999;
  ship.add(nose);
  const parts = [new THREE.RingGeometry(r * 0.93, r, 48), new THREE.CircleGeometry(r * 0.06, 12)];
  for (let i = 0; i < 4; i++) { // four short ticks pointing at the centre
    const a = (i * Math.PI) / 2;
    parts.push(new THREE.PlaneGeometry(r * 0.07, r * 0.45).rotateZ(-a).translate(Math.sin(a) * r * 1.3, Math.cos(a) * r * 1.3, 0));
  }
  const cross = new THREE.Mesh(mergeGeometries(parts), mat); cross.renderOrder = 1000; g.add(cross);   // (one drawing for them all)
  ship.add(g);

  const normal = new THREE.Color(0x7dff6b), gimbalColor = new THREE.Color(0x35e0ff), hitColor = new THREE.Color(0xff3a2a), edgeColor = new THREE.Color(0xffa040);   // (edge: a turret at the limit of its reach)
  let flash = 0, hidden = false;
  const goal = new THREE.Vector3();
  return {
    object: g,
    hitFlash() { flash = 0.15; },
    // In a turret the crosshair belongs to the turret (seats.js): it sits where the barrels point.
    setHidden(on) { hidden = on; nose.visible = !on; if (!on) g.quaternion.identity(); },
    update(dt, ctx) {
      flash = Math.max(0, flash - dt);
      if (hidden && ctx && ctx.seats && ctx.seats.gunner) { g.position.copy(ctx.seats.reticlePos); g.quaternion.copy(ctx.seats.reticleQuat); mat.color.copy(flash > 0 ? hitColor : ctx.seats.atEdge ? edgeColor : normal); g.scale.setScalar(flash > 0 ? 1.25 : 1); return; }
      // Slide smoothly toward the gimbal aim point (or back to the nose when the gimbal is off).
      const aim = ctx && ctx.gimbalAim;
      if (aim) goal.copy(aim).multiplyScalar(dist); else goal.set(0, 0, -dist);
      g.position.lerp(goal, 1 - Math.exp(-dt * 18));
      // Cyan crosshair = gimbal on (cannons are auto-leading the locked target).
      mat.color.copy(flash > 0 ? hitColor : ctx && ctx.gimbalOn ? gimbalColor : normal);
      g.scale.setScalar(flash > 0 ? 1.25 : 1);
    },
  };
}
