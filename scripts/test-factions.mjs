// Phase 5a factions, headless (Rhythm mode, AI only: you spectate). For each layout: no errors, every faction ship builds and
// flies, and the faction flavours show up: Authority formation time, Syndicate turret shots + ganging up, Choir sung shots
// (canon: each voice rests on its own beat). Needs vite dev on :5199 and PW_PATH.   node scripts/test-factions.mjs [seconds]
const pw = await import(process.env.PW_PATH); const chromium = pw.chromium || pw.default.chromium;
const SECS = +process.argv[2] || 90;
const T = (ship, team, faction) => ({ on: true, ship, team, pilot: 'ace', ...(faction ? { faction } : {}) });
const layouts = {
  'vs syndicate': { ffa: false, slots: [T('talon', 1), T('kestrel', 1), T('talon', 1), T('talon', 1), T('scat', 2), T('scat', 2), T('shuffle', 2), T('lowdown', 2), T('hihat', 2)] },
  'vs authority': { ffa: false, slots: [T('talon', 1), T('kestrel', 1), T('talon', 1), T('talon', 1), T('allegro', 2), T('allegro', 2), T('allegro', 2), T('staccato', 2), T('tamburo', 2)] },
  'vs choir': { ffa: false, slots: [T('talon', 1), T('kestrel', 1), T('talon', 1), T('talon', 1), T('cantor', 2), T('chorister', 2), T('chorister', 2), T('requiem', 2), T('canticle', 2)] },
  'big ships': { ffa: false, slots: [T('talon', 1), T('corvette', 1, 'syndicate'), T('lance', 1, 'syndicate'), T('corvette', 2, 'authority'), T('bastion', 2, 'authority'), T('corvette', 3, 'choir'), T('lance', 3, 'choir'), T('allegro', 2), T('shuffle', 1), T('chorister', 3)] },
};
// balance mode (node scripts/test-factions.mjs 120 balance 3): 4 Collective fighters against 4 of a faction's fighters, no gunboats, N repeats
if (process.argv[3] === 'balance') {
  for (const k of Object.keys(layouts)) delete layouts[k];
  const reps = +process.argv[4] || 3, col = [T('talon', 1), T('talon', 1), T('kestrel', 1), T('bassdrop', 1)];
  for (let r = 0; r < reps; r++) for (const [f, ships] of Object.entries(process.argv[5] ? { [process.argv[5]]: { syndicate: ['scat', 'shuffle', 'shuffle', 'lowdown'], authority: ['staccato', 'allegro', 'allegro', 'sforzando'], choir: ['cantor', 'chorister', 'chorister', 'requiem'] }[process.argv[5]] } : { syndicate: ['scat', 'shuffle', 'shuffle', 'lowdown'], authority: ['staccato', 'allegro', 'allegro', 'sforzando'], choir: ['cantor', 'chorister', 'chorister', 'requiem'] }))
    layouts[`${f} #${r + 1}`] = { ffa: false, slots: [T('talon', 1), ...col, ...ships.map((k) => T(k, 2))] };
}
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(3500);
for (const [name, lobby] of Object.entries(layouts)) {
  const r = await p.evaluate(({ lobby, secs }) => {
    const c = window.__vrstar;
    c.renderer.setAnimationLoop(null);
    c.ship.position.set(0, 0, 0); c.ship.quaternion.identity(); c.flight.reset();
    c.game.state = 'playing'; c.rhythm.begin(true);
    { const spb = c.rhythm.spb, T0 = c.elapsed + 0.8, R = c.rhythm.cfg; c.rhythm.aiBeatReady = (ship, ch = R.aiFireChance) => { const x = (c.elapsed - T0) / spb, k = Math.floor(x); if (k < 0 || (x - k) * spb > 0.06 || ship.__rhBeat === k) return false; ship.__rhBeat = k; return Math.random() < ch; };
      c.rhythm.slotReady = (t, slots) => { const x = (c.elapsed - T0) / (spb / 2), k = Math.floor(x); if (k < 0 || (x - k) * spb / 2 > 0.08 || t.__rk === k) return false; t.__rk = k; return slots.includes(((k % 8) + 8) % 8); }; }
    for (const f of c.fighters.all) for (const k of Object.keys(f.stats)) if (typeof f.stats[k] === 'number') f.stats[k] = 0;   // (the pool's stats carry over between layouts)
    c.applyLobby(lobby); c.player.respawn(); c.match.start(3);
    c.player.dead = true; c.player.spectator = true;
    let notes = 0, kills = {}; const noteSet = new Set();
    c.entities.on('enemyFire', (e) => { if (e.note !== undefined) { notes++; noteSet.add(e.note); } });
    const dt = 1 / 60;
    const swarm = { samples: 0, shared: 0 };
    for (let i = 0; i < secs / dt; i++) {
      c.elapsed += dt; c.match.update(dt); c.entities.update(dt, c);
      if (i % 30 === 0) for (const f of c.fighters.all) if (f.active && !f.dead && f.faction === 'syndicate' && f.target && f.radius < 10) { swarm.samples++; if (c.fighters.all.some((o) => o !== f && o.active && !o.dead && o.team === f.team && o.target === f.target)) swarm.shared++; }
    }
    const per = {};
    for (const f of c.fighters.all) if (f.active || f.startLives) {
      const k = f.cls + (f.faction && !['scat','shuffle','lowdown','hihat','staccato','allegro','sforzando','tamburo','cantor','chorister','requiem','canticle'].includes(f.cls) ? '/' + f.faction : '');
      const s = f.stats, q = per[k] || (per[k] = { n: 0, dealt: 0, shots: 0, turretShots: 0, formT: 0, flees: 0, time: 0, model: !!f.model });
      q.n++; q.dealt += s.dealt || 0; q.shots += s.shots || 0; q.turretShots += s.turretShots || 0; q.formT += s.formT || 0; q.flees += s.flees || 0; q.time += s.time || 0;
    }
    for (const q of Object.values(per)) for (const k of ['dealt', 'formT', 'time']) q[k] = Math.round(q[k]);
    const alive = {}; for (const f of c.fighters.all) if (f.active) alive[f.team] = (alive[f.team] || 0) + (f.out ? 0 : 1);
    c.match.active = false; c.game.state = 'menu'; c.entities.emit('menuOpen', {});
    return { per, notes, distinctNotes: noteSet.size, swarmShare: swarm.samples ? +(swarm.shared / swarm.samples).toFixed(2) : null, teamsStillIn: alive };
  }, { lobby, secs: SECS });
  console.log(`\n== ${name}\n` + JSON.stringify(r, null, 0).replace(/},"/g, '},\n  "'));
}
console.log('\nerrors:', errs.length ? errs.slice(0, 8).join('\n') : 'none');
await b.close();
