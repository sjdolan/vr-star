// ---------------------------------------------------------------------------
// reticle.js - the aiming crosshair.
// It is fixed to the ship (like a heads-up display projected on the canopy)
// at the distance where the cannons' bolts meet, so it shows where shots go.
// It is drawn on top of everything and flashes red when a shot hits.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export function createReticle(ship) {
  const W = CONFIG.weapons;
  const dist = W.convergence;
  const r = dist * Math.tan((W.reticleAngleDeg * Math.PI) / 180); // ring radius in metres
  const mat = new THREE.MeshBasicMaterial({
    color: 0x7dff6b, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false, fog: false });

  const g = new THREE.Group();
  g.position.set(0, 0, -dist);
  const parts = [
    new THREE.Mesh(new THREE.RingGeometry(r * 0.93, r, 48), mat),
    new THREE.Mesh(new THREE.CircleGeometry(r * 0.06, 12), mat),
  ];
  for (let i = 0; i < 4; i++) { // four short ticks pointing at the centre
    const t = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.07, r * 0.45), mat);
    const a = (i * Math.PI) / 2;
    t.position.set(Math.sin(a) * r * 1.3, Math.cos(a) * r * 1.3, 0);
    t.rotation.z = -a;
    parts.push(t);
  }
  for (const p of parts) { p.renderOrder = 1000; g.add(p); }
  ship.add(g);

  const normal = new THREE.Color(0x7dff6b), gimbalColor = new THREE.Color(0x35e0ff), hitColor = new THREE.Color(0xff3a2a);
  let flash = 0;
  return {
    object: g,
    hitFlash() { flash = 0.15; },
    update(dt, ctx) {
      flash = Math.max(0, flash - dt);
      // Cyan crosshair = gimbal on (cannons are auto-leading the locked target).
      mat.color.copy(flash > 0 ? hitColor : ctx && ctx.gimbalOn ? gimbalColor : normal);
      g.scale.setScalar(flash > 0 ? 1.25 : 1);
    },
  };
}
