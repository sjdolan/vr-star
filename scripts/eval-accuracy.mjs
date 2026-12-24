// What the mixing deck's ACCURACY fader does: an enemy fighter (and an enemy corvette's turrets) against a wingman, Rhythm mode, for each stop.
// The enemy is put back 350 m behind the wingman every 10 s, or the two can end up circling with no shots at all.
// node scripts/eval-accuracy.mjs [simulated seconds a run] [stops, e.g. -3,0,3] [runs of each]   Needs vite on :5199 and PW_PATH.
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const SECS = +process.argv[2] || 60, STOPS = (process.argv[3] || '-3,0,3').split(',').map(Number), RUNS = +process.argv[4] || 4;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const run = async (at, foe) => {
  const p = await b.newPage({ viewport: { width: 200, height: 120 } });
  await p.addInitScript(() => { let now = 1000, q = []; performance.now = () => now; window.requestAnimationFrame = (f) => q.push(f); window.__step = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(); now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } }; });
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG);
  const r = await p.evaluate(({ at, foe, secs }) => {
    const c = window.__vrstar, m = c.mix; c.CONFIG.audio.enabled = false; c.renderer.render = () => {}; c.avoid.enabled = false; window.__step(60);
    m.reset('skirmish'); m.set('skirmish', 'accuracy', 3 + at);
    c.lobby().slots.forEach((x, i) => { x.on = i < 3; x.team = i < 2 ? 1 : 2; x.ship = i === 2 ? foe : 'talon'; x.lives = 9; }); c.lobby().ffa = false;
    c.launchMission && dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code: 'Enter' })); window.__step(3);
    const you = c.player, pal = c.ships.find((x) => x !== you && x.team === you.team), en = c.ships.find((x) => x.team !== you.team);
    let hits = 0, dmg = 0; const real = pal.hit; pal.hit = (d, pt, e = {}) => { if (e.source === en) { hits++; dmg += d; } real(d, pt, e); };
    you.dead = true; you.spectator = true;   // (you watch)
    let n = 0;
    window.__step(secs * 60, () => {
      if (n++ % 600 === 0 && !pal.dead && !en.dead) { en.quaternion.copy(pal.quaternion); en.position.set(0, 0, 350).applyQuaternion(pal.quaternion).add(pal.position); }
      pal.lives = en.lives = 9; you.dead = true; you.spectator = true; });
    const s = en.stats, shots = s.shots + (s.turretShots || 0);   // (a corvette's bow guns and turrets)
    return { state: c.game.state, shots: shots || 0, hits, dmg };
  }, { at, foe, secs: SECS });
  await p.close(); return r;
};
const jobs = [], sum = {};
for (const foe of ['talon', 'corvette']) for (const at of STOPS) for (let i = 0; i < RUNS; i++) jobs.push([foe, at]);
await Promise.all([0, 1, 2, 3].map(async () => {   // four at a time
  while (jobs.length) {
    const [foe, at] = jobs.shift(), r = await run(at, foe), k = `${foe} accuracy ${at}`, t = sum[k] || (sum[k] = { shots: 0, hits: 0, dmg: 0, perRun: [] });
    if (r.state !== 'playing') console.log('!!', k, 'ended early:', r.state);
    t.shots += r.shots; t.hits += r.hits; t.dmg += r.dmg; t.perRun.push(`${r.hits}/${r.shots}`);
  }
}));
for (const [k, t] of Object.entries(sum)) console.log(k, `${t.hits}/${t.shots} hit = ${Math.round(100 * t.hits / t.shots)}%, damage a minute ${Math.round(t.dmg / (SECS * RUNS) * 60)}, runs ${t.perRun.join(' ')}`);
await b.close();
