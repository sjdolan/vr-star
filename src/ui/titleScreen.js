// ---------------------------------------------------------------------------
// titleScreen.js - the first thing you see: the game's name, and CAMPAIGN / SKIRMISH / TUTORIAL / CALIBRATE SOUND.
//
//   ctx.game.state is 'title' while it is up. ctx.openTitle() shows it (from the lobby's button), and so does ctx.openMenu(null)
//   (quitting to the menu, leaving the campaign map). A finished skirmish goes to its lobby instead, to show the result.
//   Add ?lobby to the address to start in the skirmish lobby (the test scripts do).
//
//   Up / down (arrows, W / S, d-pad, either stick) and Enter / A / trigger, or click / point at a button.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createMenuPanel } from './menuPanel.js';

const W = 1280, H = 960;

export function createTitleScreen({ ship, camera, element, ctx, audio }) {
  const L = CONFIG.launch, game = ctx.game;
  const load = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  let sel = 0, key = '';

  const ITEMS = ['campaign', 'skirmish', 'tutorial', 'calibrate'];
  const rect = (i) => ({ x: 330, y: 436 + i * 118, w: 620, h: 104 });
  const hit = (p) => ITEMS.findIndex((_, i) => P.inR(rect(i), p));
  const P = createMenuPanel({
    ship, camera, element, W, H, distance: L.panelDistance, widthDeg: L.panelWidthDeg,
    isOpen: () => game.state === 'title' && !(ctx.calibrate && ctx.calibrate.isOpen),
    onClick: (p) => { const i = hit(p); if (i >= 0) { sel = i; choose(); } },
    onHover: (p) => { const i = hit(p); if (i >= 0) sel = i; },
  });

  // ---------------- the picture behind the buttons: a setting sun, a grid and the pulsar's rings (drawn once) ----------------
  const back = document.createElement('canvas'); back.width = W; back.height = H;
  (() => {
    const g = back.getContext('2d'), horizon = 560, cx = W / 2;
    const clip = () => { g.beginPath(); g.roundRect(8, 8, W - 16, H - 16, 28); g.clip(); };
    clip();
    const sky = g.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#07041c'); sky.addColorStop(0.6, '#2a0b4a'); sky.addColorStop(1, '#7a1a6a');
    g.fillStyle = sky; g.fillRect(0, 0, W, horizon);
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.7})`; const r = 0.7 + rnd() * 1.4; g.fillRect(rnd() * W, rnd() * horizon * 0.8, r, r); }
    g.save();   // the sun, cut into bars
    const sun = g.createLinearGradient(0, 130, 0, horizon); sun.addColorStop(0, '#ffe27a'); sun.addColorStop(0.5, '#ff7a5a'); sun.addColorStop(1, '#ff3d9a');
    g.beginPath();
    for (let y = 100, k = 0; y < horizon; k++) { const h = 62 - k * 6.2 > 8 ? 62 - k * 6.2 : 8; g.rect(0, y, W, h); y += h + 3 + k * 1.2; }
    g.clip(); g.fillStyle = sun; g.globalAlpha = 0.9; g.beginPath(); g.arc(cx, 380, 270, 0, 7); g.fill(); g.restore();
    const floor = g.createLinearGradient(0, horizon, 0, H); floor.addColorStop(0, '#3a0b52'); floor.addColorStop(1, '#0a0420');
    g.fillStyle = floor; g.fillRect(0, horizon, W, H - horizon);
    g.strokeStyle = 'rgba(80,220,255,0.55)'; g.lineWidth = 2;
    for (let i = -16; i <= 16; i++) { g.beginPath(); g.moveTo(cx + i * 46, horizon); g.lineTo(cx + i * 260, H); g.stroke(); }
    for (let i = 0; i < 11; i++) { const y = horizon + (H - horizon) * Math.pow(i / 10, 2.1); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    // the title
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const [one, ...rest] = L.title.split(' ');
    const word = (t, y, px, c0, c1, glow) => {
      g.font = `italic 900 ${px}px "Arial Black", Impact, system-ui, sans-serif`;
      const w = g.measureText(t).width; if (w > W - 130) g.font = g.font.replace(`${px}px`, `${Math.floor(px * (W - 130) / w)}px`);
      g.lineJoin = 'round'; g.strokeStyle = '#12052e'; g.lineWidth = 26; g.strokeText(t, cx, y);
      g.shadowColor = glow; g.shadowBlur = 30; g.strokeStyle = glow; g.lineWidth = 8; g.strokeText(t, cx, y); g.shadowBlur = 0;
      const f = g.createLinearGradient(0, y - px / 2, 0, y + px / 2); f.addColorStop(0, '#ffffff'); f.addColorStop(0.48, c0); f.addColorStop(0.52, c1); f.addColorStop(1, '#ffffff');
      g.fillStyle = f; g.fillText(t, cx, y);
    };
    word(one, 138, 150, '#8ff0ff', '#1a8ad0', '#35e0ff');
    if (rest.length) word(rest.join(' '), 290, 150, '#ffb0ee', '#d02a9a', '#ff5cf0');
    g.strokeStyle = '#ff5cf0'; g.lineWidth = 4; g.beginPath(); g.roundRect(8, 8, W - 16, H - 16, 28); g.stroke();
  })();

  function draw() {
    const save = ctx.run && ctx.run.summary(), ms = ctx.rhythm.latencyMs, timed = load('vrstar.rhythmLatency') !== null, learnt = load('vrstar.tutorialDone') === '1';
    const sector = save && CONFIG.run.sectors[save.sectorIdx || 0];
    const k = [sel, !!save, sector && sector.name, ms, timed, learnt].join('|');
    if (k === key) return;
    key = k;
    P.g.clearRect(0, 0, W, H); P.g.drawImage(back, 0, 0);
    const face = {
      campaign: ['CAMPAIGN', save ? `Continue your run${sector && sector.name ? ': ' + sector.name : ''}` : 'Fight your way to the galaxy\'s core', '#ffe27a'],
      skirmish: ['SKIRMISH', 'Pick the ships, teams and map', '#35e0ff'],
      tutorial: ['TUTORIAL', learnt ? 'Fly, and fire on the beat' : 'New here? Start with this', '#5dff8a'],
      calibrate: ['CALIBRATE SOUND', timed ? `Set to ${ms > 0 ? '+' : ''}${ms} ms. Do it again for new headphones` : 'Do this once for your headphones', '#ff8af0'],
    };
    ITEMS.forEach((id, i) => { const [label, sub, color] = face[id]; P.button(rect(i), label, sub, i === sel, color, 44); });
    P.flush();
  }

  function choose() {
    audio.start(); audio.select();
    const id = ITEMS[sel];
    if (id === 'campaign') { P.mesh.visible = false; ctx.openPatchbay(); }
    else if (id === 'skirmish') { P.mesh.visible = false; ctx.openLobby(); }
    else if (id === 'tutorial') { P.mesh.visible = false; ctx.launchMission(CONFIG.tutorial.mission); }
    else { P.mesh.visible = false; ctx.calibrate.open(() => { P.mesh.visible = true; key = ''; P.rearm(); }); }
  }
  let up = false;
  return {
    pointerTarget: P.pointerTarget,
    get sel() { return sel; },
    // Every frame, like the lobby: returns true while the title screen owns the controls.
    update(dt, inVR) {
      const on = game.state === 'title';
      if (on !== up) { up = on; P.mesh.visible = on; if (on) { key = ''; P.rearm(); } }
      if (!on) return false;
      const inp = P.input(ctx.controls, inVR);
      if (inp.y) { sel = (sel + inp.y + ITEMS.length) % ITEMS.length; audio.select(); }
      if (inp.ok) { choose(); return true; }
      P.size(inVR); draw();
      return true;
    },
  };
}
