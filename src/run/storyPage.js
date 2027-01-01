// ---------------------------------------------------------------------------
// storyPage.js - a radio message (run/story.js) drawn as a page of a comic: the speaker's ship in a big panel in their faction's
// colours, their first line in a speech balloon, and one small panel for each line after that, filled in as they speak.
//
//   const page = createStoryPage(ctx, W, H);
//   page.draw(g, { card, place, lines, shown, buttons: [{ r, label, on, usable }], note })   note = a line, or a list of larger ones; card.dead = the ship is a wreck
// The painted panels are kept until the speaker or the number of lines changes; only the balloons are drawn again.
// ---------------------------------------------------------------------------
import { createShipPictures } from './shipPicture.js';
import { INK, SPEECH, rays, dots, inked, caption, balloon, button } from '../ui/comic.js';

// back / ray = the big panel, dot = its printed dots, name = the speaker's lettering (top, bottom), small = the small panels
export const LOOK = {
  collective: { ship: 'talon', back: '#ff3b6b', ray: '#ffc72e', dot: '#7a1fb8', name: ['#ffe93b', '#ff9a1f'], small: ['#19b5d8', '#7a1fb8', '#ff7a1f'] },
  syndicate: { ship: 'shuffle', back: '#3f8f2a', ray: '#9dff3a', dot: '#e0641e', name: ['#e4ff8a', '#5fc21a'], small: ['#ffc72e', '#7a1fb8', '#e0641e'] },
  choir: { ship: 'chorister', back: '#4a1f9a', ray: '#b070ff', dot: '#ffc93a', name: ['#fff0b0', '#ffb01f'], small: ['#e0267f', '#1b52cf', '#ffb01f'] },
  authority: { ship: 'allegro', back: '#1f3f9a', ray: '#5f9aff', dot: '#ffffff', name: ['#ffffff', '#ffb02a'], small: ['#ffb02a', '#d8344a', '#19a0c8'] },
};
const PAPER = '#fffbe8', M = 24, GAP = 20, FOOT = 770;   // the page margin, the gap between panels, and where the panels end

export function createStoryPage(ctx, W, H, carrier = () => null) {   // carrier() -> a picture of the Loop Station (run/carrierPage.js)
  const pictures = createShipPictures(ctx, 760, 480);
  const back = document.createElement('canvas'); back.width = W; back.height = H;
  const b = back.getContext('2d');
  let painted = '';

  const split = (n) => (n > 1 ? 440 : FOOT - 10);                          // the big panel's lower edge
  const small = (i, n) => { const w = (W - 2 * M - (n - 2) * GAP) / (n - 1); return { x: M + (i - 1) * (w + GAP), y: 440 + GAP, w, h: FOOT - 440 - GAP }; };
  const panel = (x, y, w, h, slant, paint) => {
    const path = () => { b.beginPath(); b.moveTo(x, y); b.lineTo(x + w, y); b.lineTo(x + w, y + h - slant); b.lineTo(x, y + h); b.closePath(); };
    b.save(); path(); b.clip(); paint(); b.restore();
    path(); b.strokeStyle = INK; b.lineWidth = 9; b.lineJoin = 'miter'; b.stroke();
  };

  function paint(card, n) {
    const L = LOOK[card.faction] || LOOK.collective, bottom = split(n), cx = 860, cy = (M + bottom) / 2;
    b.fillStyle = PAPER; b.fillRect(0, 0, W, H);
    panel(M, M, W - 2 * M, bottom - M, n > 1 ? 26 : 0, () => {
      b.fillStyle = L.back; b.fillRect(0, 0, W, H);
      rays(b, cx, cy, L.ray);
      dots(b, 0, 0, W, bottom, 16, L.dot, (x, y) => (Math.hypot(x - cx, y - cy) - 270) / 430);
      const pic = (card.picture === 'carrier' && carrier()) || pictures.get(card.ship || L.ship, card.faction);
      if (pic) { b.save(); b.translate(cx + 20, cy + 6); b.rotate(-0.07); b.shadowColor = 'rgba(13,7,22,0.6)'; b.shadowOffsetX = 12; b.shadowOffsetY = 15; if (card.dead) b.filter = 'grayscale(0.8) brightness(0.5)'; const k = n > 1 ? 0.92 : 1.25; b.drawImage(pic, -380 * k, -240 * k, 760 * k, 480 * k); b.restore(); }
    });
    for (let i = 1; i < n; i++) {
      const p = small(i, n);
      panel(p.x, p.y, p.w, p.h, 0, () => {
        b.fillStyle = L.small[(i - 1) % 3]; b.fillRect(p.x, p.y, p.w, p.h);
        dots(b, p.x, p.y, p.w, p.h, 14, L.small[i % 3], (x, y) => (y - p.y) / p.h - 0.25);
      });
    }
  }

  return {
    draw(g, { card, place, lines, shown, buttons, note }) {
      const n = lines.length, L = LOOK[card.faction] || LOOK.collective, look = ctx.ink && ctx.ink.on ? 'ink' : '', key = `${card.faction}|${card.ship || ''}|${card.picture ? card.speaker + (ctx.run.data && ctx.run.data.carrier ? ctx.run.data.carrier.parts.join() : '') : ''}|${!!card.dead}|${n}|${look}`;
      if (key !== painted) { painted = key; paint(card, n); }
      g.clearRect(0, 0, W, H); g.drawImage(back, 0, 0);
      const bottom = split(n);
      if (place) caption(g, place, M + 18, M + 18, 26);
      g.save(); g.translate(M + 30, bottom - 62); g.rotate(-0.05); g.textAlign = 'left'; inked(g, card.speaker, 0, 0, 76, ...L.name, 520); g.restore();
      if (shown > 0) balloon(g, lines[0], M + 26, M + 90, 540, Math.min(250, bottom - M - 90 - 122), { x: 672, y: (M + bottom) / 2 + 24 }, 36);
      for (let i = 1; i < n; i++) {
        const p = small(i, n);
        if (i < shown) balloon(g, lines[i], p.x + 18, p.y + 38, p.w - 36, p.h - 60, { x: p.x + p.w / 2 - 40, y: p.y + 8 }, 32);
        else if (i === shown) { g.fillStyle = '#ffffff'; g.strokeStyle = INK; g.lineWidth = 6; for (const k of [-1, 0, 1]) { g.beginPath(); g.arc(p.x + p.w / 2 + k * 44, p.y + p.h / 2, 13, 0, 7); g.stroke(); g.fill(); } }   // still talking
      }
      if (Array.isArray(note)) { g.font = `bold 25px ${SPEECH}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK; note.forEach((ln, i) => g.fillText(ln, W / 2, (note.length > 1 ? 786 : 800) + i * 30, W - 60)); }   // (an event: what each choice means, in larger type)
      else if (note) { g.font = `bold 20px ${SPEECH}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK; g.fillText(note, W / 2, 786, W - 60); }
      for (const q of buttons) button(g, q.r, q.label, q.on, q.usable !== false);
      g.font = `bold 18px ${SPEECH}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK; g.fillText('Enter / Space / A / click', W / 2, 928);
      g.strokeStyle = INK; g.lineWidth = 14; g.lineJoin = 'miter'; g.strokeRect(7, 7, W - 14, H - 14);
    },
    refresh() { painted = ''; },
  };
}
