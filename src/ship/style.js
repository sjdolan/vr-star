// ---------------------------------------------------------------------------
// style.js - how the player's own ships and pilot look, and what the ships are called. Chosen in run/garage.js, painted by ship/paint.js and ship/pilotBody.js.
//
//   style.ship(cls)            { hull, trim, lights, cockpit, name } of one of the three ships you can start in (STYLED); ids from the lists below, 'factory' = as built
//   style.setShip(cls, k, v)   style.resetShip(cls)
//   style.pilot  style.setPilot(k, v)  style.resetPilot()
//   style.look(cls)            the outside paint as one short text ('navy|black|ice'), or null for a ship as built or one that cannot be painted
//   style.on(fn)               fn() after every change     style.reload()   read it again (another player, a backup)
//   ownLabel(cls)              'SF2 SAWTOOTH', or 'SF2 ' and your own name for it
// Saved per player in localStorage 'vrstar.style' { v, ships, pilot }: ids, not colours, so the colours can still be tuned. An id nobody knows is 'factory'.
// ---------------------------------------------------------------------------
import { CONFIG, shipMarker, withMarker } from '../config.js';
import { readSave, writeSave } from '../run/saves.js';

const KEY = 'vrstar.style';
export const STYLED = ['kestrel', 'talon', 'bassdrop'];   // SF1, SF2, SF3
export const SHIP_NAME_MAX = 12;
export const cleanShipName = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 -]/g, '').replace(/\s+/g, ' ').trim().slice(0, SHIP_NAME_MAX).trim();

const list = (o) => Object.entries(o).map(([id, [label, ...c]]) => ({ id, label, color: c[0], colors: c }));
// the outside: big surfaces, small parts, and the lit stripes, engines and canopy (four colours, top of the sun to the bottom)
export const HULLS = list({ factory: ['AS BUILT', null], white: ['ICE WHITE', '#e8ecf6'], crimson: ['CRIMSON', '#d22f45'], orange: ['TANGERINE', '#f07a2a'], yellow: ['SUNBEAM', '#f2c230'], lime: ['LIME', '#8fd03c'], teal: ['TEAL', '#25a898'], sky: ['SKY', '#4f9df0'], navy: ['MIDNIGHT', '#2c3f92'], pink: ['BUBBLEGUM', '#f07ac0'], graphite: ['GRAPHITE', '#565b6c'] });
export const TRIMS = list({ factory: ['AS BUILT', null], black: ['BLACK', '#20222c'], white: ['WHITE', '#d4d9e6'], navy: ['NAVY', '#1e2a68'], maroon: ['MAROON', '#6e1c34'], forest: ['FOREST', '#1f5a3c'], bronze: ['BRONZE', '#8a5a2a'], steel: ['STEEL', '#6f7c94'], gold: ['GOLD', '#c8962a'] });
export const LIGHTS = list({ factory: ['SUNSET', '#ffd84a', '#ff8f3a', '#ff3f8e', '#8d3dff'], ice: ['ICE', '#f0ffff', '#8ae8ff', '#3a9cff', '#3a48ff'], toxic: ['TOXIC', '#f4ff6a', '#9dff3a', '#2fd86a', '#0f8a80'], fire: ['FIRE', '#fff08a', '#ffb02a', '#ff5a1a', '#c81a2a'], candy: ['CANDY', '#ffe0f4', '#ff9ad8', '#ff4fd0', '#b23dff'], aurora: ['AURORA', '#c8ffd0', '#4affc0', '#2ac0ff', '#8a4aff'] });

// the pilot
const CLOTH = { navy: ['NAVY', '#2a3f86'], blue: ['BLUE', '#3f6fc4'], white: ['WHITE', '#dfe3ee'], black: ['BLACK', '#2a2b38'], red: ['RED', '#c8324a'], orange: ['ORANGE', '#ee7a2c'], yellow: ['YELLOW', '#ecc038'], green: ['GREEN', '#3c9a58'], teal: ['TEAL', '#2aa69a'], purple: ['PURPLE', '#7a4fc8'], pink: ['PINK', '#ee74b4'] };
const cloth = list(CLOTH);
export const PILOT = {
  cut: [['classic', 'CLASSIC'], ['plain', 'ONE COLOUR'], ['jacket', 'JACKET'], ['sleeves', 'SLEEVES'], ['stripe', 'STRIPE'], ['band', 'CHEST BAND']].map(([id, label]) => ({ id, label })),
  suit: cloth, second: cloth, piping: list({ pink: ['PINK', '#ff3f8e'], gold: ['GOLD', '#ffb03a'], cyan: ['CYAN', '#35d8ff'], lime: ['LIME', '#9dff3a'], white: ['WHITE', '#ffffff'], red: ['RED', '#ff3a3a'], violet: ['VIOLET', '#a86aff'], black: ['BLACK', '#22222e'] }),
  gloves: list({ black: ['BLACK', '#2b2b44'], white: ['WHITE', '#d8dcea'], tan: ['TAN', '#9a6a42'], red: ['RED', '#b02a40'], blue: ['BLUE', '#3458b0'], yellow: ['YELLOW', '#e0b030'] }),
  helmet: cloth, visor: list({ gold: ['GOLD', '#ffb43a'], cyan: ['CYAN', '#3ac8f0'], pink: ['PINK', '#ff5aa8'], violet: ['VIOLET', '#8a5af0'], smoke: ['SMOKE', '#3a3f52'], green: ['GREEN', '#5ae07a'] }),
};
const PILOT0 = { cut: 'classic', suit: 'blue', second: 'navy', piping: 'pink', gloves: 'black', helmet: 'white', visor: 'gold' }, SHIP0 = { hull: 'factory', trim: 'factory', lights: 'factory', cockpit: null, name: '' };
export const OUTSIDE = { hull: HULLS, trim: TRIMS, lights: LIGHTS };

export const pick = (from, id) => from.find((x) => x.id === id) || from[0];
const known = (from, id, or) => (from.some((x) => x.id === id) ? id : or);

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v), fns = [];
let data, ships, pilot;
function reload() {
  const d = readSave(KEY); data = isObject(d) ? d : {};
  ships = {}; for (const c of STYLED) { const s = isObject(data.ships) && isObject(data.ships[c]) ? data.ships[c] : {}; ships[c] = { hull: known(HULLS, s.hull, 'factory'), trim: known(TRIMS, s.trim, 'factory'), lights: known(LIGHTS, s.lights, 'factory'), cockpit: typeof s.cockpit === 'string' ? s.cockpit : null, name: cleanShipName(s.name) }; }
  const p = isObject(data.pilot) ? data.pilot : {}; pilot = {}; for (const k in PILOT0) pilot[k] = known(PILOT[k], p[k], PILOT0[k]);
}
const tell = () => { for (const f of fns) f(); };
function changed() { data = { ...data, v: 1, ships, pilot }; const ok = writeSave(KEY, data); tell(); return ok; }
reload();

export const style = {
  ship: (cls) => ships[cls] || SHIP0,
  setShip(cls, k, v) { if (!ships[cls] || ships[cls][k] === v) return; ships[cls] = { ...ships[cls], [k]: k === 'name' ? cleanShipName(v) : v }; changed(); },
  resetShip(cls) { if (ships[cls]) { ships[cls] = { ...SHIP0, cockpit: 'default' }; changed(); } },
  get pilot() { return pilot; },
  setPilot(k, v) { if (!(k in PILOT0) || pilot[k] === v) return; pilot = { ...pilot, [k]: v }; changed(); },
  resetPilot() { pilot = { ...PILOT0 }; changed(); },
  look(cls) { const s = ships[cls]; return s && [s.hull, s.trim, s.lights].some((x) => x !== 'factory') ? `${s.hull}|${s.trim}|${s.lights}` : null; },
  on(fn) { fns.push(fn); },
  reload() { reload(); tell(); },
};
export const ownLabel = (cls) => { const C = CONFIG.classes.list[cls], n = ships[cls] && ships[cls].name; return n ? withMarker(n, shipMarker(cls)) : (C && C.label) || String(cls).toUpperCase(); };
