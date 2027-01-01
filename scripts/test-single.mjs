// SINGLE MISSION (src/run/single.js, singleScreen.js): the screen by keys, pad and mouse; every mission launched with a fleet; and the campaign's saves left alone.
//   node scripts/test-single.mjs [screen missions shots]   (needs vite on :5199 and PW_PATH; shots = pictures into SHOTS)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const want = process.argv.slice(2), on = (k) => (want.length ? want.includes(k) : k !== 'shots'), pics = want.includes('shots');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || /threw|failed/i.test(m.text())) errs.push(m.text()); });
await p.addInitScript(() => {   // hand-cranked frames on a clock of our own
  let now = 1000, q = []; performance.now = () => now;
  window.requestAnimationFrame = (f) => q.push(f); window.cancelAnimationFrame = () => {};
  window.__pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }; navigator.getGamepads = () => [window.__pad];
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
});
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a);
const boot = async () => {
  await p.goto('http://127.0.0.1:5199/?once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG);
  await ev((pics) => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; c.avoid.enabled = false; if (!pics) { const r = c.renderer.render.bind(c.renderer); c.renderer.render = (s, cam) => { if (c.renderer.getRenderTarget()) r(s, cam); }; } window.__step(40); }, pics);
  await p.waitForTimeout(300);
};
const look = () => ev(() => { const c = window.__vrstar, S = c.singleScreen; return { state: c.game.state, id: S.sel.id, i: S.sel.i, setup: S.setup, last: S.last, mission: c.run.inMission }; });
const press = async (...codes) => { await ev((codes) => { for (const code of codes) { dispatchEvent(new KeyboardEvent('keydown', { code })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code })); window.__step(3); } }, codes); return look(); };
const saves = () => ev(() => JSON.stringify(Object.keys(localStorage).filter((k) => /^vrstar\./.test(k) && k !== 'vrstar.single').sort().map((k) => [k, localStorage.getItem(k)])));
// where a button is on the window
const click = async (id, i) => {
  const at = await ev(([id, i]) => { const c = window.__vrstar, S = c.singleScreen, r = S.items.find((e) => e.id === id && e.i === i).r, T = S.pointerTarget, v = T.panel.position.clone().set((r.x + r.w / 2) / T.W - 0.5, (0.5 - (r.y + r.h / 2) / T.H) * T.H / T.W, 0); T.panel.updateMatrixWorld(true); T.panel.localToWorld(v).project(c.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, [id, i]);
  await p.mouse.move(...at); await p.mouse.down(); await p.mouse.up(); await ev(() => window.__step(3)); return look();
};

await boot();
// a campaign in progress, with something in every save file
await ev(() => { const c = window.__vrstar; c.run.newRun(); c.run.data.money = 77; c.run.data.standing.syndicate = 2; c.run.addShip('kestrel'); c.run.save(); c.run.people.enrol({ name: 'ECHO', ship: 'talon', pilot: 'ace' }); c.run.reload(); });
const before = await saves();
if (on('screen')) {
  let s = await press('ArrowDown', 'ArrowDown', 'Enter'); ok(s.state === 'single' && s.id === 'kind', 'SINGLE MISSION opens from the title');
  s = await press('Escape'); ok(s.state === 'title', 'Esc goes back');
  s = await press('Enter'); ok(s.state === 'single', '...and in again');
  s = await press('ArrowRight', 'Enter'); ok(s.setup.kind === 'ambush', 'arrows + Enter pick a mission ' + s.setup.kind);
  s = await press('Enter'); ok(s.id === 'launch' && s.state === 'single', 'Enter once more jumps to LAUNCH');
  s = await press('ArrowUp'); ok(s.id === 'ship', 'up: the fleet');
  s = await press('ArrowUp'); ok(['sector', 'volume', 'place', 'upgrades'].includes(s.id), 'up: sector / place / upgrades');
  const reach = await ev(() => { const S = window.__vrstar.singleScreen; const go = (code) => { dispatchEvent(new KeyboardEvent('keydown', { code })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code })); window.__step(3); }; const seen = new Set(); for (let n = 0; n < 14; n++) go('ArrowUp'); for (let r = 0; r < 14; r++) { for (let n = 0; n < 6; n++) go('ArrowLeft'); for (let n = 0; n < 7; n++) { seen.add(S.sel.id + S.sel.i); go('ArrowRight'); } go('ArrowDown'); } return [seen.size, S.items.length]; });
  ok(reach[0] === reach[1], 'every button can be reached with the arrows ' + reach);
  s = await click('kind', 9); ok(s.setup.kind === 'hardpoints', 'mouse: HARDPOINTS');
  s = await click('sector', 0); ok(s.setup.sector === 1, 'mouse: sector 2');
  s = await click('volume', 1); ok(s.setup.volume === 7, 'mouse: volume 7');
  s = await click('place', 2); ok(s.setup.place === 'orbit', 'mouse: a place ' + s.setup.place);
  s = await click('ship', 1); s = await click('ship', 1); s = await click('ship', 3); ok(s.setup.fleet[1] === 'talon' && s.setup.fleet[3] === 'kestrel', 'mouse: wingmen ' + s.setup.fleet);
  s = await click('upgrades', 3); ok(s.setup.upgrades === 1, 'mouse: upgrades');
  await boot(); await press('ArrowDown', 'ArrowDown', 'Enter'); const again = await look(); ok(JSON.stringify(again.setup) === JSON.stringify(s.setup), 'the choices are remembered');
  await ev(() => { const S = window.__vrstar.singleScreen; const hold = (i, v) => { window.__pad.buttons[i].value = v; window.__pad.buttons[i].pressed = !!v; window.__step(3); }; for (const i of [0, 0]) { hold(i, 1); hold(i, 0); } });
  s = await look(); ok(s.state === 'playing' && s.mission, 'pad: A twice launches the picked mission ' + s.state);
  const fly = await ev(() => { const c = window.__vrstar; window.__step(90); return { map: c.game && c.run.mission.spec.map, team: c.ships.filter((x) => x.team === c.player.team).length, items: c.run.data.items }; });
  ok(fly.map === 'orbit' && fly.team === 3 && fly.items.armour === 1, 'the place, the fleet and the upgrades fly ' + JSON.stringify(fly));
  s = await press('Escape'); s = await press('ArrowUp', 'ArrowUp', 'Enter'); ok(s.state === 'single' && s.last.outcome === 'quit' && s.id === 'launch', 'quitting comes back here ' + JSON.stringify([s.state, s.last]));
}
if (on('missions')) {   // (the Oratorio alone wins by itself here: ?once has no gate)
  const kinds = await ev(async () => (await import('/src/run/single.js')).KINDS);
  for (const [i, kind] of kinds.entries()) {
    const sector = i % 4, how = ['win', 'lose', 'fail'][i % 3];
    const r = await ev(([kind, sector, how]) => {
      const c = window.__vrstar; c.run.startSingle({ kind, sector, place: null, upgrades: i3(sector), fleet: ['bassdrop', 'corvette', 'talon', 'lance', null, 'kestrel'] }); function i3(n) { return n % 3; }
      window.__step(200); const m = c.run.mission, out = { state: c.game.state, map: m.spec.map, joined: m.spec.joined.length, label: m.spec.label, foes: m.spec.lobby.slots.filter((x) => x.on && x.team === 2).length };
      if (how === 'lose') { c.CONFIG.eject.lastChance = 0; c.player.defenses.shield = 0; for (let n = 0; n < 5; n++) c.player.hit(9999, c.ship.position.clone(), {}); } else c.match.conclude(how, 'x', 'y');
      for (let n = 0; n < 1500 && c.game.state === 'playing'; n++) window.__step(1);
      return { ...out, after: c.game.state, got: c.singleScreen.last && c.singleScreen.last.outcome, data: c.run.data, held: c.fighters.all.filter((f) => f.mount).length };
    }, [kind, sector, how]);
    ok(r.state === 'playing' && r.after === 'single' && r.got === (/^oratorio/.test(kind) ? 'win' : how) && r.data === null, `${kind} in sector ${sector + 1}: ${JSON.stringify(r)}`);
  }
}
if (on('screen') || on('missions')) {
  ok((await saves()) === before, 'the campaign, ranks, wingmen, codex and storage are as they were');
  const c = await ev(() => { const c = window.__vrstar; c.openMenu(null); c.openRun(); window.__step(5); return [c.game.state, c.run.data.money, c.run.data.fleet.length, !!c.run.data.trial]; }); ok(c[0] === 'run' && c[1] === 77 && c[2] === 2 && !c[3], 'and the campaign carries on ' + JSON.stringify(c));
}
if (pics) {
  const out = process.env.SHOTS || '/tmp/shots', shot = async (n) => { await ev(() => window.__step(12)); await p.screenshot({ path: `${out}/single-${n}.png` }); };
  await shot('title'); await press('ArrowDown', 'ArrowDown'); await shot('title2'); await press('Enter'); await click('kind', 8); await click('sector', 0); for (const i of [1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3]) await click('ship', i); await shot('screen');
  await click('kind', 16); await shot('alone'); await click('kind', 25); await shot('boss'); await click('sector', 0); await click('sector', 0); for (let i = 0; i < 4; i++) await click('volume', 1); await shot('boss-10');
}
ok(!errs.length, 'no page errors ' + [...new Set(errs)].slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok'); await b.close(); process.exit(fails ? 1 : 0);
