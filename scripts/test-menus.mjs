// Every menu in the comic style: draws each screen and checks that its words are big enough, dark or light enough for what is behind them, and on the page.
// node scripts/test-menus.mjs [outdir for pictures]   Needs vite on :5199 and PW_PATH.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const LEAST = 13, CONTRAST = 4;   // the smallest lettering allowed (canvas pixels) and the least contrast against what is behind it
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || /failed|no picture/.test(m.text())) errs.push(m.text().slice(0, 300)); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => {
  let now = 1000, q = []; performance.now = () => now; window.requestAnimationFrame = (f) => q.push(f);   // hand-cranked frames
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
  localStorage.setItem('vrstar.look', 'ink');
  // Every word drawn is measured just before it goes on: its size, whether it stays on the canvas, and its contrast with the mean colour behind it.
  const P = CanvasRenderingContext2D.prototype, real = P.fillText, lum = (r, g2, b2) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g2) + 0.0722 * f(b2); };
  window.__words = [];
  P.fillText = function (s, x, y, mw) {
    const px = parseFloat((/([\d.]+)px/.exec(this.font) || [])[1]);
    if (this.canvas.width >= 800 && this.canvas.height >= 700 && String(s).trim() && !this.getTransform().b) {
      const w = Math.min(this.measureText(s).width, mw || 1e9), l = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' ? x - w : x, k = this.getTransform().a || 1, W = this.canvas.width / k;   // (k: a menu has more dots than its layout says)
      
      const e = { s: String(s).slice(0, 50), px, font: this.font, off: l < 14 || l + w > W - 14 || y > this.canvas.height / k - 14, c: 99 };
      const c = /^#(..)(..)(..)$/.exec(this.fillStyle);
      if (c && this.globalAlpha === 1 && /Comic Neue/.test(this.font)) {
        const d = this.getImageData(Math.max(0, l) * k, Math.max(0, y - px * 0.4) * k, Math.max(1, Math.min(w, W - l) * k), Math.max(1, px * 0.8 * k)).data; let r = 0, g = 0, bl = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; }
        const n = d.length / 4, a = lum(r / n, g / n, bl / n), t = lum(...c.slice(1).map((h) => parseInt(h, 16))); e.c = (Math.max(a, t) + 0.05) / (Math.min(a, t) + 0.05);
      }
      window.__words.push(e);
    }
    return real.apply(this, arguments);
  };
});
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG && window.__vrstar.patchbay);
await p.evaluate(async () => { await (await import('/src/ui/comic.js')).fontsReady; const c = window.__vrstar; c.CONFIG.audio.enabled = false; const real = c.renderer.render.bind(c.renderer); c.renderer.render = (s, cam) => { if (s !== c.scene && s !== c.flightDeck.scene) real(s, cam); }; window.__step(60); });

const press = async (k) => { await p.evaluate(() => window.__step(60)); await p.keyboard.down(k); await p.evaluate(() => window.__step(3)); await p.keyboard.up(k); await p.evaluate(() => window.__step(3)); };
async function look(name, set, arg) {   // set the screen up, draw it, check its words, keep a picture
  const r = await p.evaluate(async ({ set, arg }) => {
    window.__step(2); window.__words = []; await (0, eval)(`(${set})`)(window.__vrstar, arg); window.__step(4);
    let u = null; window.__vrstar.ship.traverseVisible((o) => { const i = o.isMesh && o.renderOrder >= 5000 && o.material && o.material.map && o.material.map.image; if (i && i.width >= 800 && i.height >= 700) u = i.toDataURL('image/jpeg', 0.88); });
    return { u, words: window.__words };
  }, { set: String(set), arg });
  if (out && r.u) fs.writeFileSync(`${out}/${name}.jpg`, Buffer.from(r.u.split(',')[1], 'base64'));
  const bad = [...new Set(r.words.filter((w) => w.px < LEAST || w.off || w.c < CONTRAST || !/Comic Neue|Bangers/.test(w.font)).map((w) => `\n       "${w.s}" ${w.px.toFixed(0)}px${w.off ? ' OFF THE PAGE' : ''}${w.c < CONTRAST ? ` contrast ${w.c.toFixed(1)}` : ''}${/Comic Neue|Bangers/.test(w.font) ? '' : ' plain font'}`))];
  ok(r.u && r.words.length > 3 && !bad.length, `${name}: ${r.words.length} pieces of text${bad.join('')}`);
  return r.words.map((w) => w.s);
}

await look('lobby', (c) => { c.openMenu(null); });
await look('lobby-result', (c) => { c.openMenu({ outcome: 'win', names: 'CYAN TEAM' }); c.game.result = c.game.result || { outcome: 'win', names: 'CYAN TEAM' }; });
await press('Digit5'); await press('KeyG'); await look('lobby-ffa', () => { window.__vrstar.game.lives++; });
// the duel screen, with a pretend other player
await look('duel', (c) => { c.openDuel(); });
await look('duel-join', () => { for (const code of ['ArrowRight', 'Enter', 'Digit4', 'Digit2']) { dispatchEvent(new KeyboardEvent('keydown', { code })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code })); window.__step(3); } });
await look('duel-code', (c) => { c.duel.guest = false; c.duel.phase = 'calling'; c.duel.code = '4271'; c.duel.setup.mode = 'duel'; });
await look('duel-coop', (c) => { c.duel.setup.mode = 'coop'; });
await p.evaluate(() => { const c = window.__vrstar; c.duel.phase = 'off'; c.duel.code = null; c.openLobby(); });
await look('settings', (c) => { c.openSettings(); });
await p.evaluate(() => window.__vrstar.openLobby());
await look('sound', (c) => { c.calibrate.open(); });
await press('Escape');

// the mixing deck, with each of its faders and buttons chosen
await p.evaluate(() => window.__vrstar.openLobby());
for (let i = 0; i < 13; i++) { const words = await look(`deck-${i}`, (c, i) => { if (!c.deck.isOpen) { c.deck.open(i % 2 ? 'campaign' : 'skirmish', () => {}); window.__step(10); } if (i > 7) c.mix.setPreset(c.deck.mode, i > 10 ? 4 : i > 9 ? 2 : 6); for (let k = 0; k < (i ? 1 : 0); k++) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' })); window.__step(3); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' })); } window.__step(60); }, i); ok(words.includes('ACCURACY') && words.includes('MASTER'), `deck-${i} is the deck`); }
await press('Escape'); await p.evaluate(() => window.__vrstar.openLobby());

await look('patchbay-new', (c) => { ['run', 'vault', 'career'].forEach((k) => localStorage.removeItem('vrstar.' + k)); c.openPatchbay(); });
const RUN = (c) => {   // a well-stocked run
  const r = c.run; r.newRun(); const d = r.data; d.story = []; d.pending = null; d.muster = false; d.money = 1640; d.hullFrac = 0.55; d.sectorIdx = 1; d.stats.missions = 7; d.stats.kills = 31; d.stats.earned = 4210;
  d.items = { shieldcap: 2, armour: 1, heavycells: 2, nozzles: 1, salvagerig: 1, lens: 1 }; d.standing = { authority: 3, syndicate: -2 };
  ['kestrel', 'corvette', 'lance'].forEach((k) => r.addShip(k)); d.fleet[2].hull = 0.3; d.loans = [{ id: 'l1', faction: 'authority', ship: 'allegro', name: 'AUTHORITY ALLEGRO 1', left: 2 }]; d.patch = [{ id: 'w1', name: 'FUZZ', ship: 'kestrel', pilot: 'ace' }];
  if (!r.vault.ships.length) { r.vault.add('corvette', { shieldcap: 1 }); r.vault.add('talon', { lens: 2, armour: 1 }); }
};
await p.evaluate((f) => { (0, eval)(`(${f})`)(window.__vrstar); }, String(RUN));
await look('patchbay-run', (c) => { c.openPatchbay(); });
for (let si = 0; si < 4; si++) await look(`map-${si}`, (c, si) => { c.run.data.sectorIdx = si; c.runScreen.show('map'); }, si);
await look('hangar', (c) => { c.run.data.sectorIdx = 1; c.runScreen.show('hangar'); });
await look('overview', (c) => { c.runScreen.show('ship'); });
await look('reward', (c) => { c.run.data.pending = { type: 'reward', offers: ['rcs', 'afterburner', 'lens'], from: 'ACE DUEL' }; c.runScreen.show('reward'); });
await look('shop', (c) => { const d = c.run.data; d.pending = null; d.sector = d.sector || {}; const n = d.sector.rows.flat().find((x) => x.kind === 'trader') || d.sector.rows[0][0]; const was = n.kind; n.kind = 'trader'; c.run.visit(n); n.kind = was; c.runScreen.show('shop'); });
// every upgrade, ship and hire the trader could have, eight at a time
for (let n = 0; n < 4; n++) await look(`shop-${n}`, async (c, n) => {
  const { ITEMS } = await import('/src/run/items.js'), d = c.run.data, L = c.CONFIG.classes.list;
  const all = [...Object.keys(ITEMS).map((id) => ({ id, sold: false })), ...['kestrel', 'talon', 'bassdrop', 'corvette', 'lance', 'bastion'].filter((k) => L[k]).map((k) => ({ id: 'ship:' + k, ship: k, sold: false })), { id: 'relic:teleporter', sold: false }];
  d.money = 9000; d.pending = { type: 'shop', repairSold: false, stock: all.slice(n * 8, n * 8 + 8) }; c.runScreen.show('shop');
}, n);
await look('dock', (c) => { c.run.data.pending = { type: 'dock', used: false }; c.runScreen.show('dock'); });
await look('contact', (c) => { c.run.data.pending = { type: 'contact', used: false }; c.runScreen.show('contact'); });
await look('camp', (c) => { c.run.data.pending = null; c.runScreen.show('camp'); });
await look('muster', (c) => { c.run.data.muster = true; c.runScreen.show('muster'); });
const last = { label: 'ACE DUEL', kills: 6, hits: 84, onBeat: 71, perfect: 40, earned: 312, bonus: 220, hullFrac: 0.62, repaired: 0.1, fleet: ['CORVETTE hull 40%', 'FUZZ came home', 'AUTHORITY ALLEGRO 1: 1 mission left'], node: { kind: 'skirmish' }, xp: { total: 17, ranks: [] }, detail: 'Cargo saved: 80% of the full price' };
for (const [name, o] of Object.entries({ win: { outcome: 'win' }, rankup: { outcome: 'win', xp: { total: 17, ranks: [{ unlocks: ['ship:kestrel', 'item:reverb'] }] } }, lose: { outcome: 'lose' }, fail: { outcome: 'fail', why: 'The convoy was lost' }, retreat: { outcome: 'retreat' }, complete: { outcome: 'win', victory: true }, retired: { outcome: 'retired', label: '', stored: 'corvette' } }))
  await look(`result-${name}`, (c, o) => { c.run.data.muster = false; c.run.last = o; c.runScreen.show('result'); }, { ...last, ...o });
await p.evaluate(() => { const c = window.__vrstar; c.openMenu(null); });
await press('Enter'); await press('Enter'); await press('Escape'); await press('ArrowDown'); await look('pause', () => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown' })); window.__step(4); });
const cut = await p.evaluate(() => [...window.__vrstar.runScreen.cut]); ok(!cut.length, `every card shows all its words ${cut.join(', ')}`);
ok(!errs.length, 'no errors ' + errs.slice(0, 4).join(' | '));
await b.close(); process.exit(fails ? 1 : 0);
