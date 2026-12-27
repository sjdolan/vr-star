// ---------------------------------------------------------------------------
// runHud.js - the credits counter shown during a run mission (top right of your view).
// Shows the run's total credits and flashes the last gain ("+8"), brighter gold for on-beat hits.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;

export function createRunHud(ship, ctx) {
  const dist = CONFIG.weapons.convergence;
  const c = document.createElement('canvas'); c.width = 384; c.height = 96;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true }));
  const w = dist * Math.tan(11 * DEG);
  spr.scale.set(w, w / 4, 1);
  spr.position.set(dist * Math.tan(15 * DEG), dist * Math.tan(10.5 * DEG), -dist);
  spr.renderOrder = 1004; spr.visible = false;
  ctx.view.add(spr);

  let total = 0, gain = 0, gainT = 0, bright = false, dirty = true;
  function draw() {
    g.clearRect(0, 0, 384, 96);
    g.textBaseline = 'middle';
    g.textAlign = 'right'; g.font = 'bold 44px system-ui, sans-serif'; g.fillStyle = '#ffe27a';
    g.fillText(`\u00a2 ${Math.round(total)}`, 372, 34);
    if (gainT > 0 && gain > 0) { g.globalAlpha = Math.min(1, gainT * 2); g.font = 'bold 32px system-ui, sans-serif'; g.fillStyle = bright ? '#ffffff' : '#ffd34a'; g.fillText(`+${Math.max(1, Math.round(gain))}`, 372, 74); g.globalAlpha = 1; }
    tex.needsUpdate = true; dirty = false;
  }
  ctx.entities.on('runMoney', ({ amount, total: t }) => {
    total = t;
    if (amount > 0) { gain = gainT > 0 ? gain + amount : amount; gainT = 1.1; bright = amount >= CONFIG.run.money.onBeat; }
    dirty = true;
  });
  return {
    update(dt) {
      const on = !!(ctx.run && ctx.run.inMission) && ctx.game.state === 'playing';
      spr.visible = on && !(ctx.bossHail && ctx.bossHail.talking);
      if (!on) return;
      if (gainT > 0) { gainT -= dt; dirty = true; if (gainT <= 0) gain = 0; }
      if (dirty) draw();
    },
  };
}
