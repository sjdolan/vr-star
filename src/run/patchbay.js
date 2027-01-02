// ---------------------------------------------------------------------------
// patchbay.js - THE PATCHBAY: the campaign's home screen between runs (design doc phase 7).
//
//   ctx.openPatchbay() shows it (the title's CAMPAIGN, the sector map's and the results screen's PATCHBAY button); ctx.game.state is
//   'patchbay' while it is up. On it: your rank and what the next ones bring, the ships in storage, the free ship to start in, the volume (how hard the next
//   run is: run/volume.js), the people who remember you, the codex (run/codexPage.js), the mixing deck (difficulty: ui/mixingDeck.js),
//   continue / new run, the backup file and RESET PROGRESS (run/saves.js).
//   Up / down / left / right and Enter / A / trigger, or click / point at a button. Esc / B: the title screen.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createMenuPanel } from '../ui/menuPanel.js';
import { SPEECH, fontsReady } from '../ui/comic.js';
import { ITEMS, CAT_COL } from './items.js';
import { shipLabel } from './fleet.js';
import { createCodexPage } from './codexPage.js';
import { volumeText } from './volume.js';
import { protect, downloadBackup, chooseBackup, applyBackup } from './saves.js';

const W = 1280, H = 960;
const PINK = '#ff8af0', GOLD = '#ffe27a', CYAN = '#35e0ff', GREEN = '#5dff8a', VIOLET = '#b59bff', DIM = '#7fb6d6', RED = '#ff7a6a';

// what a rank brings, in words
export function unlockName(u) {
  const [type, id] = u.split(':');
  if (type === 'ship') return `start in the ${shipLabel(id)}`;
  if (type === 'item') return ITEMS[id].name;
  if (type === 'offers') return `${CONFIG.run.career.rankOffers} starting upgrades to pick from`;
  if (type === 'wingman') return id === '1' ? 'start with a wingman from your roster' : 'a second starting wingman';
  return `${id} cockpit paint`;
}

export function createPatchbay({ ship, camera, element, ctx, audio, run }) {
  const L = CONFIG.launch, game = ctx.game, C = CONFIG.run.career, V = CONFIG.run.volume;
  let sureAt = 0;
  let sel = 'go', key = '', sure = null, note = null, backup = null, safe = null, up = false, page = 'home';   // sure = the button that waits for a second press; note = { text, col }

  // --- the buttons: rows of { id, label, sub, col, do } ---
  function rows() {
    if (page === 'codex') return codex.rows(goHome);
    const save = run.summary(), career = run.career, more = career.starters.length > 1;
    const sector = save && CONFIG.run.sectors[save.sectorIdx];
    const top = [];
    if (save) top.push({ id: 'go', label: 'CONTINUE RUN', sub: `${sector.name || 'Sector ' + (save.sectorIdx + 1)}, ${save.stats.missions} missions won${save.volume > V.base ? `, volume ${save.volume}` : ''}`, col: GREEN, do: () => leave(() => ctx.openRun()) });
    top.push({ id: save ? 'new' : 'go', label: save && sure === 'new' ? 'END IT AND START AGAIN?' : 'NEW RUN', sub: save ? (sure === 'new' ? 'Press again: the run in progress is lost' : 'Ends the run in progress') : 'From the galaxy\'s rim to its core', col: save ? (sure === 'new' ? RED : CYAN) : GREEN, do: startNew });
    top.push({ id: 'ship', label: `START IN: ${shipLabel(career.starter)}`, sub: more ? 'Press to change your free ship' : 'More free ships come with your rank', col: more ? VIOLET : DIM, do: nextStarter });
    top.push({ id: 'volume', label: `VOLUME ${career.volume}`, sub: career.volumeOpen > V.base ? 'Press to change how hard it is' : 'Win at the Core to turn it up', col: career.volumeOpen > V.base ? GOLD : DIM, do: nextVolume });
    const low = [
      { id: 'people', label: page === 'people' ? 'RANKS AND SHIPS' : 'PEOPLE', col: PINK, do: () => { page = page === 'people' ? 'home' : 'people'; } },
      { id: 'codex', label: `CODEX ${run.codex.found}/${run.codex.total}`, col: CYAN, do: () => { page = 'codex'; codex.open(); sel = codex.first; } },
      { id: 'mix', label: 'MIXING DECK', sub: ctx.mix.word('campaign').toLowerCase(), col: GOLD, do: () => leave(() => ctx.deck.open('campaign', () => ctx.openPatchbay('mix'))) },
      { id: 'save', label: 'SAVE BACKUP', col: DIM, do: saveFile },
      { id: 'load', label: backup ? 'REPLACE EVERYTHING?' : 'LOAD BACKUP', col: backup ? RED : DIM, do: loadFile },
      { id: 'reset', label: sure === 'reset' ? 'WIPE IT ALL?' : 'RESET PROGRESS', col: sure === 'reset' ? RED : DIM, do: resetAll },
      { id: 'title', label: 'TITLE MENU', col: DIM, do: () => leave(() => ctx.openTitle()) },
    ];
    const place = (list, y, h) => { const w = (W - 80 - (list.length - 1) * 18) / list.length; list.forEach((b, i) => { b.rect = { x: 40 + i * (w + 18), y, w, h }; }); return list; };
    return [place(top, 706, 98), place(low, 820, 62)];
  }
  const all = () => rows().flat();
  const current = () => all().find((b) => b.id === sel) || all()[0];

  // --- what they do ---
  function goHome() { codex.close(); page = 'home'; sel = 'codex'; key = ''; }
  function leave(then) { codex.close(); P.mesh.visible = false; up = false; then(); }
  function startNew() {
    if (run.hasSave() && sure !== 'new') { sure = 'new'; return; }
    leave(() => { run.abandon(); ctx.openRun(); });
  }
  function nextStarter() {
    const s = run.career.starters;
    if (s.length > 1) run.career.setStarter(s[(s.indexOf(run.career.starter) + 1) % s.length]);
    else note = { text: `The ${shipLabel(C.starters[1])} is yours at ${C.ranks[1].xp} XP.`, col: VIOLET };
  }
  function nextVolume() {
    const c = run.career;
    if (c.volumeOpen > V.base) c.setVolume(c.volume >= c.volumeOpen ? V.base : c.volume + 1);
    note = volumeNote();
  }
  function volumeNote() {
    const c = run.career, v = c.volume;
    if (c.volumeOpen === V.base) return { text: `Win at the Core to open Volume ${V.base + 1}: ${volumeText(V.base + 1)}.`, col: VIOLET };
    if (c.oratorio === 1 && v === c.volumeCap) return { text: `Volume ${v}: ${volumeText(v)}. Scan the Oratorio at the end of it to open Volume ${v + 1}.`, col: GOLD };
    return { text: `Your next run, Volume ${v}: ${volumeText(v)}${v > V.base + 1 ? ', and all that comes before it' : ''}.`, col: GOLD };
  }
  // The browser's file windows need a real click or key press, and cannot open inside VR.
  function filesWork() {
    const xr = ctx.renderer.xr.isPresenting, a = navigator.userActivation;
    if (!xr && (!a || a.isActive)) return true;
    note = { text: xr ? 'Leave VR first: backup files open on the flat page, with the pointer.' : 'Use the mouse or keyboard for this one: the browser will not open files for a game pad.', col: GOLD };
    return false;
  }
  function saveFile() {
    if (!filesWork()) return;
    downloadBackup().then((done) => {
      note = done ? { text: 'Backup sent to your downloads. It also works on another device.', col: GREEN }
        : { text: 'No file was saved. This page may not hand out files: use the game\'s own web address.', col: GOLD };
    });
  }
  // Start again from nothing: everything a backup would hold goes. Settings (sound delay, mixing deck, detail) stay.
  function resetAll() {
    if (sure !== 'reset') { sure = 'reset'; sureAt = performance.now(); note = { text: 'Wipes your rank, stored ships, wingmen, codex and any run, for good. Press again to do it.', col: RED }; return; }
    if (performance.now() - sureAt < 700) { note = { text: 'Take a moment: press once more to wipe everything, for good.', col: RED }; return; }   // (a double click is not a yes)
    const done = applyBackup({});
    if (done) run.reload();
    sure = null; note = done ? { text: 'Progress reset. You start from the beginning.', col: GREEN } : { text: 'The browser would not clear it. Nothing was changed.', col: RED };
  }
  function loadFile() {
    if (backup) {
      const done = applyBackup(backup.data);
      if (done) run.reload();
      note = done ? { text: 'Backup loaded.', col: GREEN } : { text: 'The browser would not store it. Nothing was changed.', col: RED };
      backup = null; return;
    }
    if (!filesWork()) return;
    chooseBackup((r) => {
      if (game.state !== 'patchbay') return;
      key = '';
      if (r.error) { note = { text: r.error, col: RED }; return; }
      const i = r.info, n = (v, one) => `${v} ${one}${v === 1 ? '' : 's'}`;
      backup = r; sel = 'load';
      note = { text: `Backup${i.when ? ' from ' + i.when.toLocaleDateString() : ''}: ${i.xp} XP, ${n(i.ships, 'stored ship')}${i.run ? ', a run in progress' : ''}. It replaces what is here now.`, col: GOLD };
    });
  }
  function press(b) {
    audio.start(); audio.select();
    if (b.id !== sure) sure = null;
    if (b.id !== 'load') backup = null;
    note = null; sel = b.id; key = '';
    b.do();
  }
  function choose(id) { if (id === sel) return; sel = id; if (sure === 'reset') note = null; sure = null; if (id !== 'load' && backup) { backup = null; note = null; } audio.select(); }

  const at = (p) => all().find((b) => P.inR(b.rect, p));
  const P = createMenuPanel({ sharp: true,
    ship, camera, element, W, H, 
    isOpen: () => game.state === 'patchbay',
    onClick: (p) => { const b = at(p); if (b) press(b); },
    onHover: (p) => { const b = at(p); if (b) choose(b.id); },
  });
  const { g, text, rrect, S } = P;
  const fit = (s, w, px, weight = 'bold') => { for (; px > 12; px--) { g.font = `${weight} ${px}px ${SPEECH}`; if (g.measureText(s).width <= w) break; } return px; };
  const cut = (s, w, px) => { g.font = `normal ${px}px ${SPEECH}`; let t = s; while (t && g.measureText(t === s ? t : t + '...').width > w) t = t.slice(0, -1); return t === s ? s : t.trimEnd() + '...'; };
  const box = (x, y, w, h, col) => S.panel(x, y, w, h, col);
  const bar = (x, y, w, h, f, col) => { g.fillStyle = 'rgba(255,255,255,0.14)'; rrect(x, y, w, h, h / 2); g.fill(); g.fillStyle = col; rrect(x, y, Math.max(h, w * f), h, h / 2); g.fill(); };

  const codex = createCodexPage({ P, ctx, run, W, fit, box });

  function drawRanks() {
    const x = 40, y = 112, w = 690, k = run.career, next = k.next;
    box(x, y, w, 520, 'rgba(255,138,240,0.6)');
    S.title(k.title, x + 26, y + 42, 46, '#ffffff', 'left', w - 260);
    text(next ? `${k.xp} / ${next.xp} XP` : `${k.xp} XP`, x + w - 26, y + 42, 26, PINK, 'right');
    bar(x + 26, y + 70, w - 52, 14, k.progress, PINK);
    C.ranks.forEach((r, i) => {
      const cy = y + 124 + i * 56, got = i <= k.rank, now = i === k.rank;
      if (now) { g.fillStyle = 'rgba(255,138,240,0.16)'; rrect(x + 14, cy - 26, w - 28, 52, 12); g.fill(); }
      g.globalAlpha = got || i === k.rank + 1 ? 1 : 0.62;
      text(got ? '\u2713' : '\u25cb', x + 42, cy, 24, got ? GREEN : DIM);
      text(r.name, x + 70, cy - 11, 20, got ? '#ffffff' : '#c4dcea', 'left');
      const what = r.unlocks.length ? r.unlocks.map(unlockName).join('  +  ') : `the ${shipLabel(CONFIG.run.startShip)} and 15 upgrades`;
      text(what, x + 70, cy + 13, fit(what, w - 190, 18, 'normal'), got ? '#d8ccff' : '#9fc0d2', 'left', 'normal');
      text(`${r.xp} XP`, x + w - 30, cy, 18, got ? '#e8c8f4' : DIM, 'right', 'normal');
      g.globalAlpha = 1;
    });
  }
  function drawStore() {
    const x = 750, y = 112, w = 490, ships = run.vault.ships, b = run.best;
    box(x, y, w, 390, 'rgba(181,155,255,0.6)');
    S.title('SHIPS IN STORAGE', x + 26, y + 38, 34, VIOLET);
    if (!ships.length) {
      ['None yet. After each sector boss you can retire', 'and store one ship, then bring it on a later run.', 'Several short runs build a fleet for the Core.'].forEach((s, i) => text(s, x + 26, y + 96 + i * 32, 19, '#cfe8ff', 'left', 'normal'));
    }
    ships.slice(0, 6).forEach((s, i) => {
      const cy = y + 88 + i * 51, items = Object.entries(s.items || {});
      text(shipLabel(s.ship), x + 26, cy - 8, 22, '#ffffff', 'left');
      if (s.out) text('away on a run', x + w - 26, cy - 8, 17, GOLD, 'right', 'normal');
      const what = items.length ? items.map(([id, l]) => ITEMS[id].name.toLowerCase() + (l > 1 ? ' II' : '')).join(', ') : 'no upgrades';
      text(cut(what, w - 52, 17), x + 26, cy + 15, 17, items.length ? CAT_COL[ITEMS[items[0][0]].cat] : '#8aa8b8', 'left', 'normal');
    });
    box(x, 518, w, 114, 'rgba(127,182,214,0.5)');
    [['RUNS', b.runs], ['CORE WINS', b.victories], ['BEST RUN', `${b.missions} mission${b.missions === 1 ? '' : 's'}`]].forEach(([a, v], i) => {
      const cx = x + 80 + i * 158;
      text(a, cx, 552, 17, '#9fd8ee'); text(`${v}`, cx, 592, fit(`${v}`, 150, 30), '#ffffff');
    });
  }
  // --- the other page: the people who remember you (run/people.js) ---
  function drawPeople() {
    const pp = run.people, P0 = CONFIG.run.people, st = pp.standing(), sgn = (v) => (v > 0 ? '+' : '') + v;
    let x = 40, y = 112, w = 590;
    box(x, y, w, 390, 'rgba(125,255,154,0.6)');
    S.title('THE PATCH: YOUR WINGMEN', x + 26, y + 38, 34, '#7dff9a');
    text(`${pp.roster.length} / ${P0.rosterMax}`, x + w - 26, y + 38, 22, '#7dff9a', 'right');
    if (!pp.roster.length) ['Nobody yet. Rescue or hire a pilot, and keep them', 'alive until the run ends: they will wait for you here.'].forEach((s, i) => text(s, x + 26, y + 92 + i * 30, 19, '#cfe8ff', 'left', 'normal'));
    pp.roster.forEach((m, i) => {
      const cy = y + 84 + i * 48;
      text(m.name, x + 26, cy, 22, '#ffffff', 'left'); text(shipLabel(m.ship), x + 220, cy, 19, '#c8ffd4', 'left', 'normal');
      text(m.out ? 'away on a run' : `${m.runs} run${m.runs === 1 ? '' : 's'} survived`, x + w - 26, cy, 18, m.out ? GOLD : DIM, 'right', 'normal');
    });
    if (pp.missing.length) { const s = `Missing: ${pp.missing.map((m) => m.name).join(', ')}. Look out for rescue missions`; text(s, x + 26, y + 300, fit(s, w - 52, 19, 'normal'), '#ffb86a', 'left', 'normal'); }
    const n = pp.startMates, rank = C.ranks.find((r) => r.unlocks.includes(n ? 'wingman:2' : 'wingman:1'));
    const can = n ? `You can start a run with ${n === 1 ? 'one' : 'two'} of them${n === 1 ? `, with two from ${rank.name}` : ''}` : `From ${rank.name} on, one of them can start a run with you`;
    text(can, x + 26, y + 352, fit(can, w - 52, 19, 'normal'), '#d8ccff', 'left', 'normal');
    box(x, 518, w, 114, 'rgba(127,182,214,0.5)');
    text('THE FACTIONS REMEMBER YOU: a new run starts with', x + 26, 550, 18, '#9fd8ee', 'left', 'normal');
    text(`AUTHORITY ${sgn(st.authority)}`, x + 26, 596, 28, '#ffffff', 'left'); text(`SYNDICATE ${sgn(st.syndicate)}`, x + w / 2 + 10, 596, 28, '#ffffff', 'left');
    x = 650; w = 590;
    box(x, y, w, 520, 'rgba(255,154,58,0.6)');
    S.title('THE DESCANT: THE CHOIR\'S ACES', x + 26, y + 38, 34, '#ff9a3a');
    pp.known().forEach((a, i) => {
      const cy = y + 92 + i * 88;
      if (!a.met) { text('? ? ?', x + 26, cy, 26, '#8a7a6a', 'left'); text('You have not met them yet', x + 26, cy + 30, 18, '#8a9aa8', 'left', 'normal'); return; }
      text(a.name, x + 26, cy, 26, '#ffffff', 'left');
      text(`you beat them ${a.lost}   |   they beat you ${a.won}`, x + w - 26, cy, 18, '#ffd8a8', 'right', 'normal');
      const s = [a.mood === 'grudge' ? 'is looking for you' : a.mood === 'scarred' ? 'scarred, and wants a rematch' : 'got away', ...(a.level ? [`${a.level} level${a.level > 1 ? 's' : ''} better than before`] : []), ...a.habits].join(', ');
      text(s, x + 26, cy + 30, fit(s, w - 52, 18, 'normal'), a.mood === 'grudge' ? '#ff9a8a' : '#c4dcea', 'left', 'normal');
    });
  }
  function draw() {
    const list = all(), cur = current();
    const k = JSON.stringify([cur.id, ctx.profiles.current.name, list.map((b) => [b.label, b.sub]), note, safe, run.career.xp, run.vault.ships, run.best, page, run.people.roster, run.people.missing, run.people.known(), page === 'codex' && codex.state, run.career.volume]);
    if (k === key) return;
    key = k;
    S.page('patchbay'); S.heading(page === 'codex' ? 'THE CODEX' : 'THE PATCHBAY', 44, 60, 78, 'left', 480, 'pink');
    S.note(page === 'codex' ? 'Every enemy you have beaten, the music, and your record' : `${ctx.profiles.current.name}: your ranks stay with you, and so do the ships and wingmen who get home`, W - 36, 62, 20, 'right', 690);
    if (page === 'codex') { if (codex.draw(cur.id)) key = ''; }   // (pictures still to take: again next frame)
    else if (page === 'people') drawPeople(); else { drawRanks(); drawStore(); }
    const say = page === 'codex' ? null : note || (cur.id === 'volume' ? volumeNote() : null) || (safe === false ? { text: 'This browser may clear saved games when it runs low on space: keep a backup file.', col: '#d8c08a' } : null);
    if (say) S.note(say.text, W / 2, 669, 24);
    for (const b of list) if (!b.card) P.button(b.rect, b.label, b.sub, b === list.find((o) => o.id === cur.id), b.col);
    S.note(`Arrows / stick: move   |   Enter / A / trigger: choose   |   Esc / B: ${page === 'home' ? 'title menu' : 'back'}   |   or click`, W / 2, 916, 17);
    P.flush();
  }

  function move(dx, dy) {
    const r = rows(), row = Math.max(0, r.findIndex((l) => l.some((b) => b.id === sel))), i = Math.max(0, r[row].findIndex((b) => b.id === sel));
    if (dx) choose(r[row][(i + dx + r[row].length) % r[row].length].id);
    else {   // the button nearest to this one in the next row
      const from = r[row][i].rect, mid = from.x + from.w / 2, off = (b) => Math.abs(b.rect.x + b.rect.w / 2 - mid);
      choose(r[(row + dy + r.length) % r.length].reduce((a, b) => (off(b) < off(a) ? b : a)).id);
    }
  }

  fontsReady.then(() => { key = ''; });
  ctx.openPatchbay = (at = 'go') => {   // at = the button to start on
    game.state = 'patchbay'; sel = at; page = 'home'; sure = note = backup = null; key = ''; up = true;
    P.rearm(); P.mesh.visible = true;
    protect().then((ok) => { safe = ok; });   // (asked here, not at page load: by now there is something worth keeping)
    ctx.entities.emit('menuOpen', {});
  };
  ctx.patchbay = { mesh: P.mesh, press: (id) => press(all().find((b) => b.id === id)), get sel() { return current().id; }, get note() { return note; }, get page() { return page; }, buttons: () => all().map((b) => ({ id: b.id, label: b.label, rect: b.rect })) };   // (for the tests)

  return {
    pointerTarget: P.pointerTarget,
    // Every frame: returns true while this screen owns the controls.
    update(dt, inVR) {
      if (game.state !== 'patchbay') { if (up) { up = false; codex.close(); P.mesh.visible = false; } return false; }
      const inp = P.input(ctx.controls, inVR);
      if (inp.back && page !== 'home') { if (page === 'codex') goHome(); else page = 'home'; audio.select(); return true; }
      if (inp.back) { leave(() => ctx.openTitle()); return true; }
      if (inp.x) move(inp.x, 0); else if (inp.y) move(0, inp.y);
      if (inp.ok) { press(current()); if (game.state !== 'patchbay') return true; }
      P.size(inVR); draw();
      return true;
    },
  };
}
