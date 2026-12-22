// ---------------------------------------------------------------------------
// launchScreen.js - the title / lobby screen, and the game's simple state.
//
//   ctx.game.state is 'title' (title screen, titleScreen.js), 'menu' (this screen showing, ship parked), 'run' (the campaign's screens) or 'playing'.
//   This is the SKIRMISH lobby: Esc or the TITLE MENU button goes back to the title screen.
//   The LOBBY (Smash-style): 10 pilot cards in two rows of five, you first and up to 9 AI. Each card has a ship (Talon or
//   Kestrel fighter, corvette, or a Lance / Bastion destroyer) and a team (4 teams), or switch free-for-all on and everyone fights alone. Presets fill the cards.
//   Then pick the lives (LIVES = everyone; big ships get a share of it; any card can be set on its own) and launch. When the match is over (see match.js) the screen
//   fades back in with the result.
//
//   Keyboard: Left / Right move between cards, C ship, K faction (or click the faction line on a card), T team, P AI personality (Ace / Hunter), O pilot on / off, 1-5 presets, G teams / free-for-all,
//             Up / Down (or + / -) lives for everyone, L (shift+L down) the selected card's own lives, R rhythm, M music track, N map. Click anything.
//   Map (src/maps.js): N key, Xbox Start, Quest left stick click, or click the MAP button. The world is rebuilt a moment after you stop changing it.
//   Xbox:     d-pad left / right cards then LAUNCH, A click (ship / launch), B team, Y ship, X AI personality, R stick click on / off, LB / RB presets, d-pad up / down lives (on a card: that card; on LAUNCH: everyone), Back rhythm, Start map.
//   Quest:    as the Xbox pad: either stick moves (cards, LAUNCH, lives), A or right trigger clicks, B team, Y ship, X AI personality,
//             right stick click on / off, grips presets, left stick click map. Or point the right controller and pull the trigger.
//   Launch: Enter / Space / F / Ctrl / mouse click, Xbox / Quest A on the LAUNCH button, or point at LAUNCH and pull the Quest trigger.
// The screen is a flat panel floating in front of your eyes (a child of the ship, drawn on top of everything).
// Emits: menuOpen, launch.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG, factionOf, baseClass } from '../config.js';
import { TRACKS } from '../rhythm/tracks.js';
import { MAPS, MAP_KEYS } from '../maps.js';
import { PERSONALITIES, personalityLabel } from '../enemies/brains.js';

const DEG = Math.PI / 180;
const W = 1280, H = 960;
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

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

  // --- The panel: a canvas texture on a plane, always drawn on top ---
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  panel.position.set(0, 0, -L.panelDistance);
  panel.renderOrder = 5000;
  panel.frustumCulled = false;
  ship.add(panel);

  // Size: a fixed visual angle in the headset; fitted to the window on a PC monitor.
  function size(inVR) {
    let w = L.panelWidthDeg * DEG;
    w = 2 * L.panelDistance * Math.tan(w / 2);
    if (!inVR) {
      const visH = 2 * L.panelDistance * Math.tan(camera.fov * DEG / 2);
      const visW = visH * camera.aspect;
      w = Math.min(visW * 0.88, (visH * 0.88) * (W / H));
    }
    panel.scale.set(w, w, 1); // geometry is 1 wide, H/W tall, so uniform scale keeps the shape
  }

  // --- Drawing ---
  const font = (px, weight = 'bold') => `${weight} ${px}px system-ui, "Segoe UI", Roboto, sans-serif`;
  function rrect(x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function text(s, x, y, px, color, align = 'center', weight = 'bold') {
    g.font = font(px, weight); g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y);
  }
  // Click targets (canvas pixels).
  const COLS = 5, CARD = { w: 232, h: 190 }, STEP = CARD.w + 10;   // two rows of five pilot cards
  const PW = Math.min(CARD.w, (W - 80 - (presetKeys.length - 1) * 8) / presetKeys.length);
  const presetRects = presetKeys.map((k, i) => ({ x: 40 + i * (PW + 8), y: 128, w: PW, h: 62 }));
  const cardRect = (i) => ({ x: 40 + (i % COLS) * STEP, y: 214 + Math.floor(i / COLS) * 205, w: CARD.w, h: CARD.h });
  const livesDown = { x: 150, y: 646, w: 56, h: 52 }, livesUp = { x: 285, y: 646, w: 56, h: 52 };
  const ffaRect = { x: 370, y: 640, w: 250, h: 64 };
  const rhythmRect = { x: 780, y: 640, w: 240, h: 64 };
  const trackRect = { x: 1030, y: 640, w: 210, h: 64 };
  const mapRect = { x: 40, y: 722, w: 330, h: 76 };   // beside the launch button
  const titleRect = { x: 910, y: 722, w: 330, h: 76 };   // back to the title screen
  const perfRect = { x: 630, y: 640, w: 140, h: 64 };   // FPS readout switch (src/perf.js), in the row above LAUNCH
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
  function draw(pulse) {
    const key = `${JSON.stringify(lobby)}|${cursor}|${preset}|${game.rhythm}|${game.track}|${ctx.perf && ctx.perf.on}|${game.map}|${game.lives}|${game.result && game.result.outcome}|${game.kills}|${game.best}|${Math.round(game.sortieTime)}|${pulse}|${ctx.run && ctx.run.hasSave()}`;
    if (key === drawnKey) return;
    drawnKey = key;
    g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(4,12,28,0.985)'); bg.addColorStop(1, 'rgba(2,6,16,0.985)');
    g.fillStyle = bg; rrect(8, 8, W - 16, H - 16, 28); g.fill();
    const R = game.result, rc = !R ? '#35e0ff' : R.outcome === 'win' ? '#5dff8a' : R.outcome === 'lose' ? '#ff5a4a' : '#ffd34a';
    g.strokeStyle = rc; g.lineWidth = 4; rrect(8, 8, W - 16, H - 16, 28); g.stroke();

    g.save(); g.shadowColor = '#35e0ff'; g.shadowBlur = 24;
    text('SKIRMISH', W / 2, 60, 76, '#e8f8ff');
    g.restore();
    if (R) {
      const head = R.outcome === 'win' ? 'VICTORY' : R.outcome === 'lose' ? 'DEFEATED' : 'DRAW';
      const m = Math.floor(game.sortieTime / 60), s2 = Math.floor(game.sortieTime % 60);
      text(`${head}  -  ${R.names ? 'last standing: ' + R.names : 'nobody left standing'}`, W / 2, 106, 28, rc);
      text(`Enemies downed ${game.kills}   |   Lives lost ${game.livesLost}   |   Match ${m}:${String(s2).padStart(2, '0')}   |   Best ${game.best}`, W / 2, 130 - 4 + 0, 20, '#bcd6ea', 'center', 'normal');
    } else text('build your match, then launch', W / 2, 108, 24, '#7fb6d6', 'center', 'normal');

    // presets
    presetKeys.forEach((k, i) => {
      const r = presetRects[i], on = k === preset;
      g.fillStyle = on ? 'rgba(53,224,255,0.32)' : 'rgba(53,224,255,0.07)'; rrect(r.x, r.y + 14, r.w, r.h - 14, 16); g.fill();
      g.strokeStyle = on ? '#35e0ff' : 'rgba(53,224,255,0.35)'; g.lineWidth = on ? 5 : 2; rrect(r.x, r.y + 14, r.w, r.h - 14, 16); g.stroke();
      if (r.w >= 200) text(`${LB.presets[k].label}  [${i + 1}]`, r.x + r.w / 2, r.y + 38, 21, on ? '#ffffff' : '#8fc4dc');
      else { text(LB.presets[k].label, r.x + r.w / 2, r.y + 32, 14, on ? '#ffffff' : '#8fc4dc'); text(`[${(i + 1) % 10}]`, r.x + r.w / 2, r.y + 50, 12, on ? '#cfeaff' : '#5f8aa0', 'center', 'normal'); }
    });

    // the pilot cards
    for (let i = 0; i < N; i++) {
      const c = cardRect(i), sl = lobby.slots[i], sel = i === cursor, you = i === 0;
      const ship2 = CONFIG.classes.list[sl.ship], corv = sl.ship === 'corvette' || !!ship2.capital;   // a big ship: scripted pilot
      const tcol = lobby.ffa ? '#9fb4c4' : hex(LB.teamColors[sl.team - 1]);
      g.fillStyle = sl.on ? 'rgba(20,50,80,0.75)' : 'rgba(10,20,34,0.7)'; rrect(c.x, c.y, c.w, c.h, 18); g.fill();
      g.strokeStyle = sel ? '#ffffff' : sl.on ? tcol : 'rgba(80,110,130,0.5)'; g.lineWidth = sel ? 6 : 3; rrect(c.x, c.y, c.w, c.h, 18); g.stroke();
      // header strip
      g.fillStyle = sl.on ? tcol : 'rgba(80,110,130,0.35)'; g.globalAlpha = 0.28; rrect(c.x + 4, c.y + 4, c.w - 8, 42, 14); g.fill(); g.globalAlpha = 1;
      text(you ? 'YOU' : sl.on ? `PILOT ${i + 1} (AI)` : `PILOT ${i + 1}  -  EMPTY`, c.x + 16, c.y + 26, 19, sl.on ? '#ffffff' : '#6f8da0', 'left');
      if (!you) text(sl.on ? 'ON' : 'OFF', c.x + c.w - 16, c.y + 26, 18, sl.on ? '#7dff6b' : '#7a8c98', 'right');
      if (sl.on) { const r = heartRect(i); text(`\u2665${livesFor(sl)}`, r.x + r.w / 2, c.y + 26, 19, sl.lives ? '#ffd24a' : '#ff8fa8'); }   // lives (gold = set by hand)
      if (sl.on) {
        // ship
        const fk = facOf(sl), FC = CONFIG.factions[fk], fr = factionRect(i);
        g.fillStyle = hex(FC.badge); g.globalAlpha = 0.16; rrect(fr.x, fr.y, fr.w, fr.h, 7); g.fill(); g.globalAlpha = 1;
        const shown = fk !== 'collective' && sl.ship !== 'lance' && sl.ship !== 'bastion' && (FC.names || {})[sl.ship] || ship2.label;   // a faction's corvette by its own class name (destroyers keep their names)
        text(`${FC.short}${(sl.ship === 'lance' || sl.ship === 'bastion') && FC.names[sl.ship] ? '  ' + FC.names[sl.ship] : ''}  [K]`, c.x + c.w / 2, fr.y + fr.h / 2 + 1, 12, hex(FC.badge));
        text(shown, c.x + c.w / 2, c.y + 88, shown.length > 8 ? 28 : 34, corv ? '#ffd9a0' : '#cfeaff');
        const blurb = ship2.card || { corvette: 'big, tough, 2 turrets', lance: 'destroyer, 4 turrets', bastion: 'broadside, 6 turrets', kestrel: 'light, agile, thin armour', bassdrop: 'heavy, bombs on the bar line' }[sl.ship] || 'fast fighter';
        if (you || corv) text(blurb + (you || !corv ? '' : '  |  scripted'), c.x + c.w / 2, c.y + 116, 16, '#7fb6d6', 'center', 'normal');
        else {   // AI personality (P / pad X / click here)
          const kind = sl.pilot === 'hunter' ? 1 : sl.pilot && sl.pilot.startsWith('net:') ? 2 : 0, r = pilotRect(i), [lab, blurb] = personalityLabel(sl.pilot);
          g.fillStyle = ['rgba(120,200,255,0.16)', 'rgba(255,120,60,0.22)', 'rgba(190,120,255,0.24)'][kind]; rrect(r.x, r.y, r.w, r.h, 9); g.fill();
          { g.font = font(13, 'normal'); const room = r.w - 78, full = `${lab}  -  ${blurb}`; let t = g.measureText(full).width <= room ? full : lab; while (t.length > 3 && g.measureText(t).width > room) t = t.slice(0, -2);
            text(t, r.x + 10, r.y + r.h / 2 + 1, 13, ['#9fdcff', '#ffb48a', '#d8b8ff'][kind], 'left', 'normal'); }
          { const lr = levelRect(i), lv = levelOf(sl); g.fillStyle = 'rgba(0,0,0,0.35)'; rrect(lr.x, lr.y, lr.w, lr.h, 7); g.fill(); text(`L${lv}`, lr.x + 12, lr.y + lr.h / 2 + 1, 12, lv === DL.default ? '#cfeaff' : '#ffd24a'); for (let k = 0; k < DL.levels.length; k++) { g.fillStyle = k < lv ? (lv === DL.default ? '#9fdcff' : '#ffd24a') : 'rgba(159,220,255,0.2)'; g.fillRect(lr.x + 24 + k * 7, lr.y + 8, 5, lr.h - 16); } }
        }
        // team chips (or FFA)
        if (lobby.ffa) text('FREE-FOR-ALL: fights alone', c.x + c.w / 2, c.y + c.h - 36, 16, '#9fb4c4', 'center', 'normal');
        else for (let t = 0; t < LB.teams; t++) {
          const r = chipRect(i, t), on = sl.team === t + 1;
          g.fillStyle = hex(LB.teamColors[t]); g.globalAlpha = on ? 1 : 0.22; rrect(r.x, r.y, r.w, r.h, 10); g.fill(); g.globalAlpha = 1;
          if (on) { g.strokeStyle = '#fff'; g.lineWidth = 4; rrect(r.x, r.y, r.w, r.h, 10); g.stroke(); }
          text(String(t + 1), r.x + r.w / 2, r.y + r.h / 2 + 1, 22, on ? '#fff' : '#cfe8ff');
        }
      } else text('press O or click to add', c.x + c.w / 2, c.y + 100, 17, '#6f8da0', 'center', 'normal');
    }

    // options row
    text('LIVES', 95, 660, 24, '#cfe8ff');
    text('all ships', 95, 686, 15, '#7fb6d6', 'center', 'normal');
    for (const [r, label] of [[livesDown, '-'], [livesUp, '+']]) {
      g.fillStyle = 'rgba(53,224,255,0.14)'; rrect(r.x, r.y, r.w, r.h, 14); g.fill();
      g.strokeStyle = '#35e0ff'; g.lineWidth = 3; rrect(r.x, r.y, r.w, r.h, 14); g.stroke();
      text(label, r.x + r.w / 2, r.y + r.h / 2 + 2, 40, '#ffffff');
    }
    text(String(game.lives), 245, 672, 46, '#ffffff');
    {
      const r = ffaRect, on = lobby.ffa;
      g.fillStyle = on ? 'rgba(255,176,64,0.24)' : 'rgba(53,224,255,0.10)'; rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = on ? '#ffb040' : '#35e0ff'; g.lineWidth = 4; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      text(on ? 'FREE-FOR-ALL' : 'TEAMS', r.x + r.w / 2, r.y + 26, 30, '#ffffff');
      text('G key  |  click', r.x + r.w / 2, r.y + 50, 16, on ? '#ffd9a0' : '#9fe8ff', 'center', 'normal');
    }
    {
      const r = rhythmRect, on = game.rhythm;
      g.fillStyle = on ? 'rgba(255,92,240,0.28)' : 'rgba(53,224,255,0.07)'; rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = on ? '#ff5cf0' : 'rgba(53,224,255,0.35)'; g.lineWidth = on ? 5 : 2; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      text(`RHYTHM: ${on ? 'ON' : 'OFF'}`, r.x + r.w / 2, r.y + 24, 28, on ? '#ffffff' : '#8fc4dc');
      text('R  |  Back  |  point', r.x + r.w / 2, r.y + 49, 16, on ? '#ffc8f8' : '#5f8aa0', 'center', 'normal');
    }
    {
      const r = trackRect, on = game.rhythm, tr = game.track === 'shuffle' ? null : TRACKS[game.track];
      g.fillStyle = on ? 'rgba(255,92,240,0.16)' : 'rgba(53,224,255,0.05)'; rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = on ? 'rgba(255,92,240,0.7)' : 'rgba(53,224,255,0.25)'; g.lineWidth = 2; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      const label = tr ? tr.name.toUpperCase() : 'SHUFFLE';
      text(label, r.x + r.w / 2, r.y + 24, label.length > 16 ? 15 : 20, on ? '#ffffff' : '#6f9ab0');
      text(`${tr ? tr.bpm + ' BPM  |  ' : 'music  |  '}M key  |  click`, r.x + r.w / 2, r.y + 49, 15, on ? '#ffc8f8' : '#5f8aa0', 'center', 'normal');
    }

    {
      const r = mapRect, m = MAPS[game.map];
      g.fillStyle = 'rgba(120,255,200,0.12)'; rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = '#78ffc8'; g.lineWidth = 4; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      text(`MAP: ${m.label}`, r.x + r.w / 2, r.y + 28, 27, '#ffffff');
      text(`${m.blurb}  |  N  |  Start`, r.x + r.w / 2, r.y + 57, 15, '#a8f0d4', 'center', 'normal');
    }

    {
      const r = titleRect, on = cursor === N + 1;
      g.fillStyle = on ? 'rgba(255,92,240,0.30)' : 'rgba(255,92,240,0.12)'; rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = on ? '#ffffff' : '#ff5cf0'; g.lineWidth = on ? 6 : 4; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      text('TITLE MENU', r.x + r.w / 2, r.y + 28, 27, '#ffffff');
      text('campaign, tutorial, sound  |  Esc', r.x + r.w / 2, r.y + 57, 15, '#ffc8f8', 'center', 'normal');
    }

    {
      const r = perfRect, on = !!(ctx.perf && ctx.perf.on);
      g.fillStyle = on ? 'rgba(157,255,176,0.2)' : 'rgba(53,224,255,0.06)'; rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = on ? '#9dffb0' : 'rgba(53,224,255,0.35)'; g.lineWidth = on ? 4 : 2; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      text(`FPS: ${on ? 'ON' : 'OFF'}`, r.x + r.w / 2, r.y + 26, 26, on ? '#ffffff' : '#8fc4dc');
      text('Y  |  L-click', r.x + r.w / 2, r.y + 50, 15, on ? '#c8ffd4' : '#5f8aa0', 'center', 'normal');
    }
    // launch button
    const bx = W / 2 - 250, by = 722, bw = 500, bh = 76;
    g.fillStyle = pulse ? 'rgba(53,224,255,0.30)' : 'rgba(53,224,255,0.16)';
    rrect(bx, by, bw, bh, 20); g.fill();
    g.strokeStyle = cursor === N ? '#ffffff' : '#35e0ff'; g.lineWidth = pulse || cursor === N ? 6 : 3; rrect(bx, by, bw, bh, 20); g.stroke();
    text(R ? 'LAUNCH AGAIN' : 'LAUNCH', W / 2, by + bh / 2 + 2, 52, '#ffffff');
    text('Arrows move  |  C ship  |  K faction  |  T team  |  P pilot  |  V AI level  |  L lives  |  O on / off  |  1-9 presets  |  N map  |  Y fps   -   Launch: Enter / Space  |  pad: LAUNCH + A', W / 2, 818, 15, '#9fd8ee', 'center', 'normal');

    // controls summary
    const cols = [
      ['KEYBOARD', ['W / S throttle    Arrows steer', 'Q / E roll    F or Ctrl fire    Space boost', 'I K J L thrusters    V drift    T target', 'Big ships: 1-7 or Tab = seats    Esc = pause']],
      ['XBOX PAD', ['R stick steer    L stick throttle / roll', 'RT fire    A boost / CLICK    B drift / TEAM    Y target / SHIP', 'D-pad thrusters    LB / RB roll', 'Big ships: R stick click = next seat    Start = pause']],
      ['QUEST', ['R stick steer    L stick throttle / roll', 'RT fire    LT boost    A target    B drift', 'Y / X slide up / down    grips slide left / right', 'Clicks: R pause, L weapon (hold = seat), both recentre']],
    ];
    const cw = (W - 80) / 3, top = 840;
    cols.forEach(([head, lines], i) => {
      const cx = 40 + cw * i;
      g.fillStyle = 'rgba(53,224,255,0.07)'; rrect(cx + 8, top, cw - 16, 100, 14); g.fill();
      text(head, cx + cw / 2, top + 18, 18, '#35e0ff');
      lines.forEach((ln, j) => text(ln, cx + 20, top + 40 + j * 19, 14, '#d6ecfa', 'left', 'normal'));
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
    game.state = missionOver ? 'run' : skipTitle || (result && !lesson) ? 'menu' : 'title';
    if (lesson) result = null;
    lesson = false;
    game.result = missionOver ? null : result;
    if (result && !missionOver) game.best = Math.max(game.best, game.kills);
    sinceMenu = 0; armed = false; drawnKey = '';
    lastMapBtn = true;   // (Esc / Start may still be held from the pause menu)
    panel.visible = game.state === 'menu';
    if (missionOver) {
      ctx.run.noteHull();                         // (the hull share, read while your ship's own numbers still apply)
      if (!result && ctx.match && ctx.match.over) result = ctx.match.result;   // you quit during the fade-out: the mission was already decided
    }
    if (ctx.items) ctx.items.restore();           // (campaign upgrades come off first: they were applied last)
    if (ctx.classes) ctx.classes.restore();       // (before Rhythm mode puts its pacing back: they stack)
    if (ctx.rhythm) ctx.rhythm.stop();
    if (ctx.objective) ctx.objective.end();      // (a campaign mission's script: rings, ore, waves)
    if (ctx.match) ctx.match.endOnPlayerOut = false;
    ctx.entities.emit('menuOpen', {});
    if (missionOver) ctx.run.endMission(result);   // (run/run.js, then run/runScreen.js shows the results)
  }
  // spec = a campaign mission (run/missions.js): its own lobby, map and rules, flown in Rhythm mode. No spec = the lobby as set up.
  function launch(spec) {
    audio.start(); // a click / key press is the browser's cue that sound is allowed
    const lb = spec ? spec.lobby : lobby, map = spec ? spec.map : game.map, rhythmOn = spec ? true : game.rhythm;
    if (ctx.setMap) ctx.setMap(map); mapTimer = 0;   // (a map change still waiting to be built)
    game.state = 'playing';
    lesson = !!(spec && spec.kind === 'tutorial');
    game.kills = 0; game.sortieTime = 0; game.result = null; game.livesLost = 0;
    panel.visible = false;
    onLaunch();                                   // main.js: put the ship back at the start
    ctx.applyLobby({ ...lb, slots: lb.slots.map((sl) => ({ ...sl, lives: livesFor(sl) })) });                        // switch on the pilots the lobby asks for (ships, teams, colours)
    ctx.player.respawn();                         // full shields + hull
    match.endOnPlayerOut = !!(spec && spec.endOnPlayerOut);
    match.start(game.lives);                      // everyone gets their lives; the AI ships appear (via matchStart)
    ctx.rhythm.begin(rhythmOn, spec && Number.isInteger(spec.track) ? spec.track : game.track);   // (a campaign sector has its own track)                // rhythm mode: start the music and the beat clock (or leave it off)
    ctx.classes.apply(lb.slots[0].ship, lb.slots[0].faction);   // your ship's class numbers go on top of the pacing (faction: the big ships' paint)
    if (spec && spec.items && ctx.items) ctx.items.apply(spec.items);   // a run: the upgrades you bought go on top of the class numbers (before the hull share is set)
    if (spec && spec.hullFrac !== undefined) { const d = ctx.player.defenses; d.hull = Math.max(1, Math.min(d.maxHull, d.maxHull * spec.hullFrac)); }   // a run: damage carries over
    if (ctx.objective) ctx.objective.begin(spec && (spec.script || spec.roles) ? spec : null);   // a mission with its own goal (run/objectives.js)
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
  function setPreset(i) { const k = presetKeys[(i + presetKeys.length) % presetKeys.length]; lobby = fromPreset(k); preset = k; cursor = Math.min(cursor, N - 1); store('vrstar.lobby', JSON.stringify(lobby)); game.ship = lobby.slots[0].ship; tick(); }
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
  const moveCursor = (d) => { cursor = (cursor + d + N + 2) % (N + 2); tick(); };   // + the TITLE MENU button after LAUNCH   // the pilot cards, then the LAUNCH button (cursor === N)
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
    if (!p) { launch(); return; }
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
    else if (inR(rhythmRect, p)) setRhythm(!game.rhythm);
    else if (inR(trackRect, p)) cycleTrack();
    else if (p.y > 700) launch();   // the launch button area (or below it)
  }
  // The Quest pointer resting on a pilot card (or the launch button) moves the highlight there.
  function hoverAt(p) {
    let c = -1;
    for (let i = 0; i < N; i++) if (inR(cardRect(i), p)) c = i;
    if (c < 0 && inR(titleRect, p)) c = N + 1;
    else if (c < 0 && p.y > 722) c = N;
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
      if (game.state === 'title' || game.state === 'patchbay') { panel.visible = false; return false; }   // (titleScreen.js, run/patchbay.js)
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
      const teamBtn = q ? q.b : c.driftToggle, shipBtn = q ? q.y : c.targetNext;
      if (teamBtn && !lastTarget) cycleTeam(cursor);
      lastTarget = !!teamBtn;
      if (shipBtn && !lastDrift) cycleShip(cursor);
      lastDrift = !!shipBtn;
      const pilotBtn = q ? q.x : (!inVR && c.fire);
      if (pilotBtn && !lastPilotBtn) cyclePilot(cursor);                 // Xbox / Quest X: AI personality
      lastPilotBtn = !!pilotBtn;
      if (c.helpToggle && !lastHelp) setRhythm(!game.rhythm);             // Xbox Back
      lastHelp = !!c.helpToggle;
      const onBtn = q ? q.rs : c.seatCycle;
      if (onBtn && !lastSeat) toggleOn(cursor);                          // right stick click (Xbox and Quest): pilot on / off
      lastSeat = !!onBtn;
      // Launch: Quest trigger, or keyboard / mouse. On the Xbox pad A is a CLICK: on LAUNCH it launches, on a pilot card it changes that pilot's ship (or adds the pilot).
      const pressed = inVR ? false : c.keyLaunch;   // (Quest: A / right trigger click, like the Xbox A, or point and pull the trigger)
      if (!pressed && !c.menuA && sinceMenu > L.armDelay) armed = true; // buttons must be let go first (you were probably firing)
      if (armed && pressed) { launch(); return false; }
      if (armed && c.menuA && !lastA) {
        if (cursor === N) { launch(); return false; }
        if (cursor === N + 1) { openTitle(); return true; }
        if (lobby.slots[cursor] && lobby.slots[cursor].on) cycleShip(cursor); else toggleOn(cursor);
      }
      lastA = !!c.menuA;
      size(inVR);
      draw(Math.floor(sinceMenu * 2) % 2);
      return true;
    },
  };
}
