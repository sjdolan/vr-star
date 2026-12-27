// ---------------------------------------------------------------------------
// missionCover.js - the cover of a comic, shown between choosing a mission on the sector map and flying it: a headline, the ship the
// mission is about in a big burst, the ships that come with it, your own ship flying in, and what you need to know.
//
//   const cover = createMissionCover(ctx, W, H);
//   cover.draw(g, { key, kind, label, place, issue, danger: { level, of, name }, bonus, lines, owner, hero, others, me, buttons: [{ r, label, on }] })
//     owner = whose sector (its colours)    lines = the caption's paragraphs    hero / others / me = { ship, faction } (hero null: no enemies)
//     key = which cover this is: the picture is painted once per key, then only the buttons are drawn again
//   coverCast(spec) -> { hero, others }: which ships go on the cover, from missionSpec()'s pilot list
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createShipPictures } from './shipPicture.js';
import { INK, LETTERS, SPEECH, rays, dots, burst, inked, wrapSpeech, caption, button } from '../ui/comic.js';

// Two colour schemes for each sector owner, so covers next to each other on the map differ: [paper, ray, dots, headline top, headline bottom]
const LOOK = {
  syndicate: [['#ffd23a', '#ff7a1f', '#3f8f2a', '#ffe93b', '#ff9a1f'], ['#3f8f2a', '#9dff3a', '#e0641e', '#ffe93b', '#ff9a1f']],
  choir: [['#4a1f9a', '#b070ff', '#ffc93a', '#fff0b0', '#ffb01f'], ['#e0267f', '#ff8ac0', '#4a1f9a', '#fff0b0', '#ffb01f']],
  authority: [['#1f3f9a', '#5f9aff', '#ffffff', '#ffe93b', '#ffb02a'], ['#d8344a', '#ff9a8a', '#1f3f9a', '#ffe93b', '#ffb02a']],
};
const SECOND = ['skirmish', 'bomber', 'aceduel', 'raid', 'rescue', 'asteroidrun', 'mining', 'boss'];   // (these use the second scheme)
// The small line above the mission's name
const STRAP = {
  patrol: 'ONE ON ONE!', skirmish: 'DOGFIGHT!', elite: 'HUNT THE HUNTERS!', crossfire: 'WHOSE SIDE ARE YOU ON?', bomber: 'STOP THE BOMBER!', ambush: "IT'S AN...", aceduel: 'TWO SHIPS, ONE WINNER!', holdline: 'TWO MINUTES!',
  strike: 'AIM FOR THE BIG ONE!', asteroidrun: 'MIND THE ROCKS!', timetrial: 'RACE THE CLOCK!', mining: 'STRIKE IT RICH!', escort: 'PRECIOUS CARGO!', raid: 'STOP THAT CONVOY!', salvage: 'FINDERS KEEPERS!',
  hardpoints: 'CRACK IT OPEN!', trench: 'RIGHT DOWN THEIR THROAT!', dive: 'TOO HOT TO FOLLOW!', rescue: 'NO PILOT LEFT BEHIND!', sosPilot: 'ANYBODY OUT THERE?', sosShip: 'ANYBODY OUT THERE?', sosTrap: 'ANYBODY OUT THERE?', evDerelict: 'SOMEBODY IS HOME!', evFavour: 'THIS ONE IS PERSONAL!', evSound: 'DROP THE BEAT!', boss: 'SHOWDOWN WITH',
};
// What to do, where the map's own line (config.js `blurb`) only counts the pilots: the caption's next line does that already
export const COVER_BLURB = {
  patrol: 'A straight duel, one against one.', skirmish: 'A straight fight: shoot down every enemy ship.', elite: 'The best pilots in the sector are hunting you. Get them first.',
  bomber: 'Shoot down the bomber and its escort.', strike: 'Knock out the destroyer and any escort.',
};
const WARD = { holdline: 'corvette', escort: 'freighter', sosShip: 'freighter' };   // the ship you protect is the one on the cover

const bulk = (k) => (CONFIG.classes.list[k] || {}).hitRadius || 0;
export function coverCast(spec) {
  const seen = new Set(), cast = [];
  for (const s of spec.lobby.slots.slice(1)) {
    if (!s.on || (s.team === 1 && s.ship !== WARD[spec.kind] && !spec.neutral)) continue;
    const c = { ship: s.ship, faction: s.paint || s.faction || null, ward: s.team === 1 && !spec.neutral, boss: s.role === 'boss' }, k = `${c.ship}|${c.faction}`;
    if (!seen.has(k)) { seen.add(k); cast.push(c); }
  }
  cast.sort((a, b) => b.ward - a.ward || b.boss - a.boss || bulk(b.ship) - bulk(a.ship));
  return { hero: cast[0] || null, others: cast.slice(1, 3) };
}

export function createMissionCover(ctx, W, H) {
  const big = createShipPictures(ctx, 800, 500), small = createShipPictures(ctx, 360, 225);
  const back = document.createElement('canvas'); back.width = W; back.height = H;
  const b = back.getContext('2d');
  let painted = '';
  const CX = 640, CY = 440;   // the middle of the burst

  function picture(pic, x, y, w, turn, flip = false) {
    if (!pic) return;
    const h = w * pic.height / pic.width;
    b.save(); b.translate(x, y); b.rotate(turn); if (flip) b.scale(-1, 1);
    b.shadowColor = 'rgba(13,7,22,0.55)'; b.shadowOffsetX = 9; b.shadowOffsetY = 11;
    b.drawImage(pic, -w / 2, -h / 2, w, h); b.restore();
  }
  function rock(x, y, r, seed, body, shade) {   // an inked boulder; shade = the dark side and the craters
    burst(b, x, y, r * 0.98, r * 1.04, 6, INK, seed); burst(b, x, y, r * 0.98 - 7, r * 1.04 - 7, 6, body, seed);
    b.save(); b.beginPath(); b.arc(x, y, r * 0.86, 0, 7); b.clip();
    dots(b, x - r, y - r, r * 2, r * 2, Math.max(9, r * 0.11), shade, (px, py) => ((px - x) + (py - y)) / r * 0.7 - 0.1);
    b.restore();
    for (const [cx, cy, cr] of [[-0.4, -0.3, 0.2], [0.12, -0.52, 0.1], [0.2, 0.05, 0.27], [-0.3, 0.4, 0.13]]) { b.beginPath(); b.ellipse(x + cx * r, y + cy * r, cr * r, cr * r * 0.75, 0.4, 0, 7); b.fillStyle = shade; b.fill(); b.strokeStyle = INK; b.lineWidth = Math.max(3, r * 0.035); b.stroke(); }
  }
  function strap(str, x, y, px, maxW) {   // smaller lettering: white with an ink edge (inked()'s white line inside would close up the letters)
    b.font = `${px}px ${LETTERS}`; b.letterSpacing = `${px * 0.05}px`;
    const w = b.measureText(str).width; if (w > maxW) b.font = `${px * maxW / w}px ${LETTERS}`;
    b.textBaseline = 'middle'; b.lineJoin = 'round'; b.strokeStyle = INK; b.lineWidth = px * 0.3; b.strokeText(str, x + 3, y + 4); b.strokeText(str, x, y); b.fillStyle = '#ffffff'; b.fillText(str, x, y); b.letterSpacing = '0px';
  }
  function rings(col) {   // the ring trial: a line of hoops, the far ones first
    for (const [x, y, r] of [[930, 330, 44], [850, 360, 72], [730, 405, 112], [555, 455, 165]]) for (const [c, w] of [[INK, 0.26], [col, 0.15]]) { b.strokeStyle = c; b.lineWidth = r * w; b.beginPath(); b.ellipse(x, y, r * 0.72, r, 0.25, 0, 7); b.stroke(); }
  }

  function paint(o) {
    const pair = LOOK[o.owner] || LOOK.syndicate, [ground, ray, dot, top, bottom] = pair[SECOND.includes(o.kind) ? 1 : 0];
    b.fillStyle = ground; b.fillRect(0, 0, W, H);
    rays(b, CX, CY, ray);
    dots(b, 0, 0, W, H, 18, dot, (x, y) => (Math.hypot(x - CX, y - CY) - 420) / 420);
    burst(b, CX + 14, CY + 16, 300, 450, 15, INK, 11); burst(b, CX, CY, 290, 435, 15, '#fffbe8', 11);
    // the picture
    if (o.kind === 'asteroidrun') { rock(360, 330, 70, 5, '#b98a5e', '#6d4a2c'); rock(940, 520, 95, 9, '#b98a5e', '#6d4a2c'); rock(985, 290, 50, 3, '#d0a67a', '#6d4a2c'); }
    if (o.kind === 'mining') { rock(690, 420, 165, 5, '#ffc72e', '#a85a10'); rock(445, 380, 80, 9, '#ffe07a', '#a85a10'); rock(915, 530, 70, 3, '#ffe07a', '#a85a10'); }
    if (o.kind === 'timetrial') rings('#ff3b9a');
    o.others.forEach((s, i) => picture(small.get(s.ship, s.faction), i ? 985 : 345, i ? 475 : 385, 270, i ? 0.08 : -0.08));
    if (o.hero) picture(big.get(o.hero.ship, o.hero.faction), CX + 10, CY + 12, o.others.length ? 560 : 660, -0.05);
    picture(small.get(o.me.ship, o.me.faction, 'behind'), 212, 700, 330, -0.12);
    // the words
    b.save(); b.translate(590, 0); b.rotate(-0.035); b.textAlign = 'center';
    inked(b, o.label, 0, 196, 138, top, bottom, 790); strap(STRAP[o.kind] || '', 0, 92, 54, 700); b.restore();
    caption(b, o.place, 30, 30, 26);
    b.save(); b.translate(1140, 98); b.rotate(0.05);
    b.fillStyle = INK; b.fillRect(-98, -64, 212, 144); b.fillStyle = '#fffbe8'; b.fillRect(-106, -72, 212, 144); b.strokeStyle = INK; b.lineWidth = 6; b.lineJoin = 'miter'; b.strokeRect(-106, -72, 212, 144);
    b.fillStyle = INK; b.textAlign = 'center'; b.textBaseline = 'middle'; b.font = `44px ${LETTERS}`; b.fillText(`ISSUE ${o.issue}`, 0, -38, 190);
    b.font = `bold 24px ${SPEECH}`; b.fillText(`Danger: ${o.danger.name}`, 0, 6, 196);
    for (let i = 0; i < o.danger.of; i++) { b.beginPath(); b.arc((i - (o.danger.of - 1) / 2) * 34, 42, 11, 0, 7); b.fillStyle = i < o.danger.level ? '#ff3b3b' : '#fffbe8'; b.fill(); b.strokeStyle = INK; b.lineWidth = 4; b.stroke(); }
    b.restore();
    burst(b, 1137, 310, 84, 122, 12, INK, 5); burst(b, 1132, 304, 76, 112, 12, '#ffe93b', 5);
    b.save(); b.translate(1132, 304); b.rotate(0.08); b.textAlign = 'center'; strap(`+${o.bonus}`, 0, -12, 60, 140); b.font = `bold 23px ${SPEECH}`; b.fillStyle = INK; b.fillText('win bonus', 0, 36, 140); b.restore();
    // the caption: as big as fits, and only as tall as its words
    const box = { x: 420, w: 830, floor: 812, most: 250 };
    let px = 28, rows;
    for (;; px--) { rows = o.lines.map((l) => wrapSpeech(b, l, box.w - 44, px)); if (rows.flat().length * px * 1.24 + (rows.length - 1) * 6 + 28 <= box.most || px <= 18) break; }
    const h = rows.flat().length * px * 1.24 + (rows.length - 1) * 6 + 28, y0 = box.floor - h;
    b.fillStyle = INK; b.fillRect(box.x + 9, y0 + 9, box.w, h); b.fillStyle = '#ffe93b'; b.fillRect(box.x, y0, box.w, h); b.strokeStyle = INK; b.lineWidth = 6; b.strokeRect(box.x, y0, box.w, h);
    b.font = `bold ${px}px ${SPEECH}`; b.fillStyle = INK; b.textAlign = 'left'; b.textBaseline = 'middle';
    let y = y0 + 14 + px * 0.62;
    for (const para of rows) { for (const l of para) { b.fillText(l, box.x + 22, y); y += px * 1.24; } y += 6; }
  }

  return {
    draw(g, o) {
      const key = `${o.key}|${ctx.ink && ctx.ink.on ? 'ink' : ''}`;
      if (key !== painted) { painted = key; paint(o); }
      g.clearRect(0, 0, W, H); g.drawImage(back, 0, 0);
      for (const q of o.buttons) button(g, q.r, q.label, q.on);
      g.strokeStyle = INK; g.lineWidth = 14; g.lineJoin = 'miter'; g.strokeRect(7, 7, W - 14, H - 14);
    },
    refresh() { painted = ''; },
  };
}
