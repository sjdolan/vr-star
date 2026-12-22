// ---------------------------------------------------------------------------
// runScreen.js - the run's screens: the sector map and the mission results (a flat panel in front of your eyes, like the lobby).
//
//   ctx.game.state is 'run' while these are showing (the lobby panel hides itself, see launchScreen.js).
//   SECTOR MAP  nodes left to right (patrol / skirmish / elite / boss). The glowing ones are your next choices.
//   RESULTS     after a mission: credits earned, hull, then the reward pick, then back to the map - or the end of the run.
//   REWARD      pick 1 of 3 upgrades (or skip for credits).   TRADER  spend credits on upgrades and a hull repair.
//   REPAIR DOCK a free hull repair, or overhaul one upgrade you own to the next level.
//   HANGAR      (phase 6) the ships you own (pick the one you fly), escorts on / off, The Patch and loaners; STATS = ship overview.
//   CONTACT     (phase 6) a faction contact: do a job for the Authority or the Syndicate (standing + fighters on loan).
//
//   Keyboard: arrows / Tab choose a node, Enter / Space fly it, Esc back to the lobby (the run stays saved). Click works too.
//   Xbox:     d-pad / left stick choose, A fly it / continue, Start or B back to the lobby.
//   Quest:    stick choose, A or trigger fly it, B back; or point the right controller and pull the trigger.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { nodeById } from './map.js';
import { difficultyFor, missionDef, factionShip, factionText } from './missions.js';
import { STORY, storyLines, factionColour, radioLine } from './story.js';
import { ITEMS, ITEM_IDS, CAT_COL, levelName, creditMult } from './items.js';
import { shipLabel } from './fleet.js';

const DEG = Math.PI / 180;
const W = 1280, H = 960;
const KIND_COL = { ambush: '#ff6a4a', aceduel: '#ffb13a', holdline: '#7dff9a', strike: '#ff8a3a', asteroidrun: '#c7a27a', timetrial: '#ff5cf0', mining: '#ffd34a', patrol: '#35e0ff', skirmish: '#6aa8ff', bomber: '#ff7ab8', elite: '#ff9a3a', boss: '#ff4ad8', trader: '#ffe27a', repair: '#7dff6b', contact: '#b59bff', escort: '#7dd8ff', raid: '#ffcf4a', salvage: '#d8b36a', rescue: '#9dff6a' };
const KIND_MARK = { ambush: 'A', aceduel: 'D', holdline: 'H', strike: 'X', asteroidrun: 'R', timetrial: 'T', mining: 'M', patrol: 'P', skirmish: 'S', bomber: 'B', elite: '!', boss: '\u2605', trader: '$', repair: '+', contact: 'F', escort: 'E', raid: 'C', salvage: 'V', rescue: 'L' };

export function createRunScreen({ ship, camera, element, ctx, audio, run, launchScreen }) {
  const L = CONFIG.launch, R = CONFIG.run;
  const game = ctx.game;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat);
  panel.position.set(0, 0, -L.panelDistance); panel.renderOrder = 5000; panel.frustumCulled = false; panel.visible = false;
  ship.add(panel);

  let mode = 'map', sel = 0, sinceShow = 0, armed = false, confirmAbandon = false, drawnKey = '';
  let lastNav = 0, lastNavY = 0, lastA = true, lastBack = true, lastB = true, lastShip = true;
  const tick = () => audio.select();

  function size(inVR) {
    let w = L.panelWidthDeg * DEG;
    w = 2 * L.panelDistance * Math.tan(w / 2);
    if (!inVR) { const visH = 2 * L.panelDistance * Math.tan(camera.fov * DEG / 2); w = Math.min(visH * camera.aspect * 0.88, visH * 0.88 * (W / H)); }
    panel.scale.set(w, w, 1);
  }
  const rrect = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const text = (s, x, y, px, color, align = 'center', weight = 'bold') => { g.font = `${weight} ${px}px system-ui, "Segoe UI", Roboto, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y); };
  const inR = (r, p) => p && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  const button = (r, label, color, on, px = 36) => {
    g.fillStyle = on ? 'rgba(53,224,255,0.30)' : 'rgba(53,224,255,0.10)'; rrect(r.x, r.y, r.w, r.h, 18); g.fill();
    g.strokeStyle = on ? '#ffffff' : color; g.lineWidth = on ? 6 : 3; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
    text(label, r.x + r.w / 2, r.y + r.h / 2 + 2, px, '#ffffff');
  };

  // --- Layout (canvas pixels) ---
  const launchBtn = { x: 520, y: 820, w: 370, h: 76 };
  const lobbyBtn = { x: 40, y: 820, w: 220, h: 76 };
  const abandonBtn = { x: 910, y: 820, w: 330, h: 76 };
  const shipBtn = { x: 280, y: 820, w: 220, h: 76 };   // the HANGAR
  const backBtn = { x: 490, y: 850, w: 300, h: 70 };
  const contBtn = { x: 390, y: 800, w: 500, h: 84 };
  const newBtn = { x: 330, y: 800, w: 300, h: 84 };
  const lobbyBtn2 = { x: 650, y: 800, w: 300, h: 84 };
  const sector = () => R.sectors[run.data.sectorIdx];
  const nodePos = (n) => {
    const rows = run.data.sector.rows.length, dx = (W - 2 * 170) / (rows - 1);
    return { x: 170 + n.row * dx, y: 300 + n.col * 130 };
  };
  const nodeAt = (p) => {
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
    if (M.info) return M.boss ? M.info : factionText(M.info, owner());
    for (const [s0, pilot] of M.foes) {
      const fs = factionShip(s0, owner()), s = fs.ship, FN = fs.faction && CONFIG.factions[fs.faction];
      const lbl = FN && FN.names[s] ? FN.names[s] : CONFIG.classes.list[s].label;
      const k = bigShip(s) ? `${lbl} (scripted)` : `${lbl} (${String(pilot).toUpperCase()})`; names[k] = (names[k] || 0) + 1;
    }
    return Object.entries(names).map(([k, n]) => `${n} ${k}`).join(' + ');
  }
  const hasLevel = (kind) => missionDef(kind, sector()).foes.some(([s]) => !bigShip(s));
  const levelCol = (lv) => ['#7dff9a', '#bfe86a', '#ffd34a', '#ff9a3a', '#ff5a4a'][Math.min(4, lv - 1)];
  function pips(x, y, lv, alpha) {   // five small bars, lit up to the level
    const n = CONFIG.difficulty.levels.length;
    g.globalAlpha = alpha;
    for (let k = 0; k < n; k++) { g.fillStyle = k < lv ? levelCol(lv) : 'rgba(159,220,255,0.2)'; g.fillRect(x - n * 5 + k * 10, y, 8, 12); }
    g.globalAlpha = 1;
  }

  // --- Fleet (phase 6) ---
  function fleetLine() {
    const d = run.data, res = run.reserves().length;
    const parts = [`FLEET ${d.fleet.length}/${R.fleet.max}: ${shipLabel(d.ship)}${res ? ` + ${res}` : ''}${res ? (d.escorts ? ' escorting' : ' in the hangar') : ''}`];
    if (d.patch.length) parts.push(`PATCH ${d.patch.map((w) => w.name).join(', ')}`);
    if (d.loans.length) parts.push(`LOAN ${d.loans.length} (${d.loans[0].left} mission${d.loans[0].left === 1 ? '' : 's'})`);
    parts.push(run.hasTeleporter() ? 'TELEPORTER' : 'no teleporter: death ends the run');
    return parts.join('   |   ');
  }
  function joinText(n) {
    if (!combat(n.kind)) return '';
    const ex = run.fleetExtras();
    if (!ex.length) return '';
    if (missionDef(n.kind, sector()).solo) return `solo mission: your wingmen and other ships sit this one out${run.hasTeleporter() && run.reserves().length ? ' (nobody to teleport into)' : ''}`;
    const sp = run.specFor(n.kind, n.row), j = sp.joined.length, b = sp.benched.length;
    return `with you: ${sp.joined.map((e) => e.name).join(', ')}${b ? `   (${b} sit${b === 1 ? 's' : ''} out: no room)` : ''}`;
  }

  function drawMap(pulse) {
    const d = run.data, sec = sector(), av = run.available();
    text(sec.name, 40, 62, 50, '#e8f8ff', 'left');
    button(shipBtn, 'HANGAR', '#b59bff', false, 30);
    const FN = sec.faction && CONFIG.factions[sec.faction];
    text(`SECTOR ${d.sectorIdx + 1} of ${R.sectors.length}${FN ? `  -  ${FN.short} SPACE` : ''}   -   mission ${d.stats.missions + 1}`, 42, 108, 22, FN ? factionColour(sec.faction) : '#7fb6d6', 'left', 'normal');
    const sd = d.standing || {}, sgn = (v) => (v > 0 ? '+' : '') + (Math.round(v * 2) / 2);
    text(`STANDING   AUTHORITY ${sgn(sd.authority || 0)}   SYNDICATE ${sgn(sd.syndicate || 0)}`, W - 40, 140, 18, '#bcd6ea', 'right', 'normal');
    text(fleetLine(), 42, 140, 18, '#b59bff', 'left', 'normal');
    // credits and hull
    text(`CREDITS  ${d.money}`, W - 40, 56, 44, '#ffe27a', 'right');
    g.fillStyle = 'rgba(255,255,255,0.12)'; rrect(W - 340, 96, 300, 22, 10); g.fill();
    const hc = d.hullFrac > 0.6 ? '#7dff6b' : d.hullFrac > 0.3 ? '#ffd34a' : '#ff5a4a';
    g.fillStyle = hc; rrect(W - 340, 96, Math.max(10, 300 * d.hullFrac), 22, 10); g.fill();
    text(`HULL ${Math.round(d.hullFrac * 100)}%`, W - 350, 108, 18, '#cfe8ff', 'right');
    // the upgrades you carry
    let tx = 40, ty = 172;
    const owned = Object.entries(d.items || {}).filter(([id]) => ITEMS[id]);
    if (!owned.length) text('no upgrades yet: win a mission and pick one', 42, 172, 18, '#5f8aa0', 'left', 'normal');
    for (const [id, l] of owned) {
      const label = `${ITEMS[id].name} ${levelName(l)}`;
      g.font = 'bold 16px system-ui, sans-serif';
      const w = g.measureText(label).width + 22;
      if (tx + w > W - 40) { tx = 40; ty += 32; }
      g.fillStyle = 'rgba(255,255,255,0.07)'; rrect(tx, ty - 13, w, 26, 13); g.fill();
      g.strokeStyle = CAT_COL[ITEMS[id].cat]; g.lineWidth = 2; rrect(tx, ty - 13, w, 26, 13); g.stroke();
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
      g.fillStyle = 'rgba(8,20,36,0.95)'; g.beginPath(); g.arc(q.x, q.y, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = isSel ? '#ffffff' : col; g.lineWidth = isSel ? 9 : isAv ? 5 + pulse * 2 : 3; g.stroke();
      if (isSel) { g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(q.x, q.y, r + 12, 0, Math.PI * 2); g.stroke(); }
      text(n.done ? '\u2713' : KIND_MARK[n.kind], q.x, q.y + 2, n.kind === 'boss' ? 56 : 44, n.done ? '#7dff6b' : col);
      g.globalAlpha = 1;
      text(info(n.kind).label, q.x, q.y + r + 22, 17, isAv ? '#e8f8ff' : '#6f8da0', 'center', 'normal');
      if (combat(n.kind) && hasLevel(n.kind)) { const lv = difficultyFor(n.kind, n.row, sector()); pips(q.x, q.y + r + 33, lv, n.done ? 0.4 : isAv ? 1 : 0.5); }
    }
    // the chosen mission
    const n = av[sel];
    g.fillStyle = 'rgba(53,224,255,0.07)'; rrect(40, 668, W - 80, 128, 16); g.fill();
    if (n && combat(n.kind)) {
      const M = missionDef(n.kind, sector()), col = KIND_COL[n.kind];
      text(M.label, 70, 694, 34, col, 'left');
      text(`${factionText(M.blurb, owner())}`, 70, 725, 20, '#d6ecfa', 'left', 'normal');
      if (M.boss) { const f = sector().faction, good = f && f !== 'choir' ? Math.max(0, (d.standing || {})[f] || 0) : 0; if (good > 0) text(`${CONFIG.factions[f].short} standing +${good}: fewer escorts, and some may defect to you`, W - 70, 694 - 20, 18, '#7dff9a', 'right', 'normal'); }
      text(`${M.foes.length ? 'Enemy: ' : ''}${foeText(n.kind)}${M.allies.length && !M.info ? `    |    Allies: ${M.allies.length}` : ''}`, 70, 752, 20, '#9fd8ee', 'left', 'normal');
      const jn = joinText(n);
      if (jn) text(jn, W - 70, 694 - 20 - (M.boss ? 22 : 0), 18, '#b59bff', 'right', 'normal');
      if (hasLevel(n.kind)) { const lv = difficultyFor(n.kind, n.row, sector()), nm = ['', 'ROOKIE', 'REGULAR', 'VETERAN', 'EXPERT', 'ACE'][lv] || ''; text(`AI level ${lv} of ${CONFIG.difficulty.levels.length}  ${nm}`, 70, 779, 20, levelCol(lv), 'left'); }
      text(`Win bonus  ${M.bonus}`, W - 70, 702, 30, '#ffe27a', 'right');
      text(M.script && ['rings', 'mine'].includes(M.script.type) ? '+ credits for rings / ore, medals for speed' : '+ credits for every hit, more ON the beat', W - 70, 740, 20, '#ffe9a0', 'right', 'normal');
      text('hull damage carries over  |  win = pick an upgrade', W - 70, 772, 20, '#ffb0a0', 'right', 'normal');
    } else if (n) {
      const M = R.nodes[n.kind], col = KIND_COL[n.kind];
      text(M.label, 70, 702, 36, col, 'left');
      text(M.blurb, 70, 740, 22, '#d6ecfa', 'left', 'normal');
      text(n.kind === 'trader' ? 'No fight here. Optional: spend what you earned.' : 'No fight here. One free choice.', 70, 772, 20, '#9fd8ee', 'left', 'normal');
    }
    button(launchBtn, av[sel] && !combat(av[sel].kind) ? 'VISIT' : 'FLY MISSION', '#35e0ff', false, 44);
    button(lobbyBtn, 'LOBBY', '#7fb6d6', false, 30);
    button(abandonBtn, confirmAbandon ? 'SURE? CLICK AGAIN' : 'ABANDON RUN', '#ff7a6a', false, confirmAbandon ? 24 : 30);
    text('Arrows choose  |  Enter / Space fly  |  H / Back / Quest X hangar  |  Esc lobby (run is saved)  |  Xbox / Quest: stick, A fly, B lobby  |  or click / point + trigger', W / 2, 922, 16, '#9fd8ee', 'center', 'normal');
  }

  // after a won mission, a failed one (you got away) or a retreat, the run goes on to the map
  const goesOn = (o) => (o.outcome === 'win' && !o.victory) || o.outcome === 'retreat' || o.outcome === 'fail';
  function drawResult() {
    const o = run.last, d = run.data;
    const head = o.outcome === 'win' ? (o.victory ? 'RUN COMPLETE' : 'MISSION CLEARED') : o.outcome === 'lose' ? 'RUN OVER' : o.outcome === 'fail' ? 'MISSION FAILED' : 'RETREATED';
    const col = o.outcome === 'win' ? '#5dff8a' : o.outcome === 'lose' ? '#ff5a4a' : o.outcome === 'fail' ? '#ff9a3a' : '#ffd34a';
    g.save(); g.shadowColor = col; g.shadowBlur = 24; text(head, W / 2, 110, 84, col); g.restore();
    text(`${o.label}`, W / 2, 180, 30, '#9fd8ee');
    if (o.outcome === 'retreat') text('You left the fight: nothing counts and the mission is still open.', W / 2, 300, 28, '#d6ecfa', 'center', 'normal');
    else {
      const rows = [
        ['Enemies downed', `${o.kills}`],
        ['Hits', `${o.hits}   (${o.onBeat} on the beat, ${o.perfect} perfect)`],
        ['Credits from hits and kills', `${o.earned}`],
        ['Mission bonus', o.outcome === 'win' ? `${o.bonus}` : '0'],
      ];
      rows.forEach(([a, b], i) => { text(a, 300, 270 + i * 54, 28, '#cfe8ff', 'left', 'normal'); text(b, 980, 270 + i * 54, 30, '#ffffff', 'right'); });
      if (o.fleet && o.fleet.length) wrap(o.fleet.join('   |   '), W - 160, 20).slice(0, 2).forEach((ln, i) => text(ln, W / 2, 738 + i * 26, 20, '#d8ccff', 'center', 'normal'));   // (phase 6: ships, wingmen, loans)
      g.fillStyle = 'rgba(255,226,122,0.12)'; rrect(260, 500, 760, 90, 16); g.fill();
      text('CREDITS', 300, 545, 34, '#ffe27a', 'left'); text(`${d.money}`, 980, 545, 52, '#ffe27a', 'right');
      if (o.outcome === 'win' && o.detail) text(o.detail, W / 2, 606, 22, '#ffe27a', 'center', 'normal');
      if (o.outcome === 'win' && !o.victory) text(`${o.repaired > 0.005 ? `Hull repaired +${Math.round(o.repaired * 100)}%  -  ` : 'Hull '}now ${Math.round(o.hullFrac * 100)}%`, W / 2, 640, 26, '#7dff6b', 'center', 'normal');
      if (o.outcome === 'lose') text(run.hasTeleporter() ? 'Your ship was destroyed, with none of your other ships out there to teleport into. The run is over.' : 'Your ship was destroyed. Death ends the run (a TELEPORTER and a 2nd ship flying with you would have saved you).', W / 2, 640, 24, '#ff9a8a', 'center', 'normal');
      if (o.outcome === 'fail') text(`${o.why ? o.why + '  -  ' : ''}You got away: no bonus or upgrade, but the run goes on.`, W / 2, 640, 26, '#ffc08a', 'center', 'normal');
      if (o.victory) text('You reached the core and set the beat free.', W / 2, 640, 26, '#9fe8b0', 'center', 'normal');
      else if (o.outcome === 'win' && o.node.kind === 'boss') text(`Sector cleared. Next: ${sector().name}`, W / 2, 680, 24, '#9fe8b0', 'center', 'normal');
      if (o.outcome === 'lose' || o.victory) {
        const s = d.stats;
        text(`This run:  ${s.missions} missions  |  ${s.kills} kills  |  ${s.earned} credits earned   (best ${run.best.money})`, W / 2, 700, 24, '#bcd6ea', 'center', 'normal');
      }
    }
    if ((o.outcome === 'win' && !o.victory) || o.outcome === 'fail') button(contBtn, 'CONTINUE', '#35e0ff', false, 46);
    else if (o.outcome === 'retreat') button(contBtn, 'BACK TO THE MAP', '#35e0ff', false, 40);
    else { button(newBtn, 'NEW RUN', '#35e0ff', sel === 0, 38); button(lobbyBtn2, 'LOBBY', '#7fb6d6', sel === 1, 38); }
    text('Enter / Space / A / click', W / 2, 922, 16, '#9fd8ee', 'center', 'normal');
  }

  // --- Card screens: reward pick, trader, repair dock ---
  // entries(): what can be chosen on the screen now. { type: 'item' | 'repair' | 'button', id, label, ... }; cards are laid out in a grid, the button sits below.
  function entries() {
    const d = run.data, p = d.pending, out = [];
    if (mode === 'hangar') {
      for (const sh of d.fleet) out.push({ type: 'fleet', id: sh.id, ship: sh.ship, hull: sh.id === d.flag ? d.hullFrac : sh.hull, flag: sh.id === d.flag });
      for (const w of d.patch) out.push({ type: 'wing', w });
      for (const l of d.loans) out.push({ type: 'loan', l });
      out.push({ type: 'button', act: 'escorts', label: `ESCORTS: ${d.escorts ? 'ON' : 'OFF'}` });
      out.push({ type: 'button', act: 'stats', label: 'SHIP STATS' });
      out.push({ type: 'button', act: 'back', label: 'BACK TO MAP' });
      return out;
    }
    if (!p) return out;
    const shipE = (k, price, extra = {}) => ({ type: 'ship', ship: k, price, ...extra });
    if (mode === 'reward') {
      for (const id of p.offers) out.push(id.startsWith('ship:') ? shipE(id.slice(5), 0, { id, free: true }) : { type: 'item', id, level: (d.items[id] || 0) + 1 });
      out.push({ type: 'button', label: `SKIP  (+${R.skipCredits} credits)` });
    } else if (mode === 'shop') {
      p.stock.forEach((e, i) => {
        const price = run.stockPrice(e);
        if (e.id.startsWith('ship:')) out.push(shipE(e.ship, price, { sold: e.sold || (!e.sold && run.fleetFull()), full: !e.sold && run.fleetFull(), index: i }));
        else if (e.id === 'relic:teleporter') out.push({ type: 'relic', price, sold: e.sold, index: i });
        else if (e.id === 'pilot') out.push({ type: 'pilot', pilot: e.pilot, price, sold: e.sold || (!e.sold && d.patch.length >= R.patch.max), index: i });
        else out.push({ type: 'item', id: e.id, level: (d.items[e.id] || 0) + 1, price, sold: e.sold, index: i });
      });
      out.push({ type: 'repair', price: run.repairPrice(), sold: p.repairSold || !run.fleetNeedsRepair(), label: 'HULL REPAIR', lines: [`+${Math.round(R.repairShare * 100)}% hull, every ship`, `yours now ${Math.round(d.hullFrac * 100)}%`] });
      out.push({ type: 'button', label: 'LEAVE' });
    } else if (mode === 'dock') {
      out.push({ type: 'repair', price: 0, sold: !run.fleetNeedsRepair(), label: 'REPAIR HULL', lines: [`+${Math.round(R.dockRepairShare * 100)}% hull, every ship`, `yours now ${Math.round(d.hullFrac * 100)}%`] });
      for (const id of run.upgradableOwned()) out.push({ type: 'item', id, level: d.items[id] + 1, price: 0, overhaul: true });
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
    const cw = Math.min(270, (W - 80 - (cols - 1) * 16) / cols), ch = rows > 1 ? 215 : 300, x0 = (W - (cols * cw + (cols - 1) * 16)) / 2, y0 = rows > 1 ? 215 : 270;
    const btns = list.filter((e) => e.type === 'button'), bw = btns.length > 1 ? 360 : 460, bx0 = (W - (btns.length * bw + (btns.length - 1) * 20)) / 2;
    let i = 0, b = 0;
    for (const e of list) {
      if (e.type === 'button') { e.rect = { x: bx0 + b * (bw + 20), y: 820, w: bw, h: 70 }; b++; }
      else { e.rect = { x: x0 + (i % cols) * (cw + 16), y: y0 + Math.floor(i / cols) * (ch + 16), w: cw, h: ch }; i++; }
    }
  }
  function wrap(str, maxW, px) {
    g.font = `normal ${px}px system-ui, sans-serif`;
    const lines = []; let cur = '';
    for (const w of str.split(' ')) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    return lines;
  }
  // what a card shows: { cat, col, name, sub, subCol, lines, price, priceCol, dim }
  const FLEET_COL = '#b59bff';
  function cardInfo(e) {
    const d = run.data, broke = e.price > d.money;
    const priceOf = () => (e.sold ? (e.full ? 'FLEET FULL' : e.type === 'repair' && !run.fleetNeedsRepair() ? 'FULL' : 'SOLD') : mode === 'reward' ? (e.free ? 'FREE SHIP' : 'PICK') : e.price === 0 ? 'FREE' : `${e.price} cr`);
    const priceCol = e.sold ? '#9aa8b0' : mode === 'shop' && broke ? '#ff7a6a' : '#ffe27a';
    const dim = e.sold || (mode === 'shop' && broke);
    const C = e.ship && CONFIG.classes.list[e.ship];
    if (e.type === 'item') { const it = ITEMS[e.id], owned = d.items[e.id] || 0; return { cat: it.cat, col: CAT_COL[it.cat], name: it.name, sub: owned ? `${levelName(owned)}  \u2192  ${levelName(e.level)}` : `NEW  ${levelName(e.level)}`, subCol: owned ? '#ffd34a' : '#7dff9a', lines: [it.blurb(e.level)], price: priceOf(), priceCol, dim }; }
    if (e.type === 'repair') return { cat: 'HULL', col: CAT_COL.HULL, name: e.label, lines: e.lines, plain: true, price: priceOf(), priceCol, dim };
    if (e.type === 'ship') return { cat: 'SHIPYARD', col: FLEET_COL, name: C.label, sub: `fleet ${d.fleet.length}/${R.fleet.max}`, subCol: '#d8ccff', lines: [C.blurb.replace(/^Corvette\. /, 'Corvette: ')], price: priceOf(), priceCol, dim };
    if (e.type === 'relic') { const T = R.fleet.teleporter; return { cat: 'RELIC', col: '#ff7af0', name: T.name, sub: run.reserves().length ? `${run.reserves().length} ship(s) to jump into` : 'you need a 2nd ship too', subCol: '#ffc8f8', lines: [T.blurb], price: priceOf(), priceCol, dim }; }
    if (e.type === 'pilot') { const w = e.pilot; return { cat: 'PILOT FOR HIRE', col: '#7dff9a', name: w.name, sub: `${shipLabel(w.ship)}  |  ${w.pilot.toUpperCase()}`, subCol: '#c8ffd4', lines: ['joins THE PATCH: flies with you every mission. Shot down = gone for the run'], price: priceOf(), priceCol, dim }; }
    if (e.type === 'fleet') return { cat: e.flag ? 'YOU FLY THIS' : d.escorts ? 'ESCORT (AI)' : 'IN THE HANGAR', col: e.flag ? '#35e0ff' : FLEET_COL, name: C.label, sub: `hull ${Math.round(e.hull * 100)}%`, subCol: e.hull > 0.6 ? '#7dff6b' : e.hull > 0.3 ? '#ffd34a' : '#ff5a4a', lines: [e.flag ? 'your ship' : run.hasTeleporter() ? 'a ship to teleport into' : 'no teleporter: you cannot jump into it'], price: e.flag ? 'FLYING' : 'FLY THIS', priceCol: e.flag ? '#35e0ff' : '#ffe27a', dim: false };
    if (e.type === 'wing') return { cat: 'THE PATCH', col: '#7dff9a', name: e.w.name, sub: `${shipLabel(e.w.ship)}  |  ${e.w.pilot.toUpperCase()}`, subCol: '#c8ffd4', lines: ['wingman: one life, shot down = gone for the run'], price: 'WINGMAN', priceCol: '#7dff9a', dim: false };
    if (e.type === 'loan') return { cat: `ON LOAN: ${CONFIG.factions[e.l.faction].short}`, col: factionColour(e.l.faction), name: shipLabel(e.l.ship), sub: e.l.name, subCol: '#e8f8ff', lines: [`${e.l.left} more combat mission${e.l.left === 1 ? '' : 's'}`], price: 'LOAN', priceCol: factionColour(e.l.faction), dim: false };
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
    const heads = { reward: d.pending && d.pending.from === 'START' ? 'FREE STARTING UPGRADE' : 'CHOOSE AN UPGRADE', shop: 'TRADER', dock: 'REPAIR DOCK', hangar: 'HANGAR', contact: 'FACTION CONTACT' };
    const pm = run.priceMult(), own = sector().faction;
    const subs = {
      reward: d.pending && d.pending.from === 'START' ? 'your free starting upgrade: pick one (or skip for credits)' : `reward for ${d.pending && d.pending.from}: pick one, or skip for credits`,
      shop: `click a card to select it, click again (or Enter / A) to buy${Math.abs(pm - 1) > 0.001 ? `   |   ${CONFIG.factions[own].short} standing: prices ${pm < 1 ? '-' : '+'}${Math.round(Math.abs(1 - pm) * 100)}%` : ''}`,
      dock: 'one free choice: repair (every ship you own), or take an upgrade you own to the next level',
      hangar: `pick the ship you fly  |  ${run.hasTeleporter() ? 'TELEPORTER fitted: when your ship dies you jump into another one flying with you' : 'no TELEPORTER: if your ship dies the run ends (traders sell one)'}`,
      contact: 'two factions want a job done. Helping one costs standing with the other (or decline)',
    };
    const glow = { shop: '#ffe27a', dock: '#7dff6b', hangar: FLEET_COL, contact: FLEET_COL };
    g.save(); g.shadowColor = glow[mode] || '#35e0ff'; g.shadowBlur = 20; text(heads[mode], W / 2, 72, 64, '#e8f8ff'); g.restore();
    text(subs[mode], W / 2, 128, 22, '#9fd8ee', 'center', 'normal');
    if (mode !== 'dock' && mode !== 'contact') text(`CREDITS  ${Math.round(d.money)}`, W - 40, 56, 34, '#ffe27a', 'right');
    if (mode === 'hangar') text(`fleet ${d.fleet.length}/${R.fleet.max}   |   wingmen ${d.patch.length}/${R.patch.max}   |   up to ${R.fleet.maxExtras} of your ships, loaners and wingmen join a mission (your ships first)`, W / 2, 168, 18, '#d8ccff', 'center', 'normal');
    list.forEach((e, i) => {
      const r = e.rect, on = i === sel;
      if (e.type === 'button') { button(r, e.label, '#7fb6d6', on, 28); return; }
      const c = cardInfo(e), a0 = c.dim ? 0.45 : 1;
      g.globalAlpha = a0;
      g.fillStyle = on ? 'rgba(53,224,255,0.20)' : 'rgba(20,50,80,0.75)'; rrect(r.x, r.y, r.w, r.h, 18); g.fill();
      g.strokeStyle = on ? '#ffffff' : c.col; g.lineWidth = on ? 6 : 3; rrect(r.x, r.y, r.w, r.h, 18); g.stroke();
      g.fillStyle = c.col; g.globalAlpha = a0 * 0.3; rrect(r.x + 4, r.y + 4, r.w - 8, 32, 12); g.fill(); g.globalAlpha = a0;
      text(c.cat, r.x + r.w / 2, r.y + 21, 16, '#ffffff');
      const nl = wrap(c.name, r.w - 24, 24);
      nl.forEach((ln, k) => text(ln, r.x + r.w / 2, r.y + 62 + k * 28, 24, '#ffffff'));
      let y = r.y + 62 + nl.length * 28 + 8;
      if (c.sub) { text(c.sub, r.x + r.w / 2, y, 18, c.subCol); y += 28; }
      const yMax = r.y + r.h - 58;   // (keep clear of the price)
      for (const para of c.lines) for (const ln of wrap(para, r.w - 28, 17)) { if (y > yMax) break; text(ln, r.x + r.w / 2, y + (c.plain ? 6 : 0), c.plain ? 20 : 17, '#cfe8ff', 'center', 'normal'); y += c.plain ? 28 : 22; }
      text(c.price, r.x + r.w / 2, r.y + r.h - 28, c.price.length > 9 ? 22 : 30, c.priceCol);
      g.globalAlpha = 1;
    });
  }

  // --- Ship overview: the stats (base -> now, with your upgrades) and every upgrade you could carry ---
  function readStats() {
    const d = ctx.player.defenses, C = CONFIG.classes.list[run.data.ship] || {};
    const m = (o, k) => (o && o[k]) || 1;
    return [
      ['Shields', d.maxShield * m(C.defenses, 'maxShield'), '', 0],
      ['Hull', d.maxHull * m(C.defenses, 'maxHull'), '', 0],
      ['Shield recharge', CONFIG.defenses.rechargeRate, ' /s', 1],
      ['Recharge starts after', CONFIG.defenses.rechargeDelay, ' s', 1],
      ['Turn rate (pitch)', CONFIG.flight.maxPitchRate * m(C.flight, 'maxPitchRate'), ' deg/s', 0],
      ['Afterburner boost', CONFIG.flight.boostMultiplier * m(C.flight, 'boostMultiplier'), 'x', 2],
      ['Thruster power', CONFIG.thrusters.accel * m(C.thrusters, 'accel'), '', 1],
      ['On-beat shot damage', CONFIG.weapons.damage * CONFIG.rhythm.damageMult * m(C.weapons, 'damage'), '', 1],
      ['Cannon auto-aim cone', CONFIG.weapons.gimbal.coneDeg, ' deg', 0],
      ['Beat window (+/-)', CONFIG.rhythm.window * 1000, ' ms', 0],
      ['PERFECT window (+/-)', CONFIG.rhythm.perfect * 1000, ' ms', 0],
      ['Repair per kill (hull)', CONFIG.duel.killRepair.hull, '', 0],
      ['Credit bonus', creditMult(run.data.items) * 100 - 100, ' %', 0],
    ];
  }
  function shipStats() {
    ctx.items.restore();
    const base = readStats();
    ctx.items.apply(run.data.items);
    const now = readStats();
    ctx.items.restore();
    return base.map((b, i) => ({ label: b[0], unit: b[2], dp: b[3], base: b[1], now: now[i][1] }));
  }
  function drawShip() {
    const d = run.data, C = CONFIG.classes.list[d.ship] || { label: d.ship };
    g.save(); g.shadowColor = '#35e0ff'; g.shadowBlur = 20; text('SHIP OVERVIEW', 40, 62, 56, '#e8f8ff', 'left'); g.restore();
    text(`${C.label || d.ship.toUpperCase()}   -   ${Object.values(d.items || {}).reduce((a, b) => a + b, 0)} upgrade level(s) fitted`, 42, 108, 22, '#7fb6d6', 'left', 'normal');
    text(`CREDITS  ${Math.round(d.money)}`, W - 40, 56, 44, '#ffe27a', 'right');
    const hc = d.hullFrac > 0.6 ? '#7dff6b' : d.hullFrac > 0.3 ? '#ffd34a' : '#ff5a4a';
    g.fillStyle = 'rgba(255,255,255,0.12)'; rrect(W - 340, 96, 300, 22, 10); g.fill();
    g.fillStyle = hc; rrect(W - 340, 96, Math.max(10, 300 * d.hullFrac), 22, 10); g.fill();
    text(`HULL ${Math.round(d.hullFrac * 100)}%`, W - 350, 108, 18, '#cfe8ff', 'right');
    // stats
    g.fillStyle = 'rgba(53,224,255,0.07)'; rrect(40, 150, 600, 680, 16); g.fill();
    text('STATS   (base  \u2192  now)', 70, 182, 26, '#35e0ff', 'left');
    const fmt = (v, dp) => (dp ? v.toFixed(dp) : String(Math.round(v)));
    shipStats().forEach((s, i) => {
      const y = 232 + i * 44, up = Math.abs(s.now - s.base) > 1e-6, better = s.label === 'Recharge starts after' ? s.now < s.base : s.now > s.base;
      text(s.label, 70, y, 22, '#d6ecfa', 'left', 'normal');
      text(fmt(s.base, s.dp) + s.unit, 400, y, 22, '#8aa8b8', 'right', 'normal');
      text(up ? '\u2192' : '', 425, y, 22, '#7dff9a');
      text(fmt(s.now, s.dp) + s.unit, 610, y, 24, up ? (better ? '#7dff9a' : '#ff9a7a') : '#d6ecfa', 'right');
    });
    // upgrades
    g.fillStyle = 'rgba(53,224,255,0.07)'; rrect(660, 150, 580, 680, 16); g.fill();
    text('UPGRADES', 690, 182, 26, '#35e0ff', 'left');
    ITEM_IDS.forEach((id, i) => {
      const y = 228 + i * 54, l = (d.items || {})[id] || 0, it = ITEMS[id];
      g.globalAlpha = l ? 1 : 0.45;
      text(it.name, 690, y - 8, 20, l ? CAT_COL[it.cat] : '#8aa8b8', 'left');
      for (let k = 0; k < R.maxLevel; k++) { g.fillStyle = k < l ? CAT_COL[it.cat] : 'rgba(159,220,255,0.2)'; rrect(1130 + k * 52, y - 20, 46, 20, 8); g.fill(); }
      text(l ? `${levelName(l)}: ${it.blurb(l)}` : 'not fitted', 690, y + 14, 16, '#cfe8ff', 'left', 'normal');
      g.globalAlpha = 1;
    });
    button(backBtn, 'BACK TO HANGAR', '#35e0ff', false, 30);
    text('Enter / Esc / H / Back / click to return', W / 2, 940, 16, '#9fd8ee', 'center', 'normal');
  }

  function draw(pulse) {
    const d = run.data;
    const key = `${mode}|${sel}|${confirmAbandon}|${pulse}|${story ? story.id + story.shown : ''}|${d ? d.money + '|' + d.current + '|' + d.hullFrac + '|' + JSON.stringify(d.pending) + JSON.stringify(d.items) + JSON.stringify(d.fleet) + d.flag + d.escorts + d.patch.length + d.loans.length : ''}|${run.last ? run.last.outcome + run.last.earned : ''}`;
    if (key === drawnKey) return;
    drawnKey = key;
    g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(4,12,28,0.985)'); bg.addColorStop(1, 'rgba(2,6,16,0.985)');
    g.fillStyle = bg; rrect(8, 8, W - 16, H - 16, 28); g.fill();
    g.strokeStyle = mode === 'story' && story ? factionColour(STORY[story.id].faction) : mode === 'result' && run.last ? (run.last.outcome === 'win' ? '#5dff8a' : run.last.outcome === 'lose' ? '#ff5a4a' : '#ffd34a') : mode === 'shop' ? '#ffe27a' : mode === 'dock' ? '#7dff6b' : mode === 'hangar' || mode === 'contact' ? '#b59bff' : '#35e0ff'; g.lineWidth = 4; rrect(8, 8, W - 16, H - 16, 28); g.stroke();
    if (mode === 'map') drawMap(pulse); else if (mode === 'ship') drawShip(); else if (mode === 'result') drawResult(); else if (mode === 'story') drawStory(); else drawCards();
    tex.needsUpdate = true;
  }

  // --- Story cards (run/story.js): a radio message, one line at a time; Enter / A shows the rest, then goes on ---
  let story = null;           // { ids, i, id, lines, shown, t, then }
  const payBtn = { x: 330, y: 800, w: 300, h: 84 }, refuseBtn = { x: 650, y: 800, w: 300, h: 84 }, storyBtn = { x: 440, y: 800, w: 400, h: 84 };
  const LINE_GAP = 1.5;       // seconds between lines
  function playStory(ids, then) {
    ids = ids.filter((id) => STORY[id]);
    if (!ids.length) { then(); return; }
    story = { ids, i: 0, then };
    openCard();
    show('story');
  }
  function openCard() { const id = story.ids[story.i]; story.id = id; story.lines = storyLines(id, run.data); story.shown = 0; story.t = LINE_GAP; }
  function storyTick(dt) {
    if (!story || story.shown >= story.lines.length) return;
    story.t += dt;
    if (story.t >= LINE_GAP) { story.t = 0; story.shown++; radioLine(audio.rig && audio.rig(), story.shown >= story.lines.length); }
  }
  function storyOk(skip = false) {
    if (!story) return;
    if (story.shown < story.lines.length && !skip) { story.shown = story.lines.length; radioLine(audio.rig && audio.rig(), true); return; }   // show the rest at once
    const card = STORY[story.id];
    if (card.choice === 'offer') {
      if (!run.answerOffer(sel === 0)) { audio.misfire && audio.misfire(); return; }   // (not enough credits to pay)
    }
    tick();
    if (story.i + 1 < story.ids.length) { story.i++; openCard(); sel = 0; drawnKey = ''; return; }
    const then = story.then; story = null; then();
  }
  function drawStory() {
    const card = STORY[story.id], col = factionColour(card.faction), FN = CONFIG.factions[card.faction];
    text('INCOMING TRANSMISSION', W / 2, 70, 26, '#9fd8ee', 'center', 'normal');
    // the speaker: a badge in the faction's colour
    g.save(); g.shadowColor = col; g.shadowBlur = 24;
    g.fillStyle = 'rgba(8,20,36,0.95)'; g.beginPath(); g.arc(150, 200, 70, 0, Math.PI * 2); g.fill();
    g.strokeStyle = col; g.lineWidth = 6; g.stroke(); g.restore();
    text(card.speaker.replace(/^THE /, '')[0], 150, 204, 70, col);
    text(card.speaker, 250, 178, 48, '#ffffff', 'left');
    text(FN ? FN.label : '', 252, 228, 22, col, 'left', 'normal');
    // the lines so far (a little static flicker on the newest)
    let y = 330;
    for (let i = 0; i < story.shown; i++) {
      for (const ln of wrap(story.lines[i], W - 240, 30)) { text(ln, 120, y, 30, i === story.shown - 1 ? '#ffffff' : '#bcd6ea', 'left', 'normal'); y += 40; }
      y += 16;
    }
    if (story.shown < story.lines.length) text('\u25cf \u25cf \u25cf', 120, y, 24, col, 'left');
    const all = story.shown >= story.lines.length;
    if (card.choice === 'offer' && all) {
      const O = R.standing.offer, can = run.data.money >= O.price;
      button(payBtn, `PAY ${O.price} CR`, can ? '#ffe27a' : '#6f6a50', sel === 0, 30);
      button(refuseBtn, 'REFUSE', '#ff7a6a', sel === 1, 30);
      text(`credits ${Math.round(run.data.money)}${can ? '' : '  (not enough to pay)'}   |   pay: Syndicate +${O.pay.syndicate}, Authority ${O.pay.authority}   |   refuse: Syndicate ${O.refuse.syndicate}, Authority +${O.refuse.authority}`, W / 2, 760, 18, '#bcd6ea', 'center', 'normal');
    } else button(storyBtn, all ? (story.i + 1 < story.ids.length ? 'NEXT' : 'CONTINUE') : 'SKIP', '#35e0ff', true, 34);
    text('Enter / Space / A / click', W / 2, 922, 16, '#9fd8ee', 'center', 'normal');
  }

  const cardMode = () => ['reward', 'shop', 'dock', 'contact', 'hangar'].includes(mode);
  // --- Actions ---
  function show(m) { mode = m; sel = 0; sinceShow = 0; armed = false; confirmAbandon = false; drawnKey = ''; game.state = 'run'; panel.visible = true; lastA = lastBack = lastB = true; ctx.entities.emit('menuOpen', {}); }
  // (a story card waiting? then a reward, shop or dock? else the map)
  const showNext = () => { const id = run.nextStory(); if (id) { playStory([id], () => { run.doneStory(); showNext(); }); return; } show(run.data.pending ? run.data.pending.type : 'map'); };
  function toLobby() { panel.visible = false; ctx.openMenu(null); }
  function startNew() { run.abandon(); run.newRun(); showNext(); }   // (story cards and the free starting upgrade first, as from the lobby)
  function fly() {
    const n = run.available()[sel];
    if (!n) return;
    if (!combat(n.kind)) { tick(); run.visit(n); showNext(); return; }   // a trader or repair dock: no fight
    const go = () => { panel.visible = false; audio.start(); run.startMission(n); };
    if (n.kind === 'boss' && STORY['boss_' + sector().id]) { audio.start(); playStory(['boss_' + sector().id], go); return; }   // the boss's taunt first
    go();
  }
  function pick() {   // activate the selected entry of a card screen
    const list = entries(), e = list[sel];
    if (!e) return;
    const stay = () => { drawnKey = ''; const l2 = entries(); if (sel >= l2.length) sel = l2.length - 1; };
    if (mode === 'reward') { run.takeReward(e.type === 'button' ? null : e.id);   // (an upgrade or a boss's free ship; the button = skip)
      tick(); show('map'); return; }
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
    if (mode === 'hangar') {
      if (e.type === 'button') {
        if (e.act === 'escorts') { run.setEscorts(!run.data.escorts); tick(); stay(); }
        else if (e.act === 'stats') { tick(); show('ship'); }
        else { tick(); show('map'); }
        return;
      }
      if (e.type === 'fleet' && run.setFlag(e.id)) { tick(); stay(); }
    }
  }
  function ok() {
    if (mode === 'story') { storyOk(); return; }
    if (mode === 'ship') { tick(); show('hangar'); return; }
    if (mode === 'map') fly();
    else if (mode === 'result') {
      const o = run.last;
      if (goesOn(o)) { showNext(); tick(); }
      else if (sel === 0) startNew(); else toLobby();
    } else pick();
  }
  function back() {
    if (mode === 'story') { if (!STORY[story.id].choice) storyOk(true); return; }
    if (mode === 'ship') { tick(); show('hangar'); return; }
    if (mode === 'hangar') { tick(); show('map'); return; }
    if (mode === 'map') toLobby();
    else if (mode === 'result') { const o = run.last; if (goesOn(o)) showNext(); else toLobby(); }
    else if (mode === 'shop' || mode === 'dock' || mode === 'contact') { run.leave(); show('map'); }   // (a reward cannot be backed out of: pick or skip)
  }
  function move(d) {
    if (mode === 'story') { if (story && story.shown >= story.lines.length && STORY[story.id].choice) { sel = 1 - sel; tick(); } return; }
    if (mode === 'map') { const n = run.available().length; if (n) { sel = (sel + d + n) % n; confirmAbandon = false; tick(); } }
    else if (mode === 'result' && (run.last.outcome === 'lose' || run.last.victory)) { sel = 1 - sel; tick(); }
    else if (cardMode()) { const n = entries().length; if (n) { sel = (sel + d + n) % n; tick(); } }
  }
  function clickAt(p) {
    if (mode === 'story') { if (story && STORY[story.id].choice && story.shown >= story.lines.length) { if (inR(payBtn, p)) { sel = 0; storyOk(); } else if (inR(refuseBtn, p)) { sel = 1; storyOk(); } } else storyOk(); return; }
    if (mode === 'map') {
      const n = nodeAt(p), av = run.available();
      if (n && av.includes(n)) { const i = av.indexOf(n); if (i === sel) fly(); else { sel = i; confirmAbandon = false; tick(); } return; }
      if (inR(shipBtn, p)) { tick(); show('hangar'); return; }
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
      if (i === sel || list[i].type === 'button') { sel = i; pick(); } else { sel = i; tick(); }
    }
  }

  // --- Input: keyboard, mouse, pad, Quest ---
  window.addEventListener('keydown', (e) => {
    if (game.state !== 'run' || e.repeat || !armed) return;
    if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') move(-1);
    else if (e.code === 'ArrowDown' || e.code === 'ArrowRight' || e.code === 'Tab') { e.preventDefault(); move(1); }
    else if (e.code === 'Enter' || e.code === 'Space') ok();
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

  ctx.entities.on('runMissionEnd', (o) => { if (o.story && o.story.length) playStory(o.story, () => show('result')); else show('result'); });   // (a boss's last words, then the results)
  ctx.openRun = () => {     // the lobby's RUN button
    if (run.hasSave()) run.resume(); else run.newRun();
    showNext();
  };
  ctx.runScreen = { show, get mode() { return mode; }, get sel() { return sel; }, get story() { return story; } };

  return {
    pointerTarget: {
      panel, W, H,
      active: () => game.state === 'run',
      click: (p) => { if (armed) clickAt(p); },
      hover: (p) => { if (cardMode()) { const list = entries(); layout(list); const i = list.findIndex((e) => inR(e.rect, p)); if (i >= 0) sel = i; } else if (mode === 'map') { const n = nodeAt(p), av = run.available(); if (n && av.includes(n)) sel = av.indexOf(n); } },
    },
    // Every frame, like the launch screen: returns true while these screens own the controls.
    update(dt, inVR) {
      if (game.state !== 'run') { panel.visible = false; return false; }
      sinceShow += dt;
      const c = ctx.controls, q = inVR && c.xr ? c.xr : null;
      if (sinceShow > L.armDelay && !c.menuA && !(inVR ? false : c.keyLaunch)) armed = true;   // let go of the buttons first
      const nav = Math.abs(c.menuNav) > 0.6 ? Math.sign(c.menuNav) : 0;
      if (armed && nav && nav !== lastNav) move(nav);
      lastNav = nav;
      const navY = Math.abs(c.menuNavY) > 0.6 ? Math.sign(c.menuNavY) : 0;
      if (armed && navY && navY !== lastNavY) move(-navY);
      lastNavY = navY;
      if (armed && c.menuA && !lastA) ok();
      lastA = !!c.menuA;
      const backBtn = c.pauseToggle || (q ? q.b : c.driftToggle);
      if (armed && backBtn && !lastBack) back();
      lastBack = !!backBtn;
      const shipKey = q ? q.x : c.helpToggle;   // H / pad Back / Quest X: the ship overview
      if (armed && shipKey && !lastShip && (mode === 'map' || mode === 'ship' || mode === 'hangar')) { tick(); show(mode === 'map' ? 'hangar' : 'map'); lastShip = true; return true; }
      lastShip = !!shipKey;
      if (game.state !== 'run') return false;   // (a button just took us away)
      if (mode === 'story') storyTick(dt);
      size(inVR);
      draw(Math.floor(sinceShow * 2) % 2);
      return true;
    },
  };
}
