// ---------------------------------------------------------------------------
// hud.js - the player's own status display, fixed to the ship (so it works in VR).
//   (the SHIELD / HULL / LIVES panel and the squad list are now cockpit instruments: see instruments.js)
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

  // --- Drift mode: "DRIFT" label under the crosshair + a travel-direction marker ---
  // The marker shows where you are really heading. Fly the nose onto it to be going "straight ahead" again.
  const D = CONFIG.drift;
  const lc = document.createElement('canvas');
  lc.width = 256; lc.height = 96;
  const lg = lc.getContext('2d');
  const ltex = new THREE.CanvasTexture(lc);
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: ltex, ...base }));
  const lw = dist * Math.tan(9 * DEG);
  label.scale.set(lw, lw * (96 / 256), 1);
  label.position.set(0, -dist * Math.tan(5.5 * DEG), 0);
  label.renderOrder = 1003;
  label.visible = false;
  hud.add(label);
  let labelKey = '';
  function drawLabel(speed, realigning) {
    const key = `${realigning}|${Math.round(speed / 5)}`;
    if (key === labelKey) return;
    labelKey = key;
    lg.clearRect(0, 0, 256, 96);
    lg.textAlign = 'center'; lg.textBaseline = 'middle';
    lg.fillStyle = realigning ? '#ffd34a' : '#58e6ff';
    lg.font = 'bold 44px system-ui, sans-serif';
    lg.fillText(realigning ? 'REALIGNING' : 'DRIFT', 128, 30);
    if (!realigning) { lg.font = 'bold 28px system-ui, sans-serif'; lg.fillText(`ENGINE OFF  ${Math.round(speed)} m/s`, 128, 72); }
    ltex.needsUpdate = true;
  }
  const mkc = document.createElement('canvas');
  mkc.width = mkc.height = 128;
  const mk = mkc.getContext('2d');
  mk.strokeStyle = '#58e6ff'; mk.lineWidth = 7; mk.lineCap = 'round';
  mk.beginPath(); mk.arc(64, 64, 24, 0, Math.PI * 2); mk.stroke();                 // ring
  mk.beginPath(); mk.moveTo(64, 40); mk.lineTo(64, 18); mk.stroke();               // fin up
  mk.beginPath(); mk.moveTo(40, 64); mk.lineTo(10, 64); mk.stroke();               // wing left
  mk.beginPath(); mk.moveTo(88, 64); mk.lineTo(118, 64); mk.stroke();              // wing right
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(mkc), ...base }));
  const ms = dist * Math.tan(D.markerSizeDeg * DEG);
  marker.scale.set(ms, ms, 1);
  marker.renderOrder = 1003;
  marker.visible = false;
  hud.add(marker);
  const vdir = new THREE.Vector3(), invQ = new THREE.Quaternion();
  function updateDrift(ctx) {
    const s = ctx.flight.state;
    invQ.copy(ctx.ship.quaternion).invert();
    vdir.copy(s.velDir).applyQuaternion(invQ);                         // travel direction in ship space
    const off = Math.acos(Math.max(-1, Math.min(1, -vdir.z))) / DEG;   // degrees off the nose
    const show = s.drift || off > D.showMarkerOffNoseDeg;
    marker.visible = show;
    label.visible = s.drift || s.realigning;
    if (label.visible) drawLabel(s.velSpeed, !s.drift);
    if (!show) return;
    let a = off, behind = vdir.z > 0;
    const edge = D.markerEdgeDeg;
    let ux = vdir.x, uy = vdir.y, ul = Math.hypot(ux, uy);
    if (ul < 1e-4) { ux = 0; uy = 1; ul = 1; }                          // dead behind: pin to the top
    const pinned = behind || a > edge;
    if (pinned) a = edge;
    const r = dist * Math.tan(a * DEG);
    marker.position.set(ux / ul * r, uy / ul * r, 0);
    marker.material.opacity = pinned ? (behind ? (Math.sin(ctx.elapsed * 10) > 0 ? 1 : 0.4) : 0.65) : 1;
  }

  entities.on('playerHit', (e) => {
    if (e.planet) return; // burning in the atmosphere: the heat glow (planet.js) is the cue, not a red flash every tick
    flash = e.hullHit ? 0.5 : 0.3;
    vignetteMat.color.copy(e.hullHit ? red : blue);
    vignetteMat.userData = { peak: e.hullHit ? 0.7 : 0.4 };
  });
  entities.on('playerDestroyed', () => showMessage('Ship Destroyed', '#ff4a3a', 0));
  entities.on('playerRespawn', () => { msg.visible = false; msgHold = false; });
  entities.on('menuOpen', () => { msg.visible = false; msgHold = false; });   // (the lobby / run screens cover the view: no ghost "VICTORY" behind them)
  entities.on('enemyDestroyed', (e) => { if (e.byPlayer) showMessage('Enemy Destroyed', '#7dff6b', 2.2); });
  entities.on('playerReturned', (e) => {
    if (e.teleport) { showMessage(`TELEPORTED: ${e.teleport.label}${e.lives === 1 ? '  (LAST SHIP)' : ''}`, '#9d8bff', 3.5); return; }   // (campaign fleet: run/fleet.js)
    showMessage(e.lives === 1 ? 'LAST LIFE' : `${e.lives} LIVES LEFT`, '#ffd34a', 3);
  });
  entities.on('spectate', () => showMessage('OUT OF LIVES - SPECTATING', '#9fd8ee', 5));
  entities.on('shipOut', (e) => { showMessage(`${e.ship.name} ELIMINATED`, '#7dff6b', 2.5); });
  entities.on('matchOver', (r) => { if (r.outcome === 'win') showMessage('VICTORY', '#5dff8a', 0); else if (r.outcome === 'lose') showMessage('DEFEATED', '#ff6a5a', 0); else showMessage('DRAW', '#ffd34a', 0); });
  entities.on('allyDestroyed', () => showMessage('Wingman Down', '#ffb13a', 2.2));

  return {
    update(dt, ctx) {
      updateDrift(ctx);
      flash = Math.max(0, flash - dt);
      const peak = (vignetteMat.userData && vignetteMat.userData.peak) || 0.5;
      vignette.visible = flash > 0;
      vignetteMat.opacity = peak * Math.min(1, flash / 0.3);
      if (ctx.player.dead && !ctx.player.spectator && !(ctx.match && ctx.match.fade.alpha > 0.05)) { vignetteMat.color.copy(red); vignette.visible = true; vignetteMat.opacity = 0.35; }
      if (!msgHold && msg.visible) { msgTime -= dt; if (msgTime <= 0) msg.visible = false; }
    },
  };
}
