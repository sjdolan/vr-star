// ---------------------------------------------------------------------------
// backingDrones.js - the BACKING VOCALS upgrade: one to three little drones that circle in front of your ship and fire by
// themselves on every offbeat (the "and" between two beats). Numbers: CONFIG.backing; how many: CONFIG.rhythm.tricks.backing.
//
// They shoot at your locked target, else at the nearest enemy near your nose, through your own lasers (lasers.fireBolt), so
// their hits and kills are yours. All of them are one InstancedMesh: a single draw call.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { ITEMS } from '../run/items.js';
import { solveLead } from './lead.js';

const OFFBEATS = [1, 3, 5, 7];   // of the bar's 8 half beats (rhythm.slotReady)

function droneShape(color) {   // a bright core in a dark ring, like a loudspeaker
  const paint = (geo, hex) => {
    const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); geo.deleteAttribute('uv');
    return geo;
  };
  const core = paint(new THREE.OctahedronGeometry(0.5), color), ring = paint(new THREE.TorusGeometry(0.85, 0.16, 6, 14).toNonIndexed(), 0x5b4a8a);
  const shape = mergeGeometries([core, ring]);
  core.dispose(); ring.dispose();
  return shape;
}

export function createBackingDrones(ship, ctx, lasers, audio) {
  const C = CONFIG.backing, MAX = ITEMS.backing.max;
  const mesh = new THREE.InstancedMesh(droneShape(C.color), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), MAX);
  mesh.frustumCulled = false; mesh.visible = false; mesh.userData.noInk = true;
  ship.add(mesh);

  const at = Array.from({ length: MAX }, () => new THREE.Vector3());   // where each drone is, in the ship's space
  const from = new THREE.Vector3(), aim = new THREE.Vector3(), nose = new THREE.Vector3(), to = new THREE.Vector3();
  const m = new THREE.Matrix4(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), axis = new THREE.Vector3(0, 0, 1);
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
    if (!t) return;
    const W = CONFIG.weapons, v = ctx.flight.state.velocity, damage = CONFIG.rhythm.damageMult * C.share;
    let fired = false;
    for (let i = 0; i < n; i++) {
      ship.localToWorld(from.copy(at[i]));
      if (solveLead(aim, from, v, t.position, t.velocity, W.boltSpeed, W.boltLife) <= 0) continue;
      lasers.fireBolt(from, aim.normalize(), v, damage, C.boltScale); fired = true;
    }
    if (fired) { pulse = 1; audio.enemyLaser(0.3); }
  }

  return {
    name: 'backingDrones', mesh,
    update(dt) {
      const n = Math.min(MAX, CONFIG.rhythm.tricks.backing);
      const on = n > 0 && ctx.game.state === 'playing' && !ctx.player.dead && ctx.rhythm.started;
      mesh.visible = on;
      if (!on) return;
      angle += dt * Math.PI * 2 / C.turnTime; pulse = Math.max(0, pulse - dt * 5);
      const wide = Math.max(1, (ctx.player.radius || 5) / 8);   // (a corvette or a destroyer: further out)
      mesh.count = n;
      for (let i = 0; i < n; i++) {
        const a = angle + i * Math.PI * 2 / n;
        at[i].set(Math.cos(a) * C.orbit * wide, Math.sin(a) * C.orbit * 0.6 * wide, -C.ahead * wide);
        mesh.setMatrixAt(i, m.compose(at[i], turn.setFromAxisAngle(axis, a), size.setScalar(C.size * (1 + pulse * 0.5))));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (ctx.rhythm.slotReady(beat, OFFBEATS)) fire(n);
    },
  };
}
