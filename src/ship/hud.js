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
  pc.width = 320; pc.height = 164;
  const pg = pc.getContext('2d');
  const ptex = new THREE.CanvasTexture(pc);
  const panel = new THREE.Sprite(new THREE.SpriteMaterial({ map: ptex, ...base }));
  const pw = dist * Math.tan(15 * DEG);
  panel.scale.set(pw, pw * (164 / 320), 1);
  panel.position.set(-dist * Math.tan(17 * DEG), -dist * Math.tan(13.9 * DEG), 0);
  panel.renderOrder = 1001;
  hud.add(panel);
  let lastKey = '';
  function drawPanel(def, t, lives, out) {
    const key = `${lives}|${out}|${Math.ceil(def.shield)}|${Math.ceil(def.hull)}|${def.shield <= 0 ? (Math.sin(t * 10) > 0) : 0}`;
    if (key === lastKey) return;
    lastKey = key;
    pg.clearRect(0, 0, 320, 164);
    pg.fillStyle = 'rgba(0,10,20,0.45)'; pg.fillRect(0, 0, 320, 164);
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
    if (lives !== undefined) { // LIVES: one pip per life left (a number when there are many)
      pg.font = 'bold 30px system-ui, sans-serif'; pg.textAlign = 'left'; pg.textBaseline = 'middle';
      pg.fillStyle = '#9fe8ff'; pg.fillText('LIVES', 14, 142);
      if (out) { pg.fillStyle = '#ff4a3a'; pg.fillText('OUT - SPECTATING', 112, 142); }
      else if (lives <= 5) for (let i = 0; i < lives; i++) { pg.beginPath(); pg.arc(126 + i * 36, 142, 12, 0, Math.PI * 2); pg.fill(); }
      else pg.fillText(`x ${lives}`, 112, 142);
    }
    ptex.needsUpdate = true;
  }

  // --- Squad panel: the other ships in a multi-ship mode (friends in green, opponents in red) ---
  // One row each: name, a short shield bar over a short hull bar. Only drawn when 2+ AI ships are in the fight.
  const sc = document.createElement('canvas');
  sc.width = 320; sc.height = 144;
  const sg = sc.getContext('2d');
  const stex = new THREE.CanvasTexture(sc);
  const squad = new THREE.Sprite(new THREE.SpriteMaterial({ map: stex, ...base }));
  squad.scale.set(pw, pw * (144 / 320), 1);
  squad.position.set(-dist * Math.tan(17 * DEG), -dist * Math.tan(6.2 * DEG), 0);
  squad.renderOrder = 1001;
  squad.visible = false;
  hud.add(squad);
  let squadKey = '';
  function drawSquad(list) {
    const key = list.map((f) => `${f.name}${f.lives}${f.out ? 'o' : ''}${f.dead ? 'x' : Math.ceil(f.shield) + '.' + Math.ceil(f.hull)}`).join('|');
    if (key === squadKey) return;
    squadKey = key;
    sg.clearRect(0, 0, 320, 144);
    sg.fillStyle = 'rgba(0,10,20,0.45)'; sg.fillRect(0, 0, 320, 144);
    list.forEach((f, i) => {
      const y = 20 + i * 34, friend = f.team === 'player';
      const col = friend ? CONFIG.ally.hudColor : '#ff6a5a';
      sg.textBaseline = 'middle'; sg.textAlign = 'left';
      sg.font = 'bold 22px system-ui, sans-serif'; sg.fillStyle = col;
      sg.fillText(f.name, 10, y);
      if (f.lives !== undefined) { sg.font = 'bold 20px system-ui, sans-serif'; sg.fillStyle = '#9fe8ff'; sg.fillText(`x${f.lives}`, 108, y); sg.font = 'bold 22px system-ui, sans-serif'; sg.fillStyle = col; }
      if (f.out) { sg.fillText('OUT', 150, y); return; }
      if (f.dead) { sg.fillText('DOWN', 150, y); return; }
      sg.strokeStyle = '#4fc8ff'; sg.fillStyle = '#4fc8ff'; sg.lineWidth = 2;
      sg.strokeRect(150, y - 12, 160, 10); sg.fillRect(152, y - 10, Math.max(0, 156 * f.shield / f.maxShield), 6);
      const hc = f.hull / f.maxHull < 0.35 ? '#ff4a3a' : '#ffa31a';
      sg.strokeStyle = hc; sg.fillStyle = hc;
      sg.strokeRect(150, y + 1, 160, 10); sg.fillRect(152, y + 3, Math.max(0, 156 * f.hull / f.maxHull), 6);
    });
    stex.needsUpdate = true;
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
    flash = e.hullHit ? 0.5 : 0.3;
    vignetteMat.color.copy(e.hullHit ? red : blue);
    vignetteMat.userData = { peak: e.hullHit ? 0.7 : 0.4 };
  });
  entities.on('playerDestroyed', () => showMessage('Ship Destroyed', '#ff4a3a', 0));
  entities.on('playerRespawn', () => { msg.visible = false; msgHold = false; });
  entities.on('enemyDestroyed', (e) => { if (e.byPlayer) showMessage('Enemy Destroyed', '#7dff6b', 2.2); });
  entities.on('playerReturned', (e) => showMessage(e.lives === 1 ? 'LAST LIFE' : `${e.lives} LIVES LEFT`, '#ffd34a', 3));
  entities.on('spectate', () => showMessage('OUT OF LIVES - SPECTATING', '#9fd8ee', 5));
  entities.on('shipOut', (e) => { showMessage(`${e.ship.name} ELIMINATED`, '#7dff6b', 2.5); });
  entities.on('matchOver', (r) => { if (r.outcome === 'win') showMessage('VICTORY', '#5dff8a', 0); else if (r.outcome === 'lose') showMessage('DEFEATED', '#ff6a5a', 0); else showMessage('DRAW', '#ffd34a', 0); });
  entities.on('allyDestroyed', () => showMessage('Wingman Down', '#ffb13a', 2.2));

  return {
    update(dt, ctx) {
      drawPanel(ctx.player.defenses, ctx.elapsed, ctx.match && ctx.match.active ? ctx.player.lives : undefined, ctx.player.out);
      const others = ctx.ships ? ctx.ships.filter((s) => s !== ctx.player) : [];
      squad.visible = others.length >= (ctx.match && ctx.match.active ? 1 : 2);
      if (squad.visible) drawSquad(others.slice(0, 4));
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
