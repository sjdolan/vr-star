// ---------------------------------------------------------------------------
// explosions.js - a burst of glowing sparks plus a quick flash, in world space.
// Call explosions.spawn(position, size). It cleans itself up when finished.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createExplosions(scene) {
  const tex = dotTexture();
  const live = new Set();
  const COUNT = 70;
  const LIFE = 1.3;
  const FLASH_LIFE = 0.4;

  // count = number of sparks (a small puff uses few), life = seconds before it vanishes.
  function spawn(position, size = 1, count = COUNT, life = LIFE) {
    // Sparks
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos.set([position.x, position.y, position.z], i * 3);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
        .multiplyScalar((15 + Math.random() * 75) * size);
      vel.set([v.x, v.y, v.z], i * 3);
      c.setHSL(0.02 + Math.random() * 0.1, 1, 0.55 + Math.random() * 0.2);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 7 * size, map: tex, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    // Flash
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xffd9a0, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false }));
    flash.position.copy(position);
    scene.add(points, flash);
    live.add({ points, flash, pos, vel, age: 0, size, count, life, small: count < COUNT });
  }

  return {
    spawn,
    update(dt) {
      for (const e of live) {
        e.age += dt;
        if (e.age > e.life) {
          scene.remove(e.points, e.flash);
          e.points.geometry.dispose(); e.points.material.dispose(); e.flash.material.dispose();
          live.delete(e);
          continue;
        }
        const drag = Math.exp(-1.8 * dt);
        for (let i = 0; i < e.count * 3; i++) { e.pos[i] += e.vel[i] * dt; e.vel[i] *= drag; }
        e.points.geometry.attributes.position.needsUpdate = true;
        e.points.material.opacity = 1 - e.age / e.life;
        const f = e.age / (e.small ? 0.12 : FLASH_LIFE);
        e.flash.visible = f < 1;
        e.flash.scale.setScalar((20 + 70 * f) * e.size);
        e.flash.material.opacity = Math.max(0, 1 - f);
      }
    },
  };
}
