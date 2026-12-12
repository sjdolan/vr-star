// ---------------------------------------------------------------------------
// desktopInput.js - keyboard + mouse controls for testing on a PC (no headset).
//   W / S        throttle up / down      Space       boost
//   Arrow keys   pitch and yaw           Q / E       roll left / right
//   Mouse drag   pitch and yaw (like a virtual stick)
// It writes into the shared `controls` object: {pitch, yaw, roll, throttle, boost}
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

export function createDesktopInput(element) {
  const keys = new Set();
  let drag = null;           // {x, y} where the mouse button went down
  let mouse = { x: 0, y: 0 }; // stick deflection from mouse drag, -1..1

  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  element.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('pointerup', () => { drag = null; mouse = { x: 0, y: 0 }; });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = CONFIG.desktop.mouseDragRange;
    mouse.x = clamp((e.clientX - drag.x) / r);
    mouse.y = clamp((e.clientY - drag.y) / r);
  });

  const axis = (neg, pos) => (keys.has(pos) ? 1 : 0) - (keys.has(neg) ? 1 : 0);

  return {
    update(controls, dt) {
      // "Down" on the stick (arrow down / mouse down) pulls back = nose up.
      const invert = CONFIG.desktop.invertPitch ? -1 : 1;
      const pitchDown = axis('ArrowUp', 'ArrowDown') + mouse.y; // + = stick pulled back
      controls.pitch = clamp(pitchDown * invert);
      controls.yaw = clamp(axis('ArrowLeft', 'ArrowRight') + mouse.x);
      controls.roll = axis('KeyQ', 'KeyE');
      controls.throttle = clamp01(controls.throttle + axis('KeyS', 'KeyW') * CONFIG.desktop.throttleRate * dt);
      controls.boost = keys.has('Space');
    },
  };
}

const clamp = (v) => Math.max(-1, Math.min(1, v));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
