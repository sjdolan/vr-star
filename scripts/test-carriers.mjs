// The carriers: picks CARRIER BATTLE in the lobby (PRESET=carriers2: the other two factions), checks what is solid and what is open (tunnel, bays), where the teams
// start, what a view costs, and lets the ten fighters fight on a fast clock to count crashes. Needs vite dev on :5199 and PW_PATH.
//   node scripts/test-carriers.mjs [outdir] [seconds of battle, 0 = none]     BATTLE=1: only the battle (run a few side by side for more minutes)
const PWM = await import(process.env.PW_PATH); const { chromium } = PWM.default || PWM;
const out = process.argv[2] || '/tmp/carriers', SECS = +(process.argv[3] || 120), ONLY = !!process.env.BATTLE, PRESET = process.env.PRESET || 'carriers';
const fs = await import('fs'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) bad++; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.game); await p.waitForTimeout(2500);

// the lobby: the last preset brings its own map, and the next preset puts the old map back
await p.keyboard.press('Digit1'); const before = await p.evaluate(() => window.__vrstar.game.map);
const pick = () => p.evaluate((k) => window.__vrstar.pickPreset(k), PRESET);
await pick(); check(await p.evaluate(() => window.__vrstar.game.map) === 'carriers', 'the preset brings its own map');
await p.keyboard.press('Digit1'); check(await p.evaluate(() => window.__vrstar.game.map) === before, 'the next preset puts the old map back');
await pick(); await p.waitForFunction(() => window.__vrstar.map === 'carriers', null, { timeout: 60000 }); await p.waitForTimeout(500);
await p.screenshot({ path: `${out}/lobby.png` });
for (let i = 0; i < 20 && await p.evaluate(() => window.__vrstar.game.state === 'menu'); i++) { await p.keyboard.press('Space'); await p.waitForTimeout(500); }   // (a slow computer: the lobby may not listen yet)
await p.waitForFunction(() => window.__vrstar.game.state === 'playing', null, { timeout: 60000 }); await p.waitForTimeout(600);
await p.screenshot({ path: `${out}/start.png` });

const r = await p.evaluate(() => { for (const s of (window.__vrstar.battle.sides || [])) window.__vrstar.battle.parts.openUp(s);   // (phase 4)
 
  const c = window.__vrstar, V = c.ship.position.constructor, L = c.carriers.list, res = { ships: c.ships.length, carriers: L.length };
  const w = (i, x, y, z) => new V(x, y, z).applyQuaternion(L[i].quat).add(L[i].center);
  const o = { depth: 0, normal: new V(), damageScale: 1 };
  // a fighter-sized ball flown along a line in a carrier's own space: metres until it touches something, or -1
  const fly = (i, a, d, radius = 14) => { const A = w(i, ...a), B = w(i, ...d), n = Math.ceil(A.distanceTo(B) / 5), q = new V(); for (let k = 0; k <= n; k++) { q.lerpVectors(A, B, k / n); if (c.solids.contact(q, radius, o)) return Math.round(A.distanceTo(q)); } return -1; };
  res.tunnel = [0, 1].map((i) => fly(i, [0, 0, -1200], [0, 0, 1200]));
  res.factions = L.map((h) => h.faction); res.boxes = L.map((h) => h.parts.length);
  res.bay = L.map((h, i) => h.bays.map((b) => fly(i, [b.s * (b.x + 300), b.y, b.z], [b.s * (b.x - b.depth + 30), b.y, b.z])));
  res.back = L.map((h, i) => h.bays.map((b) => fly(i, [b.s * (b.x + 300), b.y, b.z], [0, b.y, b.z])));   // (and they do have a back wall)
  res.wall = [0, 1].map((i) => fly(i, [900, 0, 300], [0, 0, 300])); res.core = [0, 1].map((i) => fly(i, [0, 62, -120], [0, 62, 0], 5));
  res.shot = c.solids.segmentHit(w(0, 0, 400, 300), w(0, 0, 0, 300), null); res.through = c.solids.segmentHit(w(0, 0, 0, -1200), w(0, 0, 0, 1200), null);
  res.alt = Math.round(c.planet.altitude(w(0, 0, -560, 0))); res.entry = c.planet.entryAlt;
  res.teams = L.map((h, i) => c.ships.filter((s) => s.team === 'team' + (i + 1)).map((s) => Math.round(s.position.distanceTo(h.center))));
  const near = []; for (const pr of c.solids.providers) if (pr !== c.carriers.solid) for (const x of pr.list || pr.hulks || []) near.push(x);
  res.others = near.length;
  return res;
});
console.log(JSON.stringify(r));
check(r.ships === 10 && r.carriers === 2, 'ten ships, two carriers');
check(r.tunnel.every((x) => x === -1) && r.through === -1, 'the tunnel is open from bow to stern');
check(r.bay.flat().every((x) => x === -1), 'all three bays are open on both carriers');
check([...r.wall, ...r.core, ...r.back.flat(), r.shot].every((x) => x > 0), 'the hull and the core are solid');
check(r.alt > r.entry + 200, 'the carriers are clear of the clouds');
check(r.teams.every((t) => t.length === 5 && t.every((d) => d < 900)), 'each team starts above its own carrier');

// what a view costs, from a few spots; the ten ships as they are
const views = { start: [0, 380, 0, -0.2, 0], between: [1500, -200, -1000, 0, 1.57], tunnel: [-1650, -230, 60, 0, -1.5], inside: [-60, -285, 0, 0.12, -1.57], bays: [-900, -120, 900, -0.1, -0.7], end: [-2300, 350, 500, -0.2, -0.95], far: [3200, 700, 1300, -0.17, 0.95] };
if (!ONLY) for (const [name, v] of Object.entries(views)) {
  const n = await p.evaluate((v) => { const c = window.__vrstar; c.renderer.setAnimationLoop(null); c.ship.position.set(v[0], v[1], v[2]); c.ship.rotation.set(v[3], v[4], 0, 'YXZ'); c.ship.updateMatrixWorld(true);
    const r = c.renderer; r.info.autoReset = false; r.info.reset(); r.render(c.scene, c.camera); const a = [r.info.render.calls, Math.round(r.info.render.triangles / 1000)];
    c.carriers.list.forEach((h) => { h.mesh.visible = false; }); r.info.reset(); r.render(c.scene, c.camera); const e = [r.info.render.calls, Math.round(r.info.render.triangles / 1000)];
    c.carriers.list.forEach((h) => { h.mesh.visible = true; }); r.info.autoReset = true; r.render(c.scene, c.camera); return { all: a, withoutCarriers: e, jpg: r.domElement.toDataURL('image/jpeg', 0.9) }; }, v);
  fs.writeFileSync(`${out}/${name}.jpg`, Buffer.from(n.jpg.split(',')[1], 'base64'));
  console.log(name.padEnd(8), 'calls, k triangles', JSON.stringify(n.all), 'without the carriers', JSON.stringify(n.withoutCarriers));
}

// ten AI-flown fighters (you watch), on a fast clock
if (SECS) {
  const f = await p.evaluate((secs) => {
    const c = window.__vrstar; let T = 1000; performance.now = () => T * 1000; c.rhythm.begin(true);
    { const spb = c.rhythm.spb, T0 = c.elapsed + 0.8, R = c.rhythm.cfg; c.rhythm.aiBeatReady = (x, chance = R.aiFireChance) => { const y = (c.elapsed - T0) / spb, k = Math.floor(y); if (k < 0 || (y - k) * spb > 0.06 || x.__rhBeat === k) return false; x.__rhBeat = k; return Math.random() < chance; }; }   // (the AI fires on the fast clock's beat)
    c.renderer.setAnimationLoop(null);
    const F = c.fighters.all.filter((x) => x.active); for (const x of F) { for (const k of Object.keys(x.stats)) x.stats[k] = 0; x.lives = 99; x.out = false; }
    c.player.dead = true; c.player.spectator = true;
    const kills = { n: 0 }; for (const e of ['enemyDestroyed', 'allyDestroyed']) c.entities.on(e, () => kills.n++);
    let inHull = 0, inTunnel = 0, flown = 0, t0 = Date.now(); const was = F.map((x) => x.position.clone());
    for (let i = 0; i < secs * 60; i++) { T += 1 / 60; c.elapsed += 1 / 60; c.entities.update(1 / 60, c); if (i % 30 === 0) F.forEach((x, k) => { const d = x.position.distanceTo(was[k]); if (d < 400) flown += d; was[k].copy(x.position); }); if (i % 30 === 0) for (const x of F) if (!x.dead) {
      for (const h of c.carriers.list) { const q = x.position.clone().sub(h.center).applyQuaternion(h.invQuat); if (Math.abs(q.x) < 45 && Math.abs(q.y) < 45 && Math.abs(q.z) < 900) inTunnel += 0.5; } 
      if (c.carriers.solid.blocked(x.position)) inHull += 0.5; } }
    const st = {}; for (const x of F) for (const [k, v] of Object.entries(x.stats)) if (/crash|^hit_|^lane_/.test(k) && v) st[k] = Math.round(((st[k] || 0) + v) * 10) / 10;
    return { pilots: F.length, state: c.game.state, over: c.match.over, metresPerSecond: Math.round(flown / F.length / secs), kills: kills.n, secondsInsideHulls: inHull, secondsInTunnels: inTunnel, st, msPerTick: ((Date.now() - t0) / (secs * 60)).toFixed(2) };
  }, SECS);
  console.log('battle', JSON.stringify(f)); const perMin = (f.st.crashes || 0) / (f.pilots * SECS / 60);
  console.log('crashes per AI-minute', perMin.toFixed(2)); check(f.metresPerSecond > 40, 'the ships really flew'); check(perMin < 0.6, 'the AI mostly keeps off the carriers');
}
// other factions on the same map: the carriers change with them
if (!ONLY) {
  const other = PRESET === 'carriers' ? 'carriers2' : 'carriers';
  const f = await p.evaluate((k) => { const c = window.__vrstar; c.openMenu(); c.pickPreset(k); c.launchMission(); return c.carriers.list.map((h) => h.faction).join(); }, other);
  check(f === (other === 'carriers' ? 'collective,authority' : 'syndicate,choir'), 'other factions bring other carriers: ' + f);
}
check(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
await b.close(); process.exit(bad ? 1 : 0);
