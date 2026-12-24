// Headless AI-vs-AI balance runs with corvettes, in RHYTHM mode: `node scripts/bot-corvette.mjs [seconds] [scenario...]`
// Scenarios (b* = Bass Drop heavy fighter: bt v Talon, bt2 v 2 Talons, bb v Bass Drop, bk v Kestrel, bcv v corvette): cvt (corvette v Talon), cv2t (corvette v 2 Talons), cvcv (corvette v corvette), fleet (corvette+Talon v corvette+Talon)
// Needs a dev server (npx vite --port 5199) and playwright (PW_PATH). Runs about one sim second per real second, one page per scenario in parallel.
const PW = process.env.PW_PATH || 'playwright';
const PWM = await import(PW); const { chromium } = PWM.default || PWM;
const SECS = +process.argv[2] || 120;
const names = process.argv.slice(3).length ? process.argv.slice(3) : ['cvt', 'cv2t', 'cvcv', 'fleet'];
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const SC = {
  cvt: [['foe0', 'A', 'corvette'], ['foe1', 'B', 'talon']],
  cv2t: [['foe0', 'A', 'corvette'], ['foe1', 'B', 'talon'], ['foe2', 'B', 'talon']],
  cvcv: [['foe0', 'A', 'corvette'], ['foe1', 'B', 'corvette']],
  kt: [['foe0', 'A', 'kestrel'], ['foe1', 'B', 'talon']],
  kk: [['foe0', 'A', 'kestrel'], ['foe1', 'B', 'kestrel']],
  kk2: [['foe0', 'A', 'kestrel'], ['foe1', 'A', 'kestrel'], ['foe2', 'B', 'talon']],
  kcv: [['foe0', 'A', 'kestrel'], ['foe1', 'B', 'corvette']],
  bt: [['foe0', 'A', 'bassdrop'], ['foe1', 'B', 'talon']],
  bt2: [['foe0', 'A', 'bassdrop'], ['foe1', 'B', 'talon'], ['foe2', 'B', 'talon']],
  bb: [['foe0', 'A', 'bassdrop'], ['foe1', 'B', 'bassdrop']],
  bk: [['foe0', 'A', 'bassdrop'], ['foe1', 'B', 'kestrel']],
  bcv: [['foe0', 'A', 'bassdrop'], ['foe1', 'B', 'corvette']],
  fleet: [['foe0', 'A', 'corvette'], ['ally', 'A', 'talon'], ['foe1', 'B', 'corvette'], ['foe2', 'B', 'talon']],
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
    { const spb = c.rhythm.spb, T0 = c.elapsed + 0.8, R = c.rhythm.cfg; c.rhythm.aiBeatReady = (ship) => { const x = (c.elapsed - T0) / spb, k = Math.floor(x); if (k < 0 || (x - k) * spb > 0.06 || ship.__rhBeat === k) return false; ship.__rhBeat = k; return Math.random() < R.aiFireChance; }; }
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
    for (let i = 0; i < steps; i++) { c.elapsed += dt; c.match.update(dt); c.entities.update(dt, c); }
    for (const f of ships) {
      const s = f.stats;
      res.ships.push({ who: f.name, lives: f.lives, hull: +f.hull.toFixed(0), shield: +f.shield.toFixed(1), dealt: +(s.dealt || 0).toFixed(0), taken: +s.damageTaken.toFixed(0), shots: s.shots, turretShots: s.turretShots || 0, bombs: s.bombs || 0, crashes: s.crashes, blindFrac: s.vsCorvetteTime ? +((s.blindTime || 0) / s.vsCorvetteTime).toFixed(2) : null });
    }
    for (const f of c.fighters.all) f.configure(null);
    return res;
  }, { spec: SC[name], secs: SECS });
  return { name, ...r, errors: errs.slice(0, 3) };
}
const results = await Promise.all(names.map(run));
for (const r of results) console.log(JSON.stringify(r));
await b.close();
