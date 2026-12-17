// ---------------------------------------------------------------------------
// runScreen.js - the run's screens: the sector map and the mission results (a flat panel in front of your eyes, like the lobby).
//
//   ctx.game.state is 'run' while these are showing (the lobby panel hides itself, see launchScreen.js).
//   SECTOR MAP  nodes left to right (patrol / skirmish / elite / boss). The glowing ones are your next choices.
//   RESULTS     after a mission: credits earned, hull, then back to the map - or the end of the run.
//
//   Keyboard: arrows / Tab choose a node, Enter / Space fly it, Esc back to the lobby (the run stays saved). Click works too.
//   Xbox:     d-pad / left stick choose, A fly it / continue, Start or B back to the lobby.
//   Quest:    stick choose, A or trigger fly it, B back; or point the right controller and pull the trigger.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { nodeById } from './map.js';

const DEG = Math.PI / 180;
const W = 1280, H = 960;
const KIND_COL = { patrol: '#35e0ff', skirmish: '#6aa8ff', elite: '#ff9a3a', boss: '#ff4ad8' };
const KIND_MARK = { patrol: 'P', skirmish: 'S', elite: '!', boss: '\u2605' };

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
  let lastNav = 0, lastNavY = 0, lastA = true, lastBack = true, lastB = true;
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
  const launchBtn = { x: 390, y: 820, w: 500, h: 76 };
  const lobbyBtn = { x: 40, y: 820, w: 320, h: 76 };
  const abandonBtn = { x: 920, y: 820, w: 320, h: 76 };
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

  function foeText(kind) {
    const M = R.missions[kind], names = {};
    for (const [s] of M.foes) names[s] = (names[s] || 0) + 1;
    return Object.entries(names).map(([s, n]) => `${n} ${CONFIG.classes.list[s].label}`).join(' + ');
  }

  function drawMap(pulse) {
    const d = run.data, sec = sector(), av = run.available();
    text(sec.name, 40, 62, 56, '#e8f8ff', 'left');
    text(`SECTOR ${d.sectorIdx + 1} of ${R.sectors.length}   -   mission ${d.stats.missions + 1}`, 42, 108, 22, '#7fb6d6', 'left', 'normal');
    // credits and hull
    text(`CREDITS  ${d.money}`, W - 40, 56, 44, '#ffe27a', 'right');
    g.fillStyle = 'rgba(255,255,255,0.12)'; rrect(W - 340, 96, 300, 22, 10); g.fill();
    const hc = d.hullFrac > 0.6 ? '#7dff6b' : d.hullFrac > 0.3 ? '#ffd34a' : '#ff5a4a';
    g.fillStyle = hc; rrect(W - 340, 96, Math.max(10, 300 * d.hullFrac), 22, 10); g.fill();
    text(`HULL ${Math.round(d.hullFrac * 100)}%`, W - 350, 108, 18, '#cfe8ff', 'right');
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
      text(R.missions[n.kind].label, q.x, q.y + r + 22, 17, isAv ? '#e8f8ff' : '#6f8da0', 'center', 'normal');
    }
    // the chosen mission
    const n = av[sel];
    g.fillStyle = 'rgba(53,224,255,0.07)'; rrect(40, 668, W - 80, 128, 16); g.fill();
    if (n) {
      const M = R.missions[n.kind], col = KIND_COL[n.kind];
      text(M.label, 70, 702, 36, col, 'left');
      text(`${M.blurb}`, 70, 740, 22, '#d6ecfa', 'left', 'normal');
      text(`Enemy: ${foeText(n.kind)}${M.allies.length ? `    |    Allies: ${M.allies.length}` : ''}`, 70, 772, 20, '#9fd8ee', 'left', 'normal');
      text(`Win bonus  ${M.bonus}`, W - 70, 702, 30, '#ffe27a', 'right');
      text('+ credits for every hit, more ON the beat', W - 70, 740, 20, '#ffe9a0', 'right', 'normal');
      text('hull damage carries over', W - 70, 772, 20, '#ffb0a0', 'right', 'normal');
    }
    button(launchBtn, 'FLY MISSION', '#35e0ff', false, 44);
    button(lobbyBtn, 'LOBBY', '#7fb6d6', false, 30);
    button(abandonBtn, confirmAbandon ? 'SURE? CLICK AGAIN' : 'ABANDON RUN', '#ff7a6a', false, confirmAbandon ? 24 : 30);
    text('Arrows choose  |  Enter / Space fly  |  Esc lobby (run is saved)  |  Xbox / Quest: stick, A fly, B lobby  |  or click / point + trigger', W / 2, 922, 16, '#9fd8ee', 'center', 'normal');
  }

  function drawResult() {
    const o = run.last, d = run.data;
    const head = o.outcome === 'win' ? (o.victory ? 'RUN COMPLETE' : 'MISSION CLEARED') : o.outcome === 'lose' ? 'RUN OVER' : 'RETREATED';
    const col = o.outcome === 'win' ? '#5dff8a' : o.outcome === 'lose' ? '#ff5a4a' : '#ffd34a';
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
      g.fillStyle = 'rgba(255,226,122,0.12)'; rrect(260, 500, 760, 90, 16); g.fill();
      text('CREDITS', 300, 545, 34, '#ffe27a', 'left'); text(`${d.money}`, 980, 545, 52, '#ffe27a', 'right');
      if (o.outcome === 'win' && !o.victory) text(`${o.repaired > 0.005 ? `Hull repaired +${Math.round(o.repaired * 100)}%  -  ` : 'Hull '}now ${Math.round(o.hullFrac * 100)}%`, W / 2, 640, 26, '#7dff6b', 'center', 'normal');
      if (o.outcome === 'lose') text('Your ship was destroyed. Death ends the run.', W / 2, 640, 26, '#ff9a8a', 'center', 'normal');
      if (o.victory) text('You reached the end of the sector. More sectors come in later builds.', W / 2, 640, 26, '#9fe8b0', 'center', 'normal');
      if (o.outcome !== 'win' || o.victory) {
        const s = d.stats;
        text(`This run:  ${s.missions} missions  |  ${s.kills} kills  |  ${s.earned} credits earned   (best ${run.best.money})`, W / 2, 700, 24, '#bcd6ea', 'center', 'normal');
      }
    }
    if (o.outcome === 'win' && !o.victory) button(contBtn, 'CONTINUE', '#35e0ff', false, 46);
    else if (o.outcome === 'retreat') button(contBtn, 'BACK TO THE MAP', '#35e0ff', false, 40);
    else { button(newBtn, 'NEW RUN', '#35e0ff', sel === 0, 38); button(lobbyBtn2, 'LOBBY', '#7fb6d6', sel === 1, 38); }
    text('Enter / Space / A / click', W / 2, 922, 16, '#9fd8ee', 'center', 'normal');
  }

  function draw(pulse) {
    const d = run.data;
    const key = `${mode}|${sel}|${confirmAbandon}|${pulse}|${d ? d.money + '|' + d.current + '|' + d.hullFrac : ''}|${run.last ? run.last.outcome + run.last.earned : ''}`;
    if (key === drawnKey) return;
    drawnKey = key;
    g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(4,12,28,0.985)'); bg.addColorStop(1, 'rgba(2,6,16,0.985)');
    g.fillStyle = bg; rrect(8, 8, W - 16, H - 16, 28); g.fill();
    g.strokeStyle = mode === 'result' && run.last ? (run.last.outcome === 'win' ? '#5dff8a' : run.last.outcome === 'lose' ? '#ff5a4a' : '#ffd34a') : '#35e0ff'; g.lineWidth = 4; rrect(8, 8, W - 16, H - 16, 28); g.stroke();
    if (mode === 'map') drawMap(pulse); else drawResult();
    tex.needsUpdate = true;
  }

  // --- Actions ---
  function show(m) { mode = m; sel = 0; sinceShow = 0; armed = false; confirmAbandon = false; drawnKey = ''; game.state = 'run'; panel.visible = true; lastA = lastBack = lastB = true; ctx.entities.emit('menuOpen', {}); }
  function toLobby() { panel.visible = false; ctx.openMenu(null); }
  function startNew() { run.abandon(); run.newRun(); show('map'); }
  function fly() {
    const n = run.available()[sel];
    if (!n) return;
    panel.visible = false;
    audio.start();
    run.startMission(n);
  }
  function ok() {
    if (mode === 'map') fly();
    else if (mode === 'result') {
      const o = run.last;
      if (o.outcome === 'win' && !o.victory || o.outcome === 'retreat') { show('map'); tick(); }
      else if (sel === 0) startNew(); else toLobby();
    }
  }
  function back() { if (mode === 'map') toLobby(); else if (mode === 'result') { const o = run.last; if (o.outcome === 'win' && !o.victory || o.outcome === 'retreat') show('map'); else toLobby(); } }
  function move(d) {
    if (mode === 'map') { const n = run.available().length; if (n) { sel = (sel + d + n) % n; confirmAbandon = false; tick(); } }
    else if (mode === 'result' && (run.last.outcome === 'lose' || run.last.victory)) { sel = 1 - sel; tick(); }
  }
  function clickAt(p) {
    if (mode === 'map') {
      const n = nodeAt(p), av = run.available();
      if (n && av.includes(n)) { const i = av.indexOf(n); if (i === sel) fly(); else { sel = i; confirmAbandon = false; tick(); } return; }
      if (inR(launchBtn, p)) fly();
      else if (inR(lobbyBtn, p)) toLobby();
      else if (inR(abandonBtn, p)) { if (confirmAbandon) { run.abandon(); toLobby(); } else { confirmAbandon = true; tick(); } }
    } else if (mode === 'result') {
      const o = run.last;
      if (o.outcome === 'win' && !o.victory || o.outcome === 'retreat') { if (inR(contBtn, p)) ok(); }
      else if (inR(newBtn, p)) { sel = 0; ok(); } else if (inR(lobbyBtn2, p)) { sel = 1; ok(); }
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

  ctx.entities.on('runMissionEnd', () => show('result'));
  ctx.openRun = () => {     // the lobby's RUN button
    if (run.hasSave()) run.resume(); else run.newRun();
    show('map');
  };
  ctx.runScreen = { show };

  return {
    pointerTarget: {
      panel, W, H,
      active: () => game.state === 'run',
      click: (p) => { if (armed) clickAt(p); },
      hover: (p) => { if (mode === 'map') { const n = nodeAt(p), av = run.available(); if (n && av.includes(n)) sel = av.indexOf(n); } },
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
      if (game.state !== 'run') return false;   // (a button just took us away)
      size(inVR);
      draw(Math.floor(sinceShow * 2) % 2);
      return true;
    },
  };
}
