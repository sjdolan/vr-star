// TWO PLAYERS, side by side against the AI (src/net/coop.js): the host flies every AI ship, the guest's machine only shows them.
//   node scripts/test-coop.mjs      What it needs, QUEST=1 and SHOTS=dir: see two-machines.mjs.
import { A, B, both, ok, wait, connect, fire, done } from './two-machines.mjs';

await connect();
await A.ev(() => window.__vrstar.duel.change({ mode: 'coop', map: 'orbit', wingmen: 2, foes: 4 })); await wait(300);
ok((await B.ev(() => window.__vrstar.duel.them.setup.mode)) === 'coop', 'the guest sees that it is side by side');
await A.shot('coop-host'); await B.shot('coop-guest');
await A.key('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter');
await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.duel.on && window.__vrstar.game.state === 'playing', null, 180000)));

// --- the same ships on both, in the same places ---
const cast = () => both(() => window.__vrstar.fighters.all.filter((f) => f.active).map((f) => [f.cls, f.team, f.kind].join()));
let [ca, cb] = await cast();
ok(ca.length === 7 && ca.slice(1).join('|') === cb.slice(1).join('|') && ca[0].includes('team1') && cb[0].includes('team1'), 'two players, two wingmen and four enemies, the same on both: ' + ca.slice(1).join(' | '));
ok((await both(() => window.__vrstar.fighters.all.filter((f) => f.active && !f.remote).length)).join() === '6,0', 'the host flies all six AI ships, the guest none');
// nobody is to win while we look around: everyone keeps their shields
await both(() => { const c = window.__vrstar; window.__safe = true; window.__log = { hits: 0, ai: 0, fires: 0, foreign: 0 }; c.entities.add({ update() { if (!window.__safe) return; for (const f of c.fighters.all) if (f.active && !f.remote && !f.dead) f.defenses.reset(); if (!c.player.dead) c.player.defenses.reset(); } }); c.entities.on('enemyFire', () => window.__log.fires++); c.entities.on('playerHit', (e) => { window.__log.hits++; if (e.source && e.source !== c.duel.foe) window.__log.ai++; }); });
const still = await A.ev(async () => { const c = window.__vrstar, f = c.fighters.all[3]; if (!c.duel.holding) return null; const a = f.position.clone(); await new Promise((r) => setTimeout(r, 400)); return c.duel.holding ? f.position.distanceTo(a) : null; });
ok(still === null || still < 0.01, 'the AI waits for the first beat too ' + (still === null ? '(missed the moment)' : ''));
await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.rhythm.started && !window.__vrstar.duel.holding, null, 180000)));

// each machine writes down where its AI ships are, frame by frame; then the guest's list is held against the host's at the same moments
await both(() => { const c = window.__vrstar; window.__track = []; c.entities.add({ update() { if (window.__track.length < 400) window.__track.push([performance.timeOrigin + performance.now(), c.fighters.all.slice(1, 7).map((f) => f.position.toArray())]); } }); });
await wait(8000); const [ta, tb] = await both(() => window.__track), off = [];
for (const [t, ships] of tb) { const i = ta.findIndex((e) => e[0] >= t); if (i < 1) continue; const [p, q] = [ta[i - 1], ta[i]], u = (t - p[0]) / (q[0] - p[0]); ships.forEach((s, k) => off.push(Math.hypot(...s.map((v, d) => p[1][k][d] + (q[1][k][d] - p[1][k][d]) * u - v)))); }
off.sort((x, y) => x - y); const mid = (p) => off[Math.floor(off.length * p)];
ok(off.length > 500 && mid(0.95) < 4, `the AI ships are where the host has them: half within ${mid(0.5).toFixed(1)} m, 95% within ${mid(0.95).toFixed(1)} m`);

// --- the AI's shots, seen and felt by the guest (every enemy is told to go for the guest) ---
await A.ev(() => { const c = window.__vrstar; c.entities.add({ update() { if (window.__hunt === false) return; for (const f of c.fighters.all.slice(3, 7)) { f.focus = c.duel.foe; f.focusMul = 0.001; } } }); });
await B.until(() => window.__log.ai > 0, null, 45000).catch(() => {});
const log = await B.ev(() => window.__log); ok(log.fires > 5 && log.ai > 0, `the guest sees the AI shoot (${log.fires}) and gets hit by it (${log.ai})`);
await A.ev(() => { window.__hunt = false; for (const f of window.__vrstar.fighters.all) f.focus = null; });

// --- the guest's shots on an AI ship: the host keeps the score ---
await A.ev(() => { const c = window.__vrstar; window.__pin = 3; const v = c.ship.position.clone(); c.entities.add({ update() { if (window.__pin === null) return; const f = c.fighters.all[window.__pin], g = c.duel.foe; if (f.dead) return; v.set(0, 0, -150).applyQuaternion(g.quaternion); f.position.copy(g.position).add(v); f.vel.set(0, 0, 0); f.velocity.set(0, 0, 0); f.nudge.set(0, 0, 0); f.speed = 0; } }); });
const y = await B.ev(() => { const c = window.__vrstar, v = c.ship.position.clone(); let y = 900; for (; y < 3000; y += 20) { let clear = true; for (let z = 40; z > -240 && clear; z -= 10) clear = !c.solids.blocked(v.set(0, y, z), 35); if (clear) break; } c.entities.add({ update() { if (window.__park) { c.ship.position.set(0, y, 0); c.ship.quaternion.identity(); c.flight.reset(); c.controls.throttle = 0; c.flight.state.speed = 0; } } }); window.__park = true; return y; });
await A.ev(() => { window.__safe = false; const c = window.__vrstar; c.entities.add({ update() { c.player.defenses.reset(); for (const i of [1, 2, 4, 5, 6]) if (window.__keep !== false && !c.fighters.all[i].dead) c.fighters.all[i].defenses.reset(); } }); });
await wait(1200); const max = await A.ev(() => window.__vrstar.fighters.all[3].maxShield);
const foe3 = () => both(() => { const f = window.__vrstar.fighters.all[3]; return { s: f.shield, h: f.hull, dead: f.dead, out: f.out, kills: window.__vrstar.game.kills }; });
await fire(B, 1); await wait(500); let [fa, fb] = await foe3();
ok(fa.s < max && Math.abs(fa.s - fb.s) < 2.5, `the guest's hit counts on the host ${JSON.stringify([fa, fb])}`);
for (let i = 0; i < 6 && !(await foe3())[0].dead; i++) await fire(B, 5);
await wait(500); [fa, fb] = await foe3();
ok(fa.out && fb.out && fb.kills === 1 && fa.kills === 0, `shot down on both, and it is the guest's kill ${JSON.stringify([fa, fb])}`);
await A.ev(() => { window.__pin = null; });

// --- the guest is shot down: a wingman's ship becomes theirs ---
const die = (m) => m.ev(() => { window.__safe = false; const p = window.__vrstar.player; p.protect = 0; p.hit(9999, p.position.clone(), {}); return p.dead; });
const crew = () => both(() => { const c = window.__vrstar, w = c.fighters.all.slice(1, 3); return { left: w.filter((f) => f.active && !f.dead).length, cls: c.shipClass, other: c.duel.foe.cls, dead: c.player.dead, otherDead: c.duel.foe.dead, at: c.ship.position.toArray(), otherAt: c.duel.foe.position.toArray(), ships: c.ships.length, spec: c.player.spectator }; });
await B.ev(() => { window.__park = false; }); await B.shot('coop-fight');
await die(B); await wait(600); let [x, z] = await crew(); ok(z.dead && x.otherDead && x.left === 2, 'the guest goes down on both machines');
await B.until(() => !window.__vrstar.player.dead, null, 20000); await wait(700); [x, z] = await crew();
const gap = Math.hypot(...z.at.map((v, i) => v - x.otherAt[i]));
ok(x.left === 1 && z.left === 1 && x.other === z.cls && !x.otherDead && gap < 40 && x.ships === 7 && z.ships === 7, `and flies on in a wingman's ship: ${z.cls}, one wingman left, ${gap.toFixed(1)} m between the two views of it`);
// --- the host too, then nobody is left for the guest ---
await A.ev(() => { window.__keep = false; const c = window.__vrstar, r = c.player.defenses.reset; c.player.defenses.reset = () => { if (!c.player.dead) r(); }; }); await die(A);
await A.until(() => !window.__vrstar.player.dead, null, 20000); await wait(600); [x, z] = await crew();
ok(x.left === 0 && z.left === 0 && z.other === x.cls && !z.otherDead, `the host takes over the last one (${x.cls})`);
await die(B); await B.until(() => window.__vrstar.player.spectator, null, 20000); await wait(500);
ok(await A.ev(() => window.__vrstar.duel.foe.out && window.__vrstar.duel.on && !window.__vrstar.match.over), 'none left: the guest watches, and the fight goes on');
const moving = await B.ev(async () => { const f = window.__vrstar.fighters.all.find((q, i) => i > 2 && q.active && !q.dead); if (!f) return -1; const a = f.position.clone(); await new Promise((r) => setTimeout(r, 1000)); return f.position.distanceTo(a); }); ok(moving > 5, `the guest still sees the AI fly (${moving.toFixed(0)} m in a second)`);

// --- won together ---
await A.ev(() => { const c = window.__vrstar; for (const f of c.fighters.all.slice(3)) if (f.active && !f.dead) f.hit(9999, f.position.clone(), { source: c.player }); });
const lobby = () => Promise.all([A, B].map((m) => m.until(() => window.__vrstar.game.state === 'duel' && window.__vrstar.duel.phase === 'lobby', null, 30000)));
await lobby(); let end = await both(() => ({ note: window.__vrstar.duel.note, wins: window.__vrstar.duel.wins }));
ok(end.every((e) => /together/.test(e.note) && e.wins[0] === 1), 'all enemies down: both have won ' + JSON.stringify(end));

// --- a rematch without wingmen, lost; then one against one still works ---
await A.ev(() => window.__vrstar.duel.change({ wingmen: 0, foes: 2 })); await A.until(() => window.__vrstar.duel.canStart); await A.ev(() => window.__vrstar.duel.start());
await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.duel.on && window.__vrstar.rhythm.started, null, 180000)));
ok((await cast()).every((c) => c.length === 3), 'again, without wingmen, against two');
await die(A); await wait(300); await die(B); await lobby(); end = await both(() => ({ note: window.__vrstar.duel.note, wins: window.__vrstar.duel.wins }));
ok(end.every((e) => /enemy won/.test(e.note) && e.wins[1] === 1), 'both down and no wingmen: lost ' + JSON.stringify(end));
await A.ev(() => window.__vrstar.duel.change({ mode: 'duel' })); await A.until(() => window.__vrstar.duel.canStart); await A.ev(() => window.__vrstar.duel.start());
await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.duel.on && window.__vrstar.rhythm.started, null, 180000)));
ok((await cast()).every((c) => c.length === 1 && c[0].includes('team2')), 'and one against one afterwards has only the two of you');
await done();
