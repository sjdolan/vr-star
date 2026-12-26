// One headless Rhythm-mode match, run INSIDE the game page (pass it to page.evaluate). Self-contained: no outside variables.
// A scripted "human-like" player bot flies your ship: it steers bank-and-pull at where the target was `lag` seconds ago, presses
// fire on the beat (with timing noise) when the lead pip is inside the gimbal cone, and dodges rocks and the planet a little.
// The beat clock runs on sim time (performance.now is replaced), so a match runs as fast as the CPU allows.
// Can be called again and again in the same page: listeners are installed once, CONFIG tweaks are put back afterwards.
//   opts = { secs, scen: '1v1' | '2v2' | 'ffa' | 'aivai', seed, skill, cfg: { 'dotted.path': value }, cfgB, trace, brainA, brainB }
//   aivai: two AI pilots duel (you spectate); cfg applies to pilot A only if cfgB is given (A = F[0], B = F[1]).
export function runMatch(opts) {
  const { secs = 120, scen = '1v1', seed = 1, skill = 1, cfg = {}, cfgB = null, trace = false } = opts;
  const c = window.__vrstar, V3 = c.ship.position.constructor, Q = c.ship.quaternion.constructor;
  let s = (seed * 2654435761) >>> 0 || 1;
  Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  if (!window.__sim) {
    // installed once per page
    const H = window.__sim = { simT: 100, res: null, ai: [], lastBy: null, lastAge: 99 };
    performance.now = () => H.simT * 1000;
    c.renderer.setAnimationLoop(null);
    c.entities.on('enemyDestroyed', (e) => { const r = H.res; if (!r) return; const killer = e.killer;
      const kf = r.byShip.get(e.enemy); if (kf) kf.deaths++;
      if (!killer || killer === e.enemy) { r.crashDeaths++; if (kf) kf.crashes++; return; }
      const kk = r.byShip.get(killer); if (kk) kk.kills++;
      if (killer === c.player) r.playerKills++; });
    c.entities.on('playerDestroyed', () => { const r = H.res; if (!r) return; r.playerDeaths++; if (H.lastAge < 0.5 && H.lastBy) { const kk = r.byShip.get(H.lastBy); if (kk) kk.kills++; r.aiKills++; } else r.playerCrashDeaths++; });
    c.entities.on('fire', () => { if (H.res) H.res.playerShots++; });
    const ph = c.player.hit.bind(c.player);
    c.player.hit = (d, pt, ex = {}) => { const r = H.res; if (r && !c.player.dead && c.player.protect <= 0) { if (ex.source) { r.aiDmgToPlayer += d; H.lastBy = ex.source; H.lastAge = 0; const kk = r.byShip.get(ex.source); if (kk) kk.dealt += d; } else H.lastAge = 99; } return ph(d, pt, ex); };
    for (const f of c.fighters.all) { const h = f.hit; f.hit = (d, pt, ex = {}) => { const r = H.res; if (r && !f.dead) { const me = r.byShip.get(f); if (me) me.taken += d; const kk = ex.source && r.byShip.get(ex.source); if (kk) kk.dealt += d; if (ex.source === c.player) r.playerDmgToAi += d; } return h(d, pt, ex); }; }
  }
  const H = window.__sim;
  c.game.state = 'playing'; c.rhythm.begin(true);
  // CONFIG tweaks (after rhythm.begin, which swaps in its own pacing); put back at the end
  const saved = [];
  const setPath = (path, value) => { const ks = path.split('.'), last = ks.pop(); let o = c.CONFIG; for (const k of ks) o = o[k]; saved.push([o, last, o[last]]); o[last] = value; };
  for (const [path, value] of Object.entries(cfg)) setPath(path, value);
  const F = c.fighters.all;
  for (const f of F) f.configure(null);
  let ai = [];
  if (scen === '1v1') { F[0].configure({ team: 'red', name: 'AI0', cls: opts.aiCls || 'talon', pilot: opts.pilotA }); ai = [F[0]]; }
  else if (scen === '2v2') { F[0].configure({ team: 'player', name: 'WING', friendly: true }); F[1].configure({ team: 'red', name: 'AI1', pilot: opts.pilotA }); F[2].configure({ team: 'red', name: 'AI2', pilot: opts.pilotA }); ai = [F[1], F[2]]; }
  else if (scen === 'aivai') { F[0].configure({ team: 'A', name: 'A', pilot: opts.pilotA }); F[1].configure({ team: 'B', name: 'B', pilot: opts.pilotB }); ai = [F[0], F[1]]; }
  else { for (let i = 0; i < 3; i++) F[i].configure({ team: 'T' + i, name: 'AI' + i }); ai = F.slice(0, 3); }
  const active = F.filter((f) => f.active);
  c.ships = [c.player, ...active];
  if (opts.level !== undefined) for (const f of ai) f.level = opts.level;
  for (const f of active) { f.smart = c.CONFIG.ai.smart; for (const k of Object.keys(f.stats)) f.stats[k] = 0; f.setBrain(null); }
  // neural pilots: brainA flies the opposing AI (1v1 / 2v2 / ffa: every AI not on your side; aivai: pilot A), brainB flies aivai pilot B
  if (opts.brainA) { if (scen === 'aivai') F[0].setBrain(opts.brainA); else for (const f of ai) f.setBrain(opts.brainA); }
  if (opts.brainB && scen === 'aivai') F[1].setBrain(opts.brainB);
  // behaviour cloning: record what every Ace pilot sees and decides (every `every`-th frame)
  const samples = [];
  for (const f of active) { f.recorder = null; if (opts.record) { let k = 0; f.recorder = (x, y) => { if (k++ % (opts.every || 6) === 0) samples.push(x.concat(y)); }; } }
  // per-pilot overrides for AI-vs-AI (pilot B flies with cfgB swapped in around its own update)
  const res = H.res = { map: c.map, scen, playerKills: 0, aiKills: 0, crashDeaths: 0, playerDeaths: 0, playerCrashDeaths: 0, aiDmgToPlayer: 0, playerDmgToAi: 0, playerShots: 0, aiHasShotSec: 0, playerHasShotSec: 0, closeSec: 0, tooCloseSec: 0, farSec: 0, byShip: new Map(), trace: [] };
  for (const f of active) res.byShip.set(f, { name: f.name, kills: 0, deaths: 0, crashes: 0, dealt: 0, taken: 0, onSec: 0 });
  res.byShip.set(c.player, { name: 'PLAYER', kills: 0, deaths: 0, crashes: 0, dealt: 0, taken: 0, onSec: 0 });
  const spectate = scen === 'aivai';
  c.match.start(99);
  if (spectate) { c.player.dead = true; c.player.spectator = true; } else c.player.respawn();
  const ctl = c.controls, fl = c.flight, ship = c.ship;
  const v1 = new V3(), v2 = new V3(), loc = new V3(), aimP = new V3(), qi = new Q(), hist = [];
  const LAG = 0.25 / skill, NOISE = 0.045 / skill;
  let nextBeatK = -1, pressOff = 0, pressK = -99;
  const dt = 1 / 60;
  const lead = (from, fromV, tp, tv, out) => { let t = from.distanceTo(tp) / 850; for (let i = 0; i < 3; i++) { out.copy(tp).addScaledVector(v2.copy(tv).sub(fromV), t); t = out.distanceTo(from) / 850; } return t; };
  const offDeg = (from, fwd, to) => { v1.copy(to).sub(from).normalize(); return Math.acos(Math.max(-1, Math.min(1, fwd.dot(v1)))) * 57.2958; };
  function bot() {
    ctl.fire = false; ctl.pitch = ctl.yaw = ctl.roll = 0; ctl.throttle = 0.75; ctl.boost = false; ctl.thrustX = ctl.thrustY = ctl.thrustZ = 0; ctl.driftToggle = false;
    if (c.player.dead) return;
    const t = c.targeting.selected;
    qi.copy(ship.quaternion).invert();
    hist.push({ t: H.simT, p: t ? t.position.clone() : null, v: t ? t.velocity.clone() : null, who: t });
    while (hist.length > 2 && hist[1].t <= H.simT - LAG) hist.shift();
    const h = hist[0];
    if (t && h.who === t && h.p) {
      const dist = t.position.distanceTo(ship.position);
      v1.copy(h.p).addScaledVector(h.v, H.simT - h.t);
      lead(ship.position, fl.state.velocity, v1.clone(), h.v, aimP);
      loc.copy(aimP).sub(ship.position).applyQuaternion(qi).normalize();
      const off = Math.acos(Math.max(-1, Math.min(1, -loc.z)));
      ctl.pitch = Math.max(-1, Math.min(1, Math.atan2(loc.y, -loc.z) * 3));
      ctl.yaw = Math.max(-1, Math.min(1, Math.atan2(loc.x, -loc.z) * 4));
      if (off > 0.35) { ctl.roll = Math.max(-1, Math.min(1, Math.atan2(loc.x, loc.y) * 1.5)); if (loc.y < 0 && Math.abs(loc.x) < 0.3 * Math.abs(loc.y) && loc.z > -0.2) ctl.pitch = 1; }
      ctl.throttle = dist > 500 ? 1 : dist < 180 ? 0.35 : 0.7;
      ctl.boost = dist > 900;
      const ck = c.rhythm.clock();
      if (ck.started) {
        const k = Math.round((H.simT - ck.t0) / ck.spb);
        if (k !== nextBeatK) { nextBeatK = k; pressOff = (Math.random() + Math.random() + Math.random() - 1.5) * 2 * NOISE; }
        if (H.simT >= ck.t0 + k * ck.spb + pressOff && pressK !== k) {
          lead(ship.position, fl.state.velocity, t.position, t.velocity, aimP);
          loc.copy(aimP).sub(ship.position).applyQuaternion(qi).normalize();
          if (Math.acos(Math.max(-1, Math.min(1, -loc.z))) * 57.3 < 9.5 && dist < 950) { ctl.fire = true; pressK = k; }
        }
      }
    }
    v1.copy(fl.state.velocity).multiplyScalar(2.2).add(ship.position);
    if (c.solids && c.solids.segmentHit(ship.position, v1, null) >= 0) { ctl.pitch = 1; ctl.roll = 0; ctl.throttle = 0.5; }
    if (c.planet) {
      const alt = c.planet.altitude(ship.position);
      if (alt < c.planet.entryAlt + 250) { c.planet.up(ship.position, v2); loc.copy(v2).applyQuaternion(qi); ctl.roll = Math.max(-1, Math.min(1, Math.atan2(loc.x, loc.y) * 1.5)); ctl.pitch = loc.y > -0.5 ? 1 : 0.5; }
    }
  }
  // pilot B's numbers (aivai with cfgB): swap them in around B's update
  if (cfgB && spectate) {
    const B = F[1], pairsA = [], pairsB = [];
    const getO = (path) => { const ks = path.split('.'), last = ks.pop(); let o = c.CONFIG; for (const k of ks) o = o[k]; return [o, last]; };
    const keys = new Set([...Object.keys(cfg), ...Object.keys(cfgB)]);
    for (const k of keys) { const [o, last] = getO(k); pairsA.push([o, last, o[last]]); }
    for (const k of keys) { const [o, last] = getO(k); pairsB.push([o, last, k in cfgB ? cfgB[k] : (saved.find((x) => x[0] === o && x[1] === last) || [o, last, o[last]])[2]]); }
    B.pre = () => { for (const [o, k, v] of pairsB) o[k] = v; }; B.post = () => { for (const [o, k, v] of pairsA) o[k] = v; };
  }
  // Stuck loops, measured from outside (the pilot's own detector plays no part): how far an AI has turned, close to its target, since it last
  // had its nose on it. One and a half turns (540 deg) without a shot = one stuck loop; `longest` is in seconds, `over` = seconds beyond one full turn.
  const loops = { count: 0, longest: 0, over: 0, near: 0, state: {} }, lp = new Map();
  function measureLoop(sh, tg, d, off) {
    let L = lp.get(sh); if (!L) lp.set(sh, L = { deg: 0, t: 0, f: new V3(), counted: false });
    const step = L.f.lengthSq() ? Math.acos(Math.max(-1, Math.min(1, L.f.dot(sh.forward)))) * 57.2958 : 0; L.f.copy(sh.forward);
    if (d < 500) loops.near += dt;
    if (d > 500 || off < 12) { L.deg = 0; L.t = 0; L.counted = false; return; }
    L.deg += step; L.t += dt;
    if (L.deg > 360) { loops.over += dt; loops.state[sh.state] = (loops.state[sh.state] || 0) + dt; }
    if (L.deg > 540) { loops.longest = Math.max(loops.longest, L.t); if (!L.counted) { L.counted = true; loops.count++; } }
  }
  const ents = c.entities;
  for (let i = 0; i < secs / dt; i++) {
    H.simT += dt; c.elapsed += dt; H.lastAge += dt;
    if (!spectate) bot(); else { ctl.fire = false; }
    c.match.update(dt);
    if (!spectate) { if (c.match.controlsLocked) fl.update(dt, { ...ctl, pitch: 0, yaw: 0, roll: 0, fire: false }); else if (!c.player.dead) fl.update(dt, ctl); }
    if (c.player.dead) ctl.fire = false;
    ents.update(dt, c);
    // who has a shot (nose within 10 deg of its target, inside 850 m)?
    for (const sh of c.ships) {
      if (sh.dead) continue;
      const tg = sh === c.player ? c.targeting.selected : sh.target;
      if (!tg || tg.dead) continue;
      const d = tg.position.distanceTo(sh.position);
      if (d > 700 && sh !== c.player) res.farSec += dt / Math.max(1, ai.length);
      if (sh !== c.player && ai.includes(sh)) measureLoop(sh, tg, d, offDeg(sh.position, sh.forward, tg.position));
      if (d > 850) continue;
      const fw = sh === c.player ? fl.state.forward : sh.forward;
      if (offDeg(sh.position, fw, tg.position) < 10) { res.byShip.get(sh).onSec += dt; if (sh === c.player) res.playerHasShotSec += dt; else if (tg === c.player) res.aiHasShotSec += dt; }
      if (d < 250 && sh !== c.player) res.closeSec += dt / Math.max(1, ai.length);
      if (d < 250 && sh !== c.player) { const w = dt / Math.max(1, ai.length); res.closeSpdSum = (res.closeSpdSum || 0) + sh.velocity.length() * w; res.closeDriftSec = (res.closeDriftSec || 0) + (sh.drift ? w : 0); res.closeSlowSec = (res.closeSlowSec || 0) + (sh.speed < c.CONFIG.enemy.minSpeed * 1.25 ? w : 0); }
      if (d < 70 && sh !== c.player) res.tooCloseSec += dt / Math.max(1, ai.length);
    }
    if (trace && i % 30 === 0 && ai[0] && !ai[0].dead) {
      const f = ai[0], o = f.target; if (o && !o.dead) { const ofw = o === c.player ? fl.state.forward : o.forward;
        res.trace.push(`${(i * dt).toFixed(1)} ${f.state.padEnd(7)} d${Math.round(o.position.distanceTo(f.position))} aOff${Math.round(offDeg(f.position, f.forward, o.position))} oOff${Math.round(offDeg(o.position, ofw, f.position))} aSpd${Math.round(f.velocity.length())} oSpd${Math.round((o === c.player ? fl.state.velocity : o.velocity).length())} sh${Math.round(f.shield)} hu${Math.round(f.hull)}`); }
    }
  }
  for (let i = saved.length - 1; i >= 0; i--) { const [o, k, v] = saved[i]; o[k] = v; }
  c.rhythm.stop();
  const st = {}; for (const f of ai) for (const [k, v] of Object.entries(f.stats)) st[k] = (st[k] || 0) + v;
  const tt = {}; let tot = 0; for (const [k, v] of Object.entries(st)) if (k.startsWith('t_')) { tt[k.slice(2)] = v; tot += v; }
  for (const k of Object.keys(tt)) tt[k] = Math.round(100 * tt[k] / tot);
  const out = { map: res.map, scen, playerKills: res.playerKills, aiKills: res.aiKills, crashDeaths: res.crashDeaths, playerDeaths: res.playerDeaths, playerCrashDeaths: res.playerCrashDeaths,
    aiDmgToPlayer: Math.round(res.aiDmgToPlayer), playerDmgToAi: Math.round(res.playerDmgToAi), playerShots: res.playerShots, aiHasShotSec: Math.round(res.aiHasShotSec), playerHasShotSec: Math.round(res.playerHasShotSec), closeSec: Math.round(res.closeSec), closeAvgSpd: res.closeSec ? Math.round((res.closeSpdSum||0) / res.closeSec) : 0, closeDriftPct: res.closeSec ? Math.round(100*(res.closeDriftSec||0)/res.closeSec) : 0, closeSlowPct: res.closeSec ? Math.round(100*(res.closeSlowSec||0)/res.closeSec) : 0, tooCloseSec: Math.round(res.tooCloseSec), farSec: Math.round(res.farSec),
    aiStatePct: tt, aiShots: st.shots || 0, aiCrashes: st.crashes || 0, ships: [...res.byShip.values()].map((x) => ({ ...x, dealt: Math.round(x.dealt), taken: Math.round(x.taken), onSec: Math.round(x.onSec) })),
    loops, stats: st, mix: st.mixN ? Object.fromEntries(['lead', 'lag', 'brk', 'ext', 'up'].map((k) => [k, Math.round(100 * st['mix_' + k] / st.mixN) / 100])) : null, brainDrifts: st.brainDrifts || 0, samples, extra: { flips: st.flips, threads: st.threads, covers: st.covers, flees: st.flees, leaves: st.leaves, unstuck: st.unstuck, driftAborts: st.driftAborts }, trace: res.trace };
  H.res = null;
  for (const f of F) { f.configure(null); f.pre = f.post = null; f.setBrain(null); f.recorder = null; }
  c.ships = [c.player];
  return out;
}
