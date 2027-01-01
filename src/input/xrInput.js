// ---------------------------------------------------------------------------
// xrInput.js - turns Quest controllers into the shared `controls` object.
//
// The normal layout (Stephen's, 22 Dec; tuning in CONFIG.xr). Every button can be changed on the CONTROLS screen (bindings.js):
//   RIGHT stick       pitch (push forward = nose down) and yaw
//   LEFT stick        left / right = roll, up / down = throttle up / down
//   GRIPS             thrusters: left grip slides left, right grip slides right (analogue: squeeze harder = stronger)
//   LEFT trigger      boost                      RIGHT trigger   fire
//   Y / X             thrusters: slide up / down (hold)
//   A next target     B drift on / off
//   LEFT stick click  turret weapon swap; HOLD it (CONFIG.xr.holdSeconds) = next seat (big ships)
//   RIGHT stick click HOLD it, without steering (CONFIG.xr.pauseHold) = pause; a quick click does nothing in flight, and resumes in the pause menu
//   BOTH stick clicks together = recentre your view
//   In a turret: point the right controller to aim; the steering stick left / right turns your seat
//   (stick clicks act when you let go, so a two-stick click never also swaps)
//
// HANDS-ON FLYING (off by default, CONTROLS screen): hold a TRIGGER to take hold of the cockpit's stick / throttle and fly with those (grab.js).
//   LEFT stick thrusters   GRIPS roll   A fire   B next target   X boost   Y drift   stick clicks as above
//   In a turret there is nothing to hold: the right trigger fires there too.
//
// Menus (lobby, pause) work like the Xbox pad, plus pointing: see launchScreen.js, pauseMenu.js and vrPointer.js.
// The raw buttons are also passed on in controls.xr = { a, b, x, y, ls, rs, lt, rt, lg, rg } for the menus.
//
// The Quest's own Menu (≡) and Meta buttons belong to the browser and never reach the page (main.js pauses
// the game when the browser's overlay takes focus instead).
//
// Controllers can connect late, disconnect, or be hand-tracking (no gamepad), so every read below is null-checked.
// ---------------------------------------------------------------------------
import { createBuzzGate } from './buzz.js';
import { CONFIG } from '../config.js';
import { stepThrottle } from './throttle.js';
import { bindings } from './bindings.js';
import { createGrab } from './grab.js';

// Dead zone + response curve for a value already scaled to -1..1.
export function shapeAxis(v, deadZone, curve) {
  const a = Math.abs(v);
  if (a <= deadZone) return 0;
  const n = Math.min(1, (a - deadZone) / (1 - deadZone));
  return Math.sign(v) * Math.pow(n, curve);
}

// Quest layout: axes[2], axes[3] = thumbstick x, y. (Some profiles give only 2 axes.)
export function readStick(gamepad) {
  const axes = gamepad && gamepad.axes;
  if (!axes || axes.length < 2) return { x: 0, y: 0 };
  const i = axes.length >= 4 ? 2 : 0;
  return { x: axes[i] || 0, y: axes[i + 1] || 0 };
}

// xr-standard: 0 trigger, 1 grip (squeeze), 3 thumbstick click, 4 A / X, 5 B / Y.
export function readButton(gamepad, index) {
  const b = gamepad && gamepad.buttons && gamepad.buttons[index];
  return !!b && (b.pressed || b.value > 0.5);
}
export function readValue(gamepad, index) {
  const b = gamepad && gamepad.buttons && gamepad.buttons[index];
  if (!b) return 0;
  return typeof b.value === 'number' && b.value > 0 ? b.value : (b.pressed ? 1 : 0);
}

export function createXRInput(xr, rig) {
  const cfg = CONFIG.xr;

  // Two controller slots; three.js fills in the inputSource when each connects.
  const controllers = [0, 1].map((i) => {
    const c = xr.getController(i);
    c.userData.inputSource = null;
    c.addEventListener('connected', (e) => { c.userData.inputSource = e.data; });
    c.addEventListener('disconnected', () => { c.userData.inputSource = null; });
    rig.add(c);
    return c;
  });

  const byHand = (hand) => controllers.find((c) =>
    c.userData.inputSource && c.userData.inputSource.handedness === hand);
  const padOf = (hand) => { const c = byHand(hand); return c ? c.userData.inputSource.gamepad : null; };

  // the hands themselves (not where they point), for taking hold of things
  const gripSpaces = [0, 1].map((i) => (xr.getControllerGrip ? xr.getControllerGrip(i) : null));
  const spaceOf = (hand) => { const c = byHand(hand); return c ? gripSpaces[controllers.indexOf(c)] : null; };
  const grab = createGrab({ pulse, spaceOf, shape: shapeAxis });

  let tap = null;     // the turret gun button being pressed right now: let go = swap, held = next seat
  let chord = null;   // the stick clicks being pressed right now (see update)
  const fingers = { trigger: 0, grip: 0, index: true, thumb: true };
  const raw = { a: false, b: false, x: false, y: false, ls: false, rs: false, lt: false, rt: false, lg: 0, rg: 0 };

  function update(controls, dt) {
    const lp = padOf('left'), rp = padOf('right');
    const ls = readStick(lp), rs = readStick(rp);
    const thumb = (v) => shapeAxis(v, cfg.thumbDeadZone, cfg.thumbCurve);

    raw.a = readButton(rp, 4); raw.b = readButton(rp, 5);
    raw.x = readButton(lp, 4); raw.y = readButton(lp, 5);
    raw.ls = readButton(lp, 3); raw.rs = readButton(rp, 3);
    raw.lt = readButton(lp, 0); raw.rt = readButton(rp, 0);
    raw.lg = readValue(lp, 1); raw.rg = readValue(rp, 1);
    controls.xr = raw;
    controls.vr = true;

    // --- flight ---
    const id = bindings.vr, hands = id === 'hands';
    const swap = bindings.option(id, 'swap'), invert = bindings.option(id, 'invert') !== cfg.invertThumbPitch;
    const gripDead = hands ? cfg.handsOn.gripDeadZone : cfg.gripDeadZone;   // (a hand closed round a stick squeezes the grip a little)
    // stick clicks act when you let go, so both together (= recentre) never also do what each one does
    const clicked = { ls: false, rs: false };
    let recentred = false, pauseHeld = false;
    if (raw.ls || raw.rs) { if (!chord) chord = { ls: false, rs: false, t: 0, used: false }; chord.ls = chord.ls || raw.ls; chord.rs = chord.rs || raw.rs;
      // pause on a stick click: held, on its own, with that stick near its centre (it is easily pushed in by accident while steering)
      const k = chord.ls && chord.rs ? null : chord.ls ? 'ls' : 'rs', at = k === 'ls' ? ls : rs;
      chord.t = k && bindings.action(id, k) === 'pause' && Math.hypot(at.x, at.y) <= cfg.pauseHold.centred ? chord.t + dt : 0;
      if (chord.t >= cfg.pauseHold.seconds && !chord.used) pauseHeld = chord.used = true;
    }
    else if (chord) {
      if (chord.used) { /* that was the pause: letting go does nothing more */ }
      else if (chord.ls && chord.rs) { controls.recenterSeat = true; recentred = true; } else clicked[chord.ls ? 'ls' : 'rs'] = true;
      chord = null;
    }
    const down = (action) => bindings.sources(id, action).some((b) => (b === 'lg' || b === 'rg' ? raw[b] > 0.5 : raw[b]));      // held
    const press = (action) => bindings.sources(id, action).some((b) => (b in clicked ? clicked[b] : b === 'lg' || b === 'rg' ? raw[b] > 0.5 : raw[b]));
    const amount = (action) => Math.max(0, ...bindings.sources(id, action).map((b) => (b === 'lg' || b === 'rg' ? shapeAxis(raw[b], gripDead, cfg.gripCurve) : raw[b] ? 1 : 0)));   // 0 .. 1: a grip squeezed harder = more

    if (hands) {
      const slide = swap ? rs : ls;
      grab.update(controls, { left: raw.lt, right: raw.rt }, invert);
      controls.throttleHold = null;
      controls.roll = amount('rollR') - amount('rollL');
      controls.thrustX = thumb(slide.x);
      controls.thrustY = thumb(-slide.y);   // forward = up
    } else {
      const steer = swap ? ls : rs, other = swap ? rs : ls;
      grab.release();
      controls.pitch = thumb(steer.y) * (invert ? -1 : 1);   // push forward (y < 0) = nose down
      controls.yaw = thumb(steer.x);
      controls.roll = thumb(other.x);
      controls.thrustX = amount('slideR') - amount('slideL');
      controls.thrustY = amount('slideU') - amount('slideD');
      stepThrottle(controls, thumb(-other.y) * cfg.throttleRate, dt);   // forward = more, below zero = reverse
    }
    controls.handsOn = hands;
    controls.seatTurn = swap ? ls.x : rs.x;   // in a turret: turns your seat (seats.js)
    controls.thrustZ = 0;
    controls.boost = down('boost');
    controls.fire = down('fire') || (hands && !!grab.cockpit && grab.cockpit.gunner() && raw.rt);
    controls.targetNext = press('target');
    controls.driftToggle = press('drift');
    controls.pauseToggle = pauseHeld || bindings.sources(id, 'pause').some((b) => !(b in clicked) && (b === 'lg' || b === 'rg' ? raw[b] > 0.5 : raw[b]));   // on a stick click: only when held
    controls.menuEsc = clicked.rs;                                                          // menus: back, besides B
    controls.pauseClose = clicked.rs || (controls.pauseToggle && !raw.a && !raw.rt);   // pause menu: resume (A and the right trigger choose there, whatever they do in flight)
    // one button, two jobs: a short press swaps the turret's gun, holding it changes seat
    controls.weaponSwap = false; controls.seatCycle = false;
    if (down('weapon')) {
      if (!tap) tap = { t: 0, done: false };
      tap.t += dt;
      if (chord && chord.ls && chord.rs) tap.done = true;   // (both sticks: that was a recentre)
      if (!tap.done && tap.t >= cfg.holdSeconds) { controls.seatCycle = true; tap.done = true; }
    } else if (tap) { if (!tap.done && !recentred) controls.weaponSwap = true; tap = null; }

    // --- menus (Xbox-style: either stick moves, A or the right trigger clicks) ---
    const pick = (p, q) => (Math.abs(p) >= Math.abs(q) ? p : q);
    controls.menuNav = pick(ls.x, rs.x);
    controls.menuNavY = -pick(ls.y, rs.y);
    controls.pauseNavY = controls.menuNavY; controls.pauseNavX = controls.menuNav;
    controls.menuA = raw.a || raw.rt;
    controls.menuSelect = raw.a;
    controls.menuPreset = raw.rg > 0.6 ? 1 : raw.lg > 0.6 ? -1 : 0;   // grips = LB / RB: presets
    controls.chooseX = ls.x; controls.turnStick = rs.x; controls.ejectHeld = false;   // out in the ejector seat: the left stick chooses, the right one turns the seat (ship/eject.js)
    controls.keyLaunch = false; controls.seatPick = 0; controls.helpToggle = false; controls.inkToggle = false;
    controls.lookYaw = 0; controls.lookPitch = 0;
  }

  // Short buzz in a controller ('left' or 'right'). Safe if there is no haptics support.
  const buzzGate = createBuzzGate();
  function pulse(hand, intensity, ms) {
    const gp = padOf(hand);
    const act = gp && ((gp.hapticActuators && gp.hapticActuators[0]) || gp.vibrationActuator);
    if (!act || !buzzGate(hand, intensity, ms)) return;
    try {
      if (act && act.pulse) act.pulse(intensity, ms);
      else if (act && act.playEffect) act.playEffect('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity });
    } catch (e) { /* haptics are optional */ }
  }

  return {
    controllers,
    pulse,
    byHand,
    grab, spaceOf,
    // What your fingers do on a controller, for the gloves: trigger and grip 0..1, and whether the index finger / the thumb touches anything (true where the headset cannot tell).
    fingers(hand) {
      const gp = padOf(hand), on = (i) => { const b = gp.buttons[i]; return !!b && (b.touched !== false || b.pressed || b.value > 0); }, F = fingers;
      if (!gp || !gp.buttons) { F.trigger = F.grip = 0; F.index = F.thumb = true; return F; }
      F.trigger = readValue(gp, 0); F.grip = readValue(gp, 1); F.index = on(0);
      const at = readStick(gp); F.thumb = on(3) || on(4) || on(5) || on(6) || Math.hypot(at.x, at.y) > 0.1;
      return F;
    },
    grips: gripSpaces,
    // Where the right controller points, in ship space. False if there is no right controller.
    pointer(out) {
      const c = byHand('right');
      if (!c) return false;
      out.set(0, 0, -1).applyQuaternion(c.quaternion).applyQuaternion(rig.quaternion);   // rig space -> ship space (the rig turns with a turret seat)
      return true;
    },
    update,
  };
}
