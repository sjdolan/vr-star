// ---------------------------------------------------------------------------
// launchScreen.js - the title / lobby screen, and the game's simple state.
//
//   ctx.game.state is 'title' (title screen, titleScreen.js), 'menu' (this screen showing, ship parked), 'run' (the campaign's screens), 'patchbay', 'garage' (run/garage.js), 'deck' (mixingDeck.js) or 'playing'.
//   This is the SKIRMISH lobby: Esc or the TITLE MENU button goes back to the title screen.
//   The LOBBY (Smash-style): 10 pilot cards in two rows of five, you first and up to 9 AI. Each card has a ship (Talon or
//   Kestrel fighter, corvette, or a Lance / Bastion destroyer) and a team (4 teams), or switch free-for-all on and everyone fights alone. Presets fill the cards.
//   Then pick the lives (LIVES = everyone; big ships get a share of it; any card can be set on its own) and launch. When the match is over (see match.js) the screen
//   fades back in with the result.
//
//   Keyboard: Left / Right move between cards, C ship, K faction (or click the faction line on a card), T team, P AI personality (Ace / Hunter), O pilot on / off, 1-5 presets, G teams / free-for-all,
//             Up / Down (or + / -) lives for everyone, L (shift+L down) the selected card's own lives, R rhythm, M music track, N map, X mixing deck (difficulty). Click anything.
//   Map (src/maps.js): N key, Xbox Start, Quest left stick click, or click the MAP button. The world is rebuilt a moment after you stop changing it.
//   Xbox:     d-pad left / right cards then MIXING DECK, LAUNCH and TITLE MENU, A click (ship / launch), B team, Y ship, X AI personality, R stick click on / off, LB / RB presets, d-pad up / down lives (on a card: that card; on LAUNCH: everyone), Back rhythm, Start map.
//   Quest:    as the Xbox pad: either stick moves (cards, LAUNCH, lives), A or right trigger clicks, B team, Y ship, X AI personality,
//             right stick click on / off, grips presets, left stick click map. Or point the right controller and pull the trigger.
//   Launch: Enter / Space / F / Ctrl / mouse click, Xbox / Quest A on the LAUNCH button, or point at LAUNCH and pull the Quest trigger.
// The screen is a flat panel floating in front of your eyes (a child of the ship, drawn on top of everything).
// Emits: menuOpen, launch.
// ---------------------------------------------------------------------------
import { bindings } from '../input/bindings.js';
import * as THREE from 'three';
import { CONFIG, factionOf, baseClass } from '../config.js';
import { TRACKS } from '../rhythm/tracks.js';
import { MAPS, MAP_KEYS } from '../maps.js';
import { INK, LETTERS, fontsReady } from './comic.js';
import { hangOutside, placeOutside } from './menuPanel.js';
import { createComicMenu } from './comicMenu.js';
import { PERSONALITIES, personalityLabel } from '../enemies/brains.js';

const DEG = Math.PI / 180;
const W = 1280, H = 960;
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

// The controls summary at the foot of the page, as they are set now (CONTROLS in the settings).
function padHelp() {
  const k = (a) => bindings.short('pad', a).replace(/ STICK CLICK/g, '-click').replace(/D-PAD /g, 'D-'), sw = bindings.option('pad', 'swap'), std = bindings.sources('pad', 'slideU')[0] === 'up' && bindings.sources('pad', 'slideL')[0] === 'left';
  return [`${sw ? 'L' : 'R'} stick steer    ${sw ? 'R' : 'L'} stick throttle / roll`, `${k('fire')} fire    ${k('boost')} boost    ${k('drift')} drift    ${k('target')} target`,
    `${std ? 'D-pad' : ['slideU', 'slideD', 'slideL', 'slideR'].map(k).join(' ')} thrusters    ${k('rollL')} / ${k('rollR')} roll`, `Big ships: ${k('seat')} = next seat    ${k('pause')} = pause`];
}
function questHelp() {
  const id = bindings.vr, sw = bindings.option(id, 'swap'), k = (a) => bindings.short(id, a).replace('TRIGGER', 'trigger').replace(' STICK CLICK', '-click').replace('GRIP', 'grip');
  const last = `${bindings.held(id, 'pause') ? 'Hold ' : ''}${k('pause')} pause    ${k('weapon')} turret gun (hold = seat)`, fire = `${k('fire')} fire    ${k('boost')} boost    ${k('target')} target    ${k('drift')} drift`;
  if (id === 'hands') return ['Hold the triggers: grip the stick and the throttle', fire, `${sw ? 'R' : 'L'} stick thrusters    ${k('rollL')} / ${k('rollR')} roll`, last];
  return [`${sw ? 'L' : 'R'} stick steer    ${sw ? 'R' : 'L'} stick throttle / roll`, fire, `${k('slideU')} / ${k('slideD')} slide up / down    ${k('slideL')} / ${k('slideR')} left / right`, last];
}

export function createLaunchScreen({ ship, camera, element, ctx, audio, modes, match, onLaunch }) {
  const L = CONFIG.launch, LB = CONFIG.lobby, MC = CONFIG.match;
  const shipKeys = Object.keys(CONFIG.classes.list).filter((k) => !CONFIG.classes.list[k].npcOnly);   // (the freighter is a mission ship only)
  // Factions (phase 5a, CONFIG.factions): every card flies for a faction. A faction's own fighters and gunboat carry it; the shared big
  // ships (corvette, destroyers) take the card's sl.faction. K / click the faction line = next faction (same kind of ship);
  // C / Y / A = next ship, through the faction's list and on into the next faction's. Gunboats are AI-only (no bridge to fly them from yet).
  const FKEYS = Object.keys(CONFIG.factions);
  const facOf = (sl) => factionOf(sl.ship, sl.faction || 'collective');
  const flyable = (k, i) => i > 0 || !CONFIG.classes.list[k].aiOnly;
  const roleOf = (k) => { const C = CONFIG.classes.list[k] || {}; return C.gunboat ? 'gunboat' : ({ kestrel: 'light', talon: 'medium', bassdrop: 'heavy' })[baseClass(k)] || k; };
  const setShip = (sl, f, k) => { sl.ship = k; if (CONFIG.classes.list[k].faction || f === 'collective') delete sl.faction; else sl.faction = f; delete sl.lives; };
  const presetKeys = Object.keys(LB.presets);
  const N = LB.maxPilots;
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage may be blocked: fine */ } };
  const load = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  // --- Lobby state: 10 pilot cards in two rows of five (slot 0 = you) ---
  const fromPreset = (key) => {
    const P = LB.presets[key];
    return { ffa: P.ffa, slots: Array.from({ length: N }, (_, i) => P.pilots[i] ? { on: true, ship: P.pilots[i][0], team: P.pilots[i][1], pilot: 'ace', ...(P.pilots[i][2] ? { faction: P.pilots[i][2] } : {}) } : { on: i === 0, ship: 'talon', team: Math.min(LB.teams, 1 + (i % 2)), pilot: 'ace' }) };
  };
  let lobby = fromPreset(LB.defaultPreset);
  try {
    const saved = JSON.parse(load('vrstar.lobby') || 'null');
    if (saved && Array.isArray(saved.slots) && saved.slots.length < N) while (saved.slots.length < N) saved.slots.push({ on: false, ship: 'talon', team: 1 + (saved.slots.length % 2) });   // an 8-pilot save: add empty cards
    if (saved && Array.isArray(saved.slots) && saved.slots.length === N && saved.slots.every((x) => shipKeys.includes(x.ship) && x.team >= 1 && x.team <= LB.teams)) lobby = { ffa: !!saved.ffa, slots: saved.slots.map((x, i) => ({ on: i === 0 || !!x.on, ship: flyable(x.ship, i) ? x.ship : 'talon', team: x.team, pilot: PERSONALITIES.includes(x.pilot) ? x.pilot : 'ace', ...(typeof x.faction === 'string' && CONFIG.factions[x.faction] && x.faction !== 'collective' && !CONFIG.classes.list[x.ship].faction ? { faction: x.faction } : {}), ...(Number.isInteger(x.level) && x.level >= 1 && x.level <= CONFIG.difficulty.levels.length && x.level !== CONFIG.difficulty.default ? { level: x.level } : {}), ...(Number.isInteger(x.lives) && x.lives >= MC.livesMin && x.lives <= MC.livesMax ? { lives: x.lives } : {}) })) };
  } catch (e) { /* a bad save: use the preset */ }
  let preset = presetKeys.find((k) => JSON.stringify(fromPreset(k)) === JSON.stringify(lobby)) || null;
  let cursor = 0;
  const saveLobby = () => { store('vrstar.lobby', JSON.stringify(lobby)); preset = presetKeys.find((k) => JSON.stringify(fromPreset(k)) === JSON.stringify(lobby)) || null; game.ship = lobby.slots[0].ship; };

  const savedLives = parseInt(load('vrstar.lives'), 10);
  const savedRhythm = load('vrstar.rhythmOn');
  const nTracks = TRACKS.length, savedTrack = load('vrstar.rhythmTrack');
  const trackOk = (v) => v === 'shuffle' || (Number.isInteger(v) && v >= 0 && v < nTracks);
  // game.result is null on a fresh start, or { outcome: 'win' | 'lose' | 'draw', names } after a match.
  const game = { state: 'menu', ship: lobby.slots[0].ship, rhythm: savedRhythm === null ? !!CONFIG.rhythm.enabled : savedRhythm === '1',
    track: trackOk(savedTrack === 'shuffle' ? 'shuffle' : parseInt(savedTrack, 10)) ? (savedTrack === 'shuffle' ? 'shuffle' : parseInt(savedTrack, 10)) : 'shuffle', kills: 0, best: 0, sortieTime: 0, result: null, livesLost: 0,
    lives: savedLives >= MC.livesMin && savedLives <= MC.livesMax ? savedLives : MC.livesDefault,
    map: ctx.map || CONFIG.maps.default };
  ctx.game = game;
  ctx.lobby = () => lobby;
  ctx.pickPreset = (key) => setPreset(presetKeys.indexOf(key));   // (test scripts)

  // --- The panel: a canvas texture on a plane, out in space (menuPanel.js) ---
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  panel.renderOrder = 5000;
  panel.frustumCulled = false;
  ship.add(panel); hangOutside(panel);

  const size = (inVR) => placeOutside(panel, { H, W, camera, inVR });

  // --- Drawing ---
  const S = createComicMenu(g, W, H), { font, rrect, text } = S;   // (the comic look: comicMenu.js)
  // Click targets (canvas pixels).
  const COLS = 5, CARD = { w: 232, h: 190 }, STEP = CARD.w + 10;   // two rows of five pilot cards
  const PW = Math.min(CARD.w, (W - 80 - (presetKeys.length - 1) * 8) / presetKeys.length);
  const presetRects = presetKeys.map((k, i) => ({ x: 40 + i * (PW + 8), y: 128, w: PW, h: 62 }));
  const cardRect = (i) => ({ x: 40 + (i % COLS) * STEP, y: 214 + Math.floor(i / COLS) * 205, w: CARD.w, h: CARD.h });
  const livesDown = { x: 150, y: 646, w: 56, h: 52 }, livesUp = { x: 285, y: 646, w: 56, h: 52 };
  const ffaRect = { x: 370, y: 640, w: 250, h: 64 };
  const rhythmRect = { x: 780, y: 640, w: 240, h: 64 };
  const trackRect = { x: 1030, y: 640, w: 210, h: 64 };
  const mapRect = { x: 40, y: 722, w: 290, h: 76 };
  const mixRect = { x: 345, y: 722, w: 235, h: 76 };   // the mixing deck, beside the launch button
  const goRect = { x: 595, y: 722, w: 390, h: 76 };
  const titleRect = { x: 1000, y: 722, w: 240, h: 76 };   // back to the title screen
  const perfRect = { x: 630, y: 640, w: 140, h: 64 };   // FPS readout switch (src/perf.js), in the row above LAUNCH
  const MIX = N, GO = N + 1, TITLE = N + 2;   // the cursor: the pilot cards, then these buttons
  const inR = (r, p) => p && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  // Parts of a card: the strip on top (on / off), the ship, the team chips along the bottom.
  const pilotRect = (i) => { const c = cardRect(i); return { x: c.x + 20, y: c.y + 103, w: c.w - 40, h: 26 }; };   // the AI personality strip
  const levelRect = (i) => { const r = pilotRect(i); return { x: r.x + r.w - 66, y: r.y + 3, w: 62, h: r.h - 6 }; };   // AI level 1-5 pips at the right end of the strip
  const factionRect = (i) => { const c = cardRect(i); return { x: c.x + 20, y: c.y + 50, w: c.w - 40, h: 18 }; };   // the faction line (click = next faction)
  const heartRect = (i) => { const c = cardRect(i); return { x: c.x + c.w - (i === 0 ? 76 : 96), y: c.y + 6, w: 56, h: 38 }; };   // the card's lives (top bar)
  // A card's lives: its own number if set by hand, else the LIVES setting (big ships get a share of it: CONFIG.match.livesByClass)
  const autoLives = (ship) => Math.max(MC.livesMin, Math.round(game.lives * ((MC.livesByClass || {})[ship] ?? 1)));
  const livesFor = (sl) => sl.lives || autoLives(sl.ship);
  const chipRect = (i, t) => { const c = cardRect(i), cw = (c.w - 30) / LB.teams; return { x: c.x + 15 + t * cw, y: c.y + c.h - 58, w: cw - 8, h: 42 }; };
  let drawnKey = '';
  fontsReady.then(() => { drawnKey = ''; });
  function draw(pulse) {
    const key = `${JSON.stringify(lobby)}|${cursor}|${preset}|${game.rhythm}|${game.track}|${ctx.perf && ctx.perf.on}|${game.map}|${game.lives}|${game.result && game.result.outcome}|${game.kills}|${game.best}|${Math.round(game.sortieTime)}|${pulse}|${ctx.run && ctx.run.hasSave()}|${ctx.mix.word('skirmish')}`;
    if (key === drawnKey) return;
    drawnKey = key;
    const R = game.result;
    S.page(!R ? 'lobby' : R.outcome === 'win' ? 'win' : R.outcome === 'lose' ? 'lose' : 'fail');
    S.heading('SKIRMISH', W / 2, 50, 92);
    if (R) {
      const head = R.outcome === 'win' ? 'VICTORY' : R.outcome === 'lose' ? 'DEFEATED' : 'DRAW';
      const m = Math.floor(game.sortieTime / 60), s2 = Math.floor(game.sortieTime % 60);
      S.note(`${head}: ${R.names ? 'last standing ' + R.names : 'nobody left standing'}   |   downed ${game.kills}   |   lives lost ${game.livesLost}   |   match ${m}:${String(s2).padStart(2, '0')}   |   best ${game.best}`, W / 2, 114, 22);
    } else S.note('build your match, then launch', W / 2, 114, 20);

    // presets
    presetKeys.forEach((k, i) => {
      const r = presetRects[i];
      S.button({ x: r.x, y: r.y + 12, w: r.w, h: r.h - 12 }, LB.presets[k].label, { sub: i < 10 ? `[${(i + 1) % 10}]` : 'click', on: k === preset, px: 26 });
    });

    // the pilot cards
    for (let i = 0; i < N; i++) {
      const c = cardRect(i), sl = lobby.slots[i], sel = i === cursor, you = i === 0;
      const ship2 = CONFIG.classes.list[sl.ship], corv = sl.ship === 'corvette' || !!ship2.capital;   // a big ship: scripted pilot
      const tcol = lobby.ffa ? '#9fb4c4' : hex(LB.teamColors[sl.team - 1]);
      S.panel(c.x, c.y, c.w, c.h - 4, null, sl.on ? undefined : '#3c3450');
      g.fillStyle = sl.on ? tcol : '#9a92b4'; g.fillRect(c.x + 3, c.y + 3, c.w - 6, 42);   // the strip on top, in the team's colour
      if (sel) { g.strokeStyle = '#ffe93b'; g.lineWidth = 8; g.strokeRect(c.x, c.y, c.w, c.h - 4); g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(c.x - 4, c.y - 4, c.w + 8, c.h + 4); }
      g.font = `27px ${LETTERS}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = INK; g.fillText(you ? 'YOU' : `PILOT ${i + 1}`, c.x + 14, c.y + 26);
      if (!you) text(sl.on ? 'ON' : 'EMPTY', c.x + c.w - 14, c.y + 26, 18, INK, 'right');
      if (sl.on) { const r = heartRect(i); text(`\u2665${livesFor(sl)}`, r.x + r.w / 2, c.y + 26, 21, INK); if (sl.lives) { g.fillStyle = INK; g.fillRect(r.x + 10, c.y + 38, r.w - 20, 3); } }   // lives (underlined = set by hand)
      if (sl.on) {
        // ship
        const fk = facOf(sl), FC = CONFIG.factions[fk], fr = factionRect(i);
        g.fillStyle = hex(FC.badge); g.globalAlpha = 0.16; rrect(fr.x, fr.y, fr.w, fr.h, 7); g.fill(); g.globalAlpha = 1;
        const shown = fk !== 'collective' && (FC.names || {})[sl.ship] || ship2.label;   // a faction's big ships by its own class names (the marker tells the two destroyers apart)
        text(`${FC.short}  [K]`, c.x + c.w / 2, fr.y + fr.h / 2 + 1, 15, hex(FC.badge));
        let px = 38; while (px > 20 && ((g.font = `${px}px ${LETTERS}`), g.measureText(shown).width > c.w - 24)) px -= 1;
        g.font = `${px}px ${LETTERS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = corv ? '#ffd9a0' : '#ffffff'; g.fillText(shown, c.x + c.w / 2, c.y + 87);
        const blurb = ship2.card || { corvette: 'big, tough, 2 turrets', lance: 'destroyer, 4 turrets', bastion: 'broadside, 6 turrets', kestrel: 'light, agile, thin armour', bassdrop: 'heavy, bombs on the bar line' }[sl.ship] || 'fast fighter';
        if (you || corv) text(blurb + (you || !corv ? '' : '  |  scripted'), c.x + c.w / 2, c.y + 116, S.fit(blurb + (you || !corv ? '' : '  |  scripted'), c.w - 20, 17, 'normal'), '#c8d8f0', 'center', 'normal');
        else {   // AI personality (P / pad X / click here)
          const kind = sl.pilot === 'hunter' ? 1 : sl.pilot && sl.pilot.startsWith('net:') ? 2 : 0, r = pilotRect(i), [lab, blurb] = personalityLabel(sl.pilot);
          g.fillStyle = ['rgba(120,200,255,0.16)', 'rgba(255,120,60,0.22)', 'rgba(190,120,255,0.24)'][kind]; rrect(r.x, r.y, r.w, r.h, 9); g.fill();
          { g.font = font(15, 'normal'); const room = r.w - 78, full = `${lab}  -  ${blurb}`; let t = g.measureText(full).width <= room ? full : lab; while (t.length > 3 && g.measureText(t).width > room) t = t.slice(0, -2);
            text(t, r.x + 10, r.y + r.h / 2 + 1, 15, ['#9fdcff', '#ffb48a', '#d8b8ff'][kind], 'left', 'normal'); }
          { const lr = levelRect(i), lv = levelOf(sl); g.fillStyle = 'rgba(0,0,0,0.35)'; rrect(lr.x, lr.y, lr.w, lr.h, 7); g.fill(); text(`L${lv}`, lr.x + 12, lr.y + lr.h / 2 + 1, 14, lv === DL.default ? '#cfeaff' : '#ffd24a'); for (let k = 0; k < DL.levels.length; k++) { g.fillStyle = k < lv ? (lv === DL.default ? '#9fdcff' : '#ffd24a') : 'rgba(159,220,255,0.2)'; g.fillRect(lr.x + 24 + k * 7, lr.y + 8, 5, lr.h - 16); } }
        }
        // team chips (or FFA)
        if (lobby.ffa) text('FREE-FOR-ALL: fights alone', c.x + c.w / 2, c.y + c.h - 38, 17, '#d8d0ec', 'center', 'normal');
        else for (let t = 0; t < LB.teams; t++) {
          const r = chipRect(i, t), on = sl.team === t + 1;
          g.fillStyle = hex(LB.teamColors[t]); g.globalAlpha = on ? 1 : 0.22; rrect(r.x, r.y, r.w, r.h, 10); g.fill(); g.globalAlpha = 1;
          if (on) { g.strokeStyle = '#fff'; g.lineWidth = 4; rrect(r.x, r.y, r.w, r.h, 10); g.stroke(); }
          text(String(t + 1), r.x + r.w / 2, r.y + r.h / 2 + 1, 24, on ? INK : '#cfe8ff');
        }
      } else text('press O or click to add', c.x + c.w / 2, c.y + 112, 18, '#d8d0ec', 'center', 'normal');
    }

    // options row
    S.panel(40, 640, 310, 62, null, '#fffbe8');
    g.font = `30px ${LETTERS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK; g.fillText('LIVES', 95, 662);
    text('all ships', 95, 688, 16, INK, 'center', 'normal');
    S.button(livesDown, '-', { px: 48 }); S.button(livesUp, '+', { px: 48 });
    g.font = `50px ${LETTERS}`; g.fillText(String(game.lives), 245, 673);
    S.button(ffaRect, lobby.ffa ? 'FREE-FOR-ALL' : 'TEAMS', { sub: 'G key  |  click', tint: lobby.ffa ? '#ffb040' : '#35e0ff', px: 36 });
    S.button(perfRect, `FPS: ${ctx.perf && ctx.perf.on ? 'ON' : 'OFF'}`, { sub: 'Y  |  L-click', tint: ctx.perf && ctx.perf.on ? '#7dff6b' : null, px: 32 });
    S.button(rhythmRect, `RHYTHM: ${game.rhythm ? 'ON' : 'OFF'}`, { sub: 'R  |  Back  |  point', tint: game.rhythm ? '#ff5cf0' : null, px: 34 });
    const tr = game.track === 'shuffle' ? null : TRACKS[game.track], m = MAPS[game.map];
    S.button(trackRect, tr ? tr.name.toUpperCase() : 'SHUFFLE', { sub: `${tr ? tr.bpm + ' BPM  |  ' : 'music  |  '}M key  |  click`, tint: '#ff5cf0', usable: game.rhythm, px: 30 });
    S.button(mapRect, `MAP: ${m.label}`, { sub: `${m.blurb}  |  N  |  Start`, tint: '#50e0a8', px: 38 });
    S.button(titleRect, 'TITLE MENU', { sub: 'campaign, tutorial  |  Esc', on: cursor === TITLE, tint: '#ff5cf0', px: 38 });
    // launch button (always the yellow one; the white line = it is chosen, or the beat of the pulse)
    S.button(mixRect, 'MIXING DECK', { sub: `${ctx.mix.word('skirmish').toLowerCase()}  |  X`, on: cursor === MIX, tint: '#ffe93b', px: 38 });
    S.button(goRect, R ? 'LAUNCH AGAIN' : 'LAUNCH', { on: cursor === GO || pulse, tint: '#ffd400', px: 60 });
    S.note('Arrows move  |  C ship  |  K faction  |  T team  |  P pilot  |  V AI level  |  L lives  |  O on / off  |  1-9 presets  |  N map  |  X mix  |  Y fps   -   Launch: Enter / Space  |  pad: LAUNCH + A', W / 2, 816, 17, 'center', W - 60);

    // controls summary
    const cols = [
      ['KEYBOARD', ['W / S throttle, below 0 = reverse    Arrows steer', 'Q / E roll    F or Ctrl fire    Space boost', 'I K J L thrusters    V drift    T target', 'Big ships: 1-7 or Tab = seats    Esc = pause']],
      ['XBOX PAD', padHelp()],
      [bindings.handsOn ? 'QUEST: HANDS-ON FLYING' : 'QUEST', questHelp()],
    ];
    const cw = (W - 80) / 3, top = 834;
    cols.forEach(([head, lines], i) => {
      const cx = 40 + cw * i;
      S.panel(cx + 6, top, cw - 14, 102);
      text(head, cx + cw / 2, top + 17, 18, '#ffe93b');
      lines.forEach((ln, j) => text(ln, cx + 18, top + 38 + j * 17.5, S.fit(ln, cw - 40, 16, 'normal'), '#ffffff', 'left', 'normal'));
    });
    tex.needsUpdate = true;
  }

  // --- State changes ---
  let lastPerfBtn = true, lastMapBtn = true, sinceMenu = 0, armed = false, lastNav = 0, lastNavY = 0, lastTarget = true, lastDrift = true, lastSeat = true, lastHelp = true, lastGrip = true, lastPre = 0, lastA = true, lastPilotBtn = true;
  let lesson = false;   // the sortie being flown is the tutorial
  const skipTitle = /[?&]lobby\b/.test(location.search);   // ?lobby: straight to this screen (the test scripts)
  const openTitle = () => { tick(); panel.visible = false; game.state = 'title'; };
  ctx.openTitle = openTitle;
  ctx.openLobby = () => openLobby();
  function openLobby() { game.state = 'menu'; sinceMenu = 0; armed = false; lastA = lastMapBtn = true; drawnKey = ''; panel.visible = true; }
  function openMenu(result) {
    const missionOver = !!(ctx.run && ctx.run.inMission);   // a campaign mission ended (or you quit it): the run screens take over
    // a finished skirmish comes back to its lobby with the result; anything else (quit, lesson over, leaving the campaign) to the title screen
    game.state = missionOver ? 'run' : ctx.duel && ctx.duel.on ? 'duel' : skipTitle || (result && !lesson) ? 'menu' : 'title';
    if (lesson) result = null;
    lesson = false;
    game.result = missionOver ? null : result;
    if (result && !missionOver) game.best = Math.max(game.best, game.kills);
    sinceMenu = 0; armed = false; drawnKey = '';
    lastMapBtn = true;   // (Esc / Start may still be held from the pause menu)
    panel.visible = game.state === 'menu';
    if (!result && ctx.eject) ctx.eject.forfeit();   // (you quit without a ship, or in one that is blowing up: that counts as being shot down)
    if (missionOver) {
      ctx.run.noteHull();                         // (the hull share, read while your ship's own numbers still apply)
      if (!result && ctx.match && ctx.match.over) result = ctx.match.result;   // you quit during the fade-out: the mission was already decided
    }
    if (ctx.items) ctx.items.restore();           // (campaign upgrades come off first: they were applied last)
    if (ctx.classes) ctx.classes.restore();       // (before Rhythm mode puts its pacing back: they stack)
    ctx.mix.end();
    if (ctx.rhythm) ctx.rhythm.stop();
    if (ctx.objective) ctx.objective.end();      // (a campaign mission's script: rings, ore, waves)
    if (ctx.match) ctx.match.endOnPlayerOut = false;
    ctx.entities.emit('menuOpen', {});
    if (missionOver) ctx.run.endMission(result);   // (run/run.js, then run/runScreen.js shows the results)
  }
  // spec = a campaign mission (run/missions.js): its own lobby, map and rules, flown in Rhythm mode. No spec = the lobby as set up.
  // (the carrier battle has songs of its own, one for each phase: CONFIG.carrierBattle.songs)
  const carrierSongs = (spec) => (!spec && game.map === 'carriers' && lobby.slots.some((x) => x.on && x.team === 1) ? CONFIG.carrierBattle.songs.map(([i, bpm]) => [i, bpm / TRACKS[i].bpm * ctx.mix.value('skirmish', 'tempo')]) : null);
  const songOf = (spec, mixMode) => (carrierSongs(spec) || [])[0] || [spec && Number.isInteger(spec.track) ? spec.track : game.track, ((spec && spec.tempo) || 1) * (mixMode ? ctx.mix.value(mixMode, 'tempo') : 1)];   // [track, speed] (a campaign sector has its own track)
  const mixModeOf = (spec) => (!spec ? 'skirmish' : spec.kind === 'tutorial' || spec.kind === 'duel' ? null : 'campaign');   // the mixing deck's faders (the lesson and duels are always flown as tuned)
  // whose carriers fly in a carrier battle (world/carriers.js): the first pilot of each team brings his faction's
  const takeSides = (spec) => { const lb = spec ? spec.lobby : lobby; ctx.sides = [1, 2].map((t) => { const sl = lb.slots.find((x) => x.on && x.team === t); return sl ? facOf(sl) : null; }); };
  // The way in for a player: load in small steps with the cockpit live round you (loading.js), then launch. go = the launch, if there is more to it.
  function loadThenLaunch(spec, go = () => launch(spec)) {
    audio.start(); panel.visible = false; mapTimer = 0; takeSides(spec);
    const me = (spec ? spec.lobby : lobby).slots[0];
    ctx.flightDeck.launch(me, (flown) => ctx.loading.start({ map: spec ? spec.map : game.map, lobby: spec ? spec.lobby : lobby, label: spec ? spec.label : 'SKIRMISH', music: spec || game.rhythm ? songOf(spec, mixModeOf(spec)) : null, songs: game.rhythm ? carrierSongs(spec) : null, hyper: flown || mixModeOf(spec) === 'campaign' }, go));   // (flown: out of the hangar and into hyperspace)
  }
  ctx.loadMission = loadThenLaunch;
  function launch(spec) {
    audio.start(); // a click / key press is the browser's cue that sound is allowed
    const lb = spec ? spec.lobby : lobby, map = spec ? spec.map : game.map, rhythmOn = spec ? true : game.rhythm;
    takeSides(spec); if (ctx.setMap) ctx.setMap(map); mapTimer = 0;   // (a map change still waiting to be built)
    game.state = 'playing';
    lesson = game.lesson = !!(spec && spec.kind === 'tutorial');
    game.kills = 0; game.sortieTime = 0; game.result = null; game.livesLost = 0;
    panel.visible = false;
    onLaunch();                                   // main.js: put the ship back at the start
    ctx.applyLobby({ ...lb, slots: lb.slots.map((sl) => ({ ...sl, lives: livesFor(sl) })) });                        // switch on the pilots the lobby asks for (ships, teams, colours)
    ctx.player.respawn();                         // full shields + hull
    match.endOnPlayerOut = !!(spec && spec.endOnPlayerOut);
    match.start(game.lives);                      // everyone gets their lives; the AI ships appear (via matchStart)
    const mixMode = mixModeOf(spec);
    ctx.rhythm.begin(rhythmOn, ...songOf(spec, mixMode));                // rhythm mode: start the music and the beat clock (or leave it off)
    ctx.mix.begin(mixMode);                       // (after the pacing, before the upgrades: they come off in the opposite order)
    ctx.classes.apply(lb.slots[0].ship, lb.slots[0].faction);   // your ship's class numbers go on top of the pacing (faction: the big ships' paint)
    if (spec && spec.items && ctx.items) ctx.items.apply(spec.items, spec.relics);   // a run: the upgrades you bought go on top of the class numbers (before the hull share is set)
    if (spec && spec.hullFrac !== undefined) { const d = ctx.player.defenses; d.hull = Math.max(1, Math.min(d.maxHull, d.maxHull * spec.hullFrac)); }   // a run: damage carries over
    if (ctx.objective) ctx.objective.begin(spec || null);   // a mission with its own goal (run/objectives.js)
    ctx.entities.emit('launch', {});
  }

  ctx.entities.on('playerDestroyed', () => { if (game.state === 'playing') game.livesLost++; });
  ctx.launchMission = (spec) => launch(spec);
  function openRun() { if (ctx.openRun) { audio.start(); panel.visible = false; ctx.openRun(); } }
  ctx.openMenu = openMenu;                         // pauseMenu.js: quit to the lobby
  ctx.finishMatch = (result) => openMenu(result); // match.js calls this when the match is over
  ctx.entities.on('enemyDestroyed', (e) => { if (game.state === 'playing' && e.byPlayer) game.kills++; });

  // --- Editing the lobby ---
  const tick = () => audio.select();
  const changed = () => { saveLobby(); tick(); };
  let mapBefore = null;   // (a preset with a map of its own: the map to go back to with the next one)
  const goMap = (id) => { if (MAPS[id] && id !== game.map) { game.map = id; store('vrstar.map', id); mapTimer = 0.45; } };
  function setPreset(i) { const k = presetKeys[(i + presetKeys.length) % presetKeys.length], own = LB.presets[k].map;
    if (own) { if (game.map !== own) mapBefore = game.map; goMap(own); } else if (preset && LB.presets[preset].map === game.map) goMap(mapBefore || CONFIG.maps.default);
    lobby = fromPreset(k); preset = k; cursor = Math.min(cursor, N - 1); store('vrstar.lobby', JSON.stringify(lobby)); game.ship = lobby.slots[0].ship; tick(); }
  function cycleShip(i) {
    const sl = lobby.slots[i]; if (!sl || !sl.on) return;
    const all = []; for (const f of FKEYS) for (const k of CONFIG.factions[f].ships) if (shipKeys.includes(k) && flyable(k, i)) all.push([f, k]);
    const at = all.findIndex(([f, k]) => f === facOf(sl) && k === sl.ship), [nf, nk] = all[(at + 1) % all.length];
    setShip(sl, nf, nk); changed();
  }
  function cycleFaction(i) {
    const sl = lobby.slots[i]; if (!sl || !sl.on) return;
    const nf = FKEYS[(FKEYS.indexOf(facOf(sl)) + 1) % FKEYS.length], list = CONFIG.factions[nf].ships.filter((k) => flyable(k, i));
    setShip(sl, nf, list.find((k) => roleOf(k) === roleOf(sl.ship)) || list[1] || list[0]); changed();
  }
  function cycleTeam(i) { const sl = lobby.slots[i]; if (!sl || !sl.on || lobby.ffa) return; sl.team = sl.team % LB.teams + 1; changed(); }
  const bigShip = (k) => k === 'corvette' || !!(CONFIG.classes.list[k] || {}).capital;
  function cyclePilot(i) { const sl = lobby.slots[i]; if (i === 0 || !sl || !sl.on || bigShip(sl.ship)) return; sl.pilot = PERSONALITIES[(PERSONALITIES.indexOf(sl.pilot) + 1) % PERSONALITIES.length]; changed(); }
  // a card's lives: up / down from what it shows now (gold once set by hand); back to automatic when stepped past either end
  function stepLives(i, d) {
    const sl = lobby.slots[i]; if (!sl || !sl.on) return;
    const n = livesFor(sl) + d;
    sl.lives = n < MC.livesMin || n > MC.livesMax ? undefined : n;
    if (sl.lives === autoLives(sl.ship)) delete sl.lives;
    if (sl.lives === undefined) delete sl.lives;
    changed();
  }
  function toggleOn(i) { if (i === 0 || i >= N) return; lobby.slots[i].on = !lobby.slots[i].on; changed(); }
  function toggleFfa() { lobby.ffa = !lobby.ffa; changed(); }
  function setLives(n) {
    n = Math.max(MC.livesMin, Math.min(MC.livesMax, n));
    if (n === game.lives) return;
    game.lives = n; store('vrstar.lives', String(n)); tick();
  }
  function cycleTrack() { const i = game.track === 'shuffle' ? -1 : game.track; game.track = i + 1 >= nTracks ? 'shuffle' : i + 1; store('vrstar.rhythmTrack', String(game.track)); tick(); }
  let mapTimer = 0;   // the world is rebuilt this long after the last change (so stepping through the maps stays quick)
  function cycleMap(d = 1) { game.map = MAP_KEYS[(MAP_KEYS.indexOf(game.map) + d + MAP_KEYS.length) % MAP_KEYS.length]; store('vrstar.map', game.map); mapTimer = 0.45; tick(); }
  function setRhythm(on) { if (on === game.rhythm) return; game.rhythm = on; store('vrstar.rhythmOn', on ? '1' : '0'); tick(); }
  // AI level 1-5 on a card (CONFIG.difficulty; 3 = the AI as tuned): V key (shift = down), or click the pips on the card
  const DL = CONFIG.difficulty;
  const levelOf = (sl) => sl.level || DL.default;
  function stepLevel(i, d) { const sl = lobby.slots[i]; if (i === 0 || !sl || !sl.on || bigShip(sl.ship)) return; const n = levelOf(sl) + d; sl.level = n > DL.levels.length ? 1 : n < 1 ? DL.levels.length : n; if (sl.level === DL.default) delete sl.level; changed(); }
  function togglePerf() { if (ctx.perf) { ctx.perf.toggle(); tick(); } }
  const moveCursor = (d) => { cursor = (cursor + d + N + 3) % (N + 3); tick(); };
  function openDeck() {
    tick(); panel.visible = false;
    ctx.deck.open('skirmish', () => { openLobby(); lastTarget = lastDrift = lastSeat = lastPilotBtn = lastHelp = true; });   // (B may still be held)
  }
  window.addEventListener('keydown', (e) => {
    if (game.state !== 'menu' || e.repeat) return;
    const n = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
    const ni = n ? (n[1] === '0' ? 10 : +n[1]) : 0;   // (0 = the tenth preset, SOLO FLIGHT)
    if (n && ni <= presetKeys.length) setPreset(ni - 1);
    else if (e.code === 'KeyR') setRhythm(!game.rhythm);
    else if (e.code === 'KeyM') cycleTrack();
    else if (e.code === 'KeyV') stepLevel(cursor, e.shiftKey ? -1 : 1);
    else if (e.code === 'KeyY') togglePerf();
    else if (e.code === 'KeyN') cycleMap(e.shiftKey ? -1 : 1);
    else if (e.code === 'KeyC') cycleShip(cursor);
    else if (e.code === 'KeyK') cycleFaction(cursor);
    else if (e.code === 'KeyT') cycleTeam(cursor);
    else if (e.code === 'KeyP') cyclePilot(cursor);
    else if (e.code === 'KeyL') stepLives(cursor, e.shiftKey ? -1 : 1);
    else if (e.code === 'KeyO' || e.code === 'Backspace' || e.code === 'Delete') toggleOn(cursor);
    else if (e.code === 'KeyG') toggleFfa();
    else if (e.code === 'KeyX') openDeck();
    else if (e.code === 'KeyU') openRun();   // (straight to the campaign)
    else if (e.code === 'Escape') openTitle();
    else if (e.code === 'ArrowLeft') moveCursor(-1);
    else if (e.code === 'ArrowRight') moveCursor(1);
    else if (e.code === 'ArrowUp' || e.code === 'Equal' || e.code === 'NumpadAdd') setLives(game.lives + 1);
    else if (e.code === 'ArrowDown' || e.code === 'Minus' || e.code === 'NumpadSubtract') setLives(game.lives - 1);
  });
  // Where on the panel (canvas pixels) did a click land? Null if it missed the panel.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function panelPoint(e) {
    const r = element.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    camera.updateMatrixWorld(); panel.updateMatrixWorld(true);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(panel)[0];
    return hit && hit.uv ? { x: hit.uv.x * W, y: (1 - hit.uv.y) * H } : null;
  }
  element.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || game.state !== 'menu' || !armed) return;
    const p = panelPoint(e);
    if (!p) { loadThenLaunch(); return; }
    clickAt(p);
  });
  // A click at canvas point p (from the mouse, or the Quest pointer laser: vrPointer.js).
  function clickAt(p) {
    const pi = presetRects.findIndex((r) => inR(r, p));
    if (pi >= 0) { setPreset(pi); return; }
    for (let i = 0; i < N; i++) {
      const c = cardRect(i);
      if (!inR(c, p)) continue;
      cursor = i;
      const sl = lobby.slots[i];
      if (sl.on && inR(heartRect(i), p)) stepLives(i, 1);
      else if (sl.on && inR(factionRect(i), p)) cycleFaction(i);
      else if (p.y < c.y + 48) toggleOn(i);
      else if (!sl.on) toggleOn(i);
      else {
        let hitChip = -1;
        if (!lobby.ffa) for (let t = 0; t < LB.teams; t++) if (inR(chipRect(i, t), p)) hitChip = t;
        if (hitChip >= 0) { sl.team = hitChip + 1; changed(); } else if (i > 0 && !bigShip(sl.ship) && inR(levelRect(i), p)) stepLevel(i, 1); else if (i > 0 && !bigShip(sl.ship) && inR(pilotRect(i), p)) cyclePilot(i); else cycleShip(i);
      }
      return;
    }
    if (inR(livesDown, p)) setLives(game.lives - 1);
    else if (inR(livesUp, p)) setLives(game.lives + 1);
    else if (inR(ffaRect, p)) toggleFfa();
    else if (inR(mapRect, p)) cycleMap();
    else if (inR(perfRect, p)) togglePerf();
    else if (inR(titleRect, p)) openTitle();
    else if (inR(mixRect, p)) openDeck();
    else if (inR(rhythmRect, p)) setRhythm(!game.rhythm);
    else if (inR(trackRect, p)) cycleTrack();
    else if (p.y > 700) loadThenLaunch();   // the launch button area (or below it)
  }
  // The Quest pointer resting on a pilot card (or the launch button) moves the highlight there.
  function hoverAt(p) {
    let c = -1;
    for (let i = 0; i < N; i++) if (inR(cardRect(i), p)) c = i;
    if (c < 0 && inR(titleRect, p)) c = TITLE;
    else if (c < 0 && inR(mixRect, p)) c = MIX;
    else if (c < 0 && p.y > 722) c = GO;
    if (c !== lastHover && c >= 0) cursor = c;   // only when the beam moves onto a new card, so the sticks still work
    lastHover = c;
  }
  let lastHover = -1;
  // Browsers want a real click / key press before they allow sound: any of them unlocks it.
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => audio.start());

  openMenu(null);

  return {
    game,
    // For the Quest pointer (vrPointer.js): the panel mesh, its canvas size, and what a click / hover there does.
    pointerTarget: {
      panel, W, H,
      active: () => game.state === 'menu',
      click: (p) => { if (armed) clickAt(p); },
      hover: (p) => hoverAt(p),
    },
    // Called every frame (from main.js, before flight). Returns true while the launch screen owns the controls.
    update(dt, inVR) {
      if (game.state === 'playing') {
        game.sortieTime += dt;
        return false; // (match.js decides when the match is over and brings the menu back)
      }
      if (game.state === 'title' || game.state === 'single' || game.state === 'duel' || game.state === 'players' || game.state === 'settings' || game.state === 'patchbay' || game.state === 'garage' || game.state === 'deck') { panel.visible = false; return false; }   // (titleScreen.js, run/patchbay.js, mixingDeck.js)
      if (game.state === 'run') { panel.visible = false; return false; }   // the campaign screens (run/runScreen.js) are up
      sinceMenu += dt;
      const c = ctx.controls;
      if (mapTimer > 0 && (mapTimer -= dt) <= 0 && ctx.setMap) ctx.setMap(game.map);
      const q = inVR && c.xr ? c.xr : null;   // Quest: raw buttons, mapped like the Xbox pad
      const mapBtn = q ? q.ls : c.menuStart;
      if (mapBtn && !lastMapBtn) cycleMap();                             // Xbox Start / Quest left stick click: next map
      lastMapBtn = !!mapBtn;
      if (!q && c.menuPerf && !lastPerfBtn) togglePerf();                // Xbox left stick click: FPS readout (Quest: point at the button)
      lastPerfBtn = !!c.menuPerf;
      // Pad / Quest: edges (once per push, then back to centre).
      const nav = Math.abs(c.menuNav) > 0.6 ? Math.sign(c.menuNav) : 0;
      if (nav && nav !== lastNav) moveCursor(nav);
      lastNav = nav;
      const navY = Math.abs(c.menuNavY) > 0.6 ? Math.sign(c.menuNavY) : 0;
      if (navY && navY !== lastNavY) { if (cursor < N) stepLives(cursor, navY); else setLives(game.lives + navY); }   // on a card: its lives; on LAUNCH: everyone's
      lastNavY = navY;
      const pre = c.menuPreset > 0.5 ? 1 : c.menuPreset < -0.5 ? -1 : 0;
      if (pre && pre !== lastPre) setPreset(presetKeys.indexOf(preset || presetKeys[0]) + pre);
      lastPre = pre;
      // Xbox and Quest alike: A (Quest: or right trigger) clicks, B picks the team, Y picks the ship, X the AI personality.
      const teamBtn = q ? q.b : c.menuB, shipBtn = q ? q.y : c.menuY;
      if (teamBtn && !lastTarget) cycleTeam(cursor);
      lastTarget = !!teamBtn;
      if (shipBtn && !lastDrift) cycleShip(cursor);
      lastDrift = !!shipBtn;
      const pilotBtn = q ? q.x : c.menuX;
      if (pilotBtn && !lastPilotBtn) cyclePilot(cursor);                 // Xbox / Quest X: AI personality
      lastPilotBtn = !!pilotBtn;
      if (c.menuHelp && !lastHelp) setRhythm(!game.rhythm);             // Xbox Back
      lastHelp = !!c.menuHelp;
      const onBtn = q ? q.rs : c.menuSeat;
      if (onBtn && !lastSeat) toggleOn(cursor);                          // right stick click (Xbox and Quest): pilot on / off
      lastSeat = !!onBtn;
      // Launch: Quest trigger, or keyboard / mouse. On the Xbox pad A is a CLICK: on LAUNCH it launches, on a pilot card it changes that pilot's ship (or adds the pilot).
      const pressed = inVR ? false : c.keyLaunch;   // (Quest: A / right trigger click, like the Xbox A, or point and pull the trigger)
      if (!pressed && !c.menuA && sinceMenu > L.armDelay) armed = true; // buttons must be let go first (you were probably firing)
      if (armed && pressed) { loadThenLaunch(); return true; }
      if (armed && c.menuA && !lastA) {
        if (cursor === GO) { loadThenLaunch(); return true; }
        if (cursor === TITLE) { openTitle(); return true; }
        if (cursor === MIX) { openDeck(); return true; }
        if (lobby.slots[cursor] && lobby.slots[cursor].on) cycleShip(cursor); else toggleOn(cursor);
      }
      lastA = !!c.menuA;
      size(inVR);
      draw(Math.floor(sinceMenu * 2) % 2);
      return true;
    },
  };
}
