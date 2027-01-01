// Pop art: every story message as a comic page (does each line fit its balloon?), and the comic hits beside your kills.
// node scripts/test-comic.mjs [outdir for pictures]   Needs vite on :5199 and PW_PATH.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || /failed|no picture/.test(m.text())) errs.push(m.text().slice(0, 300)); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => {   // hand-cranked frames on a clock of our own
  let now = 1000, q = []; performance.now = () => now; window.requestAnimationFrame = (f) => q.push(f);
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
  const s = (ship, team) => ({ on: true, ship, team });
  localStorage.setItem('vrstar.look', 'ink'); localStorage.setItem('vrstar.rhythmOn', '1'); localStorage.setItem('vrstar.map', 'orbit');
  localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [s('talon', 1), s('talon', 2), s('kestrel', 2), s('chorister', 2), s('corvette', 2), ...Array.from({ length: 5 }, () => ({ on: false, ship: 'talon', team: 2 }))] }));
});
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG);
await p.evaluate(async () => { await (await import('/src/ui/comic.js')).fontsReady; window.__real = window.__vrstar.renderer.render; });

// --- the story pages, straight from the drawing code ---
const pages = await p.evaluate(async () => {
  const [{ createStoryPage }, { STORY, storyLines }, comic] = await Promise.all([import('/src/run/storyPage.js'), import('/src/run/story.js'), import('/src/ui/comic.js')]);
  const c = document.createElement('canvas'); c.width = 1280; c.height = 960; const g = c.getContext('2d'), page = createStoryPage(window.__vrstar, 1280, 960), res = [];
  const real = g.fillText.bind(g); let min = 99; g.fillText = (...a) => { if (/Comic Neue/.test(g.font) && !/^Enter/.test(a[0])) min = Math.min(min, parseFloat(/([\d.]+)px/.exec(g.font)[1])); return real(...a); };
  const end = (o) => ({ encore: { escaped: true, scanned: false, fell: false, ...o } });   // (the pages that depend on what happened)
  const all = [...Object.keys(STORY).map((id) => [id]), ['intro', { again: true }, 'again'], ['build_start', { volume: 9 }, 'later'], ['arrive_core', { oratorio: 2, volume: 8, carrier: { parts: [], extras: {} } }, 'carrier'], ['core_again', { oratorio: 2, carrier: { parts: [], extras: {} }, ...end({}) }, 'carrier'], ['intro', { again: true, oratorio: 1 }, 'met'], ['boss_syndicate', { flags: { paid: true } }, 'paid'], ['arrive_core', { oratorio: 1, volume: 6 }, 'met'], ['arrive_core', { oratorio: 1, volume: 7 }, 'scan'], ['arrive_core', { oratorio: 2, volume: 7 }, 'scanned'],
    ['core_escape', end({ fell: true }), 'fell'], ['core_scan', end({ scanned: true }), 'done'], ['core_scan', end({ scanned: true, fell: true }), 'done-fell'], ['core_scan', end({ fell: true }), 'fell'], ['core_again', { oratorio: 2, ...end({ fell: true }) }, 'fell']];
  for (const [id, d, tag] of all) {
    const lines = storyLines(id, d || { standing: { syndicate: 4, authority: 4 } }); min = 99;
    page.draw(g, { card: STORY[id], place: 'THE OFF-BEAT REACHES', lines, shown: lines.length, buttons: STORY[id].choice ? [{ r: { x: 330, y: 800, w: 300, h: 84 }, label: 'PAY 120 CR', on: true }, { r: { x: 650, y: 800, w: 300, h: 84 }, label: 'REFUSE' }] : [{ r: { x: 440, y: 800, w: 400, h: 84 }, label: 'NEXT', on: true }] });
    res.push({ id: tag ? `${id}-${tag}` : id, n: lines.length, min, img: c.toDataURL('image/jpeg', 0.85) });
  }
  return res;
});
for (const q of pages) { if (out) fs.writeFileSync(`${out}/story-${q.id}.jpg`, Buffer.from(q.img.split(',')[1], 'base64')); }
ok(pages.every((q) => q.min >= 22), `all ${pages.length} messages fit their balloons (smallest type ${Math.min(...pages.map((q) => q.min))} px)`);

// --- the hits ---
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; c.renderer.render = () => {}; window.__step(60); });
await p.keyboard.down('Space'); await p.evaluate(() => window.__step(4)); await p.keyboard.up('Space'); await p.evaluate(() => window.__step(200));
const hits = () => p.evaluate(() => { const o = []; window.__vrstar.scene.traverse((x) => { if (x.name === 'comicHit' && x.visible) o.push(x.scale.x); }); return o.length; });
const kill = (i, mine) => p.evaluate(([i, mine]) => { const c = window.__vrstar, f = c.fighters.all.filter((x) => x.active)[i], V = f.position.constructor; f.position.copy(c.ship.localToWorld(new V(i % 2 ? -14 : 12, 6, -190))); const by = mine ? c.player : c.fighters.all.find((x) => x.active && x !== f); for (let k = 0; k < 400 && !f.dead; k++) f.hit(5, f.position, { source: by }); window.__step(8); return f.dead; }, [i, mine]);
const shot = (n) => out && p.evaluate(() => { const c = window.__vrstar; c.renderer.render = window.__real; c.renderer.render(c.scene, c.camera); const u = c.renderer.domElement.toDataURL('image/jpeg', 0.9); c.renderer.render = () => {}; return u; }).then((u) => fs.writeFileSync(`${out}/${n}.jpg`, Buffer.from(u.split(',')[1], 'base64')));
ok(await p.evaluate(() => window.__vrstar.game.state) === 'playing', 'the match starts');
ok(await kill(0, false) && await hits() === 0, 'no star for a kill that is not yours');
await p.evaluate(() => window.__vrstar.rhythm.say('PERFECT!', '#ffd34a', 'x12')); ok(await kill(1, true) && await hits() === 1, 'a star beside your kill'); await shot('hit-fighter');
await p.evaluate(() => window.__step(60)); ok(await hits() === 0, '...gone within a second');
await p.evaluate(() => window.__vrstar.rhythm.say('GUNS JAMMED', '#ff3a2a', '2 misses: wait for the next bar')); ok(await kill(3, true) && await hits() === 1, 'a star for the big ship'); await shot('hit-big');
const words = await p.evaluate(() => { const h = window.__vrstar.comicHits, V = window.__vrstar.ship.position.constructor, a = [], z = []; for (let i = 0; i < 60; i++) { a.push(h.show(new V())); z.push(h.show(new V(), true)); } h.clear(); return { a: [...new Set(a)].sort().join(), z: [...new Set(z)].sort().join(), twice: a.some((w, i) => i && w === a[i - 1]) }; });
ok(words.a === 'BOOM!,POW!,ZAP!' && words.z === 'KABLAM!,KABOOM!' && !words.twice, `words: ${words.a} / ${words.z}, never twice running`);
ok(!errs.length, 'no errors ' + errs.slice(0, 4).join(' | '));
await b.close(); process.exit(fails ? 1 : 0);
