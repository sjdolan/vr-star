// ---------------------------------------------------------------------------
// codexPage.js - the Patchbay's CODEX page: the enemies you have beaten, the music, and your record (run/codex.js holds the facts).
//
//   const page = createCodexPage({ P, ctx, run, W, fit, box })   P = the Patchbay's menu panel (ui/menuPanel.js)
//   page.rows(close)     its buttons, row by row: { id, label, rect, col, do, card? }   (cards draw themselves, in draw)
//   page.draw(selId)     -> true while pictures are still being taken: draw again next frame
//   page.state           changes whenever the page looks different
//   page.open(), page.close()     (closing stops the music)
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { TRACKS } from '../rhythm/tracks.js';
import { createShipPictures } from './shipPicture.js';

const COLS = 4, CARD = { x: 40, y: 172, w: 172, h: 148, gap: 10 }, SIDE = { x: 780, y: 172, w: 460, h: 622 }, PIC = { w: 420, h: 250 };
const DIM = '#7fb6d6', GOLD = '#ffe27a', PINK = '#ff8af0', GREEN = '#5dff8a';
const STYLES = { celtic: 'folk, for skirmishes', pirate: 'sea shanty, for skirmishes' };

export function createCodexPage({ P, ctx, run, W, fit, box }) {
  const { g, text, rrect } = P, pictures = createShipPictures(ctx, PIC.w, PIC.h), shadows = new Map();
  const TABS = [...CONFIG.run.sectors.map((s) => s.faction).filter((f, i, a) => a.indexOf(f) === i), 'music', 'record'];
  let tab = TABS[0];

  const pageOf = () => run.codex.pages.find((p) => p.id === tab);
  const cards = () => {
    const p = pageOf();
    if (p) return p.entries.map((e) => ({ id: 'c:' + e.key, label: e.beaten ? e.name : '?', col: p.col, entry: e, do() {} }));
    if (tab === 'music') return TRACKS.map((t, i) => ({ id: 't:' + i, label: t.name, col: PINK, track: i, do: () => ctx.rhythm.listen(ctx.rhythm.listening === i ? null : i) }));
    return [];
  };
  function rows(close) {
    const tabs = TABS.map((id, i) => {
      const p = run.codex.pages.find((x) => x.id === id), w = (W - 80 - (TABS.length - 1) * 12) / TABS.length;
      return { id: 'tab:' + id, label: p ? `${p.label} ${p.entries.filter((e) => e.beaten).length}/${p.entries.length}` : id === 'music' ? 'MUSIC' : 'YOUR RECORD', col: tab === id ? GOLD : p ? p.col : id === 'music' ? PINK : DIM,
        rect: { x: 40 + i * (w + 12), y: 104, w, h: 52 }, do: () => { tab = id; } };
    });
    const list = cards().map((c, i) => ({ ...c, card: true, rect: { x: CARD.x + (i % COLS) * (CARD.w + CARD.gap), y: CARD.y + Math.floor(i / COLS) * (CARD.h + CARD.gap), w: CARD.w, h: CARD.h } }));
    const out = [tabs];
    for (let i = 0; i < list.length; i += COLS) out.push(list.slice(i, i + COLS));
    out.push([{ id: 'home', label: 'BACK TO THE PATCHBAY', col: DIM, rect: { x: W / 2 - 230, y: 820, w: 460, h: 62 }, do: close }]);
    return out;
  }

  // a ship you have not beaten yet is only a shape
  function pictureOf(e) {
    const pic = pictures.get(e.ship, e.faction);
    if (!pic || e.beaten) return pic;
    const key = `${e.ship}|${e.faction}`;
    if (!shadows.has(key)) {
      const c = document.createElement('canvas'); c.width = pic.width; c.height = pic.height;
      const s = c.getContext('2d'); s.drawImage(pic, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = '#27405e'; s.fillRect(0, 0, c.width, c.height);
      shadows.set(key, c);
    }
    return shadows.get(key);
  }
  function wrapped(s, x, y, w, px, col) {
    let line = '';
    const put = () => { text(line, x, y, px, col, 'left', 'normal'); y += px * 1.45; };
    for (const word of s.split(' ')) { const next = line ? line + ' ' + word : word; if (line && fit(next, w, px, 'normal') < px) { put(); line = word; } else line = next; }
    if (line) put();
    return y;
  }

  function drawCard(c, on) {
    const r = c.rect, e = c.entry, playing = c.track !== undefined && ctx.rhythm.listening === c.track;
    g.fillStyle = on ? '#1d4a68' : playing ? '#43235c' : '#101a38'; rrect(r.x, r.y, r.w, r.h, 14); g.fill();
    g.strokeStyle = on ? '#ffffff' : e && !e.beaten ? 'rgba(127,182,214,0.35)' : c.col; g.lineWidth = on ? 5 : 2; rrect(r.x, r.y, r.w, r.h, 14); g.stroke();
    if (!e) {
      const t = TRACKS[c.track];
      text(playing ? '\u25a0' : '\u25b6', r.x + r.w / 2, r.y + 48, 38, playing ? '#ffffff' : PINK);
      text(t.name, r.x + r.w / 2, r.y + 98, fit(t.name, r.w - 20, 20), '#ffffff'); text(`${t.bpm} BPM`, r.x + r.w / 2, r.y + 124, 16, '#b9d9ea', 'center', 'normal');
      return true;
    }
    const ready = pictures.has(e.ship, e.faction), pic = ready && pictureOf(e);
    if (pic) { const w = r.w - 16, h = w * PIC.h / PIC.w; g.drawImage(pic, r.x + 8, r.y + 8, w, h); }
    const name = e.beaten ? e.name : '? ? ?';
    text(name, r.x + r.w / 2, r.y + r.h - 20, fit(name, r.w - 16, 18), e.beaten ? '#ffffff' : '#8aa8b8');
    if (e.type !== 'ship') text(e.type === 'boss' ? 'BOSS' : 'ACE', r.x + 12, r.y + 18, 14, e.type === 'boss' ? '#ff7a6a' : '#ff9a3a', 'left');
    return ready;
  }
  function drawEntry(e, col) {
    const { x, y, w } = SIDE, inner = w - 40;
    if (pictures.has(e.ship, e.faction)) { const pic = pictureOf(e); if (pic) g.drawImage(pic, x + 20, y + 14); }
    const name = e.beaten ? e.name : 'NOT BEATEN YET';
    text(name, x + 20, y + 300, fit(name, inner, 36), e.beaten ? '#ffffff' : '#8aa8b8', 'left');
    if (!e.beaten) { wrapped(`Look for it in: ${e.where}.`, x + 20, y + 350, inner, 21, '#c4dcea'); return; }
    text(`${e.type === 'boss' ? 'BOSS' : e.type === 'ace' ? 'ACE' : 'SHIP'}   |   beaten ${e.beaten} time${e.beaten === 1 ? '' : 's'}`, x + 20, y + 338, 20, col, 'left');
    let ty = wrapped(e.text, x + 20, y + 382, inner, 20, '#d6ecfa');
    const L = CONFIG.classes.list, d = (k) => ((L[e.ship] || {}).defenses || {})[k] || 1, most = 3;
    for (const [label, v] of [['SHIELDS', d('maxShield') * (e.tough || 1)], ['HULL', d('maxHull') * (e.tough || 1)]]) {   // against the Sawtooth's
      ty += 12; text(label, x + 20, ty, 17, '#9fd8ee', 'left'); text(`${Math.round(v * 100)}% of a Sawtooth's`, x + w - 20, ty, 17, '#ffffff', 'right');
      g.fillStyle = 'rgba(255,255,255,0.14)'; rrect(x + 20, ty + 13, inner, 10, 5); g.fill(); g.fillStyle = col; rrect(x + 20, ty + 13, Math.max(10, inner * Math.min(1, v / most)), 10, 5); g.fill();
      ty += 34;
    }
  }
  function drawTrack(i) {
    const { x, y, w } = SIDE, t = TRACKS[i], on = ctx.rhythm.listening === i, boss = CONFIG.run.sectors.find((s) => s.bossTrack === i);
    text(t.name, x + 20, y + 60, fit(t.name, w - 40, 36), '#ffffff', 'left');
    text(`${t.bpm} beats a minute`, x + 20, y + 104, 22, PINK, 'left');
    const F = t.faction && CONFIG.factions[t.faction];
    const end = wrapped(boss ? `${F ? F.short + ': ' : ''}the boss fight in ${boss.name}.` : STYLES[t.style] ? `A ${STYLES[t.style]}.` : 'Played in turn on ordinary missions.', x + 20, y + 156, w - 40, 21, '#d6ecfa');
    text(on ? 'Playing. Press again to stop' : 'Press to listen', x + 20, end + 30, 22, on ? GREEN : GOLD, 'left');
    wrapped('Every song can be picked in the skirmish lobby.', x + 20, end + 80, w - 40, 19, '#9fc0d2');
  }
  function drawRecord() {
    const b = run.best, V = CONFIG.run.volume, x = 40, y = 172, w = 560;
    box(x, y, w, 622, 'rgba(127,182,214,0.6)');
    text('YOUR RUNS', x + 26, y + 42, 28, '#9fd8ee', 'left');
    [['Runs flown', b.runs], ['Won at the Core', b.victories], ['Most missions in a run', b.missions], ['Most credits in a run', b.money], ['XP', run.career.xp], ['Codex', `${run.codex.found} of ${run.codex.total}`]].forEach(([a, v], i) => {
      text(a, x + 26, y + 108 + i * 62, 24, '#cfe8ff', 'left', 'normal'); text(`${v}`, x + w - 26, y + 108 + i * 62, 30, '#ffffff', 'right');
    });
    const vx = 620, vw = 620, wins = b.volumes || {}, open = run.career.volumeOpen;
    box(vx, y, vw, 622, 'rgba(255,226,122,0.6)');
    text('WINS AT EACH VOLUME', vx + 26, y + 42, 28, GOLD, 'left');
    [{ at: V.base, text: 'a normal run' }, ...V.levels].forEach((l, i) => {
      const cy = y + 100 + i * 88, got = l.at <= open;
      g.globalAlpha = got ? 1 : 0.55;
      text(`VOLUME ${l.at}`, vx + 26, cy, 25, got ? '#ffffff' : '#9fc0d2', 'left'); text(got ? `${wins[l.at] || 0} won` : run.career.oratorio === 1 && l.at === run.career.volumeCap + 1 ? 'scan the Oratorio first' : 'locked', vx + vw - 26, cy, 22, wins[l.at] ? GREEN : DIM, 'right');
      const s = (i > 1 ? 'also: ' : '') + l.text; text(s, vx + 26, cy + 32, fit(s, vw - 52, 19, 'normal'), '#c4dcea', 'left', 'normal');
      g.globalAlpha = 1;
    });
  }

  let shown = null;   // the card in the side panel: the last one you were on
  return {
    rows,
    open() { tab = TABS[0]; shown = null; },
    close() { ctx.rhythm.listen(null); },
    get first() { return 'tab:' + tab; },
    get state() { return [tab, ctx.rhythm.listening, run.codex.found]; },
    draw(selId) {
      if (tab === 'record') { drawRecord(); return false; }
      const list = rows(() => {}).flat().filter((c) => c.card), cur = list.find((c) => c.id === selId) || list.find((c) => c.id === shown) || list[0];
      shown = cur.id;
      let missing = null;
      for (const c of list) if (!drawCard(c, c.id === selId)) missing = missing || c.entry;
      box(SIDE.x, SIDE.y, SIDE.w, SIDE.h, cur.col);
      if (cur.entry) drawEntry(cur.entry, cur.col); else drawTrack(cur.track);
      if (missing) pictures.get(missing.ship, missing.faction);   // (one photograph a frame, so opening the page does not make the headset stutter)
      return !!missing;
    },
  };
}
