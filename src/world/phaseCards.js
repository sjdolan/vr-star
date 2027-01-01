// ---------------------------------------------------------------------------
// phaseCards.js - the big comic-book cards that tell you what a carrier battle is about now (carrierBattle.js): which phase, its name, what to do.
//
//   const cards = createPhaseCards(ctx)
//   cards.prepare(top)     top = this instead of PHASE 1, PHASE 2... (the campaign's showdown). Paints them all, before the battle (a picture painted in mid-flight would be a hitch)
//   cards.show(key)     key: CARDS below. It slams in over your crosshair, stays a few seconds and fades. A card that comes too soon waits for the one before
//   cards.update(dt)    cards.clear()
// Fixed to your ship like the head-up display, so it never moves against the cockpit. Numbers: CONFIG.carrierBattle.cards. Event: 'phaseCard' { key }.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { INK, SPEECH, inked, caption, wrapSpeech, fontsReady } from '../ui/comic.js';

const DEG = Math.PI / 180, W = 1024, H = 448;
const GOLD = ['#fff3a0', '#ffb020'], HOT = ['#ffd0a0', '#ff4a2f'], GREEN = ['#e0ffd0', '#2fd06a'];
const CARDS = {   // top line, name, what to do, colours
  phase1: ['PHASE 1', 'WIN THE SCRAP', 'Shoot down their fighters while the carriers close in', GOLD],
  closing: ['PHASE 1', 'CLOSING IN', 'Our carrier is getting into range for its big guns. Hold off their fighters!', GOLD],
  phase2: ['PHASE 2', 'BIG GUNS', 'Stay out of the lines of fire. Destroy their big guns!', HOT],
  phase3: ['PHASE 3', 'BREAK THE DOMES', 'Their shield is down. Destroy the 3 domes on their carrier!', HOT],
  phase4: ['PHASE 4', 'HIT THE REACTOR', 'Their tunnel is open. Fly in through the green rings!', GREEN],
  defend: ['WARNING', 'OUR REACTOR IS OPEN', 'Keep their fighters out of our tunnel!', HOT],
  escape: ['REACTOR DESTROYED', 'GET OUT!', 'Fly out of the tunnel before it blows', GREEN],
};

export function createPhaseCards(ctx) {
  const C = CONFIG.carrierBattle.cards, pics = {}, wide = 2 * C.distance * Math.tan(C.widthDeg / 2 * DEG);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, fog: false, depthTest: false, depthWrite: false }));
  mesh.position.set(0, C.distance * Math.sin(C.upDeg * DEG), -C.distance * Math.cos(C.upDeg * DEG)); mesh.rotation.x = C.upDeg * DEG; mesh.renderOrder = 1006; mesh.visible = false; mesh.name = 'phaseCard'; mesh.userData.noInk = true;
  ctx.view.add(mesh);
  const line = []; let t = 0, up = null, painted = null;

  function paint([first, name, todo, colours], tex) {
    const top = painted ? first.replace(/^PHASE \d/, painted) : first;
    const g = tex.image.getContext('2d'); g.clearRect(0, 0, W, H);
    g.save(); g.translate(W / 2, 178); g.rotate(-0.025); g.textAlign = 'center'; inked(g, name, 0, 0, 170, ...colours, W - 90); g.restore();
    g.font = `bold 40px ${SPEECH}`; caption(g, top, W / 2 - g.measureText(top).width / 2 - 28, 8, 40);
    let px = 46, rows; do rows = wrapSpeech(g, todo, W - 120, px); while (rows.length > 2 && (px -= 2) > 30);
    const h = rows.length * px * 1.25 + 30, y = 290; g.font = `bold ${px}px ${SPEECH}`; const w = Math.max(...rows.map((r) => g.measureText(r).width)) + 60;
    g.fillStyle = INK; g.globalAlpha = 0.85; g.fillRect((W - w) / 2, y, w, h); g.globalAlpha = 1; g.fillStyle = colours[1]; g.fillRect((W - w) / 2, y, w, 6);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; rows.forEach((r, i) => g.fillText(r, W / 2, y + 20 + px * 1.25 * (i + 0.5)));
    tex.needsUpdate = true; if (!ctx.multiview) ctx.renderer.initTexture(tex);
  }
  function prepare(top = '') {
    if (painted === top) return; painted = top;
    for (const key of Object.keys(CARDS)) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const tex = pics[key] || (pics[key] = new THREE.CanvasTexture(cv)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; paint(CARDS[key], tex); }
    if (document.fonts && document.fonts.status !== 'loaded') fontsReady.then(() => { for (const key of Object.keys(CARDS)) paint(CARDS[key], pics[key]); });
  }
  return {
    get up() { return up; },
    prepare,
    show(key) { if (painted === null) prepare(); line.push(key); },
    clear() { line.length = 0; up = null; mesh.visible = false; },
    update(dt) {
      if (line.length && (!up || t > C.least)) { up = line.shift(); t = 0; mesh.material.map = pics[up]; mesh.material.needsUpdate = true; mesh.visible = true; ctx.entities.emit('phaseCard', { key: up }); }
      if (!up) return;
      t += dt; if (t > C.seconds + 0.5) { up = null; mesh.visible = false; return; }
      const k = Math.min(1, t / 0.16); mesh.scale.setScalar(wide * (1 + 0.5 * (1 - k) * (1 - k) + 0.04 * Math.exp(-t * 9) * Math.sin(t * 40))); mesh.material.opacity = Math.min(k, Math.max(0, (C.seconds + 0.5 - t) / 0.5));
    },
  };
}
