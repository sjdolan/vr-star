// Ship-to-ship collisions: headless AI-vs-AI runs in RHYTHM mode, counting ship-on-ship contacts.
// `node scripts/test-shipcrash.mjs [seconds] [config...]`  configs: off (ships pass through, no avoidance: the old game),
// solid (collisions on, no avoidance), full (collisions + AI ship avoidance). Default: all three, every scenario.
// Restart vite after editing config.js (an edited module gets a ?t= URL, so this script would set a different copy).
// Needs a dev server (npx vite --port 5199) and playwright (PW_PATH).
const PW = process.env.PW_PATH || 'playwright';
const pw = await import(PW); const chromium = pw.chromium || pw.default.chromium;
const SECS = +process.argv[2] || 120;
const configs = process.argv.slice(3).length ? process.argv.slice(3) : ['off', 'solid', 'full'];
const SCEN = (process.env.SCEN || 'fleet,ffa,cvbrawl').split(',');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const SC = {
  fleet: [['corvette', 'A'], ['talon', 'A'], ['talon', 'A'], ['kestrel', 'A'], ['corvette', 'B'], ['talon', 'B'], ['talon', 'B']],
  ffa: [['talon', 'A'], ['talon', 'B'], ['kestrel', 'C'], ['talon', 'D'], ['kestrel', 'E'], ['talon', 'F'], ['corvette', 'G']],
  cvbrawl: [['corvette', 'A'], ['talon', 'B'], ['talon', 'B'], ['kestrel', 'B']],
};
async function run(cfg, scen) {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(5000);
  const r = await p.evaluate(async ({ spec, secs, cfg }) => {
    const c = window.__vrstar;
    const { CONFIG } = await import('/src/config.js');
    const { shipShape, shipContact } = await import('/src/world/shipShapes.js');
    CONFIG.shipCollisions.enabled = cfg !== 'off';
    CONFIG.shipCollisions.avoid.enabled = cfg === 'full';
    c.renderer.setAnimationLoop(null);
    c.game.state = 'playing'; c.rhythm.begin(true);
    { const spb = c.rhythm.spb, T0 = c.elapsed + 0.8, R = c.rhythm.cfg; c.rhythm.aiBeatReady = (ship) => { const x = (c.elapsed - T0) / spb, k = Math.floor(x); if (k < 0 || (x - k) * spb > 0.06 || ship.__rhBeat === k) return false; ship.__rhBeat = k; return Math.random() < R.aiFireChance; }; }
    for (const f of c.fighters.all) f.configure(null);
    const ships = spec.map(([cls, team], i) => { const f = c.fighters.all[i]; f.configure({ team, name: `${team}${i}-${cls}`, cls }); return f; });
    c.ships = [c.player, ...ships];
    c.player.dead = true; c.player.spectator = true;
    const res = { kills: 0, contacts: 0, hardContacts: 0, closingSum: 0, byPair: {}, ships: [] };
    c.entities.on('enemyDestroyed', () => res.kills++); c.entities.on('allyDestroyed', () => res.kills++);
    c.match.start(999); c.player.dead = true; c.player.spectator = true;
    for (const f of ships) for (const k of Object.keys(f.stats)) f.stats[k] = 0;
    // contact detector (same shapes) so the pass-through baseline can be counted too: a contact = a pair that starts touching
    const touching = new Set(), out = { depth: 0, normal: { copy() { return this; }, negate() { return this; } }, point: { copy() { return this; }, addScaledVector() { return this; } } };
    const THREE = (await import('/node_modules/.vite/deps/three.js'));
    const o2 = { depth: 0, normal: new THREE.Vector3(), point: new THREE.Vector3() };
    const dt = 1 / 60, steps = Math.round(secs / dt);
    for (let i = 0; i < steps; i++) {
      c.elapsed += dt; c.match.update(dt);
      const pre = ships.map((f) => f.velocity.clone());
      c.entities.update(dt, c);
      for (let a = 0; a < ships.length; a++) for (let bb = a + 1; bb < ships.length; bb++) {
        const A = ships[a], B = ships[bb], key = a * 10 + bb;
        if (A.dead || B.dead) { touching.delete(key); continue; }
        // in 'off' mode test the current poses; in the solid modes the collider has just pushed them apart, so test with a 0.6 m skin
        const SA = shipShape(A.cls), SB = shipShape(B.cls);
        const pad = cfg === 'off' ? 0 : 0.6;
        const sa = pad ? { ...SA, probes: SA.probes.map(([x, y, z, r]) => [x, y, z, r + pad]) } : SA;
        const hit = shipContact({ pos: A.position, quat: A.quaternion, shape: sa }, { pos: B.position, quat: B.quaternion, shape: SB }, o2);
        if (hit && !touching.has(key)) {
          touching.add(key); res.contacts++;
          const closing = pre[a].clone().sub(pre[bb]).length();
          res.closingSum += closing; if (closing > 60) res.hardContacts++;
          const pk = [A.cls, B.cls].sort().join('-'); res.byPair[pk] = (res.byPair[pk] || 0) + 1;
        } else if (!hit) touching.delete(key);
      }
    }
    for (const f of ships) {
      const s = f.stats;
      res.ships.push({ who: f.name, lives: f.lives, dealt: +(s.dealt || 0).toFixed(0), rockCrashes: s.crashes, shipCrashes: s.shipCrashes || 0, shipDmg: +(s.shipCrashDamage || 0).toFixed(1) });
    }
    res.avgClosing = res.contacts ? Math.round(res.closingSum / res.contacts) : 0; delete res.closingSum;
    res.rockCrashes = res.ships.reduce((a, s) => a + s.rockCrashes, 0);
    res.shipDmg = +res.ships.reduce((a, s) => a + s.shipDmg, 0).toFixed(1);
    res.dealt = res.ships.reduce((a, s) => a + s.dealt, 0);
    for (const f of c.fighters.all) f.configure(null);
    return res;
  }, { spec: SC[scen], secs: SECS, cfg });
  await p.close();
  return { cfg, scen, ...r, errors: errs.slice(0, 3) };
}
const jobs = []; for (const cfg of configs) for (const s of SCEN) jobs.push(run(cfg, s));
const results = await Promise.all(jobs);
for (const r of results) { const { ships, ...rest } = r; console.log(JSON.stringify(rest)); if (process.env.V) for (const s of ships) console.log('   ', JSON.stringify(s)); }
await b.close();
