// ---------------------------------------------------------------------------
// desktopInput.js - keyboard + mouse controls for testing on a PC (no headset).
//   W / S        throttle up / down (below zero = reverse)      Space       boost
//   Arrow keys   pitch and yaw           Q / E       roll left / right
//   Mouse drag   pitch and yaw (like a virtual stick)
//   Gamepad (Xbox), as it comes (the CONTROLS screen can change every button: bindings.js): right stick pitch/yaw, left stick up/down throttle,
//                   D-pad = thrusters (up/down/left/right nudges); hold left-stick click + right stick = look around
//                   LB / RB (or left stick left/right) roll, A or left trigger boost,
//                   right trigger (or X) fire
//   Thrusters: I / K up / down, J / L left / right
//   DRIFT mode (engine off, keep momentum, turn freely): V  (pad: B)
//   Help panel (starts closed): H  (pad: Back / View)
//   Corvette seats: 1 pilot, 2 dorsal turret, 3 ventral turret, Tab = next  (pad: right stick click).  Esc / pad Start = pause menu
//   EJECT: hold Backspace  (pad: hold LB + RB together)
//   Fire: F, Ctrl, Enter or right mouse button     Select / cycle target: T (pad: Y)
// It writes into the shared `controls` object: {pitch, yaw, roll, throttle, boost}
// ---------------------------------------------------------------------------
import { createBuzzGate } from './buzz.js';
import { CONFIG } from '../config.js';
import { stepThrottle } from './throttle.js';
import { bindings, PAD_INDEX } from './bindings.js';

export function createDesktopInput(element) {
  const buzzGate = createBuzzGate();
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
    const on = (i) => b(i) > (i === PAD_INDEX.lt || i === PAD_INDEX.rt ? 0.3 : 0.5);
    const does = (action) => bindings.sources('pad', action).some((name) => on(PAD_INDEX[name]));   // (the CONTROLS screen: bindings.js)
    const lx = dz(pad.axes[0] || 0), ly = dz(pad.axes[1] || 0), rx = dz(pad.axes[2] || 0), ry = dz(pad.axes[3] || 0);
    const swap = bindings.option('pad', 'swap'), up = bindings.option('pad', 'invert') ? -1 : 1;
    const looking = does('look');   // hold it: the steering stick looks around the cockpit
    const [sx, sy, ox, oy] = swap ? [lx, ly, rx, ry] : [rx, ry, lx, ly];
    return {
      // in flight
      yaw: looking ? 0 : sx, pitch: looking ? 0 : sy * up, lookX: looking ? sx : 0, lookY: looking ? -sy : 0,
      roll: ox + does('rollR') - does('rollL'), throttle: -oy,
      slideX: does('slideR') - does('slideL'), slideY: does('slideU') - does('slideD'),
      boost: does('boost'), fire: does('fire'), target: does('target'), drift: does('drift'), help: does('help'), seat: does('seat'), pause: does('pause'),
      // in the menus, where the buttons always do the same
      lx, ly, dpadX: b(15) - b(14), dpadY: b(12) - b(13), bumpers: b(5) - b(4), on: (name) => on(PAD_INDEX[name]),
    };
  }

  return {
    update(controls, dt) {
      const pad = readPad();
      controls.vr = false; controls.xr = null;
      // "Down" on the stick (arrow down / mouse down) pulls back = nose up.
      const invert = CONFIG.desktop.invertPitch ? -1 : 1;
      const pitchDown = axis('ArrowUp', 'ArrowDown') + mouse.y; // + = stick pulled back
      controls.pitch = clamp((pitchDown + (pad ? pad.pitch : 0)) * invert);
      controls.yaw = clamp(axis('ArrowLeft', 'ArrowRight') + mouse.x + (pad ? pad.yaw : 0));
      controls.roll = clamp(axis('KeyQ', 'KeyE') + (pad ? pad.roll : 0));
      stepThrottle(controls, (axis('KeyS', 'KeyW') + (pad ? pad.throttle : 0)) * CONFIG.desktop.throttleRate, dt);
      controls.menuNav = pad ? (pad.dpadX || pad.lx) : 0;                     // launch screen: move between pilot cards
      controls.menuPreset = pad ? pad.bumpers : 0;                          // launch screen: LB / RB = previous / next preset   // launch screen: choose the mode left / right
      controls.menuNavY = pad ? (pad.dpadY || -pad.ly) : 0;                   // launch screen: lives up / down
      controls.lookYaw = pad ? pad.lookX : 0;      // -1 left .. 1 right
      controls.lookPitch = pad ? pad.lookY : 0;    // -1 down .. 1 up
      controls.thrustX = clamp(axis('KeyJ', 'KeyL') + (pad ? pad.slideX : 0));
      controls.thrustY = clamp(axis('KeyK', 'KeyI') + (pad ? pad.slideY : 0));
      controls.thrustZ = 0;
      controls.boost = keys.has('Space') || (pad ? pad.boost : false);
      controls.driftToggle = keys.has('KeyV') || (pad ? pad.drift : false);
      controls.helpToggle = keys.has('KeyH') || (pad ? pad.help : false);
      controls.inkToggle = keys.has('KeyB');   // switch the ink / classic look
      controls.menuPerf = pad ? pad.on('ls') : false;                                          // lobby: pad left stick click toggles the FPS readout
      controls.menuA = pad ? pad.on('a') : false;                                                    // lobby: pad A clicks
      controls.keyLaunch = mouseFire || keys.has('Space') || keys.has('Enter') || keys.has('KeyF') || keys.has('ControlLeft') || keys.has('ControlRight');   // lobby: keyboard / mouse launch
      controls.pauseNavY = clamp(axis('ArrowDown', 'ArrowUp') + axis('KeyS', 'KeyW') + (pad ? (pad.dpadY || -pad.ly) : 0));   // pause menu: up / down
      controls.pauseNavX = clamp(axis('ArrowLeft', 'ArrowRight') + axis('KeyA', 'KeyD') + (pad ? (pad.dpadX || pad.lx) : 0));   // title / calibration menus: left / right
      controls.menuStart = pad ? pad.on('start') : false;                                             // lobby: pad Start = next map
      controls.menuBack = pad ? pad.on('b') : false;                                              // title / calibration menus: pad B
      controls.menuB = pad ? pad.on('b') : false; controls.menuY = pad ? pad.on('y') : false; controls.menuX = pad ? pad.on('x') : false;   // lobby: team, ship, personality
      controls.menuHelp = keys.has('KeyH') || (pad ? pad.on('back') : false);                   // lobby: Rhythm on / off
      controls.menuSeat = keys.has('Tab') || (pad ? pad.on('rs') : false);                      // lobby: pilot on / off
      controls.menuEsc = keys.has('Escape') || controls.menuStart;                              // menus: back
      controls.padHeld = pad ? pad.on : null;                                                   // CONTROLS screen: is this button down?
      controls.ejectHeld = keys.has('Backspace') || !!(pad && pad.on('lb') && pad.on('rb'));   // the ejector seat (ship/eject.js): held down, so no accidents
      controls.chooseX = clamp(axis('KeyA', 'KeyD') + (pad ? (pad.dpadX || pad.lx) : 0));      // ...and once you are out, choosing what to do
      controls.handsOn = false;
      controls.pauseToggle = keys.has('Escape') || (pad ? pad.pause : false);               // pause menu
      controls.menuSelect = keys.has('Enter') || keys.has('Space');
      controls.seatCycle = keys.has('Tab') || (pad ? pad.seat : false);                       // corvette: next seat
      controls.seatPick = 0;                                                                   // big ships: 1 = bridge, 2.. = the turrets
      for (let k = 1; k <= 7; k++) if (keys.has('Digit' + k)) { controls.seatPick = k; break; }
      controls.weaponSwap = keys.has('KeyX');                                                 // corvette turret: plasma / flak
      controls.targetNext = keys.has('KeyT') || (pad ? pad.target : false);
      const fireKey = mouseFire || keys.has('KeyF') || keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Enter');
      controls.fire = fireKey || (pad ? pad.fire : false);
      controls.menuFire = fireKey || (pad ? pad.on('rt') || pad.on('x') : false);               // menus: choose
      controls.pauseClose = controls.menuEsc || (controls.pauseToggle && !controls.menuA && !controls.menuFire);   // pause menu: resume (A, RT and X choose there, whatever they do in flight)
    },
    // Short buzz in the Xbox controller (ignored if there is none or it cannot rumble).
    rumble(strong, weak, ms) {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((p) => p && p.connected);
      const act = pad && pad.vibrationActuator;
      if (act && act.playEffect && buzzGate('pad', Math.max(strong, weak), ms)) {
        act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
      }
    },
  };
}

const clamp = (v) => Math.max(-1, Math.min(1, v));
