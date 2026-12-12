// ---------------------------------------------------------------------------
// drones.js - the "Wasp" practice drone: a small original flying target.
//
// It wanders on a lazy winding path, takes a few laser hits, then blows up and
// a replacement appears. It does not shoot back (enemy AI comes in milestone 3).
// A red bracket marks each drone so it is easy to spot against the stars.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const D = CONFIG.drones;
const DEG = Math.PI / 180;
const rand = (a, b) => a + Math.random() * (b - a);

export function markerTexture(color = '#ff3a2a', selected = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = color; g.lineWidth = selected ? 11 : 8; g.lineCap = 'square';
  if (selected) { // little diamond in the middle marks the locked target
    g.beginPath(); g.moveTo(64, 54); g.lineTo(74, 64); g.lineTo(64, 74); g.lineTo(54, 64); g.closePath(); g.stroke();
  }
  const a = 14, b = 44; // corner bracket arms
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    g.beginPath();
    g.moveTo(64 + sx * 52, 64 + sy * (52 - b + a));
    g.lineTo(64 + sx * 52, 64 + sy * 52);
    g.lineTo(64 + sx * (52 - b + a), 64 + sy * 52);
    g.stroke();
  }
  return new THREE.CanvasTexture(c);
}

// The drone's body: a flat diamond hull, a pointed nose, two swept wings with
// glowing tips, and a hot core on top.
function buildDroneModel() {
  const root = new THREE.Group();
  const hull = new THREE.MeshLambertMaterial({ color: 0x8a93a6, emissive: 0x1a1f2b, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: 0x3b4252, emissive: 0x0d1018, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ color: 0xff5a2a, toneMapped: false });

  const body = new THREE.Mesh(new THREE.OctahedronGeometry(2.4), hull);
  body.scale.set(1, 0.55, 1.5);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.4, 4), dark);
  nose.rotation.x = -Math.PI / 2; nose.position.z = -4.6;
  root.add(body, nose);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.18, 2.2), dark);
    wing.position.set(s * 3.6, -0.1, 0.9);
    wing.rotation.set(0, s * 0.5, s * -0.28);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), glow);
    tip.position.set(s * 5.7, -0.5, 2.3);
    root.add(wing, tip);
  }
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), glow);
  core.position.set(0, 0.7, 0.4);
  root.add(core);
  return { root, hullMats: [hull, dark] };
}

export function createDrones(scene, ctx) {
  const markerMat = new THREE.SpriteMaterial({
    map: markerTexture(), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const selectedMat = new THREE.SpriteMaterial({
    map: markerTexture('#ffd21a', true), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), axisX = new THREE.Vector3(1, 0, 0),
    axisY = new THREE.Vector3(0, 1, 0), axisZ = new THREE.Vector3(0, 0, 1);

  function makeDrone() {
    const { root, hullMats } = buildDroneModel();
    const marker = new THREE.Sprite(markerMat);
    marker.renderOrder = 998;
    root.add(marker);
    scene.add(root);
    const drone = {
      name: 'WASP', maxHealth: D.health,
      position: root.position, radius: D.hitRadius, dead: true, health: 0,
      // Called by the targeting system: the selected drone gets a yellow bracket.
      setSelected(on) { drone.selected = on; marker.material = on ? selectedMat : markerMat; },
      root, marker, hullMats, flash: 0, respawnIn: 0, // starts "dead" so it respawns straight away
      velocity: new THREE.Vector3(), // metres per second, world space (the lead indicator reads this)
      heading: new THREE.Quaternion(), speed: 70, phase: Math.random() * 10, bank: 0,
      hit(damage, point) {
        if (drone.dead) return;
        drone.health -= damage;
        drone.flash = 0.1;
        if (drone.health <= 0) destroy(drone);
      },
    };
    return drone;
  }

  function destroy(drone) {
    drone.dead = true;
    drone.setSelected(false);
    drone.root.visible = false;
    drone.respawnIn = D.respawnDelay;
    ctx.explosions.spawn(drone.position, 1);
    ctx.entities.emit('droneDestroyed', { drone });
  }

  // Place a drone somewhere ahead of the player, inside a cone around the nose.
  function spawn(drone) {
    const cone = D.spawnConeDeg * DEG;
    const ang = rand(0, cone), spin = rand(0, Math.PI * 2);
    tmpV.set(Math.sin(ang) * Math.cos(spin), Math.sin(ang) * Math.sin(spin), -Math.cos(ang))
      .multiplyScalar(rand(D.spawnMin, D.spawnMax)).applyQuaternion(ctx.ship.quaternion);
    drone.position.copy(ctx.ship.position).add(tmpV);
    drone.heading.setFromEuler(new THREE.Euler(rand(-1, 1), rand(0, Math.PI * 2), 0));
    drone.speed = rand(D.minSpeed, D.maxSpeed);
    drone.health = D.health;
    drone.dead = false;
    drone.root.visible = true;
  }

  const drones = [];
  for (let i = 0; i < D.count; i++) {
    const d = makeDrone();
    drones.push(d);
    ctx.targets.push(d);
  }

  return {
    drones,
    update(dt, ctx) {
      const markerSize = Math.tan(D.markerSizeDeg * DEG);
      for (const d of drones) {
        if (d.dead) {
          d.respawnIn -= dt;
          if (d.respawnIn <= 0) spawn(d);
          continue;
        }
        // Wander: gentle, always-changing turns, so the path winds about.
        const t = ctx.elapsed + d.phase;
        const yawRate = 0.5 * Math.sin(t * 0.37) + 0.3 * Math.sin(t * 0.91);
        const pitchRate = 0.25 * Math.sin(t * 0.53 + 1.3);
        tmpQ.setFromAxisAngle(axisY, yawRate * dt); d.heading.multiply(tmpQ);
        tmpQ.setFromAxisAngle(axisX, pitchRate * dt); d.heading.multiply(tmpQ);
        d.heading.normalize();
        tmpV.set(0, 0, -1).applyQuaternion(d.heading);
        d.position.addScaledVector(tmpV, d.speed * dt);
        d.velocity.copy(tmpV).multiplyScalar(d.speed);

        // Look: face the way it flies and bank into turns.
        d.bank += (yawRate * 1.2 - d.bank) * Math.min(1, dt * 3);
        d.root.quaternion.copy(d.heading);
        tmpQ.setFromAxisAngle(axisZ, d.bank); d.root.quaternion.multiply(tmpQ);

        // Hit flash: the hull glows white for a moment.
        d.flash = Math.max(0, d.flash - dt);
        for (const m of d.hullMats) m.emissive.setScalar(d.flash > 0 ? 0.9 : 0.08);

        // Bracket keeps the same apparent size on screen, hidden when very close.
        const dist = d.position.distanceTo(ctx.ship.position);
        d.marker.visible = dist > 40;
        d.marker.scale.setScalar(dist * markerSize * (d.selected ? 1.25 : 1));

        // Too far away? Bring it back near the player.
        if (dist > D.leaveDistance) spawn(d);
      }
    },
  };
}
