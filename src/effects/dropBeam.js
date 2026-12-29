// ---------------------------------------------------------------------------
// dropBeam.js - how THE DROP looks (a relic, run/relics.js; the hits are in weapons/lasers.js): one huge beam from under your nose to
// wherever it stopped, white-hot in the middle, that swells at once and then thins out to nothing.
//   ctx.dropBeam.fire(end, level)   end = where it stopped (world), level 0..1 = how full the charge was
//   ctx.dropBeam.start(out)         where on your ship it comes out (world)
// The near end stays on your ship while the beam fades, so you never fly through it. One mesh, one draw call, plain material (it
// works in both renderers), drawn only while it burns. Looks only. Numbers: CONFIG.fx.drop.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Nested open tubes along +z (0 = your ship, 1 = the far end), brightest inside. They add up, so the edge is soft.
function tubes(layers, color) {
  const pos = [], col = [], idx = [], N = 20, stops = [[0, 0], [0.012, 0.35], [0.05, 1], [1, 0.75]], c = new THREE.Color();
  for (const [r, glow, white] of layers) {
    const base = pos.length / 3;
    c.set(color).lerp(new THREE.Color(0xffffff), white).multiplyScalar(glow);
    for (const [z, k] of stops) for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; pos.push(Math.cos(a) * r, Math.sin(a) * r, z); col.push(c.r * k, c.g * k, c.b * k); }
    for (let s = 0; s < stops.length - 1; s++) for (let i = 0; i < N; i++) { const a = base + s * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

export function createDropBeam(scene, ship) {
  const D = CONFIG.fx.drop, W = CONFIG.weapons;
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });   // (front faces only: from inside you see nothing)
  const mesh = new THREE.Mesh(tubes(D.layers, D.color), mat);
  mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.userData.noInk = true;
  scene.add(mesh);
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  let age = Infinity, size = 1;
  const api = {
    mesh,
    start(out) { return ship.localToWorld(out.set(0, W.gunOffset.y + D.start.y, W.gunOffset.z + D.start.z)); },
    fire(end, level = 1) { to.copy(end); age = 0; size = 0.45 + 0.55 * level; },
    update(dt) {
      if (age >= D.life) { mesh.visible = false; return; }
      const f = age / D.life, swell = Math.min(1, 0.4 + f * 9), thin = 1 - f * f; age += dt;
      api.start(from);
      mesh.position.copy(from); mesh.lookAt(to);
      const r = D.radius * size * swell * thin; mesh.scale.set(r, r, Math.max(1, from.distanceTo(to)));
      mat.opacity = Math.pow(1 - f, 1.3); mesh.visible = true;
    },
  };
  return api;
}
