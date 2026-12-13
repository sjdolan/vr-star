// ---------------------------------------------------------------------------
// stars.js - the star sphere and the drifting "speed dust".
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

// A few thousand stars on a huge sphere. The sphere is moved to the ship every
// frame, so you can never fly toward or away from a star: the sky feels infinite.
export function createStars(scene) {
  const n = CONFIG.world.starCount;
  const R = CONFIG.world.starRadius;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const z = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const s = Math.sqrt(1 - z * z);
    pos.set([Math.cos(a) * s * R, z * R, Math.sin(a) * s * R], i * 3);
    const b = 0.3 + 0.7 * Math.pow(Math.random(), 3);                    // mostly dim, a few bright
    c.setHSL([0.6, 0.12, 0.08][Math.floor(Math.random() * 3)], 0.5, b * 0.9);  // blue, white or warm tints
    c.toArray(col, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, depthWrite: false, fog: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = -20; // drawn first, so the planet (which has no star-blocking depth far away) paints over it
  scene.add(points);
  return {
    object: points,
    update(dt, ctx) { points.position.copy(ctx.ship.position); },
  };
}

// Dust specks around the ship, drawn as short streaks that stretch with speed.
// Specks that fall behind are recycled to the front (wrapped inside a cube).
export function createDust(scene) {
  const n = CONFIG.world.dustCount;
  const box = CONFIG.world.dustBox;
  const half = box / 2;
  const base = new Float32Array(n * 3);          // world position of each speck
  for (let i = 0; i < n * 3; i++) base[i] = (Math.random() - 0.5) * box;
  const verts = new Float32Array(n * 6);         // 2 ends per streak
  const cols = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    cols.set([0.7, 0.8, 1.0], i * 6);            // head: bright
    cols.set([0, 0, 0], i * 6 + 3);              // tail: black = invisible when additive
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const mat = new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  scene.add(lines);

  const wrap = (v) => ((((v + half) % box) + box) % box) - half;

  return {
    object: lines,
    update(dt, ctx) {
      const p = ctx.ship.position;
      const f = ctx.flight.state.velDir; // streaks show where you are really travelling
      const len = 0.15 + ctx.flight.state.velSpeed * 0.012; // streak length grows with speed
      for (let i = 0; i < n; i++) {
        const x = p.x + wrap(base[i * 3] - p.x);
        const y = p.y + wrap(base[i * 3 + 1] - p.y);
        const z = p.z + wrap(base[i * 3 + 2] - p.z);
        verts[i * 6] = x; verts[i * 6 + 1] = y; verts[i * 6 + 2] = z;
        verts[i * 6 + 3] = x - f.x * len; verts[i * 6 + 4] = y - f.y * len; verts[i * 6 + 5] = z - f.z * len;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
