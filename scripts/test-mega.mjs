// Megastructure maps: is the altitude the game uses the same as the distance to the surface you see, does up() point away from the
// nearest surface, does the arena start clear, does stepping through the maps leave nothing behind, and do AI pilots stay off the walls?
// Needs vite dev on :5199 and PW_PATH.   node scripts/test-mega.mjs
import { runMatch } from './sim/runMatch.mjs';
const { chromium } = await import(process.env.PW_PATH);
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.ink);
for (const map of ['ring', 'topo', 'dyson']) {
  const r = await p.evaluate(async (map) => {
    const c = window.__vrstar, THREE = await import('/node_modules/.vite/deps/three.js'), V = c.ship.position.constructor;
    c.renderer.setAnimationLoop(null); c.setMap(map);
    const pl = c.planet, S = c.CONFIG.planet.visualScale, world = c.scene.children.find((o) => o.name === 'world:' + map);
    const root = world.children.find((o) => o.isGroup && Math.abs(o.scale.x - S) < 1e-9), body = root.children[0];
    root.position.set(0, 0, 0); root.scale.setScalar(1); root.updateMatrixWorld(true);   // full size, round the structure's middle
    const ray = new THREE.Raycaster(), up = new V(), g = new V(), q = new V(); let worst = 0, dir = 1, n = 0;
    for (let i = 0; i < 120; i++) {
      const pos = new V((Math.random() - 0.5) * 5000, (Math.random() - 0.4) * 2400, (Math.random() - 0.5) * 5000), alt = pl.altitude(pos);
      if (alt < 100) continue;
      pl.up(pos, up);
      for (const k of ['x', 'y', 'z']) { q.copy(pos); q[k] += 2; const a = pl.altitude(q); q[k] -= 4; g[k] = (a - pl.altitude(q)) / 4; }
      if (map !== 'topo' || alt < 3300) dir = Math.min(dir, g.normalize().dot(up));   // (on the tube's middle line every way is down)
      ray.set(pos.clone().sub(pl.center), up.clone().negate()); const hit = ray.intersectObject(body)[0];
      worst = Math.max(worst, hit ? Math.abs(hit.distance - alt) : 1e9); n++;
    }
    return { n, worst: +worst.toFixed(1), dir: +dir.toFixed(3), start: Math.round(pl.altitude(new V())), safe: pl.entryAlt + c.CONFIG.planet.aiMargin, blocked: c.solids.blocked(new V(), 30) };
  }, map);
  console.log(map, JSON.stringify(r));
  ok(r.worst < 25, `${map}: altitude matches the surface you see (off by ${r.worst} m at most)`);
  ok(r.dir > 0.99, `${map}: up points away from the surface`);
  ok(r.start > r.safe && !r.blocked, `${map}: the start is clear`);
}
const mem = await p.evaluate(() => { const c = window.__vrstar, m = c.renderer.info.memory, out = []; for (let i = 0; i < 4; i++) { for (const id of ['ring', 'topo', 'dyson', 'orbit']) { c.setMap(id); c.renderer.render(c.scene, c.camera); } out.push([m.geometries, m.textures]); } return out; });
ok(Math.abs(mem[3][0] - mem[1][0]) < 60 && Math.abs(mem[3][1] - mem[1][1]) < 4, `swapping maps leaves nothing behind (geometries, textures ${JSON.stringify(mem)})`);
for (const map of ['ring', 'topo', 'dyson']) {
  await p.evaluate((m) => localStorage.setItem('vrstar.map', m), map); await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.ink);
  await p.evaluate(() => { const c = window.__vrstar; window.__low = 1e9; c.entities.add({ update() { for (const f of c.fighters.all) if (f.active && !f.dead) window.__low = Math.min(window.__low, c.planet.altitude(f.position)); } }); });
  const r = await p.evaluate(runMatch, { secs: 90, scen: 'ffa', seed: 11 }), low = await p.evaluate(() => [Math.round(window.__low), window.__vrstar.planet.damageAlt]);
  ok(low[0] > low[1] && low[0] < 1e8, `${map}: AI pilots stay out of the burn zone (lowest ${low[0]} m, burns below ${low[1]} m)`);
}
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(bad ? bad + ' FAILED' : 'ALL OK'); await b.close(); process.exit(bad ? 1 : 0);
