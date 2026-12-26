// The way back to the map and the hangar once you have chosen a mission: from its cover, and from a boss's taunt (run/runScreen.js).
// Needs vite on :5199 and PW_PATH. node scripts/test-boss-hangar.mjs [outdir]
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp/boss-hangar'; (await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 960, height: 720 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript(() => {
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) };
  navigator.getGamepads = () => [pad];
  window.__press = async (i) => { const q = pad.buttons[i]; q.value = 1; q.pressed = true; await new Promise((r) => setTimeout(r, 150)); q.value = 0; q.pressed = false; };
});
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), ready = async () => { await p.waitForFunction(() => window.__vrstar.runScreen.armed); };
const key = async (k) => { await ready(); await p.keyboard.press(k, { delay: 80 }); await p.waitForTimeout(400); };
const press = async (i) => { await ready(); await ev((i) => window.__press(i), i); await p.waitForTimeout(400); };
// a click at a place on the screen's own canvas (1280 x 960)
const click = async (x, y) => { await ready(); await ev(([x, y]) => window.__vrstar.runScreen.clickAt({ x, y }), [x, y]); await p.waitForTimeout(400); };
const st = () => ev(() => { const { runScreen: s, run, game } = window.__vrstar; return { mode: game.state === 'run' ? s.mode : game.state, sel: s.sel, flying: run.inMission }; });
const is = async (mode, m) => { const s = await st(); ok(s.mode === mode && !s.flying, `${m} ${JSON.stringify(s)}`); };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.runScreen); await p.waitForTimeout(1500);
const atBoss = () => ev(() => {
  const { run, runScreen } = window.__vrstar; run.newRun(); const d = run.data; d.pending = null; d.story = []; d.muster = false;
  d.fleet.push({ ...d.fleet[0], id: 'x1', ship: 'kestrel', items: {} });
  const rows = d.sector.rows; d.current = rows[rows.length - 2][0].id; runScreen.show('map');
});

await atBoss(); await is('map', 'on the map, the boss is next');
await key('h'); await is('hangar', 'H on the map: the hangar'); await key('Escape'); await is('map', 'Esc: back on the map');
await key('Enter'); await is('cover', 'Enter: the boss\'s cover'); await p.waitForTimeout(600); await p.screenshot({ path: out + '/cover.png' });
await key('h'); await is('hangar', 'H on the cover: the hangar'); await p.screenshot({ path: out + '/hangar.png' });
await ev(() => window.__vrstar.run.setFlag('x1'));   // (fly the other ship)
await key('Escape'); await is('cover', 'Esc: the cover again');
await key('ArrowLeft'); await key('Enter'); await is('hangar', 'the HANGAR button on the cover');
await click(1150, 858); await is('cover', 'the hangar\'s last button: the cover again');
await key('Enter'); await is('story', 'LAUNCH: the boss taunts'); await p.waitForTimeout(1000); await p.screenshot({ path: out + '/taunt.png' });
await key('Escape'); await is('cover', 'Esc on the taunt goes back, it does not start the fight');
await key('Enter'); await key('ArrowLeft'); await key('Enter'); await is('cover', 'the BACK button on the taunt');
await key('Escape'); await is('map', 'Esc on the cover: the map');
// Xbox pad: 0 = A, 1 = B, 8 = Back, 14 = d-pad left
await press(0); await is('cover', 'pad A: the cover'); await press(8); await is('hangar', 'pad Back: the hangar'); await press(1); await is('cover', 'pad B: the cover');
await press(0); await is('story', 'pad A: the taunt'); await press(1); await is('cover', 'pad B on the taunt: the cover'); await press(1); await is('map', 'pad B: the map');
// the pointer
await key('Enter'); await click(775, 876); await is('hangar', 'pointing at HANGAR'); await key('Escape'); await click(1065, 876); await is('story', 'pointing at LAUNCH');
await click(430, 842); await is('cover', 'pointing at BACK on the taunt'); await click(525, 876); await is('map', 'pointing at BACK TO MAP');
// and the fight still starts, in the ship that was picked
await key('Enter'); await key('Enter'); await key('Enter'); await key('Enter'); await p.waitForTimeout(2500);
const s = await ev(() => ({ flying: window.__vrstar.run.inMission, kind: window.__vrstar.run.mission && window.__vrstar.run.mission.node.kind, ship: window.__vrstar.shipClass })); ok(s.flying && s.kind === 'boss' && s.ship === 'kestrel', 'the boss fight starts, in the ship picked in the hangar ' + JSON.stringify(s));
// leave it from the pause menu: the boss waits, and the hangar is open to you
await ev(() => window.__vrstar.openMenu(null)); await p.waitForTimeout(500); await is('result', 'you left the fight');
await key('Enter'); await is('map', 'on to the map'); await key('h'); await is('hangar', 'H: the hangar'); await key('Escape'); await key('Enter'); await is('cover', 'the boss is still there');
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
