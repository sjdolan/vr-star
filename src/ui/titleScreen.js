// ---------------------------------------------------------------------------
// titleScreen.js - the first thing you see: the game's name, and CAMPAIGN / SKIRMISH / SINGLE MISSION / DUEL / TUTORIAL / CALIBRATE SOUND / SETTINGS, and who is playing.
//
//   ctx.game.state is 'title' while it is up. ctx.openTitle() shows it (from the lobby's button), and so does ctx.openMenu(null)
//   (quitting to the menu, leaving the campaign map). A finished skirmish goes to its lobby instead, to show the result.
//   Add ?lobby to the address to start in the skirmish lobby (the test scripts do).
//
//   It hangs out in space beyond the canopy, a little above straight ahead (CONFIG.launch.titleSpace).
//
//   Up / down (arrows, W / S, d-pad, either stick) and Enter / A / trigger, or click / point at a button.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createMenuPanel } from './menuPanel.js';
import { createTitleArt } from './titleArt.js';
import { offline } from '../offline/offline.js';

const W = 1280, H = 960, TILT = [-2, 1, -1.2, 0.8, 1, -0.8, -1, 1.2];   // (degrees each caption box is turned)
const OFFLINE = { saving: 'Saving for offline play...', ready: 'Ready to play offline', new: 'New version: reload to play it' };

export function createTitleScreen({ ship, camera, element, ctx, audio }) {
  const L = CONFIG.launch, SP = L.titleSpace, game = ctx.game;
  const load = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  let sel = 0, key = '';

  const ITEMS = ['campaign', 'skirmish', 'single', 'duel', 'tutorial', 'calibrate', 'settings', 'player'];
  const RIGHT = { settings: { x: 880, y: 752, w: 350, h: 78 }, player: { x: 880, y: 844, w: 350, h: 78 } };   // (the boxes on the right)
  const rect = (i) => (RIGHT[ITEMS[i]] || { x: 46 + i * 6, y: 444 + i * 81, w: 410, h: 72 });
  const hit = (p) => ITEMS.findIndex((_, i) => P.inR(rect(i), p));
  const P = createMenuPanel({
    ship, camera, element, W, H, distance: SP.distance, widthDeg: L.panelWidthDeg, outside: SP,
    isOpen: () => game.state === 'title' && !(ctx.calibrate && ctx.calibrate.isOpen),
    onClick: (p) => { const i = hit(p); if (i >= 0) { sel = i; choose(); } },
    onHover: (p) => { const i = hit(p); if (i >= 0) sel = i; },
  });

  const art = createTitleArt(W, H, L.title, () => { key = ''; });   // the comic cover behind the buttons (redrawn when its pieces have loaded)

  function draw() {
    const save = ctx.run && ctx.run.summary(), ms = ctx.rhythm.latencyMs, timed = load('vrstar.rhythmLatency') !== null, learnt = load('vrstar.tutorialDone') === '1';
    const sector = save && CONFIG.run.sectors[save.sectorIdx || 0];
    const who = ctx.profiles.current.name, k = [sel, who, !!save, sector && sector.name, ms, timed, learnt, offline.state].join('|');
    if (k === key) return;
    key = k;
    P.g.clearRect(0, 0, W, H); P.g.drawImage(art.canvas, 0, 0);
    const face = {
      campaign: ['CAMPAIGN', save ? `Continue${sector && sector.name ? ': ' + sector.name : ' your run'}` : 'Fight your way to the galaxy\'s core'],
      skirmish: ['SKIRMISH', 'Pick the ships, teams and map'],
      single: ['SINGLE MISSION', 'Any mission, any fleet'],
      duel: ['TWO PLAYERS', 'Duel another player, or fight the AI together'],
      tutorial: ['TUTORIAL', learnt ? 'Fly, and fire on the beat' : 'New here? Start with this'],
      settings: ['SETTINGS', 'Look, sound, difficulty, VR detail'],
      player: [who, 'Playing now. Press to change player'],
      calibrate: ['CALIBRATE SOUND', timed ? `Set to ${ms > 0 ? '+' : ''}${ms} ms. Redo for new headphones` : 'Do this once for your headphones'],
    };
    if (OFFLINE[offline.state]) art.tag(P.g, 674, 902, OFFLINE[offline.state]);
    ITEMS.forEach((id, i) => { if (i !== sel) art.box(P.g, rect(i), ...face[id], false, TILT[i]); });
    art.box(P.g, rect(sel), ...face[ITEMS[sel]], true, 0);   // the chosen one last, so it lies on top
    P.flush();
  }

  function choose() {
    audio.start(); audio.select();
    const id = ITEMS[sel];
    if (id === 'campaign') { P.mesh.visible = false; ctx.openPatchbay(); }
    else if (id === 'skirmish') { P.mesh.visible = false; ctx.openLobby(); }
    else if (id === 'single') { P.mesh.visible = false; ctx.openSingle(); }
    else if (id === 'settings') { P.mesh.visible = false; ctx.openSettings(); }
    else if (id === 'player') { P.mesh.visible = false; ctx.openPlayers(); }
    else if (id === 'duel') { P.mesh.visible = false; ctx.openDuel(); }
    else if (id === 'tutorial') { P.mesh.visible = false; ctx.loadMission(CONFIG.tutorial.mission); }
    else { P.mesh.visible = false; ctx.calibrate.open(() => { P.mesh.visible = true; key = ''; P.rearm(); }); }
  }
  let up = false;
  return {
    pointerTarget: P.pointerTarget,
    get sel() { return sel; },
    get showing() { return P.mesh.visible; },   // (a PC's view tilts up to it: main.js)
    // Every frame, like the lobby: returns true while the title screen owns the controls.
    update(dt, inVR) {
      const on = game.state === 'title';
      if (on !== up) { up = on; P.mesh.visible = on; if (on) { key = ''; P.rearm(); } }
      if (!on) return false;
      const inp = P.input(ctx.controls, inVR);
      if (inp.y) { sel = (sel + inp.y + ITEMS.length) % ITEMS.length; audio.select(); }
      if (inp.x) { sel = RIGHT[ITEMS[sel]] ? 0 : ITEMS.indexOf('settings'); audio.select(); }   // (across to the boxes on the right, and back)
      if (inp.ok) { choose(); return true; }
      P.size(inVR); draw();
      return true;
    },
  };
}
