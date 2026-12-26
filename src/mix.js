// ---------------------------------------------------------------------------
// mix.js - the difficulty mix set on the MIXING DECK (ui/mixingDeck.js). Skirmish and the campaign each keep their own.
//
//   ctx.mix = {
//     step / pos(mode, id)     where a fader stands: an index into its stops; pos counts from the middle (0 = normal, up is +)
//     value(mode, id)          the number at that stop (CONFIG.mix.channels)
//     set(mode, id, step), preset(mode), setPreset(mode, i), reset(mode)   saved at once; a change made mid-flight counts at once (the tempo: next launch)
//     trigger(mode)            'auto' (AUTO-TUNE), 'loose' (CACOPHONY) or null; setTrigger(mode, id) switches it on, or off again
//     triggerNow               the same for the sortie being flown (rhythm/rhythm.js)
//     xp(mode)                 the share of the campaign's XP this mix earns (1 at normal and harder); missionXp = the least it was during the last sortie
//     score(mode)              -1 (as easy as it goes) .. 0 (the game as tuned) .. 1; word(mode) says it in words
//     begin(mode) / end()      the launch screen, around a sortie. mode null = the plain game (the tutorial)
//     damage(target, source)   what to multiply a hit by (ship/player.js and enemies/fighter.js ask for every hit)
//     skill(ship)              levels to add to this pilot's own (enemies only)
//     miss(ship)               what to multiply this pilot's aiming error by; spread(ship) degrees its turrets' shots may stray (enemies only)
//     lend(theirs)             fly the campaign with another player's mix for now (what theirs.lent() gave), null = your own again (src/net/campaign.js)
//   }
// Armour is done as less damage per hit, not as bigger shields: so every bar, upgrade, repair and hull share works as before.
// Saved in localStorage 'vrstar.mix': { skirmish: { id: pos }, campaign: { id: pos }, trigger: { mode: id } }; only what is not normal is stored.
// ---------------------------------------------------------------------------
import { CONFIG } from './config.js';

const KEY = 'vrstar.mix';
export const MODES = ['skirmish', 'campaign'];
export const middle = (ch) => ch.stops.indexOf(ch.normal);

export function createMix(ctx) {
  const M = CONFIG.mix, byId = Object.fromEntries(M.channels.map((c) => [c.id, c]));
  const clamp = (ch, step) => Math.max(0, Math.min(ch.stops.length - 1, step));
  const steps = {}, trig = {}, isTrig = (id) => M.triggers.some((t) => t.id === id);
  function read() {
    let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* storage blocked or a bad save: everything normal */ }
    for (const mode of MODES) {
      const s = (saved && saved[mode]) || {}, t = saved && saved.trigger && saved.trigger[mode];
      trig[mode] = isTrig(t) ? t : null;
      steps[mode] = Object.fromEntries(M.channels.map((ch) => [ch.id, clamp(ch, middle(ch) + (Number.isInteger(s[ch.id]) ? s[ch.id] : 0))]));
    }
  }
  read();
  const save = () => {
    const out = { trigger: trig };
    for (const mode of MODES) out[mode] = Object.fromEntries(M.channels.map((ch) => [ch.id, mix.pos(mode, ch.id)]).filter(([, p]) => p));
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) { /* fine */ }
  };

  // The beat window is read straight from CONFIG.rhythm, and the campaign's upgrades add to it there. So it is scaled in place, and
  // end() puts the old numbers back (the launch screen takes the upgrades off first: last on, first off).
  const WINDOW = ['perfect', 'good', 'window'];
  let borrowed = null;   // { steps, trigger }: the other player's mix, while you fly in their campaign
  let live = null, windowWas = null, windowNow = 1, leastXp = 1;
  const changed = () => { save(); if (live) leastXp = Math.min(leastXp, mix.xp(live)); };   // (turning it down for the hard part and up again at the end does not pay)
  function scaleWindow(k) { for (const w of WINDOW) CONFIG.rhythm[w] *= k / windowNow; windowNow = k; }

  const enemy = (ship) => live && ship !== ctx.player && ship.team !== ctx.player.team;
  const mix = {
    channels: M.channels, presets: M.presets,
    get live() { return live; },
    reload: read,   // (another player: run/profiles.js)
    step: (mode, id) => steps[mode][id],
    pos: (mode, id) => steps[mode][id] - middle(byId[id]),
    value: (mode, id) => byId[id].stops[clamp(byId[id], (borrowed && mode === 'campaign' ? borrowed.steps : steps[mode])[id])],
    lent: () => ({ steps: { ...steps.campaign }, trigger: trig.campaign }),
    lend(theirs) { borrowed = theirs; },
    set(mode, id, step) {
      const to = clamp(byId[id], step);
      if (to === steps[mode][id]) return false;
      steps[mode][id] = to; changed();
      if (live === mode && id === 'timing') scaleWindow(mix.value(mode, id));
      return true;
    },
    // the preset the faders stand at, or -1
    preset: (mode) => M.presets.findIndex((p) => M.channels.every((ch, i) => mix.pos(mode, ch.id) === p.at[i])),
    setPreset(mode, i) { M.channels.forEach((ch, k) => mix.set(mode, ch.id, middle(ch) + M.presets[i].at[k])); },
    reset(mode) { mix.setPreset(mode, M.presets.findIndex((p) => p.at.every((v) => v === 0))); trig[mode] = null; changed(); },
    trigger: (mode) => trig[mode],
    setTrigger(mode, id) { trig[mode] = trig[mode] === id || !isTrig(id) ? null : id; changed(); },
    get triggerNow() { return live ? (borrowed && live === 'campaign' ? borrowed.trigger : trig[live]) : null; },
    xp: (mode) => Math.min(1, Math.max(M.xp.least, 1 + M.xp.slope * mix.score(mode))),
    get missionXp() { return leastXp; },
    // -1 .. 1: every fader's own share of the way to its end, by how much it matters (CONFIG.mix: harder)
    scoreOf(at) {
      let sum = 0, all = 0;
      M.channels.forEach((ch, i) => { const mid = middle(ch), room = at[i] > 0 ? ch.stops.length - 1 - mid : mid; sum += (at[i] / room) * ch.harder; all += Math.abs(ch.harder); });
      return sum / all;
    },
    faderScore: (mode) => mix.scoreOf(M.channels.map((ch) => mix.pos(mode, ch.id))),
    score: (mode) => { const t = M.triggers.find((x) => x.id === trig[mode]); return Math.max(-1, mix.faderScore(mode) + (t ? t.harder : 0)); },
    word(mode) {
      const s = mix.score(mode), a = Math.abs(s), way = s > 0 ? 'HARDER' : 'EASIER';
      if (!trig[mode] && M.channels.every((ch) => mix.pos(mode, ch.id) === 0)) return 'NORMAL';
      return a < 0.04 ? 'ABOUT NORMAL' : a < 0.3 ? `A BIT ${way}` : a < 0.6 ? way : `MUCH ${way}`;
    },
    begin(mode) {
      mix.end(); leastXp = 1;
      if (!mode) return;
      live = mode; leastXp = mix.xp(mode); windowWas = WINDOW.map((w) => CONFIG.rhythm[w]); windowNow = 1;
      scaleWindow(mix.value(mode, 'timing'));
    },
    end() {
      if (windowWas) WINDOW.forEach((w, i) => { CONFIG.rhythm[w] = windowWas[i]; });
      live = windowWas = null;
    },
    damage(target, source) {
      if (!live) return 1;
      const you = ctx.player, v = (id) => mix.value(live, id), foe = enemy;
      let k = 1;
      if (source && source !== you && !(source.remote && !source.remote.ai)) k *= foe(source) ? v('guns') : v('wingmen');
      return k / (target === you ? v('self') : foe(target) ? v('armour') : v('wingmen'));
    },
    skill: (ship) => (enemy(ship) ? mix.value(live, 'skill') : 0),
    miss: (ship) => (enemy(ship) ? 1 / mix.value(live, 'accuracy') : 1),
    spread: (ship) => Math.max(0, mix.miss(ship) - 1) * M.turretSpreadDeg,
  };
  ctx.mix = mix;
  return mix;
}
