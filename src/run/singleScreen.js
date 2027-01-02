// ---------------------------------------------------------------------------
// singleScreen.js - the SINGLE MISSION screen (title screen): pick a mission, where, and your fleet, then launch. What the choices mean: run/single.js.
//
//   ctx.game.state is 'single' while it is up. ctx.openSingle() shows it; it comes back by itself when the mission is over, with the result.
//   Arrows / d-pad / stick move, Enter / A / trigger choose, or click / point. Choosing the mission that is already picked jumps to LAUNCH.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { MAPS } from '../maps.js';
import { createMenuPanel } from '../ui/menuPanel.js';
import { fontsReady } from '../ui/comic.js';
import { missionDef, difficultyFor, factionText } from './missions.js';
import { loudSector } from './volume.js';
import { createShipPictures } from './shipPicture.js';
import { KINDS, SHIPS, UPGRADES, VOLUMES, chapterAt, volumeNotes, kindLabel, rowFor, placesOf, fliesAlone, loadSetup, saveSetup } from './single.js';

const W = 1280, H = 960, X = 40, GAP = 12;

export function createSingleScreen({ ship, camera, element, ctx, audio, run }) {
  const L = CONFIG.launch, game = ctx.game, R = CONFIG.run, pictures = createShipPictures(ctx, 150, 74);
  let setup = loadSetup(), sel = 0, key = '', up = false, last = null;

  // --- the buttons: { id, i, r } ---
  const quarter = (W - 2 * X - 3 * GAP) / 4, sixth = (W - 2 * X - 5 * GAP) / 6;
  const rowStep = Math.min(66, 462 / Math.ceil(KINDS.length / 3));   // the mission rows squeeze up to stay above the row of SECTOR
  const items = [
    ...KINDS.map((kind, i) => ({ id: 'kind', i, r: { x: X + (i % 3) * 270, y: 146 + Math.floor(i / 3) * rowStep, w: 258, h: rowStep - 10 } })),
    ...['sector', 'volume', 'place', 'upgrades'].map((id, i) => ({ id, i, r: { x: X + i * (quarter + GAP), y: 620, w: quarter, h: 74 } })),
    ...setup.fleet.map((_, i) => ({ id: 'ship', i, r: { x: X + i * (sixth + GAP), y: 710, w: sixth, h: 134 } })),
    { id: 'back', i: 0, r: { x: X, y: 862, w: 270, h: 66 } }, { id: 'launch', i: 0, r: { x: X + 282, y: 862, w: W - 2 * X - 282, h: 66 } },
  ];
  const at = (id) => items.findIndex((e) => e.id === id && (id !== 'kind' || KINDS[e.i] === setup.kind));
  const hit = (p) => items.findIndex((e) => P.inR(e.r, p));
  const P = createMenuPanel({ sharp: true,
    ship, camera, element, W, H, isOpen: () => game.state === 'single',
    onClick: (p) => { const i = hit(p); if (i >= 0) { sel = i; choose(true); } },
    onHover: (p) => { const i = hit(p); if (i >= 0) sel = i; },
  });
  fontsReady.then(() => { key = ''; });

  // one step in a direction: along the row, or to the closest button of the next row
  function move(dx, dy) {
    const mid = (e) => [e.r.x + e.r.w / 2, e.r.y + e.r.h / 2], [x, y] = mid(items[sel]);
    const cost = (e) => { const [a, b] = mid(e), ax = (a - x) * dx, by = (b - y) * dy; return dx ? (Math.abs(b - y) < 5 && ax > 5 ? ax : Infinity) : by > 5 ? by * 100 + Math.abs(a - x) : Infinity; };
    const best = items.reduce((m, e, i) => (cost(e) < cost(items[m]) ? i : m), sel);
    if (best !== sel) { sel = best; audio.select(); }
  }
  const next = (list, now) => list[(list.indexOf(now) + 1) % list.length];

  function choose(clicked = false) {
    const e = items[sel];
    if (e.id === 'launch') { launch(); return; }
    audio.start(); audio.select();
    if (e.id === 'back') { P.mesh.visible = false; ctx.openTitle(); return; }
    if (e.id === 'kind') { if (setup.kind === KINDS[e.i]) { if (!clicked) sel = at('launch'); } setup.kind = KINDS[e.i]; }
    else if (e.id === 'sector') setup.sector = (setup.sector + 1) % R.sectors.length;
    else if (e.id === 'volume') setup.volume = next(VOLUMES, setup.volume);
    else if (e.id === 'place') setup.place = next([null, ...placesOf(setup.kind, setup.sector)], setup.place);
    else if (e.id === 'upgrades') setup.upgrades = (setup.upgrades + 1) % UPGRADES.length;
    else if (e.id === 'ship') setup.fleet[e.i] = next(e.i ? [null, ...SHIPS] : SHIPS, setup.fleet[e.i]);
    if (!placesOf(setup.kind, setup.sector).includes(setup.place)) setup.place = null;
    saveSetup(setup);
  }
  function launch() { P.mesh.visible = false; audio.start(); run.startSingle(setup, true); }

  const label = (k) => CONFIG.classes.list[k].label;
  function lines(str, x, y, px, w, color) {   // wrapped text; returns the y below it
    P.g.font = P.S.font(px, 'normal'); let line = '';
    const out = []; for (const word of str.split(' ')) { const t = line ? `${line} ${word}` : word; if (P.g.measureText(t).width > w && line) { out.push(line); line = word; } else line = t; }
    for (const s of [...out, line]) { P.text(s, x, y, px, color, 'left', 'normal'); y += px * 1.35; }
    return y;
  }
  function result() {
    if (!last) return 'Fly any campaign mission. Nothing here changes your campaign, your ranks or your stored ships.';
    const word = { win: 'WON', lose: 'LOST', fail: 'FAILED' }[last.outcome] || 'LEFT', t = Math.round(last.time);
    return `${word}: ${last.label} in ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}   |   ${last.kills} kill${last.kills === 1 ? '' : 's'}${last.detail ? '   |   ' + last.detail : ''}${last.lost.length ? '   |   lost: ' + last.lost.join(', ') : ''}`;
  }
  function draw() {
    const waiting = setup.fleet.find((s) => s && !pictures.has(s));   // (one photo a frame)
    if (waiting) { pictures.get(waiting); key = ''; }
    const k = [sel, JSON.stringify(setup), last && last.at].join('|');
    if (k === key) return;
    key = k;
    const S = P.S, sec = loudSector(R.sectors[setup.sector], setup.sector, setup.volume), M = missionDef(setup.kind, sec), alone = fliesAlone(setup), row = rowFor(setup.kind, setup.sector);
    S.page('lobby'); S.heading('SINGLE MISSION', W / 2, 64, 84);
    S.note(result(), W / 2, 122, 21);
    // what you picked
    const x = 862, w = W - X - x;
    S.panel(x, 146, w, 450, '#ffe93b'); S.title(M.label, x + 22, 186, 44, '#ffe93b', 'left', w - 44);
    let y = lines(factionText(M.blurb, sec.faction) + '.', x + 22, 232, 21, w - 44, '#ffffff') + 12;
    if (M.info) y = lines(factionText(M.info, sec.faction) + '.', x + 22, y, 19, w - 44, '#a9c4ff') + 12;
    if (M.foes.length) y = lines(`Enemy pilots: level ${difficultyFor(setup.kind, row, sec)} of ${CONFIG.difficulty.levels.length}.`, x + 22, y, 19, w - 44, '#ff9a7a') + 12;
    const notes = volumeNotes(setup);
    if (setup.volume > VOLUMES[0]) y = lines(`Volume ${setup.volume}: ${notes.join(', ') || 'changes nothing in this mission'}.`, x + 22, y, 19, w - 44, '#ffb0e0') + 12;
    if (setup.kind === 'boss') y = lines(setup.sector + 1 < R.sectors.length ? 'Pick sector 4 for the Precentor and the carrier after him.' : `Then the carrier comes: ${{ escape: 'get away from it', scan: 'scan it, and get away', showdown: 'yours comes too, and you fight it', again: 'get away from it again' }[chapterAt(setup.volume)]}.`, x + 22, y, 19, w - 44, '#ffc72e') + 12;
    if (alone || y < 530) lines(alone ? 'You fly this one alone: your wingmen stay at home.' : 'Your wingmen take the places of the mission\'s own first. A bigger squad meets more enemies.', x + 22, y, 19, w - 44, alone ? '#ffc72e' : '#7dff9a');
    items.forEach((e, i) => {
      const on = i === sel;
      if (e.id === 'kind') S.button(e.r, kindLabel(KINDS[e.i]), { on, tint: KINDS[e.i] === setup.kind ? '#ff3b9a' : null, px: 32 });
      else if (e.id === 'sector') S.button(e.r, `SECTOR ${setup.sector + 1}`, { on, sub: `${sec.name}: ${CONFIG.factions[sec.faction].label || sec.faction}`, px: 36 });
      else if (e.id === 'volume') S.button(e.r, `VOLUME ${setup.volume}`, { on, sub: 'how hard, and how far the story is', px: 36 });
      else if (e.id === 'place') S.button(e.r, setup.place ? MAPS[setup.place].label : 'ANY PLACE', { on, sub: `where it is flown (${placesOf(setup.kind, setup.sector).length} to choose from)`, px: 36 });
      else if (e.id === 'upgrades') S.button(e.r, `UPGRADES: ${UPGRADES[setup.upgrades].label}`, { on, sub: 'on every ship of yours', px: 36 });
      else if (e.id === 'ship') {
        const s = setup.fleet[e.i], pic = s && pictures.has(s) && pictures.get(s), r = e.r, idle = alone && e.i > 0;
        S.button(r, '', { on, usable: !idle });
        P.text(e.i ? `WINGMAN ${e.i}` : 'YOU FLY', r.x + r.w / 2, r.y + 18, 17, '#0d0716');
        if (pic) { P.g.globalAlpha = idle ? 0.35 : 1; P.g.drawImage(pic, r.x + (r.w - 150) / 2, r.y + 28); P.g.globalAlpha = 1; }
        S.title(s ? label(s) : 'NOBODY', r.x + r.w / 2, r.y + r.h - 18, 26, '#0d0716', 'center', r.w - 20);
      } else S.button(e.r, e.id === 'back' ? 'BACK' : 'LAUNCH', { on, tint: e.id === 'launch' ? '#4ec21a' : null, px: 48 });
    });
    P.flush();
  }

  ctx.openSingle = () => { last = null; sel = at('kind'); game.state = 'single'; };
  ctx.entities.on('singleOver', (out) => { last = { ...out, at: performance.now() }; sel = at('launch'); game.state = 'single'; });
  return {
    pointerTarget: P.pointerTarget,
    get sel() { return items[sel]; }, get items() { return items; }, get setup() { return setup; }, get last() { return last; },
    // Every frame: returns true while this screen owns the controls.
    update(dt, inVR) {
      const on = game.state === 'single';
      if (on !== up) { up = on; P.mesh.visible = on; if (on) { key = ''; P.rearm(); } }
      if (!on) return false;
      const inp = P.input(ctx.controls, inVR);
      if (inp.back) { P.mesh.visible = false; ctx.openTitle(); return true; }
      if (inp.y) move(0, inp.y); else if (inp.x) move(inp.x, 0);
      if (inp.ok) { choose(); return true; }
      P.size(inVR); draw();
      return true;
    },
  };
}
