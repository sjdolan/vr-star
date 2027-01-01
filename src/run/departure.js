// ---------------------------------------------------------------------------
// departure.js - the way out of a won campaign mission: a jump gate opens ahead of you, and you fly through it into hyperspace.
//
//   match.js asks wanted() when the objective of a mission is done, and then open(). true = match.leaving: it calls update(dt) every frame until that says
//   you are through, and only then is the mission won; the results come up inside the tunnel (effects/hyperspace.js). false = it is won there and then,
//   with a fade to black: a second player along, the last boss of the run, or no room for a gate.
//   Until you are through the fight goes on. Enemies who are left fight on, the nearest few go for you, and you can be shot down and lose. Everybody dead? Then a few of them
//   come back and cut you off (CONFIG.hyperspace.gate.chase; they pay nothing). Not in a mission that had no enemies.
//   After the last boss of a campaign the Oratorio jumps in first (oratorio.js): `on` from the start, but the gate only opens once that says so (after the scan, if there is one to do).
//   Your side leaves ONE AT A TIME: first whoever you were protecting, then the ships nearest to the gate. It turns that way and jumps from where it is, while the others go on fighting. The last one
//   waits until you are close to the gate. Nobody leaves while you hang in your ejector seat. From a turret the autopilot takes the ship through.
//   The HUD arrow, the radar mark and the panel come from objectives.js, which asks aim() and lines().
//   ?once (the test scripts) goes without it, unless ?gate is there too.
// Emits: gateOpen { boss }.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;
const SKIP = /[?&]once\b/.test(location.search) && !/[?&]gate\b/.test(location.search);

export function createDeparture(ctx, { scene, ship }) {
  const C = CONFIG.hyperspace, G = C.gate;

  // ---- the gate: a ring of radius 1, scaled to your ship ----
  const gate = new THREE.Group(); gate.name = 'jumpGate'; gate.visible = false; scene.add(gate);
  const clamps = Array.from({ length: 8 }, (_, i) => new THREE.BoxGeometry(0.26, 0.2, 0.3).translate(1.16, 0, 0).rotateZ(i * Math.PI / 4));
  const frame = new THREE.Mesh(mergeGeometries([new THREE.TorusGeometry(1.12, 0.07, 8, 48), ...clamps]), new THREE.MeshStandardMaterial({ color: 0x4a4468, metalness: 0.4, roughness: 0.6 }));
  const glowMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
  const glow = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.035, 8, 48), glowMat); glow.userData.noInk = true;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d'); g.translate(128, 128);
  const shade = g.createRadialGradient(0, 0, 4, 0, 0, 128); shade.addColorStop(0, '#ffffff'); shade.addColorStop(0.25, '#8f86ff'); shade.addColorStop(1, '#241650');
  g.fillStyle = shade; g.fillRect(-128, -128, 256, 256); g.lineCap = 'round';
  for (let i = 0; i < 40; i++) {   // (streaks running to the middle)
    const a = i / 40 * Math.PI * 2, r = 30 + 40 * Math.random(); g.strokeStyle = C.colors[i % C.colors.length]; g.lineWidth = 1.5 + 3 * Math.random();
    g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a + 0.25) * (r + 50), Math.sin(a + 0.25) * (r + 50)); g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, toneMapped: false, fog: false })); pool.userData.noInk = true;
  gate.add(frame, glow, pool);

  let last = false, shut = false, tryT = 0;   // last = the Oratorio's gate (oratorio.js); shut = it has not opened yet
  let on = false, t = 0, radius = 1, boss = false, through = false, next = null, nextT = 0, gapT = 0, turnT = 0, chaseT = 0;
  const was = new THREE.Vector3(), now = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), dir = new THREE.Vector3();
  const base = new THREE.Color(), white = new THREE.Color(0xffffff);

  // ---- where it opens: where the mission wants it (objective.exit), or as straight ahead as there is room, with a clear way to it ----
  const highEnough = (v) => !ctx.planet || ctx.planet.altitude(v) >= ctx.planet.entryAlt + CONFIG.planet.aiMargin;
  function place(size) {
    const from = ship.position, free = (v, r) => !(ctx.solids && ctx.solids.blocked(v, r)), set = ctx.objective && ctx.objective.exit();
    if (set && highEnough(set) && free(set, size.radius * 1.4)) { gate.position.copy(set); gate.lookAt(from); return true; }   // (the mission has a place for it, with cover on the way)
    for (const lane of [true, false]) for (const off of G.offAxis) for (const far of [1, 0.7, 1.3, 0.5]) for (let i = 0; i < (off ? 8 : 1); i++) {
      const a = i * Math.PI / 4;
      dir.set(Math.sin(off * DEG) * Math.cos(a), Math.sin(off * DEG) * Math.sin(a), -Math.cos(off * DEG)).applyQuaternion(ship.quaternion);
      p.copy(from).addScaledVector(dir, size.distance * far);
      if (!highEnough(p) || !free(p, size.radius * 1.4)) continue;
      let clear = true;
      if (lane) for (let d = 60; clear && d < size.distance * far; d += 60) clear = free(q.copy(from).addScaledVector(dir, d), size.lane);
      if (!clear) continue;
      gate.position.copy(p); gate.lookAt(from); return true;
    }
    return false;
  }

  const foes = () => ctx.ships.filter((s) => s !== ctx.player && s.team !== ctx.player.team && !s.dead && !s.out && !s.held && !s.route);   // (route: a freighter, it does not fight)
  const mine = (f) => f.active && !f.dead && !f.held && !f.mount && !f.remote && !f.rescue && !(f.jumping > 0) && f.team === ctx.player.team;
  function close() {
    if (!on) return;
    const E = ctx.seats.proxy.enemy; if (last && E.goto) { E.goto = null; E.gotoMul = 0; E.leaving = E.noRecall = false; }
    on = last = shut = false; gate.visible = false; next = null;
    for (const f of [...ctx.fighters.all, ctx.seats.proxy.enemy]) if (f.goto === gate.position) { f.goto = null; f.gotoMul = 0; f.leaving = f.noRecall = false; }
  }
  ctx.entities.on('menuOpen', close);

  const sizeOf = () => { const cls = CONFIG.classes.list[ctx.shipClass] || {}; return cls.capital ? G.sizes.capital : ctx.shipClass === 'corvette' || cls.base === 'corvette' ? G.sizes.corvette : G.sizes.fighter; };
  // You are in another ship of yours now (the TELEPORTER, or picked up out of your ejector seat): the gate has to be wide enough for it.
  ctx.entities.on('playerReturned', () => { if (on) { radius = Math.max(radius, sizeOf().radius); was.copy(ship.position); } });

  // ---- the nearest few who are left go for you, and not for your wingmen ----
  let afterYou = [], lookT = 0;
  function hunt(dt) {
    if ((lookT -= dt) <= 0) { lookT = 1; const P = ship.position; afterYou = foes().filter((f) => !f.mount && !f.inner).sort((a, b) => a.position.distanceTo(P) - b.position.distanceTo(P)).slice(0, last && ctx.oratorio.hold ? ctx.oratorio.hunters : G.chase.ships); if (last) share(); }
    for (const f of afterYou) { f.guard = null; f.focus = ctx.player; f.focusMul = CONFIG.ai.escort.orderFocusMul; f.noRecall = true; }
  }
  // The Oratorio is here: the others leave you alone. While there is something to scan they take on your side, one each, so that help really is help.
  function share() {
    const ours = ctx.oratorio.hold ? ctx.ships.filter((s) => s !== ctx.player && s.team === ctx.player.team && !s.dead && !s.out && !s.held) : [];
    let i = 0; for (const f of foes()) { if (afterYou.includes(f)) continue; if (ours.length) { if (!ours.includes(f.focus)) f.focus = ours[i % ours.length]; f.guard = null; f.focusMul = CONFIG.ai.escort.orderFocusMul; i++; } else if (f.focus === ctx.player || (f.focus && (f.focus.dead || f.focus.out))) f.focus = null; }
  }
  // ---- your side leaves, one at a time ----
  function sendNext(dt, d) {
    nextT -= dt; gapT -= dt;
    if (next && (next.dead || next.jumping > 0 || next.goto !== gate.position)) next = null;
    if (next) {
      next.noRecall = true;
      turnT += dt; q.set(0, 0, -1).applyQuaternion(next.quaternion);
      if (gapT <= 0 && (q.angleTo(p.copy(gate.position).sub(next.position)) < G.wingAim * DEG || turnT > G.wingTurn)) { next.jumping = CONFIG.freighter.jumpTime; gapT = nextT = G.wingGap; next = null; }
    }
    if (next || nextT > 0) return;
    const list = ctx.fighters.all.filter(mine), ward = ctx.objective && ctx.objective.ward && ctx.objective.ward();
    if (!list.length || (list.length === 1 && list[0] !== ward && d > G.wingGo)) return;
    next = list.includes(ward) ? ward : list.sort((a, b) => a.position.distanceTo(gate.position) - b.position.distanceTo(gate.position))[0];
    next.guard = next.focus = null; next.route = null; next.goto = gate.position; next.gotoMul = 1; next.leaving = next.noRecall = true; turnT = 0;
  }

  const api = {
    gate, foes, close, size: () => sizeOf(),
    get on() { return on; },
    get radius() { return radius; },
    get told() { return t > G.tellAfter; },   // time for the panel's words (the big message has had its moment)
    // does this mission end at a gate at all?
    wanted() {
      const run = ctx.run, m = run && run.inMission && run.mission;
      if (SKIP || !C.enabled || !m || m.two) return false;
      boss = m.node.kind === 'boss';
      if (ctx.oratorio && ctx.oratorio.fought) return false;   // (the showdown is over: nothing left to run from)
      last = !!ctx.oratorio && ctx.oratorio.due();   // (the end of the campaign: the Oratorio first, then the gate)
      return last || !(boss && !run.data.trial && run.data.sectorIdx + 1 >= CONFIG.run.sectors.length);
    },
    open() {
      const size = sizeOf();
      if (last && !shut && !on) { on = shut = true; through = false; t = tryT = 0; afterYou = []; lookT = 0; chaseT = 0; radius = size.radius; ctx.oratorio.begin(); return true; }
      if (!place(size)) return false;
      on = true; shut = false; through = false; t = 0; next = null; nextT = G.wingAfter; gapT = 0; radius = size.radius; base.set(boss ? G.bossColor : G.color);
      gate.scale.setScalar(0.01); gate.visible = true; gate.updateMatrixWorld(true);
      for (const f of ctx.fighters.all) if (f.active && f.team !== ctx.player.team) { f.goto = null; f.gotoMul = 0; }   // (whatever they were fetching: now they are after you)
      chaseT = last || foes().length ? 0 : G.chase.after; afterYou = []; lookT = 0;
      was.copy(ship.position);
      ctx.audio.gateOpen(); ctx.entities.emit('gateOpen', { boss });
      return true;
    },
    // true = you are through
    update(dt) {
      if (!on) return true;
      if (through) return true;
      t += dt;
      if (shut) {
        hunt(dt); const E = ctx.seats.proxy.enemy, scan = ctx.oratorio.here && ctx.oratorio.hold;   // (you are in a turret: the autopilot goes and scans)
        if (scan) Object.assign(E, { goto: ctx.oratorio.approach(gate.position), leaving: false }); else if (E.goto) E.goto = null;
        if (!ctx.oratorio.gateDue || (tryT -= dt) > 0) return false; tryT = 0.5; if (!api.open()) return false;
      }
      Object.assign(ctx.seats.proxy.enemy, { goto: gate.position, leaving: true });
      if (chaseT > 0 && (chaseT -= dt) <= 0 && ctx.objective) ctx.objective.chase(G.chase, gate.position);
      const k = Math.min(1, t / G.openSeconds), beat = ctx.objective ? ctx.objective.pulse() : 0;
      gate.scale.setScalar(radius * Math.max(0.01, k * k * (3 - 2 * k))); pool.rotation.z -= dt * 0.5;
      glowMat.color.copy(base).lerp(white, beat * 0.6);
      const d = ship.position.distanceTo(gate.position);
      hunt(dt); sendNext(dt, d);
      // through the ring, from either side: where did this step cross its plane?
      gate.updateMatrixWorld(true);
      p.copy(was); gate.worldToLocal(p); now.copy(ship.position); gate.worldToLocal(now); was.copy(ship.position);
      if (k >= 1 && p.z * now.z <= 0 && p.z !== now.z) { p.lerp(now, p.z / (p.z - now.z)); if (Math.hypot(p.x, p.y) < 1.1) { through = true; if (last) ctx.oratorio.out(); } }
      return through;
    },
    aim: () => ({ pos: gate.position, label: 'GATE', color: boss ? '#ffd34a' : '#b98cff' }),
    aims: () => [...(last ? ctx.oratorio.aims() : []), ...(shut ? [] : [api.aim()])],   // for the arrows and the radar
    lines() {
      if (last) return ctx.oratorio.lines(shut ? null : gate.position);
      const n = foes().length;
      return [boss ? 'BOSS DOWN' : 'OBJECTIVE DONE', ['FLY THROUGH THE GATE', `${Math.round(ship.position.distanceTo(gate.position) / 20) * 20} m`], ctx.seats.gunner ? `the autopilot takes you there${n ? `  |  ${n} hostile${n === 1 ? '' : 's'}` : ''}` : n ? `${n} hostile${n === 1 ? '' : 's'} left` : 'not over until you are through'];
    },
  };
  ctx.departure = api;
  return api;
}
