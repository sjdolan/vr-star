// ---------------------------------------------------------------------------
// sparks.js - the "fireworks": thousands of tiny glowing sparks, drawn in ONE draw call.
//
// Laser trails, bolt fizzles, hit sprays, plasma trails and flak star-shells all come from here.
// Built for the Quest: one fixed ring buffer of sparks, and each spark's whole flight is worked out
// on the graphics card from where/when it was born (start point, velocity, drag, life). The CPU only
// writes a few numbers when a spark is born, and nothing is created or thrown away while playing.
// If more sparks are asked for than the buffer holds, the oldest are simply reused.
//
// ctx.sparks.emit(pos, vel, color, size, life, drag)   one spark (color = THREE.Color, size in metres)
// ctx.sparks.burst(pos, count, speed, color, opts)     a round burst (a firework shell)
// Numbers: CONFIG.fx.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const VERT = /* glsl */`
  attribute vec3 aVel;
  attribute vec3 aColor;
  attribute vec4 aT;          // birth time, life, size (m), drag
  uniform float uTime, uScale;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float age = uTime - aT.x;
    if (age < 0.0 || age > aT.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; return; }
    float k = aT.w > 0.0 ? (1.0 - exp(-aT.w * age)) / aT.w : age;      // how far drag lets it travel
    vec4 mv = modelViewMatrix * vec4(position + aVel * k, 1.0);
    gl_Position = projectionMatrix * mv;
    float f = age / aT.y;
    float tw = 0.7 + 0.3 * sin(age * 38.0 + float(gl_VertexID) * 1.7);   // crackle / twinkle
    vA = (1.0 - f) * (1.0 - f) * tw * smoothstep(6.0, 30.0, -mv.z);   // sparks right on your own canopy fade out (no blobs in your face)
    vColor = mix(vec3(1.0), aColor, smoothstep(0.0, 0.18, f));          // born white-hot, cools to its colour
    gl_PointSize = clamp(aT.z * (1.0 - 0.5 * f) * projectionMatrix[1][1] * uScale / -mv.z, 2.0, 48.0);
  }`;
const FRAG = /* glsl */`
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = dot(d, d) * 4.0;
    if (r > 1.0) discard;
    float a = (1.0 - r);
    gl_FragColor = vec4(vColor * a * a * vA * 1.6, 1.0);
  }`;

export function createSparks(scene, renderer) {
  const N = (CONFIG.fx && CONFIG.fx.sparkBudget) || 6000;
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), col = new Float32Array(N * 3), tt = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) tt[i * 4] = -1e6;   // all dead at the start
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aVel = new THREE.BufferAttribute(vel, 3).setUsage(THREE.DynamicDrawUsage);
  const aCol = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
  const aT = new THREE.BufferAttribute(tt, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aVel', aVel); geo.setAttribute('aColor', aCol); geo.setAttribute('aT', aT);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uScale: { value: 360 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  scene.add(points);
  // upload only the slots written since the last frame, just before drawing
  points.onBeforeRender = () => {
    if (hi < lo) return;
    for (const a of all) { a.clearUpdateRanges(); a.addUpdateRange(lo * a.itemSize, (hi - lo + 1) * a.itemSize); a.needsUpdate = true; }
    lo = N; hi = -1;
  };

  let head = 0, time = 0, lo = N, hi = -1;
  const all = [aPos, aVel, aCol, aT];

  function emit(p, v, c, size = 1, life = 0.5, drag = 1.5) {
    const i = head; head = (head + 1) % N;
    if (i < lo) lo = i; if (i > hi) hi = i;
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    tt[i * 4] = time; tt[i * 4 + 1] = life; tt[i * 4 + 2] = size; tt[i * 4 + 3] = drag;
  }
  const v = new THREE.Vector3(), c2 = new THREE.Color();
  // A round burst: sparks thrown out evenly in all directions (plus `inherit`, e.g. the shell's own velocity).
  // opts: { size, life, drag, inherit, spread (0..1 speed randomness), hueJitter, palette: [THREE.Color...] }
  function burst(p, count, speed, color, opts = {}) {
    const size = opts.size || 1.5, life = opts.life || 1, drag = opts.drag == null ? 2 : opts.drag, sp = opts.spread == null ? 0.35 : opts.spread;
    for (let i = 0; i < count; i++) {
      // even directions on a sphere (golden spiral), a little shuffled
      const y = 1 - 2 * (i + Math.random() * 0.6) / count, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + Math.random() * 0.3;
      const s = speed * (1 - sp + sp * Math.random());
      v.set(Math.cos(a) * r * s, y * s, Math.sin(a) * r * s);
      if (opts.inherit) v.add(opts.inherit);
      const cc = opts.palette ? opts.palette[i % opts.palette.length] : color;
      if (opts.hueJitter) { cc.getHSL(hsl); c2.setHSL(hsl.h + (Math.random() - 0.5) * opts.hueJitter, hsl.s, hsl.l); } else c2.copy(cc);
      emit(p, v, c2, size * (0.7 + 0.6 * Math.random()), life * (0.75 + 0.5 * Math.random()), drag);
    }
  }
  const hsl = {};

  return {
    emit, burst, points,
    eye: new THREE.Vector3(),   // where the viewer is (world): bolts use it to stay thick enough to see far away
    update(dt, ctx) {
      time += dt;
      mat.uniforms.uTime.value = time;
      // point size scale = half the render target height (in VR, about one eye's height)
      mat.uniforms.uScale.value = renderer && renderer.xr && renderer.xr.isPresenting ? 900 : (renderer ? renderer.domElement.height * 0.5 : 360);
      if (ctx && ctx.camera) ctx.camera.getWorldPosition(this.eye);
    },
  };
}
