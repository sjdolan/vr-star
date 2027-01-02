// ---------------------------------------------------------------------------
// shipPicture.js - a still picture of a ship for the campaign hangar, taken from its real 3D model.
//
//   const pictures = createShipPictures(ctx, w, h);   pictures.get(cls, faction, view) -> a canvas (w x h, clear background)
//   view: 'front' (it comes towards you) or 'behind' (it flies away, up and to the right)
// The model is built, photographed once and thrown away; the picture is kept, so the hangar costs nothing per frame (Quest).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { buildShipModel } from '../enemies/buildShip.js';
import { paintShip } from '../ship/paint.js';
import { carrierModel } from '../world/carrierModels.js';

const VIEWS = { front: new THREE.Vector3(-0.62, 0.4, -0.85).normalize(), behind: new THREE.Vector3(0.6, 0.6, 0.75).normalize(), carrier: new THREE.Vector3(0.8, 0.42, 0.55).normalize() };   // from a little to one side and above

// A photo of one model on a clear background, w x h (frame = the .frame of an earlier photo, to take this one from the very same spot)
function photograph(ctx, w, h, root, view, frame = null) {
    // (the BOTH EYES trial renderer cannot hand its pixels back straight away: borrow a small standard one for the photo)
    const renderer = ctx.multiview ? new THREE.WebGLRenderer({ antialias: false }) : ctx.renderer, ink = ctx.ink, W = w * 2, H = h * 2;   // (taken at twice the size, then shrunk: smoother edges)
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xbfd0ff, 0x2a2440, 1.5));
    const sun = new THREE.DirectionalLight(0xfff0dd, 2.6); sun.position.set(-0.3, 0.9, -0.6); scene.add(sun);
    root.visible = true; scene.add(root); scene.updateMatrixWorld(true);

    // frame it by the ship's real outline as the camera sees it (its box would leave a small ship in a big empty frame)
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
    cam.position.copy(VIEWS[view]).multiplyScalar(400); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
    const seen = new THREE.Box3(), p = new THREE.Vector3(), m = new THREE.Matrix4();
    if (!frame) root.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const at = o.geometry.attributes.position; m.multiplyMatrices(cam.matrixWorldInverse, o.matrixWorld);
      for (let i = 0; i < at.count; i++) seen.expandByPoint(p.fromBufferAttribute(at, i).applyMatrix4(m));
    });
    const size = seen.getSize(new THREE.Vector3()), { mid, half } = frame || { mid: seen.getCenter(new THREE.Vector3()), half: Math.max(size.y, size.x * H / W) / 2 * 1.12 };   // (a little air all round)
    cam.top = mid.y + half; cam.bottom = mid.y - half; cam.right = mid.x + half * W / H; cam.left = mid.x - half * W / H; cam.updateProjectionMatrix();

    const forget = ink && ink.dress ? ink.dress(root) : null;   // the comic ink look, if it is on
    const target = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
    target.texture.colorSpace = THREE.SRGBColorSpace;
    const was = { xr: renderer.xr.enabled, target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
    const px = new Uint8Array(W * H * 4);
    try {
      renderer.xr.enabled = false;
      renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear();
      renderer.render(scene, cam);
      renderer.readRenderTargetPixels(target, 0, 0, W, H, px);
    } finally {
      renderer.setRenderTarget(was.target); renderer.setClearColor(was.color, was.alpha); renderer.xr.enabled = was.xr;
      if (forget) forget();
      target.dispose();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });   // (graphics memory only: a shared shape is simply uploaded again)
      if (ctx.multiview) { renderer.dispose(); renderer.forceContextLoss(); }
    }
    const big = document.createElement('canvas'); big.width = W; big.height = H;
    const img = new ImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);   // (the graphics card's rows run bottom to top)
    big.getContext('2d').putImageData(img, 0, 0);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, w, h);
    out.frame = { mid, half };
    return out;
}

export function createShipPictures(ctx, w, h) {
  const cache = new Map();
  const shoot = (cls, faction, view, look) => { const { root } = buildShipModel(cls, { ally: true, color: CONFIG.ally.boltColor, faction: faction && faction !== 'collective' ? faction : null, paint: faction }); if (look) paintShip(root, look); return photograph(ctx, w, h, root, view); };   // (look: your own colours, ship/style.js)
  const keyOf = (cls, faction, view, look) => `${look || ''}|${cls}|${faction || ''}|${ctx.ink && ctx.ink.on ? 'ink' : ''}|${view}`;
  return {
    has: (cls, faction = null, view = 'front', look = null) => cache.has(keyOf(cls, faction, view, look)),   // taken already? (get takes it on the spot: a few milliseconds)
    get(cls, faction = null, view = 'front', look = null) {
      const key = keyOf(cls, faction, view, look);
      if (!cache.has(key)) {
        let pic = null;
        try { pic = shoot(cls, faction, view, look); } catch (e) { console.warn('no picture of', cls, e); }
        cache.set(key, pic);
      }
      return cache.get(key);
    },
  };
}

// The Loop Station with the main parts it has so far (run/carrierBuild.js); the ones still missing are there as a faint blue shape
export function createCarrierPictures(ctx, w, h) {
  const cache = new Map(), ALL = ['engine', 'domes', 'guns'];
  const shoot = (without, frame) => { const it = carrierModel('collective', CONFIG.lobby.teamColors[0], without); let r; do r = it.next(); while (!r.done); r.value.root.scale.setScalar(0.1); return photograph(ctx, w, h, r.value.root, 'carrier', frame); };
  const ink = () => (ctx.ink && ctx.ink.on ? '|ink' : ''), whole = () => { const key = ink(); if (!cache.has(key)) cache.set(key, shoot([])); return cache.get(key); };
  const partly = (without) => {
    const all = whole(), out = document.createElement('canvas'); out.width = w; out.height = h; const g = out.getContext('2d');
    g.globalAlpha = 0.34; g.drawImage(all, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-in'; g.fillStyle = '#35c8ff'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over'; g.drawImage(shoot(without, all.frame), 0, 0); return out;
  };
  return {
    get(parts, ghost = true) {   // (ghost: with the faint shape of what is missing; it only reads well on a dark page)
      const without = ALL.filter((p) => !parts.includes(p)), key = without.join() + ink() + (ghost ? '' : '|plain');
      if (!cache.has(key)) { let pic = null; try { pic = without.length ? (ghost ? partly(without) : shoot(without, whole().frame)) : whole(); } catch (e) { console.warn('no picture of the carrier', e); } cache.set(key, pic); }
      return cache.get(key);
    },
  };
}
