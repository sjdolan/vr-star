// Standing with the Syndicate (CONFIG.run.standing), in a browser: only wins against its ships cost standing, and the Fat Cat's
// offer to overlook a mission for a cut of its pay (story card offer_overlook): asked, paid, refused, too poor, saved.
// node scripts/test-standing.mjs [outdir for a picture]   Needs vite on :5199 and PW_PATH.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto(process.env.BASE || 'http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.clear()); await p.reload();
await p.waitForFunction(() => window.__vrstar && window.__vrstar.run && window.__vrstar.runScreen); await p.waitForTimeout(2500);
// one mission won (or not) on a fresh run where the Fat Cat has already made his first offer
await p.evaluate(() => {
  const c = window.__vrstar, r = c.run;
  window.__win = (kind, chance, { money = 100, sector = 0, outcome = 'win', row = 1 } = {}) => {
    c.CONFIG.run.standing.overlook.chance = chance;
    r.newRun(); const d = r.data; d.sectorIdx = sector; d.story = []; d.flags.offer = true; d.flags.paid = true; d.sectorWins = 1; d.standing = { authority: 0, syndicate: 2.5 };
    r.startMission({ id: 't', kind, row, next: [] }); r.mission.money = money; r.endMission({ outcome });
    const res = { st: { ...r.data.standing }, story: [...r.data.story], overlook: r.data.overlook || null, money: r.data.money, bonus: r.last ? r.last.bonus : 0 };
    c.runScreen.show('map');   // (off the results page: the next fresh run has no results to draw)
    return res;
  };
});
const win = (...a) => p.evaluate((x) => window.__win(...x), a), J = JSON.stringify;
let r = await win('timetrial', 1); ok(r.st.syndicate === 2.5 && r.st.authority === 0 && !r.story.length, 'a ring trial changes no standing and brings no offer ' + J(r));
r = await win('mining', 1); ok(r.st.syndicate === 2.5 && r.st.authority === 0 && !r.story.length, 'nor does ore mining ' + J(r));
r = await win('skirmish', 0); ok(r.st.syndicate === 1.5 && r.st.authority === 1 && !r.story.length, 'a fight costs 1; chance 0 = no offer ' + J(r));
r = await win('skirmish', 1, { outcome: 'fail' }); ok(r.st.syndicate === 2.5 && !r.story.length, 'a failed mission: no change, no offer ' + J(r));
r = await win('skirmish', 1, { sector: 1 }); ok(r.st.syndicate === 2.5 && !r.story.length, "the Choir's sector: no change, no offer " + J(r));
r = await win('skirmish', 1); ok(r.story.join() === 'offer_overlook' && r.overlook.standing === 1 && r.overlook.price === Math.round((100 + r.bonus) * 0.25), 'chance 1: he offers to overlook it for a quarter of the pay ' + J(r));
r = await p.evaluate(() => { const c = window.__vrstar, a = c.run; a.save(); a.resume(); const kept = !!a.data.overlook, m = a.data.money; const poor = (a.data.money = 1, a.answerOffer(true, 'overlook')); a.data.money = m; const price = a.data.overlook.price, paid = a.answerOffer(true, 'overlook'); return { kept, poor, paid, cost: m - a.data.money === price, st: a.data.standing.syndicate, left: a.data.overlook }; });
ok(r.kept && !r.poor && r.paid && r.cost && r.st === 2.5 && !r.left, 'saved; too poor = refused; paid = standing back to 2.5 ' + J(r));
await win('skirmish', 1); r = await p.evaluate(() => { const a = window.__vrstar.run, m = a.data.money; a.answerOffer(false, 'overlook'); return { same: a.data.money === m, st: a.data.standing.syndicate, left: a.data.overlook }; });
ok(r.same && r.st === 1.5 && !r.left, 'refused: nothing more happens ' + J(r));
r = await p.evaluate(() => { let n = 0; for (let i = 0; i < 120; i++) if (window.__win('skirmish', 0.5).story.length) n++; return n; }); ok(r > 38 && r < 82, `about half the wins bring an offer: ${r} of 120`);
// the card itself: keyboard, PAY
await win('skirmish', 1); const before = await p.evaluate(() => { const c = window.__vrstar; c.match.over = false; c.openRun(); return { m: c.run.data.money, price: c.run.data.overlook.price }; });
const story = () => p.evaluate(() => { const c = window.__vrstar, s = c.runScreen.story; return { mode: c.runScreen.mode, id: s && s.id, all: s && s.shown >= s.lines.length }; });
for (let i = 0; i < 40 && !((await story()).all); i++) await p.waitForTimeout(400);
r = await story(); ok(r.mode === 'story' && r.id === 'offer_overlook' && r.all, 'the card opens ' + J(r));
if (out) { await p.waitForTimeout(700); await p.screenshot({ path: out + '/overlook.png' }); }
await p.waitForTimeout(700); await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
r = await p.evaluate(() => { const c = window.__vrstar; return { mode: c.runScreen.mode, m: c.run.data.money, st: c.run.data.standing.syndicate }; });
ok(r.mode !== 'story' && r.m === before.m - before.price && r.st === 2.5, 'PAY: charged once, standing back, on to the reward ' + J(r));
if (errs.length) { console.log('ERRORS', errs.slice(0, 4)); fails++; }
console.log(fails ? `${fails} FAILURES` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
