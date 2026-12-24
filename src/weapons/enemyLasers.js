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

export function createEnemyLasers(scene, opts, warmMeshes = []) {
  const look = createBoltLook(7, opts.boltColor, warmMeshes);   // src/effects/boltLook.js (looks only)
  const free = [], live = [];
  const prevV = new THREE.Vector3(), seg = new THREE.Vector3(), toC = new THREE.Vector3(), closest = new THREE.Vector3();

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
      scene.add(b.mesh);
      live.push(b);
    },
    clear() { for (const b of live) scene.remove(b.mesh); free.push(...live); live.length = 0; },
    // owner = the ship these bolts belong to (its team decides who they can hurt).
    update(dt, ctx, whose) {
      for (let i = live.length - 1; i >= 0; i--) {
        const b = live[i], owner = b.owner || whose;
        b.life -= dt;
        const prevX = b.mesh.position.x, prevY = b.mesh.position.y, prevZ = b.mesh.position.z;
        b.mesh.position.addScaledVector(b.vel, dt);
        let hit = false;
        // Rocks block bolts.
        const rockU = ctx.solids ? ctx.solids.segmentHit(prevV.set(prevX, prevY, prevZ), b.mesh.position, null) : -1;
        // Ships move too, so test against where each one is now.
        seg.set(b.mesh.position.x - prevX, b.mesh.position.y - prevY, b.mesh.position.z - prevZ);
        const len2 = seg.lengthSq();
        for (const p of ctx.ships) {
          if (p.dead || p === owner || p.team === owner.team) continue;
          const u = segmentHitShip(p, prevV.set(prevX, prevY, prevZ), seg);   // (big ships: their real box shape)
          if (u >= 0 && !(rockU >= 0 && rockU < u)) {
            closest.set(prevX, prevY, prevZ).addScaledVector(seg, u);
            if (b.dmg) p.hit(b.dmg, closest, { source: owner });   // (no damage: a picture of another player's bolt, src/net/)
            look.hit(closest, ctx.sparks, b.mesh.scale.x);
            hit = true;
            break;
          }
        }
        if (!hit && rockU >= 0) {
          closest.set(prevX, prevY, prevZ).addScaledVector(seg.set(b.mesh.position.x - prevX, b.mesh.position.y - prevY, b.mesh.position.z - prevZ), rockU);
          ctx.explosions.spawn(closest, 0.12, 8, 0.35);
          ctx.entities.emit('rockHit', { point: closest.clone(), source: owner });
          hit = true;
        }
        if (!hit) { look.fly(b, dt, ctx.sparks, b.vel); if (b.life <= 0) look.fizzle(b, ctx.sparks); }
        if (hit || b.life <= 0) {
          scene.remove(b.mesh);
          free.push(b);
          live[i] = live[live.length - 1];
          live.pop();
        }
      }
    },
  };
}
