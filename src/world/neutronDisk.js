// ---------------------------------------------------------------------------
// neutronDisk.js - the NEUTRON STAR map's "planet": a vast, flat accretion disk of glowing plasma below
// the arena, a tiny blinding star at its middle (the sun glow in space.js sits in its direction) and two
// pale jets shooting out of the star's poles.
//
// It plays by the planet's rules (planet.js): planet.altitude(pos) is your height above the disk, so the
// warning sign, the burn damage, the ALT readout, AI avoidance and the respawn checks all just work.
// Drawn like the planet: a copy scaled by S about the ship, writing true depth per pixel (farDepth.js: the star is 40 km away and
// more, and the disk in front must still hide the lower jet and the lower half of the black hole).
// The plasma streams round the star (inner parts faster), slowly: about 10 m/s under the arena (VR comfort).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { surface } from './surfaces.js';
import { FAR_DEPTH } from './farDepth.js';

const DISK_VERT = `
varying vec3 vPw; varying vec3 vVp;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPw = w.xyz; vec4 mv = viewMatrix * w; vVp = mv.xyz; gl_Position = projectionMatrix * mv; }`;
// plasma(): its colour at r true metres from the star and the place p in the noise picture; turned(): the angle th round the star, with the streaming taken off
const PLASMA = `
uniform mat4 projectionMatrix; uniform float uScale; uniform vec3 uStar; uniform vec3 uA; uniform vec3 uB; uniform float uIn; uniform float uOut; uniform float uArena;
uniform float uTime; uniform float uSpin; uniform sampler2D uDetail; uniform vec3 uTint; uniform float uMix;
varying vec3 vPw; varying vec3 vVp;
vec3 ramp(float T) {
  vec3 c = mix(vec3(0.30, 0.03, 0.02), vec3(1.0, 0.36, 0.07), smoothstep(0.05, 0.3, T));
  c = mix(c, vec3(1.0, 0.86, 0.6), smoothstep(0.3, 0.62, T));
  return mix(c, vec3(0.78, 0.88, 1.0), smoothstep(0.62, 1.0, T));
}
float turned(float r, float th) {
  float om = uSpin * 0.00024 * pow(r / uArena, -1.5);          // Keplerian: the inside turns faster
  return th - uTime * om;
}
vec3 plasma(float r, vec2 p) {
  vec2 d1 = texture2D(uDetail, p).rg;
  vec2 d2 = texture2D(uDetail, p * vec2(4.3, 3.1) + 0.37).rg;
  vec2 d3 = texture2D(uDetail, p * vec2(17.0, 11.0) + 0.71).rg;
  float n = d1.r * 0.55 + d2.r * 0.3 + d3.r * 0.15;
  float s = smoothstep(0.5, 0.95, n);
  float T = pow(max(r, uIn) / uIn, -0.75);
  float gaps = 1.0 - 0.75 * smoothstep(0.035, 0.0, abs(log(r / 26000.0))) - 0.6 * smoothstep(0.05, 0.0, abs(log(r / 95000.0)));
  float edge = smoothstep(uIn, uIn * 1.25, r) * smoothstep(uOut, uOut * 0.55, r);
  float lanes = 0.35 + 0.65 * smoothstep(0.25, 0.6, d1.g);                       // darker lanes between the streams
  float glowK = 0.004 + (0.8 * pow(s, 3.0) + 0.22 * smoothstep(0.92, 1.0, d2.g) + 0.1 * smoothstep(0.94, 1.0, d3.g)) * lanes;
  vec3 rc = ramp(T); rc = mix(rc, dot(rc, vec3(0.35, 0.5, 0.15)) * uTint * 1.6, uMix);   // a faction's pulsar: the plasma shifted toward its colour
  return rc * glowK * min(2.2, pow(T, 1.3) * 2.4) * gaps * edge;   // (linear light: dark stays really dark on screen)
}`;
const DISK_FRAG = `${PLASMA}
void main() {
  vec3 rel = (vPw - uStar) / uScale;                          // true metres from the star
  float r = length(rel.xz);
  float ph = turned(r, atan(dot(rel, uB), dot(rel, uA)));      // 0 = towards the arena (the seam is behind the star)
  gl_FragColor = vec4(plasma(r, vec2(r / 2600.0, ph * r / 30000.0)), 1.0);   // stretched along the orbit: long streams
  #include <colorspace_fragment>
${FAR_DEPTH}
}`;
// The black hole (the Core map): a flat card that always faces you, with a perfectly black disc on it (no rim light: nothing gets out of a black hole).
// Round that the card shows the far side of the disk where gravity bends its light up over the hole. No picture is distorted: each pixel asks
// where its ray of light comes down on the disk, which bendTable() worked out beforehand, and shows the plasma there. (disk.lens 0 = only the black disc)
const HOLE_FRAG = `${PLASMA}
uniform float uHole; uniform float uLens; uniform sampler2D uBend;
void main() {
  vec3 C = (uStar - cameraPosition) / uScale; float d = length(C);
  vec3 D = normalize(vPw - cameraPosition), e0 = -C / d;       // e0: from the hole to you
  vec3 side = D - e0 * dot(D, e0); float sn = length(side), b = d * sn;   // b: how wide of the hole the ray is aimed
  vec4 o = vec4(0.0, 0.0, 0.0, 1.0);
  float push = 11000.0;                                        // black: in front of the foot of the jet, as far as depth goes (but behind the near part of the disk)
  if (b > uHole && uLens > 0.0) {
    push = -12000.0;                                           // the bent light comes from behind the hole and the jet
    vec3 e1 = side / sn;
    float phi = atan(e0.y, -e1.y);                             // how far round the hole the ray meets the disk
    float x = (b - uHole) / (uLens - uHole);
    float u = texture2D(uBend, vec2(x, phi / ${(1.5 * Math.PI).toFixed(6)})).r;
    if (phi < 1.5708 && u > 0.0 && u <= 1.0) discard;             // the near part of the disk is there, drawn already
    if (phi < 1.5708) { phi += 3.141593; u = texture2D(uBend, vec2(x, phi / ${(1.5 * Math.PI).toFixed(6)})).r; }   // through the gap in front of the hole: on to the underside of the far part
    float r = uIn / max(u, 1e-4);
    vec3 at = e0 * cos(phi) + e1 * sin(phi);
    vec3 col = plasma(clamp(r, uIn, uOut), vec2(0.8 * log(r / uIn), 0.55 * turned(r, atan(-dot(at, uB), -dot(at, uA)))));   // (broad streams: the whole far side is squeezed into a narrow arc, and fine ones would shimmer. The seam is on the near side here)
    float a = step(uIn / uOut, u) * smoothstep(1.0, 0.55, x);
    if (r < uIn * 1.04) { push = 11000.0; col = vec3(0.0); }    // inside the bent light: black
    o = vec4(col * 1.15, a);
  }
  gl_FragColor = o;
  #include <colorspace_fragment>
  gl_FragColor.rgb *= o.a;
${FAR_DEPTH.replace('vVp.z / uScale', 'vVp.z / uScale + push')}
}`;
// How light bends round the hole. Across: how wide of it the ray is aimed (from the black edge to the card's edge); up: the angle swept round it (0 to
// 270 degrees); value: the disk's inner edge / distance from the hole there (0 or less = gone for good). The path of light near a black hole: u'' = 3 m u^2 - u, u = 1 / distance.
function bendTable(hole, lens, from, inner) {
  const W = 256, H = 256, STEPS = 4, data = new Float32Array(W * H), u0 = 1 / from;
  let m = hole / Math.sqrt(27); for (let i = 0; i < 8; i++) m = hole / Math.sqrt(27 * (1 - 2 * m * u0));   // the hole that looks this big from there
  const f = 1 - 2 * m * u0, h = (1.5 * Math.PI) / (H * STEPS), acc = (u) => 3 * m * u * u - u;
  for (let i = 0; i < W; i++) {
    const sin = (hole + (lens - hole) * (i + 0.5) / W) / from;
    let u = u0, v = u0 * Math.sqrt(f) * Math.sqrt(1 - sin * sin) / sin;
    for (let k = 0; k < H * STEPS; k++) {
      if (k % STEPS === STEPS / 2) data[(k - STEPS / 2) / STEPS * W + i] = u * inner;   // (texel centres)
      const um = u + v * h / 2, vm = v + acc(u) * h / 2;
      u = Math.max(-u0, Math.min(1 / m, u + vm * h)); v += acc(um) * h;
    }
  }
  const half = new Uint16Array(W * H * 4); for (let i = 0; i < W * H; i++) half[i * 4] = THREE.DataUtils.toHalfFloat(data[i]);
  const t = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
const JET_VERT = `
varying vec2 vUv; varying vec3 vN; varying vec3 vPw; varying vec3 vVp;
void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vPw = w.xyz; vec4 mv = viewMatrix * w; vVp = mv.xyz; gl_Position = projectionMatrix * mv; }`;
const JET_FRAG = `
uniform mat4 projectionMatrix; uniform float uScale; uniform float uTime; uniform vec3 uJet;
varying vec2 vUv; varying vec3 vN; varying vec3 vPw; varying vec3 vVp;
void main() {
  vec3 V = normalize(cameraPosition - vPw);
  float core = pow(abs(dot(normalize(vN), V)), 3.5);   // soft edges: a glow, not a pipe
  float along = 1.0 - vUv.y;                                   // 1 at the star, 0 at the far end
  float knots = 0.75 + 0.25 * sin(vUv.y * 40.0 - uTime * 0.6);
  vec3 col = uJet * core * pow(along, 1.6) * knots * 0.3;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
${FAR_DEPTH}
}`;

// root: the scaled group (planet.js moves it every frame). Returns { planet, center, update(dt, time) }.
export function buildDisk(root, P, sunDir, S) {
  const D = P.disk;
  const h = new THREE.Vector3(sunDir.x, 0, sunDir.z).normalize();          // towards the star, flat
  const center = h.clone().multiplyScalar(D.distance).setY(-P.startAlt);   // the star (and the disk's middle), true metres
  const a = h.clone().negate(), b = new THREE.Vector3(0, 1, 0).cross(a).normalize();

  const detail = surface('detail');
  const uniforms = { uScale: { value: S }, uStar: { value: new THREE.Vector3() }, uA: { value: a }, uB: { value: b }, uIn: { value: D.inner }, uOut: { value: D.outer },
    uArena: { value: D.distance }, uTime: { value: 0 }, uSpin: { value: D.spin }, uDetail: { value: detail }, uTint: { value: new THREE.Vector3(...(D.tint || [1, 1, 1])) }, uMix: { value: D.tintMix || 0 } };
  const geo = new THREE.RingGeometry(D.inner, D.outer, 256, 1);
  geo.rotateX(-Math.PI / 2);
  const disk = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: DISK_VERT, fragmentShader: DISK_FRAG, uniforms, side: THREE.DoubleSide, fog: false, toneMapped: false }));
  disk.renderOrder = -10; disk.frustumCulled = false;
  root.add(disk);

  const jetU = { uScale: { value: S }, uTime: { value: 0 }, uJet: { value: new THREE.Vector3(...(D.jetTint || [0.45, 0.6, 1.0])) } };
  // the jets hang off a pivot at the star: still (skirmish Neutron Star), sweeping round (a pulsar: sector bosses) or swinging like a metronome (the Core)
  const pivot = new THREE.Group(); root.add(pivot);
  const jetMat = new THREE.ShaderMaterial({ vertexShader: JET_VERT, fragmentShader: JET_FRAG, uniforms: jetU,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, transparent: false, depthWrite: false, depthTest: true, fog: false, toneMapped: false });
  for (const s of [1, -1]) {
    const jg = new THREE.CylinderGeometry(11000, 700, 130000, 24, 1, true);
    jg.translate(0, 65000, 0);
    if (s < 0) jg.rotateX(Math.PI);
    const jet = new THREE.Mesh(jg, jetMat);
    jet.renderOrder = -8; jet.frustumCulled = false;
    pivot.add(jet);
  }
  let hole = null;
  if (D.hole) {
    const R = D.inner * 0.6, lens = D.lens || 0, wide = lens ? lens * 1.1 : R;
    hole = new THREE.Mesh(new THREE.CircleGeometry(wide / Math.sqrt(1 - (wide / D.distance) ** 2), 128), new THREE.ShaderMaterial({ vertexShader: DISK_VERT, fragmentShader: HOLE_FRAG,
      uniforms: { ...uniforms, uColor: { value: new THREE.Color(0) }, uHole: { value: R }, uLens: { value: lens }, uBend: { value: lens ? bendTable(R, lens, D.distance, D.inner) : null } },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: false, toneMapped: false }));
    hole.renderOrder = -9; hole.frustumCulled = false;
    root.add(hole);
  }
  const qTilt = new THREE.Quaternion(), qSpin = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), toYou = new THREE.Vector3();

  const planet = {
    center, radius: 0, body: disk, disk: true,
    entryAlt: P.entryAlt, damageAlt: P.damageAlt,
    altitude(pos) { return pos.y - center.y; },
    up(pos, out) { return out.set(0, 1, 0); },
  };
  let t = 0;
  return {
    planet, center,
    update(dt) {
      t += dt;
      uniforms.uStar.value.copy(root.position);
      if (hole) hole.quaternion.setFromUnitVectors(Z, toYou.subVectors(root.position, center).normalize());   // (root lies on the line from you to the centre)
      uniforms.uTime.value = t; jetU.uTime.value = t;
      if (D.sweep) { qTilt.setFromAxisAngle(X, D.sweep.tiltDeg * Math.PI / 180); qSpin.setFromAxisAngle(Y, (t / D.sweep.period) * Math.PI * 2); pivot.quaternion.multiplyQuaternions(qSpin, qTilt); }
      else if (D.metronome) pivot.quaternion.setFromAxisAngle(a, (D.metronome.swingDeg * Math.PI / 180) * Math.sin((t / D.metronome.period) * Math.PI * 2));
    },
  };
}
