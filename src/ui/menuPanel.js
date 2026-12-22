// ---------------------------------------------------------------------------
// menuPanel.js - the shared parts of the simple menu screens (title screen, sound calibration):
// a canvas on a flat panel in front of your eyes, big buttons, and one way of reading the menu controls.
//
//   const P = createMenuPanel({ ship, camera, element, W, H, distance, order, isOpen, onClick, onHover })
//   P.g / P.text / P.button ...   draw on it, then P.flush()
//   P.size(inVR)                  every frame while it is up
//   P.input(controls, inVR)       { x, y, ok, back }: x / y are -1, 0 or 1 once per push, ok / back once per press. Whatever is
//                                 already held when the screen opens has to be let go first (call P.rearm() on opening).
//   P.pointerTarget               for the Quest laser (vrPointer.js)
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const DEG = Math.PI / 180;

export function createMenuPanel({ ship, camera, element, W, H, distance, widthDeg = 56, fill = 0.88, order = 5000, isOpen, onClick, onHover = () => {} }) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  mesh.position.set(0, 0, -distance); mesh.renderOrder = order; mesh.frustumCulled = false; mesh.visible = false;
  ship.add(mesh);

  // a fixed visual angle in the headset; fitted to the window on a PC monitor
  function size(inVR) {
    let w = 2 * distance * Math.tan(widthDeg * DEG / 2);
    if (!inVR) { const visH = 2 * distance * Math.tan(camera.fov * DEG / 2); w = Math.min(visH * camera.aspect * fill, visH * fill * (W / H)); }
    mesh.scale.set(w, w, 1);
  }
  function rrect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function text(s, x, y, px, color, align = 'center', weight = 'bold') { g.font = `${weight} ${px}px system-ui, "Segoe UI", Roboto, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y); }
  function button(r, label, sub, on, color = '#35e0ff', px = 44) {
    g.fillStyle = on ? color : 'rgba(6,14,34,0.82)'; g.globalAlpha = on ? 0.34 : 1; rrect(r.x, r.y, r.w, r.h, 18); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = on ? '#ffffff' : color; g.lineWidth = on ? 6 : 3; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
    text(label, r.x + r.w / 2, r.y + (sub ? r.h * 0.38 : r.h / 2 + 2), px, '#ffffff');
    if (!sub) return;
    let small = 25;   // (a long line under the label gets smaller rather than running out of the button)
    for (; small > 14; small--) { g.font = `normal ${small}px system-ui, "Segoe UI", Roboto, sans-serif`; if (g.measureText(sub).width <= r.w - 32) break; }
    text(sub, r.x + r.w / 2, r.y + r.h * 0.77, small, on ? '#ffffff' : '#b9d9ea', 'center', 'normal');
  }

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
  element.addEventListener('pointermove', (e) => { if (e.buttons || !isOpen()) return; const p = pointAt(e); if (p) onHover(p); });

  const edge = (v, last) => { const n = Math.abs(v || 0) > 0.6 ? Math.sign(v) : 0; return [n && n !== last ? n : 0, n]; };
  return {
    mesh, g, W, H, size, rrect, text, button, inR,
    flush() { tex.needsUpdate = true; },
    rearm() { armed = false; lastOk = lastBack = true; },
    input(c, inVR) {
      let x, y;
      [x, lastX] = edge(c.pauseNavX, lastX);
      [y, lastY] = edge(c.pauseNavY, lastY);
      const okNow = !!(inVR ? c.menuA : (c.menuSelect || c.menuA || c.fire));
      const backNow = !!(inVR ? c.xr && c.xr.b : c.pauseToggle || c.menuBack);
      if (!okNow && !backNow) armed = true;
      const out = { x: armed ? x : 0, y: armed ? -y : 0, ok: armed && okNow && !lastOk, back: armed && backNow && !lastBack };   // (y: +1 = down the list)
      lastOk = okNow; lastBack = backNow;
      return out;
    },
    pointerTarget: { panel: mesh, W, H, active: isOpen, click: (p) => { if (armed) onClick(p); }, hover: onHover },
  };
}
