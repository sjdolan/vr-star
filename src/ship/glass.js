// ---------------------------------------------------------------------------
// glass.js - see-through canopy glass for the cockpits, the bridge and the turret pods.
//
// A faint blue tint that gets stronger toward grazing angles (a cheap fresnel), plus a soft
// diagonal streak so you can tell it is glass and not a hole. One shared material, no lighting,
// no depth write, so it is cheap on the Quest and never hides anything behind it.
// It is a ShaderMaterial on purpose: the ink look only restyles lit (Lambert) materials.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

let shared = null;
// The Collective's canopies: the same glass with their sunset in it, pink low down, violet over your head (the floor stays plain).
let sunset = null;
export function sunsetGlassMesh(geo) {
  if (!sunset) {
    sunset = glassMaterial().clone(); sunset.uniforms.uBase.value *= 0.5;   // (faint: you fight through it)
    sunset.fragmentShader = sunset.fragmentShader.replace('vec4(uTint,', 'vec4(mix(mix(vec3(1.0, 0.25, 0.56), vec3(0.42, 0.3, 1.0), smoothstep(-0.3, 0.35, vP.y)), uTint, step(vP.y, -0.9)),');
  }
  const m = glassMesh(geo); m.material = sunset; return m;
}
export function glassMaterial() {
  if (shared) return shared;
  const G = CONFIG.cockpit.glass;
  shared = new THREE.ShaderMaterial({
    uniforms: { uTint: { value: new THREE.Color(G.tint) }, uBase: { value: G.opacity }, uEdge: { value: G.edge } },
    vertexShader: `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uTint; uniform float uBase; uniform float uEdge;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
        float streak = smoothstep(0.92, 1.0, sin((vP.x + vP.y * 0.7 + vP.z * 0.4) * 5.0)) * 0.05;
        gl_FragColor = vec4(uTint, clamp(uBase + f * uEdge + streak, 0.0, 0.6));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  return shared;
}

// A flat glass pane (centre p, size w x d) lying in the XZ plane (a floor / roof light).
export function glassPane(p, w, d) {
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(p[0], p[1], p[2]);
  return g;
}

// Wrap merged glass geometry in a mesh that draws after the solid cockpit (so the tint sits on top).
export function glassMesh(geo) {
  const m = new THREE.Mesh(geo, glassMaterial());
  m.renderOrder = 5; m.userData.noInk = true; m.name = 'glass';
  return m;
}
