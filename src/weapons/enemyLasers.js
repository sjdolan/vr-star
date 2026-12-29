// ---------------------------------------------------------------------------
// enemyLasers.js - bolts fired by the enemy fighter.
//
// Same idea as the player's lasers (a straight line, checked from last position
// to this one so fast bolts cannot skip through), but these look for any ship (ctx.ships)
// that is NOT on the firing ship's team. Your own side is never hurt.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

import { createBoltLook } from '../effects/boltLook.js';
import { segmentHitShip } from '../world/shipShapes.js';

const FORWARD = new THREE.Vector3(0, 0, -1);

export function createEnemyLasers(ctx0, opts) {
  const look = createBoltLook(ctx0, opts.boltColor, opts.boltSpeed);   // src/effects/boltLook.js (looks only)
  const free = [], live = [];
  const prevV = new THREE.Vector3(), seg = new THREE.Vector3(), toC = new THREE.Vector3(), closest = new THREE.Vector3(), hitN = new THREE.Vector3();

  return {
    setColor(hex) { look.setColor(hex); },   // (a ship can change team colour between matches)
    // origin/dir in world space, inherit = the firing ship's velocity.
    // dmgMult / scale: rhythm mode makes the shots heavier (and fatter).
    // owner: whose this one bolt is, if one pool serves many guns (run/trenchGuns.js); otherwise update()'s owner.
    fire(origin, dir, inherit, dmgMult = 1, scale = 1, owner = null) {
      const b = free.pop() || (() => {
        const nb = { vel: new THREE.Vector3(), life: 0, dmg: 1 };
        nb.mesh = look.make(nb);
        return nb;
      })();
      b.mesh.position.copy(origin);
      b.mesh.quaternion.setFromUnitVectors(FORWARD, dir);
      b.vel.copy(dir).multiplyScalar(opts.boltSpeed).add(inherit);
      b.life = opts.boltLife; b.owner = owner;
      b.dmg = opts.damage * dmgMult;
      b.mesh.scale.set(scale, scale, scale > 1 ? 1.3 : 1);
      look.launch(b, dir, inherit);
      live.push(b);
    },
    clear() { for (const b of live) look.remove(b); free.push(...live); live.length = 0; },
    // owner = the ship these bolts belong to (its team decides who they can hurt).
    update(dt, ctx, whose) {
      for (let i = live.length - 1; i >= 0; i--) {
        const b = live[i], owner = b.owner || whose;
        b.life -= dt;
        const prevX = b.mesh.position.x, prevY = b.mesh.position.y, prevZ = b.mesh.position.z;
        b.mesh.position.addScaledVector(b.vel, dt);
        let hit = false;
        // Rocks block bolts.
        const rockU = ctx.solids ? ctx.solids.segmentHit(prevV.set(prevX, prevY, prevZ), b.mesh.position, hitN) : -1;
        // Ships move too, so test against where each one is now.
        seg.set(b.mesh.position.x - prevX, b.mesh.position.y - prevY, b.mesh.position.z - prevZ);
        const len2 = seg.lengthSq();
        for (const p of ctx.ships) {
          if (p.dead || p === owner || p.team === owner.team) continue;
          const u = segmentHitShip(p, prevV.set(prevX, prevY, prevZ), seg);   // (big ships: their real box shape)
          if (u >= 0 && !(rockU >= 0 && rockU < u)) {
            closest.set(prevX, prevY, prevZ).addScaledVector(seg, u);
            if (b.dmg) p.hit(b.dmg, closest, { source: owner });   // (no damage: a picture of another player's bolt, src/net/)
            look.hit(b, closest, b.vel, p.velocity);
            hit = true;
            break;
          }
        }
        // Parts of a carrier (world/carrierBattle.js): no ships, but to be shot at
        if (!hit && ctx.parts && ctx.parts.length) for (const p of ctx.parts) {
          if (p.dead || p.team === owner.team || toC.copy(p.position).sub(b.mesh.position).lengthSq() > (p.radius + 40) ** 2) continue;
          const u = segmentHitShip(p, prevV.set(prevX, prevY, prevZ), seg);
          if (u < 0 || (rockU >= 0 && rockU < u)) continue;
          closest.set(prevX, prevY, prevZ).addScaledVector(seg, u);
          if (b.dmg) p.hit(b.dmg, closest, { source: owner });
          look.hit(b, closest, b.vel, p.velocity); hit = true; break;
        }
        if (!hit && rockU >= 0) {
          closest.set(prevX, prevY, prevZ).addScaledVector(seg.set(b.mesh.position.x - prevX, b.mesh.position.y - prevY, b.mesh.position.z - prevZ), rockU);
          look.splat(b, closest, hitN);
          ctx.entities.emit('rockHit', { point: closest.clone(), source: owner });
          hit = true;
        }
        if (!hit) { look.fly(b, dt, b.vel); if (b.life <= 0) look.fizzle(b); }
        if (hit || b.life <= 0) {
          look.remove(b);
          free.push(b);
          live[i] = live[live.length - 1];
          live.pop();
        }
      }
    },
  };
}
