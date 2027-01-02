// ---------------------------------------------------------------------------
// saves.js - the campaign's saved data in the browser (localStorage), and the backup file.
//
//   readSave(key)         the parsed value, or null. Something unreadable is copied to '<key>.damaged' first, so nothing is thrown away.
//   writeSave(key, v)     false when the browser would not store it
//   snapshot(keys) -> { key: raw text }; restore(keys, texts) writes them, clears the rest of `keys`, and on failure puts all back (-> false)
//   protect()             asks the browser not to clear our data when it runs short of space -> promise of true / false
//   makeBackup()          the backup as a string; readBackup(text) -> { data, info } or { error }; applyBackup(data) writes it
//   downloadBackup() / chooseBackup(done)   the browser's own save and open file windows (not available inside VR)
// The backup holds the campaign only. The sound delay, detail level and so on belong to the device, so they stay out.
// ---------------------------------------------------------------------------
const GAME = 'vr-star', FORMAT = 1;
export const SAVE_KEYS = ['vrstar.run', 'vrstar.runBest', 'vrstar.vault', 'vrstar.career', 'vrstar.people', 'vrstar.codex', 'vrstar.tutorialDone', 'vrstar.style'];

const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const put = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch (e) { return false; } };

export function readSave(key) {
  const raw = get(key);
  if (raw === null) return null;
  try { return JSON.parse(raw); } catch (e) { put(key + '.damaged', raw); return null; }
}
export const writeSave = (key, value) => put(key, value === null ? null : JSON.stringify(value));

export const snapshot = (keys) => Object.fromEntries(keys.map((k) => [k, get(k)]).filter(([, v]) => v !== null));
export function restore(keys, texts) {
  const old = keys.map((k) => [k, get(k)]);
  for (const k of keys) put(k, null);   // (first make room)
  for (const k of keys) {
    if (!(k in texts) || put(k, texts[k])) continue;
    for (const o of keys) put(o, null);
    for (const [o, v] of old) if (v !== null) put(o, v);
    return false;
  }
  return true;
}

export async function protect() {
  try {
    const s = navigator.storage;
    if (!s || !s.persist) return false;
    return (await s.persisted()) || (await s.persist());
  } catch (e) { return false; }
}

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// Is this value something the game can use under that key? (A backup is a file from outside: check it before it replaces anything.)
const CHECK = {
  'vrstar.run': (v) => isObject(v) && isObject(v.sector) && Number.isFinite(v.money),
  'vrstar.runBest': (v) => isObject(v) && ['money', 'missions', 'victories', 'runs'].every((k) => Number.isFinite(v[k])),
  'vrstar.vault': (v) => isObject(v) && Array.isArray(v.ships) && v.ships.every(isObject),
  'vrstar.career': (v) => isObject(v) && Number.isFinite(v.xp) && v.xp >= 0,
  'vrstar.people': (v) => isObject(v) && Array.isArray(v.roster) && v.roster.every(isObject) && isObject(v.aces),
  'vrstar.codex': (v) => isObject(v) && isObject(v.beaten),
  'vrstar.tutorialDone': (v) => v === 1,
  'vrstar.style': (v) => isObject(v) && isObject(v.ships) && isObject(v.pilot),
};

export function makeBackup() {
  const keys = {};
  for (const k of SAVE_KEYS) { const v = get(k); if (v !== null) keys[k] = v; }
  return JSON.stringify({ game: GAME, format: FORMAT, saved: new Date().toISOString(), keys }, null, 1);
}
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { return { error: 'That file is not a backup of this game.' }; }
  if (!isObject(d) || d.game !== GAME || !isObject(d.keys)) return { error: 'That file is not a backup of this game.' };
  if (!(d.format <= FORMAT)) return { error: 'That backup is from a newer version of the game.' };
  const parsed = {};
  for (const [k, raw] of Object.entries(d.keys)) {
    if (!SAVE_KEYS.includes(k)) continue;
    try { parsed[k] = JSON.parse(raw); } catch (e) { return { error: 'That backup is damaged. Nothing was changed.' }; }
    if (!CHECK[k](parsed[k])) return { error: 'That backup is damaged. Nothing was changed.' };
  }
  if (!Object.keys(parsed).length) return { error: 'That backup is empty. Nothing was changed.' };
  const when = new Date(d.saved), career = parsed['vrstar.career'], vault = parsed['vrstar.vault'];
  return { data: parsed, info: { when: Number.isNaN(when.getTime()) ? null : when, xp: career ? career.xp : 0, ships: vault ? vault.ships.length : 0, run: !!parsed['vrstar.run'] } };
}
// The backup replaces the whole campaign: what it does not hold is cleared. If the browser refuses part-way, everything goes back as it was.
export function applyBackup(data) {
  return restore(SAVE_KEYS, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)])));
}

// -> promise of true / false (false: this page is not allowed to hand out files, or the player said no)
export async function downloadBackup() {
  const filename = `vr-star-backup-${new Date().toISOString().slice(0, 10)}.json`, text = makeBackup();
  if (window.top !== window) {   // shown inside another page (the PC test page): a plain download does nothing there, the host has to allow it
    try {
      const host = window.claude && window.claude.use && await Promise.race([window.claude.use('downloads'), new Promise((r) => setTimeout(r, 3000, null))]);
      if (!host) return false;
      await host.save({ filename, data: text }); return true;
    } catch (e) { return false; }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
export function chooseBackup(done) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.json,application/json';
  input.addEventListener('change', async () => {
    const f = input.files && input.files[0];
    if (!f) return;
    if (f.size > 5e6) { done({ error: 'That file is not a backup of this game.' }); return; }
    try { done(readBackup(await f.text())); } catch (e) { done({ error: 'That file could not be read.' }); }
  });
  input.click();
}
