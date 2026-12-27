// CROSSFIRE with two players (src/run/crossfire.js, src/net/duel.js): B owns the campaign, A is the wingman, and A's machine has the AI.
//   node scripts/test-crossfire-together.mjs      What it needs: see two-machines.mjs.
import { A, B, both, ok, wait, done } from './two-machines.mjs';

await B.ev(() => { const c = window.__vrstar; c.run.newRun(); c.run.data.story = []; c.run.takeReward(null); c.run.data.pending = null; c.openTitle(); c.game.state = 'run'; c.runScreen.show('map'); }); await wait(900);
await B.key('KeyI'); await B.until(() => window.__vrstar.duel.code); const code = await B.ev(() => window.__vrstar.duel.code);
await A.key('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); await A.until(() => window.__vrstar.game.state === 'duel');
await A.key('ArrowRight', 'Enter'); await A.key(...code.split('').map((d) => 'Digit' + d), 'Enter');
await A.until(() => window.__vrstar.duelScreen.where === 'wing', null, 30000); await wait(1000);
const home = () => Promise.all([A.until(() => window.__vrstar.duelScreen.where === 'wing' && window.__vrstar.game.state === 'duel', null, 60000), B.until(() => window.__vrstar.game.state === 'run' && !window.__vrstar.run.inMission, null, 60000)]);
const fly = async () => {
  await B.ev(() => { const r = window.__vrstar.run; r.data.story = []; r.data.pending = null; r.data.standing.authority = r.data.standing.syndicate = 0; const n = r.available()[0]; n.kind = 'crossfire'; r.flyMission(n); });
  await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.duel.on && window.__vrstar.game.state === 'playing', null, 180000)));
  // Everybody keeps their shields unless they are in __soft
  await both(() => { window.__soft = []; if (window.__steady) return; window.__steady = true; const c = window.__vrstar; c.entities.add({ update() { c.fighters.all.forEach((f) => { if (f.active && !f.dead && !window.__soft.includes(f)) { f.shield = f.maxShield; f.hull = f.maxHull; } }); const p = c.player; if (!p.dead) { p.shield = p.maxShield; p.hull = p.maxHull; } } }); });
  await Promise.all([A, B].map((m) => m.until(() => window.__vrstar.rhythm.started && !window.__vrstar.duel.holding, null, 60000)));
};
const look = () => both(() => { const c = window.__vrstar, o = c.objective.state || {}, n = (t) => c.fighters.all.filter((f) => f.active && f.team === t && !f.out && (!f.remote || f.remote.ai)).length;
  return { side: o.side, team: c.player.team, foe: c.duel.foe.team, unseen: !!c.player.unseen, one: n('team1'), two: n('team2'), over: c.match.over, out: c.match.result && c.match.result.outcome }; });
const hit = (m, team) => m.ev((team) => { const c = window.__vrstar, f = c.fighters.all.find((x) => x.active && x.team === team && !x.dead); c.entities.emit('hit', { target: f, point: f.position.clone() }); }, team);
const wipe = (team, by) => A.ev(async ([team, by]) => { const c = window.__vrstar; for (let i = 0; i < 60 && !c.match.over; i++) { const f = c.fighters.all.find((x) => x.active && x.team === team && !x.dead && !x.out && (!x.remote || x.remote.ai)); if (f) { window.__soft = [f]; f.hit(99999, f.position.clone(), { source: by ? c.fighters.all.find((x) => x.active && x.team === by && !x.dead && (!x.remote || x.remote.ai)) : c.player }); } await new Promise((r) => setTimeout(r, 500)); } }, [team, by]);
const same = (l, f) => f(l[0]) && f(l[1]);

await fly(); await wait(2500); let l = await look();
ok(same(l, (x) => x.one === 5 && x.two === 5 && x.unseen && x.team === x.foe && !x.side), 'both neutral, on one team, between the same two fleets ' + JSON.stringify(l));
await hit(A, 'team1'); await wait(700); await hit(B, 'team1'); await wait(1200); l = await look();
ok(same(l, (x) => x.side === 2 && x.team === 'team2' && x.foe === 'team2' && !x.unseen), 'one hit each: both are with the Syndicate ' + JSON.stringify(l));
await wait(5000); l = await look(); ok(same(l, (x) => x.one === 9 && x.two === 5), `four more come in against two players (three against one), on both machines: ${l[0].one} and ${l[1].one}`);
await B.shot('crossfire-owner'); await A.shot('crossfire-wing');
const m0 = await B.ev(() => window.__vrstar.run.data.money);
await wipe('team1'); await wait(600); l = await look(); ok(same(l, (x) => x.out === 'win'), 'the Authority is gone: won on both ' + JSON.stringify(l.map((x) => x.out)));
const det = await both(() => window.__vrstar.match.result && window.__vrstar.match.result.detail); ok(/the two of you/.test(det[1] || ''), 'the owner reads: ' + det[1]);
await home(); const st = await B.ev(() => ({ ...window.__vrstar.run.data.standing, m: window.__vrstar.run.data.money }));
ok(st.syndicate === 2 && st.authority === -2 && st.m > m0, 'the owner is paid, and the standing changes ' + JSON.stringify(st));

await fly(); await wait(1500); await hit(B, 'team2'); await wait(600); await hit(B, 'team2'); await wait(1200); l = await look();
ok(same(l, (x) => x.side === 1 && x.team === 'team1' && x.foe === 'team1'), 'the owner alone can choose too: both are with the Authority');
await wipe('team1', 'team2'); await wait(600); l = await look(); ok(same(l, (x) => x.out === 'fail'), 'their side is gone: lost on both'); await home();
ok(await B.ev(() => !!window.__vrstar.run.data), 'and the campaign goes on');
await done();
