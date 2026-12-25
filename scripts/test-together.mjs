// Another player as a wingman in your campaign (src/net/campaign.js): B owns the campaign and invites, A joins and flies a squad mate; A's machine does the AI.
//   node scripts/test-together.mjs      What it needs, QUEST=1 (the owner is an emulated Quest) and SHOTS=dir: see two-machines.mjs.
import { A, B, both, ok, wait, fire, done } from './two-machines.mjs';

const state = (m) => m.ev(() => { const c = window.__vrstar, r = c.run; return { s: c.game.state, role: c.duel.role, phase: c.duel.phase, note: c.duel.note, news: c.duel.campaign.news, mode: c.runScreen.mode, mate: r.data && r.mate() && { ...r.mate() }, money: r.data && r.currentMoney(), last: r.last && r.last.outcome, patch: r.data && r.data.patch.map((w) => w.name), cls: c.shipClass }; });
const flying = () => Promise.all([A, B].map((m) => m.until(() => window.__vrstar.duel.on && window.__vrstar.game.state === 'playing', null, 180000)));
const beat = () => Promise.all([A, B].map((m) => m.until(() => window.__vrstar.rhythm.started && !window.__vrstar.duel.holding, null, 60000)));
const home = () => Promise.all([A.until(() => window.__vrstar.game.state === 'duel' && window.__vrstar.duelScreen.where === 'wing', null, 40000), B.until(() => window.__vrstar.game.state === 'run' && !window.__vrstar.run.inMission, null, 40000)]);
const cast = () => both(() => window.__vrstar.fighters.all.filter((f) => f.active).map((f) => [f.cls, f.team, Math.round(f.maxHull)].join()));
const fly = (kind) => B.ev((kind) => { const r = window.__vrstar.run, n = r.available()[0]; n.kind = kind; r.flyMission(n); }, kind);
// Everybody keeps their shields, on the machine that flies them, unless their place is in __soft
const steady = () => both(() => { const c = window.__vrstar; window.__soft = []; if (window.__steady) return; window.__steady = true; c.entities.add({ update() { if (window.__soft === 'all') return; c.fighters.all.forEach((f, i) => { if (f.active && !f.remote && !f.dead && !window.__soft.includes(i)) f.defenses.reset(); }); if (!c.player.dead && !window.__soft.includes('me')) c.player.defenses.shield = c.player.defenses.maxShield; } }); });
const die = (m) => m.ev(() => { window.__soft = 'all'; const p = window.__vrstar.player; p.protect = 0; p.hit(9999, p.position.clone(), {}); window.__soft = []; return p.dead; });
const winIt = () => A.ev(() => { window.__soft = 'all'; const c = window.__vrstar; for (const f of c.fighters.all) if (f.active && !f.remote && f.team !== c.player.team && !f.dead) f.hit(99999, f.position.clone(), { source: c.player }); });

// --- the invitation ---
await B.ev(() => { const c = window.__vrstar; c.run.newRun(); c.run.data.story = []; c.run.takeReward(null); c.run.data.pending = null; c.openTitle(); c.game.state = 'run'; c.runScreen.show('map'); }); await wait(900);
if (process.env.QUEST) { await B.p.click('#VRButton', { force: true }); await B.until(() => window.__vrstar.renderer.xr.isPresenting); await B.frames(); await B.ev(() => window.__vrstar.runScreen.openInvite()); } else await B.key('KeyI');
await B.until(() => window.__vrstar.duel.code); const code = await B.ev(() => window.__vrstar.duel.code); ok(/^\d{4}$/.test(code), 'INVITE on the map gives a code: ' + code);
await B.shot('invite');
await A.key('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); await A.until(() => window.__vrstar.game.state === 'duel');
await A.key('ArrowRight', 'Enter'); await A.key(...code.split('').map((d) => 'Digit' + d), 'Enter');
await A.until(() => window.__vrstar.duelScreen.where === 'wing'); await wait(500);
let [a, b] = [await state(A), await state(B)];
ok(a.role === 'wing' && b.role === 'owner' && (await both(() => window.__vrstar.duel.guest)).join() === 'false,true', 'the other machine is the wingman, and has the clock and the AI');
ok(b.mate && b.mate.ship === 'kestrel' && b.patch.length === 1, 'nobody to fly with yet: a wingman in an Arp turns up: ' + b.news);
await B.shot('invited'); await B.key(...(process.env.QUEST ? [] : ['KeyI'])); if (process.env.QUEST) await B.ev(() => window.__vrstar.runScreen.show('map'));

// --- the picture of the map, and pointing at it ---
await A.until(() => window.__vrstar.duel.campaign.seen, null, 15000); await wait(1500);
const pic = await A.ev(() => { const im = window.__vrstar.duel.campaign.seen; return [im.width, im.height, im.src.length, window.__vrstar.duel.campaign.at]; });
ok(pic[0] === 960 && pic[1] === 720 && pic[3].on === 'map' && pic[3].mate.ship === 'kestrel', `the wingman sees the owner's map (${Math.round(pic[2] / 1000)} kB)`);
await A.ev(() => window.__vrstar.duel.campaign.point(0.5, 0.4)); await B.until(() => window.__vrstar.duel.campaign.marker); await wait(900);
ok(true, 'and can point at it'); await B.shot('pointed'); await A.shot('wing-map');

// --- the hangar's button ---
const hang = await B.ev(() => { const c = window.__vrstar, r = c.run; r.addShip('talon'); c.runScreen.show('hangar'); const h = c.runScreen.hangar, own = r.reserves()[0]; h.reset(); h.move(0, 1); const b = h.rows().bottom.find((x) => x.label === 'CONNECT PLAYER 2'); if (!b) return null; b.do(); return [h.picked === own.id, r.mate().id === own.id, h.rows().bottom.some((x) => x.label === 'PLAYER 2 FLIES IT')]; });
ok(hang && hang.every(Boolean), 'CONNECT PLAYER 2 in the hangar puts them in another ship ' + JSON.stringify(hang)); await wait(500); await B.shot('hangar');
await B.ev(() => { const r = window.__vrstar.run; r.setMate(r.data.patch[0].id); r.reserves()[0].hull = 0.5; r.save(); window.__vrstar.runScreen.show('map'); });

// --- a skirmish for two ---
await fly('skirmish'); await flying(); await steady();
let [ca, cb] = await cast();
ok(ca.length === cb.length && ca.slice(1).join('|') === cb.slice(1).join('|'), `the same pilots on both: ${ca.slice(1).join(' | ')}`);
ok((await both(() => window.__vrstar.fighters.all.filter((f) => f.active && !f.remote).length)).join() === `${ca.length - 1},0`, 'the wingman\'s machine flies all the AI ships, the owner\'s none');
[a, b] = [await state(A), await state(B)]; ok(a.cls === 'kestrel' && (await both(() => window.__vrstar.duel.foe.cls)).join() === `${b.cls},kestrel`, `the wingman flies the Arp, the owner a ${b.cls}`);
const own = await both(() => { const f = window.__vrstar.fighters.all.find((x) => (x.runTag || '').startsWith('ship:')); return f && +(f.hull / f.maxHull).toFixed(2); }); ok(Math.abs(own[0] - 0.5) < 0.02 && Math.abs(own[1] - 0.5) < 0.05, 'your other ship brings its damage along: ' + own);
await beat(); ok((await both(() => window.__vrstar.duel.sameArena)).every(Boolean), 'the same arena on both');
const beats = await both(() => { const k = window.__vrstar.rhythm.clock(); return [performance.timeOrigin + performance.now(), (k.m - k.t0) / k.spb, k.spb]; });
const apart = (([ta, xa, s], [tb, xb]) => { const d = xb - xa - (tb - ta) / 1000 / s; return Math.abs(d) * s * 1000; })(beats[0], beats[1]); ok(apart < 60, `the same beat on both, within ${apart.toFixed(0)} ms`);

// --- pay ---
const foeAt = ca.findIndex((c, i) => i > 0 && c.includes('team2'));
await A.ev((i) => { const c = window.__vrstar; window.__pin = i; const v = c.ship.position.clone(); c.entities.add({ update() { if (window.__pin === null) return; const f = c.fighters.all[window.__pin]; if (!f || f.dead) return; const s = window.__by === 'owner' ? c.duel.foe : c.ship; v.set(0, 0, -150).applyQuaternion(s.quaternion); f.position.copy(s.position).add(v); f.vel.set(0, 0, 0); f.velocity.set(0, 0, 0); f.nudge.set(0, 0, 0); f.speed = 0; } }); }, foeAt);
const park = (m, x) => m.ev((x) => { const c = window.__vrstar, v = c.ship.position.clone(); let y = 900; for (; y < 3000; y += 20) { let clear = true; for (let z = 40; z > -240 && clear; z -= 10) clear = !c.solids.blocked(v.set(x, y, z), 35); if (clear) break; } window.__parkAt = [x, y, 0]; if (!window.__parker) { window.__parker = true; c.entities.add({ update() { if (window.__parkAt) { c.ship.position.fromArray(window.__parkAt); c.ship.quaternion.identity(); c.flight.reset(); c.controls.throttle = 0; c.flight.state.speed = 0; } } }); } }, x);
await park(A, 0); await park(B, 600); await wait(1200);
let was = (await state(B)).money; await fire(A, 3); await wait(600); let now = (await state(B)).money;
ok(now > was, `the wingman's hits pay into the owner's purse (${was} -> ${now})`);
await A.ev(() => { window.__by = 'owner'; }); await wait(800); was = now;
const shield = () => A.ev((i) => { const f = window.__vrstar.fighters.all[i]; return f.shield + f.hull; }, foeAt);
await A.ev((i) => { window.__soft = [i]; }, foeAt); const s0 = await shield(); await fire(B, 1); await wait(600); const s1 = await shield(); now = (await state(B)).money;
ok(s1 < s0 && now > was, `the owner's hits count on the other machine (${s0.toFixed(1)} -> ${s1.toFixed(1)}) and pay (${was} -> ${now})`);
await A.ev(() => { window.__pin = null; }); await both(() => { window.__parkAt = null; });

// --- a pause holds up both games ---
const clocks = () => both(() => { const c = window.__vrstar, k = c.rhythm.clock(); return [c.elapsed, (k.m - k.t0) / k.spb]; });
if (process.env.QUEST) await B.ev(() => window.__vrstar.pauseMenu ? window.__vrstar.pauseMenu.pause(true) : window.__vrstar.duel.pause(true)); else await B.key('Escape');
await wait(700); const c0 = await clocks(); await wait(1500); const c1 = await clocks();
ok((await both(() => window.__vrstar.duel.frozen)).every(Boolean) && c1.every((c, i) => c[0] === c0[i][0] && Math.abs(c[1] - c0[i][1]) < 0.05), `a pause stops both games and both songs ${JSON.stringify([c0, c1])}`);
await A.shot('paused');
if (process.env.QUEST) await B.ev(() => { const c = window.__vrstar; if (c.pauseMenu) c.pauseMenu.resume(); else c.duel.pause(false); }); else await B.key('Escape');
await wait(3000); const c2 = await clocks(); ok(c2.every((c, i) => c[0] > c1[i][0] && c[1] > c1[i][1]), 'and both go on');
const again = await both(() => { const k = window.__vrstar.rhythm.clock(); return [performance.timeOrigin + performance.now(), (k.m - k.t0) / k.spb, k.spb]; }); const gap = Math.abs(again[1][1] - again[0][1] - (again[1][0] - again[0][0]) / 1000 / again[0][2]) * again[0][2] * 1000; ok(gap < 90, `still on the same beat, within ${gap.toFixed(0)} ms`);

// --- the wingman is shot down: another ship of the squad ---
await A.shot('fight-wing'); await B.shot('fight-owner');
const lostName = (await state(B)).mate.name;
await die(A); await wait(700); ok(await B.ev(() => window.__vrstar.duel.foe.dead && !window.__vrstar.match.over), 'the wingman goes down on both, and the fight goes on');
await A.until(() => !window.__vrstar.player.dead, null, 20000); await wait(800);
let x = await both(() => { const c = window.__vrstar; return { cls: c.shipClass, foe: c.duel.foe.cls, tag: c.duel.foe.runTag, dead: c.duel.foe.dead, at: c.ship.position.toArray(), foeAt: c.duel.foe.position.toArray() }; });
ok(x[0].cls === 'talon' && x[1].foe === 'talon' && x[1].tag.startsWith('ship:') && !x[1].dead && Math.hypot(...x[0].at.map((v, i) => v - x[1].foeAt[i])) < 60, 'and takes over your other ship: ' + JSON.stringify([x[0].cls, x[1].tag]));
await die(A); await A.until(() => window.__vrstar.player.spectator, null, 20000); await wait(400);
ok(await both(() => !window.__vrstar.match.over).then((r) => r.every(Boolean)) && await B.ev(() => window.__vrstar.duel.foe.out), 'nobody left to fly: they watch, and it is not over');

// --- won: the losses are in the owner's save ---
await winIt(); await home(); await wait(600); b = await state(B);
const kept = await B.ev(() => { const d = JSON.parse(localStorage.getItem('vrstar.run')); return { fleet: d.fleet.map((s) => s.ship), patch: d.patch.map((w) => w.name), money: d.money, news: window.__vrstar.run.last.fleet }; });
ok(b.last === 'win' && kept.fleet.length === 1 && !kept.patch.includes(lostName) && kept.money > 100, 'the mission is won, both lost ships are gone from the save: ' + JSON.stringify(kept));
ok((await A.ev(() => localStorage.getItem('vrstar.run'))) === null, 'the wingman\'s own campaign is left alone');
await A.shot('wing-result');

// --- nobody in the squad and the free one is spent: the owner flies alone, the wingman waits ---
const toMap = () => B.ev(() => { const c = window.__vrstar; c.run.data.story = []; c.run.data.pending = null; c.runScreen.show('map'); });
await toMap(); await wait(500); ok(!(await state(B)).mate, 'the free wingman comes once a run');
await B.ev(() => { const r = window.__vrstar.run; r.addWingman({ name: 'TEMPO', ship: 'talon', pilot: 'ace' }); r.data.relics.teleporter = true; r.addShip('kestrel'); });
await fly('timetrial'); await B.until(() => window.__vrstar.game.state === 'playing', null, 180000); await A.until(() => window.__vrstar.duel.campaign.at.on === 'mission', null, 15000).catch(() => {});
a = await A.ev(() => window.__vrstar.duel.campaign.at); ok(a.on === 'mission' && !(await A.ev(() => window.__vrstar.duel.on)), 'a ring trial is flown alone: the wingman is told ' + JSON.stringify(a)); await A.shot('wing-waits');
await B.ev(() => window.__vrstar.openMenu(null)); await home(); await toMap();

// --- an ace duel for two; then the wingman walks out: it was never flown ---
const at0 = await B.ev(() => window.__vrstar.run.data.current);
await fly('aceduel'); await flying(); await steady(); await beat(); [ca, cb] = await cast();
ok(ca.filter((c) => c.includes('team2')).length === 2 && ca.slice(1).join('|') === cb.slice(1).join('|'), 'an ace duel for two has one more enemy: ' + ca.join(' | '));
const names = await both(() => window.__vrstar.fighters.all.filter((f) => f.active && f.team !== window.__vrstar.player.team).map((f) => f.name).join()); ok(names[0] === names[1], 'the ace has the same name on both: ' + names[0]);
await A.ev(() => window.__vrstar.openMenu(null)); await home(); b = await state(B);
ok(b.mode === 'map' && /never flown/.test(b.news) && (await B.ev(() => window.__vrstar.run.data.current)) === at0, 'the wingman leaves: back on the map, the mission still open: ' + b.news);

// --- the TELEPORTER: the owner takes their own free ship first, then the wingman's ---
await B.ev(() => { const r = window.__vrstar.run; r.setMate(r.reserves()[0].id); r.addShip('talon'); });
await fly('strike'); await flying(); await steady(); await beat();
const mateCls = (await state(A)).cls;
await die(B); await B.until(() => !window.__vrstar.player.dead && window.__vrstar.match.phase === 'alive', null, 20000); await wait(800);
x = await both(() => { const c = window.__vrstar; return { cls: c.shipClass, foe: c.duel.foe.cls, dead: c.player.dead, foeDead: c.duel.foe.dead }; });
ok(x[1].cls === x[0].foe && !x[0].dead && !x[0].foeDead && x[0].cls === mateCls, 'the owner goes down and jumps into a ship of their own; the wingman flies on: ' + JSON.stringify(x));
await die(B); await A.until(() => window.__vrstar.player.dead, null, 20000); await A.until(() => !window.__vrstar.player.dead, null, 20000); await wait(800);
x = await both(() => { const c = window.__vrstar; return { cls: c.shipClass, foe: c.duel.foe.cls, dead: c.player.dead, foeDead: c.duel.foe.dead, lost: c.run.mission && [...c.run.mission.lost], tag: c.duel.foe.runTag }; });
ok(x[1].cls === mateCls && x[0].foe === mateCls && !x.some((s) => s.dead || s.foeDead) && x[1].tag.startsWith('wing:') && x[1].lost.length === 2, 'down again: they take the wingman\'s ship, who goes on in TEMPO\'s: ' + JSON.stringify(x));
// the destroyer's shells are seen on both machines
await B.ev(() => { window.__shells = 0; const g = window.__vrstar.turretGuns, s = g.show; g.show = (...a) => { window.__shells++; return s(...a); }; });
await A.ev(() => { const c = window.__vrstar, f = c.fighters.all.find((q) => q.active && q.cls !== 'talon' && c.CONFIG.classes.list[q.cls].capital); c.turretGuns.fireAI(f.position.clone(), f.forward.clone(), f.velocity, 1, f); }); await wait(500);
ok(await B.ev(() => window.__shells > 0), 'the owner sees the destroyer\'s shells');

// --- the owner is out: the run is over ---
await B.ev(() => { window.__vrstar.run.data.relics = {}; window.__vrstar.player.lives = 1; }); await die(B); await home(); b = await state(B); a = await state(A);
ok(b.last === 'lose' && /down/.test(a.note), 'the owner is down with no ship left: the run is over, the wingman is told: ' + a.note);
await A.ev(() => window.__vrstar.duel.leave()); await B.until(() => window.__vrstar.duel.phase === 'off', null, 20000); b = await state(B); ok(!!b.note && !b.role, 'the wingman disconnects: ' + b.note);
await done();
