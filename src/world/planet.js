// ---------------------------------------------------------------------------
// planet.js - a huge planet close by, with an atmosphere you must not dive into.
//
// It is a real object in the world (not a skybox): fly toward it and it keeps growing.
//   - ctx.planet: { center, radius, altitude(pos), up(pos, out) } (the AI reads these to steer clear)
//   - above CONFIG.planet.entryAlt: nothing happens
//   - below entryAlt: "ATMOSPHERIC ENTRY" warning in the cockpit, heat glow, a little shake
//   - below damageAlt: your hull burns; damage per second rises the deeper and longer you stay
//   - at the surface: you burn up
// Every ship (the AI too) obeys the same rules. Tuning: CONFIG.planet.
// The surface is painted once at start-up into a small texture, so it costs one draw call plus two
// thin glow shells (~13k triangles in all).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const P = CONFIG.planet;
const DEG = Math.PI / 180;
const SUN_DIR = new THREE.Vector3(-0.5, 0.35, -0.75).normalize();
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;

// --- tiny 3D value noise (sampled on the sphere so the texture has no seam) ---
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  return lerp(lerp(lerp(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
              lerp(lerp(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w);
}
function fbm(x, y, z, oct) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 5.1, z * f + i * 9.7); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
const mix3 = (out, a, b, t) => { out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t); };

// The world's look: teal seas, rust-and-green continents, bright ice caps and swirling cloud.
function paintTexture(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  const deep = [10, 38, 84], shallow = [30, 124, 150], beach = [214, 190, 130], green = [58, 112, 60], dry = [150, 110, 70], rock = [112, 98, 92], ice = [240, 246, 255];
  const col = [0, 0, 0], tmp = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - (y + 0.5) / h) * Math.PI, cy = Math.sin(lat), cr = Math.cos(lat);
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2, nx = cr * Math.cos(lon), nz = cr * Math.sin(lon), ny = cy;
      const land = fbm(nx * 2.2 + 3, ny * 2.2, nz * 2.2, 5) + 0.12 * (fbm(nx * 9, ny * 9, nz * 9, 3) - 0.5);
      const sea = 0.5;
      if (land < sea) { mix3(col, deep, shallow, clamp01((land - (sea - 0.14)) / 0.14)); }
      else {
        const e = (land - sea) / 0.25;
        const dryness = fbm(nx * 3 + 40, ny * 3, nz * 3, 3);
        mix3(tmp, green, dry, clamp01((dryness - 0.45) * 3 + Math.abs(ny) * 0.3));
        mix3(col, beach, tmp, clamp01(e * 5));
        mix3(col, col, rock, clamp01((e - 0.6) * 2.5));
      }
      const cap = clamp01((Math.abs(ny) - 0.8 - 0.07 * fbm(nx * 6, ny * 6, nz * 6, 3)) * 12);
      if (cap > 0) mix3(col, col, ice, cap);
      // clouds: bands stretched along the latitude, thicker near the equator and the mid-latitudes
      const cl = fbm(nx * 2.6 + 11, ny * 6.5, nz * 2.6 - 7, 5);
      const cloud = clamp01((cl - 0.5) * 3.2);
      mix3(col, col, [250, 250, 255], cloud * 0.88);
      const i = (y * w + x) * 4;
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

const GLOW_VERT = `
varying vec3 vN; varying vec3 vW;
void main() {
  vN = normalize(normalMatrix * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = normalize(w.xyz - modelMatrix[3].xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// Halo outside the limb (back faces of a bigger shell) and a thin inner rim glow (front faces of a snug shell).
const GLOW_FRAG = `
uniform vec3 uColor; uniform vec3 uSun; uniform float uPower; uniform float uBias; uniform float uFade; uniform float uSide;
varying vec3 vN; varying vec3 vW;
void main() {
  float f = uSide > 0.0 ? pow(clamp(1.0 - dot(vN, vec3(0.0, 0.0, 1.0)), 0.0, 1.0), uPower)
                        : pow(clamp(-dot(vN, vec3(0.0, 0.0, 1.0)) * uBias, 0.0, 1.0), uPower);
  float lit = clamp(dot(vW, uSun) * 0.6 + 0.55, 0.12, 1.0);
  gl_FragColor = vec4(uColor * f * lit * uFade, 1.0);
}`;

export function createPlanet(scene, ctx) {
  if (!P.enabled) { ctx.planet = null; return { update() {} }; }
  const R = P.radius;
  const dir = new THREE.Vector3(...P.direction).normalize();
  const center = dir.clone().multiplyScalar(P.centerDistance);

  const root = new THREE.Group();
  root.position.copy(center);
  scene.add(root);

  const body = new THREE.Mesh(
    new THREE.SphereGeometry(R, 96, 48),
    new THREE.MeshLambertMaterial({ map: paintTexture(P.textureSize[0], P.textureSize[1]) }));
  body.rotation.y = 1.1; body.rotation.z = 0.3; // a bit of axial tilt
  root.add(body);

  const color = new THREE.Color(P.atmosphereColor);
  const glowUniforms = (power, bias, side) => ({
    uColor: { value: color }, uSun: { value: SUN_DIR }, uPower: { value: power }, uBias: { value: bias }, uFade: { value: 1 }, uSide: { value: side } });
  const mkShell = (radius, side, uniforms, segs) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius, segs, segs / 2), new THREE.ShaderMaterial({
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, uniforms,
      side: side, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    m.renderOrder = 5;
    root.add(m);
    return m;
  };
  const haloU = glowUniforms(2.2, 1.6, 0), rimU = glowUniforms(3.0, 0, 1);
  mkShell(R + P.entryAlt, THREE.BackSide, haloU, 64);   // the atmosphere top is where the warning starts
  mkShell(R + 60, THREE.FrontSide, rimU, 64);           // soft blue rim just inside the limb

  const rel = new THREE.Vector3();
  const planet = {
    center, radius: R,
    entryAlt: P.entryAlt, damageAlt: P.damageAlt,
    altitude(pos) { return rel.subVectors(pos, center).length() - R; },
    up(pos, out) { return out.subVectors(pos, center).normalize(); },
  };
  ctx.planet = planet;

  // ----- cockpit effects: heat glow + warning sign (attached to the ship, like the hit flash) -----
  const base = { depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true };
  const hc = document.createElement('canvas'); hc.width = hc.height = 256;
  const hg = hc.getContext('2d');
  const grad = hg.createRadialGradient(128, 128, 50, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.7, 'rgba(255,255,255,0.45)'); grad.addColorStop(1, 'rgba(255,255,255,1)');
  hg.fillStyle = grad; hg.fillRect(0, 0, 256, 256);
  const heatMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hc), color: 0xff6a1a, opacity: 0, blending: THREE.AdditiveBlending, ...base });
  const heat = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), heatMat);
  heat.position.set(0, 0, -0.66); heat.renderOrder = 1090; heat.visible = false;
  ctx.ship.add(heat);

  const dist = CONFIG.weapons.convergence;
  const wc = document.createElement('canvas'); wc.width = 768; wc.height = 192;
  const wg = wc.getContext('2d'), wtex = new THREE.CanvasTexture(wc);
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: wtex, ...base }));
  const sw = dist * Math.tan(34 * DEG);
  sign.scale.set(sw, sw * 0.25, 1); sign.position.set(0, dist * Math.tan(14 * DEG), -dist); sign.renderOrder = 1003; sign.visible = false;
  ctx.ship.add(sign);
  let lastKey = '';
  function drawSign(line1, line2, c) {
    const key = line1 + line2 + c;
    if (key === lastKey) return;
    lastKey = key;
    wg.clearRect(0, 0, 768, 192);
    wg.textAlign = 'center'; wg.textBaseline = 'middle';
    wg.fillStyle = 'rgba(20,6,0,0.55)'; wg.fillRect(40, 30, 688, 132);
    wg.strokeStyle = c; wg.lineWidth = 4; wg.strokeRect(40, 30, 688, 132);
    let px = 62; do { wg.font = `bold ${px}px system-ui, sans-serif`; px -= 2; } while (wg.measureText(line1).width > 640 && px > 20);
    wg.fillStyle = c; wg.fillText(line1, 384, 78);
    wg.font = 'bold 32px system-ui, sans-serif'; wg.fillText(line2, 384, 134);
    wtex.needsUpdate = true;
  }

  // ----- damage -----
  const burn = new WeakMap();                // per ship: { t: seconds in the burn zone, tick: seconds to the next hit }
  function burnRate(alt, exposure) {
    const depth = clamp01((P.damageAlt - alt) / P.damageAlt);
    const k = clamp01(depth * 0.5 + (exposure / P.rampSeconds) * 0.5);
    return lerp(P.damageMin, P.damageMax, k);
  }
  function burnShip(s, dt, applyHit, alt) {
    let b = burn.get(s);
    if (!b) { b = { t: 0, tick: 0 }; burn.set(s, b); }
    if (alt >= P.damageAlt) { b.t = Math.max(0, b.t - dt * 0.5); b.tick = 0; return; }
    b.t += dt; b.tick += dt;
    if (alt <= 0) { applyHit(999); return; }       // the surface: burns up
    if (b.tick >= P.tickSeconds) { applyHit(burnRate(alt, b.t) * b.tick); b.tick = 0; }
  }

  let heatLevel = 0, flashT = 0, wasIn = false;
  const tmpP = new THREE.Vector3();
  return {
    planet,
    update(dt, ctx2) {
      const sp = ctx.ship.position;
      const alt = planet.altitude(sp);
      // glow shells fade out once you are inside them (they would fill the screen)
      const fade = clamp01((alt - P.entryAlt * 0.6) / (P.entryAlt * 0.6));
      haloU.uFade.value = fade * 1.8; rimU.uFade.value = fade;

      const player = ctx.player;
      const live = player && !player.dead;
      const inside = live && alt < P.entryAlt;
      if (inside && !wasIn) ctx.entities.emit('atmosphereEntry', { alt });
      wasIn = inside;
      const burning = live && alt < P.damageAlt;

      // heat glow follows how deep you are; flicker like flames
      flashT += dt;
      const target = inside ? Math.min(1, 0.3 + 0.8 * clamp01((P.entryAlt - alt) / P.entryAlt)) * P.heatMax : 0;
      heatLevel += (target - heatLevel) * Math.min(1, dt * 3);
      heat.visible = heatLevel > 0.01;
      heatMat.opacity = heatLevel * (0.8 + 0.2 * Math.sin(flashT * 31) * Math.sin(flashT * 13));
      heatMat.color.setHSL(burning ? 0.02 : 0.06, 1, 0.5);
      if (inside) { player.shake = Math.max(player.shake, heatLevel * 0.35); }
      sign.visible = inside;
      if (inside) {
        const altTxt = `ALTITUDE ${Math.max(0, Math.round(alt))} m   -   CLIMB AWAY`;
        if (burning) { drawSign('HULL BURNING', altTxt, '#ff4a3a'); sign.material.opacity = 0.65 + 0.35 * (Math.sin(flashT * 14) > 0 ? 1 : 0); }
        else { drawSign('ATMOSPHERIC ENTRY', altTxt, '#ffb13a'); sign.material.opacity = 0.7 + 0.3 * (Math.sin(flashT * 7) > 0 ? 1 : 0); }
      }

      // damage to the player and to every AI ship
      if (live) burnShip(player, dt, (d) => player.hit(d, sp, { planet: true, shake: 0.5 }), alt);
      else burn.delete(player);
      for (const e of ctx.fighters ? ctx.fighters.all : []) {
        if (!e || e.dead) { burn.delete(e); continue; }
        burnShip(e, dt, (d) => { e.hit(d); ctx.explosions.spawn(tmpP.copy(e.position), 0.12); }, planet.altitude(e.position));
      }
    },
  };
}
