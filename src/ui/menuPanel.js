// ---------------------------------------------------------------------------
// menuPanel.js - the shared parts of the simple menu screens (title screen, sound calibration):
// a canvas on a flat panel out in space, big buttons, and one way of reading the menu controls.
//
//   const P = createMenuPanel({ ship, camera, element, W, H, widthDeg, order, isOpen, onClick, onHover })
//   P.g / P.S / P.text / P.button ...   draw on it (S = the comic look, comicMenu.js), then P.flush()
//   P.size(inVR)                  every frame while it is up
//   P.input(controls, inVR)       { x, y, ok, back }: x / y are -1, 0 or 1 once per push, ok / back once per press. Whatever is
//                                 already held when the screen opens has to be let go first (call P.rearm() on opening).
//   P.pointerTarget               for the Quest laser (vrPointer.js)
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createComicMenu } from './comicMenu.js';

const DEG = Math.PI / 180;
// A menu's canvas: drawn on as if it were W x H, but with more dots, for the menus you read most (sharp: how many times as many each way)
export function menuCanvas(W, H, sharp = CONFIG.launch.space.sharp) { const c = document.createElement('canvas'); c.width = W * sharp; c.height = H * sharp; c.getContext('2d').scale(sharp, sharp); return c; }

// Every menu hangs out in space, seen through the canopy (CONFIG.launch.space); only the pause menu in a turret is inside. Three.js mesh in, 1 wide and H / W tall:
//   outsideMaterial(mat)   its material hides behind the cockpit, but not behind the rocks and ships between here and there
//   hangOutside(mesh, { fov })   once; fov: how far a PC's view closes in on it (degrees)
//   placeOutside(mesh, { H, W, widthDeg, camera, inVR })   every frame while it is up
//   menuFov()   the fov of the menu that is up, or 0 (main.js tilts a PC's view up to it)
//   menuUpDeg()   how far above straight ahead the menus hang (degrees)
//   hungPanels()   every such mesh   hangAt({ distance, upDeg, fov } | null)   another place for all of them: in the hangar (deck/flightDeck.js)
const hung = [];
let place = null;
export const hungPanels = () => hung.map((h) => h.mesh);
export function hangAt(p) { place = p; }
export function menuFov() { const p = hung.find((h) => h.mesh.visible); return p ? p.fov * (place ? place.fov : 1) : 0; }
export const menuUpDeg = () => (place || CONFIG.launch.space).upDeg;
export function outsideMaterial(mat) {
  mat.depthTest = true;
  // To the depth test the whole panel is `behind` metres away.
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uBehind = { value: CONFIG.launch.space.behind };
    sh.vertexShader = 'uniform float uBehind;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      gl_Position.z = (projectionMatrix[3][2] / uBehind - projectionMatrix[2][2]) * gl_Position.w;`);
  };
  return mat;
}
export function hangOutside(mesh, { fov = CONFIG.launch.space.desktopFov } = {}) { outsideMaterial(mesh.material); hung.push({ mesh, fov }); }
export function placeOutside(mesh, { H, W, widthDeg = CONFIG.launch.panelWidthDeg, camera, inVR }) {
  const s = CONFIG.seat, gunner = !!s.q, d = gunner ? CONFIG.launch.space.gunnerDistance : (place || CONFIG.launch.space).distance;
  let w = 2 * d * Math.tan(widthDeg * DEG / 2);
  if (!inVR) { const visH = 2 * d * Math.tan(camera.fov * DEG / 2); w = Math.min(w, visH * camera.aspect * 0.95, visH * 0.95 * W / H); }   // (a very narrow window)
  mesh.scale.set(w, w, 1);
  mesh.material.depthTest = !gunner;
  if (gunner) {   // a turret's bars and barrels would cross the buttons: there the menu is inside, right in front of your seat (VR) or your view (PC)
    mesh.quaternion.copy(inVR ? s.q : camera.quaternion);
    mesh.position.set(0, 0, -d).applyQuaternion(mesh.quaternion).add(inVR ? s : camera.position);
    return;
  }
  const a = menuUpDeg() * DEG; mesh.userData.tall = H / W;
  mesh.position.set(0, Math.sin(a) * d, -Math.cos(a) * d); mesh.rotation.set(a, 0, 0);
}

export function createMenuPanel({ ship, camera, element, W, H, widthDeg = CONFIG.launch.panelWidthDeg, fov, near = false, sharp = false, order = 5000, isOpen, onClick, onHover = () => {}, onDrag = null }) {
  const canvas = menuCanvas(W, H, sharp ? undefined : 1);
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  mesh.renderOrder = order; mesh.frustumCulled = false; mesh.visible = false;
  ship.add(mesh); if (!near) hangOutside(mesh, { fov });   // (near: you are out in your seat (ship/eject.js), no cockpit round you; that one is placed by hand)

  const size = (inVR) => placeOutside(mesh, { H, W, widthDeg, camera, inVR });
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
