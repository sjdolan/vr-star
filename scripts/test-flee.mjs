// A badly hurt bot (low hull, no shields) is chased by a healthy one. Does it run, recover its shields, and fight again? `node scripts/test-flee.mjs [rounds] [secs]`
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const R = +process.argv[2] || 3, SECS = +process.argv[3] || 60;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(process.env.URL || 'http://localhost:5199/?lobby&once'); await p.waitForTimeout(5000);
const r = await p.evaluate(([R, SECS]) => {
  const c = window.__vrstar; c.renderer.setAnimationLoop(null); c.game.state = 'playing'; if (c.rhythm) c.rhythm.begin(true);
  const [A, B] = c.fighters.foes;
  for (const f of c.fighters.all) f.configure(null);
  A.configure({ team: 'A', name: 'A' }); B.configure({ team: 'B', name: 'B' }); c.ships = [c.player, A, B];
  const V = c.ship.position.constructor, out = { rounds: [] };
  for (let r = 0; r < R; r++) {
    c.match.start(99); c.player.dead = true; c.player.spectator = true;
    for (let i = 0; i < 5; i++) c.entities.update(1 / 60, c);
    A.defenses.hull = 8; A.defenses.shield = 0; B.defenses.reset();
    const tl = [], base = { fl: A.stats.flees || 0, ft: A.stats.fleeTime || 0, cr: A.stats.crashes, taken: A.stats.damageTaken || 0 };
    let fought = 0, hullLow = 0;
    for (let i = 0; i < 60 * SECS; i++) {
      c.entities.update(1 / 60, c); c.match.update && c.match.update(1 / 60);
      if (B.dead) { B.defenses.reset(); B.dead = false; }
      if (A.dead) { tl.push('A died@' + (i / 60).toFixed(0)); break; }
      if (i % 300 === 0) tl.push(`${(i / 60).toFixed(0)}s ${A.state} sh${A.defenses.shield.toFixed(1)} hu${A.defenses.hull.toFixed(0)} d${A.position.distanceTo(B.position).toFixed(0)}`);
    }
    out.rounds.push({ flees: (A.stats.flees || 0) - base.fl, fleeSecs: Math.round((A.stats.fleeTime || 0) - base.ft), crashes: A.stats.crashes - base.cr, tl: tl.join(' | ') });
  }
  return out;
}, [R, SECS]);
console.log(JSON.stringify(r, null, 1)); console.error(errs.slice(0, 3));
await b.close();
