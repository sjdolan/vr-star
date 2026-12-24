// ---------------------------------------------------------------------------
// profiles.js - several players on one device, each with a campaign of their own.
//
//   const PF = createProfiles(ctx)   (ctx.profiles)
//   PF.list                  [{ id, name, active, xp, run, runs, victories }], in the order they were made
//   PF.current               the one who is playing
//   PF.add(name) -> id       a new player, starting from nothing; use(id) makes them the one playing. false = the browser would not store it
//   PF.use(id)  PF.rename(id, name)  PF.remove(id)      (the one playing cannot be removed)
//   PF.freeName()            'PLAYER 2'...
//
// Whoever is playing has their progress under the usual keys (saves.js), so the rest of the game knows nothing about players. The others'
// wait in localStorage 'vrstar.profiles': { v, nextId, active, pending, list: [{ id, name, data: { key: raw text } }] }. Changing players
// puts yours away there and lays theirs out. `pending` = that was cut short (the page closed): it is finished at the next start.
// Kept for each player: the campaign (SAVE_KEYS) and the difficulty (mix.js). The sound delay, detail level and lobby belong to the device.
// Nobody made a second player yet: nothing is stored, and what is there is PLAYER 1's.
// ---------------------------------------------------------------------------
import { SAVE_KEYS, readSave, writeSave, snapshot, restore } from './saves.js';

const KEY = 'vrstar.profiles', KEYS = [...SAVE_KEYS, 'vrstar.mix'];
export const MAX_PLAYERS = 6, NAME_MAX = 12;
export const cleanName = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 -]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();

export function createProfiles(ctx) {
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const texts = (o) => Object.fromEntries(Object.entries(isObject(o) ? o : {}).filter(([k, v]) => KEYS.includes(k) && typeof v === 'string'));
  let data;
  function load() {
    const d = readSave(KEY), seen = new Set();
    const list = (d && Array.isArray(d.list) ? d.list : []).filter((p) => isObject(p) && Number.isInteger(p.id) && !seen.has(p.id) && seen.add(p.id)).map((p) => ({ ...p, name: cleanName(p.name) || `PLAYER ${p.id}`, data: texts(p.data) }));
    if (!list.length) list.push({ id: 1, name: 'PLAYER 1', data: {} });
    data = { ...(isObject(d) ? d : {}), v: 1, list, active: list.some((p) => p.id === (d && d.active)) ? d.active : list[0].id, nextId: Math.max(...list.map((p) => p.id)) + 1 };
  }
  const find = (id) => data.list.find((p) => p.id === id);
  const save = () => writeSave(KEY, data);
  const reload = () => { ctx.run.reload(); ctx.mix.reload(); };
  // change `data`; if the browser will not store it, everything stays as it was
  function change(fn) {
    const old = data; data = structuredClone(data); fn(data);
    if (save()) return true;
    data = old; return false;
  }
  // the second half of a change of players: their progress goes under the usual keys
  function layOut() {
    const p = find(data.active);
    if (!restore(KEYS, p.data)) return false;
    delete data.pending; p.data = {}; save();   // (theirs is live now: the copy put away would only grow old)
    return true;
  }
  load();
  if (data.pending && layOut()) reload();

  const parse = (raw) => { try { return JSON.parse(raw); } catch (e) { return null; } };
  const PF = {
    get list() {
      const live = snapshot(KEYS);
      return data.list.map((p) => {
        const d = p.id === data.active ? live : p.data, career = parse(d['vrstar.career']), best = parse(d['vrstar.runBest']), run = parse(d['vrstar.run']);
        return { id: p.id, name: p.name, active: p.id === data.active, xp: (career && career.xp) || 0, runs: (best && best.runs) || 0, victories: (best && best.victories) || 0, run: run && run.sector ? run.sectorIdx || 0 : null };
      });
    },
    get current() { const p = find(data.active); return { id: p.id, name: p.name }; },
    get full() { return data.list.length >= MAX_PLAYERS; },
    freeName() { let n = 1; while (data.list.some((p) => p.name === `PLAYER ${n}`)) n++; return `PLAYER ${n}`; },
    add(name) {
      if (PF.full) return false;
      const id = data.nextId;
      return change((d) => { d.list.push({ id, name: cleanName(name) || PF.freeName(), data: {} }); d.nextId = id + 1; }) && id;
    },
    rename(id, name) { const n = cleanName(name); return !!(n && find(id)) && change((d) => { d.list.find((p) => p.id === id).name = n; }); },
    remove(id) { return id !== data.active && !!find(id) && change((d) => { d.list = d.list.filter((p) => p.id !== id); }); },
    use(id) {
      if (id === data.active) return true;
      if (!find(id)) return false;
      const was = data.active, mine = snapshot(KEYS);
      if (!change((d) => { d.list.find((p) => p.id === was).data = mine; d.active = id; d.pending = true; })) return false;
      if (!layOut()) { change((d) => { d.active = was; delete d.pending; d.list.find((p) => p.id === was).data = {}; }); return false; }   // (restore put the old keys back)
      reload();
      return true;
    },
  };
  return PF;
}
