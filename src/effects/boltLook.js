// ---------------------------------------------------------------------------
// boltLook.js - how a laser bolt looks (shared by your cannons and every AI ship's).
//
// The bolt itself: a white-hot core in a coloured glow that tapers to a point behind it, drawn by beams.js. The tail grows
// out of the gun. A PERFECT shot of yours is brighter, with two strands wound around it.
// Around it: a flash at the gun (with a few streaks, on other ships), fine sparks shed in flight, a pop at the end of its range, and on a hit
// a flash, a shock ring and streaks of hot metal thrown back off the surface.
// Looks only: the bolt's flight and hit test are untouched. Numbers: CONFIG.fx.bolt.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const EMBER = new THREE.Color(1, 0.5, 0.15), ZERO = new THREE.Vector3();

// speed = how fast the bolts leave the gun. own = your own guns: their flash is smaller, dimmer and further from your eyes.
export function createBoltLook(ctx, color, speed, own = false) {
  const B = CONFIG.fx.bolt, tint = new THREE.Color(color);
  const p = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const rnd = () => Math.random() - 0.5;

  // `count` streaks thrown out around the direction n: wide 0 = a narrow jet, 1 = the whole half in front of the surface
  function jet(at, count, fast, wide, c, inherit) {
    for (let i = 0; i < count; i++) {
      v.set(rnd(), rnd(), rnd()).normalize().multiplyScalar(wide).add(n).normalize().multiplyScalar(fast * (0.35 + 0.65 * Math.random())).add(inherit);
      ctx.beams.streak(at, v, c, B.streakWidth * (0.7 + 0.6 * Math.random()), B.streakLength * (0.6 + 0.8 * Math.random()), B.streakLife * (0.6 + 0.8 * Math.random()));
    }
  }

  return {
    setColor(hex) { tint.setHex(hex); },
    // Where a bolt is, for the lasers to move and beams.js to draw (never in the scene itself).
    make(b) { b.tint = tint; b.power = 1; b.perfect = false; b.flown = 0; b.phase = 0; b.trail = 0; return new THREE.Object3D(); },
    // A bolt leaves the gun. dir = its direction, inherit = the ship's velocity (the flash moves along with the ship).
    launch(b, dir, inherit, perfect = false) {
      b.flown = 0; b.trail = 0; b.phase = Math.random() * 6.28; b.perfect = perfect; b.power = perfect ? B.perfectPower : 1;
      ctx.beams.add(b);
      const s = Math.sqrt(b.mesh.scale.x), k = own ? B.ownMuzzle : 1;
      p.copy(b.mesh.position).addScaledVector(dir, own ? B.ownMuzzleAhead : 1);
      ctx.beams.flash(p, inherit, tint, B.muzzleSize * s * k, B.muzzleLife, (perfect ? 1.3 : 1) * k);
      if (!own) { n.copy(dir); jet(p, B.muzzleStreaks, 130, 0.35, tint, inherit); }
    },
    remove(b) { ctx.beams.remove(b); },
    // Each frame while a bolt flies: the tail grows, the glow ripples, fine sparks fall behind.
    fly(b, dt, vel) {
      b.flown += speed * dt; b.phase += dt * B.rippleHz * 6.283;
      b.trail += dt * B.trailRate * (b.perfect ? 1.6 : 1);
      while (b.trail >= 1) {
        b.trail -= 1;
        // dropped somewhere along the step just flown, drifting slowly sideways
        p.copy(b.mesh.position).addScaledVector(vel, -Math.random() * dt);
        v.set(rnd(), rnd(), rnd()).multiplyScalar(9).addScaledVector(vel, 0.03);
        ctx.sparks.emit(p, v, tint, B.trailSize * (0.6 + 0.8 * Math.random()), B.trailLife, 3);
      }
    },
    // End of range: a little pop (a firework that has burnt out).
    fizzle(b) { ctx.sparks.burst(b.mesh.position, B.fizzle, 25, tint, { size: B.trailSize * 1.4, life: 0.5, drag: 3 }); },
    // A hit on a ship. vel = the bolt's velocity, moving = the ship's: the flash stays on the ship.
    hit(b, point, vel, moving) {
      const s = Math.sqrt(b.mesh.scale.x), m = moving || ZERO, k = b.perfect ? 1.35 : 1;
      n.copy(vel).normalize().negate(); p.copy(point).addScaledVector(n, 1.5);   // (just off the hull, so that it is not half inside)
      ctx.beams.flash(p, m, tint, B.hitFlash * s * k, 0.2);
      ctx.beams.ring(p, m, tint, B.hitRing * s * k, 0.38, 0.65);
      jet(p, Math.round(B.hitStreaks * k), 95, 0.95, tint, m);
      ctx.sparks.burst(p, Math.round(B.hitSparks * k), 45, tint, { size: B.hitSize, life: 0.8, drag: 2.5, hueJitter: 0.08, inherit: m });
    },
    // A splat on rock or metal. normal = straight out of the surface: the streaks and glowing chips fly off it.
    splat(b, point, normal) {
      const s = Math.sqrt(b.mesh.scale.x);
      n.copy(normal); p.copy(point).addScaledVector(n, 1);
      ctx.beams.flash(p, ZERO, tint, B.hitFlash * 0.8 * s, 0.18);
      ctx.beams.ring(p, ZERO, tint, B.hitRing * 0.6 * s, 0.3, 0.6);
      jet(p, B.rockStreaks, 80, 0.8, EMBER, ZERO);
      for (let i = 0; i < B.rockChips; i++) { v.set(rnd(), rnd(), rnd()).multiplyScalar(45).addScaledVector(n, 10 + 25 * Math.random()); ctx.sparks.emit(p, v, EMBER, B.hitSize * 0.6, 0.6 + 0.7 * Math.random(), 1.6); }
    },
  };
}
