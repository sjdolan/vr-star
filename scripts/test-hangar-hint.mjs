// The reminder to pick a squad in the hangar (run/runScreen.js): once a run, the first time you have more ships than places.
// Needs vite on :5199 and PW_PATH. node scripts/test-hangar-hint.mjs [outdir]
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp/hint'; (await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 960, height: 720 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), key = async (k) => { await p.waitForFunction(() => window.__vrstar.runScreen.armed); await p.keyboard.press(k); await p.waitForTimeout(400); };
const st = () => ev(() => { const s = window.__vrstar.runScreen; return { mode: s.mode, hint: s.hint && s.hint.sel }; });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.runScreen); await p.waitForTimeout(1500);
const fleet = (n) => ev((n) => { const { run, runScreen } = window.__vrstar; run.newRun(); run.data.pending = null; run.data.story = []; for (let i = 0; i < n; i++) run.data.fleet.push({ ...run.data.fleet[0], id: 'x' + i, items: {} }); runScreen.show('map'); }, n);
await fleet(5); let s = await st(); ok(s.mode === 'map' && s.hint === null, 'a squad that fits: no reminder ' + JSON.stringify(s));
await fleet(6); s = await st(); ok(s.mode === 'map' && s.hint === 0, 'one ship too many: the reminder comes up ' + JSON.stringify(s));
await p.waitForTimeout(800); await p.screenshot({ path: out + '/hint.png' });
await key('Enter'); s = await st(); ok(s.mode === 'hangar' && s.hint === null, 'OPEN HANGAR goes to the hangar ' + JSON.stringify(s));
await ev(() => window.__vrstar.runScreen.show('map')); s = await st(); ok(s.hint === null, 'it comes once a run');
await fleet(6); await key('ArrowLeft'); await key('Enter'); s = await st(); ok(s.mode === 'map' && s.hint === null, 'LATER closes it, back on the map ' + JSON.stringify(s));
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
