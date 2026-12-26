// The mixing deck: every way in, moving faders by key / mouse / pad, what each fader does to a sortie, AUTO-TUNE, CACOPHONY, the campaign's XP.
// node scripts/test-mix.mjs [outdir for pictures]   Needs vite on :5199 and PW_PATH.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 400 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => {   // hand-cranked frames on a clock of our own
  let now = 1000, q = []; performance.now = () => now; window.requestAnimationFrame = (f) => q.push(f); window.cancelAnimationFrame = () => {};
  window.__pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }; navigator.getGamepads = () => [window.__pad];
  window.__step = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(i); now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
});
const start = async () => {
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG && window.__vrstar.deck);
  await p.evaluate(async () => { await (await import('/src/ui/comic.js')).fontsReady; const c = window.__vrstar; c.CONFIG.audio.enabled = false; c.renderer.render = () => {}; c.avoid.enabled = false; window.__step(60); });
};
const st = () => p.evaluate(() => { const c = window.__vrstar, m = c.mix; return { state: c.game.state, open: c.deck.isOpen, mode: c.deck.mode, sel: c.deck.sel, paused: !!c.paused, sk: m.channels.map((x) => m.pos('skirmish', x.id)).join(), ca: m.channels.map((x) => m.pos('campaign', x.id)).join(), ts: m.trigger('skirmish'), tc: m.trigger('campaign'), word: c.deck.mode && m.word(c.deck.mode), run: c.runScreen.mode, live: m.live }; });
const press = async (...codes) => { await p.evaluate((codes) => { for (const code of codes) { dispatchEvent(new KeyboardEvent('keydown', { code })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code })); window.__step(3); } }, codes); return st(); };
const pad = async (...is) => { await p.evaluate((is) => { for (const i of is) { const o = window.__pad.buttons[i]; o.value = 1; o.pressed = true; window.__step(3); o.value = 0; o.pressed = false; window.__step(3); } }, is); return st(); };
const shot = async (name) => { if (!out) return; const u = await p.evaluate(() => { window.__step(60); let u = null, top = 0; window.__vrstar.scene.traverseVisible((o) => { const i = o.isMesh && o.renderOrder >= 5000 && o.material && o.material.map && o.material.map.image; if (i && i.width >= 800 && o.renderOrder >= top) { top = o.renderOrder; u = i.toDataURL('image/png'); } }); return u; }); fs.writeFileSync(`${out}/${name}.png`, Buffer.from(u.split(',')[1], 'base64')); };
// a point of the deck's canvas on the page
const where = (x, y) => p.evaluate(([x, y]) => { const c = window.__vrstar, t = c.deck.pointerTarget, V = c.ship.position.constructor, v = new V(x / t.W - 0.5, (0.5 - y / t.H) * (t.H / t.W), 0); t.panel.updateMatrixWorld(true); let cam = null; c.scene.traverse((o) => { if (o.isPerspectiveCamera && !cam && o.parent && o.near < 1) cam = o; }); cam = c.camera || cam; v.applyMatrix4(t.panel.matrixWorld).project(cam); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }, [x, y]);

await start(); await p.evaluate(() => localStorage.clear()); await start();
let s = await st(); ok(s.sk === '0,0,0,0,0,0,0,0' && s.ca === s.sk && !s.ts, 'everything starts at normal');
await shot('lobby');
s = await press('KeyX'); ok(s.open && s.mode === 'skirmish' && s.sel === 'skill', 'X in the lobby opens the deck');
await shot('normal');
s = await press('ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowDown'); ok(s.sk.startsWith('1,-2,0'), 'up / down move the chosen fader ' + s.sk);
s = await press('ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp'); ok(s.sk.startsWith('1,3'), 'and stop at the end');
s = await press('Enter'); ok(s.sk.startsWith('1,0'), 'Enter puts it back to normal');
s = await press('Escape'); ok(!s.open && s.state === 'menu', 'Esc goes back to the lobby'); await p.evaluate(() => window.__step(60));
await start(); s = await st(); ok(s.sk.startsWith('1,0'), 'the mix is still there after a reload');
// the pad: from card 1 to the left: TITLE MENU, LAUNCH, MIXING DECK
s = await pad(14, 14, 14, 0); ok(s.open, 'the pad reaches the button: three to the left, A');
s = await pad(14, 14, 14, 14, 14); ok(s.sel === 'master', 'left wraps round to the master');
s = await pad(12); ok(s.sk !== '1,0,0,0,0,0,0,0', 'the master moves the faders ' + s.sk);
s = await pad(12, 12, 12, 12, 12, 12); ok(s.sk === '2,2,2,2,-2,-1,-2,2' && s.word === 'MUCH HARDER', 'up to WALL OF SOUND: ' + s.word); await shot('wall');
s = await pad(0); ok(s.sk === '0,0,0,0,0,0,0,0', 'A on the master: STANDARD');
s = await pad(12); ok(s.sk === '0,1,1,1,0,0,-1,0' && s.word === 'A BIT HARDER', 'one up from normal, CO-HEADLINER: ' + s.word); await shot('cohead');
s = await pad(13, 13); ok(s.sk === '0,-1,-1,-1,0,0,1,0' && s.word === 'A BIT EASIER', 'one down from normal, SUPPORT ACT: ' + s.word); await shot('support');
{ const sc = await p.evaluate(() => { const m = window.__vrstar.mix; return m.presets.map((x) => m.scoreOf(x.at)); });
  ok(sc.every((v, i) => !i || v > sc[i - 1]), 'every level is harder than the one below: ' + sc.map((v) => v.toFixed(2)));
  ok(Math.abs(sc[2] / sc[1] - 0.5) < 0.06 && Math.abs(sc[4] / sc[5] - 0.5) < 0.06, 'and the levels beside normal are half way to the next ones'); }
s = await pad(13, 13); ok(s.sk === '-2,-2,-2,-2,2,1,2,-1' && s.word === 'MUCH EASIER', 'down to SOUNDCHECK: ' + s.word); await shot('soundcheck');
s = await pad(15, 0); ok(s.ts === 'auto', 'AUTO-TUNE on'); s = await pad(15, 0); ok(s.ts === 'loose', 'CACOPHONY takes over from it'); s = await pad(0); ok(s.ts === null, 'and off again');
s = await pad(0, 15, 0); ok(s.sel === 'reset' && s.sk === '0,0,0,0,0,0,0,0' && s.ts === null, 'BACK TO NORMAL clears everything');
const team = await p.evaluate(() => JSON.stringify(window.__vrstar.lobby().slots.map((x) => x.team)));
s = await pad(1); await p.evaluate(() => window.__step(30)); ok(!s.open && await p.evaluate(() => JSON.stringify(window.__vrstar.lobby().slots.map((x) => x.team))) === team, 'pad B closes it, and changes nobody\'s team');
// the mouse
await press('KeyX'); await p.evaluate(() => window.__step(30));
let q = await where(58 + 118 + 56, 268); await p.mouse.move(q.x, q.y); await p.mouse.down(); s = await st(); ok(s.sk === '0,3,0,0,0,0,0,0' && s.sel === 'accuracy', 'a click at the top of the ACCURACY fader ' + s.sk);
q = await where(58 + 118 + 56, 590); await p.mouse.move(q.x, q.y, { steps: 5 }); s = await st(); ok(s.sk === '0,-3,0,0,0,0,0,0', 'drag it to the bottom ' + s.sk); await p.mouse.up();
q = await where(1100, 845); await p.mouse.click(q.x, q.y); s = await st(); ok(!s.open, 'click DONE');

// what the faders do in a sortie: real hits, both ways
const fly = await p.evaluate(() => {
  const c = window.__vrstar, m = c.mix, step = window.__step, mid = (id) => m.channels.find((x) => x.id === id).stops.length >> 1, out = {};
  const put = (o) => { m.reset('skirmish'); for (const [k, v] of Object.entries(o)) m.set('skirmish', k, mid(k) + v); };
  const W0 = { ...c.CONFIG.rhythm };
  c.openMenu(null); step(60);
  const slots = c.lobby().slots; slots.forEach((x, i) => { x.on = i < 3; x.team = i < 2 ? 1 : 2; x.ship = 'talon'; }); c.lobby().ffa = false;
  const sortie = (o, f) => {
    put(o); dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); step(3); dispatchEvent(new KeyboardEvent('keyup', { code: 'Enter' })); step(2);
    if (c.game.state !== 'playing') return 'did not launch';
    const you = c.player, pal = c.ships.find((x) => x !== you && x.team === you.team), foe = c.ships.find((x) => x.team !== you.team); you.protect = 0;
    const hit = (t, src) => { t.dead = false; t.defenses.reset(); const a = t.defenses.shield + t.defenses.hull; t.hit(4, t.position.clone(), src ? { source: src } : {}); const d = a - t.defenses.shield - t.defenses.hull; t.defenses.reset(); return +d.toFixed(3); };
    const r = f({ you, pal, foe, hit }); c.openMenu(null); step(60); return r;
  };
  const table = ({ you, pal, foe, hit }) => ({ foeYou: hit(you, foe), foePal: hit(pal, foe), youFoe: hit(foe, you), palFoe: hit(foe, pal), crash: hit(you, null), window: c.CONFIG.rhythm.window / W0.window });
  out.normal = sortie({}, table); out.guns = sortie({ guns: 3 }, table); out.armour = sortie({ armour: 3 }, table); out.self = sortie({ self: 3 }, table); out.wing = sortie({ wingmen: 3 }, table); out.timing = sortie({ timing: 3 }, table);
  out.skill = sortie({ skill: 2 }, ({ pal, foe }) => [m.skill(foe), m.skill(pal)]);
  out.miss = [2, 0.5].map((v) => sortie({ accuracy: v === 2 ? 3 : -3 }, ({ pal, foe }) => [m.miss(foe), m.miss(pal), m.spread(foe), m.spread(pal)]));
  const spb = (o) => sortie(o, () => { step(120); return 60 / c.rhythm.clock().spb; }); c.game.track = 0; out.bpm = [spb({}), spb({ tempo: 3 }), spb({ tempo: -3 })];
  // through the pause menu's deck: a change counts at once, and all is put back afterwards
  out.live = sortie({}, () => { const a = c.CONFIG.rhythm.window; m.set('skirmish', 'timing', 0); const k = c.CONFIG.rhythm.window / a; return +k.toFixed(3); });
  out.back = ['perfect', 'good', 'window'].every((k) => Math.abs(c.CONFIG.rhythm[k] - W0[k]) < 1e-9);
  // the trigger: 20 s each of holding it, and of hammering it (6 pulls a second)
  const fire = (way, hammer) => sortie({}, ({ you }) => {
    m.setTrigger('skirmish', way); step(180); const g = {}; let on = true, misses = 0; const count = (e) => { if (on) g[e.grade] = (g[e.grade] || 0) + 1; }, miss = () => { if (on) misses++; };
    c.entities.on('rhythmShot', count); for (const e of ['rhythmMiss', 'rhythmJammed']) c.entities.on(e, miss);
    const beats0 = c.rhythm.clock(), at = (x) => (x.m - x.t0) / x.spb; const k0 = at(beats0);
    const b = window.__pad.buttons[7]; step(1200, (i) => { you.protect = 9; you.dead = false; you.defenses.reset(); b.value = !hammer || i % 10 < 5 ? 1 : 0; }); b.value = 0; on = false;
    return { ...g, misses, beats: +(at(c.rhythm.clock()) - k0).toFixed(1) };
  });
  out.hold = fire('auto', false); out.hammer = fire('loose', true); out.plain = fire(null, true); m.reset('skirmish');
  return out;
});
console.log(JSON.stringify(fly));
const n = fly.normal;
ok(n.foeYou === 4 && n.foePal === 4 && n.youFoe === 4 && n.palFoe === 4 && n.crash === 4 && n.window === 1, 'at normal every hit is what it was');
ok(fly.guns.foeYou === 8 && fly.guns.foePal === 8 && fly.guns.youFoe === 4 && fly.guns.crash === 4, 'enemy GUNS: only their shots');
ok(fly.armour.youFoe === 2 && fly.armour.palFoe === 2 && fly.armour.foeYou === 4, 'enemy ARMOUR');
ok(fly.self.foeYou === 2 && fly.self.crash === 2 && fly.self.foePal === 4 && fly.self.youFoe === 4, 'your ARMOUR, crashes too');
ok(fly.wing.palFoe === 8 && fly.wing.foePal === 2 && fly.wing.foeYou === 4 && fly.wing.youFoe === 4, 'WINGMEN: their shots and their armour');
ok(Math.abs(fly.timing.window - 1.3) < 1e-6 && fly.live === 0.7 && fly.back, 'TIMING, also mid-flight, and it is put back afterwards');
ok(fly.skill.join() === '2,0', 'SKILL is for the enemy only');
ok(JSON.stringify(fly.miss) === '[[0.5,1,0,0],[2,1,2.5,0]]', 'ACCURACY: half or twice the error, for the enemy only');
ok(fly.bpm[1] > fly.bpm[0] * 1.13 && fly.bpm[2] < fly.bpm[0] * 0.87, 'TEMPO ' + fly.bpm.map(Math.round));
ok(Math.abs(fly.hold.good - fly.hold.beats) <= 1.5 && !fly.hold.perfect && !fly.hold.fair && !fly.hold.misses, 'AUTO-TUNE: one GOOD shot per beat while the trigger is held');
ok(!fly.hammer.misses && fly.hammer.fair > 20 && (fly.hammer.fair + (fly.hammer.good || 0) + (fly.hammer.perfect || 0)) <= 20 / 0.3 + 1, 'CACOPHONY: pulls off the beat fire, nothing jams, and there is a top speed');
ok(fly.plain.misses > 20, 'without them hammering the trigger still jams the guns');

// the campaign
s = await p.evaluate(() => { const c = window.__vrstar; c.openPatchbay(); window.__step(60); }).then(st);
for (let i = 0; i < 12 && (await p.evaluate(() => window.__vrstar.patchbay.sel)) !== 'mix'; i++) await press(i ? 'ArrowRight' : 'ArrowDown');
s = await press('Enter'); ok(s.open && s.mode === 'campaign', 'from the Patchbay'); s = await press('Escape'); ok(s.state === 'patchbay' && !s.open, 'and back to it');
await p.evaluate(() => { const c = window.__vrstar; c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; c.runScreen.show('map'); window.__step(60); });
await shot('map');
s = await press('KeyX'); ok(s.open && s.mode === 'campaign', 'X on the sector map'); await press('ArrowUp'); await shot('campaign'); s = await press('Escape'); ok(s.state === 'run' && s.run === 'map' && s.ca.startsWith('1,') && s.sk.startsWith('0,'), 'back on the map; the campaign has its own mix');
const xp = await p.evaluate(() => {
  const c = window.__vrstar, m = c.mix, step = window.__step, out = [];
  const go = (preset, way, during) => {
    m.reset('campaign'); m.setPreset('campaign', preset); if (way) m.setTrigger('campaign', way);
    const d = c.run.data; c.runScreen.show('map'); const node = c.run.available().find((n) => c.CONFIG.run.missions[n.kind]) || d.sector.rows[0][0];
    c.run.startMission(node); step(3); if (during) during(); const live = m.live;
    const x0 = c.run.career.xp; c.match.conclude('win'); step(700); const r = c.run.last.xp; d.pending = null; d.story = []; d.current = null; node.done = false;
    return { total: r.total, share: +r.share.toFixed(2), gained: c.run.career.xp - x0, live };
  };
  out.push(go(3), go(0), go(6), go(3, 'auto'), go(3, null, () => { m.setPreset('campaign', 0); m.setPreset('campaign', 3); }), go(2), go(1), go(4));
  m.reset('campaign'); return out;
});
console.log(JSON.stringify(xp));
ok(xp[0].share === 1 && xp[2].share === 1 && xp[2].total === xp[0].total && xp[0].live === 'campaign', 'normal and harder mixes: full XP');
ok(xp[1].share < 0.5 && xp[1].gained < xp[0].gained && xp[1].gained === xp[1].total, `an easy mix earns less: ${xp[1].total} of ${xp[0].total}`);
ok(xp[5].share < 1 && xp[5].share > xp[6].share && xp[7].share === 1, `SUPPORT ACT earns ${xp[5].share}, WARM-UP ACT ${xp[6].share}, CO-HEADLINER ${xp[7].share}`);
ok(xp[3].share < 1 && xp[3].share > xp[1].share, `AUTO-TUNE alone: ${xp[3].share}`);
ok(xp[4].share === xp[1].share, 'making it easy for part of a mission counts as easy');
// the pause menu, and the lesson
await p.evaluate(() => { const c = window.__vrstar; c.openMenu(null); c.openLobby(); window.__step(60); });
await press('Enter'); s = await press('Escape'); await shot('pause'); s = await press('ArrowDown', 'ArrowDown', 'Enter'); ok(s.paused && s.open && s.mode === 'skirmish', 'from the pause menu'); s = await press('Escape'); ok(s.paused && !s.open, 'and back to it'); s = await press('Escape'); ok(!s.paused && s.state === 'playing', 'Esc resumes');
await p.evaluate(() => { const c = window.__vrstar; c.openMenu(null); c.mix.setPreset('campaign', 6); c.mix.setPreset('skirmish', 6); c.launchMission(c.CONFIG.tutorial.mission); window.__step(5); });
s = await st(); ok(s.live === null, 'the tutorial is always flown as tuned'); s = await press('Escape', 'ArrowDown', 'ArrowDown', 'Enter'); ok(s.paused && !s.open, 'and has no deck');
ok(!errs.length, 'no errors ' + errs.slice(0, 4).join(' | '));
await b.close(); process.exit(fails ? 1 : 0);
