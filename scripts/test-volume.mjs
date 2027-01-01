// Harder runs (run/volume.js), the codex (run/codex.js, codexPage.js) and the Backing Vocals drones (weapons/backingDrones.js).
// Needs vite on :5199 and PW_PATH (a module exporting playwright's chromium). node scripts/test-volume.mjs [outdir]
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const out = process.argv[2] || '/tmp/volume'; (await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 960 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).split('\n').slice(0, 4).join(' '))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), J = JSON.stringify;
const until = async (f, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(150); } return false; };
const flying = () => until(() => window.__vrstar.game.state === 'playing' && window.__vrstar.fighters.all.some((f) => f.active && !f.dead));
const landed = () => until(() => !window.__vrstar.run.inMission && window.__vrstar.game.state === 'run');
await p.goto('http://127.0.0.1:5199/?lobby&once'); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(1000);
await ev(() => {
  window.__fresh = (volume = 6, sector = 0) => {
    const { run } = window.__vrstar; run.career.meet(2); run.career.openVolume(volume);   // (scanned: nothing above 7 opens before that, test-oratorio.mjs)
    run.career.setVolume(volume); run.abandon(); run.newRun();
    const d = run.data; d.story = []; d.pending = null; d.muster = false; d.sectorIdx = sector; run.save(); return d;
  };
  window.__fly = (kind, row = 0, id = 'x1') => { const c = window.__vrstar; c.runScreen.show('map'); c.run.startMission({ id, kind, row, next: [] }); };
});
// --- what each volume changes ---
let r = await ev(() => {
  const { run } = window.__vrstar, seen = {};
  for (const v of [6, 7, 8, 9, 10, 11]) {
    const at = (sector) => { window.__fresh(v, sector); return run.specFor('skirmish', 0).level; };
    const levels = [0, 1, 2].map(at); window.__fresh(v, 1);
    const boss = run.specFor('boss', 5), price = run.stockPrice({ id: 'pilot' }); run.visit({ id: 'n', kind: 'trader' });
    const stock = run.data.pending.stock.filter((e) => !e.ship && !['pilot', 'relic:teleporter'].includes(e.id)).length;
    let aces = 0; for (let i = 0; i < 60; i++) if (run.people.acesFor({ id: 'e' + i, kind: 'elite', row: 4 }).length) aces++;
    seen[v] = { levels: levels.join(''), foes: boss.lobby.slots.filter((s) => s.on && s.team === 2).length, last: boss.script.waves.at(-1).at, gun: boss.lobby.slots.some((s) => s.ship === 'canticle'), price, stock, tempo: run.rules.tempo, aces, repair: !run.rules.noRepair };
  }
  return seen;
});
ok(r[6].levels === '123' && r[7].levels === '233' && r[11].levels === '233', 'Volume 7: a level better in the first two sectors only: ' + J(Object.values(r).map((x) => x.levels)));
ok(r[7].stock === 4 && r[8].stock === 3 && Math.abs(r[8].price / r[7].price - 1.2) < 0.03 && r[11].stock === 3, 'Volume 8: 3 upgrades on the shelf, 20% dearer: ' + J([r[7].price, r[8].price]));
ok(r[8].tempo === 1 && r[9].tempo === 1.08 && r[11].tempo === 1.08, 'Volume 9: the songs go 8% faster');
ok(r[10].foes === r[9].foes + 2 && r[10].last === r[9].last + 38 && r[10].gun && !r[9].gun, 'Volume 10: one more boss wave, with a gunboat: ' + J([r[9], r[10]]));
ok(r[10].repair && !r[11].repair && r[10].aces < 60 && r[11].aces === 60, `Volume 11: no free repair, an ace in every elite hunt (${r[10].aces} of 60 before)`);
r = await ev(() => { const { run, CONFIG } = window.__vrstar, d = window.__fresh(6); delete d.volume; run.save(); run.resume(); return { v: run.volume, same: run.sectorDef === CONFIG.run.sectors[0] }; });
ok(r.v === 6 && r.same, 'a run saved before there were volumes is a normal one');
// --- flown: faster music, the boss's last wave, no repair, the codex ---
await ev(() => { window.__fresh(11, 0); window.__vrstar.run.data.hullFrac = 0.5; window.__fly('boss', 5); }); await flying(); await until(() => window.__vrstar.rhythm.started);
r = await ev(() => { const c = window.__vrstar; return { bpm: c.rhythm.track.bpm, spb: c.rhythm.spb, plain: c.rhythm.tracks[4].bpm }; });
ok(r.bpm === Math.round(r.plain * 1.08) && Math.abs(r.spb - 60 / r.bpm) < 1e-6, 'the boss song really plays faster: ' + J(r));
await ev(() => { const c = window.__vrstar; c.player.protect = 999; Object.assign(c.CONFIG.run.bossLaunch, { even: false, every: 1 }); c.objective.state.t = 133; });
const came = await until(() => window.__vrstar.fighters.all.some((f) => f.active && !f.held && !f.dead && f.cls === 'hihat')); ok(came, 'the HI-HAT gunboat is launched after the boss\'s own waves');
await ev(() => { const c = window.__vrstar; for (const f of c.fighters.all.filter((x) => x.active && !x.held && x.team !== c.player.team)) f.hit(1e6, f.position.clone(), { source: c.player }); }); await landed();
r = await ev(() => { const { run } = window.__vrstar; return { out: run.last.outcome, repaired: run.last.repaired, news: run.last.fleet, found: run.codex.found, saved: JSON.parse(localStorage.getItem('vrstar.codex')).beaten }; });
ok(r.out === 'win' && r.repaired <= 0.001, 'a win at Volume 11 repairs nothing: ' + r.repaired);
ok(r.saved['boss:HONKY-TONK'] === 1 && r.saved['syndicate:hihat'] === 1 && r.saved['syndicate:scat'] >= 1 && !r.saved['syndicate:bastion'] && r.news.some((x) => /new in the codex: .*HONKY-TONK/.test(x)), 'the ships and the boss are in the codex: ' + J(r.saved));
// a freighter is known by its faction too
await ev(() => { window.__fresh(6, 0); window.__fly('raid', 2); }); await flying();
await ev(() => { const c = window.__vrstar; for (const f of c.fighters.all.filter((x) => x.active && !x.held && x.cls === 'freighter')) f.hit(1e6, f.position.clone(), { source: c.player }); }); await wait(500);
await ev(() => { const c = window.__vrstar; if (c.run.inMission) c.match.conclude('win'); }); await landed();
ok(await ev(() => window.__vrstar.run.codex.pages[0].entries.find((e) => e.ship === 'freighter').beaten >= 1), 'a freighter counts for its faction');
// --- winning at the Core opens the next volume ---
r = await ev(() => { localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 0, volume: 11, volumeOpen: 'x' })); const { run } = window.__vrstar; run.career.reload(); return [run.career.volume, run.career.volumeOpen]; });
ok(r.join() === '6,6', 'a broken save falls back to Volume 6');
await ev(() => { window.__fresh(6, 3); window.__fly('boss', 3); }); await flying(); await ev(() => window.__vrstar.match.conclude('win')); await landed(); await wait(900);
await p.screenshot({ path: out + '/won.png' });
r = await ev(() => { const { run } = window.__vrstar; return { victory: run.last.victory, louder: run.last.louder, open: run.career.volumeOpen, chosen: run.career.volume, wins: run.best.volumes }; });
ok(r.victory && r.louder === 7 && r.open === 7 && r.chosen === 6 && r.wins[6] === 1, 'a win at the Core opens Volume 7, and counts: ' + J(r));
// --- the Patchbay and the codex page ---
await ev(() => { const c = window.__vrstar; localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 700, volumeOpen: 9, oratorio: 2 })); c.run.career.reload(); c.openPatchbay(); }); await wait(900);
const hold = async (k) => { await p.keyboard.down(k); await wait(350); await p.keyboard.up(k); await wait(250); };   // (this screen reads the keys once a frame)
const sel = () => ev(() => window.__vrstar.patchbay.sel), go = async (id, key) => { for (let i = 0; i < 9 && (await sel()) !== id; i++) await hold(key); return (await sel()) === id; };
ok(await go('volume', 'ArrowRight'), 'the VOLUME button can be reached'); await hold('Enter'); await hold('Enter'); await wait(300); await p.screenshot({ path: out + '/home.png' });
ok((await ev(() => window.__vrstar.run.career.volume)) === 8, 'each press turns it up by one');
await hold('Enter'); await hold('Enter'); ok((await ev(() => window.__vrstar.run.career.volume)) === 6, 'and after the loudest one open it is back at 6');
await hold('ArrowDown'); ok(await go('codex', 'ArrowLeft'), 'the CODEX button too'); await hold('Enter'); await wait(4000); await p.screenshot({ path: out + '/codex.png' });
ok((await ev(() => window.__vrstar.patchbay.page)) === 'codex' && /^tab:/.test(await sel()), 'the codex opens');
await hold('ArrowRight'); await hold('Enter'); await wait(6000); await hold('ArrowDown'); await hold('ArrowDown'); await p.screenshot({ path: out + '/choir.png' });
const rects = await ev(() => window.__vrstar.patchbay.buttons().map((x) => x.rect)); ok(rects.length === 5 + 14 + 1 && rects.every((q) => q.x >= 0 && q.x + q.w <= 1280 && q.y + q.h <= 900), `every card fits on the page (${rects.length} buttons)`);
await go('tab:choir', 'ArrowUp'); await go('tab:music', 'ArrowRight'); await hold('Enter'); await hold('ArrowDown'); await hold('Enter');
const heard = await until(() => { const m = window.__vrstar.rhythm; return m.listening === 3; }, 5000); await wait(1500); await p.screenshot({ path: out + '/music.png' });
ok(heard, 'a song plays in the codex'); await hold('Escape');
r = await ev(() => { const c = window.__vrstar; return { page: c.patchbay.page, playing: c.rhythm.listening, state: c.game.state }; }); ok(r.page === 'home' && r.playing === null && r.state === 'patchbay', 'Esc goes back to the Patchbay and stops it: ' + J(r));
await hold('Enter'); await go('tab:record', 'ArrowLeft'); await hold('Enter'); await wait(400); await p.screenshot({ path: out + '/record.png' });
r = await ev(async () => { const S = await import('/src/run/saves.js'), { run } = window.__vrstar, was = run.codex.found, back = S.readBackup(S.makeBackup()); localStorage.setItem('vrstar.codex', '{"beaten":7}'); run.reload(); const bad = run.codex.pages.length; S.applyBackup(back.data); run.reload(); return { was, bad, now: run.codex.found }; });
ok(r.was > 3 && r.now === r.was && r.bad === 3, 'the backup file holds the codex, and a broken save does no harm: ' + J(r));
// --- Backing Vocals ---
r = await ev(() => { const { run } = window.__vrstar, has = (xp) => { localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp })); run.career.reload(); return run.career.has('item:backing'); }; return [has(999), has(1000)]; });
ok(!r[0] && r[1], 'Backing Vocals comes at Supernova Soloist');
for (const n of [1, 3]) {
  await ev((k) => { const d = window.__fresh(6, 0); d.fleet[0].items = { backing: k }; window.__fly('patrol', 0); }, n); await flying(); await until(() => window.__vrstar.rhythm.started);
  await ev(() => {
    const c = window.__vrstar, foe = c.fighters.all.find((f) => f.active && f.team !== c.player.team); window.__shots = []; window.__hits = 0; window.__foe = foe;
    const real = c.rhythm.slotReady; c.entities.on('hit', (e) => { if (e.target === foe) window.__hits++; });
    c.rhythm.slotReady = (o, s) => { const y = real(o, s); if (y && s.length === 4 && s[0] === 1) { const k = c.rhythm.clock(); window.__shots.push((k.m - k.t0) / k.spb); } return y; };
    c.entities.add({ update() { c.player.protect = 9; if (foe.dead || c.game.state !== 'playing') return; foe.position.copy(c.ship.position).add(c.ship.position.clone().set(0, 0, -200).applyQuaternion(c.ship.quaternion)); foe.velocity.copy(c.flight.state.velocity); foe.defenses.shield = foe.defenses.maxShield; } });   // (it is carried along in front of you, so its speed is yours)
  });
  await wait(12000); await p.screenshot({ path: `${out}/drones${n}.png` });
  r = await ev(() => { const c = window.__vrstar; const v = { n: window.__shots.length, hits: window.__hits, drones: c.backingDrones.mesh.count, shown: c.backingDrones.mesh.visible }; c.match.conclude('win'); return v; }); await landed();
  ok(r.shown && r.drones === n && r.n > 4 && r.hits > 0, `${n} drone${n > 1 ? 's' : ''}: fire on the offbeats without the trigger, and hit: ` + J(r));
}
ok(await ev(() => !window.__vrstar.backingDrones.mesh.visible && window.__vrstar.CONFIG.rhythm.tricks.backing === 0), 'and they are gone after the mission');
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
