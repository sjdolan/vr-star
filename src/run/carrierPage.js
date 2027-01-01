// ---------------------------------------------------------------------------
// carrierPage.js - the LOOP STATION's page in the campaign: a picture of it as far as it is built, and what it has (carrierBuild.js).
//   const page = createCarrierPage(ctx, run, { g, W, S, text, button });   page.draw();   page.back = the button's place
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { PARTS, PART_IDS, EXTRAS, EXTRA_IDS, maxExtra } from './carrierBuild.js';
import { createCarrierPictures } from './shipPicture.js';

const BOSS = { syndicate: 'the Fat Cat', choir: 'the Magnificat', authority: 'Il Maestro' };

export function createCarrierPage(ctx, run, { g, W, S, text, button }) {
  const pictures = createCarrierPictures(ctx, 720, 440), back = { x: 440, y: 836, w: 400, h: 74 }, C = CONFIG.run.loopStation;
  const from = (part) => BOSS[Object.keys(C.parts).find((s) => C.parts[s] === part)];
  return {
    back,
    draw() {
      const c = run.carrier(); if (!c) return;
      S.page('hangar'); S.heading('THE LOOP STATION', W / 2, 62, 88);
      S.note(c.whole ? 'Your own carrier. Every main part is on board.' : 'Your own carrier, in the Collective\'s dock. Each sector boss has a main part for it.', W / 2, 128, 22);
      S.panel(40, 160, 760, 470, '#35e0ff');
      const pic = pictures.get(c.parts); if (pic) g.drawImage(pic, 60, 175);
      // the main parts
      S.panel(820, 160, W - 860, 470, '#ffe93b'); S.title('MAIN PARTS', 846, 200, 42, '#ffe93b');
      PART_IDS.forEach((id, i) => {
        const on = c.parts.includes(id), y = 252 + i * 124;
        S.title(`${on ? '\u2713 ' : ''}${PARTS[id].name}`, 846, y, 34, on ? '#7dff9a' : '#ffffff', 'left', W - 910);
        text(on ? 'on board' : `beat ${from(id)} to get it`, 846, y + 34, 21, on ? '#7dff9a' : '#ffd34a', 'left', 'normal', W - 910);
        text(PARTS[id].does, 846, y + 62, 20, '#bcd6ea', 'left', 'normal', W - 910);
      });
      // what the marked missions and your friends add
      S.panel(40, 648, W - 80, 168, '#ff8af0');
      const now = { stock: `${c.stock} fighters`, domes: `${Math.round(c.dome * 100)}% strength`, refill: `1 every ${c.refill} s` }, cw = (W - 120) / 3;
      EXTRA_IDS.forEach((id, i) => {
        const x = 62 + i * cw, l = run.extraLevel(id), m = maxExtra(id);
        S.title({ stock: 'LAUNCH BAYS', domes: 'SHIELD DOMES', refill: 'WORKSHOPS' }[id], x, 682, 32, '#ffb0e0', 'left', cw - 130);
        for (let k = 0; k < m; k++) { g.fillStyle = k < l ? '#ffe93b' : 'rgba(255,255,255,0.18)'; g.fillRect(x + cw - 60 - (m - k) * 26, 672, 20, 20); }
        text(now[id], x, 722, 28, '#ffffff', 'left');
      });
      text(c.guests.length ? `Friends on board: ${c.guests.map((e) => `${e.n} ${CONFIG.factions[e.faction].short} fighter${e.n > 1 ? 's' : ''}`).join(', ')}` : 'Good standing with the Authority or the Syndicate puts some of their fighters on board too.', 62, 762, 20, c.guests.length ? '#7dff9a' : '#bcd6ea', 'left', 'normal', W - 130);
      text('Missions with this mark on the map have something for it:', 62, 792, 20, '#bcd6ea', 'left', 'normal'); haulMark(g, 62 + g.measureText('Missions with this mark on the map have something for it:').width + 28, 791, 14);
      button(back, 'BACK TO MAP', '#35e0ff', true, 40);
      S.note('Enter / Space / A / click', W / 2, 930, 16);
    },
    picture: (parts) => pictures.get(parts, false),   // (for the story's pages)
  };
}

// The mark of a mission with something for the carrier: its giant loop, with the wedge flying through
export function haulMark(g, x, y, r) {
  g.save(); g.translate(x, y); g.fillStyle = '#0d0716'; g.beginPath(); g.arc(0, 0, r + 4, 0, 7); g.fill();
  g.strokeStyle = '#35e0ff'; g.lineWidth = r * 0.34; g.beginPath(); g.arc(0, 0, r * 0.82, 0, 7); g.stroke();
  g.fillStyle = '#ffe93b'; g.beginPath(); g.moveTo(r * 1.15, 0); g.lineTo(-r * 0.7, -r * 0.42); g.lineTo(-r * 0.7, r * 0.42); g.closePath(); g.fill(); g.restore();
}
export const extraCard = (id, level) => ({ name: EXTRAS[id].name, text: EXTRAS[id].text(level) });
