// ---------------------------------------------------------------------------
// menuPanel.js - the shared parts of the simple menu screens (title screen, sound calibration):
// a canvas on a flat panel in front of your eyes, big buttons, and one way of reading the menu controls.
//
//   const P = createMenuPanel({ ship, camera, element, W, H, distance, order, isOpen, onClick, onHover })
//   P.g / P.S / P.text / P.button ...   draw on it (S = the comic look, comicMenu.js), then P.flush()
//   P.size(inVR)                  every frame while it is up
//   P.input(controls, inVR)       { x, y, ok, back }: x / y are -1, 0 or 1 once per push, ok / back once per press. Whatever is
//                                 already held when the screen opens has to be let go first (call P.rearm() on opening).
//   outside: { upDeg, behind }    (optional) the panel is out in space: `distance` away, raised by upDeg and turned to face you, and hidden by
//                                 what is nearer than `behind` metres (the cockpit). Without it a panel is drawn over everything.
//   P.pointerTarget               for the Quest laser (vrPointer.js)
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createComicMenu } from './comicMenu.js';

const DEG = Math.PI / 180;

// Put a panel `distance` metres in front of you: ahead of the ship's nose, or, in a turret, in front of your seat (VR) or your view (PC).
export function placePanel(mesh, distance, camera, inVR) {
  const s = CONFIG.seat;
  mesh.position.set(0, 0, -distance); mesh.quaternion.identity();
  if (!s.q) return;
  mesh.quaternion.copy(inVR ? s.q : camera.quaternion);
  mesh.position.applyQuaternion(mesh.quaternion).add(inVR ? s : camera.position);
}

export function createMenuPanel({ ship, camera, element, W, H, distance, widthDeg = 56, fill = 0.88, order = 5000, outside = null, isOpen, onClick, onHover = () => {}, onDrag = null }) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  if (outside) {
    mat.depthTest = true;
    // To the depth test the whole panel is `behind` metres away: past the cockpit, but nearer than the rocks and ships between here and there.
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uBehind = { value: outside.behind };
      sh.vertexShader = 'uniform float uBehind;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        gl_Position.z = (projectionMatrix[3][2] / uBehind - projectionMatrix[2][2]) * gl_Position.w;`);
    };
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  mesh.position.set(0, 0, -distance); mesh.renderOrder = order; mesh.frustumCulled = false; mesh.visible = false;
  ship.add(mesh);

  // a fixed visual angle in the headset; fitted to the window on a PC monitor
  function size(inVR) {
    let w = 2 * distance * Math.tan(widthDeg * DEG / 2);
    if (outside) w = inVR ? w : Math.min(w, 2 * distance * Math.tan(camera.fov * DEG / 2) * camera.aspect * 0.95);   // (the same size on a PC, unless the window is very narrow)
    else if (!inVR) { const visH = 2 * distance * Math.tan(camera.fov * DEG / 2); w = Math.min(visH * camera.aspect * fill, visH * fill * (W / H)); }
    mesh.scale.set(w, w, 1); placePanel(mesh, distance, camera, inVR);
    if (outside) { const a = outside.upDeg * DEG; mesh.position.set(0, Math.sin(a) * distance, -Math.cos(a) * distance); mesh.rotation.set(a, 0, 0); }
  }
  const S = createComicMenu(g, W, H), { rrect, text } = S;   // (the comic look: comicMenu.js)
  const button = (r, label, sub, on, color = null, px = 60) => S.button(r, label, { sub, on, tint: color, px });

  const inR = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pointAt(e) {
    const r = element.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    camera.updateMatrixWorld(); mesh.updateMatrixWorld(true);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(mesh)[0];
    return hit && hit.uv ? { x: hit.uv.x * W, y: (1 - hit.uv.y) * H } : null;
  }
  let armed = false, lastX = 0, lastY = 0, lastOk = true, lastBack = true;
  element.addEventListener('pointerdown', (e) => { if (e.button !== 0 || !isOpen() || !armed) return; const p = pointAt(e); if (p) onClick(p); });
  element.addEventListener('pointermove', (e) => { if (e.buttons && !(onDrag && e.buttons === 1) || !isOpen()) return; const p = pointAt(e); if (p) (e.buttons ? onDrag : onHover)(p); });

  const edge = (v, last) => { const n = Math.abs(v || 0) > 0.6 ? Math.sign(v) : 0; return [n && n !== last ? n : 0, n]; };
  return {
    mesh, g, W, H, S, size, rrect, text, button, inR,
    flush() { tex.needsUpdate = true; },
    rearm() { armed = false; lastOk = lastBack = true; },
    input(c, inVR) {
      let x, y;
      [x, lastX] = edge(c.pauseNavX, lastX);
      [y, lastY] = edge(c.pauseNavY, lastY);
      const okNow = !!(inVR ? c.menuA : (c.menuSelect || c.menuA || c.menuFire));
      const backNow = !!(inVR ? c.xr && c.xr.b : c.menuEsc || c.menuBack);
      if (!okNow && !backNow) armed = true;
      const out = { x: armed ? x : 0, y: armed ? -y : 0, ok: armed && okNow && !lastOk, back: armed && backNow && !lastBack };   // (y: +1 = down the list)
      lastOk = okNow; lastBack = backNow;
      return out;
    },
    pointerTarget: { panel: mesh, W, H, active: isOpen, click: (p) => { if (armed) onClick(p); }, hover: onHover },
  };
}
