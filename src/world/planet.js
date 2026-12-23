// ---------------------------------------------------------------------------
// planet.js - a huge planet close by, with an atmosphere you must not dive into.
//
// It is a real world, 120 km across, seen from low orbit: a curved horizon, never the whole disc.
// Fly at it and it keeps growing. (It is drawn as a scaled-down copy that keeps the same look, with
// the true depth written per pixel, so debris, wrecks and ships hide behind it correctly.)
//   - ctx.planet: { center, radius, altitude(pos), up(pos, out) } (the AI reads these to steer clear)
//   - above CONFIG.planet.entryAlt: nothing happens
//   - below entryAlt: "ATMOSPHERIC ENTRY" warning in the cockpit, heat glow, a little shake
//     (planet.calm = you are meant to be here, run/dive.js: no sign, no shake and a faint glow until you burn)
//   - below damageAlt: your hull burns; damage per second rises the deeper and longer you stay
//   - at the surface: you burn up
// Every ship (the AI too) obeys the same rules. Tuning: CONFIG.planet.
// The surface is painted once at start-up into small textures (plus a tiling detail texture for close-up
// cloud structure), so it costs one draw call plus one thin glow shell (~14k triangles in all).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { buildDisk } from './neutronDisk.js';
import { buildMega } from './megastructures.js';
import { SKINS } from './planetSkins.js';

const P = CONFIG.planet;
const DEG = Math.PI / 180;
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;

// --- tiny 3D value noise (sampled on the sphere so the texture has no seam) ---
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  return lerp(lerp(lerp(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
              lerp(lerp(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w);
}
export function fbm(x, y, z, oct) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 5.1, z * f + i * 9.7); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
export const mix3 = (out, a, b, t) => { out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t); };

// Tileable 2D value noise (for the detail texture the shader repeats over the surface).
function pnoise(x, y, per) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const h = (a, b) => hash3(((a % per) + per) % per, ((b % per) + per) % per, 3.7);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
}
export function paintDetail(n) {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 0.5, per = 4, s1 = 0, s2 = 0, nrm = 0;
    for (let o = 0; o < 6; o++) {
      const nv = pnoise(x / n * per, y / n * per, per);
      s1 += a * nv; s2 += a * Math.abs(nv * 2 - 1); nrm += a; a *= 0.55; per *= 2;
    }
    const i = (y * n + x) * 4;
    const st = (v) => Math.round(255 * clamp01((v - 0.5) * 2.6 + 0.5)); // stretch the contrast: raw noise is a narrow band
    d[i] = st(s1 / nrm); d[i + 1] = st(1 - s2 / nrm); d[i + 2] = 0; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// The world's look: deep blue seas, green and rust continents, ice caps. RGB = surface, A = cloud cover
// (the shader adds fine cloud detail from the tiling texture, so it stays crisp from low orbit).
function paintTexture(w, h) {
  const data = new Uint8Array(w * h * 4);
  const deep = [8, 44, 108], shallow = [22, 100, 140], beach = [200, 182, 128], green = [58, 112, 60], dry = [128, 118, 72], rock = [112, 98, 92], ice = [240, 246, 255];
  const col = [0, 0, 0], tmp = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - (y + 0.5) / h) * Math.PI, cy = Math.sin(lat), cr = Math.cos(lat);
    const row = h - 1 - y; // texture row 0 is the south pole
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2, nx = cr * Math.cos(lon), nz = cr * Math.sin(lon), ny = cy;
      const land = fbm(nx * 2.2 + 3, ny * 2.2, nz * 2.2, 5) + 0.12 * (fbm(nx * 9, ny * 9, nz * 9, 3) - 0.5);
      const sea = 0.565;
      if (land < sea) { mix3(col, deep, shallow, clamp01((land - (sea - 0.14)) / 0.14)); }
      else {
        const e = (land - sea) / 0.25;
        const dryness = fbm(nx * 3 + 40, ny * 3, nz * 3, 3);
        mix3(tmp, green, dry, clamp01((dryness - 0.62) * 3 + Math.abs(ny) * 0.2));
        mix3(col, beach, tmp, clamp01(e * 16));
        mix3(col, col, rock, clamp01((e - 0.6) * 2.5));
      }
      const cap = clamp01((Math.abs(ny) - 0.93 - 0.04 * fbm(nx * 6, ny * 6, nz * 6, 3)) * 12);
      if (cap > 0) mix3(col, col, ice, cap);
      const cl = fbm(nx * 2.6 + 11, ny * 6.5, nz * 2.6 - 7, 5);
      const i = (row * w + x) * 4;
      data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = Math.round(255 * clamp01((cl - 0.42) * 3));
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  return tex;
}

// The ICE GIANT: no land, just cyan and teal cloud bands that wobble and swirl, a few pale storm ovals,
// darker belts, a whiter polar haze. RGB = band colour, A = high haze (the shader turns it into cloud tops).
function paintIce(w, h) {
  const data = new Uint8Array(w * h * 4);
  const deep = [22, 86, 122], teal = [52, 150, 168], pale = [150, 214, 226], white = [222, 244, 248], dark = [18, 58, 98];
  const col = [0, 0, 0];
  const storms = [[0.35, 1.2, 0.05, 0.12], [-0.22, 4.1, 0.04, 0.09], [0.12, 2.6, 0.025, 0.06]]; // lat (sin), lon, size lat, size lon
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - (y + 0.5) / h) * Math.PI, cy = Math.sin(lat), cr = Math.cos(lat);
    const row = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2, nx = cr * Math.cos(lon), nz = cr * Math.sin(lon), ny = cy;
      const turb = fbm(nx * 3 + 5, ny * 3, nz * 3, 4) - 0.5;
      const b = cy * 9 + turb * 1.6 + 0.35 * Math.sin(lon * 3 + cy * 20) * (fbm(nx * 6, ny * 6, nz * 6, 3) - 0.3);
      const fine = Math.sin(cy * 70 + turb * 9 + 2 * (fbm(nx * 12, ny * 30, nz * 12, 3) - 0.5));   // thin bands you can see from low orbit
      const band = clamp01(0.5 + 0.5 * Math.sin(b * 2.3) * Math.cos(b * 0.9 + 1.3) + 0.22 * fine);
      mix3(col, deep, teal, clamp01(band * 1.3));
      mix3(col, col, pale, clamp01((band - 0.55) * 2.2));
      mix3(col, col, dark, clamp01((0.18 - band) * 3) * 0.7);
      mix3(col, col, white, clamp01((Math.abs(cy) - 0.82) * 4) * 0.6);
      let haze = clamp01((fbm(nx * 2 + 21, ny * 14, nz * 2 - 3, 5) - 0.5) * 2.4) * 0.6;
      for (const [sl, so, a1, a2] of storms) {
        let dl = lon - so; dl = Math.atan2(Math.sin(dl), Math.cos(dl));
        const e = ((cy - sl) / a1) ** 2 + (dl / a2) ** 2;
        if (e < 1.6) { const k = clamp01(1.6 - e) * (0.7 + 0.3 * vnoise(nx * 40, ny * 40, nz * 40)); mix3(col, col, white, k); haze = Math.max(haze, k * 0.5); }
      }
      const i = (row * w + x) * 4;
      data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = Math.round(255 * haze);
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  return tex;
}

const BODY_VERT = `
varying vec2 vUv; varying vec3 vNw; varying vec3 vPw; varying vec3 vVp;
void main() {
  vUv = uv;
  vNw = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPw = w.xyz;
  vec4 mv = viewMatrix * w;
  vVp = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
// Lit by the sun, fine cloud detail, blue limb. gl_FragDepth is the depth of the TRUE (unscaled) surface point.
const BODY_FRAG = `
uniform mat4 projectionMatrix; uniform sampler2D uMap; uniform sampler2D uDetail; uniform vec3 uSun; uniform vec3 uAtmo; uniform float uScale; uniform float uRim; uniform vec3 uCloud; uniform float uCloudAmt; uniform vec2 uStretch; uniform float uMode; uniform vec3 uGlowA; uniform vec3 uGlowB; uniform float uDay;
varying vec2 vUv; varying vec3 vNw; varying vec3 vPw; varying vec3 vVp;
float hb(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// One layer of street lights: bright lines round square blocks. Each line keeps its brightness on average when it gets thinner than a pixel.
float streets(vec2 g, float w) { vec2 f = fwidth(g), d = min(fract(g), 1.0 - fract(g)); vec2 l = smoothstep(vec2(w) + f, vec2(w), d) * min(vec2(1.0), vec2(w) * 2.0 / max(f, 1e-5) + 0.15); return max(l.x, l.y); }
// One crater per cell: a dark bowl, lit on one side, with a bright rim. -0.4 .. 0.4
float crater(vec2 g) {
  vec2 id = floor(g), f = fract(g) - 0.5 + (vec2(hb(id + 3.1), hb(id + 9.7)) - 0.5) * 0.4;
  float r = 0.06 + 0.22 * hb(id) * hb(id + 1.7), e = length(f) / r;
  return 0.4 * smoothstep(1.25, 1.0, e) * smoothstep(0.8, 1.0, e) + (1.0 - smoothstep(0.8, 1.0, e)) * (0.3 * f.x / r - 0.2);
}
void main() {
  vec2 w1 = texture2D(uDetail, vUv * vec2(14.0, 7.0)).rg - 0.5;
  vec2 uv = vUv + w1 * 0.006;                       // wobble the lookup so coastlines and cloud edges lose the big texel steps
  vec4 b = texture2D(uMap, uv);
  vec2 d1 = texture2D(uDetail, uv * vec2(60.0, 30.0) * uStretch).rg;
  vec2 d2 = texture2D(uDetail, uv * vec2(210.0, 105.0) * uStretch + 0.37).rg;
  vec2 d3 = texture2D(uDetail, uv * vec2(900.0, 450.0) * uStretch + 0.71).rg;
  float c = smoothstep(0.42, 0.9, b.a * 0.3 + (d1.r - 0.5) * 1.1 + (d2.r - 0.5) * 0.8 + (d3.r - 0.5) * 0.4 + 0.12);
  vec3 surf = b.rgb * (0.78 + 0.3 * d2.g + 0.16 * d3.g);
  vec3 col = mix(surf, uCloud * (0.72 + 0.34 * d1.g + 0.18 * d3.g), c * uCloudAmt);
  vec3 N = normalize(vNw);
  float nd = dot(N, uSun);
  float diff = smoothstep(-0.1, 0.4, nd);
  col *= 0.03 + 0.78 * diff * uDay;
  // The newer worlds (planetSkins.js): the texture's alpha says where they glow, the shader draws the fine detail
  if (uMode > 0.5) {
    float px = max(fwidth(vUv.x), fwidth(vUv.y) * 2.0);      // how much of the texture one screen pixel covers: detail fades out before it gets finer than that
    if (uMode > 1.5 && uMode < 2.5) {   // 2: a city at night: streets, avenues and lit windows
      vec2 g = vUv * vec2(2600.0, 1300.0), wg = g * vec2(8.0, 7.0), wf = abs(fract(wg) - 0.5);
      float near1 = 1.0 - smoothstep(0.35, 0.9, px * 2600.0 * 8.0);
      float win = step(0.66, hb(floor(wg))) * step(wf.x, 0.3) * step(wf.y, 0.34);
      float block = hb(floor(g) + 7.0);
      float dens = smoothstep(0.25, 0.7, b.a + (d2.r - 0.5) * 0.35);
      vec3 neon = mix(uGlowA, uGlowB, smoothstep(0.35, 0.65, hb(floor(g / 14.0))));
      vec3 lamps = mix(vec3(1.0, 0.68, 0.32), neon, step(0.75, block));
      col += dens * 0.8 * (neon * (streets(g / 7.0, 0.012) * 1.1 + streets(g, 0.03) * 0.3) + lamps * mix(0.07, win, near1) * (0.2 + 0.7 * block) * step(0.2, block));
    } else {
      // 1: molten cracks (lava), 3: an airless moon: craters, with glowing rifts. The cracks follow the level lines of the cloud noise.
      vec3 fade = 1.0 - smoothstep(vec3(1.0), vec3(3.5), px * 512.0 * vec3(60.0, 210.0, 900.0));
      float cr = mix(0.12, 1.0 - smoothstep(0.0, 0.045, abs(d1.r - 0.5)), fade.x) + 0.7 * mix(0.12, 1.0 - smoothstep(0.0, 0.05, abs(d2.r - 0.5)), fade.y) + 0.45 * mix(0.12, 1.0 - smoothstep(0.0, 0.07, abs(d3.r - 0.5)), fade.z);
      if (uMode > 2.5) {
        vec2 f = 1.0 - smoothstep(vec2(0.1), vec2(0.4), px * vec2(300.0, 1300.0));
        col *= 1.0 + 0.9 * crater(vUv * vec2(300.0, 150.0)) * f.x + 0.8 * crater(vUv * vec2(1300.0, 650.0) + 5.0) * f.y;
        cr *= smoothstep(0.1, 0.6, b.a) * 0.9;
      }
      float heat = clamp((uMode > 2.5 ? 0.12 + b.a : 0.42 + b.a) * cr * 0.95 + smoothstep(uMode > 2.5 ? 0.6 : 0.3, 1.0, b.a) * (0.3 + 0.7 * d2.g), 0.0, 1.4);
      col += mix(uGlowA, uGlowB, smoothstep(0.08, 0.6, heat)) * heat * (uMode > 2.5 ? 1.0 : 1.5);
    }
  }
  vec3 V = normalize(cameraPosition - vPw);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 9.0);
  col += uAtmo * rim * (0.15 + diff) * 1.2 * uRim;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  float zt = vVp.z / uScale;
  float ndc = (projectionMatrix[2][2] * zt + projectionMatrix[3][2]) / (-zt);
  gl_FragDepth = clamp(ndc * 0.5 + 0.5, 0.0, 1.0);
}`;

const GLOW_VERT = `
varying vec3 vN; varying vec3 vW; varying vec3 vVp; varying vec3 vWp;
void main() {
  vN = normalize(normalMatrix * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWp = w.xyz;
  vW = normalize(w.xyz - modelMatrix[3].xyz);
  vec4 mv = viewMatrix * w;
  vVp = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
// Halo outside the limb: back faces of a slightly bigger shell, brightest where it meets the planet.
const GLOW_FRAG = `
uniform mat4 projectionMatrix; uniform float uScale; uniform vec3 uCenter; uniform float uR;
uniform vec3 uColor; uniform vec3 uSun; uniform float uPower; uniform float uBias; uniform float uFade;
varying vec3 vN; varying vec3 vW; varying vec3 vVp; varying vec3 vWp;
void main() {
  float f = pow(clamp(-dot(vN, vec3(0.0, 0.0, 1.0)) * uBias, 0.0, 1.0), uPower);
  float lit = clamp(dot(vW, uSun) * 0.6 + 0.55, 0.12, 1.0);
  // Only near and below the horizon: looking up at the sky must stay black, whatever your altitude.
  vec3 toCam = cameraPosition - uCenter;
  float dist = length(toCam) / uScale;
  float horizon = -sqrt(max(1.0 - (uR / dist) * (uR / dist), 0.0));  // elevation of the horizon seen from here
  float elev = dot(normalize(vWp - cameraPosition), normalize(toCam));
  float mask = 1.0 - smoothstep(horizon + 0.01, horizon + 0.22, elev);
  gl_FragColor = vec4(uColor * f * lit * uFade * mask, 1.0);
  #include <colorspace_fragment>
  // true depth, so the planet itself hides the part of the halo behind it (otherwise it glows over the surface)
  float zt = vVp.z / uScale;
  float ndc = (projectionMatrix[2][2] * zt + projectionMatrix[3][2]) / (-zt);
  gl_FragDepth = clamp(ndc * 0.5 + 0.5, 0.0, 1.0);
}`;

// Rings round the ice giant: a flat annulus through the planet's centre, bands made in the shader, lit by the sun,
// true depth written (so the planet hides the far side and wrecks hide the rings).
const RING_VERT = `
varying vec3 vPw; varying vec3 vVp;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPw = w.xyz; vec4 mv = viewMatrix * w; vVp = mv.xyz; gl_Position = projectionMatrix * mv; }`;
const RING_FRAG = `
uniform mat4 projectionMatrix; uniform float uScale; uniform vec3 uCenter; uniform float uIn; uniform float uOut; uniform vec3 uColor; uniform vec3 uSun; uniform vec3 uN;
varying vec3 vPw; varying vec3 vVp;
float h1(float x) { return fract(sin(x * 91.7) * 43758.5); }
float n1(float x) { float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float r = length(vPw - uCenter) / uScale;           // true distance from the planet's centre
  float t = (r - uIn) / (uOut - uIn);
  if (t < 0.0 || t > 1.0) discard;
  float b = 0.55 * n1(t * 23.0) + 0.3 * n1(t * 71.0 + 3.0) + 0.15 * n1(t * 230.0 + 7.0);
  float gap = smoothstep(0.02, 0.0, abs(t - 0.62)) + smoothstep(0.01, 0.0, abs(t - 0.31)) * 0.8;
  float a = b * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.85, t) * (1.0 - gap);
  float lit = 0.35 + 0.65 * abs(dot(uN, uSun));
  gl_FragColor = vec4(uColor * a * a * 0.55 * lit, 1.0);
  #include <colorspace_fragment>
  float zt = vVp.z / uScale;
  float ndc = (projectionMatrix[2][2] * zt + projectionMatrix[3][2]) / (-zt);
  gl_FragDepth = clamp(ndc * 0.5 + 0.5, 0.0, 1.0);
}`;

// Painting the surfaces takes a while (CPU), so each is painted once and kept (a map swap reuses it).
const texCache = {};
export function cached(key, make) {
  if (!texCache[key]) { texCache[key] = make(); texCache[key].userData.shared = true; }
  return texCache[key];
}

export function createPlanet(scene, ctx) {
  if (!P.enabled) { ctx.planet = null; return { update() {}, dispose() {} }; }
  const SUN_DIR = new THREE.Vector3(...CONFIG.world.sunDir).normalize();
  const S = P.visualScale;

  // The drawn copy: scaled by S about the ship, so every angle is the same as the real thing.
  const root = new THREE.Group();
  root.scale.setScalar(S);
  scene.add(root);
  const rel = new THREE.Vector3();
  let planet, center, haloU = null, visUpdate = null;

  if (P.kind === 'disk') {   // the neutron star map: a flat, glowing accretion disk below you instead of a planet
    const d = buildDisk(root, P, SUN_DIR, S);
    planet = d.planet; center = d.center; visUpdate = d.update;
  } else if (P.kind === 'mega') {   // a ring world, a topopolis or a Dyson sphere
    const d = buildMega(root, P, SUN_DIR, S);
    planet = d.planet; center = d.center; visUpdate = d.update;
  } else {
  const R = P.radius;
  const dir = new THREE.Vector3(...P.direction).normalize();
  center = dir.clone().multiplyScalar(R + P.startAlt);   // true centre, in world metres
  const ice = P.palette === 'ice';
  const color = new THREE.Color(P.atmosphereColor);
  const skin = SKINS[P.palette] || (ice ? { paint: paintIce, clouds: 0.4, stretch: [0.35, 3.5] } : { paint: paintTexture, clouds: 0.95 });   // (the newer worlds: planetSkins.js)
  const surfTex = cached(P.palette, () => skin.paint(P.textureSize[0], P.textureSize[1]));
  const bodyMat = new THREE.ShaderMaterial({
    vertexShader: BODY_VERT, fragmentShader: BODY_FRAG,
    uniforms: { uMap: { value: surfTex }, uDetail: { value: cached('detail', () => paintDetail(512)) },
      uSun: { value: SUN_DIR }, uAtmo: { value: color.clone() }, uScale: { value: S }, uRim: { value: P.glow ? 1 : 0 },
      uCloud: { value: new THREE.Vector3(...P.cloudColor) }, uCloudAmt: { value: skin.clouds }, uStretch: { value: new THREE.Vector2(...(skin.stretch || [1, 1])) },
      uMode: { value: skin.mode || 0 }, uGlowA: { value: new THREE.Vector3(...(skin.glowA || [0, 0, 0])) }, uGlowB: { value: new THREE.Vector3(...(skin.glowB || [0, 0, 0])) }, uDay: { value: skin.day === undefined ? 1 : skin.day } } });
  const body = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 64), bodyMat);
  body.rotation.set(0, P.spin, P.tilt); // which part of the world is below the arena
  body.renderOrder = -10; body.frustumCulled = false;
  root.add(body);

  const R2 = R + P.haloAlt;
  haloU = { uColor: { value: color }, uSun: { value: SUN_DIR }, uPower: { value: 1.6 }, uBias: { value: 1 / Math.sqrt(1 - (R / R2) * (R / R2)) }, uFade: { value: 1 }, uScale: { value: S }, uCenter: { value: new THREE.Vector3() }, uR: { value: R } };
  const halo = new THREE.Mesh(new THREE.SphereGeometry(R2, 128, 64), new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, uniforms: haloU,
    side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: false, depthWrite: false, depthTest: true, fog: false, toneMapped: false }));
  halo.renderOrder = -9; halo.frustumCulled = false;   // drawn right after the planet, before anything in the cockpit or the fight
  halo.visible = !!P.glow;
  root.add(halo);

  if (P.rings) {   // the ice giant's rings: the arc stands rings.lat degrees up from the arena's horizon
    const G = P.rings, up = dir.clone().negate(), side = new THREE.Vector3(1, 0, 0).applyAxisAngle(up, G.azimuth * DEG);
    side.addScaledVector(up, -side.dot(up)).normalize();
    const n = up.clone().multiplyScalar(Math.sin(G.lat * DEG)).addScaledVector(side, Math.cos(G.lat * DEG)).normalize();
    const geo = new THREE.RingGeometry(R * G.inner, R * G.outer, 360, 1);
    const ring = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: RING_VERT, fragmentShader: RING_FRAG,
      uniforms: { uScale: { value: S }, uCenter: { value: new THREE.Vector3() }, uIn: { value: R * G.inner }, uOut: { value: R * G.outer },
        uColor: { value: new THREE.Vector3(...G.color) }, uSun: { value: SUN_DIR }, uN: { value: n } },
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, transparent: false, depthWrite: false, depthTest: true, fog: false, toneMapped: false }));
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);   // RingGeometry lies in its own xy plane
    ring.renderOrder = -8; ring.frustumCulled = false;
    root.add(ring);
    visUpdate = () => { ring.material.uniforms.uCenter.value.copy(root.position); };
  }
  planet = {
    center, radius: R, body,
    entryAlt: P.entryAlt, damageAlt: P.damageAlt,
    altitude(pos) { return rel.subVectors(pos, center).length() - R; },
    up(pos, out) { return out.subVectors(pos, center).normalize(); },
  };
  }
  ctx.planet = planet;

  // ----- cockpit effects: heat glow + warning sign (attached to your view, like the hit flash) -----
  const base = { depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true };
  const hc = document.createElement('canvas'); hc.width = hc.height = 256;
  const hg = hc.getContext('2d');
  const grad = hg.createRadialGradient(128, 128, 50, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.7, 'rgba(255,255,255,0.45)'); grad.addColorStop(1, 'rgba(255,255,255,1)');
  hg.fillStyle = grad; hg.fillRect(0, 0, 256, 256);
  const heatMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hc), color: 0xff6a1a, opacity: 0, blending: THREE.AdditiveBlending, ...base });
  const heat = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), heatMat);
  heat.position.set(0, 0, -0.66); heat.renderOrder = 1090; heat.visible = false;
  ctx.view.add(heat);

  const dist = CONFIG.weapons.convergence;
  const wc = document.createElement('canvas'); wc.width = 768; wc.height = 192;
  const wg = wc.getContext('2d'), wtex = new THREE.CanvasTexture(wc);
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: wtex, ...base }));
  const sw = dist * Math.tan(34 * DEG);
  sign.scale.set(sw, sw * 0.25, 1); sign.position.set(0, dist * Math.tan(14 * DEG), -dist); sign.renderOrder = 1003; sign.visible = false;
  ctx.view.add(sign);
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
    dispose() {   // (the drawn copy goes with the world group; these two ride on your ship)
      for (const o of [heat, sign]) { ctx.view.remove(o); if (o.geometry) o.geometry.dispose(); o.material.map.dispose(); o.material.dispose(); }
      if (ctx.planet === planet) ctx.planet = null;
    },
    update(dt, ctx2) {
      const sp = ctx.ship.position;
      const alt = planet.altitude(sp);
      // the drawn copy sits on the line from the ship to the real centre, S times as far
      root.position.copy(sp).addScaledVector(rel.subVectors(center, sp), S);
      // the glow fades out once you are inside it (it would fill the screen)
      if (haloU) { haloU.uCenter.value.copy(root.position); haloU.uFade.value = 1.5; }
      if (visUpdate) visUpdate(dt, ctx.elapsed);

      const player = ctx.player;
      const live = player && !player.dead;
      const inside = live && alt < P.entryAlt;
      if (inside && !wasIn) ctx.entities.emit('atmosphereEntry', { alt });
      wasIn = inside;
      const burning = live && alt < P.damageAlt;

      // heat glow follows how deep you are; flicker like flames
      flashT += dt;
      const target = inside ? Math.min(1, 0.3 + 0.8 * clamp01((P.entryAlt - alt) / P.entryAlt)) * P.heatMax * (planet.calm && !burning ? 0.35 : 1) : 0;
      heatLevel += (target - heatLevel) * Math.min(1, dt * 3);
      heat.visible = heatLevel > 0.01;
      heatMat.opacity = heatLevel * (0.9 + 0.1 * Math.sin(flashT * 3)); // a slow pulse, no fast flicker
      heatMat.color.setHSL(burning ? 0.02 : 0.06, 1, 0.5);
      if (inside && (burning || !planet.calm)) { player.shake = Math.max(player.shake, heatLevel * 0.35); }
      sign.visible = inside && (burning || !planet.calm);
      if (inside) {
        const altTxt = `ALTITUDE ${Math.max(0, Math.round(alt))} m   -   CLIMB AWAY`;
        if (burning) { drawSign(P.burnText, altTxt, '#ff4a3a'); sign.material.opacity = 0.8 + 0.2 * Math.sin(flashT * 5); }
        else { drawSign(P.warnText, altTxt, '#ffb13a'); sign.material.opacity = 0.85 + 0.15 * Math.sin(flashT * 3); }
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
