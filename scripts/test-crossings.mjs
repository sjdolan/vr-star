// Stations and carriers: no two pieces share a surface in different colours, no long beam runs through a thin piece (scripts/lineup/crossings.js).
//   node scripts/test-crossings.mjs        (needs vite on :5199 and PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage(); await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/scripts/lineup/carriers.html`); await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
const r = await p.evaluate(async () => { const m = await import('/scripts/lineup/crossings.js'), out = {}; for (const k of [...m.STATIONS, ...m.CARRIERS]) out[k] = m.check(k); return out; });
let bad = 0;
for (const [k, { shared, through }] of Object.entries(r)) {
  // (a carrier's paints have layers, so there only the same layer flickers)
  const S = shared.filter((s) => { const [x, y] = s.layers.split('/'); return x === y; }); bad += S.length + through.length;
  console.log(`${S.length + through.length ? 'FAIL' : 'ok  '} ${k}: ${S.length} shared surfaces, ${through.length} beams through thin pieces${shared.length > S.length ? ` (${shared.length - S.length} more surfaces told apart by their layer)` : ''}`);
  for (const s of S.slice(0, 6)) console.log('      shared', JSON.stringify(s)); for (const s of through.slice(0, 6)) console.log('      through', JSON.stringify(s));
}
await b.close(); process.exit(bad ? 1 : 0);
