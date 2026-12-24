// DUEL A PLAYER (src/net/): two copies of the game in two browser windows, connected for real through a meeting service of our own.
//   node scripts/test-duel.mjs      needs vite on :5199, PW_PATH, and PEER_PATH = the folder of the npm package "peer" (npm i peer, anywhere outside the repo)
//   QUEST=1     the guest is an emulated Quest 3, in VR, joining with its controllers (needs the IWER bundle at /tmp/iw/iwer.js: see test-quest-emu.mjs); stops after the first shots
//   SHOTS=dir   also saves pictures of the screens
import { createRequire } from 'module';
import fs from 'fs';
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const { PeerServer } = createRequire(import.meta.url)(process.env.PEER_PATH || 'peer');
const PORT = process.env.QUEST ? 9112 : 9111; PeerServer({ host: '127.0.0.1', port: PORT, path: '/' });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errs = [], quest = !!process.env.QUEST;
async function machine(name) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => errs.push(name + ': ' + e)); p.on('console', (m) => { if (m.type() === 'error' || /failed|differ/i.test(m.text())) errs.push(name + ': ' + m.text()); });
  if (quest && name === 'guest') await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
  await p.goto(`http://127.0.0.1:5199/?broker=127.0.0.1:${PORT}`); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG && window.__vrstar.openDuel);
  // the software renderer is far too slow to play with: draw only when a picture is wanted
  await p.evaluate(() => { const c = window.__vrstar, r = c.renderer.render.bind(c.renderer); c.CONFIG.audio.volume = 0; c.renderer.render = (s, cam) => { if (window.__draw) r(s, cam); }; });
  const m = { b, p, ev: (f, a) => p.evaluate(f, a), frames: () => p.evaluate(() => new Promise((r) => { let n = 3; const f = () => (--n ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); })), key: async (...ks) => { for (const k of ks) { await p.keyboard.down(k); await m.frames(); await p.keyboard.up(k); await m.frames(); } }, until: (f, a, t = 15000) => p.waitForFunction(f, a, { timeout: t }).catch(async (e) => { console.log(name, 'waited too long for', String(f), JSON.stringify(await p.evaluate(() => { const c = window.__vrstar, d = c.duel; return [c.game.state, d.phase, d.note, d.code, c.duelScreen && c.duelScreen.where, c.duelScreen && c.duelScreen.sel, c.loading.fill, d.them]; })), errs.join(' | ')); throw e; }) };
  m.shot = async (n) => { if (!process.env.SHOTS) return; await m.ev(() => { window.__draw = true; }); await wait(2500); await p.screenshot({ path: `${process.env.SHOTS}/duel-${n}.png` }); await m.ev(() => { window.__draw = false; }); };
  return m;
}
const [A, B] = await Promise.all([machine('host'), machine('guest')]);
const both = (f, a) => Promise.all([A.ev(f, a), B.ev(f, a)]);

// --- finding each other: the PC by its keys, an emulated Quest by its controllers ---
if (quest) {
  await B.ev(() => { const d = window.__iwer; d.controllers.right.quaternion.set(Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)); });   // (pointing up, away from the panel)
  await B.p.click('#VRButton', { force: true }); await B.until(() => window.__vrstar.renderer.xr.isPresenting); await B.frames();
  const push = async (x, y) => { await B.ev(([x, y]) => window.__iwer.controllers.right.updateAxes('thumbstick', x, y), [x, y]); await B.frames(); await B.ev(() => window.__iwer.controllers.right.updateAxes('thumbstick', 0, 0)); await B.frames(); };
  const A_ = async () => { await B.ev(() => window.__iwer.controllers.right.updateButtonValue('a-button', 1)); await B.frames(); await B.ev(() => window.__iwer.controllers.right.updateButtonValue('a-button', 0)); await B.frames(); };
  const KEYS = { ArrowRight: () => push(1, 0), ArrowLeft: () => push(-1, 0), ArrowUp: () => push(0, -1), ArrowDown: () => push(0, 1), Enter: A_ };
  const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'join'];
  B.key = async (...ks) => { for (const k of ks) {
    if (KEYS[k]) { await KEYS[k](); continue; }
    const to = PAD.indexOf(k === 'Backspace' ? 'del' : k.slice(5)), at = PAD.indexOf(await B.ev(() => window.__vrstar.duelScreen.sel.id));   // a digit: walk to its button on the number pad, then A
    for (let c = at % 3; c !== to % 3; c += Math.sign(to % 3 - c)) await push(Math.sign(to % 3 - c), 0);
    for (let c = Math.floor(at / 3); c !== Math.floor(to / 3); c += Math.sign(Math.floor(to / 3) - c)) await push(0, Math.sign(Math.floor(to / 3) - c));
    await A_();
  } };
}
await B.ev(() => window.__vrstar.setMap('lava'));   // (the guest has been elsewhere before: that must not change the arena it builds)
await A.shot('title');
for (const m of [A, B]) { await m.key('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); await m.until(() => window.__vrstar.game.state === 'duel'); }
ok(true, 'DUEL A PLAYER opens from the title screen');
await A.shot('pick');
await B.key('ArrowRight', 'Enter'); await B.key('Digit0', 'Digit0', 'Digit0', 'Digit1', 'Enter');
await B.until(() => window.__vrstar.duel.note); ok(/No duel/.test(await B.ev(() => window.__vrstar.duel.note)), 'a wrong code says so');
await B.shot('join');
await A.key('Enter'); await A.until(() => window.__vrstar.duel.code); const code = await A.ev(() => window.__vrstar.duel.code); ok(/^\d{4}$/.test(code), 'the host gets a code: ' + code);
await A.shot('code');
await B.key('Backspace', 'Backspace', 'Backspace', 'Backspace', ...code.split('').map((d) => 'Digit' + d), 'Enter');
await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.duel.phase === 'lobby'))); ok(true, 'the guest joins with it');
await B.key('Enter'); await wait(400); ok(await A.ev(() => window.__vrstar.duel.them.ship) === 'kestrel', 'the host sees the ship the guest picks');
await A.ev(() => window.__vrstar.duel.change({ map: 'orbit', lives: 2 })); await wait(300); ok((await B.ev(() => window.__vrstar.duel.them.setup.lives)) === 2, 'the guest sees the host\'s rules');
await A.shot('host'); await B.shot('guest');
await wait(1500);

// --- starting together ---
await A.key('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter');
await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.rhythm.started, null, 180000)));
const look = () => both(() => { const c = window.__vrstar, d = c.duel, k = c.rhythm.clock(); return { t: performance.timeOrigin + performance.now(), beat: (k.m - k.t0) / k.spb, spb: k.spb, song: c.rhythm.track.name, same: d.sameArena, at: c.ship.position.toArray(), foe: d.foe.position.toArray(), foeDead: d.foe.dead, map: c.map, cls: c.shipClass, foeCls: d.foe.cls, ping: d.ping }; });
let [a, b] = await look();
ok(a.map === 'orbit' && b.map === 'orbit' && a.song === b.song, `same place, same song (${a.song})`);
ok(a.same && b.same, 'the rocks and wrecks are in the same places');
const rocks = await both(() => window.__vrstar.solids.providers.map((p) => { const s = p.snapshot(); return s.pos ? [...s.pos].slice(0, 3) : s.items.length ? [...(s.items[0].pos || s.items[0].center)] : []; }).flat().map(Math.round).join());
ok(rocks[0] === rocks[1] && rocks[0].length > 30, 'and a look at the lists themselves says so too');
ok(a.cls === 'talon' && b.cls === 'kestrel' && a.foeCls === 'kestrel' && b.foeCls === 'talon', 'each sees the other\'s ship');
const apart = Math.abs((b.beat - a.beat) * a.spb - (b.t - a.t) / 1000) * 1000; ok(apart < 25, `the beat is ${apart.toFixed(1)} ms apart`);
const gap = Math.hypot(...a.at.map((v, i) => v - b.at[i])); ok(gap > 1500, `they start ${Math.round(gap)} m apart`);

// --- flying: does each see the other where they are? ---
await both(() => { const c = window.__vrstar, u = c.flight.update; window.__stick = { throttle: 1, pitch: 0.25, yaw: 0.4 }; c.flight.update = (dt, ctl) => { if (window.__stick) Object.assign(ctl, window.__stick); u(dt, ctl); }; });
let worst = 0;
for (let i = 0; i < 12; i++) { await wait(400); [a, b] = await look(); const back = (b.t - a.t) / 1000 * 110; worst = Math.max(worst, Math.hypot(...a.at.map((v, k) => v - b.foe[k])) - Math.abs(back), Math.hypot(...b.at.map((v, k) => v - a.foe[k])) - Math.abs(back)); }
ok(worst < 12, `flying about, each ship is drawn within ${worst.toFixed(1)} m of where it really is`);

// --- shooting: park the guest in front of the host, fire on the beat with the real trigger ---
await both(() => { window.__stick = { throttle: 0, pitch: 0, yaw: 0 }; });
// (face to back, 180 m apart, somewhere with no rock near: the arena is a new one every time)
const park = async (order = [0, 1]) => {
  const y = await A.ev(() => { const c = window.__vrstar, v = c.ship.position.clone(); for (let y = 900; y < 3000; y += 20) { let clear = true; for (let z = 40; z > -240 && clear; z -= 10) clear = !c.solids.blocked(v.set(0, y, z), 35); if (clear) return y; } return 900; });
  await Promise.all([A, B].map((m, i) => m.ev(([y, i]) => { const c = window.__vrstar; window.__bumps = 0; if (!window.__counting) { window.__counting = true; c.entities.on('asteroidBump', () => window.__bumps++); } c.ship.position.set(0, y, i ? -180 : 0); c.ship.quaternion.identity(); c.flight.reset(); c.controls.throttle = 0; c.flight.state.speed = 0; c.player.protect = 0; }, [y, order[i]])));
};
await park(); await wait(900);
await B.ev(() => { window.__hits = []; window.__bolts = 0; const c = window.__vrstar; c.entities.on('playerHit', (e) => window.__hits.push(e.source === c.duel.foe)); c.entities.on('enemyFire', () => window.__bolts++); });
const fire = (n) => A.ev(async (n) => {   // (n shots, each pressed right on the beat)
  const c = window.__vrstar, u = c.rhythm.update, sees = { fire: false }; let left = n, last = -1;
  await new Promise((done) => { c.rhythm.update = (dt, ctx) => { const k = c.rhythm.clock(), x = (k.m - k.t0) / k.spb, near = Math.round(x); sees.fire = Math.abs(x - near) < 0.12 && near !== last; if (sees.fire) { last = near; left--; } const was = ctx.controls.fire; ctx.controls.fire = sees.fire; u(dt, ctx); ctx.controls.fire = was; if (left <= 0 && !sees.fire) { c.rhythm.update = u; done(); } }; });
}, n);
const own = () => Promise.all([A.ev(() => ({ s: window.__vrstar.duel.foe.shield, h: window.__vrstar.duel.foe.hull, dead: window.__vrstar.duel.foe.dead, lives: window.__vrstar.duel.foe.lives, kills: window.__vrstar.game.kills })), B.ev(() => { const p = window.__vrstar.player; return { s: p.defenses.shield, h: p.defenses.hull, dead: p.dead, lives: p.lives, hits: window.__hits.length, credited: window.__hits.every(Boolean), bolts: window.__bolts, max: p.defenses.maxShield }; })]);
await fire(2); await wait(700); let [sa, sb] = await own();
ok(sb.hits >= 2 && sb.credited && sb.s < sb.max && sb.bolts >= 2, `the guest sees the bolts and takes the damage ${JSON.stringify(sb)}`);
ok(Math.abs(sa.s - sb.s) < 1.5 && Math.abs(sa.h - sb.h) < 0.5, 'the host\'s target display agrees');
await fire(12); await B.until(() => window.__vrstar.player.dead, null, 5000).catch(() => {}); await wait(400);
[sa, sb] = await own(); ok(sb.dead && sa.dead && sb.lives === 1 && sa.lives === 1 && sa.kills === 1, `down it goes on both, one life left ${JSON.stringify([sa, sb])}`);
await A.until(() => !window.__vrstar.duel.foe.dead, null, 15000); await wait(300); [a, b] = await look(); const d2 = Math.hypot(...b.at.map((v, k) => v - a.foe[k])); ok(d2 < 60, `back on a new life, in the same place on both (${d2.toFixed(1)} m)`);

if (quest) {
  // the Quest shoots back, with its own trigger
  await wait(3200); await park([1, 0]); await wait(900);
  await B.ev(() => { const c = window.__vrstar; window.__log = []; for (const e of ['rhythmShot', 'rhythmMiss', 'rhythmJammed', 'fire', 'hit', 'rockHit']) c.entities.on(e, () => window.__log.push(e)); });
  const s0 = await A.ev(() => window.__vrstar.player.defenses.shield);
  await B.ev(async () => { const c = window.__vrstar, R = window.__iwer.controllers.right; let left = 3, last = -1; await new Promise((done) => { const f = () => { const k = c.rhythm.clock(), x = (k.m - k.t0) / k.spb, n = Math.round(x), on = Math.abs(x - n) < 0.12 && n !== last && left > 0; if (on) { last = n; left--; } R.updateButtonValue('trigger', on ? 1 : 0); if (left <= 0 && !on) done(); else requestAnimationFrame(f); }; f(); }); });
  await wait(800); const s1 = await A.ev(() => window.__vrstar.player.defenses.shield); ok(s1 < s0, `the Quest fires and the PC is hit (${s0} -> ${s1}) ${await B.ev(() => window.__log.join(' ') + ' dead ' + window.__vrstar.player.dead + ' foe at ' + window.__vrstar.ship.worldToLocal(window.__vrstar.duel.foe.position.clone()).toArray().map(Math.round) + (window.__vrstar.duel.foe.dead ? ' foe dead' : '') + ' bumps ' + window.__bumps)}`);
  ok(!errs.length, 'no page errors ' + [...new Set(errs)].slice(0, 4).join(' | ')); console.log(fails ? `${fails} FAILED` : 'all ok');
  await Promise.all([A.b.close(), B.b.close()]); process.exit(fails ? 1 : 0);
}

// --- the menu does not stop the duel, and the beat runs on ---
await A.key('Escape'); const b0 = (await look())[0].beat; await wait(800); [a, b] = await look();
ok(a.beat > b0 + 0.8, 'the menu is open and the song plays on'); await A.shot('menu');
await A.key('Escape');

// --- the last life: the host calls the result ---
await wait(3200); await park(); await wait(900); await B.ev(() => { window.__vrstar.player.protect = 0; }); await fire(16);
await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.game.state === 'duel' && window.__vrstar.duel.phase === 'lobby', null, 30000)));
const end = await both(() => ({ note: window.__vrstar.duel.note, wins: window.__vrstar.duel.wins }));
ok(end[0].note === 'You won!' && /other player won/.test(end[1].note) && end[0].wins[0] === 1 && end[1].wins[1] === 1, 'the host wins, the guest loses, both are back on the duel screen ' + JSON.stringify(end));
await wait(500); await A.shot('after');

// --- a rematch, and leaving half way ---
await A.until(() => window.__vrstar.duel.canStart); await A.ev(() => window.__vrstar.duel.start());
await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.rhythm.started, null, 180000))); [a, b] = await look();
const apart2 = Math.abs((b.beat - a.beat) * a.spb - (b.t - a.t) / 1000) * 1000; ok(a.same && b.same && apart2 < 25, `a rematch: same rocks, beat ${apart2.toFixed(1)} ms apart`);
await B.ev(() => window.__vrstar.openMenu(null)); await A.until(() => window.__vrstar.game.state === 'duel', null, 5000); ok(/left the match/.test(await A.ev(() => window.__vrstar.duel.note)), 'one leaves the match: the other is told, both still connected');
await B.p.close({ runBeforeUnload: true }); await A.until(() => window.__vrstar.duel.phase === 'off', null, 30000); ok(true, 'the guest closes the game: ' + await A.ev(() => window.__vrstar.duel.note));
await A.key('Escape'); await A.ev(() => window.__vrstar.openLobby()); await A.ev(() => window.__vrstar.launchMission()); await wait(1500);
ok(await A.ev(() => { const c = window.__vrstar; return c.game.state === 'playing' && !c.duel.on && !c.duel.holding && c.fighters.all[0].active && !c.fighters.all[0].remote; }), 'an ordinary skirmish afterwards has an AI in it again');

ok(!errs.length, 'no page errors ' + [...new Set(errs)].slice(0, 4).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok');
await Promise.all([A.b.close(), B.b.close()]); process.exit(fails ? 1 : 0);
