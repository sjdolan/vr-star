// Where the garbage comes from (garbage collection pauses = hitches on the Quest). node scripts/perf-alloc.mjs [fleet|duel|rings]
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const mode = process.argv[2] || 'fleet';
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => { localStorage.setItem('vrstar.map', 'orbit'); localStorage.removeItem('vrstar.run'); });
await p.reload(); await p.waitForTimeout(3500);
if (mode === 'rings') await p.evaluate(() => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind: 'timetrial', row: 2 }); });
else { await p.keyboard.press(mode === 'fleet' ? 'Digit5' : 'Digit1'); await p.waitForTimeout(300); await p.keyboard.press('Space'); }
await p.waitForTimeout(5000);
const cdp = await p.context().newCDPSession(p);
await cdp.send('HeapProfiler.enable');
await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
const f0 = await p.evaluate(() => window.__vrstar.renderer.info.render.frame);
await p.waitForTimeout(6000);
const f1 = await p.evaluate(() => window.__vrstar.renderer.info.render.frame);
const { profile } = await cdp.send('HeapProfiler.stopSampling');
const by = new Map(); let total = 0;
const walk = (n, stack) => { const cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').slice(-2).join('/').replace(/\?.*$/, '')}:${cf.lineNumber + 1}`; if (n.selfSize) { by.set(k, (by.get(k) || 0) + n.selfSize); total += n.selfSize; } for (const c of n.children) walk(c, stack); };
walk(profile.head, []);
const frames = Math.max(1, f1 - f0);
console.log(`${mode}: ~${(total / frames / 1024).toFixed(1)} KB allocated per frame (${frames} frames)`);
for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log((v / frames / 1024).toFixed(2).padStart(7) + ' KB/f  ' + k);
await b.close();
