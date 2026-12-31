// ---------------------------------------------------------------------------
// bindings.js - which button does what, for the Quest controllers and the Xbox pad. Changed on the CONTROLS screen
// (src/ui/controlsScreen.js), read by xrInput.js and desktopInput.js, and remembered in localStorage 'vrstar.controls'.
//
// Three layouts, each with its own buttons and switches:
//   quest   the normal Quest layout: thumbsticks fly
//   hands   Quest with HANDS-ON FLYING on: the triggers take hold of the cockpit's stick and throttle (src/input/grab.js)
//   pad     the Xbox pad
//
//   bindings.sources('quest', 'fire')       ['rt']: the buttons that do it
//   bindings.set('quest', 'fire', 'a')      A fires now; whatever A did gets the button fire had
//   bindings.short / say(...)               'RT' for a list, 'right trigger' for a sentence
//   bindings.option / toggle(id, 'swap')    the switches: swap = the two sticks trade jobs, invert = up and down reversed
//   bindings.handsOn, bindings.vr           the switch, and the Quest layout in use because of it
// Menus are not affected: there the buttons always do the same thing, so a strange layout can never lock you out.
// ---------------------------------------------------------------------------
const KEY = 'vrstar.controls';

const QUEST_BUTTONS = {
  a: ['A', 'A'], b: ['B', 'B'], x: ['X', 'X'], y: ['Y', 'Y'], lt: ['L TRIGGER', 'left trigger'], rt: ['R TRIGGER', 'right trigger'],
  lg: ['L GRIP', 'left grip'], rg: ['R GRIP', 'right grip'], ls: ['L STICK CLICK', 'left stick click'], rs: ['R STICK CLICK', 'right stick click'],
};
const { lt, rt, ...NO_TRIGGERS } = QUEST_BUTTONS;
const FIRE = ['fire', 'FIRE'], BOOST = ['boost', 'BOOST'], TARGET = ['target', 'NEXT TARGET'], DRIFT = ['drift', 'DRIFT'], PAUSE = ['pause', 'PAUSE'];
const WEAPON = ['weapon', 'TURRET GUN (HOLD: SEAT)'], ROLL = [['rollL', 'ROLL LEFT'], ['rollR', 'ROLL RIGHT']];
const SLIDE = [['slideU', 'SLIDE UP'], ['slideD', 'SLIDE DOWN'], ['slideL', 'SLIDE LEFT'], ['slideR', 'SLIDE RIGHT']];

// buttons: id -> [short name, name in a sentence].  standard: button -> action.
export const LAYOUTS = {
  quest: {
    buttons: QUEST_BUTTONS, actions: [FIRE, BOOST, TARGET, DRIFT, ...SLIDE, WEAPON, PAUSE],
    standard: { rt: 'fire', lt: 'boost', a: 'target', b: 'drift', y: 'slideU', x: 'slideD', lg: 'slideL', rg: 'slideR', ls: 'weapon', rs: 'pause' },
  },
  hands: {
    buttons: NO_TRIGGERS, actions: [FIRE, BOOST, TARGET, DRIFT, ...ROLL, WEAPON, PAUSE],
    // the right thumb fires, like the button on top of a real stick; the left thumb has the thrusters, so you can do both at once
    standard: { a: 'fire', b: 'target', x: 'boost', y: 'drift', lg: 'rollL', rg: 'rollR', ls: 'weapon', rs: 'pause' },
  },
  pad: {
    buttons: {
      a: ['A', 'A'], b: ['B', 'B'], x: ['X', 'X'], y: ['Y', 'Y'], lb: ['LB', 'left bumper'], rb: ['RB', 'right bumper'], lt: ['LT', 'left trigger'], rt: ['RT', 'right trigger'],
      back: ['BACK', 'Back'], start: ['START', 'Start'], ls: ['L STICK CLICK', 'left stick click'], rs: ['R STICK CLICK', 'right stick click'],
      up: ['D-PAD UP', 'd-pad up'], down: ['D-PAD DOWN', 'd-pad down'], left: ['D-PAD LEFT', 'd-pad left'], right: ['D-PAD RIGHT', 'd-pad right'],
    },
    actions: [FIRE, BOOST, ['target', 'TARGET / TURRET GUN'], DRIFT, ...SLIDE, ...ROLL, ['look', 'LOOK AROUND (HOLD)'], ['seat', 'NEXT SEAT'], ['help', 'INFO PANEL'], PAUSE],
    standard: { rt: 'fire', x: 'fire', a: 'boost', lt: 'boost', y: 'target', b: 'drift', up: 'slideU', down: 'slideD', left: 'slideL', right: 'slideR', lb: 'rollL', rb: 'rollR', ls: 'look', rs: 'seat', back: 'help', start: 'pause' },
  },
};
// the Xbox pad's buttons by their number in the browser's "standard" layout
export const PAD_INDEX = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15 };

function createBindings() {
  const maps = {}, opts = {};
  let handsOn = false;
  const usable = (id, map) => {   // a saved layout: only known buttons and actions, and a button for every action
    const L = LAYOUTS[id];
    return map && typeof map === 'object' && Object.entries(map).every(([b, a]) => L.buttons[b] && L.actions.some(([k]) => k === a))
      && L.actions.every(([k]) => Object.values(map).includes(k));
  };
  function load() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* none yet, or no storage */ }
    for (const id of Object.keys(LAYOUTS)) {
      const s = saved[id] || {};
      maps[id] = { ...(usable(id, s.map) ? s.map : LAYOUTS[id].standard) };
      opts[id] = { swap: !!s.swap, invert: !!s.invert };
    }
    handsOn = !!saved.handsOn;
  }
  function save() {
    const out = { handsOn };
    for (const id of Object.keys(LAYOUTS)) out[id] = { map: maps[id], ...opts[id] };
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) { /* fine */ }
  }
  load();

  const api = {
    get handsOn() { return handsOn; },
    set handsOn(on) { handsOn = !!on; save(); },
    get vr() { return handsOn ? 'hands' : 'quest'; },
    action: (id, button) => maps[id][button] || null,
    sources: (id, action) => Object.keys(LAYOUTS[id].buttons).filter((b) => maps[id][b] === action),
    short: (id, action) => api.sources(id, action).map((b) => LAYOUTS[id].buttons[b][0]).join(' / '),
    say: (id, action) => LAYOUTS[id].buttons[api.sources(id, action)[0]][1],
    // Quest: pause on a stick click has to be held (xrInput.js, CONFIG.xr.pauseHold)
    held: (id, action) => action === 'pause' && id !== 'pad' && api.sources(id, action).every((b) => b === 'ls' || b === 'rs'),
    title: (id, action) => LAYOUTS[id].actions.find(([k]) => k === action)[1] + (api.held(id, action) ? ' (HOLD)' : ''),
    // Give an action one button. Returns the action that lost its only button to it and got the old one instead (or null).
    set(id, action, button) {
      const map = maps[id], other = map[button] || null, old = api.sources(id, action);
      if (other === action || !LAYOUTS[id].buttons[button]) return null;
      for (const b of old) delete map[b];
      map[button] = action;
      const moved = other && !api.sources(id, other).length ? other : null;
      if (moved) map[old[0]] = moved;
      save();
      return moved;
    },
    option: (id, name) => opts[id][name],
    toggle(id, name) { opts[id][name] = !opts[id][name]; save(); },
    reset(id) { maps[id] = { ...LAYOUTS[id].standard }; opts[id] = { swap: false, invert: false }; save(); },
    isStandard: (id) => !opts[id].swap && !opts[id].invert && Object.keys(LAYOUTS[id].buttons).every((b) => (maps[id][b] || null) === (LAYOUTS[id].standard[b] || null)),
    load,   // (for the tests)
  };
  return api;
}

export const bindings = createBindings();

// "Pull the right trigger", "Squeeze the left grip", "Press A"
export function pressWords(id, action) {
  const w = bindings.say(id, action);
  return w.endsWith('trigger') ? `Pull the ${w}` : w.endsWith('grip') ? `Squeeze the ${w}` : /click$/.test(w) ? `Click the ${w.replace(' click', '')}` : `Press ${w}`;
}
