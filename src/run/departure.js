// ---------------------------------------------------------------------------
// departure.js - the way out of a won campaign mission: a jump gate opens ahead of you, and you fly through it into hyperspace.
//
//   match.js asks open(result) when a match is decided. true = the match waits in its phase 'gate' and calls update(dt) every frame until that says
//   you are through; then the results come up inside the tunnel (effects/hyperspace.js). false = the old ending, a fade to black: any other result,
//   no ship under you, a second player along, the last boss of the run, or no room for a gate.
//   Meanwhile nothing can hurt you, enemies who are left jump away, and your side flies to the gate with you. From a turret the autopilot takes the ship through.
//   Not through after CONFIG.hyperspace.gate.autoAfter seconds? Then you jump from where you are.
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
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, fog: false })); pool.userData.noInk = true;
  gate.add(frame, glow, pool);

  let on = false, t = 0, radius = 1, boss = false, through = false;
  const was = new THREE.Vector3(), now = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), dir = new THREE.Vector3();
  const base = new THREE.Color(), white = new THREE.Color(0xffffff);

  // ---- where it opens: as straight ahead as there is room, with a clear way to it ----
  const highEnough = (v) => !ctx.planet || ctx.planet.altitude(v) >= ctx.planet.entryAlt + CONFIG.planet.aiMargin;
  function place(size) {
    const from = ship.position, free = (v, r) => !(ctx.solids && ctx.solids.blocked(v, r));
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

  const mine = (f) => f.active && !f.dead && !f.held && !f.mount && f.team === ctx.player.team;
  function close() {
    if (!on) return;
    on = false; gate.visible = false;
    for (const f of [...ctx.fighters.all, ctx.seats.proxy.enemy]) if (f.goto === gate.position) { f.goto = null; f.gotoMul = 0; f.leaving = f.noRecall = false; }
  }
  ctx.entities.on('menuOpen', close);

  const api = {
    gate,
    get on() { return on; },
    get radius() { return radius; },
    get told() { return t > G.tellAfter; },   // time for the panel's words (VICTORY has had its moment)
    // may this AI ship go on flying although the match is over (fighter.js)?
    moves: (f) => on && (f.jumping > 0 || f.goto === gate.position),
    open(result) {
      const P = ctx.player, run = ctx.run, m = run && run.inMission && run.mission;
      if (SKIP || !C.enabled || !m || m.two || result.outcome !== 'win' || P.dead || P.adrift || P.critical > 0) return false;
      boss = m.node.kind === 'boss';
      if (boss && !run.data.trial && run.data.sectorIdx + 1 >= CONFIG.run.sectors.length) return false;   // (the end of the road)
      const cls = CONFIG.classes.list[ctx.shipClass] || {}, size = cls.capital ? G.sizes.capital : ctx.shipClass === 'corvette' || cls.base === 'corvette' ? G.sizes.corvette : G.sizes.fighter;
      if (!place(size)) return false;
      on = true; through = false; t = 0; radius = size.radius; base.set(boss ? G.bossColor : G.color);
      gate.scale.setScalar(0.01); gate.visible = true; gate.updateMatrixWorld(true);
      for (const f of ctx.fighters.all) {
        if (!f.active || f.dead || f.held || f.mount) continue;
        if (mine(f)) { f.guard = f.focus = null; f.route = null; f.goto = gate.position; f.gotoMul = G.wingWait; f.leaving = f.noRecall = true; } else f.jumping = CONFIG.freighter.jumpTime * (1 + Math.random());
      }
      Object.assign(ctx.seats.proxy.enemy, { goto: gate.position, leaving: true });
      was.copy(ship.position);
      ctx.audio.gateOpen(); ctx.entities.emit('gateOpen', { boss });
      return true;
    },
    // true = you are through
    update(dt) {
      if (!on) return true;
      if (through) return true;
      t += dt; ctx.player.protect = 1;
      const k = Math.min(1, t / G.openSeconds), beat = ctx.objective ? ctx.objective.pulse() : 0;
      gate.scale.setScalar(radius * Math.max(0.01, k * k * (3 - 2 * k))); pool.rotation.z -= dt * 0.5;
      glowMat.color.copy(base).lerp(white, beat * 0.6);
      const d = ship.position.distanceTo(gate.position);
      for (const f of ctx.fighters.all) {
        if (f.goto !== gate.position || f.jumping > 0) continue;
        f.gotoMul = d < G.wingGo ? 1 : G.wingWait;
        if (f.position.distanceTo(gate.position) < G.wingJump) f.jumping = CONFIG.freighter.jumpTime;
      }
      // through the ring, from either side: where did this step cross its plane?
      gate.updateMatrixWorld(true);
      p.copy(was); gate.worldToLocal(p); now.copy(ship.position); gate.worldToLocal(now); was.copy(ship.position);
      if (k >= 1 && p.z * now.z <= 0 && p.z !== now.z) { p.lerp(now, p.z / (p.z - now.z)); if (Math.hypot(p.x, p.y) < 1.1) through = true; }
      if (t >= G.autoAfter) through = true;
      return through;
    },
    aim: () => ({ pos: gate.position, label: 'GATE', color: boss ? '#ffd34a' : '#b98cff' }),
    lines() {
      const left = G.autoAfter - t;
      return [boss ? 'SECTOR CLEAR' : 'MISSION COMPLETE', ['FLY THROUGH THE GATE', `${Math.round(ship.position.distanceTo(gate.position) / 20) * 20} m`], left < G.countFrom ? `jumping anyway in ${Math.ceil(left)}` : ctx.seats.gunner ? 'the autopilot takes you there' : 'it takes you to the next mission'];
    },
  };
  ctx.departure = api;
  return api;
}
