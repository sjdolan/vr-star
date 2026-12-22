// ---------------------------------------------------------------------------
// comicHits.js - ZAP! POW! BOOM! when you shoot down a ship (KABLAM! and KABOOM! for the big ones): a printed star beside the kill
// that pops up, holds for a moment and shrinks away. Only for YOUR kills, so the sky stays readable in a fleet battle.
//
// It stands to one side of the ship it belongs to, away from the crosshair, so it does not cover the PERFECT text or your aim.
// Every star is painted and sent to the graphics card once at start-up; showing one costs a single draw call. CONFIG.fx.comic
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { INK, burst, dots, inked, fontsReady } from '../ui/comic.js';

// word, star colour, its dots, lettering (top, bottom)
const FIGHTER = [
  ['ZAP!', '#35e0ff', '#1b6fe0', '#ffe93b', '#ff9a1f'],
  ['POW!', '#ff5fae', '#c01a6a', '#ffffff', '#ffe93b'],
  ['BOOM!', '#ffe93b', '#ff8a1f', '#ff6fa0', '#e8124f'],
];
const BIG = [
  ['KABLAM!', '#9dff3a', '#2f9a2a', '#ff8ad0', '#d01a8a'],
  ['KABOOM!', '#ffb02a', '#e8322a', '#fff27a', '#ffb01f'],
];
const N = 512;

function paint(g, [word, star, dot, top, bottom], seed) {
  const c = N / 2;
  g.clearRect(0, 0, N, N);
  burst(g, c + 6, c + 8, 176, 236, 15, INK, seed);
  g.save(); burst(g, c, c, 156, 212, 15, star, seed); g.clip(); dots(g, 0, 0, N, N, 15, dot, (x, y) => (Math.hypot(x - c, y - c) - 90) / 110); g.restore();
  burst(g, c, c, 92, 134, 13, '#ffffff', seed + 4);
  g.save(); g.translate(c, c + 4); g.rotate(-0.12); g.textAlign = 'center'; inked(g, word, 0, 0, 142, top, bottom, 350); g.restore();
}

export function createComicHits(scene, renderer, ctx) {
  const C = CONFIG.fx.comic;
  const make = (def, i) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    return { word: def[0], tex, paint() { paint(cv.getContext('2d'), def, 11 + i * 7); tex.needsUpdate = true; if (renderer.initTexture) renderer.initTexture(tex); } };
  };
  const small = FIGHTER.map(make), big = BIG.map((d, i) => make(d, i + 3)), all = [...small, ...big];
  fontsReady.then(() => all.forEach((a) => a.paint()));

  const slots = Array.from({ length: C.max }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: all[0].tex, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    s.visible = false; s.renderOrder = 6; s.name = 'comicHit'; scene.add(s);
    return { s, t: Infinity, deg: 0 };
  });
  const last = new Map(), v = new THREE.Vector3(), eye = new THREE.Vector3();
  const pick = (list) => { let i; do i = Math.floor(Math.random() * list.length); while (list.length > 1 && i === last.get(list)); last.set(list, i); return list[i]; };   // never the same word twice running

  const api = {
    // at = where the ship was, isBig = a gunboat or bigger
    show(at, isBig = false) {
      if (!C.on) return null;
      const slot = slots.reduce((a, b) => (b.t > a.t ? b : a)), art = pick(isBig ? big : small);
      slot.t = 0; slot.deg = isBig ? C.bigDeg : C.deg;
      slot.s.material.map = art.tex; slot.s.position.copy(at);
      v.copy(at); ctx.ship.worldToLocal(v);
      slot.s.center.set(v.x < 0 ? 0.98 : 0.02, 0.5);   // the star's near edge is at the kill; the rest leans away from the crosshair
      return art.word;
    },
    clear() { for (const q of slots) { q.t = Infinity; q.s.visible = false; } },
    update(dt) {
      for (const q of slots) {
        if (q.t === Infinity) continue;
        q.t += dt;
        const out = (q.t - C.pop - C.hold) / C.fade;
        if (out >= 1) { q.t = Infinity; q.s.visible = false; continue; }
        const k = q.t < C.pop ? 0.3 + 0.85 * (q.t / C.pop) : out > 0 ? 1 - out * out : 1 + 0.15 * Math.max(0, 1 - (q.t - C.pop) / 0.08);   // springs up a little too big, then settles
        const d = ctx.camera.getWorldPosition(eye).distanceTo(q.s.position);
        q.s.scale.setScalar(2 * d * Math.tan(q.deg * Math.PI / 360) * k);   // the same size in your view however far away the kill was
        q.s.visible = true;
      }
    },
  };
  ctx.entities.on('enemyDestroyed', ({ enemy, byPlayer }) => { if (byPlayer && enemy && api.show(enemy.position, (enemy.radius || 0) >= C.bigRadius)) ctx.explosions.noFlash(enemy.position); });
  ctx.entities.on('menuOpen', () => api.clear());
  return api;
}
