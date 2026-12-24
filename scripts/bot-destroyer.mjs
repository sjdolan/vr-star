// Headless AI-vs-AI balance runs with the destroyers, in RHYTHM mode: `node scripts/bot-destroyer.mjs [seconds] [scenario...]`
// Scenarios: l2t / b2t (Lance / Bastion v 2 Talons), l3t / b3t (v 3 Talons), lb (Lance v Bastion), lcv (Lance v corvette), fleet5 (full 5v5)
// Needs a dev server (npx vite --port 5199) and playwright (PW_PATH). Runs about one sim second per real second, one page per scenario in parallel.
const PW = process.env.PW_PATH || 'playwright';
const PWM = await import(PW); const { chromium } = PWM.default || PWM;
const SECS = +process.argv[2] || 120;
const names = process.argv.slice(3).length ? process.argv.slice(3) : ['l2t', 'b2t', 'lb', 'fleet5'];
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const SC = {
  l2t: [['foe0', 'A', 'lance'], ['foe1', 'B', 'talon'], ['foe2', 'B', 'talon']],
  b2t: [['foe0', 'A', 'bastion'], ['foe1', 'B', 'talon'], ['foe2', 'B', 'talon']],
  l3t: [['foe0', 'A', 'lance'], ['foe1', 'B', 'talon'], ['foe2', 'B', 'talon'], ['foe3', 'B', 'talon']],
  b3t: [['foe0', 'A', 'bastion'], ['foe1', 'B', 'talon'], ['foe2', 'B', 'talon'], ['foe3', 'B', 'talon']],
  lb: [['foe0', 'A', 'lance'], ['foe1', 'B', 'bastion']],
  lcv: [['foe0', 'A', 'lance'], ['foe1', 'B', 'corvette']],
  fleet5: [['ally', 'A', 'lance'], ['foe0', 'A', 'corvette'], ['foe1', 'A', 'talon'], ['foe2', 'A', 'talon'], ['foe3', 'A', 'kestrel'],
    ['foe4', 'B', 'bastion'], ['foe5', 'B', 'corvette'], ['foe6', 'B', 'talon'], ['foe7', 'B', 'talon']],
};
async function run(name) {
  const p = await b.newPage({ viewport: { width: 480, height: 270 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (/failed|rror/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(5000);
  const r = await p.evaluate(({ spec, secs }) => {
    const c = window.__vrstar;
    c.renderer.setAnimationLoop(null);
    c.game.state = 'playing'; c.rhythm.begin(true);
    // the beat clock must follow SIMULATED time (the sim runs far faster than real time with no rendering)
    { const spb = c.rhythm.spb, T0 = c.elapsed + 0.8, R = c.rhythm.cfg; c.rhythm.aiBeatReady = (ship) => { const x = (c.elapsed - T0) / spb, k = Math.floor(x); if (k < 0 || (x - k) * spb > 0.06 || ship.__rhBeat === k) return false; ship.__rhBeat = k; return Math.random() < R.aiFireChance; };
      c.rhythm.slotReady = (o, slots) => { const x = (c.elapsed - T0) / (spb / 2), k = Math.floor(x); if (k < 0 || (x - k) * (spb / 2) > 0.08 || o.__rhSlot === k || !slots.includes(k % 8)) return false; o.__rhSlot = k; return true; }; }
    for (const f of c.fighters.all) f.configure(null);
    const pick = (k) => k === 'ally' ? c.fighters.ally : c.fighters.foes[+k.slice(3)];
    const ships = spec.map(([k, team, cls]) => { const f = pick(k); f.configure({ team, name: `${team}-${cls}`, cls }); return f; });
    c.ships = [c.player, ...ships];
    c.player.dead = true; c.player.spectator = true;
    const res = { kills: { A: 0, B: 0 }, firstKill: null, ships: [] };
    c.entities.on('enemyDestroyed', (e) => { const t = e.enemy.team === 'A' ? 'B' : 'A'; res.kills[t]++; if (res.firstKill === null) res.firstKill = Math.round(c.elapsed - t0); });
    c.entities.on('allyDestroyed', (e) => { const t = e.enemy.team === 'A' ? 'B' : 'A'; res.kills[t]++; if (res.firstKill === null) res.firstKill = Math.round(c.elapsed - t0); });
    for (const f of ships) f.stats = Object.assign(f.stats, Object.fromEntries(Object.keys(f.stats).map((k) => [k, 0])));
    c.match.start(3); c.player.dead = true; c.player.spectator = true;
    const t0 = c.elapsed, dt = 1 / 60, steps = Math.round(secs / dt);
    const w0 = performance.now();
    res.trace = [];
    // shake meter for big ships: how often the spin flips direction (angular velocity reverses), per minute
    const big = ships.filter((f) => f.cls !== 'talon' && f.cls !== 'kestrel'), Q = c.ship.quaternion.constructor, V = c.ship.position.constructor;
    const prevQ = big.map((f) => f.quaternion.clone()), prevW = big.map(() => new V()), flips = big.map(() => 0), peak = big.map(() => 0), dq = new Q(), w = new V();
    for (let i = 0; i < steps; i++) {
      c.elapsed += dt; c.match.update(dt); c.entities.update(dt, c);
      big.forEach((f, j) => {
        dq.copy(prevQ[j]).invert().premultiply(f.quaternion); if (dq.w < 0) { dq.x = -dq.x; dq.y = -dq.y; dq.z = -dq.z; dq.w = -dq.w; }
        const ang = 2 * Math.acos(Math.min(1, dq.w)), sn = Math.sqrt(Math.max(0, 1 - dq.w * dq.w));
        w.set(0, 0, 0); if (sn > 1e-6 && ang / dt < 1) w.set(dq.x / sn, dq.y / sn, dq.z / sn).multiplyScalar(ang / dt);   // (skip respawn jumps)
        const deg = w.length() * 57.3; if (deg > peak[j]) peak[j] = deg;
        if (w.length() > 0.03 && prevW[j].length() > 0.03 && w.dot(prevW[j]) < 0) flips[j]++;
        prevW[j].copy(w); prevQ[j].copy(f.quaternion);
      });
      if (spec.length === 2 && i % 300 === 0) { const [a, b2] = ships; res.trace.push([Math.round(a.position.distanceTo(b2.position)), Math.round(a.velocity.length()), Math.round(b2.velocity.length()), a.state, b2.state]); }
    }
    res.shake = big.map((f, j) => ({ who: f.name, flipsPerMin: +(flips[j] / (secs / 60)).toFixed(1), peakDegS: Math.round(peak[j]) }));
    res.msPerStep = +((performance.now() - w0) / steps).toFixed(2);
    for (const f of ships) {
      const s = f.stats;
      res.ships.push({ who: f.name, lives: f.lives, hull: +f.hull.toFixed(0), shield: +f.shield.toFixed(1), dealt: +(s.dealt || 0).toFixed(0), taken: +s.damageTaken.toFixed(0), shots: s.shots, turretShots: s.turretShots || 0, crashes: s.crashes, shipCrashes: s.shipCrashes || 0, blindFrac: s.vsCorvetteTime ? +((s.blindTime || 0) / s.vsCorvetteTime).toFixed(2) : null });
    }
    for (const f of c.fighters.all) f.configure(null);
    return res;
  }, { spec: SC[name], secs: SECS });
  return { name, ...r, errors: errs.slice(0, 3) };
}
const results = await Promise.all(names.map(run));
for (const r of results) console.log(JSON.stringify(r));
await b.close();
