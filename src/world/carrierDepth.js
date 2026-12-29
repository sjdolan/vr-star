// ---------------------------------------------------------------------------
// carrierDepth.js - keeps the carriers from flickering when they are far away.
//
// The depth buffer has to start 10 cm from your eyes, for the cockpit. At 3.5 km that leaves steps of 7 metres and at 5 km of 15, so on a carrier
// the windows, the plates and the hull behind them kept changing places. So a carrier is drawn by itself, with a depth buffer of its own that only
// starts a good part of the way to it (steps of a millimetre). Then the buffer is wiped, and the same shapes go in once more, depth only, the normal
// way: whatever is drawn after that (fighters, wrecks, your cockpit) is in front of or behind the carrier as always.
//   order:  the sky | the farther carrier | wipe | the nearer one | wipe | the depth of both | all the rest
// A carrier you are close to (OWN metres) or inside is drawn with all the rest, as anything else.
//
//   ownDepth(shader, near, layer, step, pars)   patches a vertex shader; near = { value: where its own depth starts, 0 = the normal depth },
//                                               layer = what lies on top: that many times 25 cm nearer (normal depth: that many times `step`)
//   const view = carrierDepth(scene, list)      view(camera) every frame, before drawing
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { drawFrom } from './carrierDetail.js';

// From afar small parts are left out (carrierDetail.js). PIXEL = how big one is, as an angle; parts smaller than this many are not drawn: the hull, its lights, its ink line, its depth
const PIXEL = 0.0009, LEAST = [1.5, 1, 5], LEAST_DEPTH = 4;
const OWN = 40, SHARE = 0.35, FIRST = -7.9;   // SHARE of the way to the hull (the depth is measured along your nose, so at the edge of the view it is a lot less than the distance). FIRST: after the sky and the planet
export const depthFix = { on: true };   // off (pause menu, FLICKER FIX): the carriers are drawn with all the rest, no wipes, no second copy
export const OWN_DEPTH = 'if ( uOwnNear > 0.0 ) gl_Position.z = gl_Position.w - 2.0 * uOwnNear';
export function ownDepth(sh, near, layer, step, pars = '') {
  sh.uniforms.uOwnNear = near;
  sh.vertexShader = pars + 'uniform float uOwnNear;\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
  ${OWN_DEPTH} - ${layer} * uOwnNear * 0.5 / gl_Position.w;
  else gl_Position.z -= ${layer} * ${step.toExponential(4)} * gl_Position.w;`);
}

export function carrierDepth(scene, list) {
  const bare = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }), eye = new THREE.Vector3(), group = new THREE.Group(); scene.add(group);
  const wipes = [0, 1].map(() => {   // (nothing to see: it wipes the depth buffer when its turn comes)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(9).fill(0), 3));
    const w = new THREE.Mesh(g, bare); w.frustumCulled = false; w.userData.noInk = true; w.onBeforeRender = (r) => r.clearDepth(); group.add(w); return w;
  });
  for (const h of list) {
    h.mesh.updateMatrixWorld(true); h.around = new THREE.Box3(); for (const o of h.mesh.children) { o.geometry.computeBoundingBox(); if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); h.around.union(o.geometry.boundingBox); }
    h.looks = [...h.mesh.children]; h.ghosts = h.looks.slice(0, 1).map((o) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', o.geometry.attributes.position); g.setIndex(o.geometry.index); g.userData.cuts = o.geometry.userData.cuts; g.boundingSphere = o.geometry.boundingSphere; const m = new THREE.Mesh(g, bare); m.userData.noInk = true; m.userData.ghost = true; m.renderOrder = FIRST + 0.4; h.mesh.add(m); return m; });
  }
  return (camera) => {
    camera.getWorldPosition(eye);
    const far = []; for (const h of list) h.away = h.around.distanceToPoint(eye.clone().sub(h.center).applyQuaternion(h.invQuat));
    for (const h of list) { thin(h); if (h.away > OWN && depthFix.on) far.push(h); else dress(h, 0, 0); }
    far.sort((a, b) => b.away - a.away).forEach((h, i) => { dress(h, h.away * SHARE, FIRST + i * 0.1); wipes[i].renderOrder = FIRST + i * 0.1 + 0.05; });
    wipes.forEach((w, i) => { w.visible = i < far.length; });
  };
  function thin(h) {
    const px = h.away * PIXEL;
    h.looks.forEach((o, i) => { const { cuts } = o.geometry.userData; drawFrom(o.geometry, px * LEAST[i]); for (const line of o.children) drawFrom(line.geometry, px * LEAST[2], cuts); });
    for (const g of h.ghosts) drawFrom(g.geometry, px * LEAST_DEPTH);
  }
  function dress(h, near, order) {
    h.near.value = near; h.looks.forEach((o, i) => { o.renderOrder = order && order + i * 0.01; for (const line of o.children) line.renderOrder = order && order + 0.02; });
    for (const g of h.ghosts) g.visible = near > 0;
  }
}
