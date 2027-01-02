// The Patchbay (home screen between runs): XP and ranks, what a rank unlocks, the free starting ship, new run / continue, the backup
// file, and moving about by keyboard and mouse. Needs vite on :5199 and PW_PATH (a module exporting playwright's chromium).
// node scripts/test-patchbay.mjs [outdir]
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const fs = await import('fs');
const out = process.argv[2] || '/tmp/patchbay'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 960 }, acceptDownloads: true });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e.stack || e).split('\n').slice(0, 4).join(' ')));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
const until = async (f, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(200); } return false; };
const st = () => ev(() => { const c = window.__vrstar, d = c.run.data; return { state: c.game.state, sel: c.patchbay.sel, note: (c.patchbay.note || {}).text, mode: c.runScreen.mode, buttons: c.patchbay.buttons().map((x) => x.label), ship: d && d.ship, offers: d && d.pending && d.pending.offers }; });
const frames = (n = 4) => ev((n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);
const press = async (...ks) => { for (const k of ks) { await frames(); await p.keyboard.down(k); await frames(); await p.keyboard.up(k); await frames(); } return st(); };
const click = async (id) => {   // on the real button, through the camera
  const at = await ev((id) => {
    const c = window.__vrstar, r = c.patchbay.buttons().find((x) => x.id === id).rect, m = c.patchbay.mesh, v = c.ship.position.clone().set((r.x + r.w / 2) / 1280 - 0.5, (0.5 - (r.y + r.h / 2) / 960) * 0.75, 0);
    m.updateWorldMatrix(true, false); v.applyMatrix4(m.matrixWorld).project(c.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  }, id);
  await p.mouse.move(at.x, at.y); await frames(); await p.mouse.click(at.x, at.y); await frames(6); return st();
};
const open = async () => { await ev(() => window.__vrstar.openPatchbay()); await frames(6); return st(); };
const ready = () => until(() => window.__vrstar && window.__vrstar.patchbay);

await p.goto('http://127.0.0.1:5199/?once'); await ready();
await ev(() => localStorage.clear()); await p.reload(); await ready(); await wait(1500);

// --- a new pilot ---
let s = await press('Enter');
ok(s.state === 'patchbay' && s.sel === 'go' && s.buttons[0] === 'NEW RUN', 'CAMPAIGN opens the Patchbay on NEW RUN');
await p.screenshot({ path: out + '/new.png' });
s = await press('ArrowRight', 'Enter'); ok(s.state === 'garage', 'SHIP AND PILOT opens (test-garage.mjs)'); s = await press('Escape'); ok(s.state === 'patchbay' && s.sel === 'ship', 'and Esc comes back');
s = await press('Escape'); ok(s.state === 'title', 'Esc: the title screen');
s = await press('Enter', 'Enter'); ok(s.state === 'run' && s.mode === 'story' && s.ship === 'talon', 'NEW RUN starts a run in the Sawtooth');
let r = await ev(() => { const run = window.__vrstar.run, seen = new Set(); for (let i = 0; i < 60; i++) { run.newRun(); run.data.pending.offers.forEach((o) => seen.add(o)); } return { n: run.data.pending.offers.length, seen: [...seen] }; });
ok(r.n === 3 && !r.seen.some((x) => ['reverb', 'encore', 'crowdsurfing', 'glasscannon'].includes(x)) && r.seen.length === 15, `rank 1: three offers, all 15 old upgrades, none of the new ones (${r.seen.length})`);

// --- XP from a mission, and a rank with it ---
await ev(() => { const c = window.__vrstar; localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 95, later: 'kept' })); c.run.career.reload(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; c.runScreen.show('map'); c.run.startMission({ id: 'm', kind: 'patrol', row: 0, next: [] }); });
await until(() => window.__vrstar.game.state === 'playing'); await wait(1500);
await ev(() => { const c = window.__vrstar; for (let i = 0; i < 12; i++) c.entities.emit('rhythmShot', { grade: i % 2 ? 'perfect' : 'good' }); c.match.conclude('win'); });
await until(() => window.__vrstar.game.state === 'run' && window.__vrstar.runScreen.mode === 'result');
r = await ev(() => { const c = window.__vrstar; return { xp: c.run.last.xp, disk: JSON.parse(localStorage.getItem('vrstar.career')), title: c.run.career.title }; });
ok(r.xp.total >= 15 && r.xp.total <= 20 && r.disk.xp === 95 + r.xp.total && r.disk.later === 'kept' && r.title === 'ONE PLANET WONDER' && r.xp.ranks.length === 1, 'a win pays 10 XP plus timing, saved at once, and a new rank: ' + JSON.stringify(r.xp.parts));
await frames(6); await p.screenshot({ path: out + '/rankup.png' });

// --- continue / new run ---
s = await open(); ok(s.buttons[0] === 'CONTINUE RUN' && s.buttons[1] === 'NEW RUN', 'a run in progress: CONTINUE comes first');
s = await press('ArrowRight', 'Enter'); ok(s.state === 'patchbay' && /END IT/.test(s.buttons[1]), 'NEW RUN asks first'); await p.screenshot({ path: out + '/sure.png' });
s = await press('ArrowLeft', 'ArrowRight'); ok(s.buttons[1] === 'NEW RUN', 'moving away forgets the question');
await ev(() => { const c = window.__vrstar, v = c.run.vault; v.add('corvette', { shieldcap: 1 }); c.run.newRun(); c.run.muster(v.ships.map((x) => x.id)); const d = c.run.data; d.story = []; d.pending = null; d.fleet.find((x) => x.ship === 'corvette').items.armour = 1; c.run.save(); });
await p.reload(); await ready(); await wait(1500);
s = await press('Enter'); ok(s.buttons[0] === 'CONTINUE RUN', 'the run is still there after a reload'); await p.screenshot({ path: out + '/storage.png' });
s = await press('ArrowRight', 'Enter', 'Enter');
r = await ev(() => window.__vrstar.run.vault.ships);
ok(s.state === 'run' && r.find((x) => x.ship === 'corvette').items.armour === 1, 'ending a run that was not opened first still brings its ships home as they are now: ' + JSON.stringify(r));

// --- the free ship ---
s = await open(); await ev(() => { localStorage.removeItem('vrstar.vault'); window.__vrstar.run.vault.reload(); });
s = await click('ship'); ok(s.state === 'garage', 'a click opens SHIP AND PILOT'); await ev(() => { const g = window.__vrstar.garage; g.press('tab:kestrel'); g.press('done'); }); await frames(6); s = await st(); ok(s.state === 'patchbay', 'another free ship');
s = await click('new'); s = await click('new'); ok(s.state === 'run' && s.ship === 'kestrel', 'the new run starts in it');
// --- the top rank ---
await ev(() => { const c = window.__vrstar; localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 2600, starter: 'bassdrop' })); c.run.career.reload(); c.run.newRun(); c.run.data.story = []; c.run.data.pending.offers = ['stabiliser', 'reverb', 'encore', 'crowdsurfing', 'glasscannon']; c.runScreen.show('reward'); });
await wait(1200); await p.screenshot({ path: out + '/reward5.png' });
r = await ev(() => { const c = window.__vrstar, run = c.run; const seen = new Set(); let n = 0; for (let i = 0; i < 80; i++) { run.newRun(); n = run.data.pending.offers.length; run.data.pending.offers.forEach((o) => seen.add(o)); } const items = {}; ['stabiliser', 'shieldcap', 'reverb', 'encore', 'lens', 'glasscannon', 'metronome', 'armour', 'rcs', 'nozzles'].forEach((k) => { items[k] = 1; }); run.data.items = items; run.data.story = []; run.data.pending = null; c.runScreen.show('ship'); return { n, seen: seen.size, ship: run.data.ship, title: run.career.title, next: run.career.next, paint: run.career.has('paint:gold') }; });
ok(r.n === 5 && r.seen === 20 && r.ship === 'bassdrop' && r.next === null && r.paint, 'top rank: five offers, all 20 upgrades, the Bass Drop, the gold paint: ' + JSON.stringify(r));
await wait(1200); await p.screenshot({ path: out + '/upgrades.png' });
await ev(() => { const c = window.__vrstar; for (let i = 0; i < 12 && !/GOLD/.test(c.runScreen.hangar.rows().bottom.find((x) => /COCKPIT/.test(x.label)).label); i++) c.runScreen.hangar.rows().bottom.find((x) => /COCKPIT/.test(x.label)).do(); c.runScreen.show('hangar'); }); await wait(1200);
ok(await ev(() => JSON.parse(localStorage.getItem('vrstar.style')).ships[window.__vrstar.run.data.ship].cockpit) === 'gold', 'the hangar offers the gold paint'); await p.screenshot({ path: out + '/hangar.png' });

// --- the backup file ---
await ev(() => { const c = window.__vrstar; ['corvette', 'lance', 'talon', 'talon', 'kestrel', 'bassdrop'].forEach((k) => c.run.vault.add(k, { shieldcap: 2, reverb: 1, lens: 1, armour: 1, rcs: 1 })); c.run.save(); });
s = await open(); await p.screenshot({ path: out + '/full.png' });
let [dl] = await Promise.all([p.waitForEvent('download'), click('save')]); const file = out + '/backup.json'; await dl.saveAs(file);
ok(/vr-star-backup-.*json/.test(dl.suggestedFilename()) && JSON.parse(fs.readFileSync(file)).keys['vrstar.vault'], 'SAVE BACKUP downloads a file: ' + dl.suggestedFilename());
ok(/sent to your downloads/.test((await st()).note), '...and says so');
await p.evaluate(() => { const f = document.createElement('iframe'); f.id = 'framed'; f.style.cssText = 'position:fixed;inset:0;width:300px;height:200px'; f.src = '/'; document.body.appendChild(f); });
const inner = await (await p.$('#framed')).contentFrame(); await inner.waitForFunction(() => window.__vrstar && window.__vrstar.patchbay, null, { timeout: 40000 });
ok(await inner.evaluate(async () => (await import('/src/run/saves.js')).downloadBackup()) === false, 'inside another page that does not allow files, it knows that nothing was saved');
await ev(() => document.getElementById('framed').remove());
await ev(() => { localStorage.clear(); window.__vrstar.run.reload(); }); s = await open(); ok(s.buttons[0] === 'NEW RUN', '(everything cleared)');
const choose = async (f) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), click('load')]); await fc.setFiles(f); await until(() => window.__vrstar.patchbay.note, 5000); return st(); };
fs.writeFileSync(out + '/bad.json', '{"game":"vr-star","format":1,"keys":{"vrstar.vault":"{\\"ships\\":3}"}}'); fs.writeFileSync(out + '/other.json', '[1]');
s = await choose(out + '/other.json'); ok(/not a backup/.test(s.note), 'another file is refused: ' + s.note);
s = await choose(out + '/bad.json'); ok(/damaged/.test(s.note) && await ev(() => localStorage.getItem('vrstar.vault')) === null, 'a damaged one too, and nothing changes: ' + s.note + ' ' + await ev(() => localStorage.getItem('vrstar.vault')));
s = await choose(file); ok(/2600 XP, 6 stored ships, a run in progress/.test(s.note) && s.buttons.includes('REPLACE EVERYTHING?') && await ev(() => window.__vrstar.run.career.xp) === 0, 'the right one is described before it replaces anything: ' + s.note); await p.screenshot({ path: out + '/load.png' });
s = await click('load'); r = await ev(() => { const run = window.__vrstar.run; return { xp: run.career.xp, ships: run.vault.ships.length }; });
ok(r.xp === 2600 && r.ships === 6 && s.buttons[0] === 'CONTINUE RUN', 'a second press loads it: ' + JSON.stringify(r));
s = await click('go'); ok(s.state === 'run', 'and the run goes on');

// --- RESET PROGRESS: asks first, a double click is not a yes, moving away calls it off, settings stay ---
const left = () => ev(async () => { const { SAVE_KEYS } = await import('/src/run/saves.js'), run = window.__vrstar.run; return { keys: SAVE_KEYS.filter((k) => localStorage.getItem(k) !== null).length, xp: run.career.xp, ships: run.vault.ships.length, mates: run.people.roster.length, sound: localStorage.getItem('vrstar.rhythmLatency') }; });
await ev(() => localStorage.setItem('vrstar.rhythmLatency', '42')); await open();
s = await click('reset'); ok(s.buttons.includes('WIPE IT ALL?') && (await left()).xp === 2600, 'RESET PROGRESS asks first: ' + s.note); await p.screenshot({ path: out + '/reset.png' });
s = await click('people'); ok(!s.buttons.includes('WIPE IT ALL?') && (await left()).xp === 2600, 'another button calls it off'); await open();
await ev(() => { const c = window.__vrstar; c.patchbay.press('reset'); c.patchbay.press('reset'); }); ok((await left()).xp === 2600, 'a double click wipes nothing');
await wait(900); s = await click('reset'); r = await left(); ok(!r.keys && !r.xp && !r.ships && !r.mates && r.sound === '42' && s.buttons[0] === 'NEW RUN', 'pressed again: all progress is gone, the settings stay ' + JSON.stringify(r));

// --- something unreadable in the browser's storage does not stop the game or get wiped ---
await ev(() => ['vrstar.vault', 'vrstar.career', 'vrstar.runBest'].forEach((k) => localStorage.setItem(k, '{oops'))); await p.reload(); await ready(); await wait(1000);
s = await press('Enter'); ok(s.state === 'patchbay' && await ev(() => localStorage.getItem('vrstar.vault.damaged')) === '{oops', 'damaged saves: the game starts, a copy is kept');
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
