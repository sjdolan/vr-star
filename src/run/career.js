// ---------------------------------------------------------------------------
// career.js - what the PILOT keeps between runs (design doc phase 7): XP, the rank it earns, and the chosen free starting ship.
//
//   run.career = {
//     xp, rank (index into CONFIG.run.career.ranks), title, next (the rank after this one, or null), progress (0..1 towards it)
//     has(what)            is this unlocked? ('ship:kestrel', 'item:reverb', 'paint:gold', 'wingman:1', 'offers')
//     starters, starter    the free ships to start a run in, and the one chosen; setStarter(ship)
//     volume, volumeOpen   how hard the next run is, and the hardest you may choose (run/volume.js); setVolume(v); openVolume(v) -> was it new?
//     volumeCap            how far the story lets you go for now: volume 8 needs the scan of the Oratorio
//     oratorio             how far you are with the Choir's carrier: 0 = never met it, 1 = met it, 2 = scanned it (run/oratorio.js); meet(n)
//     earn(outcome, kind, last, mission, share) -> { total, parts, from, to, ranks }   XP for a finished mission, saved at once: a lost run keeps it
//   }
//   Ranks only ADD things: whatever is not named in a rank's `unlocks` was always there.
//   Saved in localStorage 'vrstar.career': { v, xp, starter, volume, volumeOpen, oratorio }. Fields it does not know are kept; migrate, never wipe.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { VOLUME_MAX } from './volume.js';
import { readSave, writeSave } from './saves.js';

const KEY = 'vrstar.career';

// XP for a mission: outcome 'win' | 'fail' | 'lose' (quitting earns nothing), m = { shots: { perfect, good, fair }, misses }.
// share = how much of it this difficulty mix earns (src/mix.js: under 1 only when the game was made easier).
export function missionXp(outcome, kind, last, m, C = CONFIG.run.career.xp, share = 1) {
  const parts = [];
  const e = m.encore; if (e && e.escaped) parts.push(['escape', C.escape]); if (e && e.scanned) parts.push(['scan', C.scan]); if (e && e.beaten) parts.push(['showdown', C.showdown]);   // (run/oratorio.js)
  if (outcome === 'win') parts.push(kind !== 'boss' ? ['mission', C.mission] : last ? ['the Core', C.core] : ['sector boss', C.boss]);
  const s = m.shots, pressed = s.perfect + s.good + s.fair + m.misses;
  const quality = pressed ? (s.perfect + s.good * C.good + s.fair * C.fair) / pressed : 0;
  const timing = Math.round(C.timing * quality * Math.min(1, pressed / C.timingShots));   // (a few lucky shots do not count in full)
  if (outcome !== 'retreat' && timing > 0) parts.push(['timing', timing]);
  return { parts, share, total: Math.round(parts.reduce((a, p) => a + p[1], 0) * share) };
}

export function createCareer() {
  const C = CONFIG.run.career, gated = new Set(C.ranks.flatMap((r) => r.unlocks));
  let data;
  const save = () => writeSave(KEY, data);
  const rankAt = (xp) => { let i = 0; while (i + 1 < C.ranks.length && xp >= C.ranks[i + 1].xp) i++; return i; };
  const BASE = CONFIG.run.volume.base, level = (v, max) => (Number.isFinite(v) ? Math.max(BASE, Math.min(max, Math.floor(v))) : BASE);
  const career = {
    reload() {
      const d = readSave(KEY);
      data = { v: 1, starter: CONFIG.run.startShip, ...(d && typeof d === 'object' ? d : {}) };
      if (!Number.isFinite(data.xp) || data.xp < 0) data.xp = 0;
    },
    get xp() { return data.xp; },
    get rank() { return rankAt(data.xp); },
    get title() { return C.ranks[career.rank].name; },
    get next() { return C.ranks[career.rank + 1] || null; },
    get progress() { const n = career.next, from = C.ranks[career.rank].xp; return n ? (data.xp - from) / (n.xp - from) : 1; },
    has: (what) => !gated.has(what) || C.ranks.slice(0, career.rank + 1).some((r) => r.unlocks.includes(what)),
    get starters() { return C.starters.filter((s) => career.has('ship:' + s)); },
    get starter() { return career.starters.includes(data.starter) ? data.starter : CONFIG.run.startShip; },
    setStarter(ship) { if (!career.starters.includes(ship)) return false; data.starter = ship; save(); return true; },
    // The volumes follow the story: nothing above the scan's own volume until the Oratorio is scanned (a save that already had more open gets it back then)
    get volumeCap() { const O = CONFIG.run.oratorio; return O.on && career.oratorio < 2 ? O.scanVolume : VOLUME_MAX; },
    get volumeOpen() { return level(data.volumeOpen, career.volumeCap); },
    get volume() { return level(data.volume, career.volumeOpen); },
    setVolume(v) { data.volume = level(v, career.volumeOpen); save(); },
    openVolume(v) { const to = level(v, career.volumeCap); if (to <= career.volumeOpen) return false; data.volumeOpen = to; save(); return true; },
    get oratorio() { return data.oratorio === 1 || data.oratorio === 2 ? data.oratorio : 0; },
    meet(n) { if (n > career.oratorio) { data.oratorio = n; save(); } },
    earn(outcome, kind, last, m, share = 1) {
      const out = missionXp(outcome, kind, last, m, C.xp, share), from = data.xp, r0 = career.rank;
      if (out.total) { data.xp += out.total; save(); }
      return { ...out, from, to: data.xp, ranks: C.ranks.slice(r0 + 1, career.rank + 1) };
    },
  };
  career.reload();
  return career;
}
