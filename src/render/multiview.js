// ---------------------------------------------------------------------------
// multiview.js - TRIAL: draw both eyes in one pass on the Quest.
//
// Our normal renderer (three.js WebGLRenderer) draws every object twice in VR, once per eye, and big fights are
// limited by that number of draw calls. three.js's newer renderer (WebGPURenderer, run on WebGL with forceWebGL)
// can use the OVR_multiview2 extension, which draws both eyes with ONE call per object.
//
// It is switched on in the pause menu (RENDERER), remembered in localStorage 'vrstar.renderer', or with ?renderer=mv.
// The page reloads to switch. This trial only measures the speed-up, so some looks are simplified while it is on:
//   - the comic ink look is off (it is built on material patches the new renderer does not run)
//   - custom-shader materials (planet, gas giant halo, neutron star disk, cockpit glass, sparks, comfort vignette)
//     are swapped for plain stand-ins, see standIns() below
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const STORE = 'vrstar.renderer';

export const MULTIVIEW = (() => {
  try {
    const q = new URLSearchParams(location.search).get('renderer');
    if (q) return q === 'mv' || q === 'multiview';
    return localStorage.getItem(STORE) === 'multiview';
  } catch (e) { return false; }
})();

export function setMultiview(on) {
  try { localStorage.setItem(STORE, on ? 'multiview' : 'standard'); } catch (e) { /* ignore */ }
  const u = new URL(location.href); u.searchParams.delete('renderer');
  location.replace(u.toString());
}

// A stand-in ink style: the look stays classic, nothing is patched.
export function noInk() {
  return { on: false, set() {}, toggle() { return false; }, scan() {}, * scanSteps() {}, update() {}, hideOutlines() { return () => {}; }, stats() { return { outlines: 0, visible: 0, materials: 0 }; }, trial: true };
}

// The new renderer cannot draw ShaderMaterial (raw GLSL). Swap each one for a plain material of a similar colour.
// The stand-in keeps a link to the original's uniforms, so game code that updates them still runs.
const swapped = new Map();
function standInFor(o, m) {
  let s = swapped.get(m);
  if (s) return s;
  const u = m.uniforms || {};
  const pick = (k) => u[k] && u[k].value;
  if (o.isPoints) {
    s = new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: !!(o.geometry && o.geometry.attributes.color), transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false });
  } else if (m.blending === THREE.AdditiveBlending || (m.transparent && m.depthTest === false)) {
    s = new THREE.MeshBasicMaterial({ visible: false });             // glows, halos, the comfort vignette: left out
  } else {
    const c = [pick('uTint'), pick('uColor'), pick('uAtmo')].find((v) => v && v.isColor);
    const map = pick('uMap');
    s = new THREE.MeshBasicMaterial({ color: c ? c.clone() : new THREE.Color(map ? 0xffffff : 0x8899aa), map: map && map.isTexture ? map : null,
      transparent: m.transparent, opacity: m.transparent ? 0.15 : 1, side: m.side, depthTest: m.depthTest, depthWrite: m.depthWrite, fog: false });
  }
  s.uniforms = m.uniforms;
  s.userData.mvStandIn = true;
  swapped.set(m, s);
  return s;
}
export function standIns(scene) {
  scene.traverse((o) => {
    const m = o.material;
    if (!m) return;
    if (Array.isArray(m)) { o.material = m.map((x) => (x.isShaderMaterial ? standInFor(o, x) : x)); return; }
    if (m.isShaderMaterial) o.material = standInFor(o, m);
  });
}

// While the trial is on, a button on the 2D page switches back, in case VR doesn't work with it.
if (MULTIVIEW && typeof document !== 'undefined') {
  const add = () => {
    const b = document.createElement('button');
    b.textContent = 'Renderer: BOTH EYES (test) - switch back to standard';
    b.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9999;padding:10px 14px;font:600 14px system-ui;background:#2a1a00;color:#ffd98a;border:2px solid #ffd98a;border-radius:10px;cursor:pointer';
    b.addEventListener('click', (e) => { e.stopPropagation(); setMultiview(false); });
    document.body.appendChild(b);
  };
  if (document.body) add(); else window.addEventListener('DOMContentLoaded', add);
}

// Write straight into the headset's image, with no extra full-screen pass.
// By default the new renderer draws the whole frame into a separate half-float image and then copies it into the
// headset's image just to convert the colours to sRGB. On the Quest's mobile graphics chip that extra full-size
// image, its multisample resolve and the copy cost a lot every frame. Instead the output stays "linear" (so no
// extra pass is needed) and every material converts its own colour to sRGB as it draws, which is also what our
// standard renderer does. Drawing into an offscreen target (turret cameras) keeps linear colours as before.
export function directOutput(renderer, WGPU, TSL) {
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const P = WGPU.NodeMaterial.prototype, orig = P.setupOutput;
  P.setupOutput = function (builder, out) {
    out = orig.call(this, builder, out);
    const rt = builder.renderer.getRenderTarget();
    if (rt !== null && !rt.isXRRenderTarget) return out;
    return TSL.vec4(TSL.sRGBTransferOETF(out.rgb), out.a);
  };
}
