// Cargo Escort / Convoy Raid played out on a fast clock: node scripts/eval-cargo-fast.mjs [kind] [tries] [sector]   (PW_PATH; BASE=url)
// BOT=1: a simple scripted pilot flies your ship (chases whoever attacks the freighter, fires on the beat). Without it you are parked,
// untouchable, to see what the AI does alone. AWAY=1: after 20 s you are 2.6 km off. OWN=corvette,...: ships of yours that come along.
// Reports: did the freighter(s) make the gate and when, hull left, who the raiders were after (share of their time), your kills.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const [kind = 'escort', tries = 6, sector = 0] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/404|WebGL/.test(m.text())) errs.push(m.text()); });
await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });   // (no sound: the beat then runs on the page clock, which this script drives)
await p.goto(process.env.BASE || 'http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.removeItem('vrstar.run')); await p.reload(); await p.waitForTimeout(3000);
const all = [];
for (let k = 0; k < +tries; k++) {
  const r = await p.evaluate(async ({ kind, sector, bot, own, scale, away }) => {
    const c = window.__vrstar, S = window.__fast = window.__fast || { t: 100 };
    if (!S.on) { S.on = true; performance.now = () => S.t * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false; S.hit = c.player.hit; }   // (obstacle checks on this thread: the worker cannot keep up with a fast clock)
    c.player.hit = bot ? S.hit : () => {};
    c.run.newRun(); c.run.data.sectorIdx = sector;
    if (scale) c.CONFIG.run.missions.escort.scaleBySector = [scale];
    for (const s of own) c.run.addShip(s);
    c.run.startMission({ id: 't', kind, row: 2 });
    const o = c.objective.state, V3 = c.ship.position.constructor, Q = c.ship.quaternion.constructor, ctl = c.controls, fl = c.flight;
    const v = new V3(), aim = new V3(), q = new Q(), dt = 1 / 45; let lastK = -1, n = 0, onWard = 0, onYou = 0, t = 0, bomb = 0, bombOn = 0; const start = c.ship.position.clone();
    const fly = () => {
      ctl.fire = false; ctl.pitch = ctl.yaw = ctl.roll = 0; ctl.throttle = 0.75; ctl.boost = false; ctl.driftToggle = ctl.targetNext = false;
      if (c.player.dead) return;
      const foes = c.ships.filter((s) => s !== c.player && !s.dead && s.team !== c.player.team && (kind !== 'raid' || s.cls === 'freighter'));
      const score = (s) => s.position.distanceTo(c.ship.position) * (s.target === o.ward ? 0.5 : 1) * (s === S.tgt ? 0.7 : 1);
      const tg = S.tgt = foes.sort((x, y) => score(x) - score(y))[0];
      if (!tg) return;
      const d = tg.position.distanceTo(c.ship.position);
      aim.copy(tg.position).addScaledVector(v.copy(tg.velocity).sub(fl.state.velocity), d / 850);
      v.copy(aim).sub(c.ship.position).applyQuaternion(q.copy(c.ship.quaternion).invert()).normalize();
      ctl.pitch = Math.max(-1, Math.min(1, Math.atan2(v.y, -v.z) * 3)); ctl.yaw = Math.max(-1, Math.min(1, Math.atan2(v.x, -v.z) * 4));
      ctl.throttle = d > 500 ? 1 : d < 200 ? 0.35 : 0.7; ctl.boost = d > 900;
      const ck = c.rhythm.clock(), k = Math.floor((S.t - ck.t0) / ck.spb);
      if (ck.started && k !== lastK && Math.acos(Math.min(1, -v.z)) * 57.3 < 5 && d < 850) { ctl.fire = true; lastK = k; }
      v.copy(fl.state.velocity).multiplyScalar(2).add(c.ship.position);
      if (c.solids.segmentHit(c.ship.position, v, null) >= 0) { ctl.pitch = 1; ctl.throttle = 0.5; }
    };
    const list = o.frs || [o.ward], wardCls = list.map((f) => f && f.cls).join();
    let done = null;
    while (!c.match.over && t < 260) {
      S.t += dt; t += dt; c.elapsed += dt;
      if (bot) { fly(); if (!c.player.dead) fl.update(dt, ctl); } else c.ship.position.copy(start);
      if (away && t > 20) c.ship.position.copy(o.ward.position).addScaledVector(v.set(0, 0.3, 1), 2500);
      c.match.update(dt); c.entities.update(dt, c);
      if (++n % 45 === 0) for (const f of c.fighters.all) if (f.active && !f.dead && f.team !== c.player.team && f.cls !== 'freighter' && f.target) { if (list.includes(f.target)) onWard++; else if (f.target === c.player) onYou++; const b = c.CONFIG.classes.list[f.cls].bomb; if (b) { bomb++; if (list.includes(f.target)) bombOn++; } }
      if (n % 400 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const res = { over: c.match.over, out: c.match.result && c.match.result.outcome, dead: c.player.dead, t: Math.round(t), wardCls, hull: o.ward && !o.frs ? Math.round(100 * o.ward.defenses.hullFraction) : null, jumped: list.filter((f) => f.jumped || f.jumping > 0).length, onWard, onYou, bomb, bombOn, rh: c.rhythm.started, kills: c.run.mission.kills, own: c.fighters.all.filter((f) => f.runTag).map((f) => f.cls).join() };
    for (let i = 0; i < 1200 && c.run.inMission; i++) { S.t += dt; c.match.update(dt); }
    return res;
  }, { kind, sector: +sector, bot: !!process.env.BOT, own: (process.env.OWN || '').split(',').filter(Boolean), scale: +(process.env.SCALE || 0), away: !!process.env.AWAY });
  all.push(r); if (process.env.V) console.log(JSON.stringify(r));
}
const sum = (f) => all.reduce((a, r) => a + f(r), 0), aims = sum((r) => r.onWard + r.onYou) || 1;
console.log(`${kind} sector ${+sector + 1}${process.env.BOT ? ' BOT' : ' parked'}${process.env.SCALE ? ' scale ' + process.env.SCALE : ''}: won ${all.filter((r) => r.out === 'win').length}/${all.length}, freighters through ${sum((r) => r.jumped)}, hull of those ${all.filter((r) => r.jumped && r.hull !== null).map((r) => r.hull).join('/')}%, ${all.map((r) => r.t).join('/')} s, raiders on the freighter ${Math.round(100 * sum((r) => r.onWard) / aims)}% / on you ${Math.round(100 * sum((r) => r.onYou) / aims)}% (of those two), bomber on it ${Math.round(100 * sum((r) => r.bombOn) / (sum((r) => r.bomb) || 1))}%, your kills ${sum((r) => r.kills)}, you died ${all.filter((r) => r.dead).length}`);
if (errs.length) console.log('ERRORS', errs.slice(0, 4));
await b.close();
