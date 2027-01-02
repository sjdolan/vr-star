// Mission covers: every mission in every sector gets one whose words fit, and the way through it: map, cover, back, launch, and the boss's taunt.
// node scripts/test-cover.mjs [outdir for pictures]   KINDS=trench,dive: only these missions.   Needs vite on :5199 and PW_PATH.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || /failed|no picture/.test(m.text())) errs.push(m.text().slice(0, 300)); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => {   // hand-cranked frames on a clock of our own
  let now = 1000, q = []; performance.now = () => now; window.requestAnimationFrame = (f) => q.push(f);
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
  localStorage.setItem('vrstar.look', 'ink');
});
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG);
await p.evaluate(async () => { await (await import('/src/ui/comic.js')).fontsReady; const c = window.__vrstar; c.CONFIG.audio.enabled = false; const real = c.renderer.render.bind(c.renderer); c.renderer.render = (s, cam) => { if (s !== c.scene) real(s, cam); }; window.__step(60); });   // (only the ship pictures are really drawn)
const press = async (...ks) => { for (const k of ks) { await p.evaluate(() => window.__step(60)); await p.keyboard.down(k); await p.evaluate(() => window.__step(3)); await p.keyboard.up(k); await p.evaluate(() => window.__step(3)); } return p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, mode: c.runScreen.mode, sel: c.runScreen.sel, inMission: c.run.inMission, story: c.runScreen.story && c.runScreen.story.id }; }); };
const type = () => p.evaluate(() => { const P = CanvasRenderingContext2D.prototype, real = P.fillText; window.__min = 99; P.fillText = function (...a) { const px = parseFloat((/([\d.]+)px/.exec(this.font) || [])[1]); if (/Comic Neue/.test(this.font) && window.__vrstar.runScreen.mode === 'cover') window.__min = Math.min(window.__min, px); return real.apply(this, a); }; });
await type();
const open = (si, kind, extra = false) => p.evaluate(({ si, kind, extra }) => {   // a run with only this mission to choose
  const c = window.__vrstar, r = c.run; r.newRun(); const d = r.data; d.story = []; d.pending = null; d.muster = false; d.sectorIdx = si; d.standing = { authority: 3, syndicate: 3 }; d.stats.missions = si * 5 + 2;
  if (extra) { r.addShip('kestrel'); r.addShip('bassdrop'); r.addShip('talon'); r.addShip('corvette'); d.patch.push(r.makePilot(Object.assign(() => Math.random(), { int: (n) => Math.floor(Math.random() * n), pick: (a) => a[0] }))); }
  d.sector.rows = [[{ id: 'a', kind: 'patrol', row: 0, col: 0, next: [] }, { id: 'b', kind, row: Math.min(2, si + 1), col: 1, next: [] }]]; d.current = null; c.game.state = 'run'; c.runScreen.show('map');
}, { si, kind, extra });
const grab = async (name) => { const u = await p.evaluate(() => { let u = null; window.__vrstar.ship.traverseVisible((o) => { const i = o.material && o.material.map && o.material.map.image; if (i && i.width >= 1280 && i.width * 3 === i.height * 4) u = i.toDataURL('image/jpeg', 0.85); }); return u; }); if (out && u) fs.writeFileSync(`${out}/${name}.jpg`, Buffer.from(u.split(',')[1], 'base64')); return !!u; };

const all = await p.evaluate(() => { const R = window.__vrstar.CONFIG.run; return { kinds: Object.keys(R.missions).filter((k) => !/^boss.|^finale/.test(k)), sectors: R.sectors.map((s) => s.id) }; });
if (process.env.KINDS) all.kinds = all.kinds.filter((k) => process.env.KINDS.split(',').includes(k));
// how much of the white burst has something drawn on it (evSound has no cover in the game: run/events.js flies it at once)
const drawn = () => p.evaluate(() => { let n = 0; window.__vrstar.ship.traverseVisible((o) => { const i = o.material && o.material.map && o.material.map.image; if (i && i.width >= 1280 && i.width * 3 === i.height * 4) { const d = i.getContext('2d').getImageData(...[460, 340, 360, 180].map((v) => v * i.width / 1280)).data; n = 0; for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - 255) + Math.abs(d[k + 1] - 251) + Math.abs(d[k + 2] - 232) > 30) n++; n /= d.length / 4; } }); return n; });
let small = [], bad = [], bare = [];
for (let si = 0; si < all.sectors.length; si++) for (const kind of all.kinds) {
  await open(si, kind, si === 1); await p.evaluate(() => { window.__min = 99; });
  const s = await press('ArrowRight', 'Enter'); await p.evaluate(() => window.__step(3));
  const min = await p.evaluate(() => window.__min); if (s.mode !== 'cover' || s.inMission) bad.push(`${si}-${kind}:${s.mode}`); if (min < 22) small.push(`${si}-${kind} ${min}`);
  const share = await drawn(); if (share < 0.15 && kind !== 'evSound') bare.push(`${si}-${kind} ${share.toFixed(2)}`);
  await grab(`${si}-${kind}`);
}
ok(!bad.length, `a cover for all ${all.kinds.length} missions in ${all.sectors.length} sectors ${bad.join(' ')}`);
ok(!bare.length, `every cover has a picture ${bare.join(', ')}`);
ok(!small.length, `the words fit at 22 px or more ${small.join(', ')}`);

await open(0, 'skirmish');
let s = await press('ArrowRight', 'Enter'); ok(s.mode === 'cover' && s.sel === 0, 'FLY MISSION opens the cover, on LAUNCH');
s = await press('Escape'); ok(s.mode === 'map' && s.sel === 1, 'Esc goes back to the same mission on the map');
s = await press('Enter', 'ArrowLeft', 'ArrowLeft', 'Enter'); ok(s.mode === 'map' && s.sel === 1, 'so does BACK TO MAP');
s = await press('Enter', 'Enter'); ok(s.state !== 'run' && s.inMission, 'LAUNCH starts the mission');
await open(0, 'boss');
s = await press('ArrowRight', 'Enter', 'Enter'); ok(s.state !== 'run' && s.inMission, 'a boss: LAUNCH starts the mission (they hail you there: test-boss-hail.mjs)');
ok(!errs.length, 'no errors ' + errs.slice(0, 4).join(' | '));
await b.close(); process.exit(fails ? 1 : 0);
