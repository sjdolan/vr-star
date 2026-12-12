// ---------------------------------------------------------------------------
// space.js - landmarks: a distant planet, a sun, asteroids and glowing gates.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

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

// A bumpy rock: a low-poly sphere whose points are pushed in and out.
function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Same input gives same output, so shared corners stay joined.
    const k = 1 + 0.28 * Math.sin(x * 4.1 + y * 2.3) * Math.cos(z * 3.7 - x * 1.9) + 0.1 * Math.sin(y * 9 + z * 7);
    p.setXYZ(i, x * k, y * k * 0.85, z * k);
  }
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
  const rockMat = new THREE.MeshLambertMaterial({ flatShading: true });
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

  // Solid-rock info for collisions. The field wraps, so near() gives the copy of rock i
  // that is closest to a given point.
  const asteroids = {
    list: rock,
    near(i, point, out) {
      const r = rock[i];
      return out.set(point.x + wrap(r.pos.x - point.x), point.y + wrap(r.pos.y - point.y), point.z + wrap(r.pos.z - point.z));
    },
    // Does the straight line a -> b pass through a rock? Returns how far along it (0..1) the first
    // contact is, or -1 for a clear line. Used for laser bolts and for the Talon's line of fire.
    segmentHit(a, b) {
      const cc = new THREE.Vector3(), d = new THREE.Vector3().subVectors(b, a);
      const len2 = d.lengthSq();
      if (len2 < 1e-9) return -1;
      let best = -1;
      for (let i = 0; i < rock.length; i++) {
        asteroids.near(i, a, cc);
        cc.sub(a);                                   // rock centre relative to the start
        const r = rock[i].radius;
        const u0 = Math.max(0, Math.min(1, cc.dot(d) / len2));
        const dx = d.x * u0 - cc.x, dy = d.y * u0 - cc.y, dz = d.z * u0 - cc.z;
        if (dx * dx + dy * dy + dz * dz > r * r) continue; // misses
        // Entry point: solve |d*u - cc|^2 = r^2 for the smaller u.
        const B = cc.dot(d) / len2, C = (cc.lengthSq() - r * r) / len2;
        const u = C <= 0 ? 0 : B - Math.sqrt(Math.max(0, B * B - C));
        if (best < 0 || u < best) best = u;
      }
      return best;
    },
    // Is this point inside (or within `margin` of) any rock?
    blocked(point, margin = 0) {
      const c = new THREE.Vector3();
      for (let i = 0; i < rock.length; i++) {
        asteroids.near(i, point, c);
        const rr = rock[i].radius + margin;
        if (c.distanceToSquared(point) < rr * rr) return true;
      }
      return false;
    },
  };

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
