// ---------------------------------------------------------------------------
// neutronDisk.js - the NEUTRON STAR map's "planet": a vast, flat accretion disk of glowing plasma below
// the arena, a tiny blinding star at its middle (the sun glow in space.js sits in its direction) and two
// pale jets shooting out of the star's poles.
//
// It plays by the planet's rules (planet.js): planet.altitude(pos) is your height above the disk, so the
// warning sign, the burn damage, the ALT readout, AI avoidance and the respawn checks all just work.
// Drawn like the planet: a copy scaled by S about the ship, writing true depth per pixel.
// The plasma streams round the star (inner parts faster), slowly: about 10 m/s under the arena (VR comfort).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { paintDetail, cached } from './planet.js';

const DISK_VERT = `
varying vec3 vPw; varying vec3 vVp;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPw = w.xyz; vec4 mv = viewMatrix * w; vVp = mv.xyz; gl_Position = projectionMatrix * mv; }`;
const DISK_FRAG = `
uniform mat4 projectionMatrix; uniform float uScale; uniform vec3 uStar; uniform vec3 uA; uniform vec3 uB; uniform float uIn; uniform float uOut; uniform float uArena;
uniform float uTime; uniform float uSpin; uniform sampler2D uDetail; uniform vec3 uTint; uniform float uMix;
varying vec3 vPw; varying vec3 vVp;
vec3 ramp(float T) {
  vec3 c = mix(vec3(0.30, 0.03, 0.02), vec3(1.0, 0.36, 0.07), smoothstep(0.05, 0.3, T));
  c = mix(c, vec3(1.0, 0.86, 0.6), smoothstep(0.3, 0.62, T));
  return mix(c, vec3(0.78, 0.88, 1.0), smoothstep(0.62, 1.0, T));
}
void main() {
  vec3 rel = (vPw - uStar) / uScale;                          // true metres from the star
  float r = length(rel.xz);
  float th = atan(dot(rel, uB), dot(rel, uA));                 // 0 = towards the arena (the seam is behind the star)
  float om = uSpin * 0.00024 * pow(r / uArena, -1.5);          // Keplerian: the inside turns faster
  float ph = th - uTime * om;
  vec2 p = vec2(r / 2600.0, ph * r / 30000.0);                 // stretched along the orbit: long streams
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
  vec3 col = rc * glowK * min(2.2, pow(T, 1.3) * 2.4) * gaps * edge;   // (linear light: dark stays really dark on screen)
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  float zt = vVp.z / uScale;
  float ndc = (projectionMatrix[2][2] * zt + projectionMatrix[3][2]) / (-zt);
  gl_FragDepth = clamp(ndc * 0.5 + 0.5, 0.0, 1.0);
}`;
// The black hole (the Core map): a sphere of pure black that hides the disk behind it (same true-depth trick)
const HOLE_FRAG = `
uniform mat4 projectionMatrix; uniform float uScale;
varying vec2 vUv; varying vec3 vN; varying vec3 vPw; varying vec3 vVp;
void main() {
  vec3 V = normalize(cameraPosition - vPw);
  float rim = pow(1.0 - abs(dot(normalize(vN), V)), 6.0);   // a thin glowing photon ring round the edge
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.7) * rim * 0.9, 1.0);
  #include <colorspace_fragment>
  float zt = vVp.z / uScale;
  float ndc = (projectionMatrix[2][2] * zt + projectionMatrix[3][2]) / (-zt);
  gl_FragDepth = clamp(ndc * 0.5 + 0.5, 0.0, 1.0);
}`;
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
  float zt = vVp.z / uScale;
  float ndc = (projectionMatrix[2][2] * zt + projectionMatrix[3][2]) / (-zt);
  gl_FragDepth = clamp(ndc * 0.5 + 0.5, 0.0, 1.0);
}`;

// root: the scaled group (planet.js moves it every frame). Returns { planet, center, update(dt, time) }.
export function buildDisk(root, P, sunDir, S) {
  const D = P.disk;
  const h = new THREE.Vector3(sunDir.x, 0, sunDir.z).normalize();          // towards the star, flat
  const center = h.clone().multiplyScalar(D.distance).setY(-P.startAlt);   // the star (and the disk's middle), true metres
  const a = h.clone().negate(), b = new THREE.Vector3(0, 1, 0).cross(a).normalize();

  const detail = cached('detail', () => paintDetail(512));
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
  if (D.hole) {
    const hole = new THREE.Mesh(new THREE.SphereGeometry(D.inner * 0.6, 48, 24), new THREE.ShaderMaterial({ vertexShader: JET_VERT, fragmentShader: HOLE_FRAG, uniforms: { uScale: { value: S } }, fog: false, toneMapped: false }));
    hole.renderOrder = -9; hole.frustumCulled = false;
    root.add(hole);
  }
  const qTilt = new THREE.Quaternion(), qSpin = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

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
      uniforms.uTime.value = t; jetU.uTime.value = t;
      if (D.sweep) { qTilt.setFromAxisAngle(X, D.sweep.tiltDeg * Math.PI / 180); qSpin.setFromAxisAngle(Y, (t / D.sweep.period) * Math.PI * 2); pivot.quaternion.multiplyQuaternions(qSpin, qTilt); }
      else if (D.metronome) pivot.quaternion.setFromAxisAngle(a, (D.metronome.swingDeg * Math.PI / 180) * Math.sin((t / D.metronome.period) * Math.PI * 2));
    },
  };
}
