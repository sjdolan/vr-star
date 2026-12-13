// ---------------------------------------------------------------------------
// fade.js - a soft full-view colour veil, used for the gentle "ship destroyed" fade and the fade back in.
// It is a small sphere around the camera (so it covers both eyes in VR and the whole window on a PC),
// drawn over everything. fade.go({ alpha, color, seconds }) eases from the current look to the new one
// with a smooth S-curve (no flicker, no shake: it is deliberately calm for VR comfort).
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export function createFade(camera) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0,
    depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), mat);
  mesh.renderOrder = 9999;
  mesh.frustumCulled = false;
  mesh.visible = false;
  camera.add(mesh);

  const fromC = new THREE.Color(0x000000), toC = new THREE.Color(0x000000);
  let fromA = 0, toA = 0, t = 1, dur = 0.001, alpha = 0;
  const smooth = (x) => x * x * (3 - 2 * x);

  const fade = {
    get alpha() { return alpha; },
    go({ alpha: a, color, seconds }) {
      fromA = alpha; toA = a;
      fromC.copy(mat.color);
      toC.set(color === undefined ? mat.color.getHex() : color);
      t = 0; dur = Math.max(0.001, seconds);
    },
    set(a, color = 0x000000) {
      alpha = fromA = toA = a; mat.color.set(color); fromC.copy(mat.color); toC.copy(mat.color); t = dur = 1;
      mat.opacity = a; mesh.visible = a > 0.001;
    },
    update(dt) {
      if (t < dur) {
        t = Math.min(dur, t + dt);
        const k = smooth(t / dur);
        alpha = fromA + (toA - fromA) * k;
        mat.color.copy(fromC).lerp(toC, k);
        mat.opacity = alpha;
      }
      mesh.visible = alpha > 0.001;
    },
  };
  return fade;
}
