// Screenshot of the ring trial course from just behind ring 1 (to compare looks). node scripts/shot-rings.mjs out.png
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => { localStorage.removeItem('vrstar.run'); });
await p.reload(); await p.waitForTimeout(3500);
await p.evaluate(() => { Math.random = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(); const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind: 'timetrial', row: 2 }); });
await p.waitForTimeout(2500);
await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state, R = o.rings[1], P = o.rings[0];
  c.ship.position.copy(P.pos).addScaledVector(R.pos.clone().sub(P.pos).normalize(), -60); o.prev.copy(c.ship.position);
  c.ship.lookAt(R.pos); c.ship.rotateY(Math.PI); c.flight.reset && c.flight.reset(); c.controls.throttle = 0; });
await p.waitForTimeout(400);
if (process.env.HIDE) await p.evaluate((h) => { const g = window.__vrstar.objective.state.ringSet.group; g.children[+h].visible = false; }, process.env.HIDE);
const n = await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(window.__vrstar.renderer.info.render.calls))));
await p.screenshot({ path: process.argv[2] || '/tmp/rings.png' }); console.log('draw calls', n); await b.close();
