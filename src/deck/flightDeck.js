// ---------------------------------------------------------------------------
// flightDeck.js - where the game starts: the hangar of your own carrier (deck/deckModel.js), with the title menu and every other menu hanging in it.
//
//   1. In VR it first asks you to sit down and get comfortable, and to press any button: that press sets your seat (the way you face, and your height).
//   2. You look round the hangar from a chair (on the deck among the Collective's ships, or wherever SETTINGS puts it), with the menus on a board over the runway.
//   3. Whatever you choose to fly, the picture fades out and in again in that ship's cockpit, on the runway. It lifts, runs out of the hangar into the
//      open, and a flash takes it into hyperspace, where the mission loads (loading.js). You can look around all the way. Any button skips it.
//
// The hangar is a scene of its own, and `ship` (your seat, hands and menus) is simply put in it: so the arena is not drawn meanwhile, and the other way
// round. Main.js draws with deck.draw() and asks deck.update() first thing every frame.
//   ctx.flightDeck = { docked, sitting, launching, launch(me, go), lend(fn) }
//     docked       you are in the hangar. Every menu is, except between two missions of a run (then you are in your ship, in hyperspace)
//     launch(me, go)   fly out in the ship me = { ship, faction }, then go(true). Not docked, two players, ?once or ?lobby: go(false) at once
//     lend(fn)     do something while the ship is back in the arena's scene (building its shaders)
// Tuning: CONFIG.deck.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { drain } from '../steps.js';
import { beatNow } from '../world/beat.js';
import { createMenuPanel, hungPanels, hangAt } from '../ui/menuPanel.js';
import { buildDeck } from './deckModel.js';

const AT_ONCE = /[?&](once|lobby)\b/.test(location.search);   // (the test scripts: no questions and no flight out)
const KEYS = ['a', 'b', 'x', 'y', 'lt', 'rt'];

export function createFlightDeck(ctx, { scene, ship, rig, camera, body, cockpit, interior, fade, audio, seat, xrInput, desktopInput, element, trial }) {
  const D = CONFIG.deck, R = D.room, F = D.flight, V = CONFIG.hyperspace.veil, xr = ctx.renderer.xr;
  const own = new THREE.Scene(); own.background = new THREE.Color(0x05030f);
  const on = D.enabled && !trial, model = on ? buildDeck() : null;
  let trying = null, docked = false, sitting = null, flying = null, heading = null, wasPressed = true, pinched = false, late = 0;
  if (on) for (const r of [model.root, model.lamps, ...Object.values(model.chairs)]) { own.add(r); drain(ctx.ink.scanSteps(r)); }

  // ---- where you sit (remembered). You stay at (0, 0, 0): the hangar is put round you. ----
  let place = D.seats.find((s) => s.id === D.seat) || D.seats[0], roof = R.roof;
  try { place = D.seats.find((s) => s.id === localStorage.getItem('vrstar.hangarSeat')) || place; } catch (e) { /* fine */ }
  function sit(s) {   // null: no chair, and the hangar where the flight out starts
    const at = s ? s.at : [0, 0, 0], q = model.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s ? -s.turn * Math.PI / 180 : 0);
    model.root.position.set(-at[0], -at[1], -at[2]).applyQuaternion(q); model.lamps.quaternion.copy(q); roof = R.roof - at[1];
    for (const k in model.chairs) model.chairs[k].visible = !!s && s.under === k;
    if (s) hangAt({ ...D.menu, upDeg: s.upDeg || D.menu.upDeg });
  }

  // ---- the board the menus hang on: a frame round whichever is up, on two cables from the roof ----
  const board = new THREE.Group(); own.add(board); board.visible = false;
  const steel = new THREE.MeshBasicMaterial({ color: 0x1b1838 }), strip = new THREE.MeshBasicMaterial({ color: 0x35e0ff, toneMapped: false }), cube = new THREE.BoxGeometry(1, 1, 1);
  const bars = Array.from({ length: 7 }, (_, i) => { const m = new THREE.Mesh(cube, i === 6 ? strip : steel); board.add(m); return m; });
  function frame(panel) {
    board.visible = !!panel; if (!panel) return;
    const w = panel.scale.x, h = w * panel.userData.tall, t = 0.35, up = new THREE.Vector3(0, 1, 0).applyQuaternion(panel.quaternion);
    board.position.copy(panel.position); board.quaternion.copy(panel.quaternion);
    const put = (i, x, y, z, a, b, c) => { bars[i].position.set(x, y, z); bars[i].scale.set(a, b, c); };
    put(0, 0, h / 2 + t / 2, -0.15, w + 2 * t, t, 0.4); put(1, 0, -h / 2 - t / 2, -0.15, w + 2 * t, t, 0.4); put(2, -w / 2 - t / 2, 0, -0.15, t, h, 0.4); put(3, w / 2 + t / 2, 0, -0.15, t, h, 0.4);
    const top = panel.position.y + up.y * h / 2, long = (roof - top) / Math.max(0.5, up.y);
    for (const k of [0, 1]) put(4 + k, (k ? 1 : -1) * w * 0.36, h / 2 + t + long / 2, -0.15, 0.18, long, 0.18);
    put(6, 0, -h / 2 - t - 0.08, 0.02, w * 0.9, 0.08, 0.1);
  }

  // ---- "sit down": the first thing you see in the headset ----
  const W = 1280, H = 720;
  const P = createMenuPanel({ ship, camera, element, W, H, widthDeg: D.seatPanelDeg, isOpen: () => false, onClick() {} });
  function ask(done) {
    const { g, S } = P; S.page('pause');
    S.heading('TAKE A SEAT', W / 2, 130, 150);
    S.panel(90, 250, W - 180, 270, '#35e0ff');
    ['You fly this game sitting down.', 'Find a chair, get comfortable, and look straight ahead', 'with your hands resting where you like them.'].forEach((s, i) => S.text(s, W / 2, 312 + i * 72, S.fit(s, W - 260, i ? 40 : 46, i ? 'normal' : 'bold'), i ? '#e8f4ff' : '#ffe93b', 'center', i ? 'normal' : 'bold'));
    S.button({ x: 290, y: 565, w: W - 580, h: 110 }, done ? 'ALL SET' : 'THEN PRESS ANY BUTTON', { on: true, px: 60 });
    g.textAlign = 'left'; P.flush();
  }
  // Your play-space is turned and moved so that where you sit, and the way you look, is the middle. (A space of its own over the headset's: everything that
  // reads the head or the hands gets it for nothing.) three.js forgets it when the resolution changes, so it is put back then.
  function face() {
    const base = heading && heading.base, f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    if (base) return;
    const space = xr.getReferenceSpace(); if (!space || !space.getOffsetReferenceSpace || Math.hypot(f.x, f.z) < 0.3) return;
    const yaw = Math.atan2(-f.x, -f.z), p = camera.position;
    heading = { base: space, at: new XRRigidTransform({ x: p.x, y: 0, z: p.z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }) };
    xr.setReferenceSpace(space.getOffsetReferenceSpace(heading.at));
    // the headset's own "reset view" gives a new middle: ours is out of date then
    space.addEventListener('reset', () => { if (!heading || heading.base !== space) return; heading = null; xr.setReferenceSpace(space); seat.restart(); }, { once: true });
  }
  const pressed = (c) => pinched || !!(c.xr && KEYS.some((k) => c.xr[k]));

  // ---- where you are ----
  function dock(v) {
    if (docked === v) return; docked = v; trying = null; if (!v && !flying && ctx.rhythm) ctx.rhythm.nextDoor(false); if (sitting && !v) { sitting = null; P.mesh.visible = false; } if (v) sit(place); else hangAt(null); audio.hangar(v);
    if (v) { ship.position.set(0, 0, 0); ship.quaternion.identity(); for (const s of model.ships) { s.root.visible = true; s.root.position.x = s.x; } }
  }
  const inside = () => docked || (flying && flying.phase !== 'off');
  const settle = () => { const to = inside() ? own : scene; if (ship.parent !== to) to.add(ship); };
  function look() {
    const s = ctx.game.state;
    if (s === 'playing') dock(false);
    else if (s === 'run') { if (!ctx.hyper.travelling()) dock(true); }   // (between two missions you stay in your ship; before the first one, and when the run is over, you are here)
    else if (s !== 'loading' && s !== 'deck') dock(true);
  }

  // ---- drawing: only what belongs here. The rest of the ship is left out. ----
  function shown() {
    if (flying && flying.cockpit) return new Set([rig, body, cockpit.object, ...interior, ...flying.mine]);
    if (trying) return new Set([rig, body, cockpit.object, ...interior, ...hungPanels().filter((m) => m !== P.mesh), ...ship.children.filter((o) => o.userData.overlay)]);
    return new Set([rig, body, ...(sitting ? [P.mesh] : hungPanels().filter((m) => m !== P.mesh)), ...ship.children.filter((o) => o.userData.overlay)]);
  }
  function draw() {
    if (!inside()) { ctx.renderer.render(scene, camera); return; }
    const keep = shown(), hid = [];
    for (const o of ship.children) if (o.visible && !keep.has(o)) { hid.push(o); o.visible = false; }
    frame(trying || (flying && flying.cockpit) ? null : sitting ? P.mesh : hungPanels().find((m) => m.visible));
    try { ctx.renderer.render(own, camera); } finally { for (const o of hid) o.visible = true; }
  }

  // ---- flying out ----
  const box = new THREE.Box3();
  function* ready(me) {   // behind the black: your cockpit, and what it needs on the graphics card
    sit(null);
    yield* ctx.classes.build(me.ship, me.faction);
    const C = ctx.classes, big = !!C.bridgeOf(me.ship, me.faction) && (me.ship === 'corvette' || (CONFIG.classes.list[me.ship] || {}).capital), hull = big ? C.exteriorOf(me.ship, me.faction) : C.wreckOf(me.ship, me.faction);
    flying.mine = big ? [C.bridgeOf(me.ship, me.faction).root, hull.root] : [];
    for (const r of flying.mine) yield* ctx.ink.scanSteps(r);
    C.show(me.ship, me.faction); yield 'frame';
    for (const s of model.ships) s.root.visible = s.cls !== me.ship;   // (it is the one you are in)
    if (hull) box.setFromObject(hull.root); else box.set(new THREE.Vector3(-8, -3, -12), new THREE.Vector3(8, 3, 8));
    const aside = Math.max(0, box.max.x - F.room); for (const s of model.ships) { s.root.position.x = s.x + Math.sign(s.x) * Math.min(aside, s.spare); if (aside - s.spare > 7) s.root.visible = false; }   // (nobody sees it: it is dark. No room for it at all: it is away)
    flying.y0 = R.floor + F.stand - box.min.y; flying.z = -F.tail - box.max.z; flying.clear = -F.beyond - Math.max(0, box.max.z);
    flying.cockpit = true; pose(); ctx.renderer.compile(own, camera);
  }
  function pose() { ship.position.set(0, flying.y0 + flying.lift, flying.z); ship.quaternion.identity(); }
  const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function flash() { flying.phase = 'flash'; flying.t = 0; fade.go({ alpha: 1, color: V.color, seconds: F.flash }); audio.hyperspace(true); xrInput.pulse('right', 0.7, 300); xrInput.pulse('left', 0.7, 300); desktopInput.rumble(0.6, 0.4, 300); }
  function fly(dt) {
    const f = flying; f.t += dt; fade.update(dt);
    const c = ctx.controls, now = xr.isPresenting ? pressed(c) : !!(c.menuSelect || c.menuA || c.menuEsc || c.menuFire);
    if (now && !f.held && ['rest', 'run'].includes(f.phase)) { flash(); } f.held = now;
    if (f.phase === 'out') { if (f.t > F.fade + 0.05) { f.phase = 'build'; f.job = ready(f.me); } }
    else if (f.phase === 'build') {
      const end = performance.now() + (xr.isPresenting ? CONFIG.loading.msPerFrameVR : CONFIG.loading.msPerFrame);
      let r; do r = f.job.next(); while (!r.done && !r.value && performance.now() < end);
      if (r.done) { f.phase = 'rest'; f.t = 0; docked = false; hangAt(null); fade.go({ alpha: 0, seconds: F.fade * 1.4 }); audio.engine(0, false, false); }
    } else if (f.phase === 'rest') {   // the clamps let go and it lifts off its stand
      if (!f.lit && f.t > F.fade) { f.lit = true; audio.rockHit(1); xrInput.pulse('right', 0.5, 90); xrInput.pulse('left', 0.5, 90); desktopInput.rumble(0.5, 0.3, 120); }
      f.lift = F.lift * ease((f.t - F.fade) / (F.rest - F.fade)); audio.engine(F.hum[0] * ease(f.t / F.rest), false, false); pose();
      if (f.t > F.rest) { f.phase = 'run'; f.t = 0; xrInput.pulse('right', 0.6, 400); xrInput.pulse('left', 0.6, 400); desktopInput.rumble(0.5, 0.5, 400); }
    } else if (f.phase === 'run' || f.phase === 'flash') {
      if (f.phase === 'run' || f.v) { f.v = Math.min(F.top, f.v + F.accel * ease((f.v ? f.run += dt : 0) / F.soft + 0.15) * dt); f.z -= f.v * dt; pose(); }
      audio.engine(F.hum[0] + (F.hum[1] - F.hum[0]) * f.v / F.top, false, false);   // (a hum, no boost)
      if (f.phase === 'run' && f.z < R.mouth + f.clear) flash();
      else if (f.phase === 'flash' && f.t > F.flash) { const go = f.go; flying = null; audio.hangar(false); ship.position.set(0, 0, 0); settle(); go(true); return; }
    }
  }

  // ---- trying a cockpit on (run/garage.js): you sit in that ship, over the start of the runway, with the menus beyond its glass. null: back to your chair ----
  function tryOn(cls) {
    if (!docked || trying === cls) return !!trying;
    trying = cls;
    if (!cls) { ctx.classes.show(CONFIG.classes.default); ship.position.set(0, 0, 0); for (const s of model.ships) s.root.visible = true; sit(place); return false; }
    sit(null); hangAt(D.tryOn); drain(ctx.classes.build(cls)); ctx.classes.show(cls);
    for (const s of model.ships) s.root.visible = s.cls !== cls;
    box.setFromObject(ctx.classes.wreckOf(cls).root); ship.position.set(0, R.floor + F.stand - box.min.y, -F.tail - box.max.z);
    return true;
  }

  const api = {
    scene: own, draw, ships: model ? model.ships : [], tryOn, get trying() { return trying; },
    get docked() { return docked; }, get sitting() { return !!sitting; }, get launching() { return flying ? flying.phase : null; }, get inside() { return !!inside(); },
    get seat() { return on ? place : null; },   // (SETTINGS)
    nextSeat() { if (!on) return; place = D.seats[(D.seats.indexOf(place) + 1) % D.seats.length]; try { localStorage.setItem('vrstar.hangarSeat', place.id); } catch (e) { /* fine */ } if (docked) sit(place); },
    lend(fn) { const was = ship.parent; if (was !== scene) scene.add(ship); try { return fn(); } finally { if (was !== scene) was.add(ship); } },
    launch(me, go) {
      if (!docked || AT_ONCE || !F.enabled || (ctx.duel && ctx.duel.on)) { dock(false); settle(); go(false); return; }
      for (const m of hungPanels()) m.visible = false;
      ctx.game.state = 'loading'; flying = { me, go, phase: 'out', t: 0, v: 0, run: 0, lift: 0, mine: [], held: true };
      fade.go({ alpha: 1, color: 0x000000, seconds: F.fade });
    },
    // Every frame, before the menus: true = nobody else gets this frame.
    update(dt, inVR) {
      if (!on) return false;
      if (!flying) look();
      settle();
      if (!inside()) return false;
      // music next door, until you are on your way out (and not over the clicks of SOUND TIMING)
      const away = flying && ['run', 'flash'].includes(flying.phase); ctx.rhythm.nextDoor(!away && !(ctx.calibrate && ctx.calibrate.isOpen), away ? D.music.leave : 0.5);
      model.update(dt, beatNow(ctx).pulse || 0, !!flying && ['rest', 'run', 'flash'].includes(flying.phase));
      if (flying) { fly(dt); return true; }
      if (!sitting) return false;
      if (!inVR) { sitting = null; P.mesh.visible = false; return false; }
      P.size(true); if (late && !--late) seat.restart();   // (the turned space counts from the next frame on, so the seat is measured after that)
      const now = pressed(ctx.controls); pinched = false;
      if (sitting.done) { sitting.t += dt; if (sitting.t > D.seatPause && !now) { sitting = null; P.mesh.visible = false; } }   // (let go first, or the same press would choose something on the title menu)
      else if (now && !wasPressed) { sitting.done = true; sitting.t = 0; ask(true); face(); late = 3; audio.start(); audio.select(); xrInput.pulse('right', 0.5, 80); xrInput.pulse('left', 0.5, 80); }
      wasPressed = now;
      return !!sitting;
    },
  };
  xr.addEventListener('sessionstart', () => {
    if (api.rescaling()) { if (heading) { heading.base = xr.getReferenceSpace(); xr.setReferenceSpace(heading.base.getOffsetReferenceSpace(heading.at)); } return; }
    heading = null;
    if (!on || !docked || AT_ONCE) return;
    sitting = { done: false, t: 0 }; wasPressed = true; pinched = false; ask(false); P.size(true); P.mesh.visible = true;
    xr.getSession().addEventListener('select', () => { pinched = true; });   // (bare hands: a pinch is a press)
  });
  api.rescaling = () => false;
  ctx.flightDeck = api;
  return api;
}
