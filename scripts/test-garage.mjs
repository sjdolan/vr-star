// SHIP AND PILOT (run/garage.js): which ship you start in, its paint, cockpit and name, and the pilot's suit. Needs vite on :5199, PW_PATH as in test-patchbay.mjs,
// and for the part in VR the emulated Quest at /tmp/iw/iwer.js (test-quest-emu.mjs says how); without it that part is left out.
// node scripts/test-garage.mjs [outdir] [menu | fight | vr]
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const fs = await import('fs');
const out = process.argv[2] || '/tmp/garage', only = process.argv[3]; fs.mkdirSync(out, { recursive: true });
const IW = process.env.IWER || '/tmp/iw/iwer.js';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const errs = []; let p;
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), until = (f, a) => p.waitForFunction(f, a, { timeout: 60000 }).then(() => true, () => false);
async function start(vr, xp) {
  p = await b.newPage({ viewport: vr ? { width: 1000, height: 700 } : { width: 1280, height: 960 } });
  p.on('pageerror', (e) => errs.push(String(e.stack || e).split('\n').slice(0, 4).join(' '))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  if (vr) await p.addInitScript({ content: fs.readFileSync(IW, 'utf8') });
  await p.addInitScript((xp) => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.clear(); localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp })); } }, xp);
  await p.goto('http://127.0.0.1:5199/?once'); await until(() => window.__vrstar && window.__vrstar.garage && window.__vrstar.flightDeck);
}
const frames = (n = 4) => ev((n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);
const key = async (...ks) => { for (const k of ks) { await frames(); await p.keyboard.down(k); await frames(); await p.keyboard.up(k); await frames(); } };
const st = () => ev(() => { const c = window.__vrstar, g = c.garage; return { state: c.game.state, tab: g.tab, sel: g.sel, page: g.page, note: (g.note || {}).text, starter: c.run.career.starter, style: JSON.parse(localStorage.getItem('vrstar.style') || '{}'), labels: g.buttons().map((x) => x.label) }; });
const press = (...ids) => ev((ids) => ids.forEach((id) => window.__vrstar.garage.press(id)), ids), settled = () => until(() => window.__vrstar.garage.ready);
// the colours a model really has: hull, dark parts, and the first corner of its stripes
const paintOf = (where) => ev((where) => {
  const c = window.__vrstar, root = where === 'stage' ? c.garage.stage.children[0].children.find((o) => o.visible) : where.startsWith('parked') ? c.flightDeck.scene.getObjectByName(where) : where === 'wreck' ? c.classes.wreck().root : c.fighters.all.find((f) => f.active && f.name === where).model;
  const r = {}; root.traverse((o) => { const k = o.isMesh && !o.userData.inkOutline && o.material.userData.paint; if (k && !r[k]) r[k] = k === 'neon' ? [...new Set(Array.from({ length: o.geometry.attributes.color.count }, (_, i) => o.material.color.clone().fromBufferAttribute(o.geometry.attributes.color, i).getHexString()))].sort().join() : o.material.color.getHexString(); }); return r;
}, where);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

if (!only || only === 'menu') {
  await start(false, 0);
  await ev(() => window.__vrstar.openPatchbay('ship')); await frames(6); await key('Enter'); await settled();
  let s = await st(); ok(s.state === 'garage' && s.tab === 'talon', 'the Patchbay\'s button opens it, on the ship you start in');
  await key('ArrowLeft', 'Enter'); await key('ArrowLeft'); await key('ArrowLeft', 'Enter'); s = await st(); ok(s.starter === 'talon' && s.tab === 'talon' && /XP/.test(s.note), 'a ship you have not opened yet cannot be chosen: ' + s.note);
  await p.screenshot({ path: out + '/locked.png' });
  await ev(() => { localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 700 })); window.__vrstar.run.career.reload(); });
  await press('tab:kestrel'); s = await st(); ok(s.starter === 'kestrel' && s.tab === 'kestrel', 'with the rank for it: the next run starts in the Arp');
  await press('tab:talon');

  // colours, by keyboard: along the row they go on at once
  const built = await paintOf('stage'), parked = await paintOf('parked:talon');
  await key('ArrowDown', 'ArrowDown'); s = await st(); ok(s.sel === 'hull:factory', 'down from the ships: the name, then the colour it has now');
  await key('ArrowRight', 'ArrowRight'); s = await st(); ok(s.sel === 'hull:crimson' && s.style.ships.talon.hull === 'crimson', 'two to the right: crimson, and saved');
  await press('trim:white', 'lights:ice');
  let now = await paintOf('stage'); ok(now.hull === 'd22f45' && now.dark === 'd4d9e6' && now.neon !== built.neon, 'the model in front of you has them: ' + now.hull + ' ' + now.dark);
  ok((await paintOf('parked:talon')).hull === 'd22f45' && (await paintOf('parked:kestrel')).hull === 'c4ccf2', 'and so has the one parked in the hangar, but not the Arp');
  await press('cockpit:gold'); s = await st(); ok(s.style.ships.talon.cockpit === null && /2500 XP/.test(s.note), 'the gold cockpit still waits for its rank'); await frames(6); await p.screenshot({ path: out + '/ship.png' });

  // its name
  await press('name'); await frames(4); await key('Enter', 'ArrowRight', 'Enter'); await p.keyboard.type('by 7!', { delay: 90 }); await key('Backspace'); await frames(4); await p.screenshot({ path: out + '/name.png' });
  await key('Enter'); s = await st(); ok(s.page === 'main' && s.style.ships.talon.name === 'ABBY' && s.labels.includes('NAME: SF2 ABBY'), 'letters from the board and the keyboard: SF2 ' + s.style.ships.talon.name);
  await press('name', 'kZ', 'del', 'done'); s = await st(); ok(s.style.ships.talon.name === '' && s.labels.includes('NAME: SF2 SAWTOOTH'), 'no name: SF2 SAWTOOTH again');
  await press('name', 'kR', 'kE', 'kX', 'done');

  // inside
  await press('sit'); await wait(400); await settled(); await frames(6);
  let r = await ev(() => { const c = window.__vrstar; return { page: c.garage.page, trying: c.flightDeck.trying, strip: c.garage.strip.visible, main: c.garage.mesh.visible, stage: c.garage.stage.visible }; });
  ok(r.page === 'inside' && r.trying === 'talon' && r.strip && !r.main && !r.stage, 'SIT INSIDE: you are in its cockpit, with the strip ahead: ' + JSON.stringify(r));
  await press('cockpit:teal'); await frames(8); await p.screenshot({ path: out + '/inside.png' });
  await key('Escape'); await wait(400); await settled(); await frames(6); r = await ev(() => { const c = window.__vrstar; return [c.garage.page, c.flightDeck.trying, c.ship.position.length()]; }); ok(r[0] === 'main' && !r[1] && r[2] === 0, 'Esc: back in your chair');

  // the pilot
  await press('tab:pilot', 'body:female', 'cut:sleeves', 'suit:white', 'second:red', 'piping:cyan', 'helmet:red'); await frames(8); await p.screenshot({ path: out + '/pilot.png' });
  r = await ev(() => { const c = window.__vrstar, a = c.body.mesh.geometry.attributes.color, seen = {}; for (let i = 0; i < a.count; i++) { const h = '#' + c.garage.mesh.material.color.clone().fromBufferAttribute(a, i).getHexString(); seen[h] = (seen[h] || 0) + 1; } return { seen, mode: c.body.mode }; });
  ok(r.mode === 'female' && r.seen['#dfe3ee'] && r.seen['#c8324a'] && !r.seen['#3f6fc4'], 'the suit you wear in VR has the same colours');
  s = await st(); ok(s.starter === 'talon', 'the pilot is no ship: you still start in the Sawtooth');
  await key('Escape'); s = await st(); ok(s.state === 'patchbay', 'Esc: the Patchbay'); await p.screenshot({ path: out + '/patchbay.png' });

  // kept
  await p.reload(); await until(() => window.__vrstar && window.__vrstar.garage && window.__vrstar.flightDeck); await wait(500);
  now = await paintOf('parked:talon'); ok(now.hull === 'd22f45' && now.neon !== parked.neon, 'after a reload the parked ship still has its paint');
  // another player has looks of their own; a reset clears them
  r = await ev(() => { const c = window.__vrstar; c.openTitle(); const id = c.profiles.add('BEA'); c.profiles.use(id); const hers = c.garage && localStorage.getItem('vrstar.style'); c.profiles.use(1); return [hers, JSON.parse(localStorage.getItem('vrstar.style')).ships.talon.name]; });
  ok(r[0] === null && r[1] === 'REX', 'a second player starts with ships as built, and yours come back with you');
  await p.close();
}

if (!only || only === 'fight') {   // in the campaign
  await start(false, 700);
  await ev(() => { localStorage.setItem('vrstar.style', JSON.stringify({ v: 1, ships: { talon: { hull: 'crimson', trim: 'white', lights: 'ice', cockpit: 'teal', name: 'REX' }, kestrel: { hull: 'nonsense', name: 7 } }, pilot: {} })); const c = window.__vrstar; c.run.reload(); });
  await ev(() => { const c = window.__vrstar, run = c.run; run.newRun(); const d = run.data; d.story = []; d.pending = null; c.openRun(); c.run.data.fleet.push({ id: 'mine2', ship: 'talon', hull: 1, items: {} }); c.runScreen.show('hangar'); }); await wait(1500); await p.screenshot({ path: out + '/hangar.png' });
  let r = await ev(() => window.__vrstar.run.fleetExtras().map((e) => [e.name, e.look])); ok(same(r[0], ['YOUR SF2 REX', 'crimson|white|ice']), 'a second ship of yours flies with your name and colours: ' + JSON.stringify(r));
  await ev(() => { const c = window.__vrstar; c.runScreen.show('map'); c.run.startMission({ id: 't1', kind: 'skirmish', row: 0, next: [] }); });
  if (await until(() => window.__vrstar.game.state === 'playing')) {
    await wait(800); const now = await paintOf('YOUR SF2 REX'); ok(now.hull === 'd22f45', 'it is in the fight, in crimson: ' + JSON.stringify(now.hull)); ok((await paintOf('wreck')).hull === 'd22f45', 'and so is your own ship from outside');
    await p.screenshot({ path: out + '/flight.png' });
  } else ok(false, 'the mission starts: ' + JSON.stringify(await st()));
  await p.close();
}

if (!only || only === 'vr') {
  if (!fs.existsSync(IW)) console.log('(no emulated Quest here: the part in VR is left out)');
  else {
    await start(true, 700);
    await ev(() => { const q = window.__iwer.controllers.right.quaternion; q.set(Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)); }); await p.click('#VRButton', { force: true }); await until(() => window.__vrstar.renderer.xr.isPresenting);
    await ev(() => window.__vrstar.openGarage()); await settled(); await wait(1500);
    const aim = (id) => ev((id) => {   // the controller points at a button
      const c = window.__vrstar, g = c.garage, r = g.buttons().find((x) => x.id === id).rect, m = g.page === 'inside' ? g.strip : g.mesh, W = 1280, H = g.page === 'inside' ? 330 : 960, V = c.ship.position.constructor, d = window.__iwer, R = d.controllers.right;
      const to = new V((r.x + r.w / 2) / W - 0.5, (H / 2 - r.y - r.h / 2) / W, 0); m.updateWorldMatrix(true, false); to.applyMatrix4(m.matrixWorld);
      const inv = c.rig.matrixWorld.clone().invert(); to.applyMatrix4(inv); const from = new V(R.position.x, R.position.y, R.position.z), q = R.quaternion.clone ? null : null;
      const dir = to.sub(from).normalize(), Q = c.ship.quaternion.clone().setFromUnitVectors(new V(0, 0, -1), dir); R.quaternion.set(Q.x, Q.y, Q.z, Q.w);
    }, id);
    const pull = async () => { await ev(() => window.__iwer.controllers.right.updateButtonValue('trigger', 1)); await frames(6); await ev(() => window.__iwer.controllers.right.updateButtonValue('trigger', 0)); await frames(6); };
    for (const id of ['tab:bassdrop', 'hull:orange']) { await aim(id); await frames(8); await pull(); }
    let s = await st(); ok(s.starter === 'bassdrop' && s.style.ships && s.style.ships.bassdrop.hull === 'orange', 'Quest: point and pull the trigger: ' + s.starter + ', ' + JSON.stringify(s.style.ships && s.style.ships.bassdrop.hull));
    await wait(600); await p.screenshot({ path: out + '/vr-ship.png' });
    await aim('sit'); await frames(8); await pull(); await wait(500); await settled(); await wait(800); await aim('cockpit:sand'); await frames(8); await pull(); s = await st(); ok(s.page === 'inside' && s.style.ships.bassdrop.cockpit === 'sand', 'Quest: inside the cockpit, a colour from the strip');
    await wait(600); await p.screenshot({ path: out + '/vr-inside.png' });
    await aim('out'); await frames(8); await pull(); await wait(500); await settled(); await press('tab:pilot'); await wait(900); await p.screenshot({ path: out + '/vr-pilot.png' });
    s = await st(); ok(s.page === 'main' && s.tab === 'pilot', 'Quest: out again, and the pilot');
  }
}
ok(!errs.length, 'no errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
await b.close(); process.exit(fails ? 1 : 0);
