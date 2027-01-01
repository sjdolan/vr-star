// Building the Loop Station over a volume 8 run (src/run/carrierBuild.js, carrierPage.js): who builds one, the marks, the extras, a main part from each boss, the page and the story.
// node scripts/test-carrier-build.mjs [rules screens bosses]   (needs vite on :5199 and PW_PATH; SHOTS = a folder for pictures)
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const out = process.env.SHOTS, want = process.argv.slice(2), part = (x) => !want.length || want.includes(x);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: out ? { width: 1280, height: 960 } : { width: 320, height: 240 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400))); p.on('console', (m) => { if (m.type() === 'error' || /no picture/.test(m.text())) errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), J = JSON.stringify, shot = async (n) => { if (out) { await wait(700); await p.screenshot({ path: `${out}/build-${n}.png` }); } };
const until = async (f, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(100); } return false; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(800);
await ev(() => {
  const c = window.__vrstar, { run } = c;
  window.__fresh = (oratorio, volume) => { run.abandon(); localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 0, starter: 'talon', volume, volumeOpen: 11, oratorio })); run.career.reload(); run.newRun(); run.data.muster = false; return run.data; };
  window.__clean = (sector = 0) => { const d = window.__fresh(2, 8); d.story = []; d.pending = null; while (d.sectorIdx < sector) { d.sectorIdx++; } run.save(); return d; };
  window.__win = (node) => { c.runScreen.show('map'); c.run.startMission(node); };
});
if (part('rules')) {
  let r = await ev(() => [[0, 6], [1, 7], [2, 6], [2, 7], [2, 8], [2, 11]].map(([o, v]) => { const d = window.__fresh(o, v); return [o, d.volume, !!d.carrier, d.story[0], d.sector.rows.flat().filter((n) => n.haul).length]; }));
  ok(J(r) === J([[0, 6, false, 'intro', 0], [1, 7, false, 'intro', 0], [2, 6, false, 'intro', 0], [2, 7, false, 'intro', 0], [2, 8, true, 'build_start', 3], [2, 11, true, 'build_start', 3]]), 'a carrier only after the scan and from volume 8: ' + J(r));
  r = await ev(async () => { const c = window.__vrstar, { makeSector, makeRng } = await import('/src/run/map.js'), { markSector } = await import('/src/run/carrierBuild.js'), S = c.CONFIG.run.sectors, res = { n: {}, bad: 0, forced: 0, kinds: {}, most: 0, routes: 0, sum: 0 };
    for (let seed = 1; seed <= 400; seed++) for (const [i, def] of S.entries()) {
      const plain = JSON.stringify(makeSector(def, makeRng(seed + i * 7919), i)), m = makeSector(def, makeRng(seed + i * 7919), i); markSector(m, def, makeRng(seed + i * 7919 + 4242), seed + i);
      const all = m.rows.flat(), h = all.filter((n) => n.haul); res.n[def.id + h.length] = (res.n[def.id + h.length] || 0) + 1; for (const n of h) res.kinds[n.haul] = (res.kinds[n.haul] || 0) + 1;
      if (h.some((n) => !c.CONFIG.run.missions[n.kind] || n.kind === 'boss') || new Set(h.map((n) => n.row)).size !== h.length || JSON.stringify(m, (k, v) => (k === 'haul' ? undefined : v)) !== plain) res.bad++;
      const best = new Map(); for (const row of [...m.rows].reverse()) for (const n of row) best.set(n.id, (n.haul ? 1 : 0) + Math.max(0, ...n.next.map((id) => best.get(id))));
      const top = Math.max(...m.rows[0].map((n) => best.get(n.id))); res.most = Math.max(res.most, top); res.routes++; res.sum += top;
    } res.sum = +(res.sum / 400).toFixed(1); return res; });
  ok(!r.bad, 'marks on combat missions, a row each, the map itself unchanged. The best route of a whole run has on average ' + r.sum + ' of them: ' + J(r));
  r = await ev(() => { const c = window.__vrstar, { run } = c, d = window.__clean(), before = run.carrier(), seen = []; for (let i = 0; i < 9; i++) { const id = run.haulOf({ haul: 'domes' }); seen.push(id); if (id) run.fitCarrier(id); } d.standing = { authority: 2.5, syndicate: -3 }; return { before, seen, after: run.carrier() }; });
  ok(r.before.stock === 8 && r.before.refill === 60 && !r.before.whole && J(r.seen) === J(['domes', 'domes', 'stock', 'stock', 'stock', 'refill', 'refill', null, null]), 'a marked stop offers something else once its own is at the top: ' + J(r.seen));
  ok(r.after.stock === 17 && r.after.refill === 30 && Math.abs(r.after.dome - 1.6) < 1e-9 && J(r.after.guests) === J([{ faction: 'authority', n: 2 }]), 'all extras, and friends on board: ' + J(r.after));
  r = await ev(() => { const { run } = window.__vrstar, d = window.__clean(); delete d.carrier; run.save(); run.resume(); return [run.carrier(), run.haulOf({ haul: 'stock' })]; }); ok(r[0] === null && r[1] === null, 'a run saved before this: no carrier, and it goes on');
}
if (part('screens')) {
  await ev(() => { const c = window.__vrstar; window.__fresh(2, 8); c.openRun(); }); await until(() => window.__vrstar.runScreen.mode === 'story'); ok(await ev(() => window.__vrstar.runScreen.story.id === 'build_start'), 'the run opens with the plan');
  await ev(() => { const s = window.__vrstar.runScreen.story; s.shown = s.lines.length; }); await shot('1-start');
  await ev(() => { const c = window.__vrstar; window.__fresh(2, 9); c.openRun(); }); await wait(400); ok(await ev(() => { const s = window.__vrstar.runScreen.story; s.shown = s.lines.length; return /still have the plans/.test(s.lines[0]) && s.lines.length === 4; }), 'later runs: the song starts over, and so does the carrier'); await shot('1-start-9');
  let r = await ev(() => { const c = window.__vrstar; window.__clean(); c.runScreen.show('map'); return null; }); await wait(900); await shot('2-map');
  r = await ev(() => { const c = window.__vrstar, S = c.runScreen, go = (code) => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code })); }; const steps = []; for (let i = 0; i < 6 && !steps.includes('carrier'); i++) { go('ArrowLeft'); go('Enter'); steps.push(S.mode); if (S.mode === 'cover') S.show('map'); } return steps; }); ok(r.join() === 'carrier', 'one step left of the first mission: the carrier\'s page'); await shot('3-page-empty');
  r = await ev(async () => { await new Promise((f) => setTimeout(f, 900)); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); return window.__vrstar.runScreen.mode; }); ok(r === 'map', 'and back: ' + r);
  r = await ev(async () => { const c = window.__vrstar, { createCarrierPictures } = await import('/src/run/shipPicture.js'), pics = createCarrierPictures(c, 720, 440), t = performance.now(); pics.get([]); const first = performance.now() - t, u = performance.now(); pics.get(['engine']); return [Math.round(first), Math.round(performance.now() - u)]; }); console.log('     ms for the first picture, and for the next: ' + r);
  for (const [n, parts] of [['engine'], ['engine', 'domes'], ['engine', 'domes', 'guns']].entries()) { await ev((parts) => { const c = window.__vrstar, d = c.run.data; d.carrier = { parts, extras: { stock: parts.length - 1, domes: 1 } }; d.standing.authority = 2; c.runScreen.show('carrier'); }, parts); await shot(`4-page-${n + 1}`); }
  await ev(() => { const c = window.__vrstar, d = window.__clean(), n = d.sector.rows[0][0]; n.kind = 'skirmish'; n.haul = 'stock'; c.runScreen.show('map'); }); await shot('5-map-marked');
  await ev(() => { const c = window.__vrstar; c.runScreen.openCover(c.run.data.sector.rows[0][0], 0); }); await shot('6-cover'); ok(await ev(() => window.__vrstar.runScreen.cover.art.lines.some((l) => /Loop Station here/.test(l))), 'the cover says it');
  await ev(() => { const c = window.__vrstar; c.runScreen.openCover(c.run.data.sector.rows.at(-1)[0], 0); }); ok(await ev(() => window.__vrstar.runScreen.cover.art.lines.some((l) => /gets the engine/.test(l))), 'so does the boss\'s');
}
if (part('bosses')) {
  // a marked mission, then the three bosses
  await ev(() => { const c = window.__vrstar, d = window.__clean(), n = d.sector.rows[0][0]; n.kind = 'patrol'; n.haul = 'refill'; window.__win(n); }); await until(() => window.__vrstar.game.state === 'playing'); await wait(400); await ev(() => window.__vrstar.match.conclude('win')); await until(() => window.__vrstar.game.state === 'run');
  let r = await ev(() => { const c = window.__vrstar, { run } = c, o = [...run.data.pending.offers]; c.runScreen.show('reward'); return o; }); ok(r.length === 4 && r[3] === 'carrier:refill', 'after a marked mission: three upgrades, or one for the carrier: ' + r); await shot('7-reward');
  r = await ev(() => { const { run } = window.__vrstar; const got = run.takeReward('carrier:refill'); return [got, run.data.pending, run.carrier().refill, JSON.parse(localStorage.getItem('vrstar.run')).carrier.extras.refill]; }); ok(J(r) === J([true, null, 45, 1]), 'taken, and saved: ' + J(r));
  for (const [i, id] of ['engine', 'domes', 'guns'].entries()) {
    await ev(() => { const c = window.__vrstar, d = c.run.data; d.story = []; d.pending = null; d.crossroads = false; window.__win(d.sector.rows.at(-1)[0]); }); await until(() => window.__vrstar.game.state === 'playing'); await wait(400); await ev(() => window.__vrstar.match.conclude('win')); await until(() => window.__vrstar.game.state === 'run');
    r = await ev(() => ({ story: window.__vrstar.run.last.story, parts: window.__vrstar.run.data.carrier.parts, marks: window.__vrstar.run.data.sector.rows.flat().filter((n) => n.haul).length, sector: window.__vrstar.run.data.sectorIdx }));
    ok(r.story.at(-1) === 'part_' + id && r.parts.length === i + 1 && r.sector === i + 1 && r.marks === (i < 2 ? 3 : 1), `boss ${i + 1}: ` + J(r));
  }
  r = await ev(async () => { const S = await import('/src/run/story.js'), { run } = window.__vrstar; return [run.carrier().whole, S.storyLines('arrive_core', run.data).join(' ')]; }); ok(r[0] && /so will we/.test(r[1]), 'whole at the Core');
}
ok(!errs.length, 'no errors ' + [...new Set(errs)].slice(0, 3).join(' | ')); console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
