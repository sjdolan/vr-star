// Headless AI-vs-AI duels in the real game (no rendering): `node scripts/bot-duel.mjs [seconds] [rounds]`
// Needs a dev server (npx vite --port 5199) and playwright (PW_PATH=/path/to/playwright/index.mjs).
// Pits the smart pilot against the old one (sides swapped each round), plus smart-vs-smart for behaviour counts.
const PW = process.env.PW_PATH || 'playwright';
const { chromium } = await import(PW);
const SECS = +process.argv[2] || 300, ROUNDS = +process.argv[3] || 2;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); const seen = new Set(); p.on('console', (m) => { const t = m.text(); if (/failed|Error/.test(t) && !seen.has(t.slice(0, 120))) { seen.add(t.slice(0, 120)); errs.push(t.slice(0, 400)); } });
await p.goto(process.env.URL || 'http://localhost:5199/?lobby&once'); await p.waitForTimeout(5000);
if (process.env.STATION) await p.evaluate(() => { window.__STATION = true; });

async function duel(smartA, smartB, secs) {
  return p.evaluate(({ smartA, smartB, secs }) => {
    const c = window.__vrstar;
    c.renderer.setAnimationLoop(null);
    if (c.game) c.game.state = 'playing'; if (!window.__NORHYTHM && c.rhythm) c.rhythm.begin(true);   // Stephen's game is the Rhythm mode: test in it (slower ships)
    const [A, B] = c.fighters.foes;
    for (const f of c.fighters.all) f.configure(null);
    A.configure({ team: 'A', name: 'A' }); B.configure({ team: 'B', name: 'B' });
    A.smart = smartA; B.smart = smartB;
    for (const f of [A, B]) f.stats = Object.assign(f.stats, Object.fromEntries(Object.keys(f.stats).map((k) => [k, 0])));
    c.ships = [c.player, A, B];
    c.player.dead = true; c.player.spectator = true;
    const res = { kills: { A: 0, B: 0 }, crashDeaths: { A: 0, B: 0 }, peakAcc: { A: 0, B: 0 }, meanAcc: { A: 0, B: 0 }, minGap: 1e9 };
    const off1 = c.entities.on('enemyDestroyed', (e) => {
      const v = e.enemy === A ? 'A' : 'B', k = v === 'A' ? 'B' : 'A';
      if (e.killer && e.killer !== e.enemy) res.kills[k]++; else res.crashDeaths[v]++;
    });
    if (window.__STATION) { // fight at the station: park the (spectator) ship 150 m off its centre, facing it, so the fighters appear around it
      const st = c.hulks.hulks[0], V = c.ship.position.constructor;
      c.ship.position.copy(st.center).add(new V(150, 60, 400).applyQuaternion(st.quat));
      const look = st.center.clone().sub(c.ship.position).normalize(), r = new V().crossVectors(look, new V(0, 1, 0)).normalize(), u = new V().crossVectors(r, look);
      c.ship.quaternion.setFromRotationMatrix(new c.ship.matrix.constructor().makeBasis(r, u, look.clone().negate()));
    }
    c.match.start(99); c.player.dead = true; c.player.spectator = true;
    const dt = 1 / 60, steps = Math.round(secs / dt);
    const prev = {}, prevW = {}, samples = { A: [], B: [] };
    const q = new c.ship.quaternion.constructor(), w = new c.ship.position.constructor();
    for (let i = 0; i < steps; i++) {
      c.elapsed += dt;
      c.match.update(dt);
      c.entities.update(dt, c);
      if (c.game.state !== 'playing' && !res.menuAt) res.menuAt = i * dt;
      for (const [n, f] of [['A', A], ['B', B]]) {
        if (f.dead) { prev[n] = null; (res.deadT = res.deadT || { A: 0, B: 0 })[n] += dt; continue; }
        if (prev[n]) {
          q.copy(prev[n]).invert().premultiply(f.quaternion); // rotation this step
          if (q.w < 0) { q.x = -q.x; q.y = -q.y; q.z = -q.z; q.w = -q.w; }
          const ang = 2 * Math.acos(Math.min(1, q.w)); const om = ang / dt; // rad/s
          if (prevW[n] !== undefined) {
            const acc = Math.abs(om - prevW[n]) / dt * 57.2958; // deg/s^2
            if (om < 12) { samples[n].push(acc); }  // ignore respawn teleports
          }
          prevW[n] = om;
        }
        prev[n] = f.quaternion.clone();
      }
    }
    res.end = { Alives: A.lives, Aout: A.out, Blives: B.lives, Bout: B.out, spect: c.player.spectator, pdead: c.player.dead, over: c.match.over, phase: c.match.phase };
    for (const n of ['A', 'B']) { const a = samples[n].sort((x, y) => x - y); res.peakAcc[n] = a[Math.floor(a.length * 0.99)] || 0; res.meanAcc[n] = a.reduce((x, y) => x + y, 0) / Math.max(1, a.length); }
    for (const f of c.fighters.all) f.configure(null);
    const snap = (f) => ({ ...f.stats });
    return { res, A: snap(A), B: snap(B) };
  }, { smartA, smartB, secs });
}

const sum = (o, x) => { for (const k of Object.keys(x)) o[k] = (o[k] || 0) + x[k]; return o; };
const out = { smart_vs_old: { smart: {}, old: {}, smartKills: 0, oldKills: 0, smartCrashDeaths: 0, oldCrashDeaths: 0 }, smart_vs_smart: {} };
for (let r = 0; r < ROUNDS; r++) {
  const flip = r % 2 === 1;
  const d = await duel(!flip, flip, SECS);
  const sm = flip ? 'B' : 'A', ol = flip ? 'A' : 'B';
  console.error(JSON.stringify(d.res));
  out.smart_vs_old.smartKills += d.res.kills[sm]; out.smart_vs_old.oldKills += d.res.kills[ol];
  out.smart_vs_old.smartCrashDeaths += d.res.crashDeaths[sm]; out.smart_vs_old.oldCrashDeaths += d.res.crashDeaths[ol];
  sum(out.smart_vs_old.smart, d[sm]); sum(out.smart_vs_old.old, d[ol]);
  out.smart_vs_old.smartPeakAcc = Math.max(out.smart_vs_old.smartPeakAcc || 0, d.res.peakAcc[sm]);
  out.smart_vs_old.oldPeakAcc = Math.max(out.smart_vs_old.oldPeakAcc || 0, d.res.peakAcc[ol]);
  out.smart_vs_old.smartMeanAcc = (out.smart_vs_old.smartMeanAcc || 0) + d.res.meanAcc[sm] / ROUNDS;
  out.smart_vs_old.oldMeanAcc = (out.smart_vs_old.oldMeanAcc || 0) + d.res.meanAcc[ol] / ROUNDS;
  console.error(`round ${r + 1}/${ROUNDS} done`);
}
if (!process.env.NOSS) { const ss = await duel(true, true, SECS);
out.smart_vs_smart = { kills: ss.res.kills, crashDeaths: ss.res.crashDeaths, A: ss.A, B: ss.B }; }
console.log(JSON.stringify(out, null, 1));
console.error('page errors:', errs.slice(0, 5));
await b.close();
