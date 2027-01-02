// ---------------------------------------------------------------------------
// runScreen.js - the run's screens: the sector map and the mission results (a flat panel in front of your eyes, like the lobby).
//
//   ctx.game.state is 'run' while these are showing (the lobby panel hides itself, see launchScreen.js).
//   SECTOR MAP  nodes left to right (patrol / skirmish / elite / boss). The glowing ones are your next choices.
//   COVER       the chosen mission as the cover of a comic (run/missionCover.js): launch it, look in at the hangar first, or go back to the map.
//   RESULTS     after a mission: credits earned, hull, then the reward pick, then back to the map - or the end of the run.
//   REWARD      pick 1 of 3 upgrades (or skip for credits).   TRADER  spend credits on upgrades and a hull repair.
//   REPAIR DOCK a free hull repair, or overhaul one upgrade you own to the next level.
//   HANGAR      every ship on your side: picture, stats, orders, and which one you fly (run/hangar.js); UPGRADES = ship overview.
//   SWAP        a new ship with no place in your fleet (bought, or a boss's free one): pick the ship of yours that goes.
//   FIT         you own more than one ship: pick the one that gets the upgrade.
//   CAMP        the end of a sector: carry on, or retire and store one ship for later runs (run/vault.js).
//   MUSTER      the start of a run, if there are ships in storage: choose which of them come along.
//   CONTACT     (phase 6) a faction contact: do a job for the Authority or the Syndicate (standing + fighters on loan).
//
//   INVITE      (I, or its button) a code for another player to join as your wingman (src/net/campaign.js). While they are here, run/runScreen's picture goes to them too.
//
//   MIXING DECK the difficulty faders (ui/mixingDeck.js): X, pad / Quest Y, or its button on the map.
//
//   Keyboard: arrows / Tab choose a node, Enter / Space fly it, Esc back to the lobby (the run stays saved). Click works too.
//   Xbox:     d-pad / left stick choose, A fly it / continue, Start or B back to the lobby.
//   Quest:    stick choose, A or trigger fly it, B back; or point the right controller and pull the trigger.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { MAPS } from '../maps.js';
import { nodeById } from './map.js';
import { volumeText } from './volume.js';
import { difficultyFor, dangerFor, missionDef, factionShip, factionText, bossStandingText, bossHelpText } from './missions.js';
import { STORY, storyLines, storyCard, factionColour, lineVoice } from './story.js';
import { ITEMS, ITEM_IDS, CAT_COL, CARD_COL, levelName, creditMult, maxLevel } from './items.js';
import { RELICS } from './relics.js';
import { createCarrierPage, haulMark, extraCard } from './carrierPage.js';
import { EXTRAS, PARTS, PART_IDS, maxExtra, partOf } from './carrierBuild.js';
import { shipLabel } from './fleet.js';
import { unlockName } from './patchbay.js';
import { createHangar } from './hangar.js';
import { createStoryPage } from './storyPage.js';
import { createMissionCover, coverCast, COVER_BLURB } from './missionCover.js';
import { INK, LETTERS, SPEECH, fontsReady } from '../ui/comic.js';
import { hangOutside, placeOutside, menuCanvas } from '../ui/menuPanel.js';
import { createComicMenu } from '../ui/comicMenu.js';

const DEG = Math.PI / 180;
const W = 1280, H = 960;
const KIND_COL = { crossfire: '#ffb02a', signal: '#ff8af0', evDerelict: '#ff8af0', evFavour: '#ff8af0', evSound: '#ff8af0', crate: '#e0a04a', trench: '#5ad8ff', hardpoints: '#b98cff', dive: '#ff9a3a', ambush: '#ff6a4a', aceduel: '#ffb13a', holdline: '#7dff9a', strike: '#ff8a3a', asteroidrun: '#c7a27a', timetrial: '#ff5cf0', mining: '#ffd34a', patrol: '#35e0ff', skirmish: '#6aa8ff', bomber: '#ff7ab8', elite: '#ff9a3a', boss: '#ff4ad8', trader: '#ffe27a', repair: '#7dff6b', contact: '#b59bff', escort: '#7dd8ff', raid: '#ffcf4a', salvage: '#d8b36a', rescue: '#9dff6a', distress: '#ff8a8a', sosPilot: '#ff8a8a', sosShip: '#ff8a8a', sosTrap: '#ff8a8a' };
const KIND_MARK = { crossfire: '\u2694', trench: '\u25CE', hardpoints: '\u25C6', dive: '\u25BC', ambush: 'A', aceduel: 'D', holdline: 'H', strike: 'X', asteroidrun: 'R', timetrial: 'T', mining: 'M', patrol: 'P', skirmish: 'S', bomber: 'B', elite: '!', boss: '\u2605', trader: '$', repair: '+', contact: 'F', escort: 'E', raid: 'C', salvage: 'V', rescue: 'L', distress: '?', sosPilot: '?', sosShip: '?', sosTrap: '?', signal: '?', evDerelict: '?', evFavour: '?', crate: '' };

export function createRunScreen({ ship, camera, element, ctx, audio, run, launchScreen }) {
  const L = CONFIG.launch, R = CONFIG.run;
  const game = ctx.game;
  const canvas = menuCanvas(W, H);
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  panel.renderOrder = 5000; panel.frustumCulled = false; panel.visible = false;
  ship.add(panel); hangOutside(panel);

  let ask = null, taking = [];   // a follow-up question on the card screens; the stored ships picked for a new run
  let hint = null;   // the HANGAR reminder over the map: { sel: 0 = open the hangar, 1 = later }. Once a run, the first time you have more ships than places
  let mode = 'map', sel = 0, sinceShow = 0, armed = false, confirmAbandon = false, drawnKey = '', drawn = 0;
  let lastNav = 0, lastNavY = 0, lastA = true, lastBack = true, lastB = true, lastShip = true, lastMix = true;
  const tick = () => audio.select();

  const size = (inVR) => placeOutside(panel, { H, W, camera, inVR });
  const S = createComicMenu(g, W, H), { rrect, text } = S;   // (the comic look: ui/comicMenu.js)
  const plainSpeed = CONFIG.flight.maxSpeed;   // (as built: Rhythm mode and your class change it while you fly)
  const inR = (r, p) => p && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  const button = (r, label, color, on) => S.button(r, label, { on, tint: color });

  // --- Layout (canvas pixels) ---
  const launchBtn = { x: 744, y: 820, w: 276, h: 76 };
  const lobbyBtn = { x: 40, y: 820, w: 150, h: 76 };
  const abandonBtn = { x: 1032, y: 820, w: 208, h: 76 };
  const shipBtn = { x: 202, y: 820, w: 150, h: 76 };   // the HANGAR
  const inviteBtn = { x: 552, y: 820, w: 180, h: 76 };   // another player
  const mixBtn = { x: 364, y: 820, w: 176, h: 76 };   // the mixing deck (difficulty)
  const backBtn = { x: 490, y: 850, w: 300, h: 70 };
  const contBtn = { x: 390, y: 800, w: 500, h: 84 };
  const newBtn = { x: 330, y: 800, w: 300, h: 84 };
  const lobbyBtn2 = { x: 650, y: 800, w: 300, h: 84 };
  const sector = () => run.sectorDef;
  // The Fat Cat's crate, while you carry it (run/events.js): it can be chosen on the map like a stop, to open it
  const CRATE = { id: 'crate', kind: 'crate', next: [] };
  const DOCK = { id: 'dock', kind: 'loopstation', next: [] };   // (your own carrier, while you build one: its page)
  const stops = () => [...run.available(), ...(run.data && run.data.crate ? [CRATE] : []), ...(run.data && run.data.carrier ? [DOCK] : [])];
  const nodePos = (n) => {
    if (n === CRATE) return { x: 78, y: 590 };
    if (n === DOCK) return { x: W - 84, y: 590 };
    const rows = run.data.sector.rows.length, dx = (W - 2 * 170) / (rows - 1);
    return { x: 170 + n.row * dx, y: 300 + n.col * 130 };
  };
  const nodeAt = (p) => {
    if (run.data.crate) { const q = nodePos(CRATE); if (Math.abs(p.x - q.x) <= 44 && Math.abs(p.y - q.y) <= 44) return CRATE; }
    if (run.data.carrier) { const q = nodePos(DOCK); if (Math.abs(p.x - q.x) <= 48 && Math.abs(p.y - q.y) <= 48) return DOCK; }
    for (const row of run.data.sector.rows) for (const n of row) { const q = nodePos(n), r = n.kind === 'boss' ? 62 : 48; if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= r * r) return n; }
    return null;
  };

  const info = (kind) => missionDef(kind, sector()) || R.nodes[kind];
  const combat = (kind) => !!R.missions[kind];
  const owner = () => sector().faction || null;
  // "2 TALON (ACE), 1 KESTREL (HUNTER)": who you fight; big ships are scripted and have no level
  const bigShip = (k) => k === 'corvette' || !!(CONFIG.classes.list[k] || {}).capital;
  function foeText(kind) {
    const M = missionDef(kind, sector()), names = {};
    if (M.info) return factionText(M.info, owner());
    for (const [s0, pilot] of M.foes) {
      const fs = factionShip(s0, owner()), s = fs.ship, FN = fs.faction && CONFIG.factions[fs.faction];
      const lbl = FN && FN.names[s] ? FN.names[s] : CONFIG.classes.list[s].label;
      const k = bigShip(s) ? `${lbl} (scripted)` : pilot === 'ace' ? lbl : `${lbl} (${String(pilot).toUpperCase()})`; names[k] = (names[k] || 0) + 1;
    }
    return Object.entries(names).map(([k, n]) => `${n} ${k}`).join(' + ');
  }
  const aboutYou = (M) => M.neutral || /^you(r)? /.test(M.info || '');   // (the line starts with you, or with the ship you guard: no 'against you' in front)
  const hasLevel = (kind) => missionDef(kind, sector()).foes.some(([s]) => !bigShip(s));
  const levelCol = (lv) => ['#7dff9a', '#bfe86a', '#ffd34a', '#ff9a3a', '#ff5a4a'][Math.min(4, lv - 1)];
  function pips(x, y, lv, alpha) {   // five small bars, lit up to the mission's danger
    const n = CONFIG.difficulty.danger.length;
    g.globalAlpha = alpha; g.fillStyle = INK; g.fillRect(x - n * 5 - 4, y - 4, n * 10 + 6, 20);
    for (let k = 0; k < n; k++) { g.fillStyle = k < lv ? levelCol(lv) : 'rgba(159,220,255,0.2)'; g.fillRect(x - n * 5 + k * 10, y, 8, 12); }
    g.globalAlpha = 1;
  }

  // --- Fleet (phase 6) ---
  function fleetLine() {
    const d = run.data, sq = run.squad().length + 1, rest = run.reserves().length + d.loans.length + d.patch.length + 1 - sq;
    const parts = [`FLEET ${R.fleet.slots.map((s) => `${run.shipsInSlot(s).length}/${s.max}`).join(' + ')}: ${shipLabel(d.ship)}`, `SQUAD ${sq}/${R.fleet.squad}${rest ? `, ${rest} in reserve` : ''}`];
    if (d.patch.length) parts.push(`PATCH ${d.patch.map((w) => w.name + (w.away ? ' (away)' : '')).join(', ')}`);
    if (d.loans.length) parts.push(`LOAN ${d.loans.length} (${d.loans[0].left} mission${d.loans[0].left === 1 ? '' : 's'})`);
    parts.push(run.hasTeleporter() ? 'TELEPORTER' : 'no teleporter: eject or the run ends');
    return parts.join('   |   ');
  }
  function joinText(n) {
    if (!combat(n.kind)) return '';
    const ex = run.fleetExtras(), two = run.together(n.kind);
    if (!ex.length) return '';
    if (missionDef(n.kind, sector()).solo && !two) return `solo mission: your wingmen and other ships sit this one out${run.hasTeleporter() && run.reserves().length ? ' (nobody to teleport into)' : ''}`;
    const sp = run.specFor(n.kind, n.row, run.people.acesFor(n)), j = sp.joined.length, b = sp.benched.length;
    return `with you: ${sp.joined.map((e) => (two && e.tag === run.tagOf(run.mate()) ? `PLAYER 2 in ${e.name}` : e.name)).join(', ')}${b ? `   (${b} sit${b === 1 ? 's' : ''} out: no room)` : ''}${sp.squadPay ? `   |   for your squad: ${[sp.moreFoes ? `+${sp.moreFoes} enem${sp.moreFoes === 1 ? 'y' : 'ies'}` : '', sp.tougher ? 'a tougher boss' : ''].filter(Boolean).join(' and ')}, +${sp.squadPay} credits` : ''}`;
  }

  function drawMap(pulse) {
    const d = run.data, sec = sector(), av = stops();
    S.heading(sec.name, 44, 50, 64, 'left', 720); S.heading(`${d.money} CREDITS`, W - 44, 50, 46, 'right', 400, 'white');
    S.panel(24, 88, W - 48, 720, sec.faction && CONFIG.factions[sec.faction] ? factionColour(sec.faction) : '#35e0ff');
    button(shipBtn, 'HANGAR', '#b59bff', false, 30);
    const FN = sec.faction && CONFIG.factions[sec.faction];
    text(`SECTOR ${d.sectorIdx + 1} of ${R.sectors.length}${FN ? `  -  ${FN.short} SPACE` : ''}   -   mission ${d.stats.missions + 1}${run.volume > R.volume.base ? `   -   VOLUME ${run.volume}` : ''}`, 42, 108, 22, FN ? factionColour(sec.faction) : '#7fb6d6', 'left', 'normal');
    const sd = d.standing || {}, sgn = (v) => (v > 0 ? '+' : '') + (Math.round(v * 2) / 2);
    text(`STANDING   AUTHORITY ${sgn(sd.authority || 0)}   SYNDICATE ${sgn(sd.syndicate || 0)}`, W - 40, 140, 18, '#bcd6ea', 'right', 'normal');
    text(fleetLine(), 42, 140, 18, '#b59bff', 'left', 'normal', W - 82 - g.measureText(`STANDING   AUTHORITY ${sgn(sd.authority || 0)}   SYNDICATE ${sgn(sd.syndicate || 0)}`).width - 24);   // (squeezed to end before the standing)
    // credits and hull
    g.fillStyle = 'rgba(255,255,255,0.12)'; rrect(W - 340, 96, 300, 22, 10); g.fill();
    const hc = d.hullFrac > 0.6 ? '#7dff6b' : d.hullFrac > 0.3 ? '#ffd34a' : '#ff5a4a';
    g.fillStyle = hc; rrect(W - 340, 96, Math.max(10, 300 * d.hullFrac), 22, 10); g.fill();
    text(`HULL ${Math.round(d.hullFrac * 100)}%`, W - 350, 108, 18, '#cfe8ff', 'right');
    // the upgrades you carry
    let tx = 40, ty = 172;
    const owned = Object.entries(d.items || {}).filter(([id]) => ITEMS[id]);   // (those of the ship you fly)
    const found = run.relics();
    if (!owned.length && !found.length) text(run.reserves().length ? 'no upgrades on the ship you fly (see the HANGAR for the others)' : 'no upgrades yet: win a mission and pick one', 42, 172, 18, '#5f8aa0', 'left', 'normal');
    for (const [label, col] of [...found.map((id) => [`RELIC: ${RELICS[id].name}`, '#ffffff']), ...owned.map(([id, l]) => [`${ITEMS[id].name} ${levelName(l)}`, CAT_COL[ITEMS[id].cat]])]) {
      g.font = `bold 16px ${SPEECH}`;
      const w = g.measureText(label).width + 22;
      if (tx + w > W - 40) { tx = 40; ty += 32; }
      g.fillStyle = 'rgba(255,255,255,0.07)'; rrect(tx, ty - 13, w, 26, 13); g.fill();
      g.strokeStyle = col; g.lineWidth = 2; rrect(tx, ty - 13, w, 26, 13); g.stroke();
      text(label, tx + 11, ty + 1, 16, '#e8f8ff', 'left');
      tx += w + 8;
    }
    // edges
    g.lineWidth = 5;
    for (const row of d.sector.rows) for (const n of row) for (const id of n.next) {
      const a = nodePos(n), b = nodePos(nodeById(d.sector, id));
      const live = av.includes(nodeById(d.sector, id)) && n.id === d.current;
      g.strokeStyle = n.done ? 'rgba(125,255,107,0.55)' : live ? 'rgba(255,255,255,0.7)' : 'rgba(120,160,190,0.30)';
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    if (!d.current) for (const n of d.sector.rows[0]) {   // the way in
      const q = nodePos(n); g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 4; g.beginPath(); g.moveTo(70, 470); g.lineTo(q.x, q.y); g.stroke();
    }
    text('START', 70, 500, 20, '#9fd8ee');
    // nodes
    for (const row of d.sector.rows) for (const n of row) {
      const q = nodePos(n), isAv = av.includes(n), isSel = isAv && av[sel] === n, r = n.kind === 'boss' ? 62 : 46, col = KIND_COL[n.kind];
      g.globalAlpha = n.done ? 0.5 : isAv ? 1 : 0.38;
      g.fillStyle = n.done ? '#7a8c98' : col; g.beginPath(); g.arc(q.x, q.y, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = INK; g.lineWidth = 7; g.stroke();
      if (isAv) { g.strokeStyle = isSel ? '#ffffff' : col; g.lineWidth = isSel ? 9 : 3 + pulse * 2; g.beginPath(); g.arc(q.x, q.y, r + (isSel ? 9 : 8), 0, Math.PI * 2); g.stroke(); }
      g.font = `${n.kind === 'boss' ? 66 : 50}px ${LETTERS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK; g.fillText(n.done ? '\u2713' : KIND_MARK[n.kind], q.x, q.y - (combat(n.kind) ? 7 : 0));
      g.globalAlpha = 1;
      text(info(n.kind).label, q.x, q.y + r + 22, 17, isAv ? '#e8f8ff' : '#6f8da0', 'center', 'normal');
      if (combat(n.kind)) { pips(q.x, q.y + r - 22, dangerFor(n.kind, n.row, sector()), n.done ? 0.4 : isAv ? 1 : 0.5); }
    }
    for (const row of d.sector.rows) for (const n of row) if (!n.done && run.haulOf(n)) { const q = nodePos(n); g.globalAlpha = av.includes(n) ? 1 : 0.7; haulMark(g, q.x + 36, q.y - 36, 15); g.globalAlpha = 1; }
    if (d.carrier) {
      const q = nodePos(DOCK), on = av[sel] === DOCK, have = d.carrier.parts.length;
      haulMark(g, q.x, q.y, 34); if (on) { g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.beginPath(); g.arc(q.x, q.y, 46, 0, 7); g.stroke(); }
      text(`CARRIER ${have}/${PART_IDS.length}`, q.x, q.y + 54, 17, '#9fe8ff', 'center', 'normal');
    }
    if (d.crate) {
      const q = nodePos(CRATE), on = av[sel] === CRATE;
      g.fillStyle = KIND_COL.crate; g.fillRect(q.x - 30, q.y - 26, 60, 52); g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(q.x - 30, q.y - 26, 60, 52);
      g.lineWidth = 4; g.beginPath(); g.moveTo(q.x - 30, q.y - 8); g.lineTo(q.x + 30, q.y - 8); g.stroke();
      if (on) { g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.strokeRect(q.x - 38, q.y - 34, 76, 68); }
      text('CRATE', q.x, q.y + 48, 17, '#ffd9a0', 'center', 'normal');
    }
    // the chosen mission
    const n = av[sel];
    g.fillStyle = '#2a1d52'; g.fillRect(40, 668, W - 80, 126); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(40, 668, W - 80, 126);
    if (n && combat(n.kind)) {
      const M = missionDef(n.kind, sector()), col = KIND_COL[n.kind];
      const lw = S.title(M.label, 70, 694, 40, col); text(`at  ${MAPS[run.placeOf(n)].label}`, 70 + lw + 22, 696, 22, '#ffd9a0', 'left');
      const aces = run.people.acesFor(n); if (aces.length) { const pw = g.measureText(`at  ${MAPS[run.placeOf(n)].label}`).width; text(`${aces.map((a) => a.name).join(', ')} ${aces.length > 1 ? 'ARE' : 'IS'} THERE`, 70 + lw + 22 + pw + 24, 696, 20, '#ff9a3a', 'left', 'bold', W - 360 - (70 + lw + pw + 46)); }
      text(`${factionText(M.blurb, owner())}`, 70, 725, 20, '#d6ecfa', 'left', 'normal');
      const bossNote = M.boss ? bossStandingText(sector(), run.data.standing) || bossHelpText(sector(), run.data.sectorIdx, run.data.standing) : ''; if (bossNote) text(bossNote, W - 70, 694 - 20, 18, '#7dff9a', 'right', 'normal');
      text(`${M.foes.length && !aboutYou(M) ? 'Enemy: ' : ''}${foeText(n.kind)}${M.allies.length && !M.info ? `    |    Allies: ${M.allies.length}` : ''}`, 70, 752, 20, '#9fd8ee', 'left', 'normal', 660);
      const jn = [run.events.hunted(n.kind) ? 'THE CRATE: 2 Authority hunters will jump in' : '', joinText(n)].filter(Boolean).join('   |   ');
      if (jn) text(jn, W - 70, 652, 18, '#b59bff', 'right', 'normal', W - 140);
      const dg = dangerFor(n.kind, n.row, sector()), DN = CONFIG.difficulty.danger;
      text(`DANGER ${dg} of ${DN.length}  ${DN[dg - 1]}`, 70, 779, 22, levelCol(dg), 'left');
      if (hasLevel(n.kind)) { const lv = ctx.difficulty.clamp(difficultyFor(n.kind, n.row, sector()) + ctx.mix.value('campaign', 'skill')); text(`enemy pilots: ${['', 'ROOKIE', 'REGULAR', 'VETERAN', 'EXPERT', 'ACE'][lv] || ''}`, 340, 779, 20, '#9fd8ee', 'left', 'normal'); }
      text(`Win bonus  ${M.bonus}`, W - 70, 702, 30, '#ffe27a', 'right');
      text(M.script && M.script.type === 'rings' ? '+ ' + medalPay(M.script) : M.script && M.script.type === 'mine' ? '+ credits for ore' : '+ credits for every hit, more ON the beat', W - 70, 740, 20, '#ffe9a0', 'right', 'normal');
      const prize = R.relics.from.includes(n.kind) && run.relicsLeft() > 0;
      const haul = run.haulOf(n);
      if (haul) text(`WIN = ${prize ? 'A RELIC, and ' : ''}an upgrade, or ${EXTRAS[haul].name} for the carrier`, W - 70, 772, 21, '#9fe8ff', 'right', 'bold');
      else text(prize ? 'WIN = PICK A RELIC, and an upgrade' : 'hull damage carries over  |  win = pick an upgrade', W - 70, 772, prize ? 22 : 20, prize ? '#ffe93b' : '#ffb0a0', 'right', prize ? 'bold' : 'normal');
    } else if (n === CRATE) {
      const c = d.crate, k = c.left;
      S.title('THE SEALED CRATE', 70, 702, 42, KIND_COL.crate);
      text(`${k} more fight${k === 1 ? '' : 's'} to deliver it: ${c.pay} credits, and the Fat Cat will like you more. Authority hunters join each of them.`, 70, 740, 22, '#d6ecfa', 'left', 'normal', W - 140);
      text('Solo missions and bosses do not count. It hums. You could open it...', 70, 772, 20, '#9fd8ee', 'left', 'normal');
    } else if (n === DOCK) {
      const c = run.carrier(), miss = PART_IDS.filter((p) => !c.parts.includes(p)).map((p) => PARTS[p].name.toLowerCase());
      S.title('THE LOOP STATION', 70, 702, 42, '#35e0ff');
      text(miss.length ? `The carrier we are building. It still needs ${miss.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : 'Our own carrier. Every main part is on board.', 70, 740, 22, '#d6ecfa', 'left', 'normal', W - 140);
      text('Each sector boss has a main part. Missions with its mark have something extra.', 70, 772, 20, '#9fd8ee', 'left', 'normal');
    } else if (n) {
      const M = R.nodes[n.kind], col = KIND_COL[n.kind];
      S.title(M.label, 70, 702, 42, col);
      text(M.blurb, 70, 740, 22, '#d6ecfa', 'left', 'normal');
      text(n.kind === 'trader' ? 'No fight here. Optional: spend what you earned.' : n.kind === 'signal' ? 'It could be a chance, a favour, a call for help, or trouble. Listen closely.' : n.kind === 'distress' ? 'It may be a pilot who joins you, a ship in trouble, or a trap. Listen closely.' : 'No fight here. One free choice.', 70, 772, 20, '#9fd8ee', 'left', 'normal');
    }
    button(launchBtn, av[sel] && !combat(av[sel].kind) ? ([CRATE, DOCK].includes(av[sel]) ? 'LOOK AT IT' : ['signal', 'distress'].includes(av[sel].kind) ? 'LISTEN' : 'VISIT') : 'FLY MISSION', null, true);
    button(lobbyBtn, 'PATCHBAY', '#7fb6d6', false, 30);
    S.button(mixBtn, 'MIXING DECK', { sub: ctx.mix.word('campaign').toLowerCase(), tint: '#ffe93b' });
    const D = ctx.duel;
    S.button(inviteBtn, D && D.role === 'owner' ? (run.party ? 'PLAYER 2' : D.code ? `CODE ${D.code}` : 'ONE MOMENT') : 'INVITE', { sub: run.party ? mateLine(true) : 'a second player', tint: '#ff8af0' });
    button(abandonBtn, confirmAbandon ? 'SURE? CLICK AGAIN' : 'ABANDON RUN', '#ff7a6a', false, confirmAbandon ? 24 : 30);
    S.note('Arrows choose  |  Enter / Space fly  |  H / Back / Quest X hangar  |  X / pad Y mixing deck  |  Esc Patchbay (run is saved)  |  Xbox / Quest: stick, A fly, B Patchbay  |  or click / point + trigger', W / 2, 922, 16);
  }

  // ---- another player ----
  const mateLine = (short) => { const m = run.mate(); return !m ? (short ? 'has no ship' : 'There is no fighter in your squad for them to fly.') : short ? `flies ${(m.name || shipLabel(m.ship)).toLowerCase()}` : `They fly ${m.name ? `${m.name}'s ` : 'your '}${shipLabel(m.ship)}. The HANGAR has a button to change that.`; };
  const inviteText = () => { const D = ctx.duel; return D ? [D.role, D.code, D.note, !!run.party, D.campaign.news, (run.mate() || {}).id].join() : ''; };
  let guest = null;   // the INVITE card over the map: { sel: 0 = close, 1 = end it }
  const guestClose = { x: 650, y: 600, w: 320, h: 84 }, guestEnd = { x: 310, y: 600, w: 310, h: 84 };
  function openInvite() { const D = ctx.duel; if (!D) return; tick(); audio.start(); if (D.role !== 'owner') D.invite(); guest = { sel: 0 }; }
  function closeInvite(end) { guest = null; tick(); if (end) ctx.duel.leave(); }
  function drawInvite() {
    const D = ctx.duel, here = !!run.party;
    g.fillStyle = 'rgba(10,6,24,0.62)'; g.fillRect(0, 0, W, H);
    S.panel(230, 210, 820, 520, '#ff8af0');
    S.title(here ? 'PLAYER 2 IS HERE' : D.role !== 'owner' ? 'NOT CONNECTED' : D.code ? `CODE  ${D.code.split('').join(' ')}` : 'GETTING A CODE...', W / 2, 290, 76, '#ffe27a', 'center', 760);
    const lines = here ? [mateLine(false), 'You choose the missions. Their machine flies the AI ships.', `In ${CONFIG.net.campaign.missions.map((k) => R.missions[k].label.toLowerCase()).join(', ')} you both fly.`, 'In all the others they wait here while you fly alone, for now.']
      : D.role !== 'owner' ? [D.note || 'The invitation is over.'] : ['On the other machine (best on a PC): TWO PLAYERS, then JOIN, then this code.', 'They fly one of your squad. If you have nobody, a wingman in an ARP turns up, once a run.', 'You can close this card and carry on: the code stays good while your campaign is open.'];
    let y = 370; for (const s of lines) for (const ln of wrap(s, 740, 25)) { text(ln, W / 2, y, 25, '#ffffff', 'center', 'normal'); y += 36; }
    button(guestEnd, here ? 'DISCONNECT' : D.role === 'owner' ? 'CANCEL INVITE' : 'BACK', '#ff7a6a', guest.sel === 1); button(guestClose, D.role === 'owner' ? 'CLOSE' : 'TRY AGAIN', '#7fb6d6', guest.sel === 0);
  }
  function inviteOk() { if (guest.sel === 1) closeInvite(ctx.duel.role === 'owner'); else if (ctx.duel.role === 'owner') closeInvite(false); else { tick(); ctx.duel.invite(); } }
  // where the second player points, on their picture of this screen
  function drawMarker() {
    const m = ctx.duel && ctx.duel.campaign.marker; if (!m) return;
    const x = m.x * W, y = m.y * H;
    for (const [w, c] of [[14, INK], [7, '#ff8af0']]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(x, y, 44, 0, Math.PI * 2); g.stroke(); }
    const tx = Math.max(90, Math.min(W - 90, x)), ty = y > 90 ? y - 66 : y + 70;
    g.fillStyle = INK; rrect(tx - 82, ty - 18, 164, 36, 10); g.fill(); text('PLAYER 2', tx, ty + 1, 24, '#ff8af0');
  }
  // a line under the map's heading: a newcomer, or why the connection ended
  function drawNews() { const D = ctx.duel, s = D && (D.campaign.news || (D.role !== 'owner' ? D.note : '')); if (s) S.note(s, W / 2, 650, 20); }

  // after a won mission, a failed one (you got away) or a retreat, the run goes on to the map
  const goesOn = (o) => (o.outcome === 'win' && !o.victory) || o.outcome === 'retreat' || o.outcome === 'fail';
  // what the mission did for your career: XP, the way to the next rank, and what a new rank brings
  function drawXp(xp) {
    const C = run.career, up = xp.ranks.length > 0, x = 300, w = 680, y = 216;
    text(`+${xp.total} XP`, x, y, 26, '#ff8af0', 'left');
    if (xp.share < 1) { const w0 = g.measureText(`+${xp.total} XP`).width; text(`${Math.round(xp.share * 100)}%: easier mix`, x + w0 + 14, y, 18, '#ffd34a', 'left', 'normal'); }
    text(up ? `NEW RANK: ${C.title}` : C.next ? `${C.title}   ${C.xp} / ${C.next.xp}` : C.title, x + w, y, 22, up ? '#ffe27a' : '#e8c8f4', 'right');
    g.fillStyle = 'rgba(255,255,255,0.14)'; rrect(x, y + 17, w, 8, 4); g.fill();
    g.fillStyle = up ? '#ffe27a' : '#ff8af0'; rrect(x, y + 17, Math.max(8, w * C.progress), 8, 4); g.fill();
    if (up) text(`UNLOCKED: ${xp.ranks.flatMap((r) => r.unlocks).map(unlockName).join(',  ')}`, W / 2, 772, 24, '#ffe27a');
  }
  function drawResult() {
    const o = run.last, d = run.data;
    const head = o.outcome === 'win' ? (o.victory ? 'RUN COMPLETE' : 'MISSION CLEARED') : o.outcome === 'lose' ? 'RUN OVER' : o.outcome === 'fail' ? 'MISSION FAILED' : o.outcome === 'retired' ? 'RETIRED' : 'RETREATED';
    const col = o.outcome === 'win' ? '#5dff8a' : o.outcome === 'lose' ? '#ff5a4a' : o.outcome === 'fail' ? '#ff9a3a' : o.outcome === 'retired' ? '#b59bff' : '#ffd34a';
    S.page(o.outcome === 'win' ? 'win' : o.outcome === 'lose' ? 'lose' : o.outcome === 'retired' ? 'hangar' : 'fail');
    S.heading(head, W / 2, 88, 128, 'center', W - 120, o.outcome === 'win' ? 'gold' : o.outcome === 'lose' ? 'red' : 'white');
    S.panel(60, 182, W - 120, 610, col); if (o.label) S.note(o.label, W / 2, 172, 26);
    if (o.xp && o.xp.total) drawXp(o.xp);
    if (o.outcome === 'retired') {
      text(`Your ${shipLabel(o.stored)} is in storage, repaired, with its upgrades.`, W / 2, 330, 32, '#ffffff');
      text('It is waiting for you at the start of your next run, with any ships you had brought from storage.', W / 2, 385, 26, '#d6ecfa', 'center', 'normal');
      text(`Ships in storage: ${run.vault.ships.map((s) => shipLabel(s.ship)).join(', ')}`, W / 2, 470, 26, '#b59bff', 'center', 'normal');
      wrap(o.fleet.join('   |   '), W - 160, 22).slice(0, 2).forEach((ln, i) => text(ln, W / 2, 620 + i * 28, 22, '#d8ccff', 'center', 'normal'));
      const s = d.stats; text(`This run:  ${s.missions} missions  |  ${s.kills} kills  |  ${s.earned} credits earned   (best ${run.best.money})`, W / 2, 560, 24, '#bcd6ea', 'center', 'normal');
    } else if (o.outcome === 'retreat') {
      text('You left the fight: no credits and no upgrade.', W / 2, 300, 30, '#d6ecfa', 'center', 'normal');
      text(o.stays ? 'The boss is still waiting for you.' : 'The mission is closed. Pick your next one on the map.', W / 2, 350, 28, '#d6ecfa', 'center', 'normal');
      text(`HULL ${Math.round(o.hullFrac * 100)}%`, W / 2, 450, 54, o.hullFrac > 0.6 ? '#7dff6b' : o.hullFrac > 0.3 ? '#ffd34a' : '#ff5a4a');
      if (o.fleet && o.fleet.length) wrap(o.fleet.join('   |   '), W - 160, 20).slice(0, 3).forEach((ln, i) => text(ln, W / 2, 540 + i * 28, 20, '#d8ccff', 'center', 'normal'));
    } else {
      const rows = [
        ['Enemies downed', `${o.kills}`],
        ['Hits', `${o.hits}   (${o.onBeat} on the beat, ${o.perfect} perfect)`],
        ['Credits from hits and kills', `${o.earned}`],
        ['Mission bonus', o.outcome === 'win' ? `${o.bonus}` : '0'],
      ];
      rows.forEach(([a, b], i) => { text(a, 300, 270 + i * 54, 28, '#cfe8ff', 'left', 'normal'); text(b, 980, 270 + i * 54, 30, '#ffffff', 'right'); });
      if (o.fleet && o.fleet.length) wrap(o.fleet.join('   |   '), W - 160, 20).slice(0, 2).forEach((ln, i) => text(ln, W / 2, 738 + i * 26, 20, '#d8ccff', 'center', 'normal'));   // (phase 6: ships, wingmen, loans)
      g.fillStyle = 'rgba(255,226,122,0.12)'; rrect(260, 500, 760, 90, 16); g.fill();
      S.title('CREDITS', 300, 545, 46, '#ffe27a'); text(`${d.money}`, 980, 545, 52, '#ffe27a', 'right');
      if (o.outcome === 'win' && o.detail) text(o.detail, W / 2, 606, 22, '#ffe27a', 'center', 'normal');
      if (o.outcome === 'win' && !o.victory) text(`${o.repaired > 0.005 ? `Hull repaired +${Math.round(o.repaired * 100)}%  -  ` : 'Hull '}now ${Math.round(o.hullFrac * 100)}%`, W / 2, 640, 26, '#7dff6b', 'center', 'normal');
      if (o.outcome === 'lose') text(o.showdown ? 'You lost the Loop Station, and the Oratorio still holds the core. The run is over, but you keep your XP.' : o.stranded ? 'You ejected, but none of your ships was left to bring you home. The run is over.' : run.hasTeleporter() ? 'Your ship was destroyed, with none of your other ships out there to teleport into. The run is over.' : 'Your ship was destroyed. Death ends the run. Next time, EJECT: with a 2nd ship you can fly on.', W / 2, 640, 24, '#ff9a8a', 'center', 'normal', W - 160);
      if (o.outcome === 'fail') text(`${o.why ? o.why + '  -  ' : ''}${o.rescued ? 'One of your ships collected you' : 'You got away'}: no bonus or upgrade, but the run goes on.${o.stays ? ' The boss is still waiting for you.' : ''}`, W / 2, 640, 26, '#ffc08a', 'center', 'normal', W - 160);
      const how = !o.encore ? 'You reached the core and set the beat free.' : o.encore.beaten ? 'The Oratorio is destroyed, and the beat is free.' : o.encore.scanned ? 'The Precentor is beaten, and the Oratorio is scanned.' : o.encore.fell ? 'The Precentor is beaten. The Oratorio got you on the way out.' : 'You beat the Precentor and got away from the Oratorio.';
      if (o.victory) text(o.louder ? `${how} VOLUME ${o.louder} is open: ${volumeText(o.louder)}` : o.locked ? `${how} VOLUME ${o.locked} stays locked until you have scanned the Oratorio.` : how, W / 2, 640, 26, o.louder ? '#ffe27a' : '#9fe8b0', 'center', 'normal', W - 160);
      else if (o.outcome === 'win' && o.node.kind === 'boss') text(`Sector cleared. Next: ${sector().name}`, W / 2, 680, 24, '#9fe8b0', 'center', 'normal');
      if (o.outcome === 'lose' || o.victory) {
        const s = d.stats;
        text(`This run:  ${s.missions} missions  |  ${s.kills} kills  |  ${s.earned} credits earned   (best ${run.best.money})`, W / 2, 700, 24, '#bcd6ea', 'center', 'normal');
      }
    }
    if ((o.outcome === 'win' && !o.victory) || o.outcome === 'fail') button(contBtn, 'CONTINUE', '#35e0ff', false, 46);
    else if (o.outcome === 'retreat') button(contBtn, 'TO THE MAP', '#35e0ff', false, 40);
    else { button(newBtn, 'NEW RUN', '#35e0ff', sel === 0, 38); button(lobbyBtn2, 'PATCHBAY', '#7fb6d6', sel === 1, 38); }
    S.note('Enter / Space / A / click', W / 2, 922, 17);
  }

  // --- Card screens: reward pick, trader, repair dock ---
  // entries(): what can be chosen on the screen now. { type: 'item' | 'repair' | 'button', id, label, ... }; cards are laid out in a grid, the button sits below.
  const takers = () => ({ ships: taking.filter((id) => run.vault.ships.some((s) => s.id === id)), mates: taking.filter((id) => run.people.roster.some((w) => w.id === id)) });   // (muster: who comes along)
  function entries() {
    const d = run.data, p = d.pending, out = [];
    if (!p && !['camp', 'stored', 'muster'].includes(mode)) return out;
    const shipE = (k, price, extra = {}) => ({ type: 'ship', ship: k, price, swap: run.slotFull(k), ...extra });
    // an upgrade: with several ships, the card shows the lowest level one of them would get (which ship is the next question)
    const itemE = (id, price, extra = {}) => { const c = run.fitChoices(id, !!extra.overhaul); return { type: 'item', id, level: c.length ? Math.min(...c.map((s) => run.nextLevel(id, s))) : 1, price, choices: c.length, ...extra }; };
    if (mode === 'reward') {
      for (const id of p.offers) out.push(id.startsWith('carrier:') ? { type: 'carrier', id, extra: id.slice(8), price: 0 } : id.startsWith('ship:') ? shipE(id.slice(5), 0, { id, free: true }) : itemE(id, 0));
      out.push({ type: 'button', label: `SKIP  (+${run.skipPay(R.skipCredits)} credits)` });
    } else if (mode === 'relic') {
      for (const id of p.offers) out.push({ type: 'relic', id, price: 0 });
      out.push({ type: 'button', label: `${p.offers.length > 1 ? 'NEITHER' : 'LEAVE IT'}  (+${run.skipPay(R.relics.skip)} credits)` });
    } else if (mode === 'shop') {
      p.stock.forEach((e, i) => {
        const price = run.stockPrice(e);
        if (e.id.startsWith('ship:')) out.push(shipE(e.ship, price, { sold: e.sold, index: i }));
        else if (e.id === 'relic:teleporter') out.push({ type: 'relic', price, sold: e.sold, index: i });
        else if (e.id === 'pilot') out.push({ type: 'pilot', pilot: e.pilot, price, sold: e.sold || (!e.sold && d.patch.length >= R.patch.max), index: i });
        else out.push(itemE(e.id, price, { sold: e.sold, index: i }));
      });
      out.push({ type: 'repair', price: run.repairPrice(), sold: p.repairSold || !run.fleetNeedsRepair(), label: 'HULL REPAIR', lines: [`+${Math.round(R.repairShare * 100)}% hull, every ship`, `yours now ${Math.round(d.hullFrac * 100)}%`] });
      out.push({ type: 'button', label: 'LEAVE' });
    } else if (mode === 'fit') {
      for (const s of [run.flagship(), ...run.reserves()]) { const can = run.canFit(ask.id, s, ask.overhaul); out.push({ type: 'fit', own: s, can, level: run.nextLevel(ask.id, s), price: ask.from === 'shop' && can ? run.itemPrice(ask.id, s) : 0 }); }
      out.push({ type: 'button', label: 'BACK' });
    } else if (mode === 'camp') {
      for (const s of [run.flagship(), ...run.reserves()]) out.push({ type: 'store', own: s, price: 0 });
      out.push({ type: 'button', label: d.over ? 'STORE NOTHING' : 'CARRY ON' });
    } else if (mode === 'stored') {
      for (const s of run.vault.inSlot(ask.ship)) out.push({ type: 'unstore', own: s, price: 0 });
      out.push({ type: 'button', label: 'BACK' });
    } else if (mode === 'muster') {
      for (const s of run.vault.ships) out.push({ type: 'take', own: s, price: 0, taken: takers().ships.indexOf(s.id) + 1 });
      if (run.people.startMates) for (const w of run.people.roster) out.push({ type: 'mate', mate: w, own: w, price: 0, taken: taking.includes(w.id) });
      const { ships, mates } = takers(), n = (k, one) => `${k} ${one}${k > 1 ? 'S' : ''}`;
      out.push({ type: 'button', label: `START WITH ${[ships.length ? n(ships.length, 'STORED SHIP') : 'A NEW SHIP', ...(mates.length ? [n(mates.length, 'WINGMAN').replace('WINGMANS', 'WINGMEN')] : [])].join(' + ')}` });
    } else if (mode === 'swap') {
      for (const s of run.shipsInSlot(run.slotOf(ask.ship))) out.push({ type: 'give', own: s, price: ask.from === 'shop' ? ask.price - run.tradeIn(s) : 0 });
      out.push({ type: 'button', label: 'KEEP MY SHIPS' });
    } else if (mode === 'dock') {
      out.push({ type: 'repair', price: 0, sold: !run.fleetNeedsRepair(), label: 'REPAIR HULL', lines: [`+${Math.round(R.dockRepairShare * 100)}% hull, every ship`, `yours now ${Math.round(d.hullFrac * 100)}%`] });
      for (const id of run.upgradableOwned()) out.push(itemE(id, 0, { overhaul: true }));
      out.push({ type: 'button', label: 'LEAVE' });
    } else if (mode === 'contact') {
      for (const fac of ['authority', 'syndicate']) {
        const rival = fac === 'authority' ? 'syndicate' : 'authority', after = Math.min(R.standing.max, (d.standing[fac] || 0) + R.loans.job), n = run.loanSize(after);
        out.push({ type: 'job', fac, rival, after, n, ship: factionShip('talon', fac).ship });
      }
      out.push({ type: 'button', label: 'DECLINE' });
    }
    return out;
  }
  function layout(list) {   // card rects + the button rects (a row along the bottom)
    const cards = list.filter((e) => e.type !== 'button'), n = Math.max(1, cards.length), cols = Math.min(n, 5), rows = Math.ceil(n / cols);
    const cw = Math.min(270, (W - 80 - (cols - 1) * 16) / cols), ch = rows > 2 ? 200 : rows > 1 ? 280 : 300, x0 = (W - (cols * cw + (cols - 1) * 16)) / 2, y0 = rows > 1 ? 180 : 270;
    const btns = list.filter((e) => e.type === 'button'), bw = btns.length > 1 ? 360 : mode === 'muster' ? 640 : 460, bx0 = (W - (btns.length * bw + (btns.length - 1) * 20)) / 2;
    let i = 0, b = 0;
    for (const e of list) {
      if (e.type === 'button') { e.rect = { x: bx0 + b * (bw + 20), y: 820, w: bw, h: 70 }; b++; }
      else { e.rect = { x: x0 + (i % cols) * (cw + 16), y: y0 + Math.floor(i / cols) * (ch + 16), w: cw, h: ch }; i++; }
    }
  }
  function wrap(str, maxW, px) {
    g.font = `normal ${px}px ${SPEECH}`;
    const lines = []; let cur = '';
    for (const w of str.split(' ')) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    return lines;
  }
  // what a card shows: { cat, col, tint (the whole card takes the colour, not just its strip), name, sub, subCol, lines, price, priceCol, dim }
  const FLEET_COL = '#b59bff';   // (ships you already own)
  // an upgrade's colour and the words on its strip: the ones that play with the beat stand apart from the rest
  const itemKind = (it) => (it.cat === 'RHYTHM' ? { cat: 'RHYTHM UPGRADE', col: CARD_COL.rhythm, tint: true } : { cat: `UPGRADE: ${it.cat}`, col: CARD_COL.upgrade, tint: true });
  const fitted = (s) => { const u = Object.entries(s.items || {}).filter(([id]) => ITEMS[id]); return u.length ? u.map(([id, l]) => `${ITEMS[id].name} ${levelName(l)}`).join(', ') : 'no upgrades'; };
  const condition = (v) => ({ sub: `condition ${Math.round(v * 100)}%`, subCol: v > 0.6 ? '#7dff6b' : v > 0.3 ? '#ffd34a' : '#ff5a4a' });
  const shipCat = (s) => (s.id === run.data.flag ? { cat: 'YOU FLY THIS', col: '#35e0ff' } : { cat: 'YOUR SHIP', col: FLEET_COL });
  const yours = (it) => (it.ai ? [] : ['only works while YOU fly the ship']);   // (an upgrade the AI cannot use)
  const cut = new Set();   // (cards whose words did not all fit: for the tests)
  function cardInfo(e) {
    const d = run.data, broke = e.price > d.money;
    const priceOf = () => (e.sold ? (e.type === 'repair' && !run.fleetNeedsRepair() ? 'FULL' : 'SOLD') : mode === 'reward' || mode === 'relic' ? (e.free ? 'FREE SHIP' : 'PICK') : e.price === 0 ? 'FREE' : `${e.price} cr`);
    const priceCol = e.sold ? '#9aa8b0' : mode === 'shop' && broke ? '#ff7a6a' : '#ffe27a';
    const dim = e.sold || (mode === 'shop' && broke);
    const C = e.ship && CONFIG.classes.list[e.ship];
    if (e.type === 'give') {
      const s = e.own, hull = run.hullOf(s), flag = s.id === d.flag, shop = ask.from === 'shop';
      return { ...shipCat(s), name: shipLabel(s.ship), ...condition(hull),
        lines: [...(shop ? [`trade-in value ${run.tradeIn(s)} cr`] : []), flag ? `you will fly the ${shipLabel(ask.ship)} instead` : 'leaves your fleet for good', `goes with it: ${fitted(s)}`],
        price: !shop ? 'SWAP THIS' : e.price >= 0 ? `PAY ${e.price} cr` : `GET ${-e.price} cr`, priceCol: broke ? '#ff7a6a' : '#ffe27a', dim: broke };
    }
    if (e.type === 'fit') {
      const s = e.own, it = ITEMS[ask.id], no = !e.can, max = e.level > maxLevel(ask.id);
      return { ...shipCat(s), name: shipLabel(s.ship), sub: no ? (max ? 'already at the top level' : ask.overhaul ? 'not fitted' : 'no forward guns') : (s.items || {})[ask.id] ? `${levelName(s.items[ask.id])}  \u2192  ${levelName(e.level)}` : `NEW  ${levelName(e.level)}`, subCol: no ? '#9aa8b0' : e.level > 1 ? '#ffd34a' : '#7dff9a',
        lines: [...(no ? [] : [it.blurb(e.level)]), ...(!no && !it.ai && s.id !== d.flag ? ['only works while YOU fly this ship'] : []), `has: ${fitted(s)}`],
        price: no ? '-' : ask.from === 'shop' ? `${e.price} cr` : 'FIT IT', priceCol: broke ? '#ff7a6a' : '#ffe27a', dim: no || broke };
    }
    if (e.type === 'store') { const s = e.own, sure = ask && ask.sure === s.id; return { ...shipCat(s), name: shipLabel(s.ship), sub: s.vault ? 'from storage: goes home anyway' : run.vault.full(s.ship) ? 'storage full: replaces one' : 'goes into storage', subCol: !s.vault && run.vault.full(s.ship) ? '#ffd34a' : '#d8ccff', lines: [fitted(s)], price: sure ? 'SURE? PRESS AGAIN' : s.vault ? (d.over ? 'GOES HOME' : 'JUST RETIRE') : d.over ? 'STORE' : 'STORE + RETIRE', priceCol: sure ? '#ff7a6a' : '#ffe27a', dim: false }; }
    if (e.type === 'unstore') return { cat: 'IN STORAGE', col: FLEET_COL, name: shipLabel(e.own.ship), lines: [fitted(e.own), 'is given up for good'], price: 'REPLACE', priceCol: '#ff7a6a', dim: false };
    if (e.type === 'mate') { const w = e.mate, full = !e.taken && takers().mates.length >= run.people.startMates; return { cat: 'WINGMAN', col: CARD_COL.wingman, name: w.name, sub: `${shipLabel(w.ship)}  |  ${w.pilot.toUpperCase()}`, subCol: '#c8ffd4', lines: [`${w.runs} run${w.runs === 1 ? '' : 's'} survived`, e.taken ? 'starts the run with you' : full ? `your rank lets you bring ${run.people.startMates}` : 'waits at the Patchbay'], price: e.taken ? 'TAKING' : 'TAKE', priceCol: e.taken ? '#7dff9a' : '#ffe27a', dim: full }; }
    if (e.type === 'take') return { cat: 'IN STORAGE', col: e.taken ? '#7dff9a' : FLEET_COL, name: shipLabel(e.own.ship), sub: e.taken ? (e.taken === 1 ? 'comes along: you fly it' : 'comes along') : 'stays safe in storage', subCol: e.taken ? '#7dff9a' : '#9fd8ee', lines: [fitted(e.own)], price: e.taken ? 'TAKING' : 'TAKE', priceCol: e.taken ? '#7dff9a' : '#ffe27a', dim: false };
    if (e.type === 'item' && d.fleet.length > 1) { const it = ITEMS[e.id]; return { ...itemKind(it), name: it.name, sub: e.overhaul ? `to ${levelName(e.level)}` : `${levelName(e.level)}: for one ship`, subCol: '#d8ccff', lines: [it.blurb(e.level), ...yours(it)], price: priceOf(), priceCol, dim }; }
    if (e.type === 'item') { const it = ITEMS[e.id], owned = d.items[e.id] || 0; return { ...itemKind(it), name: it.name, sub: owned ? `${levelName(owned)}  \u2192  ${levelName(e.level)}` : `NEW  ${levelName(e.level)}`, subCol: owned ? '#ffd34a' : '#ffffff', lines: [it.blurb(e.level), ...yours(it)], price: priceOf(), priceCol, dim }; }
    if (e.type === 'carrier') { const l = run.extraLevel(e.extra) + 1, c = extraCard(e.extra, l); return { cat: 'FOR YOUR CARRIER', col: '#35e0ff', tint: true, name: c.name, sub: `level ${l} of ${maxExtra(e.extra)}`, subCol: '#ffffff', lines: [c.text], price: 'PICK', priceCol, dim }; }
    if (e.type === 'repair') return { cat: 'REPAIR', col: CARD_COL.other, tint: true, name: e.label, lines: e.lines, plain: true, price: priceOf(), priceCol, dim };
    if (e.type === 'ship') {   // (its slot is full: the price can come down by a trade-in, so only grey it out when even that is not enough)
      const slot = run.slotOf(e.ship), inSlot = run.shipsInSlot(slot), poor = mode === 'shop' && e.swap && !e.sold && inSlot.every((s) => e.price - run.tradeIn(s) > d.money);
      return { cat: 'NEW SHIP', col: CARD_COL.ship, tint: true, name: C.label, sub: e.swap && !e.sold ? (slot.max > 1 ? `${slot.label.toLowerCase()} ${inSlot.length}/${slot.max}: swap one` : `swap for your ${inSlot.length === 1 ? shipLabel(inSlot[0].ship) : slot.label.toLowerCase()}`) : `${slot.label.toLowerCase()} ${inSlot.length}/${slot.max}`, subCol: e.swap && !e.sold ? '#ffd34a' : '#d8ccff',
        lines: [C.blurb.replace(/^Corvette\. /, 'Corvette: ')], price: priceOf(), priceCol: e.swap && !e.sold ? (poor ? '#ff7a6a' : '#ffe27a') : priceCol, dim: e.swap && !e.sold ? poor : dim };
    }
    if (e.type === 'relic' && e.id) return { cat: 'RELIC', col: CARD_COL.other, tint: true, name: RELICS[e.id].name, sub: 'yours for the whole run', subCol: '#ffffff', lines: [RELICS[e.id].blurb], price: priceOf(), priceCol, dim };
    if (e.type === 'relic') { const T = R.fleet.teleporter; return { cat: 'RELIC', col: CARD_COL.other, tint: true, name: T.name, sub: run.reserves().length ? `${run.reserves().length} ship(s) to jump into` : 'you need a 2nd ship too', subCol: '#ffffff', lines: [T.blurb], price: priceOf(), priceCol, dim }; }
    if (e.type === 'pilot') { const w = e.pilot; return { cat: 'NEW WINGMAN', col: CARD_COL.wingman, tint: true, name: w.name, sub: `${shipLabel(w.ship)}  |  ${w.pilot.toUpperCase()}`, subCol: '#c8ffd4', lines: ['joins THE PATCH: flies with you every mission. Shot down = gone for the run'], price: priceOf(), priceCol, dim }; }
    if (e.type === 'job') {
      const F = CONFIG.factions[e.fac], st = d.standing[e.fac] || 0, sgn = (v) => (v > 0 ? '+' : '') + Math.round(v * 2) / 2;
      return { cat: F.short, col: factionColour(e.fac), name: `HELP THE ${F.short}`, sub: `standing ${sgn(st)} \u2192 ${sgn(e.after)}`, subCol: '#ffffff',
        lines: [`${CONFIG.factions[e.rival].short} standing ${sgn(R.loans.rival)}`, e.n ? `they lend you ${e.n} ${shipLabel(e.ship)} for ${R.loans.missions} combat missions` : `standing too low to lend you fighters yet`, e.fac === 'authority' ? 'their traders get cheaper in Garrison Orbit' : 'their traders get cheaper in the Off-Beat Reaches'], price: 'TAKE THE JOB', priceCol: '#ffe27a', dim: false };
    }
    return { cat: '', col: '#7fb6d6', name: '?', lines: [], price: '', priceCol: '#fff', dim: true };
  }
  function drawCards() {
    const d = run.data, list = entries();
    layout(list);
    const heads = { reward: d.pending && d.pending.from === 'START' ? 'FREE STARTING UPGRADE' : 'CHOOSE AN UPGRADE', relic: 'YOU FOUND A RELIC', shop: 'TRADER', dock: 'REPAIR DOCK', contact: 'FACTION CONTACT', swap: 'SWAP A SHIP', fit: 'WHICH SHIP?', camp: d.over ? 'KEEP A SHIP' : 'END OF THE SECTOR', stored: 'STORAGE IS FULL', muster: 'WHO COMES ALONG?' };
    const pm = run.standingPrice(), own = sector().faction;
    const subs = {
      reward: d.pending && d.pending.from === 'START' ? 'your free starting upgrade: pick one (or skip for credits)' : `reward for ${d.pending && d.pending.from}: pick one${d.pending && d.pending.offers.some((id) => id.startsWith('carrier:')) ? ', for your ship or for your carrier' : ''}, or skip for credits`,
      relic: d.pending && d.pending.event ? `${d.pending.from}: a rare find. It works in every ship you fly, for the whole run` : `${d.pending && d.pending.from}: a hard mission gives a rare find. It works in every ship you fly. Then you pick your upgrade`,
      shop: `click a card to select it, click again (or Enter / A) to buy${Math.abs(pm - 1) > 0.001 ? `   |   ${CONFIG.factions[own].short} standing: prices ${pm < 1 ? '-' : '+'}${Math.round(Math.abs(1 - pm) * 100)}%` : ''}${run.rules.price > 1 ? `   |   VOLUME ${run.volume}: prices +${Math.round((run.rules.price - 1) * 100)}%` : ''}`,
      fit: mode === 'fit' && `${ITEMS[ask.id].name}: pick the ship that gets it. It stays on that ship`,
      camp: d.over ? 'your run is complete: store ONE of the ships you gained, with its upgrades, for later runs' : 'carry on, or retire: the run ends and ONE ship you gained goes into storage for later runs, with its upgrades',
      stored: mode === 'stored' && `storage holds ${R.fleet.slots.map((s) => `${s.max} ${s.label.toLowerCase()}`).join(', ')}: which stored ship makes way for your ${shipLabel(ask.ship)}?`,
      muster: 'ships and wingmen who wait for you. One that is shot down is gone. The others come home when the run ends',
      swap: mode === 'swap' && `new ship: ${shipLabel(ask.ship)}${ask.from === 'shop' ? `, ${ask.price} cr before trade-in` : ', free'}   |   no place left in your fleet: pick the ship it replaces`,
      dock: 'one free choice: repair (every ship you own), or take an upgrade you own to the next level',
      contact: 'two factions want a job done. Helping one costs standing with the other (or decline)',
    };
    S.page({ shop: 'shop', dock: 'dock', reward: 'reward', relic: 'reward', fit: 'reward' }[mode] || 'contact');
    const rich = !['dock', 'contact', 'camp', 'stored', 'muster'].includes(mode);
    S.heading(heads[mode], rich ? 44 : W / 2, 66, 84, rich ? 'left' : 'center', rich ? 760 : W - 100); S.note(subs[mode], W / 2, 134, 22);
    if (rich) S.heading(`${Math.round(d.money)} CREDITS`, W - 44, 62, 46, 'right', 380, 'white');
    list.forEach((e, i) => {
      const r = e.rect, on = i === sel;
      if (e.type === 'button') { button(r, e.label, '#7fb6d6', on, 28); return; }
      const c = cardInfo(e), a0 = c.dim ? 0.45 : 1;
      S.panel(r.x, r.y, r.w, r.h, on ? null : c.col, c.tint ? S.shade(c.col, on ? 0.34 : 0.2) : on ? '#3d2a78' : undefined);
      if (on) { g.strokeStyle = '#ffe93b'; g.lineWidth = 8; g.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8); }
      g.globalAlpha = c.dim && c.tint ? 0.85 : a0;   // (the strip keeps its colour on a card you cannot afford)
      g.fillStyle = c.col; g.fillRect(r.x + 5, r.y + 5, r.w - 10, 34);
      text(c.cat, r.x + r.w / 2, r.y + 23, S.fit(c.cat, r.w - 24, 19), INK);
      g.globalAlpha = a0;
      S.title(c.name, r.x + r.w / 2, r.y + 64, 34, '#ffffff', 'center', r.w - 28);
      let y = r.y + 94;
      if (c.sub) { text(c.sub, r.x + r.w / 2, y, S.fit(c.sub, r.w - 20, 18), c.subCol); y += 25; }
      const yMax = r.y + r.h - 60;   // (keep clear of the price)
      let px = 21, lines; const gap = () => px * 1.2;
      do { px--; lines = c.lines.flatMap((para) => wrap(para, r.w - 26, px)); } while (px > 14 && y + (lines.length - 1) * gap() > yMax);
      lines.forEach((ln, k) => { if (y + k * gap() > yMax + 4) { cut.add(c.name); return; } text(ln, r.x + r.w / 2, y + k * gap(), px, '#dcecff', 'center', 'normal'); });
      S.title(c.price, r.x + r.w / 2, r.y + r.h - 27, 34, c.priceCol, 'center', r.w - 28);
      g.globalAlpha = 1;
    });
  }

  // --- Ship overview: the stats (base -> now, with your upgrades) and every upgrade you could carry ---
  // (the one picked in the hangar; a loaner or wingman has no upgrades of its own: then the ship you fly)
  const viewed = () => run.data.fleet.find((s) => s.id === hangar.picked) || run.flagship();
  function readStats(withRelics = false) {
    const d = ctx.player.defenses, C = CONFIG.classes.list[viewed().ship] || {};
    const m = (o, k) => (o && o[k]) || 1;
    return [
      ['Shields', d.maxShield * m(C.defenses, 'maxShield'), '', 0],
      ['Hull', d.maxHull * m(C.defenses, 'maxHull'), '', 0],
      ['Shield recharge', CONFIG.defenses.rechargeRate * d.rateMul, ' /s', 1],
      ['Recharge starts after', CONFIG.defenses.rechargeDelay * d.delayMul, ' s', 1],
      ['Top speed', CONFIG.flight.maxSpeed * (CONFIG.rhythm.overrides['flight.maxSpeed'] / plainSpeed) * m(C.flight, 'maxSpeed'), ' m/s', 0],
      ['Turn rate (pitch)', CONFIG.flight.maxPitchRate * m(C.flight, 'maxPitchRate'), ' deg/s', 0],
      ['Afterburner boost', CONFIG.flight.boostMultiplier * m(C.flight, 'boostMultiplier'), 'x', 2],
      ['Thruster power', CONFIG.thrusters.accel * ctx.flight.state.thrusterMul.accel * m(C.thrusters, 'accel'), '', 1],
      ['On-beat shot damage', CONFIG.weapons.damage * CONFIG.rhythm.damageMult * ctx.player.guns.damage * m(C.weapons, 'damage'), '', 1],
      ['Cannon auto-aim cone', CONFIG.weapons.gimbal.coneDeg, ' deg', 0],
      ['Beat window (+/-)', CONFIG.rhythm.window * 1000, ' ms', 0],
      ['PERFECT window (+/-)', CONFIG.rhythm.perfect * 1000, ' ms', 0],
      ['Repair per kill (hull)', CONFIG.duel.killRepair.hull, '', 0],
      ['Credit bonus', creditMult(viewed().items) * (withRelics ? run.payMult() : 1) * 100 - 100, ' %', 0],
    ];
  }
  function shipStats() {
    ctx.items.restore();
    const base = readStats();
    ctx.items.apply(viewed().items, run.data.relics);
    const now = readStats(true);
    ctx.items.restore();
    return base.map((b, i) => ({ label: b[0], unit: b[2], dp: b[3], base: b[1], now: now[i][1] }));
  }
  function drawShip() {
    const d = run.data, v = viewed(), items = v.items || {}, hull = run.hullOf(v), C = CONFIG.classes.list[v.ship] || { label: v.ship };
    S.heading('SHIP OVERVIEW', 44, 56, 78, 'left', 560); S.heading(`${Math.round(d.money)} CREDITS`, W - 44, 50, 46, 'right', 420, 'white');
    S.note(`${C.label || v.ship.toUpperCase()}${v.id === d.flag ? ' (you fly this)' : ''}   -   ${Object.values(items).reduce((a, b) => a + b, 0)} upgrade level(s) fitted`, 44, 116, 20, 'left', 740); g.fillStyle = INK; g.fillRect(W - 446, 88, 416, 38);
    const hc = d.hullFrac > 0.6 ? '#7dff6b' : d.hullFrac > 0.3 ? '#ffd34a' : '#ff5a4a';
    g.fillStyle = 'rgba(255,255,255,0.12)'; rrect(W - 340, 96, 300, 22, 10); g.fill();
    g.fillStyle = hc; rrect(W - 340, 96, Math.max(10, 300 * d.hullFrac), 22, 10); g.fill();
    text(`HULL ${Math.round(d.hullFrac * 100)}%`, W - 350, 108, 18, '#cfe8ff', 'right');
    // stats
    S.panel(40, 150, 600, 680, '#35e0ff');
    text('base  \u2192  now', 70 + S.title('STATS', 70, 182, 34, '#35e0ff') + 18, 183, 19, '#bcd6ea', 'left', 'normal');
    const fmt = (v, dp) => (dp ? v.toFixed(dp) : String(Math.round(v)));
    const found = run.relics(), gap = found.length ? 32 : 42;   // (relics: a list under the stats)
    if (found.length) S.title('RELICS', 70, 690, 28, '#ffffff');
    const line = Math.min(19, 116 / found.length);   // (many of them: smaller lines)
    found.forEach((id, i) => text(`${RELICS[id].name}: ${RELICS[id].blurb}`, 70, 716 + i * line, line < 17 ? 13 : 15, '#cfe8ff', 'left', 'normal', 550));
    shipStats().forEach((s, i) => {
      const y = 232 + i * gap, up = Math.abs(s.now - s.base) > 1e-6, better = s.label === 'Recharge starts after' ? s.now < s.base : s.now > s.base;
      text(s.label, 70, y, 22, '#d6ecfa', 'left', 'normal');
      text(fmt(s.base, s.dp) + s.unit, 400, y, 22, '#8aa8b8', 'right', 'normal');
      text(up ? '\u2192' : '', 425, y, 22, '#7dff9a');
      text(fmt(s.now, s.dp) + s.unit, 610, y, 24, up ? (better ? '#7dff9a' : '#ff9a7a') : '#d6ecfa', 'right');
    });
    // upgrades
    S.panel(660, 150, 580, 680, '#ff6fc4');
    S.title('UPGRADES', 690, 182, 34, '#ff9ad8');
    // (fitted ones get two lines; the rest one, so the whole list fits. What your rank has not unlocked yet is left out)
    const known = ITEM_IDS.filter((id) => items[id] || run.career.has('item:' + id)), fitted = known.filter((id) => items[id]).length;
    const thin = 24, tall = Math.min(41, (612 - thin * (known.length - fitted)) / Math.max(1, fitted));
    let top = 208;
    const k2 = Math.min(1, tall / 36);   // (nearly everything fitted: smaller letters, so the lines do not run into each other)
    known.forEach((id) => {
      const l = items[id] || 0, it = ITEMS[id], y = top + (l ? 14 : 18);
      top += l ? tall : thin;
      g.globalAlpha = l ? 1 : 0.45;
      text(it.name, 690, y - 6, l ? Math.round(18 * k2) : 18, l ? CAT_COL[it.cat] : '#8aa8b8', 'left');
      const n = maxLevel(id), wide = n > 2 ? 104 / n : 52;
      for (let k = 0; k < n; k++) { g.fillStyle = k < l ? CAT_COL[it.cat] : 'rgba(159,220,255,0.2)'; rrect(1130 + k * wide, y - 15, wide - 6, 16, 7); g.fill(); }
      if (l) text(`${levelName(l)}: ${it.blurb(l)}`, 690, y - 6 + 19 * k2 * k2, Math.round(15 * k2), '#cfe8ff', 'left', 'normal');
      g.globalAlpha = 1;
    });
    button(backBtn, 'BACK TO HANGAR', '#35e0ff', false, 30);
    S.note('Enter / Esc / H / Back / click to return', W / 2, 936, 15);
  }

  function draw(pulse) {
    const d = run.data;
    const mk = ctx.duel && ctx.duel.campaign.marker, still = `${mode}|${sel}|${guest ? guest.sel : ''}|${mode === 'map' || mode === 'hangar' ? inviteText() : ''}|${mk ? mk.x + ',' + mk.y : ''}|${hint ? hint.sel : ''}|${confirmAbandon}|${story ? story.id + story.shown + '.' + (story.page || 0) : ''}|${d ? d.money + '|' + d.current + '|' + d.hullFrac + '|' + JSON.stringify(d.pending) + JSON.stringify(d.items) + JSON.stringify(d.fleet) + JSON.stringify(ask) + taking + run.vault.ships.length + d.flag + JSON.stringify([d.loans, d.patch].map((g) => g.map((x) => [x.id, x.rest]))) : ''}|${run.last ? run.last.outcome + run.last.earned : ''}|${mode === 'hangar' ? hangar.key : ''}`;
    const key = `${still}|${pulse}`;
    if (key === drawnKey) return;
    if (!drawnKey.startsWith(still + '|')) drawn++;   // (the pulse alone is nothing new)
    drawnKey = key;
    if (mode === 'map') S.page(owner() || 'collective'); else if (mode === 'ship' || mode === 'hangar') S.page('hangar'); else g.clearRect(0, 0, W, H);   // (the others paint their own page)
    if (mode === 'map') { drawMap(pulse); drawNews(); if (hint) drawHint(); if (guest) drawInvite(); } else if (mode === 'ship') drawShip(); else if (mode === 'result') drawResult(); else if (mode === 'hangar') hangar.draw(); else if (mode === 'carrier') dock.draw(); else if (mode === 'story') drawStory(); else if (mode === 'cover') drawCover(); else drawCards();
    drawMarker();
    tex.needsUpdate = true;
  }

  // --- Story cards (run/story.js): a radio message, one line at a time; Enter / A shows the rest, then goes on ---
  let story = null;           // { ids, i, id, lines, shown, wait (seconds to the next line), then }
  const payBtn = { x: 330, y: 800, w: 300, h: 84 }, refuseBtn = { x: 650, y: 800, w: 300, h: 84 }, storyBtn = { x: 440, y: 800, w: 400, h: 84 };
  const eventA = { x: 210, y: 836, w: 480, h: 74 }, eventB = { x: 710, y: 836, w: 360, h: 74 }, eventGo = { x: 440, y: 836, w: 400, h: 74 };
  const LINE_GAP = 1.5;       // seconds between lines, at least (a line waits until the one before it has been spoken)
  function playStory(ids, then) {
    ids = ids.filter((id) => STORY[id]);
    if (!ids.length) { then(); return; }
    story = { ids, i: 0, then };
    openCard();
    show('story');
  }
  function openCard() { const id = story.ids[story.i]; story.id = id; story.lines = storyLines(id, run.data); story.shown = 0; story.wait = 0; for (const ln of story.lines) { const v = lineVoice(storyCard(id, run.data), ln); ctx.radio.prepare(v.voice, v.text); } }
  let beat = 0, beats = 0;   // the derelict's reactor, heard while its page is open (run/events.js: steady, or losing the beat)
  function reactor(dt) {
    const pulse = story && storyCard(story.id, run.data).pulse; if (!pulse) { beat = 0.6; beats = 0; return; }
    if ((beat -= dt) > 0) return;
    const k = beats++ % 4, slow = 0.95;
    beat = pulse === 'steady' ? slow : [slow, slow * 0.55, slow * 1.75, slow * 0.8][k];
    ctx.radio.thump(pulse === 'steady' ? 1 : [1, 0.45, 1, 0.7][k]);
  }
  function storyTick(dt) {
    reactor(dt);
    if (!story || story.shown >= story.lines.length) return;
    story.wait -= dt;
    if (story.wait > 0) return;
    const v = lineVoice(storyCard(story.id, run.data), story.lines[story.shown++]);
    story.wait = Math.max(LINE_GAP, ctx.radio.say(v.voice, v.text) + 0.2);
  }
  function storyOk(skip = false) {
    if (!story) return;
    ctx.radio.stop();
    if (story.shown < story.lines.length && !skip) { story.shown = story.lines.length; tick(); return; }   // show the rest at once
    const card = storyCard(story.id, run.data);
    if (story.id === 'event') {   // an UNKNOWN SIGNAL: another page, a fight, or back to the map (by way of the upgrade cards you won)
      const r = run.events.choose(card.choice ? sel : 0); tick();
      if (r === 'page') { openCard(); sel = 0; story.page = (story.page || 0) + 1; }
      else { story = null; if (r.fly) { panel.visible = false; audio.start(); run.flyMission(r.fly); } else showNext(); }
      return;
    }
    if (card.choice === 'distress') {   // answer: straight into it, whatever it is; fly on: back to the map
      tick(); story = null;
      if (sel === 0) { panel.visible = false; audio.start(); run.flyMission(run.answerCall()); } else { run.ignoreCall(); showNext(); }
      return;
    }
    if (card.choice) {
      if (!run.answerOffer(sel === 0, card.choice)) { audio.misfire && audio.misfire(); return; }   // (not enough credits to pay)
    }
    tick();
    if (story.i + 1 < story.ids.length) { story.i++; openCard(); sel = 0; drawnKey = ''; return; }
    const then = story.then; story = null; then();
  }
  function drawStory() {
    const card = storyCard(story.id, run.data);
    const at = /^beaten_/.test(story.id) && run.last && run.last.place ? run.last.place : /^(arrive|offer|boss|beaten)_/.test(story.id) ? sector().name : 'ON THE RADIO...', all = story.shown >= story.lines.length;
    let buttons = [{ r: storyBtn, label: all ? (story.i + 1 < story.ids.length ? 'NEXT' : 'CONTINUE') : 'SKIP', on: true }], note = '';
    if (story.id === 'event') {
      note = all && card.note ? card.note.split('   |   ') : '';
      if (all) buttons = card.buttons.length > 1 ? [{ r: eventA, label: card.buttons[0], on: sel === 0 }, { r: eventB, label: card.buttons[1], on: sel === 1 }] : [{ r: eventGo, label: card.buttons[0], on: true }]; else buttons = [{ r: eventGo, label: 'SKIP', on: true }];
    } else if (card.choice === 'distress' && all) {
      buttons = [{ r: payBtn, label: 'ANSWER IT', on: sel === 0 }, { r: refuseBtn, label: 'FLY ON', on: sel === 1 }];
      note = 'A pilot, a ship in trouble, or a trap?   |   fly on: nothing happens';
    } else if (card.choice && all) {
      const O = run.offerTerms(card.choice), can = run.data.money >= O.price;
      buttons = [{ r: payBtn, label: `PAY ${O.price} CR`, on: sel === 0, usable: can }, { r: refuseBtn, label: 'REFUSE', on: sel === 1 }];
      note = `credits ${Math.round(run.data.money)}${can ? '' : '  (not enough to pay)'}   |   ${O.note}`;
    }
    page.draw(g, { card, place: at, lines: story.lines, shown: story.shown, buttons, note });
  }

  const dock = createCarrierPage(ctx, run, { g, W, S, text, button });
  const page = createStoryPage(ctx, W, H, () => (run.data && run.data.carrier ? dock.picture(run.data.carrier.parts) : null)), front = createMissionCover(ctx, W, H); fontsReady.then(() => { front.refresh(); drawnKey = ''; });   // (the story as comic pages, the missions as comic covers)

  // --- The mission's cover, between the map and the fight ---
  let cover = null;           // { n, from (its place in the map's choices), art }
  const coverGo = { x: 920, y: 836, w: 310, h: 80 }, coverHangar = { x: 675, y: 836, w: 215, h: 80 }, coverBack = { x: 405, y: 836, w: 240, h: 80 };   // sel 0, 1, 2
  const sentence = (s) => { const t = s.trim(); return t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.'); };
  const medalPay = (s) => { const k = ((s.countBySector || [])[run.data.sectorIdx] || s.count) / s.count; return `gold ${Math.round(s.gold * k)}, silver ${Math.round(s.silver * k)}, bronze ${Math.round(s.bronze * k)}`; };   // (the ring trial)
  function openCover(n, from = sel) {
    const d = run.data, sec = sector(), M = missionDef(n.kind, sec), names = CONFIG.difficulty.danger, level = dangerFor(n.kind, n.row, sec), join = joinText(n), aces = run.people.acesFor(n), spec = run.specFor(n.kind, n.row, aces);
    const lines = [sentence(COVER_BLURB[n.kind] || factionText(M.blurb, owner()))];
    if (M.script && M.script.type === 'rings') lines.push(sentence(`Your time decides your pay: ${medalPay(M.script)}`));
    if (M.foes.length) lines.push(sentence(aboutYou(M) ? foeText(n.kind) : `Against you: ${foeText(n.kind)}`));   // (some start with the ship you guard)
    if (aces.length) lines[lines.length - 1] += ` ${aces.map((a) => a.name).join(', ')} ${aces.length > 1 ? 'are' : 'is'} there!`;
    if (ctx.oratorio.chapterFor(n) === 'scan') lines.push('Then the Oratorio comes. Scan it, and the gate opens.');
    if (ctx.oratorio.chapterFor(n) === 'showdown') lines.push('Then the Oratorio comes, and the Loop Station. Only one of them will be left.');
    const haul = run.haulOf(n); if (haul) lines.push(`There is something for the Loop Station here: win, and you can take ${EXTRAS[haul].name.toLowerCase()} instead of an upgrade.`);
    const part = d.carrier && M.boss && partOf(sec); if (part) lines.push(`Win, and the Loop Station gets ${PARTS[part].name.toLowerCase()}.`);
    const bossNote = M.boss ? bossStandingText(sec, run.data.standing) : ''; if (bossNote) lines.push(`${bossNote}.`);
    const helpNote = M.boss ? bossHelpText(sec, d.sectorIdx, d.standing) : ''; if (helpNote) lines.push(`${helpNote}.`);
    if (spec.bench.length) lines.push(`In reserve: ${spec.bench.map((e) => e.name.replace(/^YOUR /, '')).join(', ')}. When you lose a ship and no faction sends help, one flies in.`);
    if (run.events.hunted(n.kind)) lines.push('You carry the crate: Authority hunters will jump in.');
    if (join) lines.push(...join.split('|').map((t) => sentence(t.replace(/\s+/g, ' ').replace(/\bYOUR /g, ''))));   // (who flies with you | what your squad brings on)
    cover = { n, from, art: { key: `${d.seed}|${d.sectorIdx}|${n.id}|${d.stats.missions}|${d.flag}|${d.ship}|${lines.join()}`, kind: n.kind, label: M.label, place: MAPS[run.placeOf(n)].label, issue: d.stats.missions + 1, danger: { level, of: names.length, name: names[level - 1] },
      bonus: spec.bonus + (spec.squadPay || 0), lines, owner: owner(), ...coverCast(spec), me: { ship: d.ship, faction: (CONFIG.classes.list[d.ship] || {}).faction || null } } };
    tick(); show('cover');
  }
  function drawCover() { front.draw(g, { ...cover.art, buttons: [{ r: coverBack, label: 'BACK TO MAP', on: sel === 2 }, { r: coverHangar, label: 'HANGAR', on: sel === 1 }, { r: coverGo, label: 'LAUNCH!', on: sel === 0 }] }); }
  function closeCover() { const i = cover.from; cover = null; tick(); show('map'); sel = i; }
  // The hangar opens over the map or a mission's cover, and goes back to where it was opened (the cover is made anew: your squad may have changed).
  let hangarFrom = null;      // the cover it was opened from
  function leaveDock() { tick(); show('map'); sel = Math.max(0, stops().indexOf(DOCK)); }
  function openHangar() { hangarFrom = mode === 'cover' ? cover : null; tick(); show('hangar'); }
  function leaveHangar() { const c = hangarFrom; hangarFrom = null; if (c) openCover(c.n, c.from); else { tick(); show('map'); } }
  const hangar = createHangar({ ctx, run, ui: { g, W, S, text, button, rrect, wrap, inR }, act: (what) => { if (what === 'upgrades') show('ship'); else leaveHangar(); }, backLabel: () => (hangarFrom ? 'BACK TO MISSION' : 'BACK TO MAP') });
  const cardMode = () => ['reward', 'relic', 'shop', 'dock', 'contact', 'swap', 'fit', 'camp', 'stored', 'muster'].includes(mode);
  const hintGo = { x: 640, y: 540, w: 330, h: 84 }, hintLater = { x: 310, y: 540, w: 290, h: 84 };
  function drawHint() {
    g.fillStyle = 'rgba(10,6,24,0.62)'; g.fillRect(0, 0, W, H);
    S.panel(230, 270, 820, 400, '#b59bff');
    S.title('CHOOSE YOUR SQUAD', 270, 330, 52, '#ffe27a');
    text(`You now have more ships and wingmen than the ${R.fleet.squad} that can fly together.`, 270, 400, 25, '#ffffff', 'left', 'normal', 740);
    text('Remember: in the HANGAR you choose who flies with you,', 270, 440, 25, '#d6ecfa', 'left', 'normal', 740);
    text('who waits in reserve, and which ship you fly yourself.', 270, 474, 25, '#d6ecfa', 'left', 'normal', 740);
    button(hintLater, 'LATER', '#7fb6d6', hint.sel === 1, 34); button(hintGo, 'OPEN HANGAR', '#b59bff', hint.sel === 0, 34);
  }
  function closeHint(open) { hint = null; tick(); if (open) openHangar(); }
  // --- Actions ---
  function show(m) { mode = m; sel = 0; hint = null; guest = null; if (m === 'map' && run.data && !run.data.over && run.overflowing() && !(run.data.flags || {}).hangarHint) { hint = { sel: 0 }; run.data.flags = { ...run.data.flags, hangarHint: true }; run.save(); } sinceShow = 0; armed = false; confirmAbandon = false; drawnKey = ''; game.state = 'run'; panel.visible = true; lastA = lastBack = lastB = true; if (m === 'hangar') hangar.reset(); ctx.entities.emit('menuOpen', {}); }
  // (a story card waiting? then a reward, shop or dock? else the map)
  const showNext = () => {
    if (run.data.muster) { taking = []; ask = null; show('muster'); return; }   // (ships in storage: who comes along?)
    if (ctx.flightDeck.docked && !run.data.over) { panel.visible = false; ctx.meeting.leave(showCards); return; }   // (your ship is chosen: out of the hangar first, run/arrival.js)
    showCards(); };
  const showCards = () => {
    const id = run.nextStory(); if (id) { playStory([id], () => { run.doneStory(); showNext(); }); return; } if (!run.data.pending && run.data.crossroads) { openCamp(); return; } show(run.data.pending ? run.data.pending.type : 'map'); };
  function openDeck() { tick(); panel.visible = false; const at = sel; ctx.deck.open('campaign', () => { show('map'); sel = at; }); }
  function toLobby() { panel.visible = false; ctx.openPatchbay(); }   // (the home screen between runs)
  function startNew() { run.abandon(); run.newRun(); showNext(); }   // (story cards and the free starting upgrade first, as from the lobby)
  function fly() {
    const n = stops()[sel];
    if (!n) return;
    if (n === DOCK) { tick(); show('carrier'); return; }
    if (n === CRATE) { tick(); audio.start(); run.events.openCrate(); showNext(); return; }
    if (!combat(n.kind)) { tick(); run.visit(n); showNext(); return; }   // a trader or repair dock: no fight
    openCover(n);
  }
  function launch() {
    const { n } = cover; cover = null;
    panel.visible = false; audio.start(); run.flyMission(n);
  }
  // Follow-up questions: which of your ships makes way for a new one (swap), gets an upgrade (fit), or which stored ship is replaced (stored).
  // The offer behind the question stays open until it is answered (ask = { from, sel, ... }: where to go back to).
  function openAsk(m, e, last) {
    ask = { from: mode, sel, id: e.id, ship: e.ship, index: e.index, price: e.price, overhaul: !!e.overhaul, own: e.own ? e.own.id : null };
    tick(); show(m); if (last) sel = entries().length - 1;   // (the cursor starts on the way back: a double press must not give a ship away)
  }
  function closeAsk() { const a = ask; ask = null; tick(); show(a.from); sel = Math.min(a.sel, entries().length - 1); }
  function openCamp() { ask = null; show('camp'); sel = entries().length - 1; }
  function store(id, replaceId) {   // retire (or, after the last sector, just keep a ship)
    if (!run.retire(id, replaceId)) return;
    audio.start(); ask = null; show('result');
  }
  function pick() {   // activate the selected entry of a card screen
    const list = entries(), e = list[sel];
    if (!e) return;
    const stay = () => { drawnKey = ''; const l2 = entries(); if (sel >= l2.length) sel = l2.length - 1; };
    if (mode === 'swap') {
      if (e.type === 'button') { closeAsk(); return; }
      if (ask.from === 'reward') { if (run.takeReward(ask.id, e.own.id)) { tick(); showNext(); } }
      else if (run.buy(ask.index, e.own.id)) { audio.start(); closeAsk(); }
      return;
    }
    if (mode === 'fit') {
      if (e.type === 'button') { closeAsk(); return; }
      if (!e.can) return;
      if (ask.from === 'shop') { if (run.buy(ask.index, e.own.id)) { audio.start(); closeAsk(); } }
      else if (ask.from === 'dock' ? run.dockUpgrade(ask.id, e.own.id) : run.takeReward(ask.id, e.own.id)) { tick(); showNext(); }
      return;
    }
    if (mode === 'camp') {
      if (e.type === 'button') { ask = null; tick(); if (run.data.over) show('result'); else { run.carryOn(); showNext(); } return; }
      if (!e.own.vault && run.vault.full(e.own.ship)) { openAsk('stored', { own: e.own, ship: e.own.ship }, true); return; }
      if (ask && ask.sure === e.own.id) store(e.own.id); else { ask = { sure: e.own.id }; tick(); }   // (it ends the run: ask twice)
      return;
    }
    if (mode === 'stored') { if (e.type === 'button') closeAsk(); else store(ask.own, e.own.id); return; }
    if (mode === 'muster') {
      if (e.type === 'button') { const t = takers(); run.muster(t.ships, t.mates); taking = []; tick(); showNext(); return; }
      if (e.type === 'mate' && !e.taken && takers().mates.length >= run.people.startMates) { audio.misfire && audio.misfire(); return; }
      taking = taking.includes(e.own.id) ? taking.filter((id) => id !== e.own.id) : [...taking, e.own.id]; tick(); return;
    }
    if (e.type === 'ship' && e.swap && !e.sold) { openAsk('swap', e, true); return; }
    if (e.type === 'item' && !e.sold && run.data.fleet.length > 1) { openAsk('fit', e); return; }
    if (mode === 'relic') { if (run.takeRelic(e.type === 'button' ? null : e.id)) { tick(); showNext(); } return; }
    if (mode === 'reward') { run.takeReward(e.type === 'button' ? null : e.id);   // (an upgrade or a boss's free ship; the button = skip)
      tick(); showNext(); return; }
    if (mode === 'shop') {
      if (e.type === 'button') { run.leave(); tick(); show('map'); return; }
      const done = e.type === 'repair' ? run.buyRepair() : run.buy(e.index);
      if (done) { audio.start(); tick(); } stay(); return;
    }
    if (mode === 'dock') {
      if (e.type === 'button') { run.leave(); show('map'); return; }
      const done = e.type === 'repair' ? run.dockRepair() : run.dockUpgrade(e.id);
      if (done) { tick(); show('map'); } return;
    }
    if (mode === 'contact') {
      if (e.type === 'button') { run.leave(); tick(); show('map'); return; }
      if (e.type === 'job' && run.doJob(e.fac)) { tick(); show('map'); }
      return;
    }
  }
  function ok() {
    if (guest) { inviteOk(); return; }
    if (hint) { closeHint(hint.sel === 0); return; }
    if (mode === 'story') { storyOk(); return; }
    if (mode === 'cover') { if (sel === 0) launch(); else if (sel === 1) openHangar(); else closeCover(); return; }
    if (mode === 'ship') { tick(); show('hangar'); return; }
    if (mode === 'carrier') { leaveDock(); return; }
    if (mode === 'hangar') { tick(); hangar.ok(); return; }
    if (mode === 'map') fly();
    else if (mode === 'result') {
      const o = run.last;
      if (goesOn(o)) { showNext(); tick(); }
      else if (sel === 0) startNew(); else toLobby();
    } else pick();
  }
  function back() {
    if (guest) { closeInvite(false); return; }
    if (hint) { closeHint(false); return; }
    if (mode === 'story') { if (!storyCard(story.id, run.data).choice) storyOk(true); return; }
    if (mode === 'cover') { closeCover(); return; }
    if (mode === 'ship') { tick(); show('hangar'); return; }
    if (mode === 'carrier') { leaveDock(); return; }
    if (mode === 'hangar') { leaveHangar(); return; }
    if (mode === 'map') toLobby();
    else if (mode === 'result') { const o = run.last; if (goesOn(o)) showNext(); else toLobby(); }
    else if (mode === 'swap' || mode === 'fit' || mode === 'stored') closeAsk();
    else if (mode === 'shop' || mode === 'dock' || mode === 'contact') { run.leave(); show('map'); }   // (a reward cannot be backed out of: pick or skip)
  }
  function move(dx, dy) {
    if (guest) { guest.sel = 1 - guest.sel; tick(); return; }
    if (hint) { hint.sel = 1 - hint.sel; tick(); return; }
    if (mode === 'hangar') { hangar.move(dx, dy); tick(); return; }
    const d = dx || dy;
    if (mode === 'cover') { sel = (sel + (dx ? -dx : dy) + 3) % 3; tick(); return; }   // (LAUNCH is the one on the right)
    if (mode === 'story') { if (story && story.shown >= story.lines.length && storyCard(story.id, run.data).choice) { sel = 1 - sel; tick(); } return; }
    if (mode === 'map') { const n = stops().length; if (n) { sel = (sel + d + n) % n; confirmAbandon = false; tick(); } }
    else if (mode === 'result' && (!goesOn(run.last))) { sel = 1 - sel; tick(); }
    else if (cardMode()) { const n = entries().length; if (n) { sel = (sel + d + n) % n; if (mode === 'camp') ask = null; tick(); } }
  }
  function clickAt(p) {
    if (guest) { if (inR(guestClose, p)) { guest.sel = 0; inviteOk(); } else if (inR(guestEnd, p)) { guest.sel = 1; inviteOk(); } return; }
    if (hint) { if (inR(hintGo, p)) closeHint(true); else if (inR(hintLater, p)) closeHint(false); return; }
    if (mode === 'story') { if (story && storyCard(story.id, run.data).choice && story.shown >= story.lines.length) { const ev = story.id === 'event'; if (inR(ev ? eventA : payBtn, p)) { sel = 0; storyOk(); } else if (inR(ev ? eventB : refuseBtn, p)) { sel = 1; storyOk(); } } else storyOk(); return; }
    if (mode === 'hangar') { if (hangar.click(p)) tick(); return; }
    if (mode === 'carrier') { if (inR(dock.back, p)) leaveDock(); return; }
    if (mode === 'cover') { if (inR(coverGo, p)) launch(); else if (inR(coverHangar, p)) openHangar(); else if (inR(coverBack, p)) closeCover(); return; }
    if (mode === 'map') {
      const n = nodeAt(p), av = stops();
      if (n && av.includes(n)) { const i = av.indexOf(n); if (i === sel) fly(); else { sel = i; confirmAbandon = false; tick(); } return; }
      if (inR(shipBtn, p)) { openHangar(); return; }
      if (inR(inviteBtn, p)) { openInvite(); return; }
      if (inR(mixBtn, p)) { openDeck(); return; }
      if (inR(launchBtn, p)) fly();
      else if (inR(lobbyBtn, p)) toLobby();
      else if (inR(abandonBtn, p)) { if (confirmAbandon) { run.abandon(); toLobby(); } else { confirmAbandon = true; tick(); } }
    } else if (mode === 'ship') { if (inR(backBtn, p)) ok();
    } else if (mode === 'result') {
      const o = run.last;
      if (goesOn(o)) { if (inR(contBtn, p)) ok(); }
      else if (inR(newBtn, p)) { sel = 0; ok(); } else if (inR(lobbyBtn2, p)) { sel = 1; ok(); }
    } else {
      const list = entries(); layout(list);
      const i = list.findIndex((e) => inR(e.rect, p));
      if (i < 0) return;
      if (i === sel || list[i].type === 'button') { sel = i; pick(); } else { sel = i; if (mode === 'camp') ask = null; tick(); }
    }
  }

  // --- Input: keyboard, mouse, pad, Quest ---
  window.addEventListener('keydown', (e) => {
    if (game.state !== 'run' || e.repeat || !armed) return;
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], Tab: [0, 1] }[e.code];
    if (step) { e.preventDefault(); move(...step); }
    else if (e.code === 'Enter' || e.code === 'Space') ok();
    else if (e.code === 'KeyI' && mode === 'map' && !hint) { if (guest) closeInvite(false); else openInvite(); }
  });
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  element.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || game.state !== 'run' || !armed) return;
    const r = element.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    camera.updateMatrixWorld(); panel.updateMatrixWorld(true);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(panel)[0];
    if (hit && hit.uv) clickAt({ x: hit.uv.x * W, y: (1 - hit.uv.y) * H });
  });

  ctx.entities.on('runMissionEnd', (o) => { if (o.story && o.story.length) playStory(o.story, () => { if (o.victory) openCamp(); else show('result'); }); else show('result'); });   // (a boss's last words, then the results)
  ctx.entities.on('runScrapped', () => show('map'));   // (the second player left: that mission was never flown)
  ctx.openRun = () => {     // the lobby's RUN button
    if (run.hasSave()) run.resume(); else run.newRun();
    showNext();
  };
  ctx.runScreen = { show, openCover, get cover() { return cover; }, canvas, get drawn() { return drawn; }, openInvite, clickAt, get guest() { return guest; }, get mode() { return mode; }, get sel() { return sel; }, get hint() { return hint; }, get armed() { return armed; }, cut, get story() { return story; }, hangar };

  return {
    pointerTarget: {
      panel, W, H,
      active: () => game.state === 'run',
      click: (p) => { if (armed) clickAt(p); },
      hover: (p) => { if (guest) { if (inR(guestClose, p)) guest.sel = 0; else if (inR(guestEnd, p)) guest.sel = 1; } else if (hint) { if (inR(hintGo, p)) hint.sel = 0; else if (inR(hintLater, p)) hint.sel = 1; } else if (mode === 'hangar') hangar.hover(p); else if (mode === 'cover') { if (inR(coverGo, p)) sel = 0; else if (inR(coverHangar, p)) sel = 1; else if (inR(coverBack, p)) sel = 2; } else if (cardMode()) { const list = entries(); layout(list); const i = list.findIndex((e) => inR(e.rect, p)); if (i >= 0 && i !== sel) { sel = i; if (mode === 'camp') ask = null; } } else if (mode === 'map') { const n = nodeAt(p), av = stops(); if (n && av.includes(n)) sel = av.indexOf(n); } },
    },
    // Every frame, like the launch screen: returns true while these screens own the controls.
    update(dt, inVR) {
      if (game.state !== 'run') { panel.visible = false; return false; }
      if (ctx.meeting.looking) { panel.visible = false; return true; }   // (just out of hyperspace: first a look round)
      sinceShow += dt;
      const c = ctx.controls, q = inVR && c.xr ? c.xr : null;
      if (sinceShow > L.armDelay && !c.menuA && !(inVR ? false : c.keyLaunch)) armed = true;   // let go of the buttons first
      const nav = Math.abs(c.menuNav) > 0.6 ? Math.sign(c.menuNav) : 0;
      if (armed && nav && nav !== lastNav) move(nav, 0);
      lastNav = nav;
      const navY = Math.abs(c.menuNavY) > 0.6 ? Math.sign(c.menuNavY) : 0;
      if (armed && navY && navY !== lastNavY) move(0, -navY);
      lastNavY = navY;
      if (armed && c.menuA && !lastA) ok();
      lastA = !!c.menuA;
      const backBtn = c.menuEsc || (q ? q.b : c.menuB);
      if (armed && backBtn && !lastBack) back();
      lastBack = !!backBtn;
      const shipKey = q ? q.x : c.menuHelp;   // H / pad Back / Quest X: the hangar, from the map or a mission's cover
      if (armed && shipKey && !lastShip && (mode === 'map' || mode === 'cover' || mode === 'ship' || mode === 'hangar')) { if (mode === 'map' || mode === 'cover') openHangar(); else leaveHangar(); lastShip = true; return true; }
      lastShip = !!shipKey;
      const mixKey = q ? q.y : c.weaponSwap || c.menuY;   // X / pad Y / Quest Y: the mixing deck
      if (armed && mixKey && !lastMix && mode === 'map' && !hint && !guest) { lastMix = true; openDeck(); return true; }
      lastMix = !!mixKey;
      if (game.state !== 'run') return false;   // (a button just took us away)
      if (mode === 'story') storyTick(dt);
      size(inVR);
      draw(Math.floor(sinceShow * 2) % 2);
      return true;
    },
  };
}
