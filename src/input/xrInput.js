// ---------------------------------------------------------------------------
// xrInput.js - turns Quest controllers into the shared `controls` object.
//
// Stephen's layout (22 Dec), all tuning in CONFIG.xr:
//   RIGHT stick       pitch (push forward = nose down) and yaw
//   LEFT stick        left / right = roll, up / down = throttle up / down
//   GRIPS             thrusters: left grip slides left, right grip slides right (analogue: squeeze harder = stronger)
//   LEFT trigger      boost                      RIGHT trigger   fire
//   Y / X             thrusters: slide up / down (hold)
//   A next target     B drift on / off
//   LEFT stick click  turret weapon swap; HOLD it (CONFIG.xr.holdSeconds) = next seat (big ships)
//   RIGHT stick click pause          BOTH stick clicks together = recentre your view
//   (stick clicks act when you let go, so a two-stick click never also pauses / swaps)
//
// Menus (lobby, pause) work like the Xbox pad, plus pointing: see launchScreen.js, pauseMenu.js and vrPointer.js.
// The raw buttons are also passed on in controls.xr = { a, b, x, y, ls, rs, lt, rt, lg, rg } for the menus.
//
// The Quest's own Menu (≡) and Meta buttons belong to the browser and never reach the page (main.js pauses
// the game when the browser's overlay takes focus instead).
//
// Controllers can connect late, disconnect, or be hand-tracking (no gamepad), so every read below is null-checked.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { stepThrottle } from './throttle.js';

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

  let chord = null;   // the stick clicks being pressed right now (see update)
  const raw = { a: false, b: false, x: false, y: false, ls: false, rs: false, lt: false, rt: false, lg: 0, rg: 0 };

  function update(controls, dt) {
    const lp = padOf('left'), rp = padOf('right');
    const ls = readStick(lp), rs = readStick(rp);
    const thumb = (v) => shapeAxis(v, cfg.thumbDeadZone, cfg.thumbCurve);
    const grip = (v) => shapeAxis(v, cfg.gripDeadZone, cfg.gripCurve);

    raw.a = readButton(rp, 4); raw.b = readButton(rp, 5);
    raw.x = readButton(lp, 4); raw.y = readButton(lp, 5);
    raw.ls = readButton(lp, 3); raw.rs = readButton(rp, 3);
    raw.lt = readButton(lp, 0); raw.rt = readButton(rp, 0);
    raw.lg = readValue(lp, 1); raw.rg = readValue(rp, 1);
    controls.xr = raw;
    controls.vr = true;

    // --- flight ---
    controls.pitch = thumb(rs.y) * (cfg.invertThumbPitch ? -1 : 1);   // push forward (y < 0) = nose down
    controls.yaw = thumb(rs.x);
    controls.roll = thumb(ls.x);
    controls.boost = raw.lt;
    controls.fire = raw.rt;
    controls.thrustX = Math.max(-1, Math.min(1, grip(raw.rg) - grip(raw.lg)));
    controls.thrustY = (raw.y ? 1 : 0) - (raw.x ? 1 : 0);   // Y = up, X = down
    controls.thrustZ = 0;
    const thr = thumb(-ls.y);   // left stick forward = more
    stepThrottle(controls, thr * cfg.throttleRate, dt);   // below zero = reverse
    controls.targetNext = raw.a;
    controls.driftToggle = raw.b;
    // stick clicks: decided on release (or when the left one has been held long enough)
    controls.weaponSwap = false; controls.pauseToggle = false; controls.seatCycle = false;
    if (raw.ls || raw.rs) {
      if (!chord) chord = { l: false, r: false, t: 0, done: false };
      chord.l = chord.l || raw.ls; chord.r = chord.r || raw.rs; chord.t += dt;
      if (!chord.done && chord.l && !chord.r && raw.ls && chord.t >= cfg.holdSeconds) { controls.seatCycle = true; chord.done = true; }
    } else if (chord) {
      if (!chord.done) {
        if (chord.l && chord.r) controls.recenterSeat = true;
        else if (chord.l) controls.weaponSwap = true;
        else controls.pauseToggle = true;
      }
      chord = null;
    }

    // --- menus (Xbox-style: either stick moves, A or the right trigger clicks) ---
    const pick = (p, q) => (Math.abs(p) >= Math.abs(q) ? p : q);
    controls.menuNav = pick(ls.x, rs.x);
    controls.menuNavY = -pick(ls.y, rs.y);
    controls.pauseNavY = controls.menuNavY; controls.pauseNavX = controls.menuNav;
    controls.menuA = raw.a || raw.rt;
    controls.menuSelect = raw.a;
    controls.menuPreset = raw.rg > 0.6 ? 1 : raw.lg > 0.6 ? -1 : 0;   // grips = LB / RB: presets
    controls.keyLaunch = false; controls.seatPick = 0; controls.helpToggle = false; controls.inkToggle = false;
    controls.lookYaw = 0; controls.lookPitch = 0;
  }

  // Short buzz in a controller ('left' or 'right'). Safe if there is no haptics support.
  function pulse(hand, intensity, ms) {
    const gp = padOf(hand);
    const act = gp && ((gp.hapticActuators && gp.hapticActuators[0]) || gp.vibrationActuator);
    try {
      if (act && act.pulse) act.pulse(intensity, ms);
      else if (act && act.playEffect) act.playEffect('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity });
    } catch (e) { /* haptics are optional */ }
  }

  return {
    controllers,
    pulse,
    byHand,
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
