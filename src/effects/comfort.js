// ---------------------------------------------------------------------------
// comfort.js - a comfort vignette for crashes (a classic VR motion-sickness cure).
// When you hit a rock, hulk or debris the edges of your view darken and the clear window narrows,
// more for a harder hit, then it eases back out. Narrowing the view hides the sudden bounce and
// nose knock that the inner ear does not expect.
//
// It is a small sphere around the camera (a child of the camera, so it follows your head and is drawn
// for both eyes in VR, and covers the window on a PC). A shader darkens by the angle from where you
// are looking. All numbers live in CONFIG.comfort.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export function createComfort(camera, entities) {
  const K = CONFIG.comfort;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uInner: { value: 180 }, uSoft: { value: K.softDeg }, uDark: { value: K.maxDarkness } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; uniform float uInner; uniform float uSoft; uniform float uDark;
      void main(){
        float ang = degrees(acos(clamp(-vDir.z, -1.0, 1.0)));   // angle away from straight ahead
        float a = smoothstep(uInner, uInner + uSoft, ang) * uDark;
        gl_FragColor = vec4(0.0, 0.0, 0.0, a);
      }`,
    side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.4, 32, 20), mat);
  mesh.renderOrder = 9998; // just under the death fade
  mesh.frustumCulled = false;
  mesh.visible = false;
  camera.add(mesh);

  let peak = 0, level = 0, hold = 0;
  entities.on('asteroidBump', ({ impact }) => {
    if (!K.enabled) return;
    const s = Math.max(K.minStrength, Math.min(1, impact / K.fullImpactSpeed));
    if (s > peak) peak = s;
    hold = K.holdSeconds;
  });

  return {
    update(dt) {
      if (hold > 0) hold -= dt;
      else peak = Math.max(0, peak - dt / K.fadeOutSeconds);
      // ease toward the peak: quick on the way in, gentle on the way out
      level += (peak - level) * (1 - Math.exp(-dt * (peak > level ? K.riseRate : K.fallRate)));
      if (level < 0.003 && peak <= 0) level = 0;
      mesh.visible = level > 0.003;
      mat.uniforms.uInner.value = K.openDeg + (K.closedDeg - K.openDeg) * level; // clear half-angle: wide -> narrow
    },
  };
}
