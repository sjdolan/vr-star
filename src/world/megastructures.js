// ---------------------------------------------------------------------------
// megastructures.js - the "planets" of the megastructure maps. Each stands in for the planet below you:
//   ringworld   RING WORLD   you fly over the INSIDE of a ring round its star: seas and continents between two rim walls,
//                            and the land climbing ahead and behind you until it meets as an arch overhead, crossed by bands of night
//   topopolis   TOPOPOLIS    you fly INSIDE a tube habitat thousands of kilometres long, coiled round its star: three strips of
//                            land, three strips of window, and the tube's other coils outside
//   fortress    THE FORTRESS you fly over the armoured hull of a giant six-sided battle station (the reactor run: run/trench.js)
//   dyson       DYSON SPHERE you fly over a half-built shell round a star: steel hexagons, some still open, with starlight pouring out
//
// They play by the planet's rules (planet.js): planet.altitude(pos) is your distance to the nearest surface and planet.up(pos)
// points away from it, so the warning sign, the damage, the ALT readout, AI avoidance and the respawn checks all just work.
// Drawn like the planet: a copy scaled by S about the ship, writing true depth per pixel. One draw call each (the sphere: two).
//   buildMega(root, P, S) returns { planet, center, update(dt) }.   P = CONFIG.planet, with P.mega = the structure's sizes (src/maps.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { surface } from './surfaces.js';
import { FAR_DEPTH } from './farDepth.js';

const VERT = `
varying vec2 vM; varying vec3 vL; varying vec3 vVp; varying vec3 vPw;
void main() { vM = uv; vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vPw = w.xyz; vec4 mv = viewMatrix * w; vVp = mv.xyz; gl_Position = projectionMatrix * mv; }`;
const HEAD = `
uniform mat4 projectionMatrix; uniform float uScale; uniform sampler2D uDetail; uniform float uTime;
varying vec2 vM; varying vec3 vL; varying vec3 vVp; varying vec3 vPw;
float hb(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// A line of half-width w (0..0.5) round every unit of x, never thinner than a pixel, fainter instead
float line(float x, float w) { float f = fwidth(x), d = 0.5 - abs(fract(x) - 0.5); return (1.0 - smoothstep(w, w + f, d)) * min(1.0, (2.0 * w + 0.1 * f) / max(f, 1e-6) + 0.1); }
// Countryside from above at m (metres): seas, beaches, woods, dry hills, snow. big = size of the continents; a = 1 where it is land
vec3 land(vec2 m, float big, float sea, out float a, out float n3) {
  vec2 d0 = texture2D(uDetail, m / big).rg, d1 = texture2D(uDetail, m / (big * 0.23) + 0.37).rg, d2 = texture2D(uDetail, m / (big * 0.047) + 0.71).rg, d3 = texture2D(uDetail, m / 640.0).rg;
  float h = d0.r * 0.52 + d1.r * 0.3 + d2.r * 0.13 + d3.r * 0.05 - sea;
  a = smoothstep(-0.006, 0.006, h); n3 = d3.r;
  vec3 water = mix(vec3(0.004, 0.035, 0.13), vec3(0.02, 0.2, 0.3), smoothstep(-0.16, 0.0, h));
  vec3 g = mix(vec3(0.035, 0.13, 0.04), vec3(0.16, 0.19, 0.055), smoothstep(0.35, 0.75, d1.g));
  g = mix(g, vec3(0.2, 0.15, 0.1), smoothstep(0.16, 0.26, h)); g = mix(g, vec3(0.75, 0.8, 0.88), smoothstep(0.3, 0.36, h + 0.08 * (d3.g - 0.5)));
  g = mix(vec3(0.5, 0.4, 0.22), g, smoothstep(0.003, 0.011, h));
  return mix(water, g * (0.7 + 0.35 * d2.g + 0.25 * d3.g), a);
}`;

const RING = HEAD + `
uniform float uR; uniform float uHalf; uniform vec3 uHaze;
void main() {
  float s = vM.x, th = s / uR, x = clamp(vL.x, -uHalf, uHalf), up = vM.y;      // s: metres along the ring from under the arena, up: metres up a rim wall
  float a, n3; vec3 col;
  float nightK = smoothstep(-0.3, -0.75, cos(th * 5.0));                         // the shadow squares: bands of night round the ring
  if (up > 0.5) {
    float rib = line(s / 2400.0, 0.06), rock = texture2D(uDetail, vec2(s, up * 2.0) / 5200.0).r;
    float snow = smoothstep(1900.0, 2600.0, up + (rock - 0.5) * 2600.0);
    col = mix(mix(vec3(0.1, 0.12, 0.09), vec3(0.24, 0.23, 0.26), smoothstep(0.0, 900.0, up)), vec3(0.62, 0.7, 0.82), snow) * (0.6 + 0.6 * rock);
    col = mix(col, vec3(0.5, 0.56, 0.66), max(rib * 0.6, smoothstep(4500.0, 4560.0, up)));   // the bare steel of the wall's top, and its ribs
    col += vec3(1.0, 0.55, 0.15) * line(up / 640.0, 0.012) * step(0.6, hb(floor(vec2(s / 300.0, up / 640.0 + 0.5)))) * (0.25 + nightK);
    a = 0.0; n3 = 0.0;
  } else {
    col = land(vec2(s, x), 74000.0, 0.5, a, n3);
    float edge = uHalf - abs(x);
    col = mix(vec3(0.16, 0.17, 0.12) * (0.6 + 0.7 * n3), col, smoothstep(400.0, 2200.0, edge + (n3 - 0.5) * 900.0));   // foothills under the walls
    vec2 cp = vec2(s * 0.8 + uTime * 9.0, x);
    float c = texture2D(uDetail, cp / 31000.0).r * 0.6 + texture2D(uDetail, cp / 6700.0 + 0.2).r * 0.4;
    col = mix(col, vec3(0.8, 0.85, 0.92), smoothstep(0.6, 0.78, c) * 0.85);
  }
  col *= mix(1.0, 0.035, nightK);
  float towns = smoothstep(0.62, 0.9, texture2D(uDetail, vec2(s, x) / 15000.0 + 0.5).r) * a;
  col += nightK * towns * vec3(1.0, 0.62, 0.25) * (0.25 + 1.2 * step(0.72, hb(floor(vec2(s, x) / 160.0))));
  // Air: how much of the line of sight runs through the 2 km of atmosphere lying on the ring's floor
  float d = length(vVp) / uScale, air = min(d, 5200.0 / max(abs(sin(th * 0.5)), 0.02));
  float hz = 1.0 - exp(-air / 30000.0);
  col = mix(col, uHaze * mix(1.0, 0.3, nightK), hz * (up > 0.5 ? mix(1.0, 0.45, smoothstep(0.0, 5000.0, up)) : 1.0));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  ${FAR_DEPTH}
}`;

const TUBE = HEAD + `
uniform float uR; uniform vec3 uHaze;
void main() {
  // vM.x: metres along the tube from under the arena, vM.y: angle round it (turns; 0 = the window that faces the star)
  float s = vM.x, k = vM.y * 3.0, strip = abs(fract(k + 0.5) - 0.5) * 2.0;       // strip: 0 = the middle of a window, 1 = the middle of the land
  float win = 1.0 - smoothstep(0.455, 0.46, strip), t = (fract(k) - 0.5) * uR * 2.0944;   // t: metres across the land strip
  float d = length(vVp) / uScale;
  vec3 col;
  if (!gl_FrontFacing) {   // the outside (the triangles face inwards): a dark hull with bright window bands (the tube's other coils, far away)
    vec3 N = normalize(cross(dFdx(vPw), dFdy(vPw))); float up = 0.5 + 0.5 * N.y;
    col = mix(vec3(0.05, 0.06, 0.1), vec3(0.24, 0.27, 0.38), up) * (1.0 - 0.45 * line(s / 5200.0, 0.05));
    col = mix(col, vec3(0.4, 0.66, 0.72), win * (0.55 + 0.45 * step(0.25, hb(floor(vec2(s / 1300.0, k))))));
  } else {
    if (d > 45000.0) discard;                                                   // (a far coil: only its outside, or the squeezed depths would flicker between the two)
    float ribs = max(line(s / 1200.0, 0.035), max(line(strip * 2.3, 0.025), smoothstep(0.425, 0.44, strip)));
    float fine = max(line(s / 200.0, 0.02), line(k * 24.0, 0.02)) * (1.0 - smoothstep(2500.0, 9000.0, d));
    if (win > 0.5) {
      float solid = max(ribs, fine * 0.8);
      if (solid < 0.35 && d < 26000.0) discard;                                 // clear glass: the stars, the star and the other coils
      col = mix(vec3(0.02, 0.05, 0.1), vec3(0.34, 0.38, 0.46), solid);
    } else {
      float a, n3; col = land(vec2(s, t + floor(k) * 7000.0), 15000.0, 0.46, a, n3);
      vec2 f = vec2(s, t) / 330.0; float farm = hb(floor(f)), fz = smoothstep(0.52, 0.6, texture2D(uDetail, vec2(s, t) / 9000.0 + 0.13).r) * a;
      vec3 crop = mix(mix(vec3(0.3, 0.27, 0.06), vec3(0.07, 0.2, 0.05), step(0.4, farm)), vec3(0.2, 0.1, 0.05), step(0.82, farm));
      col = mix(col, crop * (0.85 + 0.3 * n3) * (1.0 - 0.5 * max(line(f.x, 0.03), line(f.y, 0.03))), fz * 0.85);          // fields
      float town = smoothstep(0.66, 0.8, texture2D(uDetail, vec2(s, t) / 5200.0 + 0.61).r) * a; vec2 g = vec2(s, t) / 90.0;
      col = mix(col, vec3(0.5, 0.48, 0.5) * (0.35 + 0.8 * hb(floor(g))) * (1.0 - 0.6 * max(line(g.x, 0.09), line(g.y, 0.09))), town);   // towns
      col = mix(col, vec3(0.3, 0.33, 0.4), 1.0 - smoothstep(0.475, 0.485, strip));                                                   // the sill along the glass
      col = min(col * 1.5, vec3(0.7));
    }
    col = mix(col, uHaze, 1.0 - exp(-d / 21000.0));   // the air inside the tube
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  ${FAR_DEPTH}
}`;

const SHELL = HEAD + `
uniform float uR; uniform float uCell; uniform sampler2D uOpen; uniform vec3 uU; uniform vec3 uV; uniform vec3 uCenter; uniform vec3 uSun; uniform vec3 uHot; uniform vec3 uGlow;
vec4 hexGrid(vec2 p) {   // xy: from the cell's middle, zw: the cell's middle
  vec2 r = vec2(1.0, 1.7320508), h = r * 0.5, a = mod(p, r) - h, b = mod(p - h, r) - h, g = dot(a, a) < dot(b, b) ? a : b;
  return vec4(g, p - g);
}
float hexEdge(vec2 g) { g = abs(g); return 0.5 - max(dot(g, vec2(0.5, 0.8660254)), g.x); }   // 0 at the cell's edge, 0.5 in its middle
void main() {
  vec3 n = normalize(vL);
  vec2 m = vec2(dot(n, uU), dot(n, uV)) * uR, p = m / uCell;                    // metres from the point under the arena
  vec4 h = hexGrid(p); float e = hexEdge(h.xy) * uCell;
  vec2 id = floor(vec2(h.z * 2.0, h.w / 0.8660254) + 0.5);
  float open = texture2D(uOpen, (id + 0.5) / 64.0).r, px = fwidth(p.x) + fwidth(p.y);
  vec3 V = normalize(vPw - cameraPosition), C = normalize(uCenter - vPw);
  float d = length(vVp) / uScale, facing = max(dot(V, C), 0.0);
  vec3 col;
  float hole = step(0.5, open) * step(110.0, e);
  if (hole > 0.5) {   // no panel yet: down into the sphere, the star itself when you look straight in, and the far side's lattice
    float star = smoothstep(0.972, 0.985, facing);
    col = mix(uGlow * 0.6, uGlow * 1.1, facing * facing) + uHot * (pow(facing, 8.0) * 0.55 + star * 2.0);
    vec4 fh = hexGrid((m + V.xz * 9000.0) / (uCell * 0.45)); col *= 0.72 + 0.28 * smoothstep(0.02, 0.07, hexEdge(fh.xy));
    col = mix(uGlow * 1.5 + uHot * 0.35, col, smoothstep(110.0, 190.0, e));      // the lit inner edge of the frame
    float strut = min(abs(h.x), min(abs(h.x * 0.5 + h.y * 0.8660254), abs(h.x * 0.5 - h.y * 0.8660254))) * uCell;   // three girders across the gap
    col *= mix(0.12, 1.0, smoothstep(16.0, 24.0 + px * uCell * 0.5, strut));
  } else {
    float tone = hb(id + 3.0), nd = max(dot(n, uSun), 0.0);
    vec4 s1 = hexGrid(m / 310.0); float se = hexEdge(s1.xy); float sub = hb(floor(s1.zw * 4.0 + 0.5));
    float f1 = 1.0 - smoothstep(0.15, 0.6, fwidth(m.x / 310.0) + fwidth(m.y / 310.0));
    vec2 q = m / 62.0; float plate = hb(floor(q)), f2 = 1.0 - smoothstep(0.2, 0.7, fwidth(q.x) + fwidth(q.y));
    col = mix(vec3(0.055, 0.065, 0.1), vec3(0.13, 0.12, 0.15), tone) * (1.0 + f1 * (sub - 0.5) * 0.7 + f2 * (plate - 0.5) * 0.35);
    col *= 1.0 - 0.55 * f1 * (1.0 - smoothstep(0.02, 0.05, se));
    col *= 0.45 + 1.5 * nd;
    float beam = 1.0 - smoothstep(100.0, 112.0, e);                               // the frame the panels sit in
    col = mix(col, vec3(0.2, 0.21, 0.27) * (0.5 + 1.3 * nd), beam);
    col += uGlow * (1.0 - smoothstep(6.0, 14.0 + px * uCell * 0.6, e)) * 0.9;        // starlight leaking through the seams
    float lit = step(0.93, hb(floor(m / 21.0))) * step(0.6, sub) * f2;
    col += vec3(1.0, 0.75, 0.4) * lit * 0.8 + vec3(0.1, 0.7, 1.0) * step(0.9, sub) * f1 * smoothstep(0.1, 0.12, se) * (1.0 - smoothstep(0.14, 0.16, se)) * 0.6;
  }
  col += uGlow * (1.0 - exp(-d / 60000.0)) * 0.3;                                    // hot dust over the shell
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  ${FAR_DEPTH}
}`;
// The hull of a battle station: vL is in metres from the middle of its face. Armour plates in three sizes, dark channels between the big ones, lit
// windows, and power lines along the channels with light running to the reactor on the beat; round the reactor tower a bare yard inside a lit border.
const FORTRESS = HEAD + `
uniform float uR; uniform float uYard; uniform vec3 uDark; uniform vec3 uInkA; uniform vec3 uInkB; uniform float uBeat;
float hex(vec2 p) { p = abs(p); return max(p.x, p.x * 0.5 + p.y * 0.8660254); }
void main() {
  vec2 p = vL.xz; float d = length(vVp), h = hex(p); vec3 col;
  if (vL.y < -1.0) {   // the sides: decks and windows
    vec2 c = vec2(atan(p.x, p.y) * uR / 46.0, vL.y / 13.0); float on = step(0.55, hb(floor(c))) * step(abs(fract(c.x) - 0.5), 0.36) * step(abs(fract(c.y) - 0.5), 0.28);
    col = uDark * (0.5 + 0.5 * line(vL.y / 40.0, 0.06)) + on * vec3(1.0, 0.78, 0.45) * 0.9;
  } else {
    float near = 1.0 - smoothstep(500.0, 2600.0, d), close = 1.0 - smoothstep(150.0, 900.0, d);
    vec2 a = p / vec2(420.0, 300.0); a.x += 0.5 * step(0.5, fract(a.y * 0.5)); vec2 ia = floor(a); float ta = hb(ia + 3.0);            // the big plates, laid like bricks
    vec2 b = p / mix(vec2(84.0, 60.0), vec2(60.0, 100.0), step(0.5, ta)); float tb = hb(floor(b) + 11.0);                             // the middling ones: the way they lie changes from plate to plate
    vec2 c = p / vec2(21.0, 15.0); float tc = hb(floor(c) + 29.0);
    float la = max(line(a.x, 0.014), line(a.y, 0.02)), lb = max(line(b.x, 0.012), line(b.y, 0.012)), lc = max(line(c.x, 0.03), line(c.y, 0.03)), raised = step(0.72, tb);
    col = uDark * (0.7 + 0.75 * ta) * mix(1.0, 0.7 + 0.6 * tb, near) * mix(1.0, 0.78 + 0.44 * tc, close * raised);
    col = mix(col, uInkA * (0.35 + 0.25 * tb), step(0.9, ta) * step(0.35, tb));                                                        // here and there a plate in the owner's paint
    col *= 1.0 - 0.7 * la - 0.45 * near * lb - 0.35 * close * raised * lc;
    float lamps = step(0.8, tc) * step(0.62, tb) * step(tb, 0.72) * step(abs(fract(c.x) - 0.5), 0.3) * step(abs(fract(c.y) - 0.5), 0.2);
    col += lamps * near * mix(vec3(1.0, 0.75, 0.4), uInkB, step(0.93, tc)) * 0.8;
    // power lines, two ways across the hull
    vec2 w = p / vec2(1260.0, 900.0); float run = fract(h / 1500.0 + uBeat), glow = 0.18 + 1.1 * smoothstep(0.8, 1.0, 1.0 - run);
    col += uInkB * max(line(w.x, 0.0035), line(w.y, 0.005)) * glow * step(uYard, h);
    if (h < uYard) {   // the yard: bare and dark, with cables in to the tower
      float s = atan(p.x, p.y) / 6.2831853 * 12.0;
      col = mix(col, uDark * (0.45 + 0.3 * tb), 0.75) + uInkB * line(s, 0.05 * 110.0 / max(h, 110.0)) * glow * 0.8;
    }
    col += uInkB * (1.0 - smoothstep(5.0, 8.0, abs(h - uYard))) * 0.8 + uInkB * smoothstep(uR - 60.0, uR - 20.0, h) * 0.7;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  ${FAR_DEPTH}
}`;
// How far (x, z) lies outside a six-sided station whose sides are r from its middle (below 0: over it). Its corners point along z.
export const hexOut = (x, z, r) => { const a = Math.abs(x); return Math.max(a, a * 0.5 + Math.abs(z) * 0.8660254) - r; };
// The light standing up out of the open cells
const SHAFT = `
uniform mat4 projectionMatrix; uniform float uScale; uniform vec3 uGlow;
varying vec2 vM; varying vec3 vL; varying vec3 vVp; varying vec3 vPw;
void main() {
  float k = 1.0 - vM.y; gl_FragColor = vec4(uGlow * k * k * 0.13 * smoothstep(200.0, 900.0, length(vVp) / uScale) * smoothstep(20000.0, 5000.0, length(vVp) / uScale), 1.0);
  #include <colorspace_fragment>
  ${FAR_DEPTH}
}`;

const material = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, fog: false, toneMapped: false, ...extra });
function mesh(geo, mat, order, root) { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; m.frustumCulled = false; root.add(m); return m; }
function buffers(pos, uv, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
  return g;
}
// Triangles for a grid of rows x cols points
function grid(rows, cols) { const ix = []; for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) { const a = i * cols + j, b = a + cols; ix.push(a, b, a + 1, b, b + 1, a + 1); } return ix; }

const BUILD = {
  // The ring's axis runs along x; the arena hangs over its floor, nearer one rim wall (M.offset metres from the middle)
  ringworld(root, P, M, shared) {
    const R = P.radius, half = M.width / 2, top = M.wall, center = new THREE.Vector3(M.offset, R - P.startAlt, 0);
    const prof = [[-half, top], [-half, top * 0.5], [-half, 1], [-half, 0]]; for (let i = 1; i < 8; i++) prof.push([-half + (i / 8) * M.width, 0]); prof.push([half, 0], [half, 1], [half, top * 0.5], [half, top]);
    const pos = [], uv = [], N = 400;
    for (let i = 0; i <= N; i++) { const a = (i / N - 0.5) * Math.PI * 2; for (const [x, h] of prof) { pos.push(x, -Math.cos(a) * (R - h), -Math.sin(a) * (R - h)); uv.push(a * R, h); } }
    mesh(buffers(pos, uv, grid(N + 1, prof.length)), material(RING, { ...shared, uR: { value: R }, uHalf: { value: half }, uHaze: { value: new THREE.Vector3(...M.haze) } }, { side: THREE.DoubleSide }), -10, root);
    const wallGap = (pos) => half - Math.abs(pos.x - center.x);
    return { center,
      altitude(pos) { const floor = R - Math.hypot(pos.y - center.y, pos.z - center.z); return floor < top ? Math.min(floor, wallGap(pos)) : floor; },
      up(pos, out) {
        const y = center.y - pos.y, z = center.z - pos.z, floor = R - Math.hypot(y, z);
        if (floor < top && wallGap(pos) < floor) return out.set(pos.x > center.x ? -1 : 1, 0, 0);   // beside a rim wall: away from it
        return out.set(0, y, z).normalize();
      } };
  },
  // The tube bends round its star in a circle (radius M.bend) under the arena, and further off climbs into a coil (M.pitch apart)
  topopolis(root, P, M, shared) {
    const R = P.radius, n = new THREE.Vector3(...M.towardStar).normalize();   // from the tube to the star
    const T = new THREE.Vector3(0, 0, -1).addScaledVector(n, n.z).normalize(), B = new THREE.Vector3().crossVectors(T, n);
    const center = n.clone().multiplyScalar(M.bend + R - P.startAlt);
    const line = [0]; while (line[line.length - 1] < M.turns * Math.PI) { const a = line[line.length - 1]; line.push(a + (a < 0.6 ? 0.02 : 0.09)); }
    const phis = [...line.slice(1).reverse().map((a) => -a), ...line], cols = 49, pos = [], uv = [], v = new THREE.Vector3(), c = new THREE.Vector3(), into = new THREE.Vector3();
    for (const f of phis) {
      const lift = Math.max(0, Math.abs(f) - 0.5);
      into.copy(n).multiplyScalar(Math.cos(f)).addScaledVector(T, -Math.sin(f));
      c.copy(into).multiplyScalar(-M.bend).addScaledVector(B, Math.sign(f) * M.pitch * (lift * lift / (lift + 0.5)) / (Math.PI * 2));
      for (let j = 0; j < cols; j++) { const a = (j / (cols - 1)) * Math.PI * 2; v.copy(c).addScaledVector(into, R * Math.cos(a)).addScaledVector(B, R * Math.sin(a)); pos.push(v.x, v.y, v.z); uv.push(f * M.bend, j / (cols - 1)); }
    }
    mesh(buffers(pos, uv, grid(phis.length, cols)), material(TUBE, { ...shared, uR: { value: R }, uHaze: { value: new THREE.Vector3(...M.haze) } }, { side: THREE.DoubleSide }), -10, root);
    const q = new THREE.Vector3();
    const off = (pos) => { q.subVectors(pos, center); const b = q.dot(B); q.addScaledVector(B, -b); const r = q.length(); q.multiplyScalar((M.bend - r) / (r || 1)).addScaledVector(B, -b); return q; };   // from pos to the tube's middle line
    return { center,
      altitude(pos) { return R - off(pos).length(); },
      up(pos, out) { out.copy(off(pos)); return out.lengthSq() > 1 ? out.normalize() : out.copy(n); } };
  },
  // A flat six-sided station, its face `startAlt` metres under the arena and level; P.radius = from the middle to a side, M.offset = how far its middle lies ahead (-z).
  // planet.beat (counts the beats, run/trench.js) moves the light.
  fortress(root, P, M, shared) {
    const R = P.radius, D = M.thick, center = new THREE.Vector3(0, -P.startAlt, -M.offset), beat = { value: 0 }, rc = R / 0.8660254;
    const geo = new THREE.CylinderGeometry(rc, rc * 0.985, D, 6, 1).translate(0, -D / 2, 0);
    mesh(geo, material(FORTRESS, { ...shared, uR: { value: R }, uYard: { value: M.yard }, uDark: { value: new THREE.Vector3(...M.dark) }, uInkA: { value: new THREE.Vector3(...M.inks[0]) }, uInkB: { value: new THREE.Vector3(...M.inks[1]) }, uBeat: beat }), -10, root);
    const out = (pos) => hexOut(pos.x - center.x, pos.z - center.z, R);
    return { center, beat,
      altitude(pos) { const y = pos.y - center.y, o = out(pos), v = y > -D / 2 ? y : -D - y; return o > 0 ? Math.hypot(o, Math.max(0, v)) : v; },
      up(pos, o) {
        const y = pos.y - center.y, k = out(pos);
        if (k <= 0) return o.set(0, y > -D / 2 ? 1 : -1, 0);
        const x = pos.x - center.x, z = pos.z - center.z, r = Math.hypot(x, z); return o.set(x / r * k, y > 0 ? y : Math.min(0, y + D), z / r * k).normalize();
      } };
  },
  dyson(root, P, M, shared, sunDir) {
    const R = P.radius, A = new THREE.Vector3(...P.direction).normalize().negate(), center = A.clone().multiplyScalar(-(R + P.startAlt));
    const U = new THREE.Vector3(1, 0, 0).addScaledVector(A, -A.x).normalize(), W = new THREE.Vector3().crossVectors(A, U);   // axes on the shell under the arena
    // Which cells are still open (a 64 x 64 pattern): few on the near side, more and more towards the building front ahead (-z)
    const cells = new Uint8Array(64 * 64 * 4), open = [], row = Math.sqrt(3) / 2, D = Math.sign(W.z) || 1;
    let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const i = x < 32 ? x : x - 64, j = y < 32 ? y : y - 64, ahead = -j * row * D * M.cell, on = rand() < M.open + (M.openAhead - M.open) * Math.min(1, Math.max(0, ahead / 15000));
      cells.set([on ? 255 : 0, 0, 0, 255], (y * 64 + x) * 4);
      if (on && (i + j) % 2 === 0) open.push([i * 0.5 * M.cell, j * row * M.cell]);
    }
    const tex = new THREE.DataTexture(cells, 64, 64, THREE.RGBAFormat); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
    const glow = { value: new THREE.Vector3(...M.glow) }, uC = { value: new THREE.Vector3() };
    const cap = new THREE.SphereGeometry(R, 96, 40, 0, Math.PI * 2, 0, 0.9).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), A));   // (only the part you can ever see, so its facets are fine)
    mesh(cap, material(SHELL, { ...shared, uR: { value: R }, uCell: { value: M.cell }, uOpen: { value: tex }, uU: { value: U }, uV: { value: W }, uCenter: uC,
      uSun: { value: sunDir }, uHot: { value: new THREE.Vector3(...M.hot) }, uGlow: glow }), -10, root);
    const pos = [], uv = [], ix = [], v = new THREE.Vector3();
    for (const [x, y] of open) {
      if (Math.hypot(x, y) > M.shaftRange) continue;
      const base = pos.length / 3, r = M.cell / Math.sqrt(3) * 0.88;
      for (let k = 0; k <= 6; k++) for (const h of [0, 1]) {
        const a = (k / 6 + 1 / 12) * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        v.copy(A).multiplyScalar(Math.sqrt(R * R - px * px - py * py)).addScaledVector(U, px).addScaledVector(W, py).multiplyScalar(1 + (h * M.shaft) / R); pos.push(v.x, v.y, v.z); uv.push(k, h);
      }
      for (let k = 0; k < 6; k++) { const a = base + k * 2; ix.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
    }
    mesh(buffers(pos, uv, ix), material(SHAFT, { uScale: shared.uScale, uGlow: glow }, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }), -8, root);
    const q = new THREE.Vector3();
    return { center, tick() { uC.value.copy(root.position); }, altitude(pos) { return q.subVectors(pos, center).length() - R; }, up(pos, out) { return out.subVectors(pos, center).normalize(); } };
  },
};

export function buildMega(root, P, sunDir, S) {
  const M = P.mega, shared = { uScale: { value: S }, uTime: { value: 0 }, uDetail: { value: surface('detail') }, uTint: { value: new THREE.Color(...(M.haze || M.glow || M.dark)) } };   // (uTint: the flat colour the BOTH EYES trial renderer shows instead)
  const b = BUILD[M.kind](root, P, M, shared, sunDir);
  const planet = { center: b.center, radius: P.radius, mega: M.kind, entryAlt: P.entryAlt, damageAlt: P.damageAlt, altitude: b.altitude, up: b.up, beat: b.beat };
  return { planet, center: b.center, update(dt) { shared.uTime.value += dt; if (b.tick) b.tick(); } };
}
