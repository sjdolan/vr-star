// ---------------------------------------------------------------------------
// hud.js - the player's own status display, fixed to the ship (so it works in VR).
//   - a panel low-left of the crosshair with your SHIELD and HULL bars
//   - a coloured edge flash when you are hit (blue = shields took it, red = hull)
//   - a big message in the middle ("Ship Destroyed", "Enemy Destroyed")
// All drawn on top of the scene, like the crosshair.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;

export function createHud(ship, entities) {
  const dist = CONFIG.weapons.convergence;
  const base = { depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true };
  const hud = new THREE.Group();
  hud.position.set(0, 0, -dist);
  ship.add(hud);

  // --- Status panel ---
  const pc = document.createElement('canvas');
  pc.width = 320; pc.height = 128;
  const pg = pc.getContext('2d');
  const ptex = new THREE.CanvasTexture(pc);
  const panel = new THREE.Sprite(new THREE.SpriteMaterial({ map: ptex, ...base }));
  const pw = dist * Math.tan(15 * DEG);
  panel.scale.set(pw, pw * (128 / 320), 1);
  panel.position.set(-dist * Math.tan(17 * DEG), -dist * Math.tan(13 * DEG), 0);
  panel.renderOrder = 1001;
  hud.add(panel);
  let lastKey = '';
  function drawPanel(def, t) {
    const key = `${Math.ceil(def.shield)}|${Math.ceil(def.hull)}|${def.shield <= 0 ? (Math.sin(t * 10) > 0) : 0}`;
    if (key === lastKey) return;
    lastKey = key;
    pg.clearRect(0, 0, 320, 128);
    pg.fillStyle = 'rgba(0,10,20,0.45)'; pg.fillRect(0, 0, 320, 128);
    const row = (y, label, v, max, col, warn) => {
      pg.font = 'bold 30px system-ui, sans-serif'; pg.textAlign = 'left'; pg.textBaseline = 'middle';
      pg.fillStyle = col; pg.strokeStyle = col; pg.lineWidth = 3;
      pg.fillText(label, 14, y);
      pg.strokeRect(112, y - 18, 190, 36);
      pg.fillRect(116, y - 14, Math.max(0, 182 * v / max), 28);
      if (warn) { pg.fillStyle = '#ff4a3a'; pg.textAlign = 'center'; pg.fillText(warn, 207, y); }
    };
    row(36, 'SHIELD', def.shield, def.maxShield, '#4fc8ff', def.shield <= 0 && Math.sin(t * 10) > 0 ? 'DOWN' : '');
    row(92, 'HULL', def.hull, def.maxHull, def.hull / def.maxHull < 0.35 ? '#ff4a3a' : '#ffa31a', '');
    ptex.needsUpdate = true;
  }

  // --- Hit flash: a ring of colour around the edge of your view ---
  const vc = document.createElement('canvas');
  vc.width = vc.height = 256;
  const vg = vc.getContext('2d');
  const grad = vg.createRadialGradient(128, 128, 60, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,0.95)');
  vg.fillStyle = grad; vg.fillRect(0, 0, 256, 256);
  const vignetteMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(vc), color: 0x4fc8ff, opacity: 0, ...base, blending: THREE.AdditiveBlending });
  const vignette = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), vignetteMat);
  vignette.position.set(0, 0, -0.7); // close to the eyes, in front of everything
  vignette.renderOrder = 1100;
  vignette.visible = false;
  ship.add(vignette);
  let flash = 0;
  const blue = new THREE.Color(0x4fc8ff), red = new THREE.Color(0xff2a1a);

  // --- Big centre message ---
  const mc = document.createElement('canvas');
  mc.width = 512; mc.height = 128;
  const mg = mc.getContext('2d');
  const mtex = new THREE.CanvasTexture(mc);
  const msg = new THREE.Sprite(new THREE.SpriteMaterial({ map: mtex, ...base }));
  const mw = dist * Math.tan(30 * DEG);
  msg.scale.set(mw, mw * 0.25, 1);
  msg.position.set(0, dist * Math.tan(9 * DEG), 0);
  msg.renderOrder = 1002;
  msg.visible = false;
  hud.add(msg);
  let msgTime = 0, msgHold = false;
  function showMessage(text, color, seconds) {
    mg.clearRect(0, 0, 512, 128);
    mg.textAlign = 'center'; mg.textBaseline = 'middle';
    let px = 64; // shrink the text until it fits the sprite (long messages used to get cut off at the edges)
    do { mg.font = `bold ${px}px system-ui, sans-serif`; px -= 2; } while (mg.measureText(text).width > 480 && px > 20);
    mg.fillStyle = color; mg.fillText(text, 256, 64);
    mtex.needsUpdate = true;
    msg.visible = true; msgTime = seconds; msgHold = seconds <= 0;
  }

  entities.on('playerHit', (e) => {
    flash = e.hullHit ? 0.5 : 0.3;
    vignetteMat.color.copy(e.hullHit ? red : blue);
    vignetteMat.userData = { peak: e.hullHit ? 0.7 : 0.4 };
  });
  entities.on('playerDestroyed', () => showMessage('Ship Destroyed', '#ff4a3a', 0));
  entities.on('playerRespawn', () => { msg.visible = false; msgHold = false; });
  entities.on('enemyDestroyed', () => showMessage('Enemy Destroyed', '#7dff6b', 2.2));

  return {
    update(dt, ctx) {
      drawPanel(ctx.player.defenses, ctx.elapsed);
      flash = Math.max(0, flash - dt);
      const peak = (vignetteMat.userData && vignetteMat.userData.peak) || 0.5;
      vignette.visible = flash > 0;
      vignetteMat.opacity = peak * Math.min(1, flash / 0.3);
      if (ctx.player.dead) { vignetteMat.color.copy(red); vignette.visible = true; vignetteMat.opacity = 0.35; }
      if (!msgHold && msg.visible) { msgTime -= dt; if (msgTime <= 0) msg.visible = false; }
    },
  };
}
