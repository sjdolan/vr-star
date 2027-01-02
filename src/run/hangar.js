// ---------------------------------------------------------------------------
// hangar.js - the campaign's HANGAR screen: every ship on your side in a list down the left, the chosen one on the right
// (picture, stats, orders). runScreen.js draws it on its panel and passes the input on.
//
//   LIST     the ship you fly, your other ships, fighters on loan, The Patch: in the order they get a place in a mission
//   ORDERS   for any ship the AI flies: no orders / attack objective / defend objective / stay with me (run/fleet.js ORDERS)
//   BOTTOM   fly this ship, other ships fly with you or stay home, upgrades (the ship overview), back to the map or the mission's cover
//
//   Up / down pick a ship (or move between the rows on the right), right goes into its orders, left comes back to the list.
//   api: reset() draw() move(dx, dy) ok() click(p) hover(p), get key (changes when it needs drawing again)
// ---------------------------------------------------------------------------
import { style, STYLED, ownLabel } from '../ship/style.js';
import { CONFIG } from '../config.js';
import { SPEECH, INK, rays, dots } from '../ui/comic.js';
import { ORDERS, shipLabel } from './fleet.js';
import { factionColour } from './story.js';
import { createShipPictures } from './shipPicture.js';

const VIOLET = '#b59bff', CYAN = '#35e0ff', GREEN = '#7dff9a';
const LIST = { x: 40, y: 146, w: 372, bottom: 800 }, X = 436, RW = 804;   // the list, and the right-hand side
const PIC = { x: X, y: 226, w: 470, h: 300 };
const hullCol = (v) => (v > 0.6 ? '#7dff6b' : v > 0.3 ? '#ffd34a' : '#ff5a4a');

import { COCKPIT_PALETTES, COCKPIT_PALETTE_NAMES, schemeOf, setCockpitPalette } from '../ship/textures.js';

export function createHangar({ ctx, run, ui, act, backLabel }) {
  const { g, W, S, text, button, rrect, wrap, inR } = ui, R = CONFIG.run;
  const pictures = createShipPictures(ctx, PIC.w, PIC.h);
  let picked = null, focus = { row: 'list', i: 0 }, hovered = null;   // picked = the id of the ship shown; focus = where the cursor is

  // --- who is on your side ---
  function crew() {
    const d = run.data, out = [], badge = (e) => (e.away ? 'AWAY' : e.rest ? 'IN RESERVE' : 'FLIES WITH YOU');
    const ups = (s) => { const n = Object.values(s.items || {}).reduce((a, b) => a + b, 0); return n ? `, +${n}` : ''; };   // (+3 = three levels of upgrades)
    const F = run.flagship();
    out.push({ id: F.id, ship: F.ship, name: ownLabel(F.ship), type: `your ship${ups(F)}`, col: CYAN, hull: d.hullFrac, flag: true, own: true, badge: 'YOU FLY THIS' });
    for (const s of run.reserves()) out.push({ id: s.id, ship: s.ship, name: ownLabel(s.ship), type: `your ship, AI pilot${ups(s)}`, col: VIOLET, hull: s.hull, own: true, badge: badge(s), order: s.order });
    for (const l of d.loans) out.push({ id: l.id, ship: l.ship, faction: l.faction, name: l.name, type: `on loan, ${l.left} mission${l.left === 1 ? '' : 's'} left`, col: factionColour(l.faction), badge: badge(l), order: l.order });
    for (const w of d.patch) out.push({ id: w.id, ship: w.ship, name: w.name, type: `The Patch, ${shipLabel(w.ship)}${w.level ? `, level ${w.level}` : ''}${w.lives > 1 ? ', a spare life' : ''}`, col: GREEN, badge: badge(w), order: w.order });
    return out;
  }
  const chosen = (list = crew()) => list.find((c) => c.id === picked) || list[0];

  // --- what can be pressed ---
  function rows(c) {
    const orders = c.flag ? [] : Object.keys(ORDERS).map((k, i) => ({ do: () => run.setOrder(c.id, k), label: ORDERS[k].label, on: (c.order || 'free') === k, rect: { x: X + i * (RW + 12) / 4, y: 646, w: (RW + 12) / 4 - 12, h: 62 } }));
    const bottom = [];
    if (c.own && !c.flag) bottom.push({ do: () => run.setFlag(c.id), label: 'FLY THIS SHIP', col: CYAN });
    if (!c.flag) { const flies = c.badge === 'FLIES WITH YOU', full = !flies && run.squadFull(); bottom.push({ do: () => run.setRest(c.id, flies), label: flies ? 'TO RESERVE' : full ? 'SQUAD IS FULL' : 'JOIN SQUAD', col: full ? '#6a7c88' : flies ? VIOLET : GREEN }); }
    const mate = run.mate();   // another player is here: whom do they fly?
    if (run.party && !c.flag && c.badge === 'FLIES WITH YOU' && run.matesCanFly(c.ship)) bottom.push({ do: () => run.setMate(c.id), label: mate && mate.id === c.id ? 'PLAYER 2 FLIES IT' : 'CONNECT PLAYER 2', col: '#ff8af0' });
    const pal = COCKPIT_PALETTE_NAMES.filter((n) => run.career.has('paint:' + n)), cur = schemeOf(c.own ? style.ship(c.ship).cockpit : null), paintIt = (v) => (STYLED.includes(c.ship) && c.own ? style.setShip(c.ship, 'cockpit', v) : setCockpitPalette(v));   // cockpit colour: each press picks the next scheme (the three fighters have one each: garage.js)
    bottom.push({ do: () => paintIt(pal[(pal.indexOf(cur) + 1) % pal.length]), label: `COCKPIT: ${cur === 'default' ? 'AS BUILT' : cur.toUpperCase()}`, col: cur === 'default' ? '#7fa08c' : COCKPIT_PALETTES[cur].base[0] },
      { do: () => act('upgrades'), label: 'UPGRADES', col: '#7fb6d6' }, { do: () => act('back'), label: backLabel(), col: '#7fb6d6' });
    const w = (W - 80 - (bottom.length - 1) * 16) / bottom.length;
    bottom.forEach((b, i) => { b.rect = { x: 40 + i * (w + 16), y: 824, w, h: 68 }; });
    return { orders, bottom };
  }
  function listRects(n) { const step = Math.min(92, (LIST.bottom - LIST.y) / n); return Array.from({ length: n }, (_, i) => ({ x: LIST.x, y: LIST.y + i * step, w: LIST.w, h: step - 8 })); }
  // what is under a point: { row: 'list' | 'orders' | 'bottom', i }
  function at(p) {
    const list = crew(), r = rows(chosen(list));
    let i = listRects(list.length).findIndex((q) => inR(q, p)); if (i >= 0) return { row: 'list', i };
    for (const row of ['orders', 'bottom']) { i = r[row].findIndex((b) => inR(b.rect, p)); if (i >= 0) return { row, i }; }
    return null;
  }

  // --- stats: base numbers for the class; your own ships also carry their upgrades ---
  // The campaign always flies in Rhythm mode, at its slower pace: show the numbers you will really get.
  const pace = (path) => (CONFIG.rhythm.overrides['flight.' + path] || CONFIG.flight[path]) / CONFIG.flight[path];
  function numbers(ship, scale) {
    const C = CONFIG.classes.list[ship] || {}, d = ctx.player.defenses, AIm = (C.ai && C.ai.mult) || {}, F = C.flight || {};
    return [
      ['SHIELDS', d.maxShield * ((C.defenses || {}).maxShield || 1), ''],
      ['HULL', d.maxHull * ((C.defenses || {}).maxHull || 1), ''],
      ['TOP SPEED', CONFIG.flight.maxSpeed * scale.speed * (F.maxSpeed || AIm.maxSpeed || 1), ' m/s'],
      ['TURN RATE', CONFIG.flight.maxPitchRate * scale.turn * (F.maxPitchRate || AIm.turnRate || 1), '\u00b0/s'],
    ];
  }
  function stats(c) {
    ctx.items.restore();
    const scale = { speed: pace('maxSpeed'), turn: pace('maxPitchRate') };
    const base = numbers(c.ship, scale), top = base.map((b) => b[1]);
    for (const k of [...Object.keys(R.fleet.ships), c.ship]) numbers(k, scale).forEach((n, i) => { top[i] = Math.max(top[i], n[1]); });   // (a full bar = the best ship you can own)
    let now = base;
    const own = run.data.fleet.find((s) => s.id === c.id);
    if (own) { ctx.items.apply(own.items, run.data.relics); now = numbers(c.ship, scale); ctx.items.restore(); }
    return base.map(([label, b, unit], i) => ({ label, unit, base: b, now: now[i][1], full: Math.max(top[i], now[i][1]) }));
  }
  function weapons(ship) {
    const C = CONFIG.classes.list[ship] || {};
    if (C.noGuns) return 'turrets all round, no forward guns';
    if (ship === 'corvette') return 'bow guns + 2 turrets';
    return C.bomb ? 'twin cannons + bombs' : 'twin cannons';
  }

  // --- drawing ---
  const fit = (s, w, px) => { while (px > 13) { g.font = `bold ${px}px ${SPEECH}`; if (g.measureText(s).width <= w) break; px--; } return px; };
  const bar = (x, y, w, h, frac, col) => { g.fillStyle = 'rgba(255,255,255,0.12)'; rrect(x, y, w, h, h / 2); g.fill(); g.fillStyle = col; rrect(x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2); g.fill(); };
  const isOn = (row, i) => focus.row === row && focus.i === i;

  function drawList(list, c) {
    const rects = listRects(list.length);
    list.forEach((e, i) => {
      const r = rects[i], sel = e === c, on = sel && focus.row === 'list', cy = r.y + r.h / 2, up = Math.min(12, r.h * 0.21), down = Math.min(15, r.h * 0.24);   // (many ships: smaller rows)
      g.fillStyle = sel ? 'rgba(53,224,255,0.20)' : hovered === i ? 'rgba(53,224,255,0.12)' : 'rgba(20,50,80,0.6)'; rrect(r.x, r.y, r.w, r.h, 14); g.fill();
      g.strokeStyle = on ? '#ffffff' : sel ? CYAN : 'rgba(127,182,214,0.35)'; g.lineWidth = on ? 5 : sel ? 3 : 2; rrect(r.x, r.y, r.w, r.h, 14); g.stroke();
      g.fillStyle = e.col; rrect(r.x + 10, r.y + 10, 7, r.h - 20, 3); g.fill();
      const p2 = run.mate(), tag = e.flag ? 'YOU' : p2 && p2.id === e.id ? 'PLAYER 2' : e.badge === 'AWAY' ? 'AWAY' : e.badge !== 'FLIES WITH YOU' ? 'RESERVE' : ORDERS[e.order || 'free'].tag;
      text(e.name, r.x + 30, cy - up, fit(e.name, r.w - (tag ? 145 : 50), r.h < 60 ? 21 : 25), '#ffffff', 'left');
      text(e.type, r.x + 30, cy + down, r.h < 60 ? 15 : 17, '#9fd8ee', 'left', 'normal');
      if (tag) text(tag, r.x + r.w - 16, cy - up, r.h < 60 ? 15 : 17, e.flag ? CYAN : e.badge !== 'FLIES WITH YOU' ? '#8aa0ac' : '#ffe27a', 'right');
      if (e.hull !== undefined) bar(r.x + r.w - 106, cy + down - 5, 90, 10, e.hull, hullCol(e.hull));
    });
  }
  function drawShip(c) {
    const C = CONFIG.classes.list[c.ship] || {};
    S.title(c.name, X, 168, 50, '#ffffff', 'left', 560);
    text(c.badge, X + RW, 166, 22, c.flag ? CYAN : c.badge === 'FLIES WITH YOU' ? GREEN : '#ffb27a', 'right');
    text(c.own ? c.type : `${shipLabel(c.ship)}  |  ${c.type}`, X, 202, 20, c.col, 'left', 'normal');
    // the picture
    g.save(); g.beginPath(); g.rect(PIC.x, PIC.y, PIC.w, PIC.h); g.clip();   // (its own little comic panel)
    const mx = PIC.x + PIC.w / 2, my = PIC.y + PIC.h / 2;
    g.fillStyle = '#ffc72e'; g.fillRect(PIC.x, PIC.y, PIC.w, PIC.h); rays(g, mx, my, '#ffe88a', 22, 320);
    dots(g, PIC.x, PIC.y, PIC.w, PIC.h, 14, '#ff7a3a', (x, y) => (Math.hypot(x - mx, y - my) - 120) / 230); g.restore();
    const pic = pictures.get(c.ship, c.faction, 'front', c.own ? style.look(c.ship) : null);
    if (pic) g.drawImage(pic, PIC.x, PIC.y);
    g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(PIC.x, PIC.y, PIC.w, PIC.h);
    // the stats beside it
    const sx = X + PIC.w + 24, sw = RW - PIC.w - 24;
    let y = 240;
    const cond = c.hull === undefined ? null : c.hull;
    for (const s of stats(c)) {
      const up = s.now > s.base + 1e-6;
      text(s.label, sx, y, 18, '#9fd8ee', 'left'); text(`${Math.round(s.now)}${s.unit}`, sx + sw, y, 22, up ? GREEN : '#ffffff', 'right');
      bar(sx, y + 15, sw, 12, s.now / s.full, up ? GREEN : CYAN);
      if (up) { g.fillStyle = CYAN; rrect(sx, y + 15, Math.max(12, sw * s.base / s.full), 12, 6); g.fill(); }   // (green = what your upgrades add)
      y += 56;
    }
    text('WEAPONS', sx, y, 18, '#9fd8ee', 'left'); text(weapons(c.ship), sx, y + 26, fit(weapons(c.ship), sw, 19), '#ffffff', 'left');
    y = 550;
    if (cond !== null) { text(`CONDITION ${Math.round(cond * 100)}%`, sx, y, 18, hullCol(cond), 'left'); bar(sx, y + 14, sw, 12, cond, hullCol(cond)); }
    else text('one life: shot down = gone', sx, y, 18, '#ffb0a0', 'left', 'normal');
    wrap(C.blurb || '', PIC.w, 18).slice(0, 3).forEach((ln, i) => text(ln, X, 545 + i * 23, 18, '#cfe8ff', 'left', 'normal'));
  }
  function drawOrders(c, orders) {
    S.title(c.flag ? 'YOU FLY THIS ONE' : 'ORDERS', X, 626, 30, c.flag ? CYAN : '#ffe27a');
    if (c.flag) {
      const msg = run.hasTeleporter() ? 'Teleporter fitted: when this ship dies you jump into another of your ships flying with you. You can only eject when none is left to jump into.' : 'No Teleporter: if you die with this ship, the run ends. Eject in time and another of your ships can fetch you.';
      wrap(`${msg} Pick another ship on the left to give it orders or to fly it yourself.`, RW, 20).forEach((ln, i) => text(ln, X, 664 + i * 28, 20, '#cfe8ff', 'left', 'normal'));
      return;
    }
    orders.forEach((b, i) => {
      const r = b.rect, on = isOn('orders', i);
      g.fillStyle = b.on ? 'rgba(255,226,122,0.30)' : on ? 'rgba(53,224,255,0.30)' : 'rgba(20,50,80,0.75)'; rrect(r.x, r.y, r.w, r.h, 14); g.fill();
      g.strokeStyle = on ? '#ffffff' : b.on ? '#ffe27a' : 'rgba(127,182,214,0.6)'; g.lineWidth = on ? 6 : 3; rrect(r.x, r.y, r.w, r.h, 14); g.stroke();
      text(b.label, r.x + r.w / 2, r.y + r.h / 2 + 1, 17, b.on ? '#ffe27a' : '#ffffff');
    });
    const show = focus.row === 'orders' ? Object.keys(ORDERS)[focus.i] : c.order || 'free';   // (explain the one under the cursor)
    wrap(ORDERS[show].text, RW, 19).slice(0, 3).forEach((ln, i) => text(ln, X, 732 + i * 25, 19, '#cfe8ff', 'left', 'normal'));
  }

  const api = {
    get key() { return `${JSON.stringify(STYLED.map(style.ship))}|${schemeOf(null)}|${picked}|${focus.row}${focus.i}|${hovered}|${ctx.ink && ctx.ink.on}|${(run.mate() || {}).id}${!!run.party}|${run.data ? JSON.stringify([run.data.fleet, run.data.patch, run.data.loans]) : ''}`; },
    get focus() { return focus; }, get picked() { return picked; }, rows: () => rows(chosen()), list: crew,   // (for the tests)
    reset() { focus = { row: 'list', i: 0 }; hovered = null; picked = run.data.flag; },
    draw() {
      const d = run.data, list = crew(), c = chosen(list), r = rows(c);
      S.heading('HANGAR', 44, 56, 78, 'left', 420); S.heading(`${Math.round(d.money)} CREDITS`, W - 44, 56, 46, 'right', 420, 'white');
      S.note(`${R.fleet.slots.map((s) => `${s.label.toLowerCase()} ${run.shipsInSlot(s).length}/${s.max}`).join('   |   ')}   |   wingmen ${d.patch.length}/${R.patch.max}   |   squad ${run.squad().length + 1}/${R.fleet.squad} (solo missions: just you)`, 44, 109, 18, 'left');
      S.panel(24, 132, W - 48, 680, '#b59bff');
      drawList(list, c); drawShip(c); drawOrders(c, r.orders);
      r.bottom.forEach((b, i) => button(b.rect, b.label, b.col, isOn('bottom', i), 23));
      S.note('Up / down: ship   |   Right: its orders   |   Enter / A: choose   |   Esc / B: back   |   or click / point + trigger', W / 2, 922, 17);
    },
    // the cursor: dx, dy = -1, 0 or 1
    move(dx, dy) {
      const list = crew(), c = chosen(list), r = rows(c), n = list.length;
      hovered = null;
      if (focus.row === 'list') {
        if (dy) picked = list[(list.indexOf(c) + dy + n) % n].id;
        else if (dx > 0) focus = r.orders.length ? { row: 'orders', i: Math.max(0, r.orders.findIndex((b) => b.on)) } : { row: 'bottom', i: 0 };
        return;
      }
      if (dx) {
        if (focus.i + dx < 0) focus = { row: 'list', i: 0 };
        else focus = { row: focus.row, i: Math.min(r[focus.row].length - 1, focus.i + dx) };
      } else if (dy > 0 && focus.row === 'orders') focus = { row: 'bottom', i: Math.min(focus.i, r.bottom.length - 1) };
      else if (dy < 0 && focus.row === 'bottom') focus = r.orders.length ? { row: 'orders', i: Math.min(focus.i, r.orders.length - 1) } : { row: 'list', i: 0 };
    },
    ok() {
      if (focus.row === 'list') { api.move(1, 0); return; }
      const b = rows(chosen())[focus.row][focus.i];
      if (!b) return;
      b.do();
      const after = rows(chosen())[focus.row];   // (flying a ship takes its orders and that button away)
      if (!after.length) focus = { row: 'list', i: 0 }; else if (focus.i >= after.length) focus = { row: focus.row, i: after.length - 1 };
    },
    click(p) {
      const h = at(p);
      if (!h) return false;
      if (h.row === 'list') { picked = crew()[h.i].id; focus = { row: 'list', i: 0 }; } else { focus = h; api.ok(); }
      return true;
    },
    hover(p) {   // the Quest pointer: light up what it is on (it takes a click to change ship)
      const h = at(p);
      hovered = h && h.row === 'list' ? h.i : null;
      if (h && h.row !== 'list') focus = h;
    },
  };
  return api;
}
