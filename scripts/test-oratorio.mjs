// The end of the campaign: the Oratorio jumps in after the last boss (src/run/oratorio.js): escape, scan, and every way of not getting out.
// node scripts/test-oratorio.mjs [escape scan shot shotAlone quit eject early locks shotScanned relief told unscanned oratorio1 oratorio2 single places]   (needs vite on :5199 or PORT, and PW_PATH; SHOTS = a folder for pictures)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS, want = process.argv.slice(2), part = (x) => !want.length || want.includes(x);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: out ? { width: 960, height: 540 } : { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (out) await p.screenshot({ path: `${out}/oratorio-${n}.png` }); };
const until = async (f, ms = 90000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(50); } return false; };
await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/?lobby`); await ev(() => localStorage.clear()); await p.reload(); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(1500);
await ev(() => { window.__radio = []; window.__horns = 0; window.__vrstar.entities.on('foghorn', () => window.__horns++); window.__vrstar.entities.on('radio', (e) => window.__radio.push(e.speaker + ': ' + e.text)); });
// the last boss of a campaign, with the career as it would be; `win` = both bosses go down
async function finale({ met = 0, volume = 6, open = volume, mate = true, more = 0, standing = null } = {}) {
  await ev(({ met, volume, open, mate, more, standing }) => {
    const c = window.__vrstar, k = c.run.career; c.run.abandon(); localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 0, starter: 'talon', volume, volumeOpen: open, oratorio: met })); k.reload();
    c.run.newRun(); const d = c.run.data; Object.assign(d, { story: [], pending: null, muster: false, sectorIdx: 3 }); window.__radio.length = 0; if (standing) Object.assign(d.standing, standing);
    if (mate) c.run.addWingman({ name: 'TESTER', ship: 'talon', pilot: 'ace' }); for (let i = 0; i < more; i++) c.run.addWingman({ name: 'MATE' + i, ship: 'talon', pilot: 'ace' });
    c.CONFIG.run.bossHail.on = false; c.runScreen.show('map'); c.run.flyMission({ id: 'last', kind: 'boss', row: 3, col: 0, next: [] });
  }, { met, volume, open, mate, more, standing });
  await until(() => window.__vrstar.game.state === 'playing' && !window.__vrstar.loading.busy && !window.__vrstar.arrival.active); await wait(300);
  await ev(() => { const c = window.__vrstar; window.__safe = setInterval(() => { if (!window.__mortal && c.player && !c.player.dead) c.player.protect = 9; }, 50); window.__mortal = false; });
}
const beat = () => ev(() => { const c = window.__vrstar; for (const f of c.objective.state.bosses) { f.lives = 1; c.objective.state.bosses.forEach((x) => { x.defenses.floor = 0; x.defenses.shield = 0; x.hit(99999, x.position.clone()); }); } });
const arrived = () => until(() => window.__vrstar.oratorio.here);
const results = () => until(() => window.__vrstar.game.state === 'run', 90000);
const after = () => ev(() => { const c = window.__vrstar; clearInterval(window.__safe); clearInterval(window.__fly); return { out: c.run.last && c.run.last.outcome, victory: c.run.last && c.run.last.victory, story: c.run.last && c.run.last.story, encore: c.run.last && c.run.last.encore, met: c.run.career.oratorio, louder: c.run.last.louder, locked: c.run.last.locked, open: c.run.career.volumeOpen, xp: c.run.last.xp.parts.map((x) => x[0]).join(), left: !!c.oratorio.hull, providers: c.solids.providers.length, sealed: c.battle.parts.sealed }; });
// fly to a spot that moves: 'gate', or 'hull' (400 m off the side of the carrier)
const fly = (to) => ev((to) => { const c = window.__vrstar; clearInterval(window.__fly); window.__fly = setInterval(() => {
  const O = c.oratorio; if (!O.on || c.game.state !== 'playing') { clearInterval(window.__fly); return; }
  const goal = to === 'gate' ? c.departure.gate.position : O.approach(c.departure.gate.position), d = goal.distanceTo(c.ship.position);
  c.ship.quaternion.setFromRotationMatrix(c.ship.matrix.clone().lookAt(c.ship.position, goal, c.ship.up)); c.controls.throttle = to === 'hull' && d < 200 ? 0.1 : 1; }, 30); }, to);
const look = () => ev(() => { const c = window.__vrstar; c.ship.quaternion.setFromRotationMatrix(c.ship.matrix.clone().lookAt(c.ship.position, c.oratorio.hull.center, c.ship.up)); });

if (part('escape')) {
  console.log('--- the first time: escape');
  await finale(); ok(await ev(() => window.__vrstar.oratorio.due() && !window.__vrstar.oratorio.on), 'built while the mission loads, out of sight'); await beat();
  ok(await until(() => window.__vrstar.oratorio.on, 15000), 'the Precentor and his flagship are down: it is on its way');
  ok(await ev(() => !window.__vrstar.departure.gate.visible), 'no gate yet'); ok(await arrived(), 'it has jumped in');
  const s = await ev(() => { const c = window.__vrstar, h = c.oratorio.hull, P = c.ship.position, n = c.ship.position.clone().set(0, 0, -1).applyQuaternion(c.ship.quaternion), size = h.around.getSize(P.clone()); return { away: Math.round(h.around.distanceToPoint(P.clone().sub(h.center).applyQuaternion(h.invQuat))), off: Math.round(h.center.clone().sub(P).angleTo(n) * 57.3), size: size.toArray().map(Math.round), box: [h.around.min.toArray().map(Math.round), h.around.max.toArray().map(Math.round)] }; });
  ok(s.away > 1200 && s.away < 4500, 'a few km away ' + JSON.stringify(s)); await look(); await wait(500); await shot('1-here');
  ok(await until(() => window.__vrstar.departure.foes().length >= 2, 20000), 'fighters come out of its bays: ' + await ev(() => window.__vrstar.departure.foes().map((f) => f.name + ' ' + Math.round(f.position.distanceTo(window.__vrstar.oratorio.hull.center)) + ' m from its middle').join(', ')));
  ok(await until(() => window.__radio.some((x) => /carrier/.test(x)), 15000), 'and you are told: ' + await ev(() => window.__radio.join(' | ')));
  const hurt = await ev(() => { const c = window.__vrstar, t = c.battle.parts.list, was = t.map((x) => x.health).join(); t.forEach((x) => x.hit(999, x.position, { source: c.player })); return was === t.map((x) => x.health).join() && !c.targets.some((x) => t.includes(x)); });
  ok(hurt, 'nothing on it can be hit or locked on to');
  ok(await until(() => window.__vrstar.departure.gate.visible, 20000), 'the gate opens'); await wait(1500); await look(); await wait(200); await shot('2-gate');
  ok(await ev(() => window.__vrstar.departure.foes().length <= window.__vrstar.CONFIG.run.oratorio.launch.most), 'never too many enemies');
  await fly('gate'); await wait(1500); await shot('3-fly'); ok(await results(), 'through the gate'); const r = await after(); await wait(1500); await shot('4-card');
  ok(r.out === 'win' && r.victory && r.encore.escaped && r.met === 1 && r.open === 7 && r.story.join() === 'core_escape' && /escape/.test(r.xp), 'the run is won ' + JSON.stringify(r)); ok(!r.left && !r.sealed, 'and it is cleared away');
}
if (part('scan')) {
  console.log('--- volume 7: scan it');
  await finale({ met: 1, volume: 7 }); await beat(); await arrived(); ok(await ev(() => window.__vrstar.oratorio.state.chapter === 'scan'), 'this time you can scan it'); const n = await ev(() => window.__vrstar.oratorio.state.scan);
  ok(n === 0, 'nothing yet from afar'); await fly('hull'); ok(await until(() => window.__vrstar.oratorio.state.scan > 4, 120000), 'in range the scan runs'); await look(); await wait(150); await shot('5-scan');
  const held = await ev(async () => { const c = window.__vrstar, P = c.ship.position.clone(); clearInterval(window.__fly); const a = c.oratorio.state.scan; c.ship.position.y += 3000; await new Promise((r) => setTimeout(r, 400)); const b0 = c.oratorio.state.scan; await new Promise((r) => setTimeout(r, 1200)); const b = c.oratorio.state.scan; c.ship.position.copy(P); return [a, b0, b]; });
  ok(held[2] === held[1] && held[2] > 0, 'out of range it pauses, and is not lost ' + held.map((x) => x.toFixed(1)));
  await fly('hull'); ok(await until(() => window.__vrstar.run.mission.encore.scanned, 120000), 'complete'); ok(await ev(() => window.__vrstar.departure.aims().filter((a) => a.label === 'WEAK POINT').length === 3), 'three weak points are marked'); await look(); await wait(300); await shot('6-weak-points');
  await until(() => window.__vrstar.departure.gate.visible, 20000); await fly('gate'); ok(await results(), 'and out'); const r = await after();
  ok(r.out === 'win' && r.encore.scanned && r.encore.escaped && r.met === 2 && r.open === 8 && r.story.join() === 'core_scan' && /scan/.test(r.xp), JSON.stringify(r));
  // a big ship: you can only sit in its turrets, so its autopilot has to do it
  await finale({ met: 2, volume: 7, mate: false }); ok(await ev(() => window.__vrstar.oratorio.chapter() === 'again'), 'once scanned: just get out'); await ev(() => { clearInterval(window.__safe); window.__vrstar.openMenu(null); }); await wait(300);
}
const kill = () => ev(() => { const c = window.__vrstar; window.__mortal = true; clearInterval(window.__safe); c.CONFIG.eject.lastChance = 0; c.player.protect = 0; c.player.hit(99999, c.ship.position); });
for (const mate of [true, false]) if (part(mate ? 'shot' : 'shotAlone')) {
  await finale({ mate }); await beat(); await arrived(); await wait(500); await kill(); ok(await results(), 'shot down on the way out' + (mate ? '' : ', all by yourself')); const r = await after(); ok(r.out === 'win' && r.victory && r.encore.fell && !r.encore.escaped && r.met === 1 && !/escape/.test(r.xp), 'still won, no bonus ' + JSON.stringify(r)); await wait(800); await shot('7-fell');
}
if (part('quit')) {
  await finale(); await beat(); await until(() => window.__vrstar.oratorio.on); await ev(() => window.__vrstar.openMenu(null)); const r = await after(); ok(r.out === 'win' && r.encore.fell, 'you quit: still won ' + JSON.stringify(r)); await wait(300);
}
if (part('eject')) {
  await finale({ mate: false }); await beat(); await arrived(); await ev(() => { window.__mortal = true; window.__vrstar.player.protect = 0; window.__vrstar.eject.go(); }); ok(await results(), 'you ejected'); const r = await after(); ok(r.out === 'win' && r.encore.fell, 'picked up, still won ' + JSON.stringify(r));
}
if (part('early')) {
  await finale({ mate: false }); await kill(); await results(); const r = await after(); ok(r.out === 'lose' && !r.encore, 'shot down before the Precentor is: lost ' + r.out);
}
if (part('locks')) {
  const r = await ev(() => { const k = window.__vrstar.run.career, load = (o) => { localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 0, ...o })); k.reload(); }, now = () => [k.volumeOpen, k.volume].join();
    load({ volume: 8, volumeOpen: 8, oratorio: 1 }); const a = now(), no = k.openVolume(9); k.meet(2); const b = now(); load({ volume: 10, volumeOpen: 10 }); const c = now(); load({ volume: 6, volumeOpen: 7, oratorio: 2 }); return { a, no, b, c, next: k.openVolume(8), d: now() }; });
  ok(r.a === '7,7' && !r.no && r.b === '8,8' && r.c === '7,7' && r.next && r.d === '8,6', 'volume 8 and up wait for the scan, also where they were open already ' + JSON.stringify(r));
}
if (part('shotScanned')) {   // volume 8 was open from before; the scan is done, then you are shot down
  await finale({ met: 1, volume: 7, open: 8 }); await beat(); await arrived(); await ev(() => { window.__vrstar.oratorio.state.scan = 14.9; }); await fly('hull'); await until(() => window.__vrstar.run.mission.encore.scanned, 120000); await kill(); await results(); const r = await after(); await wait(800); await shot('8-opened');
  ok(r.out === 'win' && r.encore.fell && r.met === 2 && r.open === 8 && r.louder === 8, 'scanned, then shot down: volume 8 is open, and it says so ' + JSON.stringify(r));
}
if (part('relief')) {   // no gate before the scan, and help jumps in: who it is depends on your standing
  for (const [standing, who] of [[{ authority: 2, syndicate: 1 }, 'AUTHORITY'], [{ authority: -3, syndicate: 1 }, 'SYNDICATE'], [{ authority: -2, syndicate: -4 }, 'COLLECTIVE']]) {
    await finale({ met: 1, volume: 7, mate: false, standing }); const held = await ev(() => window.__vrstar.fighters.all.filter((f) => f.held && f.held.group === 'relief').length); await beat(); await arrived();
    ok(held === 5 && await until(() => window.__vrstar.oratorio.state.relief, 20000), 'help is ready, and comes'); await wait(2500); if (who === 'AUTHORITY') { await look(); await wait(200); await shot('12-relief'); }
    const r = await ev(() => { const c = window.__vrstar, up = c.ships.filter((s) => s !== c.player && s.team === c.player.team && !s.out && !s.held); return { names: up.map((s) => s.name), far: up.map((s) => Math.round(s.position.distanceTo(c.ship.position))), faction: c.run.mission.spec.relief.faction }; });
    ok(r.names.filter((n) => who === 'COLLECTIVE' || n.includes(who)).length >= 4 && (who !== 'COLLECTIVE' || (r.faction === null && r.names.some((n) => /COLLECTIVE COMMAND/.test(n)))), who + ' ' + JSON.stringify(r));
    await until(() => window.__vrstar.oratorio.state.t > 9.5, 30000); if (who === 'AUTHORITY') await shot('13-words');
    ok((await ev(() => { const n = window.__horns; window.__horns = 0; return n; })) === 1, 'the carrier sounds its foghorn once');
    const words = await ev(() => window.__radio.filter((x) => /\bscan\b/.test(x))); ok(words.length === 2 && /gate opens/.test(words[0]) && /patched up/.test(words[1]), 'first what to do, then who they are: ' + words.join(' | ')); ok(await ev(() => !window.__vrstar.departure.gate.visible && !window.__vrstar.oratorio.gateDue), 'still no gate');
    if (who === 'COLLECTIVE') { await ev(() => { window.__mortal = true; window.__vrstar.openMenu(null); }); const a = await after(); ok(a.out === 'win' && a.open === 7 && a.locked === 8, 'you quit: won, volume 8 stays locked'); } else await ev(() => { clearInterval(window.__safe); window.__vrstar.openMenu(null); }); await wait(300);
  }
}
if (part('told')) {   // beforehand: the scan opens the gate; that help comes is a surprise (Stephen)
  for (const standing of [{ authority: 2, syndicate: 0 }, { authority: -2, syndicate: -2 }]) {
    const r = await ev(async (standing) => { const c = window.__vrstar; c.run.abandon(); localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 0, starter: 'talon', volume: 7, volumeOpen: 7, oratorio: 1 })); c.run.career.reload(); c.run.newRun(); Object.assign(c.run.data, { story: [], pending: null, muster: false, sectorIdx: 3 }); Object.assign(c.run.data.standing, standing); c.runScreen.show('map'); c.runScreen.openCover({ id: 'last', kind: 'boss', row: 3, col: 0, next: [] }, 0); const S = await import('/src/run/story.js'); return { cover: c.runScreen.cover.art.lines, story: S.storyLines('arrive_core', c.run.data) }; }, standing);
    await wait(2500); await shot('14-cover-' + (standing.authority > 0 ? 'authority' : 'patch')); ok(r.cover.some((l) => /gate opens/.test(l)) && ![...r.cover, ...r.story].some((l) => /jump in|not be alone|send help/.test(l)), JSON.stringify(r));
  }
  await ev(() => window.__vrstar.openMenu(null));
}
if (part('unscanned')) {
  await finale({ met: 1, volume: 7 }); await beat(); await arrived(); await wait(1000); await kill(); await results(); const r = await after(); ok(r.out === 'win' && r.met === 1 && r.open === 7 && r.locked === 8 && !r.louder, 'shot down without a scan: won, but volume 8 stays locked ' + JSON.stringify(r)); await wait(800); await shot('9-locked');
}
if (want.includes('odds')) {   // (only when asked for) how often a bot that never shoots gets the scan done: all alone, with HULL (0.5) of its hull left. HELP=0: without the help; N = how many times
  const N = +(process.env.N || 3); let done = 0; const log = [];
  for (let i = 0; i < N; i++) {
    await finale({ met: 1, volume: 7, mate: false, standing: { authority: -2, syndicate: -2 } }); await beat(); await arrived();
    await ev(([help, HULL]) => { const c = window.__vrstar; window.__mortal = true; clearInterval(window.__safe); c.CONFIG.eject.lastChance = 0; c.player.protect = 0; c.player.defenses.hull = c.player.defenses.maxHull * HULL; if (!help) c.oratorio.state.relief = true;
      const hit = c.player.__hit || (c.player.__hit = c.player.hit); window.__by = {}; c.player.hit = function (dmg, at, x = {}) { const d = c.player.defenses, was = d.hull + d.shield, r = hit.call(this, dmg, at, x), s = x.source, who = !s ? 'bump' : s.cls ? 'fighters' : 'turrets'; window.__by[who] = Math.round((window.__by[who] || 0) + was - d.hull - d.shield); return r; };
      const O = c.oratorio, goal = c.ship.position.clone(), F = c.ship.position.clone(); let n = 0; clearInterval(window.__fly);
      window.__fly = setInterval(() => { if (!O.on || c.game.state !== 'playing') { clearInterval(window.__fly); return; } const h = O.hull; goal.copy(O.approach(c.departure.gate.position)); const d = goal.distanceTo(c.ship.position); if (d < 500) goal.add(F.set(0, Math.sin(c.elapsed * 0.9) * 250, Math.sin(c.elapsed * 0.35) * 900).applyQuaternion(h.quat));   // (along the hull, up and down)
        const to = c.ship.quaternion.clone().setFromRotationMatrix(c.ship.matrix.clone().lookAt(c.ship.position, goal, c.ship.up)); c.ship.quaternion.rotateTowards(to, 0.05); c.controls.throttle = 1; c.controls.boost = d > 900; }, 30); }, [process.env.HELP !== '0', +(process.env.HULL || 0.5)]);
    const t0 = Date.now(); let s = {}; while (Date.now() - t0 < 100000) { const q = await ev(() => { const c = window.__vrstar; return c.game.state !== 'playing' || c.player.dead ? { end: true } : { scan: +c.oratorio.state.scan.toFixed(1), t: Math.round(c.oratorio.state.t), hull: +(c.player.defenses.hullFraction).toFixed(2), foes: c.departure.foes().length, mine: c.ships.filter((x) => x.team === c.player.team && !x.out && !x.held).length, done: c.run.mission.encore.scanned, by: { ...window.__by }, full: [c.player.defenses.maxHull, c.player.defenses.maxShield] }; }); if (q.end) break; s = q; if (q.done) break; await wait(200); }
    if (s.done) done++; log.push(s); await ev(() => { clearInterval(window.__fly); if (window.__vrstar.game.state === 'playing') window.__vrstar.openMenu(null); }); await until(() => window.__vrstar.game.state === 'run'); await wait(300);
  }
  console.log(`scan done ${done} of ${N} ${JSON.stringify(log)}`);
}
for (const [kind, ship] of [['oratorio1', 'talon'], ['oratorio2', 'lance']]) if (part(kind)) {
  {
    await ev(({ kind, ship }) => { const c = window.__vrstar; window.__single = null; c.entities.on('singleOver', (e) => { window.__single = e; }); c.run.startSingle({ kind, sector: 0, place: null, upgrades: 1, fleet: [ship, 'talon', null, null, null, null] }, true); }, { kind, ship });
    await until(() => window.__vrstar.game.state === 'playing' && !window.__vrstar.loading.busy); await ev(() => { const c = window.__vrstar; window.__safe = setInterval(() => { c.player.protect = 9; }, 50); });
    ok(await ev(() => window.__vrstar.map === 'core'), kind + ' at the Core'); ok(await arrived(), 'it comes at once');
    if (ship === 'talon') { await until(() => window.__vrstar.departure.gate.visible); await fly('gate'); }
    else { await ev(() => { const c = window.__vrstar; if (!c.seats.gunner) c.seats.go('' + c.turrets.turrets[0].id); }); ok(await until(() => window.__vrstar.run.mission && window.__vrstar.run.mission.encore.scanned, 280000), 'the autopilot takes a destroyer close enough for the scan ' + await ev(() => JSON.stringify([window.__vrstar.oratorio.state.scan, window.__vrstar.oratorio.state.gap])));
      await until(() => window.__vrstar.departure.gate.visible); await ev(() => { const c = window.__vrstar, g = c.departure.gate.position; c.ship.position.sub(g).setLength(350).add(g); }); }   // (a destroyer is slow: put it near the gate)
    ok(await until(() => window.__single, 280000), 'and it ends ' + JSON.stringify(await ev(() => window.__single && [window.__single.outcome, window.__single.detail]))); await ev(() => clearInterval(window.__safe)); await wait(500);
  }
}
if (part('single')) {   // SINGLE MISSION, sector boss: the volume picked there decides what the carrier does, whatever your campaign says
  for (const volume of [7, 6, 9, 10]) {
    await ev((volume) => { const c = window.__vrstar; window.__single = null; window.__career = JSON.stringify(localStorage.getItem('vrstar.career')); c.entities.on('singleOver', (e) => { window.__single = e; }); c.CONFIG.run.bossHail.on = false; c.run.startSingle({ kind: 'boss', sector: 3, volume, place: null, upgrades: 1, fleet: ['talon', 'talon', null, null, null, null] }, true); }, volume);
    await until(() => window.__vrstar.game.state === 'playing' && !window.__vrstar.loading.busy && !window.__vrstar.arrival.active); await wait(300);
    const r = await ev(() => { const c = window.__vrstar; window.__safe = setInterval(() => { c.player.protect = 9; }, 50); return { chapter: c.oratorio.chapter(), tempo: c.run.mission.spec.tempo, wave: c.run.mission.spec.lobby.slots.filter((s) => s.hold === 'encore').length }; });
    ok(r.chapter === { 6: 'escape', 7: 'scan' }[volume] || (volume > 7 && r.chapter === 'again'), `volume ${volume}: ${JSON.stringify(r)}`); ok((r.tempo > 1) === volume >= 9 && (r.wave > 0) === volume >= 10, 'and the changes of that volume');
    if (volume === 7) { await beat(); ok(await arrived(), 'the Precentor falls and the carrier comes'); await fly('hull'); ok(await until(() => window.__vrstar.run.mission.encore.scanned, 120000), 'scanned'); await until(() => window.__vrstar.departure.gate.visible, 20000); await fly('gate');
      ok(await until(() => window.__single, 60000), 'and out: ' + JSON.stringify(await ev(() => window.__single && [window.__single.outcome, window.__single.detail]))); ok(await ev(() => window.__career === JSON.stringify(localStorage.getItem('vrstar.career'))), 'nothing of it is saved'); }
    await ev(() => { clearInterval(window.__safe); clearInterval(window.__fly); if (window.__vrstar.game.state === 'playing') window.__vrstar.openMenu(null); }); await until(() => window.__vrstar.game.state !== 'playing'); await wait(300);
  }
}
if (part('places')) {
  console.log('--- room for it, wherever you are');
  await finale(); const r = await ev(() => {
    const c = window.__vrstar, O = c.oratorio, res = []; const jitter = (k) => (Math.random() - 0.5) * k; O.begin();
    for (let i = 0; i < 60; i++) { c.ship.position.set(jitter(6000), (Math.random() * 1400) - 300, jitter(6000)); const a = Math.random() * 6.28, e = jitter(0.8); c.ship.quaternion.setFromEuler(new c.ship.rotation.constructor(e, a, 0)); const t = performance.now(), at = O.choose(), ms = performance.now() - t, h = O.hull, n = c.ship.position.clone().set(0, 0, -1).applyQuaternion(c.ship.quaternion);
      const v = c.ship.position.clone(); let inside = 0; for (let k = 0; k < 400; k++) { v.set(jitter(900), jitter(700), jitter(2300)).add(at); if (c.solids.blocked(v, 0)) inside++; }
      res.push([Math.round(h.around.distanceToPoint(c.ship.position.clone().sub(at).applyQuaternion(h.invQuat))), Math.round(at.clone().sub(c.ship.position).angleTo(n) * 57.3), inside, ms]); }
    clearInterval(window.__safe); c.openMenu(null); const q = (i, k) => res.map((x) => x[i]).sort((a, b) => a - b)[Math.floor(k * 59)]; return { away: [q(0, 0), q(0, 0.5), q(0, 1)], off: [q(1, 0), q(1, 0.5), q(1, 1)], rocks: q(2, 1), ms: q(3, 1) };
  });
  ok(r.away[0] >= 1300 && r.away[2] < 5000 && r.rocks === 0, 'metres away, degrees off your nose, rocks inside it: ' + JSON.stringify(r));
}
ok(!errs.length, 'no errors ' + errs.slice(0, 4).join(' | ').slice(0, 900));
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
