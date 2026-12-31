// ---------------------------------------------------------------------------
// beams.js - draws every laser bolt in the game, and the flashes they make, in TWO draw calls (ctx.beams).
//
//   1. the bolts     one instance per bolt in flight. The lasers only move their bolts; flush() copies where they are.
//   2. the flashes   muzzle flashes, shock rings and flying streaks of hot metal: a fixed ring buffer whose motion is
//                    worked out on the graphics card, like sparks.js. Nothing is created or thrown away while playing.
//
// Both use one shape: a "capsule" that always faces you: a round cap, a body and another round cap. A bolt seen end-on
// (your own shots, or fire coming straight at you) fades over to a round glow at its head, so there is never a flat edge.
//
//   ctx.beams.add(b) / remove(b)      b = a bolt { mesh (position, quaternion, scale), flown, phase, tint, power, perfect }
//   ctx.beams.flash(pos, vel, color, size, life, power)             a star-shaped flash
//   ctx.beams.ring(pos, vel, color, size, life, power)              a ring that grows out to `size` metres
//   ctx.beams.streak(pos, vel, color, width, length, life, drag)    a glowing sliver flying along vel
// Looks only. Numbers: CONFIG.fx.bolt.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { MULTIVIEW } from '../render/multiview.js';

const MAX_BOLTS = 512, MAX_FLASHES = 900;

// Shared by both: puts one capsule from H (head) to T (tail), both in view space, R metres thick.
// position.x = side -1 / 1, position.y = 0 at the tail, 1 at the head, position.z = how far into the round cap (0 / 1)
const CAPSULE = /* glsl */`
  varying vec3 vP;            // side, along (0 tail .. 1 head), cap
  void capsule(vec3 H, vec3 T, float R) {
    // the part behind your eyes cannot be drawn: cut it off just in front of them
    float zn = -0.3;
    if (T.z > zn && H.z < zn) T = mix(H, T, (zn - H.z) / (T.z - H.z));
    vec2 d = H.xy / max(0.3, -H.z) - T.xy / max(0.3, -T.z);
    float l = length(d); d = l > 1e-5 ? d / l : vec2(0.0, 1.0);
    vec3 p = mix(T, H, position.y);
    p.xy += (vec2(-d.y, d.x) * position.x + d * position.z * (position.y * 2.0 - 1.0)) * R;
    vP = position;
    gl_Position = projectionMatrix * vec4(p, 1.0);
  }`;

const BOLT_VERT = /* glsl */`
  attribute vec4 iHead;       // the bolt's head (world), thickness (x the usual)
  attribute vec4 iBack;       // direction back along the bolt x its length, phase
  attribute vec4 iTint;       // colour, brightness (above 10 = a PERFECT shot, brightness + 10)
  uniform float uR, uFar;
  varying vec4 vTint;
  varying float vPhase, vLen, vNear, vShare, vDisc;
  ${CAPSULE}
  void main() {
    vec3 H = (viewMatrix * vec4(iHead.xyz, 1.0)).xyz, T = (viewMatrix * vec4(iHead.xyz + iBack.xyz, 1.0)).xyz;
    // far away a bolt is drawn thicker, so that it never shrinks below a few pixels
    vDisc = step(1.5, position.y);
    float R = uR * iHead.w * max(1.0, length(H) / uFar);
    float side = smoothstep(0.05, 0.4, length(cross(normalize(H), normalize(T - H))));     // 0 = seen end-on, 1 = from the side
    if (vDisc > 0.5) {   // the round glow at the head
      vP = vec3(position.x, 1.0, position.z); vShare = 1.0 - side;
      gl_Position = projectionMatrix * vec4(H.xy + vec2(position.x, position.z) * R, H.z, 1.0);
    } else { capsule(H, T, R); vShare = position.z > 0.0 || position.y > 0.5 ? side : max(side, 0.5); }
    vTint = iTint; vPhase = iBack.w; vLen = length(iBack.xyz);
    vNear = smoothstep(1.0, 14.0, -mix(T, H, min(1.0, position.y)).z);     // no glare right in front of your face
  }`;
const BOLT_FRAG = /* glsl */`
  varying vec3 vP;
  varying vec4 vTint;
  varying float vPhase, vLen, vNear, vShare, vDisc;
  void main() {
    float f = vP.y, r = length(vP.xz);
    if (r > 1.0) discard;
    float edge = 1.0 - r * r;
    float perfect = step(10.0, vTint.a), power = vTint.a - 10.0 * perfect;
    float w = mix(0.22, 1.0, f * f);                                  // tapers to a point behind
    float fade = f * f * (3.0 - 2.0 * f);
    float ripple = 0.82 + 0.18 * sin((1.0 - f) * vLen * 0.9 - vPhase);     // energy running back down the tail
    float core = exp(-r * r * 110.0 / (w * w)) * fade;
    float sheath = exp(-r * r * 13.0 / (w * w)) * fade * ripple;
    float halo = edge * edge * 0.2 * f * f;
    vec3 c = vTint.rgb * (sheath * 1.5 + halo) + vec3(1.0) * core * 1.5;
    // a PERFECT shot: two bright strands wound around the bolt
    float a = (1.0 - f) * vLen * 0.75 - vPhase * 0.5, s = 0.5 * smoothstep(1.0, 0.85, f);
    float d1 = vP.x - s * sin(a), d2 = vP.x + s * sin(a);
    float strands = (1.0 - vP.z) * fade * (exp(-d1 * d1 * 160.0) + exp(-d2 * d2 * 160.0));
    if (vDisc > 0.5) {        // (end-on: a thin ring with two lights running round it)
      vec2 o = 0.62 * vec2(cos(vPhase), sin(vPhase)), e1 = vP.xz - o, e2 = vP.xz + o;
      strands = 0.45 * exp(-(r - 0.62) * (r - 0.62) * 260.0) + exp(-dot(e1, e1) * 45.0) + exp(-dot(e2, e2) * 45.0);
    }
    c += perfect * mix(vTint.rgb, vec3(1.0), 0.55) * strands * 0.8;
    gl_FragColor = vec4(c * power * vNear * vShare, 1.0);
  }`;

const FLASH_VERT = /* glsl */`
  attribute vec4 iPos;        // where it was born (world), when
  attribute vec4 iVel;        // velocity, drag
  attribute vec4 iTint;       // colour, kind (0 streak, 1 flash, 2 ring)
  attribute vec4 iShape;      // life, size (m), length (m), turn
  uniform float uTime;
  varying vec4 vTint;
  varying float vF, vTurn, vNear;
  ${CAPSULE}
  void main() {
    float age = uTime - iPos.w;
    if (age < 0.0 || age > iShape.x) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float f = age / iShape.x, D = iVel.w;
    float k = D > 0.0 ? (1.0 - exp(-D * age)) / D : age;
    vec3 P = iPos.xyz + iVel.xyz * k;
    vec3 H = (viewMatrix * vec4(P, 1.0)).xyz;
    vTint = iTint; vF = f; vTurn = iShape.w;
    if (iTint.w < 0.5) {      // a streak: shrinks as it slows and cools
      float sp = max(1e-4, length(iVel.xyz));
      vec3 T = (viewMatrix * vec4(P - iVel.xyz / sp * min(iShape.z * exp(-D * age), sp * k), 1.0)).xyz;
      capsule(H, T, iShape.y * (1.0 - 0.6 * f) * max(1.0, length(H) / 160.0));
    } else {                  // a flash or a ring: a square facing you
      float R = iShape.y * (iTint.w < 1.5 ? 0.6 + 0.4 * sqrt(f) : 0.12 + 0.88 * (1.0 - (1.0 - f) * (1.0 - f)));
      vP = vec3(position.x, position.z * (position.y * 2.0 - 1.0), 0.0);
      gl_Position = projectionMatrix * vec4(H.xy + vP.xy * R, H.z, 1.0);
    }
    vNear = smoothstep(2.0, 16.0, -H.z);
  }`;
const FLASH_FRAG = /* glsl */`
  varying vec3 vP;
  varying vec4 vTint;
  varying float vF, vTurn, vNear;
  void main() {
    float out1 = 1.0 - vF;
    vec3 c;
    if (vTint.w < 0.5) {
      float r = length(vP.xz); if (r > 1.0) discard;
      float g = exp(-r * r * 9.0) * vP.y * out1;
      c = mix(vTint.rgb, vec3(1.0), 0.75 * out1 * out1) * g * 1.6;
    } else {
      float r = length(vP.xy); if (r > 1.0) discard;
      if (vTint.w < 1.5) {    // a hot middle with uneven points of light around it
        float a = atan(vP.y, vP.x) + vTurn;
        float pts = 0.45 + 0.55 * pow(abs(sin(a * 2.0) * cos(a * 1.5 + vTurn)), 2.0);
        float e = 1.0 - r;
        c = (vTint.rgb * e * e * pts * 1.6 + mix(vTint.rgb, vec3(1.0), 0.7) * exp(-r * r * 26.0) * 1.3) * out1 * out1;
      } else {                // a thin bright front, softer behind
        float x = r - 0.86;
        c = vTint.rgb * (exp(-x * x * 420.0) + 0.22 * smoothstep(0.2, 0.86, r) * smoothstep(1.0, 0.86, r)) * out1 * out1;
      }
    }
    gl_FragColor = vec4(c * vNear, 1.0);
  }`;

// tail cap, body, head cap: 8 corners, 6 triangles (and with `disc`, a square for the round glow at the head)
function capsuleGeometry(disc = false) {
  const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
  for (const [along, cap] of [[0, 1], [0, 0], [1, 0], [1, 1]]) pos.push(-1, along, cap, 1, along, cap);
  for (let i = 0; i < 6; i += 2) idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  if (disc) { pos.push(-1, 2, -1, 1, 2, -1, -1, 2, 1, 1, 2, 1); idx.push(8, 9, 10, 9, 11, 10); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

export function createBeams(scene) {
  const B = CONFIG.fx.bolt, GLOW = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true };
  const buffers = (geo, n, names) => names.map((name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; });
  const put = (a, i, x, y, z, w) => { const k = i * 4, d = a.array; d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = w; };
  const upload = (list, from, count) => { for (const a of list) { a.clearUpdateRanges(); a.addUpdateRange(from * 4, count * 4); a.needsUpdate = true; } };

  // --- the bolts ---
  const live = new Set(), back = new THREE.Vector3();
  const boltGeo = capsuleGeometry(true), bolt = buffers(boltGeo, MAX_BOLTS, ['iHead', 'iBack', 'iTint']);
  const boltMat = new THREE.ShaderMaterial({ vertexShader: BOLT_VERT, fragmentShader: BOLT_FRAG, uniforms: { uR: { value: B.radius }, uFar: { value: B.farDist } }, ...GLOW });
  const bolts = new THREE.Mesh(boltGeo, boltMat);
  boltGeo.instanceCount = 0;

  // --- the flashes ---
  const flashGeo = capsuleGeometry(), fl = buffers(flashGeo, MAX_FLASHES, ['iPos', 'iVel', 'iTint', 'iShape']);
  const flashMat = new THREE.ShaderMaterial({ vertexShader: FLASH_VERT, fragmentShader: FLASH_FRAG, uniforms: { uTime: { value: 0 } }, ...GLOW });
  const flashes = new THREE.Mesh(flashGeo, flashMat);
  for (let i = 0; i < MAX_FLASHES; i++) fl[0].array[i * 4 + 3] = -1e6;   // all over at the start
  flashGeo.instanceCount = MAX_FLASHES;
  let next = 0, time = 0, lo = MAX_FLASHES, hi = -1;
  function emit(p, v, c, power, kind, life, size, length, drag) {
    const i = next; next = (next + 1) % MAX_FLASHES; lo = Math.min(lo, i); hi = Math.max(hi, i);
    put(fl[0], i, p.x, p.y, p.z, time); put(fl[1], i, v.x, v.y, v.z, drag);
    put(fl[2], i, c.r * power, c.g * power, c.b * power, kind); put(fl[3], i, life, size, length, Math.random() * 6.28);
  }

  for (const m of [bolts, flashes]) { m.frustumCulled = false; m.renderOrder = 5; m.userData.noInk = true; }
  scene.add(flashes);

  // The both-eyes renderer trial (render/multiview.js) cannot run these shaders: plain stretched boxes stand in for the bolts there.
  let plain = null; const mat4 = new THREE.Matrix4(), mid = new THREE.Vector3(), size = new THREE.Vector3(), col = new THREE.Color();
  if (MULTIVIEW) {
    plain = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), MAX_BOLTS);
    plain.setColorAt(0, col); plain.count = 0; plain.frustumCulled = false; scene.add(plain);
  } else scene.add(bolts);

  return {
    bolts, flashes, live,
    add(b) { live.add(b); },
    remove(b) { live.delete(b); },
    flash(p, v, c, sz, life, power = 1) { emit(p, v, c, power, 1, life, sz, 0, 0); },
    ring(p, v, c, sz, life, power = 1) { emit(p, v, c, power, 2, life, sz, 0, 0); },
    streak(p, v, c, width, length, life, drag = 2) { emit(p, v, c, 1, 0, life, width, length, drag); },
    update(dt) { time += dt; flashMat.uniforms.uTime.value = time; },
    // Once a frame, after everything has moved and before drawing.
    flush() {
      let n = 0;
      for (const b of live) {
        if (n >= MAX_BOLTS) break;
        const p = b.mesh.position, s = b.mesh.scale, len = Math.max(0.5, Math.min(B.length * s.z, b.flown)), t = b.tint;   // (the tail grows out of the gun)
        back.set(0, 0, 1).applyQuaternion(b.mesh.quaternion).multiplyScalar(len);
        if (plain) {
          mat4.compose(mid.copy(p).addScaledVector(back, 0.5), b.mesh.quaternion, size.set(B.radius * 0.5 * s.x, B.radius * 0.5 * s.x, len));
          plain.setMatrixAt(n, mat4); plain.setColorAt(n, t);
        } else {
          put(bolt[0], n, p.x, p.y, p.z, s.x); put(bolt[1], n, back.x, back.y, back.z, b.phase); put(bolt[2], n, t.r, t.g, t.b, b.power + (b.perfect ? 10 : 0));
        }
        n++;
      }
      if (plain) { plain.count = n; plain.instanceMatrix.needsUpdate = plain.instanceColor.needsUpdate = true; }
      else { boltGeo.instanceCount = n; bolts.visible = n > 0; if (n) upload(bolt, 0, n); }
      if (hi >= lo) { upload(fl, lo, hi - lo + 1); lo = MAX_FLASHES; hi = -1; }
    },
  };
}
