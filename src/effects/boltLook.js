// ---------------------------------------------------------------------------
// boltLook.js - how a laser bolt looks (shared by your cannons and every AI ship's).
//
// A white-hot core, a thick coloured glow that streaks back behind the bolt and throbs as it flies,
// and a faint wide halo so bolts read from far away. While flying, each bolt sheds sparks (the
// firework trail); at the end of its range it fizzles in a little pop of sparks; on a hit it sprays.
// Looks only: the bolt's flight and hit test are untouched. Numbers: CONFIG.fx.bolt.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export function createBoltLook(length, color, warmMeshes = []) {
  const B = CONFIG.fx.bolt;
  const coreGeo = new THREE.BoxGeometry(B.core, B.core, length);
  // The glow and halo are longer than the bolt and shifted back (+Z = behind), so the head stays where the bolt is.
  const glowGeo = new THREE.BoxGeometry(B.glow, B.glow, length * B.glowTail).translate(0, 0, length * (B.glowTail - 1) / 2);
  const haloGeo = new THREE.BoxGeometry(B.halo, B.halo, length * B.haloTail).translate(0, 0, length * (B.haloTail - 1) / 2);
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const glowMat = new THREE.MeshBasicMaterial({ color, opacity: 0.6, ...add });
  const haloMat = new THREE.MeshBasicMaterial({ color, opacity: 0.16, ...add });
  warmMeshes.push([coreGeo, coreMat], [glowGeo, glowMat], [haloGeo, haloMat]);
  const sparkColor = new THREE.Color(color);
  const p = new THREE.Vector3(), v = new THREE.Vector3();

  const look = {
    glowMat, haloMat, sparkColor,
    setColor(hex) { glowMat.color.setHex(hex); haloMat.color.setHex(hex); sparkColor.setHex(hex); },
    // A bolt's mesh (a Group pointing along -Z). b.glow is kept for the pulse.
    make(b) {
      const m = new THREE.Group();
      b.glow = new THREE.Mesh(glowGeo, glowMat); b.core = new THREE.Mesh(coreGeo, coreMat); b.halo = new THREE.Mesh(haloGeo, haloMat);
      m.add(b.core, b.glow, b.halo);
      b.phase = Math.random() * 6.28; b.trail = 0;
      return m;
    },
    // Each frame while a bolt flies: throb the glow, shed trail sparks. vel = the bolt's velocity.
    fly(b, dt, sparks, vel) {
      b.phase += dt * B.pulseHz * 6.283;
      // far away, the bolt is drawn thicker so it never shrinks below a few pixels (CONFIG.fx.bolt.farDist)
      const far = sparks ? Math.max(1, b.mesh.position.distanceTo(sparks.eye) / B.farDist) : 1;
      const s = (1 + B.pulseAmp * Math.sin(b.phase)) * far;
      b.glow.scale.set(s, s, 1); b.halo.scale.set(far, far, 1); b.core.scale.set(far, far, 1);
      if (!sparks) return;
      b.trail += dt * B.trailRate;
      while (b.trail >= 1) {
        b.trail -= 1;
        // dropped somewhere along the step just flown, drifting slowly sideways
        p.copy(b.mesh.position).addScaledVector(vel, -Math.random() * dt);
        v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14).addScaledVector(vel, 0.04);
        sparks.emit(p, v, sparkColor, B.trailSize * b.mesh.scale.x, B.trailLife, 3);
      }
    },
    // End of range: a little pop (a firework that has burnt out).
    fizzle(b, sparks) { if (sparks) sparks.burst(b.mesh.position, B.fizzle, 25, sparkColor, { size: B.trailSize * 1.3, life: 0.55, drag: 3 }); },
    // A hit on a ship: a spray of sparks (white-hot, cooling to the bolt colour).
    hit(point, sparks, scale = 1) { if (sparks) sparks.burst(point, Math.round(B.hitSparks * scale), 60, sparkColor, { size: B.hitSize, life: 0.9, drag: 2.5, hueJitter: 0.08 }); },
  };
  return look;
}
