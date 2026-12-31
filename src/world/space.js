// ---------------------------------------------------------------------------
// space.js - landmarks: a sun and asteroids (the planet is in planet.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { cullEach } from '../render/cullInstances.js';
import { createSphereField } from './sphereField.js';
import { nearStation } from './keepout.js';
import { addSkyObjects } from './sky.js';
import { rand } from './random.js';

const W = CONFIG.world;
const A = CONFIG.asteroids;

// Soft round glow drawn on a canvas (no image files needed).
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,240,1)');
  grad.addColorStop(0.12, 'rgba(255,240,200,1)');
  grad.addColorStop(0.3, 'rgba(255,190,100,0.35)');
  grad.addColorStop(1, 'rgba(255,140,60,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// A proper rock: a finely subdivided sphere shaped by layered noise (big lumps, bumps, grit) with impact craters,
// darker in the crater floors and in the crevices (vertex colours). ~700 triangles, shared by every asteroid.
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf), L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), L(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
           L(L(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), L(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w);
}
export function rockGeometry(ice = false) {
  const g = new THREE.IcosahedronGeometry(1, ice ? 2 : 4);   // ice: fewer, flatter facets (drawn flat-shaded, like cut crystal)
  const p = g.attributes.position, colors = new Float32Array(p.count * 3);
  const craters = [];
  for (let i = 0; i < 7; i++) craters.push({ d: new THREE.Vector3(rnd(1), rnd(1), rnd(1)).normalize(), ang: 0.22 + rand() * 0.3, depth: 0.05 + rand() * 0.09 });
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1 + (ice ? 0.5 : 0.34) * (vnoise(v.x * 1.4 + 5, v.y * 1.4, v.z * 1.4) - 0.5) + 0.14 * (vnoise(v.x * 3.3, v.y * 3.3 + 2, v.z * 3.3) - 0.5) + 0.05 * (vnoise(v.x * 8, v.y * 8, v.z * 8 + 4) - 0.5);
    let shade = 0.8 + 0.5 * vnoise(v.x * 5 + 9, v.y * 5, v.z * 5);
    for (const c of craters) {
      const a = Math.acos(Math.min(1, v.dot(c.d))) / c.ang;
      if (a < 1) { r -= c.depth * (1 - a * a); shade *= 0.72 + 0.28 * a; }
      else if (a < 1.25) r += c.depth * 0.25 * (1 - (a - 1) / 0.25); // raised rim
    }
    if (ice) shade = 0.85 + 0.25 * vnoise(v.x * 3, v.y * 3 + 7, v.z * 3);
    p.setXYZ(i, v.x * r, v.y * r * (ice ? 1.15 : 0.85), v.z * r);
    colors[i * 3] = shade; colors[i * 3 + 1] = shade * 0.97; colors[i * 3 + 2] = shade * 0.94;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export function createSpace(scene) {
  // Light: the sun, plus a faint fill so shadowed sides are not pure black (per map: CONFIG.world.light).
  const LT = W.light, SUN_DIR = new THREE.Vector3(...W.sunDir).normalize();
  const sun = new THREE.DirectionalLight(LT.sun, LT.sunIntensity);
  sun.position.copy(SUN_DIR).multiplyScalar(100);
  scene.add(sun, new THREE.HemisphereLight(LT.sky, LT.ground, LT.hemi));

  // Sky group: the sun glow rides along with the ship so they stay "infinitely" far away.
  const sky = new THREE.Group();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: LT.glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  glow.scale.setScalar(LT.glowSize);
  glow.position.copy(SUN_DIR).multiplyScalar(W.sunDistance);
  sky.add(glow);
  addSkyObjects(sky, W.sky || [], SUN_DIR);   // moons, extra suns, nebula (per map)
  scene.add(sky);

  // Asteroids: one InstancedMesh = one draw call for all of them.
  const ice = A.style === 'ice';
  const rockMat = ice ? new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 70, specular: 0x8fb4d0, emissive: 0x15304a })
    : new THREE.MeshLambertMaterial({ vertexColors: true });
  const rocks = new THREE.InstancedMesh(rockGeometry(ice), rockMat, W.asteroidCount);
  cullEach(rocks);
  const field = W.asteroidFieldSize;
  const rock = [];
  const col = new THREE.Color();
  for (let i = 0; i < W.asteroidCount; i++) {
    let pos;
    const scale = A.scaleMin + Math.pow(rand(), A.scalePow) * (A.scaleMax - A.scaleMin);
    do { pos = new THREE.Vector3(rnd(field), rnd(field), rnd(field)); } while (pos.length() < 120 || nearStation(pos, scale)); // clear start area, and well away from the station
    rock.push({
      pos,
      scale,
      radius: 0, // filled in below
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * 6, rand() * 6, rand() * 6)),
    });
    rocks.setColorAt(i, col.setHSL(A.color[0], A.color[1], A.color[2] + rand() * A.color[3]));
  }
  scene.add(rocks);
  for (const r of rock) r.radius = r.scale * CONFIG.asteroids.solidRadius;

  const dummy = new THREE.Object3D();
  const half = field / 2;
  const wrap = (v) => ((((v + half) % field) + field) % field) - half;

  // Solid-rock info for collisions, shared with lasers, the AI and the collision system.
  const asteroids = createSphereField(rock, field, CONFIG.asteroids.damageScale);

  return {
    asteroids,
    update(dt, ctx) {
      const s = ctx.ship.position;
      sky.position.copy(s);
      // Re-place each asteroid so the nearest copy is always inside the cube around the ship.
      for (let i = 0; i < rock.length; i++) {
        const r = rock[i];
        dummy.position.set(s.x + wrap(r.pos.x - s.x), s.y + wrap(r.pos.y - s.y), s.z + wrap(r.pos.z - s.z));
        dummy.quaternion.copy(r.quat);
        dummy.scale.setScalar(r.scale);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);
      }
      rocks.instanceMatrix.needsUpdate = true;
    },
  };
}

const rnd = (size) => (rand() - 0.5) * size;
