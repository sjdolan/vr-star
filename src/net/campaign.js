// ---------------------------------------------------------------------------
// campaign.js - another player as a wingman in your campaign: ctx.duel.campaign. duel.js keeps the line and the match, coop.js the fight.
//
//   The OWNER (the Quest, usually) has the campaign: the map, every choice, the money and the save. They invite (it shows a code).
//   The WINGMAN (the PC, usually) types that code on the TWO PLAYERS screen. Their machine flies all the AI ships, so the owner's has less to do.
//   Between missions the wingman sees the owner's screen as a picture, and can point at things on it.
//   In CONFIG.net.campaign.missions both fly: the wingman has one of the owner's squad (run/fleet.js run.mate). In the others the owner flies alone.
//   Lost the line, or the wingman leaves in the middle of a mission: it counts as never flown.
//
//   prepare(spec)   the owner: this mission is for two. Tells the other machine and returns the mission as this machine must load it
//   mission(s)      the wingman: the mission as their machine must load it (s = the owner's start message)
//   hurt(s)         ...and once it is on the field: the damage its ships bring along
//   update(dt)      every frame between and during missions, once connected
//   The rest is for the screens: seen (the picture), at (what the owner is doing), point(x, y), marker (where the wingman points), news (a line for the map)
// Messages: { k: 'pic' a picture of the owner's screen | 'at' what they are doing | 'point' the wingman points | 'hp' the wingman's hit, to be paid for }
// ---------------------------------------------------------------------------
import { style } from '../ship/style.js';
import { CONFIG } from '../config.js';
import { missionDef } from '../run/missions.js';

export function createCampaign(ctx, { link, remote, puppet, begin }) {
  const C = CONFIG.net.campaign, game = ctx.game;
  let seenKey = -1, picAt = 0, making = false, told = '', markerAt = 0;
  const small = document.createElement('canvas');

  // The mission's pilots, as one of the two machines seats them: yourself, the other player, then the AI in the same order on both.
  function seats(s, owner) {
    const [a, b, ...rest] = s.spec.lobby.slots, mine = owner ? a : b, other = owner ? b : a;
    let n = 1;
    return [{ ...mine, order: null }, { ...other, name: owner ? 'PLAYER 2' : 'PLAYER 1', order: null, tag: owner ? b.tag : 'owner', remote: remote() },
      ...rest.map((x) => (x.on ? { ...x, remote: owner ? puppet(n++) : null } : x))];
  }

  const api = {
    seen: null, at: null, marker: null, news: '',
    prepare(plan) {
      const run = ctx.run, d = run.data, slots = plan.lobby.slots.map((x, i) => (i ? x : { ...x, items: d.items, look: style.look(x.ship) }));
      const hulls = Object.fromEntries(run.reserves().map((s) => ['ship:' + s.id, s.hull]));
      const seed = Math.floor(Math.random() * 2 ** 31), spec = { ...plan, seed, lobby: { ...plan.lobby, slots } };
      const s = { k: 'start', camp: 1, seed, map: spec.map, track: spec.track, lives: 1, spec, hulls, mix: ctx.mix.lent() };
      link().sendBig(s); begin(s);
      return { ...spec, lobby: { ...spec.lobby, slots: seats(s, true) } };
    },
    mission(s) {
      const me = s.spec.lobby.slots[1];
      return { ...s.spec, items: me.items || {}, hullFrac: s.hulls[me.tag] ?? 1, lobby: { ...s.spec.lobby, slots: seats(s, false) } };
    },
    // the owner's own ships carry their damage into the mission (on the owner's machine run/fleet.js does this)
    hurt(s) { for (const f of ctx.fighters.all) if (f.active && !f.remote && s.hulls[f.runTag] !== undefined) f.setHullFrac(s.hulls[f.runTag]); },
    point(x, y) { link().send({ k: 'point', x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }); },

    // both sides: a new connection, or its end
    reset() {
      seenKey = -1; told = ''; making = false; markerAt = 0;
      if (api.seen) api.seen.src = '';
      api.seen = null; api.at = null; api.marker = null; api.news = '';
    },
    handle(m) {
      switch (m.k) {
        case 'pic': { const im = new Image(); im.onload = () => { api.seen = im; }; im.src = m.d; return true; }
        case 'at': api.at = m; return true;
        case 'point': if (game.state === 'run') { api.marker = { x: m.x, y: m.y }; markerAt = performance.now(); } return true;
        case 'hp': ctx.run.mateHit({ perfect: m.g === 'perfect', grade: m.g, heavy: m.g !== 'plain', pays: Math.min(CONFIG.run.relics.drop.pays, +m.n || 1), combo: m.c }, (ctx.duel.foe && ctx.duel.foe.slot.items) || {}); return true;
        default: return false;
      }
    },
    // the owner's machine
    update() {
      const run = ctx.run, d = run.data, now = performance.now();
      if (api.marker && now - markerAt > C.pointSeconds * 1000) api.marker = null;
      if (game.state === 'run') { const e = run.welcomeMate(); if (e) api.news = `${e.name} joins you in an ARP, for PLAYER 2 to fly`; }
      const mate = d ? run.mate() : null, m = run.mission;
      const at = { k: 'at', on: game.state === 'run' ? 'map' : run.inMission ? 'mission' : 'away', mission: run.inMission ? missionDef(m.node.kind, run.sectorDef).label : '', mate: mate ? { name: mate.name || '', ship: mate.ship } : null };
      const key = JSON.stringify(at); if (key !== told) { told = key; link().send(at); }
      if (game.state !== 'run' || making || !ctx.runScreen || now - picAt < 1000 / C.picHz || link().busy) return;
      const key2 = ctx.runScreen.drawn; if (key2 === seenKey) return;
      seenKey = key2; picAt = now; making = true;
      const from = ctx.runScreen.canvas; small.width = C.picWidth; small.height = Math.round(C.picWidth * from.height / from.width);
      small.getContext('2d').drawImage(from, 0, 0, small.width, small.height);
      small.toBlob((blob) => {
        const r = new FileReader(); r.onload = () => { making = false; if (link()) link().sendBig({ k: 'pic', d: r.result }); }; r.onerror = () => { making = false; };
        if (blob) r.readAsDataURL(blob); else making = false;
      }, 'image/jpeg', C.picQuality);
    },
  };
  return api;
}
