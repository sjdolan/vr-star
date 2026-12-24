// CPU profile of a few seconds of play (default: Fleet 5v5), top self-time functions.
// node scripts/perf-cpuprofile.mjs [fleet|duel|rings] [map]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const mode = process.argv[2] || 'fleet', map = process.argv[3] || 'orbit';
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, map);
await p.reload(); await p.waitForTimeout(3500);
if (mode === 'rings') await p.evaluate(() => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind: 'timetrial', row: 2 }); });
else { await p.keyboard.press(mode === 'fleet' ? 'Digit9' : 'Digit1'); await p.waitForTimeout(300); await p.keyboard.press('Space'); }
await p.waitForTimeout(6000);
const cdp = await p.context().newCDPSession(p);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await cdp.send('Profiler.start'); await p.waitForTimeout(6000);
const { profile } = await cdp.send('Profiler.stop');
const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
const dt = profile.timeDeltas; const cnt = new Map();
profile.samples.forEach((id, i) => cnt.set(id, (cnt.get(id) || 0) + (dt[i] || 0)));
let total = 0;
for (const [id, t] of cnt) { const n = byId.get(id), cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').slice(-2).join('/')}:${cf.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + t); total += t; }
// inclusive time per function too
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
const incl = new Map();
for (const [id, t] of cnt) { const seen = new Set(); let x = id; while (x) { const cf = byId.get(x).callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').slice(-2).join('/')}:${cf.lineNumber + 1}`; if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + t); } x = parent.get(x); } }
const pr = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).forEach(([k, t]) => console.log((100 * t / total).toFixed(1).padStart(5) + '%  ' + k));
console.log('--- self'); pr(self, 30); console.log('--- inclusive'); pr(incl, 45);
await b.close();
