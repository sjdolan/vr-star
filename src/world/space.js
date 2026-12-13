// ---------------------------------------------------------------------------
// space.js - landmarks: a distant planet, a sun, asteroids and glowing gates.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createSphereField } from './sphereField.js';

const W = CONFIG.world;
const SUN_DIR = new THREE.Vector3(-0.5, 0.35, -0.75).normalize();
const PLANET_DIR = new THREE.Vector3(0.5, -0.05, -0.85).normalize();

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
function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 4);
  const p = g.attributes.position, colors = new Float32Array(p.count * 3);
  const craters = [];
  for (let i = 0; i < 7; i++) craters.push({ d: new THREE.Vector3(rnd(1), rnd(1), rnd(1)).normalize(), ang: 0.22 + Math.random() * 0.3, depth: 0.05 + Math.random() * 0.09 });
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1 + 0.34 * (vnoise(v.x * 1.4 + 5, v.y * 1.4, v.z * 1.4) - 0.5) + 0.14 * (vnoise(v.x * 3.3, v.y * 3.3 + 2, v.z * 3.3) - 0.5) + 0.05 * (vnoise(v.x * 8, v.y * 8, v.z * 8 + 4) - 0.5);
    let shade = 0.8 + 0.5 * vnoise(v.x * 5 + 9, v.y * 5, v.z * 5);
    for (const c of craters) {
      const a = Math.acos(Math.min(1, v.dot(c.d))) / c.ang;
      if (a < 1) { r -= c.depth * (1 - a * a); shade *= 0.72 + 0.28 * a; }
      else if (a < 1.25) r += c.depth * 0.25 * (1 - (a - 1) / 0.25); // raised rim
    }
    p.setXYZ(i, v.x * r, v.y * r * 0.85, v.z * r);
    colors[i * 3] = shade; colors[i * 3 + 1] = shade * 0.97; colors[i * 3 + 2] = shade * 0.94;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function createPlanet() {
  const g = new THREE.IcosahedronGeometry(W.planetRadius, 4);
  const p = g.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const a = new THREE.Color(0x2a5d8f), b = new THREE.Color(0xc9b27a), c = new THREE.Color(0xf2f2f2), tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / W.planetRadius, y = p.getY(i) / W.planetRadius, z = p.getZ(i) / W.planetRadius;
    const land = Math.sin(x * 5 + Math.sin(y * 4)) + Math.sin(z * 6 - y * 3) * 0.7 + Math.sin(y * 11 + x * 3) * 0.3;
    tmp.copy(land > 0.35 ? b : a);
    if (Math.abs(y) > 0.85) tmp.copy(c); // polar caps
    tmp.offsetHSL(0, 0, (Math.sin(x * 23 + z * 17) * 0.03));
    tmp.toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.position.copy(PLANET_DIR).multiplyScalar(W.planetDistance);
  return m;
}

export function createSpace(scene) {
  // Light: the sun, plus a faint blue fill so shadowed sides are not pure black.
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
  sun.position.copy(SUN_DIR).multiplyScalar(100);
  scene.add(sun, new THREE.HemisphereLight(0x6677aa, 0x151018, 0.7));

  // Sky group: planet + sun glow ride along with the ship so they stay "infinitely" far away.
  const sky = new THREE.Group();
  sky.add(createPlanet());
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  glow.scale.setScalar(1100);
  glow.position.copy(SUN_DIR).multiplyScalar(W.sunDistance);
  sky.add(glow);
  scene.add(sky);

  // Asteroids: one InstancedMesh = one draw call for all of them.
  const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const rocks = new THREE.InstancedMesh(rockGeometry(), rockMat, W.asteroidCount);
  rocks.frustumCulled = false;
  const field = W.asteroidFieldSize;
  const rock = [];
  const col = new THREE.Color();
  for (let i = 0; i < W.asteroidCount; i++) {
    let pos;
    do { pos = new THREE.Vector3(rnd(field), rnd(field), rnd(field)); } while (pos.length() < 120); // clear start area
    rock.push({
      pos,
      scale: 6 + Math.pow(Math.random(), 3) * 90,
      radius: 0, // filled in below
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)),
    });
    rocks.setColorAt(i, col.setHSL(0.07, 0.15, 0.25 + Math.random() * 0.25));
  }
  scene.add(rocks);
  for (const r of rock) r.radius = r.scale * CONFIG.asteroids.solidRadius;

  // Gates: glowing rings in a winding line ahead of the start, easy to see and fly through.
  const ringGeo = new THREE.TorusGeometry(40, 1.4, 8, 48);
  const gates = new THREE.Group();
  for (let i = 0; i < W.gateCount; i++) {
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffa31a : 0x35e0ff }));
    ring.position.set(Math.sin(i * 0.8) * 180, Math.cos(i * 0.6) * 90, -450 - i * 400);
    gates.add(ring);
  }
  scene.add(gates);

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

const rnd = (size) => (Math.random() - 0.5) * size;
