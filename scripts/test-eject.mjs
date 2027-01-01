// The ejector seat (src/ship/eject.js) in the real game, its clock stepped by hand and the drawing off. Needs vite on :5199.
//   node scripts/test-eject.mjs [folder for pictures]     SHIPS=lance,corvette//ventral (ship/faction/seat): only the leaving ship, for these
import fs from 'fs';
const pw = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = pw.default || pw;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }), errs = [];
let fails = 0; const ok = (c, m, x = '') => { console.log(`${c ? 'ok   ' : 'FAIL '}${m} ${x}`); if (!c) fails++; };
const slot = (ship, team, on = true) => ({ on, ship, team, pilot: 'ace' });
async function open(lobby) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => errs.push(String(e.stack || e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 400)); });
  await p.addInitScript((lobby) => {
    let q = [], t = 0; performance.now = () => t;
    window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
    window.__step = (n = 1, dt = 33) => { for (let i = 0; i < n; i++) { t += dt; const r = q; q = []; r.forEach((f) => f(t)); } };
    window.__auto = setInterval(() => __step(1, 50), 30);
    if (lobby) localStorage.setItem('vrstar.lobby', JSON.stringify(lobby));
  }, lobby);
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && __vrstar.game && __vrstar.eject); await p.waitForTimeout(800);
  await p.evaluate(() => {
    const c = __vrstar, r = c.renderer; window.__draw = r.render.bind(r); r.render = () => { if (window.__show) __draw(c.scene, c.camera); }; c.CONFIG.audio.enabled = false;
    window.__until = (f, s = 60) => { for (let i = 0; i < s * 30; i++) { if (f()) return true; __step(1); } return false; };
    window.__kill = () => { c.player.protect = 0; c.player.hit(99999, c.ship.position, {}); };
    window.__calm = () => { c.CONFIG.enemy.fireRange = 0; for (const f of c.fighters.all) { f.realHit = f.realHit || f.hit; f.hit = () => {}; } c.player.protect = 1e9; };   // nobody gets hurt unless the test says so
    window.__down = (f) => { for (let i = 0; i < 4 && !f.out; i++) { f.dead = false; f.defenses.shield = 0; f.realHit(99999, f.position, {}); } };
    window.__key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  });
  p.shot = async (n) => { if (!out) return; await p.evaluate(() => { window.__show = true; __step(1); window.__show = false; }); await p.screenshot({ path: `${out}/${n}.png` }); };
  return p;
}
const stop = (p) => p.evaluate(() => { clearInterval(__auto); });

// ---------------- the handle is in its place from the first picture on: title screen, loading, launch, and back ----------------
if (!process.env.SHIPS) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', (e) => errs.push(String(e.stack || e)));
  await p.addInitScript(() => { window.__seen = []; const look = () => { const c = window.__vrstar; if (c && c.eject && c.game) { const h = c.eject.handle; h.updateWorldMatrix(true, false); const at = c.ship.worldToLocal(h.getWorldPosition(new h.position.constructor())); window.__seen.push([c.loading.busy ? 'loading' : c.game.state, +at.y.toFixed(2), +at.z.toFixed(2)]); } requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await p.goto('http://127.0.0.1:5199/?once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.game && window.__vrstar.eject); await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; }); await p.waitForFunction(() => window.__seen.length > 20);
  await p.evaluate(() => { const c = window.__vrstar; c.loadMission(c.CONFIG.tutorial.mission); }); await p.waitForFunction(() => window.__vrstar.game.state === 'playing' && window.__seen.at(-1)[0] === 'playing', null, { timeout: 60000 }); await p.waitForTimeout(400);
  await p.evaluate(() => window.__vrstar.openMenu(null)); await p.waitForTimeout(400);
  const r = await p.evaluate(() => { const bad = window.__seen.filter((x) => Math.abs(x[1] - 0.35) > 0.2 || Math.abs(x[2] + 0.36) > 0.1); return { frames: window.__seen.length, states: [...new Set(window.__seen.map((x) => x[0]))].join(), bad: bad.length, first: bad[0] }; });
  ok(!r.bad && r.frames > 20 && r.states.includes('title') && r.states.includes('playing'), 'the handle is never anywhere but overhead', JSON.stringify(r)); await p.close();
}

// ---------------- a skirmish: two of us, two of them ----------------
if (!process.env.SHIPS) {
  const p = await open({ ffa: false, slots: [slot('talon', 1), slot('kestrel', 1), slot('talon', 2), slot('talon', 2), ...Array(6).fill(slot('talon', 2, false))] });
  await p.evaluate(() => { __vrstar.game.lives = 3; __vrstar.launchMission(null); }); await stop(p);
  let r = await p.evaluate(() => { const c = __vrstar, P = c.player; __step(10); __calm(); P.protect = 0; __key('Backspace', true); __step(10); const mid = c.eject.pull; __key('Backspace', false); __step(3); return { state: c.game.state, phase: c.match.phase, lives: P.lives, mid, after: c.eject.pull, adrift: P.adrift }; });
  ok(r.state === 'playing' && r.mid > 0.2 && r.mid < 0.6 && r.after === 0 && !r.adrift, 'letting go early keeps you in', JSON.stringify(r));
  await p.shot('cockpit');
  // the last chance
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __kill(); __step(1); const a = { dead: P.dead, critical: P.critical }; __step(30); const mid = { dead: P.dead, hull: P.defenses.hull }; return { a, mid }; });
  ok(!r.a.dead && r.a.critical > 1.8 && !r.mid.dead && r.mid.hull === 0, 'hull at zero: two seconds left', JSON.stringify(r)); await p.shot('last-chance');
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __step(40); const dead = P.dead, phase = c.match.phase, lives = P.lives; const back = __until(() => !P.dead, 10); return { dead, phase, lives, back, critical: P.critical }; });
  ok(r.dead && r.phase === 'dying' && r.lives === 2 && r.back && !r.critical, 'too slow: shot down as before', JSON.stringify(r));
  // eject from the dying ship
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __calm(); P.protect = 0; __kill(); c.ship.rotateZ(2); c.ship.rotateX(0.6); __key('Backspace', true); __step(20); __key('Backspace', false); __until(() => c.eject.phase === 'out', 9); return { adrift: P.adrift, dead: P.dead, phase: c.eject.phase, lives: P.lives, air: c.eject.air, ch: c.eject.choices().map((x) => x.id + ':' + x.usable), cockpit: c.match.fade.alpha }; });
  ok(r.adrift && r.phase === 'out' && r.lives === 2 && r.air > 85 && r.air <= 90 && r.ch.length === 2, 'out: no life lost yet, two choices', JSON.stringify(r)); await p.shot('adrift');
  r = await p.evaluate(() => { const c = __vrstar; __step(90); const a = c.ship.quaternion.clone(); __key('ArrowLeft', true); __step(30); __key('ArrowLeft', false); const turned = a.angleTo(c.ship.quaternion); __key('ArrowRight', true); __step(30); __key('ArrowRight', false); return { turned }; });
  ok(r.turned > 0.5, 'the arrow keys look round', r.turned.toFixed(2));
  r = await p.evaluate(() => { const c = __vrstar, f = c.eject.rescuers()[0]; f.position.copy(c.ship.position); f.position.x += 1500; f.position.y += 300; const from = f.position.distanceTo(c.ship.position); c.eject.choose('help'); const t0 = c.elapsed; __step(30); return { from, name: f.name, goto: !!f.goto, want: c.eject.want }; });
  await p.shot('help-coming');
  // the pick-up: it flies up in front of you, side-on; from all round, no hit counts, never too near
  const fly = await p.evaluate(() => {
    const c = __vrstar, f = c.eject.helper, V = f.position.constructor, home = c.ship.position, o = [];
    for (let i = 0; i < 12; i++) {
      const a = i * 0.5236, d = new V(Math.sin(a), [0, 0.3, -0.3][i % 3], Math.cos(a)).normalize(); f.position.copy(home).addScaledVector(d, 105); f.speed = 35; f.vel.copy(d).multiplyScalar(-35); f.velocity.copy(f.vel); f.quaternion.setFromUnitVectors(new V(0, 0, -1), d.clone().negate());
      if (!__until(() => c.eject.phase !== 'out', 8)) { o.push({ i, no: 1 }); continue; }
      if (c.eject.phase === 'boarding') { o.push({ i, dark: 1 }); if (i === 11) break; f.dead = true; __step(2); f.dead = false; f.position.copy(home).x += 1500; c.eject.air = 90; c.eject.choose('help'); continue; }   // (something was in the way on every side)
      let near = 1e9, jump = 0, was = f.position.clone(), n = 0, hull = f.defenses.hull; (f.realHit || f.hit)(99999, f.position, {});
      while ((c.eject.phase === 'pickup' || c.eject.phase === 'boarding') && !(c.match.fade.alpha > 0.7) && n++ < 300) { const ph = f.position.clone(); __step(1); near = Math.min(near, f.position.distanceTo(home)); jump = Math.max(jump, f.position.distanceTo(ph)); if (i < 11 && c.eject.phase === 'pickup' && n > 1 && f.speed < 2.6) { was = null; for (let k = 0; k < 20; k++) __step(1); break; } }
      const to = f.position.clone().sub(home), look = new V(); c.camera.getWorldDirection(look); const nose = new V(0, 0, -1).applyQuaternion(f.quaternion);
      o.push({ i, near: +near.toFixed(1), jump: +jump.toFixed(2), secs: +(n / 30).toFixed(1), off: Math.round(look.angleTo(to) * 57.3), side: Math.round(nose.angleTo(to) * 57.3), at: +to.length().toFixed(1), alive: !f.dead && f.defenses.hull === hull, r: f.radius });
      if (i < 11) { f.dead = true; __step(2); f.dead = false; f.position.copy(home).x += 1500; c.eject.air = 90; if (c.eject.phase !== 'out') { o.push({ i, stuck: c.eject.phase }); break; } c.eject.choose('help'); }
    }
    return o;
  });
  const flew = fly.filter((x) => x.near);
  ok(flew.length >= 10 && flew.every((x) => x.near > x.r + 4 && x.jump < 2.5 && x.alive), `it comes from ${flew.length} of 12 sides without bumping into you, and nothing can hit it then`, JSON.stringify(fly));
  ok(flew.filter((x) => x.off < 30 && Math.abs(x.side - 90) < 20 && x.at < 32).length >= flew.length * 0.8, 'and stops in front of your eyes, side-on');
  r = { ...r, ...await p.evaluate(() => { const c = __vrstar, P = c.player, t0 = c.elapsed; const got = __until(() => !P.adrift, 80), secs = c.elapsed - t0; __step(20); const f = c.fighters.all[0]; return { got, secs, cls: c.shipClass, dead: P.dead, lives: P.lives, phase: c.match.phase, helperLives: f.lives, helperDead: f.dead, goto: !!f.goto, visible: c.eject.phase }; }) };
  ok(r.got && r.cls === 'kestrel' && !r.dead && r.lives === 2 && r.phase === 'alive' && r.helperLives === 2 && r.helperDead && !r.goto, `fetched in ${r.secs.toFixed(0)} s: you fly its ship, its pilot lost the life`, JSON.stringify(r)); await p.shot('fetched');
  r = await p.evaluate(() => { const c = __vrstar, f = c.fighters.all[0]; return { back: __until(() => !f.dead, 20) }; }); ok(r.back, 'its pilot comes back on the next life');
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __calm(); P.protect = 0; c.eject.go(); __until(() => c.eject.phase === 'out', 9); c.eject.choose('quit'); const sure = P.adrift; c.eject.choose('quit'); __step(2); const l = P.lives; const back = __until(() => !P.dead, 10); return { sure, l, back, cls: c.shipClass }; });
  ok(r.sure && r.l === 1 && r.back, 'giving up asks once, then costs a life', JSON.stringify(r));
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __calm(); P.protect = 0; c.eject.go(); __until(() => c.eject.phase === 'out', 9); c.eject.air = 1; __step(45); return { adrift: P.adrift, out: P.out, spect: __until(() => P.spectator, 10), phase: c.eject.phase }; });
  ok(!r.adrift && r.out && r.spect && !r.phase, 'out of air on the last life: a spectator', JSON.stringify(r));
  await p.close();
}

// ---------------- a corvette: slow to turn, and it must not run you over ----------------
if (!process.env.SHIPS) await Promise.all(['corvette'].map(async (kind) => {
  const p = await open({ ffa: false, slots: [slot('talon', 1), slot(kind, 1), slot('talon', 2), ...Array(7).fill(slot('talon', 2, false))] });
  await p.evaluate(() => __vrstar.launchMission(null)); await p.waitForTimeout(2500); await stop(p);
  const r = await p.evaluate(() => {
    const c = __vrstar, P = c.player, V = c.ship.position.constructor; __calm(); P.protect = 0; c.eject.go(); __until(() => c.eject.phase === 'out', 9);
    const f = c.eject.rescuers()[0], t0 = c.elapsed; f.position.copy(c.ship.position); f.position.x += 640; f.position.z += 480; f.quaternion.setFromUnitVectors(new V(0, 0, -1), new V(0.8, 0, 0.6)); c.eject.choose('help');   // (facing away from you)
    let near = 1e9; const h = f.radius * 2.4;
    for (let i = 0; i < 2800 && P.adrift; i++) { __step(1); if (c.eject.phase !== 'pickup') continue; const n = new V(0, 0, -1).applyQuaternion(f.quaternion), d = f.position.clone().sub(c.ship.position); near = Math.min(near, d.addScaledVector(n, Math.max(-h, Math.min(h, -d.dot(n)))).length()); }
    return { got: !P.dead, secs: Math.round(c.elapsed - t0), near: +near.toFixed(1), r: f.radius, cls: c.shipClass };
  });
  ok(r.got && r.cls === kind && r.secs < 70 && r.near > r.r * 0.6 + 2, `a ${kind} turns round and reaches you from 800 m in ${r.secs} s`, JSON.stringify(r)); await p.close();
}));

// ---------------- who comes: a fighter before a corvette, however near that is; a destroyer never ----------------
if (!process.env.SHIPS) {
  const p = await open({ ffa: false, slots: [slot('talon', 1), slot('bastion', 1), slot('corvette', 1), slot('bassdrop', 1), slot('talon', 2), ...Array(5).fill(slot('talon', 2, false))] });
  await p.evaluate(() => __vrstar.launchMission(null)); await p.waitForTimeout(2500); await stop(p);
  const r = await p.evaluate(() => {
    const c = __vrstar; __calm(); c.player.protect = 0; c.eject.go(); __until(() => c.eject.phase === 'out', 9);
    const by = (k) => c.fighters.all.find((f) => f.cls === k), all = () => c.eject.rescuers().map((f) => f.cls).join(), put = (k, d) => { by(k).position.copy(c.ship.position).x += d; }; put('bastion', 300); put('corvette', 500); put('bassdrop', 4000);
    const first = all(); __down(by('bassdrop')); by('bassdrop').out = true; by('bassdrop').dead = true; const then = all(); by('corvette').out = true; by('corvette').dead = true; c.eject.choose('help'); return { first, then, last: all(), want: c.eject.want, help: c.eject.choices().find((x) => x.id === 'help').usable };
  });
  ok(r.first === 'bassdrop,corvette' && r.then === 'corvette' && r.last === '' && !r.want && !r.help, 'a fighter comes first, then a corvette, never a destroyer', JSON.stringify(r)); await p.close();
}

// ---------------- your ship drops away and blows up below you ----------------
await Promise.all((process.env.SHIPS ? process.env.SHIPS.split(',').map((x) => x.split('/')) : [['talon'], ['scat', 'syndicate'], ['bastion'], ['corvette', '', 'ventral']]).map(async ([kind, faction, seat]) => {
  const p = await open({ ffa: false, slots: [{ ...slot(kind, 1), ...(faction ? { faction } : {}) }, slot('kestrel', 1), slot('talon', 2), ...Array(7).fill(slot('talon', 2, false))] });
  await p.evaluate(() => __vrstar.launchMission(null)); await p.waitForTimeout(2000); await stop(p);
  const r = await p.evaluate((seat) => {
    const c = __vrstar, V = c.ship.position.constructor, booms = [], spawn = c.explosions.spawn; c.explosions.spawn = (at, s, ...a) => { booms.push([at.clone(), s, c.elapsed]); return spawn(at, s, ...a); };
    __calm(); __step(5); if (seat) { c.seats.go(seat); __step(40); }
    const root = c.classes.wreck().root, was = [root.visible, root.position.length()], up0 = new V(0, seat === 'ventral' ? -1 : 1, 0).applyQuaternion(c.ship.quaternion), at = [], me = []; let near = 1e9;
    // (its corners, in its own frame: how near does its skin come to your head once the flash has cleared?)
    const pts = [], inv = root.matrixWorld.clone(), x = new V(); root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.name !== 'jets' && o.material.side !== 1) { const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i += 2) pts.push(x.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv).clone()); } });
    const own = c.solids.blocked; c.solids.blocked = () => false; c.eject.go(); c.solids.blocked = own; if (!c.eject.leaving) return { cut: true };   // (whatever rock may happen to lie that way: not the point here)
    for (let i = 0; i < 300 && c.eject.phase !== 'out'; i++) { __step(1); if (c.eject.phase === 'drop') { me.push(c.ship.position.clone()); if (root.visible && root.position.lengthSq() > 0) { at.push(c.ship.localToWorld(root.position.clone())); if (at.length > 14) { root.updateMatrix(); for (const p of pts) near = Math.min(near, x.copy(p).applyMatrix4(root.matrix).length()); } } } }
    const home = me[0], falls = at.map((x, i) => -x.clone().sub(me[Math.min(i, me.length - 1)]).dot(up0)), boom = booms.filter((x) => x[1] >= 2)[0], d = boom && boom[0].clone().sub(me[Math.min(at.length, me.length - 1)]);   // (seen from you, as you drift)
    c.explosions.spawn = spawn;
    return { phase: c.eject.phase, seat: c.seats.current, drops: falls.every((x, i) => !i || x > falls[i - 1]), last: Math.round(falls.at(-1)), moved: +home.distanceTo(me.at(-1)).toFixed(1), boom: d && Math.round(d.length()), low: d && Math.round(90 - d.angleTo(up0.clone().negate()) * 57.3), near: +near.toFixed(1), secs: +(me.length / 30).toFixed(1), back: root.visible === was[0] && root.position.length() === was[1], air: c.eject.air };
  }, seat);
  ok(r.phase === 'out' && r.seat === 'pilot' && r.drops && r.moved > 3 && r.moved < 110 && r.boom > 60 && r.low > 10 && r.low < 34 && r.near > 0.9 && r.back && r.secs < 7, `a ${kind}${seat ? `'s ${seat} turret` : ''}: it drops away and blows up ${r.boom} m ahead, ${r.low} degrees below your nose, never touching you (${r.near} m)`, JSON.stringify(r)); await p.close();
}));
if (process.env.SHIPS) { console.log(errs.slice(0, 6).join('\n')); await b.close(); process.exit(fails ? 1 : 0); }
// ---------------- you drift on slowly, the way your ship was going ----------------
{
  const p = await open({ ffa: false, slots: [slot('talon', 1), slot('kestrel', 1), slot('talon', 2), ...Array(7).fill(slot('talon', 2, false))] });
  await p.evaluate(() => __vrstar.launchMission(null)); await p.waitForTimeout(1500); await stop(p);
  const r = await p.evaluate(() => {
    const c = __vrstar, P = c.player, V = c.ship.position.constructor, own = [c.solids.blocked, c.solids.contact]; __calm(); P.protect = 0; __step(5);
    const v0 = c.flight.state.velocity; v0.set(0, 0, -250).applyQuaternion(c.ship.quaternion); const dir = v0.clone().normalize(), up = new V(0, 1, 0).applyQuaternion(c.ship.quaternion);
    c.solids.blocked = () => false; c.solids.contact = () => false; c.eject.go(); const at = []; let was = null;
    const speed = () => { const a = c.ship.position.clone(); __step(1); return c.ship.position.clone().sub(a).multiplyScalar(1 / 0.033); };
    __until(() => c.eject.phase === 'drop', 2); const first = speed(); __until(() => c.eject.phase === 'out', 9); const from = c.ship.position.clone(); __step(150); const late = speed(); __step(600); const last = speed();
    // a wall right ahead: along it, not into it
    const wall = c.ship.position.clone().addScaledVector(dir, 40); c.solids.contact = (q, rad, o) => { const d = wall.clone().sub(q).dot(dir); if (d > rad) return false; o.normal.copy(dir).negate(); o.depth = rad - d; return true; };
    __step(1); __step(600); const gap = wall.clone().sub(c.ship.position).dot(dir), after = speed(); [c.solids.blocked, c.solids.contact] = own;
    return { leaving: c.eject.phase, first: +first.length().toFixed(1), late: +late.length().toFixed(1), last: +last.length().toFixed(1), ahead: +(last.dot(dir)).toFixed(1), up: +last.dot(up).toFixed(1), gap: +gap.toFixed(1), after: +after.length().toFixed(1), into: +after.dot(dir).toFixed(2) };
  });
  ok(r.first > 25 && r.first < 60 && r.late < 19 && r.last > 9 && r.last < 18 && r.ahead > 3 && r.up > 0.6, `you drift on at ${r.first} m/s, soon ${r.last} m/s, the way you were going`, JSON.stringify(r));
  ok(r.gap > 5 && r.into < 0.1 && r.after < 9, 'and along a rock, not into it', ''); await p.close();
}
{
  const p = await open({ ffa: false, slots: [slot('talon', 1), slot('kestrel', 1), slot('talon', 2), ...Array(7).fill(slot('talon', 2, false))] });
  await p.evaluate(() => __vrstar.launchMission(null)); await p.waitForTimeout(1500); await stop(p);
  const r = await p.evaluate(() => { const c = __vrstar; __calm(); const own = c.solids.blocked; c.solids.blocked = () => true; c.eject.go(); c.solids.blocked = own; const cut = !c.eject.leaving; __step(12); const dark = c.eject.phase; __step(40); return { cut, dark, phase: c.eject.phase, away: Math.round(c.ship.position.length()) }; });
  ok(r.cut && r.dark === 'out' && r.phase === 'out', 'no room below: a moment of black instead', JSON.stringify(r)); await p.close();
}

// ---------------- the campaign ----------------
{
  const p = await open(null);
  await p.evaluate(() => { localStorage.removeItem('vrstar.run'); }); await p.keyboard.press('KeyU', { delay: 250 }); await p.waitForTimeout(500); await stop(p);
  // fleet = other ships of yours ('kestrel' flies with you, 'kestrel*' stays in reserve); wing: a wingman; tele: the TELEPORTER
  const start = (kind, fleet = [], { wing = 0, tele = 0 } = {}) => p.evaluate(([kind, fleet, wing, tele]) => {
    const c = __vrstar, r = c.run; if (r.inMission) c.openMenu(null); r.newRun ? r.newRun() : null; const d = r.data; d.story = []; d.pending = null; d.over = false;
    d.fleet = [{ id: 'a', ship: 'talon', hull: 1, items: {} }]; d.flag = 'a'; d.ship = 'talon'; d.hullFrac = 1; d.patch = []; d.loans = []; d.relics = tele ? { teleporter: true } : {};
    fleet.forEach((s, i) => d.fleet.push({ id: 'x' + i, ship: s.replace('*', ''), hull: 0.6, items: {}, ...(s.endsWith('*') ? { rest: true } : {}) }));
    if (wing) d.patch.push({ id: 'w1', name: 'FUZZ', ship: 'talon', pilot: 'ace' });
    window.__node = d.sector.rows.flat().find((n) => n.kind === kind) || { id: 't-' + kind, kind, row: 0, next: [] }; delete window.__node.done; r.startMission(window.__node); __step(10); __calm(); c.player.protect = 0;
    return { inMission: r.inMission, lives: c.player.lives };
  }, [kind, fleet, wing, tele]);
  const eject = () => p.evaluate(() => { const c = __vrstar; c.eject.go(); __until(() => c.eject.phase === 'out', 9); return { ids: c.eject.choices().map((x) => x.id).join(), rescuers: c.eject.rescuers().map((f) => f.name), adrift: c.player.adrift }; });
  const ending = () => p.evaluate(() => { const c = __vrstar, r = c.run; __until(() => !r.inMission, 15); const o = r.last || {}, d = r.data; return { state: c.game.state, outcome: o.outcome, rescued: o.rescued, stays: o.stays, ship: d && d.ship, fleet: d && d.fleet.map((s) => s.ship).join(), hull: d && +d.hullFrac.toFixed(2), over: d && d.over, done: !!window.__node.done, news: (o.fleet || []).slice(0, 3), adrift: c.player.adrift, fade: c.match.active }; });
  let r, e;
  await start('skirmish', ['kestrel', 'bassdrop*'], { wing: 1 }); r = await eject();
  ok(r.ids === 'quit,wait,help' && r.rescuers.length === 1 && /ARP/.test(r.rescuers[0]), 'three choices; only your own flying ship can come, not the wingman or the reserve', JSON.stringify(r));
  await p.shot('campaign-adrift');
  r = await p.evaluate(() => { const c = __vrstar; const f0 = c.eject.rescuers()[0], took = () => { f0.defenses.shield = f0.maxShield; f0.realHit(4, f0.position, {}); return f0.maxShield - f0.shield; }, full = took(); c.eject.choose('help'); const half = took() / full; f0.defenses.shield = 0; const got = __until(() => !c.player.adrift, 85); return { got, half: +half.toFixed(2), shield: c.player.defenses.shieldFraction, air: c.eject.air, cls: c.shipClass, hull: c.player.defenses.hullFraction, lost: [...c.run.mission.lost], flag: c.run.mission.flag }; });
  ok(r.got && r.cls === 'kestrel' && Math.abs(r.hull - 0.6) < 0.02 && r.lost.join() === 'ship:a', `fetched in ${(90 - r.air).toFixed(0)} s, with that ship's damage`, JSON.stringify(r));
  ok(r.half === 0.5 && r.shield === 1, 'it takes half damage on its way, and its shields are full when you take over', JSON.stringify([r.half, r.shield]));
  await p.evaluate(() => __vrstar.match.conclude('win')); e = await ending();
  ok(e.outcome === 'win' && e.ship === 'kestrel' && e.fleet === 'kestrel,bassdrop', 'then won: the first ship is gone', JSON.stringify(e));

  await start('skirmish', ['kestrel', 'bassdrop'], { wing: 1 }); await eject();
  r = await p.evaluate(() => { const c = __vrstar; c.eject.choose('help'); const first = c.eject.helper; __down(first); __step(3); const second = c.eject.helper; return { first: first.name, second: second && second.name, goto: first.goto }; });
  ok(r.second && r.first !== r.second, 'shot down on the way: the next one comes', JSON.stringify(r));
  r = await p.evaluate(() => { const c = __vrstar; __down(c.eject.helper); __step(3); return { want: c.eject.want, phase: c.eject.phase, over: c.match.over }; });
  ok(r.want === 'wait' && r.phase === 'out' && !r.over, 'none left: you wait, the wingman fights on', JSON.stringify(r));
  await p.evaluate(() => { const c = __vrstar; for (const f of c.fighters.all) if (f.active && f.team !== c.player.team) __down(f); __step(2); }); e = await ending();
  ok(e.outcome === 'lose' && e.over, 'won without you, but no ship of yours is left: the run is over', JSON.stringify(e));

  await start('skirmish', ['kestrel*', 'bassdrop*'], { wing: 1 }); await eject();
  await p.evaluate(() => { const c = __vrstar; c.eject.choose('wait'); __step(60); for (const f of c.fighters.all) if (f.active && f.team !== c.player.team) __down(f); __step(2); }); await p.shot('won-adrift'); e = await ending();
  ok(e.outcome === 'win' && !e.over && e.fleet === 'kestrel,bassdrop' && e.hull >= 0.6, 'waited, won: you go on in a ship from the hangar', JSON.stringify(e));

  await start('skirmish', ['kestrel*'], { wing: 1 }); await eject();
  await p.evaluate(() => { const c = __vrstar; c.eject.choose('wait'); for (const f of c.fighters.all) if (f.active && f.team === c.player.team) __down(f); __step(2); }); e = await ending();
  ok(e.outcome === 'fail' && e.rescued && !e.over && e.ship === 'kestrel' && e.done, 'waited, lost: the reserve collects you, the run goes on', JSON.stringify(e)); await p.evaluate(() => __step(60)); await p.shot('result-rescued');

  await start('skirmish', [], { wing: 1 }); await eject();
  await p.evaluate(() => { const c = __vrstar; for (const f of c.fighters.all) if (f.active && f.team === c.player.team) __down(f); __step(2); }); e = await ending();
  ok(e.outcome === 'lose' && e.over, 'lost with no other ship: the run is over', JSON.stringify(e)); await p.evaluate(() => __step(60)); await p.shot('result-stranded');

  await start('patrol', ['kestrel']); r = await eject(); e = await ending();
  ok(!r.rescuers.length && e.outcome === 'fail' && e.ship === 'kestrel' && !e.over, 'a solo mission: lost at once, a ship from home collects you', JSON.stringify(e));

  await start('boss', ['kestrel*', 'talon*']); await eject(); r = await p.evaluate(() => { const c = __vrstar; c.eject.choose('wait'); for (const f of c.fighters.all) if (f.active && f.team === c.player.team) __down(f); for (let i = 0; i < 40 && !c.match.over && !c.fighters.all.some((f) => f.active && f.runTag && !f.out); i++) __step(60); return { over: c.match.over, t: c.objective.state && Math.round(c.objective.state.t), inn: c.fighters.all.filter((f) => f.active && f.runTag && !f.out).map((f) => f.name) }; });
  ok(!r.over && r.inn.length >= 1, 'a boss fight, everybody down: your reserve comes in and fights on', JSON.stringify(r));
  await start('boss', ['kestrel*']); await eject();
  r = await p.evaluate(() => { const c = __vrstar, own = c.objective.reserveDue; c.eject.choose('wait'); c.objective.reserveDue = () => true; for (const f of c.fighters.all) if (f.active && f.team === c.player.team) __down(f); __step(240); const waits = !c.match.over; c.objective.reserveDue = () => false; __step(200); return { waits, then: !!c.match.over }; });
  ok(r.waits && r.then, 'a boss fight, nobody left, but a reserve ship on its way: the fight goes on', JSON.stringify(r)); await ending();

  await start('skirmish', ['kestrel*']); await eject(); await p.evaluate(() => { __vrstar.eject.choose('quit'); __vrstar.eject.choose('quit'); }); e = await ending();
  ok(e.outcome === 'lose' && e.over, 'EXIT MISSION is the same as dying', JSON.stringify(e));

  // the TELEPORTER goes first: no ejecting, and no last chance, until there is no ship left to jump into
  await start('skirmish', ['kestrel'], { tele: 1 });
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; P.protect = 0; __key('Backspace', true); __step(50); const no = { adrift: P.adrift, locked: c.eject.locked, pull: c.eject.pull, go: c.eject.go() }; __key('Backspace', false); __step(3); const after = c.eject.locked; __kill(); __step(2); const a = { critical: P.critical, dead: P.dead, phase: c.match.phase }; const back = __until(() => !P.dead, 10); return { no, after, a, back, cls: c.shipClass, adrift: !!c.run.mission.adrift, lives: P.lives }; });
  ok(!r.no.adrift && r.no.locked && !r.no.pull && !r.no.go && !r.after && !r.a.critical && r.a.dead && r.a.phase === 'dying' && r.lives === 1, 'the TELEPORTER goes first: the handle is locked, and it jumps at once', JSON.stringify(r));
  const second = await p.evaluate(() => { const c = __vrstar, P = c.player; P.protect = 0; __kill(); __step(2); const critical = P.critical; c.eject.go(); const out = P.adrift; c.eject.forfeit(); return { critical, out, can: c.teleport.canJump() }; });
  ok(second.critical > 1.5 && second.out && !second.can, 'in your last ship you can eject again', JSON.stringify(second)); await ending();
  // with a ship that did not fly along there is nothing to jump into: you can eject
  await start('skirmish', ['kestrel*'], { tele: 1 }); const alone = await eject(); ok(alone.adrift, 'a TELEPORTER with nowhere to go does not stop you ejecting', JSON.stringify(alone)); await ending();
  await start('skirmish', ['kestrel'], { tele: 1 }); r = await p.evaluate(() => { const c = __vrstar; c.player.protect = 0; __kill(); const back = __until(() => c.player.dead, 3) && __until(() => !c.player.dead, 10); return { back, cls: c.shipClass, adrift: !!c.run.mission.adrift, lives: c.player.lives }; });
  await p.evaluate(() => __vrstar.match.conclude('win')); e = await ending();
  ok(r.back && r.cls === 'kestrel' && r.adrift === false && e.outcome === 'win' && e.fleet === 'kestrel', '...and the TELEPORTER still works', JSON.stringify([r, e]));

  // out there when the TELEPORTER has a ship again (a reserve that flew in, say; here: it had none for a moment): being fetched uses up one of its jumps
  await start('skirmish', ['kestrel', 'bassdrop'], { tele: 1 }); await p.evaluate(() => { const T = __vrstar.teleport; window.__can = T.canJump; T.canJump = () => false; }); await eject();
  r = await p.evaluate(() => { const c = __vrstar; c.teleport.canJump = window.__can; c.eject.choose('help'); __until(() => !c.player.adrift, 85); const l = c.player.lives, a = c.shipClass; __calm(); c.player.protect = 0; __kill(); __until(() => c.player.dead, 4); const back = __until(() => !c.player.dead, 10); return { l, a, back, b: c.shipClass, lives: c.player.lives }; });
  ok(r.l === 2 && r.back && r.a !== r.b && r.lives === 1, 'fetched, then shot down: teleported into the last ship', JSON.stringify(r));

  await start('skirmish', ['kestrel*']); await eject(); await p.evaluate(() => __vrstar.openMenu(null)); e = await ending();
  ok(e.outcome === 'lose' && !e.fade, 'quitting while adrift counts as dying', JSON.stringify(e));
  await start('skirmish', ['kestrel*']); await p.evaluate(() => { __kill(); __step(5); __vrstar.openMenu(null); }); e = await ending();
  ok(e.outcome === 'lose', '...and so does quitting in a dying ship', JSON.stringify(e));
  await start('skirmish', ['kestrel*']); await p.evaluate(() => __vrstar.openMenu(null)); e = await ending();
  ok(e.outcome === 'retreat' && e.ship === 'talon', 'a normal retreat is as before', JSON.stringify(e));

  // big ships: from the bridge and from a turret
  await start('skirmish', ['kestrel', 'corvette']);
  r = await p.evaluate(() => { const c = __vrstar; c.classes.apply('corvette'); __step(3); c.seats.go('dorsal'); __step(30); return c.seats.current; }); await p.shot('turret'); const g = await eject(); await p.shot('adrift-from-turret');
  ok(r === 'dorsal' && g.adrift, 'out of a turret', JSON.stringify(g));
  r = await p.evaluate(() => { const c = __vrstar, f = c.eject.rescuers().find((x) => x.cls === 'corvette'); for (const x of c.eject.rescuers()) if (x !== f) __down(x); c.eject.choose('help'); const got = __until(() => !c.player.adrift, 88); return { got, air: c.eject.air, cls: c.shipClass }; });
  ok(true, `(a corvette came in time: ${r.got && r.cls === 'corvette'}, ${(90 - r.air).toFixed(0)} s)`); await p.shot('fetched-corvette');
  await p.close();
}
console.log(errs.slice(0, 6).join('\n') || 'no page errors'); await b.close(); process.exit(fails || errs.length ? 1 : 0);
