// ---------------------------------------------------------------------------
// explosions.js - a burst of glowing sparks plus a quick flash, in world space.
// Call explosions.spawn(position, size, count, life). It cleans itself up when finished.
//
// All effects come from a fixed POOL of ready-made slots that are reused. Nothing
// is created or destroyed while playing: creating and throwing away materials every
// time made the graphics driver rebuild shaders (a visible stall) and fed the
// garbage collector (more stalls). Small puffs (rock splats) use the same slots.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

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
  const COUNT = 70;
  const LIFE = 1.3;
  const FLASH_LIFE = 0.4;
  const POOL = 24;

  const slots = [];
  for (let i = 0; i < POOL; i++) {
    const pos = new Float32Array(COUNT * 3), vel = new Float32Array(COUNT * 3), col = new Float32Array(COUNT * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 7, map: tex, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false; points.visible = false;
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xffd9a0, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false }));
    flash.visible = false;
    scene.add(points, flash);
    slots.push({ points, flash, geo, mat, pos, vel, col, active: false, age: 0, life: LIFE, size: 1, count: COUNT, small: false });
  }

  const c = new THREE.Color();
  function spawn(position, size = 1, count = COUNT, life = LIFE) {
    count = Math.min(count, COUNT);
    // A free slot, or else the oldest one still playing.
    let s = slots.find((x) => !x.active);
    if (!s) s = slots.reduce((a, b) => (b.age / b.life > a.age / a.life ? b : a));
    s.active = true; s.noFlash = false; s.age = 0; s.life = life; s.size = size; s.count = count; s.small = count < COUNT;
    for (let i = 0; i < count; i++) {
      s.pos[i * 3] = position.x; s.pos[i * 3 + 1] = position.y; s.pos[i * 3 + 2] = position.z;
      let vx = Math.random() - 0.5, vy = Math.random() - 0.5, vz = Math.random() - 0.5;
      const k = ((15 + Math.random() * 75) * size) / (Math.hypot(vx, vy, vz) || 1);
      s.vel[i * 3] = vx * k; s.vel[i * 3 + 1] = vy * k; s.vel[i * 3 + 2] = vz * k;
      c.setHSL(0.02 + Math.random() * 0.1, 1, 0.55 + Math.random() * 0.2);
      s.col[i * 3] = c.r; s.col[i * 3 + 1] = c.g; s.col[i * 3 + 2] = c.b;
    }
    s.geo.setDrawRange(0, count);
    s.geo.attributes.position.needsUpdate = true;
    s.geo.attributes.color.needsUpdate = true;
    s.mat.size = 7 * size; s.mat.opacity = 1;
    s.points.visible = true;
    s.flash.position.copy(position);
    s.flash.visible = true;
    // A ship blowing up also throws out a multicolour firework shell (src/effects/sparks.js).
    if (api.sparks && size >= 0.8 && !s.small) api.sparks.burst(position, Math.round(CONFIG.fx.boom.stars * Math.min(size, 2) / 1.8), 90 * size, c, { size: CONFIG.fx.boom.size * Math.min(size, 2) / 1.8, life: CONFIG.fx.boom.life, drag: 1.6, spread: 0.3, palette: shell });
  }
  const shell = [0xff5030, 0xffc040, 0xffffff, 0x60c0ff, 0xff60d0].map((h) => new THREE.Color(h));

  const api = {
    sparks: null,
    spawn,
    // Take the white flash off the explosion at this spot (a comic star takes its place: comicHits.js)
    noFlash(position) { for (const s of slots) if (s.active && s.age === 0 && s.flash.position.equals(position)) { s.noFlash = true; s.flash.visible = false; } },
    update(dt) {
      for (const s of slots) {
        if (!s.active) continue;
        s.age += dt;
        if (s.age > s.life) { s.active = false; s.points.visible = false; s.flash.visible = false; continue; }
        const drag = Math.exp(-1.8 * dt), n = s.count * 3;
        for (let i = 0; i < n; i++) { s.pos[i] += s.vel[i] * dt; s.vel[i] *= drag; }
        s.geo.attributes.position.needsUpdate = true;
        s.mat.opacity = 1 - s.age / s.life;
        const f = s.age / (s.small ? 0.12 : FLASH_LIFE);
        s.flash.visible = f < 1 && !s.noFlash;
        s.flash.scale.setScalar((20 + 70 * f) * s.size);
        s.flash.material.opacity = Math.max(0, 1 - f);
      }
    },
  };
  return api;
}
