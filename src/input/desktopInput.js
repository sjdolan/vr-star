// ---------------------------------------------------------------------------
// desktopInput.js - keyboard + mouse controls for testing on a PC (no headset).
//   W / S        throttle up / down      Space       boost
//   Arrow keys   pitch and yaw           Q / E       roll left / right
//   Mouse drag   pitch and yaw (like a virtual stick)
//   Gamepad (Xbox): right stick pitch/yaw, left stick up/down throttle,
//                   D-pad = thrusters (up/down/left/right nudges); hold left-stick click + right stick = look around
//                   LB / RB (or left stick left/right) roll, A or left trigger boost,
//                   right trigger (or X) fire
//   Thrusters: I / K up / down, J / L left / right
//   DRIFT mode (engine off, keep momentum, turn freely): V  (pad: B)
//   Help panel (starts closed): H  (pad: Back / View)
//   Corvette seats: 1 pilot, 2 dorsal turret, 3 ventral turret, Tab = next  (pad: right stick click).  Esc / pad Start = pause menu
//   Fire: F, Ctrl, Enter or right mouse button     Select / cycle target: T (pad: Y)
// It writes into the shared `controls` object: {pitch, yaw, roll, throttle, boost}
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

export function createDesktopInput(element) {
  const keys = new Set();
  let drag = null;           // {x, y} where the mouse button went down
  let mouse = { x: 0, y: 0 }; // stick deflection from mouse drag, -1..1

  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  let mouseFire = false;
  element.addEventListener('contextmenu', (e) => e.preventDefault());
  element.addEventListener('pointerdown', (e) => {
    if (e.button === 2) { mouseFire = true; return; }
    drag = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('pointerup', (e) => {
    if (e.button === 2) { mouseFire = false; return; }
    drag = null; mouse = { x: 0, y: 0 };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = CONFIG.desktop.mouseDragRange;
    mouse.x = clamp((e.clientX - drag.x) / r);
    mouse.y = clamp((e.clientY - drag.y) / r);
  });

  const axis = (neg, pos) => (keys.has(pos) ? 1 : 0) - (keys.has(neg) ? 1 : 0);

  // Reads the first connected gamepad (Xbox "standard" layout). Returns null if none.
  const dz = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
  function readPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = Array.from(pads).find((p) => p && p.connected);
    if (!pad) return null;
    const b = (i) => (pad.buttons[i] ? pad.buttons[i].value : 0);
    return {
      lx: dz(pad.axes[0] || 0), ly: dz(pad.axes[1] || 0),
      rx: dz(pad.axes[2] || 0), ry: dz(pad.axes[3] || 0),
      rollBtn: b(5) - b(4),
      dpadX: b(15) - b(14), dpadY: b(12) - b(13), // d-pad right/left, up/down: thrusters (menus: navigation)
      lookHeld: b(10) > 0.5,                      // left stick pressed in: right stick looks around the cockpit
      boost: b(0) > 0.5 || b(6) > 0.3,            // A or left trigger
      a: b(0) > 0.5,                              // A on its own (lobby: click the highlighted thing)
      fire: b(7) > 0.3 || b(2) > 0.5,
      target: b(3) > 0.5,                         // Y
      drift: b(1) > 0.5,                          // B
      help: b(8) > 0.5,                           // Back / View
      seat: b(11) > 0.5,                          // right stick click: change seat (corvette)
      pause: b(9) > 0.5,                          // Start: pause menu
      pad,
    };
  }

  return {
    update(controls, dt) {
      const pad = readPad();
      controls.vr = false; controls.xr = null;
      // "Down" on the stick (arrow down / mouse down) pulls back = nose up.
      const invert = CONFIG.desktop.invertPitch ? -1 : 1;
      const pitchDown = axis('ArrowUp', 'ArrowDown') + mouse.y + (pad && !pad.lookHeld ? pad.ry : 0); // + = stick pulled back
      controls.pitch = clamp(pitchDown * invert);
      controls.yaw = clamp(axis('ArrowLeft', 'ArrowRight') + mouse.x + (pad && !pad.lookHeld ? pad.rx : 0));
      controls.roll = clamp(axis('KeyQ', 'KeyE') + (pad ? pad.rollBtn + pad.lx : 0));
      controls.throttle = clamp01(controls.throttle + (axis('KeyS', 'KeyW') + (pad ? -pad.ly : 0)) * CONFIG.desktop.throttleRate * dt);
      controls.menuNav = pad ? (pad.dpadX || pad.lx) : 0;                     // launch screen: move between pilot cards
      controls.menuPreset = pad ? pad.rollBtn : 0;                          // launch screen: LB / RB = previous / next preset   // launch screen: choose the mode left / right
      controls.menuNavY = pad ? (pad.dpadY || -pad.ly) : 0;                   // launch screen: lives up / down
      const looking = pad && pad.lookHeld;
      controls.lookYaw = looking ? pad.rx : 0;      // -1 left .. 1 right
      controls.lookPitch = looking ? -pad.ry : 0;   // -1 down .. 1 up
      controls.thrustX = clamp(axis('KeyJ', 'KeyL') + (pad ? pad.dpadX : 0));
      controls.thrustY = clamp(axis('KeyK', 'KeyI') + (pad ? pad.dpadY : 0));
      controls.thrustZ = 0;
      controls.boost = keys.has('Space') || (pad ? pad.boost : false);
      controls.driftToggle = keys.has('KeyV') || (pad ? pad.drift : false);
      controls.helpToggle = keys.has('KeyH') || (pad ? pad.help : false);
      controls.inkToggle = keys.has('KeyB');   // switch the ink / classic look
      controls.menuPerf = pad ? pad.lookHeld : false;                                          // lobby: pad left stick click toggles the FPS readout
      controls.menuA = pad ? pad.a : false;                                                    // lobby: pad A clicks
      controls.keyLaunch = mouseFire || keys.has('Space') || keys.has('Enter') || keys.has('KeyF') || keys.has('ControlLeft') || keys.has('ControlRight');   // lobby: keyboard / mouse launch
      controls.pauseNavY = clamp(axis('ArrowDown', 'ArrowUp') + axis('KeyS', 'KeyW') + (pad ? (pad.dpadY || -pad.ly) : 0));   // pause menu: up / down
      controls.pauseNavX = clamp(axis('ArrowLeft', 'ArrowRight') + axis('KeyA', 'KeyD') + (pad ? (pad.dpadX || pad.lx) : 0));   // title / calibration menus: left / right
      controls.menuStart = pad ? pad.pause : false;                                             // lobby: pad Start = next map
      controls.menuBack = pad ? pad.drift : false;                                              // title / calibration menus: pad B
      controls.pauseToggle = keys.has('Escape') || (pad ? pad.pause : false);               // pause menu
      controls.menuSelect = keys.has('Enter') || keys.has('Space');
      controls.seatCycle = keys.has('Tab') || (pad ? pad.seat : false);                       // corvette: next seat
      controls.seatPick = 0;                                                                   // big ships: 1 = bridge, 2.. = the turrets
      for (let k = 1; k <= 7; k++) if (keys.has('Digit' + k)) { controls.seatPick = k; break; }
      controls.weaponSwap = keys.has('KeyX');                                                 // corvette turret: plasma / flak
      controls.targetNext = keys.has('KeyT') || (pad ? pad.target : false);
      controls.fire = mouseFire || keys.has('KeyF') || keys.has('ControlLeft') || keys.has('ControlRight')
        || keys.has('Enter') || (pad ? pad.fire : false);
    },
    // Short buzz in the Xbox controller (ignored if there is none or it cannot rumble).
    rumble(strong, weak, ms) {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((p) => p && p.connected);
      const act = pad && pad.vibrationActuator;
      if (act && act.playEffect) {
        act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
      }
    },
  };
}

const clamp = (v) => Math.max(-1, Math.min(1, v));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
