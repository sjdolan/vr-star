// Where the "CPU game" time goes (everything in a frame before the main render): per entity kind, the ink style's
// update (outline culling + scene scan), the turret video windows (a second scene render). Real loop, worker on.
// node scripts/perf-game-split.mjs [map] [preset digit] [secs]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const map = process.argv[2] || 'garrison', key = process.argv[3] || '4', secs = +(process.argv[4] || 8);
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.look', 'ink'); }, map);
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('Digit' + key); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(5000);
const r = await p.evaluate(async (secs) => {
  const c = window.__vrstar, T = {}; let frames = 0;
  const add = (k, ms) => { T[k] = (T[k] || 0) + ms; };
  const wrap = (obj, fn, key) => { const f = obj[fn]; obj[fn] = function (...a) { const t = performance.now(); const v = f.apply(this, a); add(key, performance.now() - t); return v; }; };
  const label = (e) => e.cls || e.kind || e.name || (e.constructor && e.constructor.name !== 'Object' ? e.constructor.name : '') || Object.keys(e).slice(0, 2).join('+');
  for (const e of c.entities.list) if (e.update) wrap(e, 'update', 'ent:' + label(e));
  wrap(c.ink, 'update', 'ink.update'); wrap(c.turretCams, 'render', 'turretCams'); wrap(c.avoid, 'flush', 'avoid.flush');
  wrap(c.renderer, 'render', 'renderer.render(all)');
  let inTC = false, tcN = 0, tcMs = 0, mainN = 0, mainMs = 0, mainCalls = 0, tcCalls = 0;
  { const tr = c.turretCams.render; c.turretCams.render = function (...a) { inTC = true; try { return tr.apply(this, a); } finally { inTC = false; } }; }
  { const rr = c.renderer.render; c.renderer.render = function (...a) { const t = performance.now(); const v = rr.apply(this, a); const e = performance.now() - t;
      if (inTC) { tcN++; tcMs += e; tcCalls += c.renderer.info.render.calls; } else { mainN++; mainMs += e; mainCalls += c.renderer.info.render.calls; } return v; }; }
  window.__rs = () => ({ turretRenders: tcN, msPerTurretRender: +(tcMs / tcN).toFixed(2), callsPerTurretRender: Math.round(tcCalls / tcN), msPerMainRender: +(mainMs / mainN).toFixed(2), callsPerMain: Math.round(mainCalls / mainN) });
  const eu = c.entities.update; c.entities.update = function (...a) { frames++; const t = performance.now(); const v = eu.apply(this, a); add('entities(total)', performance.now() - t); return v; };
  await new Promise((res) => setTimeout(res, secs * 1000));
  const out = Object.entries(T).map(([k, v]) => [k, +(v / frames).toFixed(3)]).sort((a, b) => b[1] - a[1]);
  return { rs: window.__rs(), frames, ships: (c.ships || []).length, playerClass: c.classes && c.classes.current ? c.classes.current() : '?', top: out.slice(0, 22) };
}, secs);
console.log(map, key, r.frames, 'frames', r.ships, 'ships', JSON.stringify(r.rs)); for (const [k, v] of r.top) console.log('  ', v.toFixed(3).padStart(7), 'ms', k);
await b.close();
