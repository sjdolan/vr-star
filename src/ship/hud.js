// ---------------------------------------------------------------------------
// hud.js - the player's own status display, fixed to ctx.view: the ship's nose, or a gunner's aim (so it works in VR).
//   (your shield and hull: statusArcs.js; the ship lists and the rest of the dash: instruments.js)
//   - a coloured edge flash when you are hit (blue = shields took it, red = hull): it lights the side the shot came from, with an arrow
//     (two arrows = from behind you). Turn that way to face whoever is shooting. Crashes, and shots from dead ahead, light the whole edge.
//   - a big message in the middle ("Ship Destroyed", "Enemy Destroyed")
// All drawn on top of the scene, like the crosshair.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;

export function createHud(view, entities, ctx) {
  const dist = CONFIG.weapons.convergence;
  const base = { depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true };
  const hud = new THREE.Group();
  hud.position.set(0, 0, -dist);
  view.add(hud);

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
  view.add(vignette);
  let flash = 0;
  const blue = new THREE.Color(0x4fc8ff), red = new THREE.Color(0xff2a1a);

  // --- Where the shot came from: a lobe of the ring, turned to the attacker's side (a few at once, one per attacker) ---
  const HD = CONFIG.hud.hitDirection;
  function lobeTexture(arrows) {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), img = g.createImageData(S, S), half = HD.arcDeg / 2 * DEG * (arrows > 1 ? 1.35 : 1);
    const rIn = 0.7 * Math.tan(HD.innerDeg * DEG) / 1.3, rFull = 0.7 * Math.tan(HD.fullDeg * DEG) / 1.3;   // (plane half-width 1.3 m, 0.7 m from your eyes)
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1, r = Math.hypot(u, v), a = Math.abs(Math.atan2(v, u));
      const k = Math.max(0, Math.min(1, (r - rIn) / (rFull - rIn))) * Math.max(0, 1 - Math.pow(a / half, 2)) * Math.min(1, Math.max(0, (1 - r) * 5));
      const i = (y * S + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = 235 * k;
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.lineCap = g.lineJoin = 'round';   // arrow(s) pointing outward
    for (let n = 0; n < arrows; n++) { const x = S / 2 * (1 + rIn) + 6 + n * 9; g.beginPath(); g.moveTo(x - 7, S / 2 - 11); g.lineTo(x + 3, S / 2); g.lineTo(x - 7, S / 2 + 11); g.stroke(); }
    return new THREE.CanvasTexture(c);
  }
  const lobeTex = [lobeTexture(1), lobeTexture(2)];
  const lobes = Array.from({ length: HD.max }, () => {
    const m = new THREE.Mesh(vignette.geometry, new THREE.MeshBasicMaterial({ map: lobeTex[0], opacity: 0, ...base, blending: THREE.AdditiveBlending }));
    m.position.copy(vignette.position); m.renderOrder = 1101; m.visible = false; view.add(m);
    return { m, t: 0, peak: 0, source: null };
  });
  const hitDir = new THREE.Vector3();
  // Returns true if it showed a side (false: no attacker, or it is right in front of you).
  function showSide(e) {
    const src = e.source && e.source.position ? e.source : null;
    if (!src) return false;
    view.worldToLocal(hitDir.copy(src.position));
    const len = hitDir.length();
    if (len < 1) return false;
    if (Math.acos(Math.max(-1, Math.min(1, -hitDir.z / len))) / DEG < HD.aheadDeg) return false;
    const L = lobes.find((l) => l.t > 0 && l.source === src) || lobes.reduce((a, b) => (b.t < a.t ? b : a));
    const map = lobeTex[hitDir.z > 0 ? 1 : 0];
    L.source = src; L.t = HD.seconds; L.peak = e.hullHit ? HD.hullPeak : HD.shieldPeak;
    L.m.material.map = map; L.m.material.color.copy(e.hullHit ? red : blue);
    L.m.rotation.z = Math.atan2(hitDir.y, hitDir.x);
    return true;
  }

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
    lastWords = null;
    mg.clearRect(0, 0, 512, 128);
    mg.textAlign = 'center'; mg.textBaseline = 'middle';
    let px = 64; // shrink the text until it fits the sprite (long messages used to get cut off at the edges)
    do { mg.font = `bold ${px}px system-ui, sans-serif`; px -= 2; } while (mg.measureText(text).width > 480 && px > 20);
    mg.fillStyle = color; mg.fillText(text, 256, 64);
    mtex.needsUpdate = true;
    msg.visible = true; msgTime = seconds; msgHold = seconds <= 0;
  }

  // A line on the radio (run/people.js): who speaks, then their words on up to three lines
  let lastWords = null;   // the pilot whose words are up
  function showRadio({ speaker, text, color, seconds = 4.5, from = null }) {
    lastWords = from;
    mg.clearRect(0, 0, 512, 128);
    mg.textAlign = 'center'; mg.textBaseline = 'middle';
    mg.fillStyle = color; mg.font = 'bold 28px system-ui, sans-serif'; mg.fillText(speaker, 256, 18);
    mg.fillStyle = '#ffffff'; mg.font = 'bold 26px system-ui, sans-serif';
    const lines = ['']; for (const w of text.split(' ')) { const t = `${lines[lines.length - 1]} ${w}`.trim(); if (mg.measureText(t).width > 490) lines.push(w); else lines[lines.length - 1] = t; }
    lines.slice(0, 3).forEach((ln, i) => mg.fillText(ln, 256, 50 + i * 30));
    mtex.needsUpdate = true;
    msg.visible = true; msgTime = seconds; msgHold = false;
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
    if (ctx.seats && ctx.seats.gunner) { marker.visible = label.visible = false; return; }   // (the autopilot is flying)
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
    if (showSide(e)) return;
    flash = e.hullHit ? 0.5 : 0.3;
    vignetteMat.color.copy(e.hullHit ? red : blue);
    vignetteMat.userData = { peak: e.hullHit ? 0.7 : 0.4 };
  });
  entities.on('playerDestroyed', () => showMessage('Ship Destroyed', '#ff4a3a', 0));
  entities.on('radio', showRadio);
  entities.on('playerRespawn', () => { msg.visible = false; msgHold = false; });
  entities.on('menuOpen', () => { msg.visible = false; msgHold = false; });   // (the lobby / run screens cover the view: no ghost "VICTORY" behind them)
  entities.on('enemyDestroyed', (e) => { if (e.byPlayer && !CONFIG.fx.comic.on) showMessage('Enemy Destroyed', '#7dff6b', 2.2); });
  entities.on('playerReturned', (e) => {
    if (e.pickup) { showMessage(`PICKED UP: ${e.pickup.label}`, '#7dff9a', 3.5); return; }   // (ship/eject.js)
    if (e.teleport) { showMessage(`TELEPORTED: ${e.teleport.label}${e.lives === 1 ? '  (LAST SHIP)' : ''}`, '#9d8bff', 3.5); return; }   // (campaign fleet: run/fleet.js)
    if (ctx.battle && ctx.battle.active) { showMessage(`LAUNCH!  ${e.lives - 1} FIGHTERS LEFT`, '#ffd34a', 3); return; }   // (world/carrierBattle.js)
    showMessage(e.lives === 1 ? 'LAST LIFE' : `${e.lives} LIVES LEFT`, '#ffd34a', 3);
  });
  entities.on('spectate', () => showMessage(ctx.battle && ctx.battle.active ? 'NO FIGHTERS LEFT - WAIT FOR THE NEXT' : 'OUT OF LIVES - SPECTATING', '#9fd8ee', 5));
  entities.on('shipOut', (e) => { showMessage(`${e.ship.name} ELIMINATED`, '#7dff6b', 2.5); });
  entities.on('matchOver', (r) => { if (r.outcome === 'win') showMessage('VICTORY', '#5dff8a', 0); else if (r.outcome === 'lose') showMessage('DEFEATED', '#ff6a5a', 0); else showMessage('DRAW', '#ffd34a', 0); });
  entities.on('allyDestroyed', (e) => (e.limped ? showMessage(`${e.enemy.name} LIMPS HOME`, '#7dff9a', 3) : lastWords !== e.enemy && showMessage('Wingman Down', '#ffb13a', 2.2)));   // (not over the pilot's own last words: radio/chatter.js)
  entities.on('gateOpen', () => showMessage('GET TO THE GATE', '#b98cff', 2.2));   // (it is not over yet: run/departure.js)

  return {
    lobes,   // (for tests)
    update(dt, ctx) {
      updateDrift(ctx);
      flash = Math.max(0, flash - dt);
      for (const L of lobes) {
        L.t = Math.max(0, L.t - dt); if (ctx.game && ctx.game.state !== 'playing') L.t = 0;
        L.m.visible = L.t > 0; L.m.material.opacity = L.peak * Math.min(1, L.t / (HD.seconds * 0.6));
        if (L.t <= 0) L.source = null;
      }
      const peak = (vignetteMat.userData && vignetteMat.userData.peak) || 0.5;
      vignette.visible = flash > 0;
      vignetteMat.opacity = peak * Math.min(1, flash / 0.3);
      if (ctx.player.dead && !ctx.player.spectator && ctx.game.state !== 'duel' && !(ctx.match && ctx.match.fade.alpha > 0.05)) { vignetteMat.color.copy(red); vignette.visible = true; vignetteMat.opacity = 0.35; }
      if (!msgHold && msg.visible) { msgTime -= dt; if (msgTime <= 0) msg.visible = false; }
    },
  };
}
