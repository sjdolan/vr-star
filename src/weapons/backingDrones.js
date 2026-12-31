// ---------------------------------------------------------------------------
// backingDrones.js - the BACKING VOCALS upgrade: one to three little drones that circle in front of your ship and fire by
// themselves on every offbeat (the "and" between two beats). Numbers: CONFIG.backing; how many: CONFIG.rhythm.tricks.backing.
//
// They shoot at your locked target, else at the nearest enemy near your nose, through your own lasers (lasers.fireBolt), so
// their hits and kills are yours. What they look like: backingDroneModels.js. All of them together are two instanced meshes (hull
// and lights) and the ink outline: three draw calls, however many fly.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { ITEMS } from '../run/items.js';
import { solveLead } from './lead.js';
import { tex } from '../enemies/shipModels.js';
import { buildWingman, buildTripod, buildManta } from './backingDroneModels.js';

const OFFBEATS = [1, 3, 5, 7];   // of the bar's 8 half beats (rhythm.slotReady)

export function createBackingDrones(ship, ctx, lasers, audio) {
  const C = CONFIG.backing, MAX = ITEMS.backing.max;
  const shape = { wingman: buildWingman, tripod: buildTripod, manta: buildManta }[C.model](C.color);
  const paint = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, emissive: 0x505050 }); paint.userData.paintGlow = true;   // (inkStyle.js)
  const mesh = new THREE.InstancedMesh(shape.hull, paint, MAX);
  const neon = new THREE.InstancedMesh(shape.neon, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }), MAX);
  neon.instanceMatrix = mesh.instanceMatrix; mesh.add(neon);
  mesh.frustumCulled = neon.frustumCulled = false; mesh.visible = false;
  ship.add(mesh);

  const at = Array.from({ length: MAX }, () => new THREE.Vector3());   // where each drone is, in the ship's space
  const from = new THREE.Vector3(), aim = new THREE.Vector3(), nose = new THREE.Vector3(), to = new THREE.Vector3();
  const m = new THREE.Matrix4(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), spot = new THREE.Vector3();
  const AHEAD = new THREE.Vector3(0, 0, -1), look = new THREE.Vector3(0, 0, -1), want = new THREE.Vector3(), roll = new THREE.Quaternion();
  const beat = {};   // (rhythm.slotReady remembers the last offbeat in here)
  let angle = 0, pulse = 0;

  const cone = Math.cos(C.coneDeg * Math.PI / 180);
  const hostile = (t) => t && !t.dead && t.active !== false && !t.held && !t.ore && t.team !== ctx.player.team && !!t.velocity;
  function inReach(t) {   // -> how far away, or Infinity if a drone cannot fire at it
    to.copy(t.position).sub(ship.position);
    const d = to.length();
    return d <= C.range && to.dot(nose) >= d * cone ? d : Infinity;
  }
  function pickTarget() {
    const locked = ctx.targeting && ctx.targeting.selected;
    if (hostile(locked) && inReach(locked) < Infinity) return locked;
    let best = null, near = Infinity;
    for (const t of ctx.targets) { if (!hostile(t)) continue; const d = inReach(t); if (d < near) { near = d; best = t; } }
    return best;
  }

  function fire(n) {
    nose.set(0, 0, -1).applyQuaternion(ship.quaternion);
    const t = pickTarget();
    aimed = t;
    if (!t) return;
    want.copy(t.position); ship.worldToLocal(want).normalize();   // they turn their noses towards it
    const W = CONFIG.weapons, v = ctx.flight.state.velocity, damage = CONFIG.rhythm.damageMult * C.share;
    let fired = false;
    for (let i = 0; i < n; i++) {
      ship.localToWorld(from.copy(at[i]).addScaledVector(look, C.size * 1.5));   // (from the muzzle)
      if (solveLead(aim, from, v, t.position, t.velocity, W.boltSpeed, W.boltLife) <= 0) continue;
      lasers.fireBolt(from, aim.normalize(), v, damage, C.boltScale); fired = true;
    }
    if (fired) { pulse = 1; audio.enemyLaser(0.3); }
  }

  let aimed = null;   // what they shot at last
  const target = () => (hostile(aimed) ? aimed : null);

  return {
    name: 'backingDrones', mesh,
    update(dt) {
      const n = Math.min(MAX, CONFIG.rhythm.tricks.backing);
      const on = n > 0 && ctx.game.state === 'playing' && !ctx.player.dead && ctx.rhythm.started;
      mesh.visible = on;
      if (!on) return;
      angle += dt * Math.PI * 2 / C.turnTime; pulse = Math.max(0, pulse - dt * 5);
      const wide = Math.max(1, (ctx.player.radius || 5) / 8);   // (a corvette or a destroyer: further out)
      mesh.count = neon.count = n;
      if (!target()) want.copy(AHEAD);
      look.lerp(want, 1 - Math.exp(-dt * 6)).normalize();
      for (let i = 0; i < n; i++) {
        const a = angle + i * Math.PI * 2 / n;
        at[i].set(Math.cos(a) * C.orbit * wide, Math.sin(a) * C.orbit * 0.6 * wide, -C.ahead * wide);
        // nose at what it shoots at, leaning into its circle; a shot kicks it back a little
        turn.setFromUnitVectors(AHEAD, look).multiply(roll.setFromAxisAngle(AHEAD, Math.cos(a) * 0.35));
        spot.copy(at[i]).addScaledVector(look, -pulse * C.kick);
        mesh.setMatrixAt(i, m.compose(spot, turn, size.setScalar(C.size * (1 + pulse * 0.15))));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (ctx.rhythm.slotReady(beat, OFFBEATS)) fire(n);
    },
  };
}
