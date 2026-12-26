// Several players on one device (run/profiles.js, playersScreen.js): what is kept apart, what is shared, names by board and by typing, delete,
// a full or damaged storage, and a change of players that was cut short. Needs vite on :5199 and PW_PATH. node scripts/test-profiles.mjs [outdir]
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp/profiles'; (await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 800, height: 600 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }, J = JSON.stringify;
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
const frames = (n = 3) => ev((n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);
const key = async (...ks) => { for (const k of ks) { await frames(); await p.keyboard.down(k); await frames(); await p.keyboard.up(k); await frames(); } };
const ready = async () => { await p.waitForFunction(() => window.__vrstar && window.__vrstar.playersScreen, null, { timeout: 60000 }); await wait(1500); };
const st = () => ev(() => { const c = window.__vrstar, s = c.playersScreen; return { state: c.game.state, page: s.page, name: s.name, note: s.note, sel: s.sel, who: c.profiles.current.name, players: c.profiles.list.map((x) => x.name), xp: c.run.career.xp, ships: c.run.vault.ships.length, mates: c.run.people.roster.length, save: c.run.hasSave(), mix: c.mix.pos('campaign', c.mix.channels[0].id), learnt: localStorage.getItem('vrstar.tutorialDone'), sound: localStorage.getItem('vrstar.rhythmLatency') }; });
const press = async (id) => { await ev((id) => window.__vrstar.playersScreen.press(id), id); await frames(3); return st(); };
await p.goto('http://127.0.0.1:5199/?once'); await ready(); await ev(() => localStorage.clear()); await p.reload(); await ready();

// one player, with some progress; nothing about players is stored until there is a second one
let s = await st(); ok(s.state === 'title' && s.who === 'PLAYER 1' && await ev(() => localStorage.getItem('vrstar.profiles')) === null, 'you start as PLAYER 1, and nothing is stored for it');
await ev(() => {
  const c = window.__vrstar; localStorage.setItem('vrstar.career', J({ v: 1, xp: 700 })); localStorage.setItem('vrstar.vault', J({ v: 1, nextId: 2, ships: [{ id: 1, ship: 'talon', items: {} }] }));
  localStorage.setItem('vrstar.tutorialDone', '1'); localStorage.setItem('vrstar.rhythmLatency', '42'); c.run.reload(); c.mix.set('campaign', c.mix.channels[0].id, c.mix.step('campaign', c.mix.channels[0].id) + 1); c.run.newRun(); c.run.save(); c.openTitle();
  function J(x) { return JSON.stringify(x); }
});
const mine = await st(); ok(mine.xp === 700 && mine.ships === 1 && mine.save && mine.mix === 1, 'PLAYER 1 has progress ' + J(mine));
await wait(500); await p.screenshot({ path: out + '/title.png' });
await key('ArrowRight', 'ArrowDown', 'Enter'); s = await st(); ok(s.state === 'players' && s.sel === 'p1', 'the name on the title screen opens the players'); 

// a new player starts from nothing; the settings of the device stay
s = await press('new'); ok(s.page === 'name' && s.name === 'PLAYER 2', 'NEW PLAYER asks for a name');
await p.keyboard.type('Bob w'); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await frames(); s = await st(); ok(s.name === 'BOB' && s.state === 'players', 'typed on the keyboard: ' + s.name); await wait(400); await p.screenshot({ path: out + '/name.png' });
await p.keyboard.press('Enter'); await frames(); s = await st();
ok(s.page === 'list' && s.who === 'BOB' && s.players.join() === 'PLAYER 1,BOB', 'both are there, BOB is playing');
ok(!s.xp && !s.ships && !s.save && !s.mix && s.learnt === null && s.sound === '42', 'BOB starts from nothing; the sound delay is shared ' + J(s)); await wait(400); await p.screenshot({ path: out + '/players.png' });
await ev(() => { localStorage.setItem('vrstar.career', '{"v":1,"xp":50}'); window.__vrstar.run.reload(); });
s = await press('p1'); ok(s.state === 'title' && s.who === 'PLAYER 1' && J([s.xp, s.ships, s.save, s.mix, s.learnt]) === J([mine.xp, mine.ships, mine.save, mine.mix, mine.learnt]), 'back to PLAYER 1: everything is as it was');
await p.reload(); await ready(); s = await st(); ok(s.who === 'PLAYER 1' && s.xp === 700 && s.players.length === 2, 'and after a reload');
// the campaign's own reset and backup touch only the one playing
await ev(async () => { const c = window.__vrstar, S = await import('/src/run/saves.js'); S.applyBackup({}); c.run.reload(); c.openPlayers(); }); s = await st(); ok(s.xp === 0, '(PLAYER 1 resets their progress)');
s = await press('p2'); ok(s.who === 'BOB' && s.xp === 50, 'BOB still has theirs');

// a name from the board
await ev(() => window.__vrstar.openPlayers()); await press('rename'); await key('ArrowRight', 'Enter', 'ArrowRight', 'Enter'); s = await st(); ok(s.name === 'BC', 'letters picked from the board, by arrows and Enter: ' + s.name);
await press('del'); await press('kZ'); s = await press('done'); ok(s.players.join() === 'PLAYER 1,BZ', 'renamed: ' + s.players);
// no room in the browser's storage: nothing changes
await ev(() => window.__vrstar.openPlayers()); await press('p1');
await ev(() => { const f = window.__real = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'vrstar.career' && v.includes('50')) { if (!window.__once) { window.__once = 1; throw new Error('full'); } } return f.call(this, k, v); }; });
await ev(() => window.__vrstar.openPlayers()); s = await press('p2'); ok(s.who === 'PLAYER 1' && /Nothing was changed/.test(s.note || ''), 'the browser refuses half-way: PLAYER 1 goes on playing, and it says so ' + J(s.note));
await ev(() => { Storage.prototype.setItem = window.__real; }); s = await press('p2'); ok(s.who === 'BZ' && s.xp === 50, '...and later it works, with nothing lost');
// a change of players cut short by a closed page is finished at the next start
await ev(() => { const d = JSON.parse(localStorage.getItem('vrstar.profiles')); d.list[0].data = { 'vrstar.career': '{"v":1,"xp":333}' }; d.list[1].data = { 'vrstar.career': localStorage.getItem('vrstar.career') }; d.active = 1; d.pending = true; localStorage.setItem('vrstar.profiles', JSON.stringify(d)); });
await p.reload(); await ready(); s = await st(); ok(s.who === 'PLAYER 1' && s.xp === 333, 'cut short: finished at the next start');
await ev(() => window.__vrstar.openPlayers()); s = await press('p2'); ok(s.xp === 50, '...and the other one lost nothing');

// delete: asks first; a double click is not a yes; the last player cannot go; six at most
await ev(() => window.__vrstar.openPlayers()); s = await press('delete'); ok(s.players.length === 2 && /loses everything/.test(s.note), 'DELETE asks first: ' + s.note); await press('rename'); await press('done');
await ev(() => { const s = window.__vrstar.playersScreen; s.press('delete'); s.press('delete'); }); s = await st(); ok(s.players.length === 2, 'a double click deletes nobody');
await wait(900); s = await press('delete'); ok(s.players.join() === 'PLAYER 1' && s.who === 'PLAYER 1' && s.xp === 333, 'pressed again: gone, and PLAYER 1 plays on ' + J(s.note));
ok(!(await ev(() => window.__vrstar.playersScreen.ids())).includes('delete'), 'the last player cannot be deleted');
for (let i = 0; i < 5; i++) { await press('new'); await press('done'); } s = await st(); ok(s.players.length === 6 && !(await ev(() => window.__vrstar.playersScreen.ids())).includes('new'), 'six players at most: ' + s.players); await wait(400); await p.screenshot({ path: out + '/six.png' });
await key('Escape'); s = await st(); ok(s.state === 'title', 'Esc: the title screen');
await ev(() => localStorage.setItem('vrstar.profiles', '{oops')); await p.reload(); await ready(); s = await st(); ok(s.players.length === 1 && await ev(() => localStorage.getItem('vrstar.profiles.damaged')) === '{oops', 'a damaged list: the game starts, a copy is kept');
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
