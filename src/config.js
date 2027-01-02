// ---------------------------------------------------------------------------
// config.js - every number you might want to tweak lives here.
// Distances are in metres, speeds in metres per second, angles in degrees.
// ---------------------------------------------------------------------------

export const CONFIG = {
  // --- Rendering (kept light so the Quest 3 stays at a smooth frame rate) ---
  render: {
    maxDesktopPixelRatio: 1,   // sharpness on a PC monitor (1 = normal, lower = faster)
    xrFramebufferScale: 1.0,   // VR sharpness. 1.0 = Quest default. Try 0.8 if choppy, 1.2 for sharper.
    xrFoveation: 0.8,          // 0..1. Higher = blurrier edges of the view but faster.
    // Pause menu VR DETAIL: picks the headset render resolution (framebuffer scale) and foveation. Fewer pixels = less work for the
    // graphics chip, which is what limits big fights on the Quest. The resolution takes effect the next time you enter VR.
    xrDetail: {
      default: 'high',
      hangar: { scale: 1.2, foveation: 0.3 },   // in the hangar there is time to spare: with HIGH, this many times the resolution, and sharper edges
      levels: { high: { label: 'HIGH', scale: 1.0, foveation: 0.8 }, medium: { label: 'MEDIUM', scale: 0.85, foveation: 1.0 }, low: { label: 'LOW', scale: 0.7, foveation: 1.0 } },
    },
    xrFrameRate: 90,           // ask the headset for this refresh rate (Hz) in VR (Stephen's target: 90 against motion sickness). null = headset default
    desktopFov: 85,            // field of view on a PC monitor (wide enough to see the whole dash)
    desktopEye: [0, 0.02, 0.14], // PC eye position in the seat (a little back from the VR eye point so the dash fits; VR ignores this)
    near: 0.1,
    far: 12000,
  },

  // --- Look: comic-book ink style (effects/inkStyle.js). Toggle in game: pause menu, or B on a PC keyboard. ---
  ink: {
    enabled: true,            // start in the ink look (the last choice is remembered in the browser)
    outlines: true,           // black outlines round solid objects (inverted hull: costs extra triangles)
    outlineColor: 0x08070c,
    outlineWidth: 0.007,      // outline thickness, as a fraction of the screen height (~4 px on a 1080p screen)
    outlineFullUntil: 120,    // full thickness up to this distance (m), then thinner...
    outlineMinScale: 0.45,    // ...down to this fraction far away
    outlineDepthPush: 0.004,  // tucks the outline just behind the surface (fraction of distance)
    outlineDepthFar: 0.00002, // ...and this much more per metre of distance: from afar only what stands well clear of the hull behind it keeps its line. Fine lines on plates would flicker
    outlineMinPixels: 6,      // skip outlines on things smaller than this on screen (saves triangles)
    dots: {                   // printed dots instead of pen lines on ships, wrecks, rocks and debris (never the sky, stars or planets)
      spacing: [0.32, 0.1, 1], // metres from dot to dot on a fighter; bigger ships and rocks have bigger dots; least and most
      fade: [0.0035, 0.007],  // spacing as an angle to the eye (radians): below the first number an even tone, above the second full dots (fighter: 91 m, 46 m)
      strength: 1,            // 0 = pen lines, as before
      cockpit: 0.5,           // ...and inside the cockpit you sit in (0 = pen lines there)
      cockpitSize: 0.0125,    // spacing there, as an angle to the eye (radians)
    },
    // Lines that stay put on the model, like paint (effects/fixedInk.js): in the hangar. angle = how sharp an edge must be (degrees); share = of the face beside
    // it, least / most = how wide (m); shortest = no line on an edge shorter than this (m); open = also where a surface just ends; fade = gone / full at this width as an angle (radians)
    fixed: { angle: 38, share: 0.05, least: 0.004, most: 0.03, shortest: 0.12, open: false, fade: [0.0004, 0.0014] },
    bands: [0.12, 0.5],       // cel shading: light levels step at these angles (0 = edge-on to the sun, 1 = facing it)
  },

  // --- Where the pilot's eyes sit inside the ship (ship-local metres) ---
  // In VR the game moves the play-space so your real head ends up here.
  seat: { x: 0, y: 0, z: 0, q: null },   // where your head goes in VR (ship space) and which way you face (a quaternion; null = forward)

  // --- Flight model ---
  flight: {
    idleSpeed: 0,           // speed at zero throttle (0 = the ship coasts to a stop)
    minSpeed: 40,           // "crawling": at or below this the ship turns worst (cornering), it is the launch speed, and boost from a standstill builds on it
    reverseMax: 0.5,        // the throttle goes this far below zero: full reverse = this share of top speed (the boost then pushes backwards too)
    throttleCatch: 0.3,     // seconds the throttle catches at zero on its way through, so you can still just stop
    launchThrottle: 0.2,    // throttle set for you at launch and after a respawn, so you start moving
    maxSpeed: 260,          // speed at full throttle
    boostMultiplier: 1.8,   // afterburner makes you this much faster
    boostSeconds: 4,        // a full charge lasts this long (yours and every AI ship's)
    boostRefillSeconds: 10, // ...and takes this long to refill from empty while you are not boosting
    speedEase: 2.4,         // how quickly speed catches up with the throttle (bigger = snappier; was 1.2)
    boostEase: 1.2,         // ...and past top speed, where only boost takes you: how quickly it builds, and falls back afterwards
    throttleEase: 4.0,      // how quickly the throttle catches up with the target (was 2)
    inputSmoothing: 8,      // smoothing of the stick (bigger = more immediate)
    maxPitchRate: 110,      // degrees per second at full stick (was 90)
    maxRollRate: 110,       // (was 90)
    maxYawRate: 95,         // yaw is within 15% of pitch (was 55)
  },

  // --- Difficulty (src/difficulty.js): a level 1-5 on every AI pilot card (any personality, friend or foe). Level 3 = the AI as tuned (all 1s). ---
  difficulty: {
    default: 3,             // a new card starts at this level
    levels: [               // index 0 = level 1
      { beat: 0.35, aim: 3.0,  lead: 0.5,  dmg: 0.5,  turn: 0.75, speed: 0.88 },
      { beat: 0.65, aim: 1.8,  lead: 0.8,  dmg: 0.75, turn: 0.9,  speed: 0.95 },
      { beat: 1,    aim: 1,    lead: 1,    dmg: 1,    turn: 1,    speed: 1 },
      { beat: 1.1,  aim: 0.65, lead: 1.05, dmg: 1.15, turn: 1.08, speed: 1.04 },
      { beat: 1.3,  aim: 0.35, lead: 1.05, dmg: 1.4,  turn: 1.18, speed: 1.1 },
    ],
    // The campaign sets the foes' level per mission: by the row on the sector map, plus a bonus for elite hunts and bosses (wingmen stay at the default).
    runRows: [1, 1, 2, 2, 3, 3],  // slower ramp over 5 mission rows + the boss row (the last entry repeats); elites and the boss are one higher
    runBonus: { elite: 1, boss: 1, aceduel: 1 },
    danger: ['CALM', 'FAIR', 'TOUGH', 'HARD', 'DEADLY'],   // the whole mission's rating on the campaign map, 1-5
  },

  // --- The mixing deck (src/mix.js, src/ui/mixingDeck.js): difficulty faders, one mix for skirmish and one for the campaign ---
  //   stops   the values from the bottom of the fader to the top; normal = the one that changes nothing
  //   harder  how much pushing it UP matters to the needle (a rough guess): + = up is harder, - = up is easier
  mix: {
    groups: [{ id: 'foe', label: 'THE OPPOSITION', color: '#ff7a5a' }, { id: 'you', label: 'YOUR SIDE', color: '#7dff9a' }, { id: 'song', label: 'THE SONG', color: '#ff8af0' }],
    channels: [
      { id: 'skill', group: 'foe', label: 'SKILL', stops: [-2, -1, 0, 1, 2], normal: 0, harder: 1.2, about: 'How well enemy fighter pilots aim, turn and keep the beat. Levels run from 1 to 5.' },
      { id: 'accuracy', group: 'foe', label: 'ACCURACY', stops: [0.5, 0.65, 0.8, 1, 1.25, 1.5, 2], normal: 1, harder: 0.8, about: 'How straight enemies shoot, on top of their skill. Turrets already aim perfectly, so they only get worse.' },
      { id: 'guns', group: 'foe', label: 'GUNS', stops: [0.5, 0.65, 0.8, 1, 1.25, 1.5, 2], normal: 1, harder: 1, about: 'How hard enemy shots hit, from fighters and big ships alike.' },
      { id: 'armour', group: 'foe', label: 'ARMOUR', stops: [0.5, 0.65, 0.8, 1, 1.25, 1.5, 2], normal: 1, harder: 0.6, about: 'How much enemy ships can take before they blow up.' },
      { id: 'self', group: 'you', label: 'ARMOUR', stops: [0.5, 0.65, 0.8, 1, 1.25, 1.5, 2], normal: 1, harder: -1, about: 'How much your own ship can take, crashes included.' },
      { id: 'wingmen', group: 'you', label: 'WINGMEN', stops: [0.5, 0.65, 0.8, 1, 1.25, 1.5, 2], normal: 1, harder: -0.5, about: 'How hard your allies hit and how much they can take. Ships you escort count too.' },
      { id: 'timing', group: 'song', label: 'TIMING', stops: [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3], normal: 1, harder: -0.7, about: 'How close to the beat a shot has to be. Up is more forgiving.' },
      { id: 'tempo', group: 'song', label: 'TEMPO', stops: [0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15], normal: 1, harder: 0.3, about: 'How fast the songs play. Everyone fires on the beat, so faster songs mean more shots.' },
    ],
    // two switches, one at a time: what the trigger does (rhythm/rhythm.js). `harder` counts towards the needle like a whole mix (0 .. 1).
    triggers: [
      { id: 'auto', label: 'AUTO-TUNE', harder: -0.35, about: 'Hold the trigger down and your guns fire on every beat by themselves. Each shot counts as GOOD, never PERFECT.' },
      { id: 'loose', label: 'CACOPHONY', harder: -0.3, about: 'Every pull of the trigger fires, on the beat or not, and nothing jams. Off the beat, shots hit as FAIR (half strength).' },
    ],
    turretSpreadDeg: 2.5,    // ACCURACY at half: how far an enemy turret's shots may stray (at normal and above they do not)
    looseGap: 0.3,           // CACOPHONY: seconds between shots at the very least (hammering the trigger then does about the damage of near-perfect timing)
    xp: { slope: 0.9, least: 0.25 },   // campaign: a mix easier than normal earns 1 - slope x (how far the needle is to the left) of the XP, never under `least`
    // the MASTER fader's stops: where each fader goes, counted from normal, in the order above
    presets: [
      { label: 'SOUNDCHECK', at: [-2, -2, -2, -2, 2, 1, 2, -1] },
      { label: 'WARM-UP ACT', at: [-1, -1, -1, -1, 1, 1, 1, 0] },
      { label: 'SUPPORT ACT', at: [0, -1, -1, -1, 0, 0, 1, 0] },   // (half way to the WARM-UP ACT: pilots, your armour and your wingmen stay as they are)
      { label: 'STANDARD', at: [0, 0, 0, 0, 0, 0, 0, 0] },
      { label: 'CO-HEADLINER', at: [0, 1, 1, 1, 0, 0, -1, 0] },   // (half way to the HEADLINER)
      { label: 'HEADLINER', at: [1, 1, 1, 1, -1, 0, -1, 1] },
      { label: 'WALL OF SOUND', at: [2, 2, 2, 2, -2, -1, -2, 2] },
    ],
  },

  // --- Cornering (src/ship/cornering.js): a slow ship turns badly, so crawling is not the best tactic in a close fight ---
  cornering: {
    enabled: true,
    slowMul: 0.5,           // turn rate at minimum speed, as a share of full rate (ships and AI alike; drift is exempt)
    slowFrac: 0.18,         // ...and that worst turning ends at the ship's lowest speed, or at this share of its top speed if that is less
    cornerFrac: 0.33,       // full turn rate from this share of top speed without boost (the "corner speed"; it was about 0.49). Marked on the speed arc
  },

  // --- Thrusters: small sideways / up / down nudges (Xbox d-pad, keys I K J L; the AI can use controls.thrustX/Y/Z) ---
  // In normal flight the nudge fades after you let go (a sideways slide); in drift mode it sticks, like real RCS.
  thrusters: {
    accel: 90,              // m/s per second while a thruster is held
    maxNudge: 90,           // top sideways/vertical speed a nudge can build up (m/s)
    decay: 1.2,             // how fast a nudge fades in normal flight (per second); 0 in drift mode unless drift.drag
  },

  // --- Drift mode (toggle it: V on keyboard, B on Xbox pad, left X/Y button on Quest) ---
  // Engine cuts and the ship keeps its momentum while you turn freely (Newtonian, like real space).
  // Switching back turns the engine on and the ship's travel direction swings round to the nose.
  drift: {
    realignRate: 1.4,       // how fast travel direction catches up with the nose after leaving drift (bigger = snappier)
    drag: 0.0,              // slow-down per second while drifting (0 = true space, never slows; try 0.05 for a little friction)
    showMarkerOffNoseDeg: 1.5, // in normal flight the travel marker only appears when you are sliding this far off the nose
    markerSizeDeg: 2.6,     // size of the travel-direction marker
    markerEdgeDeg: 38,      // when your travel direction is further than this from the nose, the marker pins to the edge of view
  },

  // --- VR controllers ---
  xr: {
    // QUEST LAYOUT (Stephen's, 22 Dec; the buttons can be changed in the game: src/input/bindings.js):
    //   right stick = pitch + yaw  left stick = roll (left / right) + throttle (up / down)
    //   left trigger = boost       right trigger = fire
    //   grips = slide left / right (squeeze harder = stronger)   Y / X = slide up / down   A = next target   B = drift
    //   left stick click = weapon swap (hold = next seat)   HOLD the right stick click, not steering = pause   both stick clicks = recentre view
    thumbDeadZone: 0.15,        // for thumbsticks
    thumbCurve: 1.5,            // 1 = linear, higher = gentler near the centre
    invertThumbPitch: false,    // false: push the right stick forward = nose DOWN (like a plane). true: forward = nose up.
    gripDeadZone: 0.08,         // grips (thrusters): a resting finger is ignored
    gripCurve: 1.3,
    throttleRate: 1.2,          // left stick full push: throttle change per second (was 0.6)
    // HANDS-ON FLYING (CONTROLS screen, off by default): hold a trigger to take hold of the cockpit's stick / throttle (src/input/grab.js)
    handsOn: {
      reach: 0.18,              // take hold within this far (m) of the handle
      tiltDeg: 32,              // tilt your hand this far for full stick...
      stickTravel: 0.12,        // ...or move it this far (m); the two add up
      deadZone: 0.07, curve: 1.4,
      throttleTravel: 0.2,      // move your hand this far (m) from stop to full ahead (reverse: half of it)
      throttleGap: 0.015,       // the catch at zero: pull through this much (m) for reverse
      gripDeadZone: 0.25,       // rolling with the grips: a hand closed round the stick squeezes a little by itself
    },
    holdSeconds: 0.5,           // hold the left stick click this long = next seat (a shorter click = weapon swap)
    pauseHold: { seconds: 0.5, centred: 0.4 },   // pause on a stick click: hold it this long with that stick no further than this from its centre, so a stick pushed in by accident while steering never pauses
    turretAim: 'point',         // in a turret: 'point' (the turret follows where the right controller points) or 'stick' (right stick, like the Xbox pad)
  },

  // --- Desktop keyboard/mouse testing ---
  desktop: {
    invertPitch: false,     // false: Up arrow / drag mouse up = nose DOWN (flight-stick style)
    mouseDragRange: 160,    // pixels of mouse drag for full stick
    throttleRate: 1.0,      // W/S (or the pad's left stick) throttle change per second (was 0.5)
    lookMaxYaw: 1.9,        // d-pad look left/right limit (radians, ~110 degrees)
    lookMaxPitch: 1.0,      // d-pad look up/down limit (radians, ~57 degrees)
    lookSmoothing: 8,       // how quickly the view turns and springs back
  },

  // --- Weapons: twin laser cannons ---
  // --- Weapon effects (looks only: nothing here changes damage, speed, range or hits). src/effects/sparks.js + boltLook.js + beams.js ---
  fx: {
    sparkBudget: 6000,      // sparks alive at once (one draw call); the oldest are reused when it runs out
    bolt: {                   // src/effects/boltLook.js (drawn by beams.js)
      radius: 1.9,          // how far the glow reaches from the middle of a bolt (m); the white core is about a tenth of it
      length: 24,           // the bolt with its tapering tail (m): it grows to this as it leaves the gun
      farDist: 110,         // beyond this distance bolts are drawn proportionally thicker, so they stay visible
      rippleHz: 5,          // energy running back down the tail
      perfectPower: 1.3,    // your PERFECT shots: this much brighter, with two strands wound around them
      muzzleSize: 3.2, muzzleLife: 0.11, muzzleStreaks: 3,     // the flash at the gun
      ownMuzzle: 0.45, ownMuzzleAhead: 9,    // your own guns' flash: size and brightness x this, and this far (m) ahead of the gun
      streakWidth: 0.3, streakLength: 5, streakLife: 0.42,     // slivers of hot metal
      trailRate: 45, trailLife: 0.5, trailSize: 0.9,           // fine sparks shed in flight (per second, s, m)
      fizzle: 7,            // sparks when a bolt burns out at the end of its range
      hitFlash: 5, hitRing: 7, hitStreaks: 9, hitSparks: 14, hitSize: 2,   // a hit on a ship: flash and ring (m), streaks, sparks and their size (m)
      rockStreaks: 5, rockChips: 7,          // a splat on rock: streaks and glowing chips
    },
    drop: {                   // THE DROP's beam (src/effects/dropBeam.js)
      color: 0xff3fc8, life: 0.55, radius: 1.5,             // seconds it burns; m, the white core
      layers: [[1, 1, 0.9], [1.7, 0.45, 0.35], [2.7, 0.22, 0.05], [4, 0.1, 0]],   // tubes inside each other: [radius x the core's, brightness, how white]
      start: { y: -1.1, z: -5 },                            // where it comes out, from the cannons' place on the ship (m)
      rings: 5, ringSize: 26, hitFlash: 24, hitRing: 34,    // shock rings along the first part of it; the burst on each ship it goes through (m)
    },
    plasma: { look: 2.0, trailRate: 45, trailLife: 0.55, hitSparks: 30 },   // look = drawn size x the hit size
    flak: {
      flashTime: 0.7,       // the burst's fireball (was 0.25 s)
      ringTime: 0.9,        // the shock ring that shows the blast radius
      stars: 90, starLife: 1.6, starSize: 14,      // the firework shell: sparks thrown out to about the blast radius
      crackle: 40, crackleSize: 8,                 // late white crackles
    },
    boom: { stars: 110, life: 1.8, size: 7 },   // ships blowing up throw out a multicolour shell too
    comic: {                  // ZAP! POW! BOOM! beside the ships you shoot down (src/effects/comicHits.js)
      on: true,
      deg: 13, bigDeg: 19,    // how big the star looks, in degrees of your view (a fighter / a gunboat or bigger)
      bigRadius: 14,          // ships with at least this hit radius (m) get KABLAM! or KABOOM!
      pop: 0.1, hold: 0.55, fade: 0.16,   // seconds: springs up, stays, shrinks away
      max: 3,                 // stars on screen at once
    },
  },
  weapons: {
    fireRate: 6,            // shots per second (cannons alternate left / right)
    pattern: 'alternate',   // 'alternate' = one cannon per shot, 'linked' = both cannons every shot
    gunOffset: { x: 0.85, y: -0.5, z: -0.9 }, // where the cannons sit on the ship (+/- x for left / right)
    convergence: 300,       // metres ahead where both cannons' bolts meet (the crosshair distance)
    boltSpeed: 850,         // bolt speed on top of the ship's own speed
    boltLife: 1.18,         // seconds before a bolt fizzles out
    boltColor: 0xff3a2a,
    damage: 1,
    // Gimbal: the cannons swing up to this far off the nose to auto-lead the locked target.
    // Outside the cone (or with no lock) they fire straight ahead and you lead by hand.
    gimbal: { enabled: true, coneDeg: 6 },
    reticleAngleDeg: 1.0,   // apparent size of the crosshair ring (was 1.8)
  },

  // --- Target drones (practice targets: they fly around but do not shoot) ---
  // Off by default now that there is a real enemy. Set count to 3 for target practice.
  drones: {
    count: 0,               // how many are alive at once
    health: 3,              // laser hits to destroy one
    hitRadius: 7,           // forgiving hit sphere (metres)
    minSpeed: 55,
    maxSpeed: 95,
    spawnMin: 350,          // new drones appear this far ahead of you...
    spawnMax: 750,          // ...to this far
    spawnConeDeg: 40,       // ...inside this cone around your nose
    leaveDistance: 1500,    // a drone this far away is brought back near you
    respawnDelay: 1.5,      // seconds after one is destroyed before a replacement appears
    markerSizeDeg: 2.2,     // size of the red target bracket
  },

  // --- Derelict starship hulks: big wrecks to skim past and hide behind ---
  hulks: {
    sizeFactor: 1.0,        // multiplies every wreck's size (smaller wrecks = more room to fly between them)
    count: 13,               // loose wrecks scattered through the (wrapping) field (the first three sit near the start)
    clusters: 7,            // groups of wrecks packed together: tight lanes to thread, lots of cover
    perClusterMin: 3,       // wrecks per cluster (a random number between these)
    perClusterMax: 5,
    clusterRadius: 640,     // clusters spread this far from their middle (smaller = tighter)
    clusterMinFromStart: 700, // clusters keep at least this far from where you start
    laneClearance: 40,      // wrecks are never placed closer than this to each other (your ship is 12 m wide)
    fieldSize: 3000,        // the field repeats every this many metres
    scaleMin: 1.0,          // each wreck is built at a random size between these
    scaleMax: 1.5,
    damageScale: 1.2,       // crash damage multiplier (hard metal)
    station: { lightIntensity: 3.2 }, // the warm light that follows you around inside the station
    greebles: 150,          // visual-only detail pieces per wreck (lower = fewer triangles; maps with many wrecks use less)
  },

  // --- The station (src/world/stationDesign.js): where it is, and how far everything else keeps away from it ---
  station: {
    kind: 'tunnels',        // 'tunnels' = the cube station with six tunnels, 'cylinder' = the big drum (no tunnels), 'hub' / 'port' / 'frame' = the megastructure maps' centre pieces, 'none' = no station (see src/maps.js)
    position: [-450, 330, -850], // centre, metres from your start (it repeats every 3 km like the wrecks)
    radius: 700,            // size of the station's keep-out ball
    keepOut: 140,           // rocks, arches, debris and wrecks stay this far outside that ball (plus their own size)
  },

  // --- Arches: rocks with a hole right through them (collision follows the hole) ---
  arches: {
    count: 6,
    scaleMin: 26,           // ring radius in metres; the hole is about 1.2 x this wide (26..50 gives holes of ~31..60 m)
    scaleMax: 50,
    tube: 0.38,             // thickness of the stone ring relative to the ring radius
    spheres: 22,            // collision spheres around the ring
    solidFactor: 1.08,      // collision sphere size relative to the visible tube
  },

  // --- Big rock shapes (src/world/shapes.js). Each kind is one draw call however many there are. Maps change the counts ---
  // near = this share of them stands within nearRadius of the middle of the arena, where the fighting is.
  shapes: {
    near: 0.45, nearRadius: 950,
    gap: 45,                // clear space kept between a shape and any other solid when it is placed (your ship is 12 m wide)
    // TUNNELS: long hollow rocks, gently bent, that you can fly right through
    tunnels: { count: 2, scaleMin: 30, scaleMax: 40 },          // scale = radius of the bore in metres; the rock is ~5.5x as long
    // SPIRES: tall stone needles standing in groves, all leaning the same way: a slalom
    spires: { groves: 2, perGrove: 5, spread: 260, scaleMin: 80, scaleMax: 150 },   // scale = half the needle's height
    // CRYSTALS: clusters of glowing shards that pulse on the beat
    crystals: { count: 4, scaleMin: 45, scaleMax: 85, color: 0x35e0ff },            // scale = length of the longest shard
    damageScale: 1,
  },

  // --- Mines (src/world/mines.js): drift near one and it arms, beeps and blows up. Shoot one and it blows up at once ---
  mines: {
    fields: 2, perField: 5, spread: 170,   // small minefields; mines in a field are spread this far apart
    radius: 6,              // size of the mine itself
    trigger: 48,            // a fighter this close arms it...
    fuse: 1.0,              // ...and it goes off this many seconds later (keep moving and it misses you)
    blast: 85,              // blast radius: everyone inside is hurt, friend or foe
    damage: 14, edgeDamage: 4,   // at the mine / at the edge of the blast
    respawn: 25,            // seconds before a spent mine is replaced (never while a ship is close)
    avoid: 62,              // the AI pilots steer this far round them
  },

  // --- Beat gates (src/world/gates.js): big frames with an energy curtain that switches on and off with the music ---
  gates: {
    count: 3,
    scaleMin: 55, scaleMax: 75,   // radius of the frame in metres
    onBeats: 8, offBeats: 8,      // curtain on for this many beats, then open for this many
    warnBeats: 2,                 // it flickers for this many beats before it comes back on
    damage: 9,                    // flying through a live curtain costs this much (shields first). Lasers do not pass it either
    color: 0xff4fd8,
  },

  // --- Debris: plates, beams and lumps of wreckage that drift and tumble ---
  debris: {
    plates: 14,             // fewer, bigger pieces: mid-size cover rather than tiny dodge-only bits
    beams: 12,
    chunks: 20,
    sizeScale: 1.7,         // multiplies every piece's size
    fieldSize: 3000,        // wraps around you (same period as the rocks and wrecks, so the station keep-out works); smaller = denser
    driftMax: 5,            // slow drift speed (m/s)
    spinMax: 0.5,           // tumble speed (radians per second)
    damageScale: 0.5,       // crash damage multiplier (small pieces hurt less)
  },

  // --- Solid asteroids (the player and the Talon both crash and bounce) ---
  asteroids: {
    damageScale: 1,         // crash damage multiplier for rocks
    style: 'rock',          // 'rock' = grey-brown stone, 'ice' = pale faceted ice (maps change this)
    color: [0.07, 0.15, 0.25, 0.25], // hue, saturation, lightness, random extra lightness (also the arches)
    scaleMin: 16,           // smallest / biggest rock (a 'scale' is its radius in metres): mostly mid-size, few giants, no pebbles
    scaleMax: 62,
    scalePow: 1.7,          // bigger = more small rocks, smaller = more big ones
    solidRadius: 0.9,       // collision sphere = rock size x this (the rocks are lumpy, so ~90% of the visible size)
    shipRadius: 6,          // how big your ship counts as
    minImpactSpeed: 15,     // m/s into the rock below which it is only a harmless scrape
    damagePer100: 4,        // damage per 100 m/s of impact speed (full throttle head-on is about 9; afterburner kills)
    bounceSpeed: 1.0,       // rebound push, as a fraction of the impact speed (it fades out over about a second)
    speedLoss: 0.7,         // you lose this fraction of your speed on impact
    bounceTurnDeg: 60,      // the nose is knocked up to this far away from the rock (kept gentle for VR comfort)
    bounceTurnRate: 3.5,    // how quickly that knock plays out (per second; lower = slower, gentler swing; was 8)
    grace: 0.8,             // seconds after one impact before another can hurt
    avoidSeconds: 2.0,      // the Talon looks this many seconds ahead for rocks and steers around them
    avoidMargin: 25,        // ...and tries to miss them by this many metres
  },

  // --- Ship-to-ship collisions (src/world/shipCollisions.js + collisions.js): ships are solid to each other ---
  // Same feel as hitting a rock (bounce, crash damage, comfort vignette, slow nose knock), but shared by MASS:
  // the lighter ship takes most of the bounce and the damage. A fighter hitting a corvette bounces off hard; the corvette barely moves.
  shipCollisions: {
    enabled: true,
    mass: { stgen: 500, stgun: 500, stvent: 500, stcore: 500, talon: 1, kestrel: 0.6, bassdrop: 2.2, corvette: 12, lance: 45, bastion: 45, freighter: 30, hihat: 9, tamburo: 9, canticle: 9 },   // faction fighters use their base class's mass
    damageScale: 1,         // crash damage multiplier (on top of CONFIG.asteroids.damagePer100)
    minImpactSpeed: 12,     // closing speed share (m/s) below which a touch is only a harmless scrape
    bounce: 1.0,            // rebound push, as a fraction of each ship's share of the closing speed
    // AI pilots look ahead for other ships (any team, their target too) and swerve so they do not ram
    avoid: { enabled: true, seconds: 1.6, margin: 14, gain: 1.6 },
  },

  // --- Loading a mission (src/loading.js): a little work every frame, so the headset's picture never stands still ---
  loading: {
    msPerFrame: 12, msPerFrameVR: 12,   // how much of a frame may go into it (more = shorter, but choppier)
    cornersPerFrame: 60000,            // how much is sent to the graphics card per frame
    shaderWait: 8,                     // seconds to wait for the graphics driver, at most
    signDeg: 34, fadeOut: 0.25, fadeIn: 0.6,
  },

  // --- Between two campaign missions: out through a jump gate (src/run/departure.js), a hyperspace tunnel round your cockpit (src/effects/hyperspace.js) ---
  hyperspace: {
    enabled: true,
    colors: ['#35e0ff', '#ff5cf0', '#ffffff', '#8f7bff', '#ffd34a'],
    veil: { color: 0x5a4fb0, in: 0.35, out: 0.9 },   // the soft flash as you go in and come out (s)
    arrive: 1.6,              // the last streaks slow down and fade over this long (s)
    tunnel: {
      radius: 40, length: 1400, tile: 350,           // metres; tile = the streak pattern repeats after this much
      bigScale: { corvette: 1.8, capital: 3.2 },     // wider round a big ship
      back: '#17103a', end: 0x8f86d8, streaks: 48, lights: 10,
      speed: { jump: 700, load: 420, menu: 110 }, ease: 1.2,   // m/s: as you enter, while a mission loads, and calmly behind the results and the map
    },
    gate: {
      color: 0xb98cff, bossColor: 0xffd34a, openSeconds: 1,
      // how far ahead it opens and how wide it is (m), and how much room the way there needs
      sizes: { fighter: { distance: 1600, radius: 50, lane: 20 }, corvette: { distance: 1600, radius: 75, lane: 35 }, capital: { distance: 800, radius: 110, lane: 60 } },
      offAxis: [0, 8, 16, 28, 45, 70, 100, 140],     // degrees off your nose, tried in this order
      // your side leaves one at a time: the first sets off after wingAfter s, jumps are at least wingGap s apart, as soon as its nose is within
      // wingAim degrees of the gate (or after wingTurn s, if it is being held up); the last one waits until you are wingGo m from it
      wingAfter: 2.5, wingGap: 2, wingAim: 12, wingTurn: 6, wingGo: 500,
      chase: { ships: 2, after: 2, along: 0.6, aside: 300 },   // so many of the enemies who are left go for you. Nobody left? Then so many cut you off, this long after it opens (s): this far along your way, this far off it (m). 0 = nobody
      tellAfter: 2.3,                                // the panel's words come after the big message (s)
    },
  },

  // --- Crash comfort vignette (src/effects/comfort.js): the view narrows during an impact, then eases out ---
  comfort: {
    enabled: true,
    openDeg: 100,            // clear half-angle with no effect (beyond the edge of any headset view)
    closedDeg: 22,           // clear half-angle at the hardest hit
    softDeg: 20,             // width of the soft edge
    maxDarkness: 0.95,       // how dark the edge gets (1 = black)
    minStrength: 0.5,        // even a light bump narrows the view this much
    fullImpactSpeed: 160,    // impact speed (m/s into the rock) that gives the full effect
    holdSeconds: 0.3,        // stays narrow this long after the hit (re-armed by each bump)
    fadeOutSeconds: 1.1,     // then eases back out over this long
    riseRate: 14, fallRate: 5,
  },

  // --- Shields and hull (the player and the enemy use the same numbers: an even duel) ---
  // Damage hits the shields first. Shields recharge slowly once you have not been hit for a while.
  // Hull damage is permanent until you are destroyed (or repaired by a kill, see 'duel').
  defenses: {
    maxShield: 12,          // laser hits the shields soak up (every ship class multiplies this and maxHull)
    maxHull: 48,            // laser hits the hull takes once the shields are gone (was 10, 20, then 40)
    rechargeDelay: 3.75,    // seconds without being hit before shields start recharging (everyone has what Flux Coils Mk I used to give: -25%)
    rechargeRate: 0.98,     // shield points per second while recharging (about 12 s from empty; +40%)
  },

  // --- The ejector seat (src/ship/eject.js) ---
  eject: {
    enabled: true,
    lastChance: 2,            // the hull is at zero: this many seconds of explosions in which you can still get out (0 = none)
    bangEvery: 0.28,          // ...with an explosion about this often (s)
    reach: 0.13, reachDying: 0.2,   // Quest: squeeze the grip within this far (m) of the striped handle...
    pull: 0.16,               // ...and pull it down this far (m)
    hold: 1, holdDying: 0.5,  // Xbox LB + RB, or Backspace: held this long (s)
    warnHull: 0.3,            // the handle glows below this much hull
    oxygen: 90, lowAir: 20,   // seconds of air; it turns red and ticks below lowAir
    // Out: a short flash as the charge under your seat goes off, then your ship sinks away below you, boosts ahead and blows up in front of you.
    flashSeconds: 0.09, clearSeconds: 0.55, flashColor: 0xffb060, flashAlpha: 0.96,   // (the flash hides how much slower you are all at once)
    drop: {
      kick: 5, accel: 3,        // how fast (m/s) the ship leaves, and how hard its jets push it down (m/s2)
      boostAfter: 0.7, boost: 28,   // then its engines light: after this long (s), and how hard they push it ahead (m/s2)
      seconds: 3,               // it blows up after this long: ahead of you and a little below, where you are looking anyway
      bigScale: 0.035, bigSeconds: 0.035,   // ...a big ship goes further and takes longer (its engines light later too): + this x (its radius - 5)
      after: 1.3,               // you watch the explosion this long before the choices appear
      room: 28,                 // it needs this much free space (m, + its radius) that way, or it is the old way: a moment of black
    },
    darkSeconds: 0.25, lightSeconds: 0.9,   // out of the cockpit through a short moment of black (no rush of speed: VR comfort)
    clearOf: 60,              // how far (m) from your exploding ship you come to rest
    drift: {                  // you never hang quite still: you keep a little of your ship's motion, plus the push of the seat
      keep: 0.065, keepMin: 9, keepMax: 16,   // you drift on with this share of the ship's speed, but between these (m/s): slow, so that others can find you...
      start: 0.15, startMax: 40, ease: 1.6,   // ...and begin with this much more of it (m/s at most), which fades within a few times this long (s)
      push: 1,                // away from your ship, out of the seat's rockets (m/s)
    },
    lookRate: 75, snapDeg: 30,   // turning the seat: degrees a second on a PC, steps in VR
    rescueDamage: 0.5,        // the ship that fetches you takes this much of every hit on its way; its shields are full again when you take over
    pickupRange: 90, bigRange: 6,   // the ship that fetches you has to come this close (m; a big, slow-turning one: + bigRange x its radius)...
    slowDown: 0.35,           // ...and slows to this x the distance left (m/s) as it does
    pickup: {                 // ...then it flies a curve to a spot in front of you, side-on, so that you see what fetches you
      gap: 8, perRadius: 1.5,   // how far off (m) it stops: gap + this x its radius (further if there is no room to turn)
      seconds: [2.8, 5.2], bigTime: 1.6,   // the flight takes this long, depending on the distance; big ships x bigTime
      endSpeed: 2.5,            // it creeps on at this speed (m/s)
      showSeconds: 1,           // and you look at it this long before the picture goes dark
      keepOff: 8,               // no part of it comes nearer to your seat than this (m)
    },
    boardSeconds: 0.6,        // the fade to black before you are in its cockpit
    aloneSeconds: 5,          // campaign: nobody left to fight for you for this long = the fight is lost
    muffled: 0.55,            // how dull everything sounds through your helmet (0..1)
    panelDeg: 44, panelDownDeg: 24,   // the choices, in VR: how wide, and how far below straight ahead
    calls: ['I see you. Hold still, I\'m coming.', 'On my way. Save your breath, literally.', 'Hang on. I\'ll bring the ship to you.'],
  },

  // --- The canopy (src/ship/canopyDamage.js): with the hull nearly gone, hits crack the glass, and in the end it can blow out ---
  // Cracks muffle every sound but the beat. With the canopy open there is no sound left except the beat, which becomes your heartbeat.
  canopyDamage: {
    enabled: true,
    crackBelow: 0.3,         // hits that leave less hull than this (share of the full hull) can crack the glass; a repair does not mend it, only a new ship does
    breakBelow: 0.15,        // ...and hits that leave less than this can destroy the canopy
    crackChance: 0.8,        // the chance for a hit that costs `perHit` of your hull (bigger hits: likelier, smaller ones: less likely,
    breakChance: 0.65,       // so big ships, which take many small hits, are not luckier or unluckier than fighters)
    perHit: 0.083,
    firstCrack: 0.35, moreCracks: 0.25,   // how much the damage (0..1) goes up: at the first crack, and at each one after it
    creepSeconds: 60,        // cracks spread by themselves: this long from the first splinter to the worst (0 = they stay as they are)
    max: 7,                  // cracks at once
    sizeDeg: [15, 25],       // how far a crack reaches from its middle, as seen from your seat
    lineDeg: 0.15,           // thickness of the lines
    aheadClearDeg: 11,       // no cracks this close to dead ahead: you still have to aim
    frontDeg: 13, frontSizeDeg: 36, frontClearDeg: 4,   // ...but the first crack and every third after it sit this far off dead ahead, are this big, and only spare the crosshair itself
    hole: {                  // the blown-out canopy: a jagged hole in front of you, with tinted glass left round it
      upDeg: 7, fromDeg: 12, toDeg: 25,   // its middle is this far above dead ahead (the dash is below); its points reach in to `from`, its notches out to `to`
      edgeDeg: 50,           // the glass round it is drawn this far out, fading over the last 10 (more to draw = slower on the Quest)
      color: [0.42, 0.74, 1], tint: [0.16, 0.34],   // each piece of glass has its own strength between these two
      lineDeg: 0.3,          // thickness of the broken edge
    },
    sign: { seconds: 3.5, flashHz: 2, upDeg: 18, widthDeg: 28 },   // the CANOPY DAMAGED / CANOPY BROKEN warning
    muffleFromHz: 2600, muffleToHz: 260,   // sounds above this are cut: at the first splinter, and at the worst
    muffleVolume: 0.6,       // loudness at the worst (1 = no change)
    muffleSeconds: 0.12,     // how quickly it changes
    burstSeconds: 0.5,       // the canopy breaking is heard for this long before the silence
  },

  // --- The enemy fighter: the "Talon" ---
  enemy: {
    name: 'SAWTOOTH',
    hitRadius: 6,           // size of its hit sphere (metres)
    turnRate: 119,          // degrees per second of PITCH (a bit above the player's 110); yaw is ai.axisRatio.yaw of it
    cruiseSpeed: 150,       // normal speed
    minSpeed: 90,           // slowest it will fly while chasing
    maxSpeed: 260,          // same as the player's top speed without afterburner
    boostMultiplier: 1.6,   // it uses its afterburner when it is far behind you
    boostRange: 900,        // ...farther than this many metres away
    // Weapons: same bolts as yours (1 damage), a little slower so you can dodge them.
    fireRate: 5,            // shots per second while firing
    boltSpeed: 850,
    boltLife: 1.18,
    boltColor: 0xc24bff,    // violet, so you can tell its shots from your red ones
    damage: 1,
    fireRange: 600,         // only fires when closer than this
    gimbalDeg: 6,           // its cannons swing up to this far off the nose to lead you (same as yours)
    fireConeDeg: 5,         // ...it only fires when its nose is this close to where it is aiming (keep <= gimbalDeg)
    burstTime: 1.3,         // fires in bursts: this many seconds on...
    burstPause: 0.7,        // ...then this many seconds off
    // Aiming: it leads your ship but is never perfect.
    leadAccuracy: 0.95,     // 1 = perfect lead, 0 = shoots where you are right now
    aimErrorDeg: 1.0,       // random aiming error (bigger = worse shot)
    // Defence: when YOU are on ITS tail it throws the ship around.
    tailConeDeg: 12,        // you are "on its tail" when your nose is within this angle of it...
    tailRange: 800,         // ...and closer than this
    tailTime: 0.55,         // ...for this many seconds in a row
    evadeTime: 3.0,         // how long one evasive break lasts
    evadeCooldown: 2.5,     // minimum calm time between breaks
    extendDistance: 20,     // after flying this close it breaks away for a moment, then turns back (evolved: breaking away early just gives you its tail)
    extendTime: 0.4,
    spawnMin: 700,          // appears this far away
    spawnMax: 1000,
    spawnConeDeg: 35,       // inside this cone around your nose
    leaveDistance: 4500,    // if you fly this far away it is brought back to a safe spot (src/spawns.js)
    markerSizeDeg: 2.2,
  },

  // --- Ship classes (src/ship/classes.js): what you fly is picked on the launch screen ---
  // Numbers are multipliers on the normal values (so Rhythm mode's slower pacing still applies to every class).
  // hitRadius = how big the ship counts for bolts; crashRadius = how big it counts for rocks and wrecks.
  // Faction paints: the freighter's colours per faction (freighterModel.js). name = what that faction calls the freighter class
  // (design doc section 13). Phase 5a: the final faction colours (CONFIG.factions below has the rest of each faction's look).
  paints: {
    collective: { name: 'SUSTAIN',   hull: 0xb8c4d2, dark: 0x4a5a70, emi: 0x1e2a3a, cargo: [0x2fb8d8, 0xd85ccc, 0x6b5cff, 0xd8dde6], stripe: 0x35e0ff },
    syndicate:  { name: 'BOOTLEG',   hull: 0x9a6a48, dark: 0x4a4440, emi: 0x24180e, cargo: [0xc8641e, 0xe0b81a, 0x6a8a3a, 0x7d6c5c, 0x5a6470], stripe: 0x9dff3a },
    authority:  { name: 'CONTINUO',  hull: 0xeef0f4, dark: 0x1f2d55, emi: 0x161c2c, cargo: [0x1f2d55, 0xe4e8ee, 0x3a4a78], stripe: 0xffb02a },
    choir:      { name: 'OFFERTORY', hull: 0xe9e2d0, dark: 0x4a3a62, emi: 0x2a2234, cargo: [0xd4a838, 0xf0ece0, 0x7a4ab0], stripe: 0xb070ff },
  },
  // --- Factions (design doc phase 5a, "Factions in the run"). Each has its own look and ships, and its pilots fly with a flavour:
  //   colours: hull / dark (second plate) / trim / emi (hull emissive) / glow (canopies, lit strips) / fire (engine glow) / cockpit (frame tint
  //            when YOU fly one of its fighters). Team colour still shows on the wingtip beads and the bolts, so you can tell sides apart.
  //   ships:   what the lobby offers for that faction, light -> heavy, then the big ships (corvette and destroyers are reskinned per faction)
  //   names:   that faction's name for the shared big ship classes (the fighters carry their own labels)
  //   ai:      flavour (enemies/fighter.js). mult / abs go onto the class's AI numbers like a class's own;
  //            formation (Authority): wingmen hold slots off their flight leader until the fight is close, and share the leader's target
  //            swarm (Syndicate): a target already being attacked by friends looks this much closer for each one (they ganging up)
  //            canon (Choir): voices fire in a round: each pilot rests on its own beat of the bar and sings a note as it fires (a melody);
  //            dmgMul: their shots hit this much harder
  //            fleeHullFrac: run below this much hull once the shields are gone (Syndicate early, Choir never)
  factions: {
    collective: {
      letter: 'S', label: 'SYNTHWAVE COLLECTIVE', short: 'COLLECTIVE', badge: 0x35e0ff,
      ships: ['kestrel', 'talon', 'bassdrop', 'corvette', 'lance', 'bastion'],
      names: { corvette: 'SEQUENCER', lance: 'LANCE', bastion: 'BASTION', freighter: 'SUSTAIN' },   // (the Collective's classes: Arp light, Sawtooth medium, Bass Drop heavy, Sequencer corvette, Bitcrusher destroyer)
      ai: {},
    },
    syndicate: {
      letter: 'O', label: 'OFF-BEAT SYNDICATE', short: 'SYNDICATE', badge: 0x9dff3a,
      hull: 0xa8643a, dark: 0x5e5a54, trim: 0xe0b81a, emi: 0x24160c, glow: 0x9dff3a, fire: 0xc8ff4a, cockpit: 0xf0a060,
      ships: ['scat', 'shuffle', 'lowdown', 'hihat', 'corvette', 'lance', 'bastion'],
      names: { corvette: 'BACKBEAT', lance: 'RATTLETRAP', bastion: 'RATTLETRAP', freighter: 'BOOTLEG' },
      ai: { swarm: 0.55, fleeHullFrac: 0.32, mult: { aimErrorDeg: 1.5 }, abs: { extendDistance: 12 } },
    },
    authority: {
      letter: 'M', label: 'METRONOME AUTHORITY', short: 'AUTHORITY', badge: 0xffb02a,
      hull: 0xeef0f4, dark: 0x1f2d55, trim: 0x2a3e7a, emi: 0x161c2c, glow: 0xffb02a, fire: 0xffd27a, cockpit: 0xb4c6f4,
      ships: ['staccato', 'allegro', 'sforzando', 'tamburo', 'corvette', 'lance', 'bastion'],
      names: { corvette: 'MARCATO', lance: 'FORTISSIMO', bastion: 'FORTISSIMO', freighter: 'CONTINUO' },
      ai: { formation: { breakRange: 700, gap: 34, back: 26, catchUp: 1.25 }, focus: true, mult: { aimErrorDeg: 0.7 } },
    },
    choir: {
      letter: 'P', label: 'PULSAR CHOIR', short: 'CHOIR', badge: 0xb070ff,
      hull: 0xe9e2d0, dark: 0x4a3a62, trim: 0xd4a838, emi: 0x2a2234, glow: 0xb070ff, fire: 0xd0a0ff, cockpit: 0xdcc0ff,
      ships: ['cantor', 'chorister', 'requiem', 'canticle', 'corvette', 'lance', 'bastion'],
      names: { corvette: 'VESPER', lance: 'DIES IRAE', bastion: 'DIES IRAE', freighter: 'OFFERTORY' },
      ai: { canon: true, dmgMul: 1.35, fleeHullFrac: 0, mult: { aimErrorDeg: 0.85 }, abs: { extendDistance: 40, extendTime: 0.5 } },   // dmgMul: each shot hits harder, as each voice rests one beat in four
    },
  },
  // The freighter's flying (enemies/fighter.js route mode): straight down a clear lane to its jump gate. It holds its heading whatever
  // happens and only rolls, to bring its turret to bear on whoever is nearest.
  freighter: {
    defaultPaint: 'collective',
    jumpDistance: 45,       // it jumps this many metres short of the gate, so the jump streaks through the ring
    jumpTime: 1.1,          // seconds of the jump-out stretch before it is gone
    aimBeyond: 150,         // it steers for a point this far past the gate (a knocked freighter eases back onto its line)
    maxLeanDeg: 6,          // ...and its nose never points further than this off the straight line
    rollRate: 20, rollAccel: 14,           // degrees per second (and per second squared) of the turret roll
    rollStartDeg: 50, rollStopDeg: 15,     // it starts rolling when the enemy is this far off the top of the ship, and stops inside this
    slideRange: 25, slideAhead: 1.5,       // a rock this close to the hull (now or this many seconds ahead): slide away on the thrusters...
    slideMax: 30,                          // ...but no further than this off its line (after that it just shoulders the rock aside)
    // finding the lane (run/objectives.js findLane): metres kept clear all round it (the first that works), headings tried for each,
    // and how far a heading may stray from the one wanted
    lane: { clear: [90, 65, 45], tries: 80, maxTurnDeg: 80, maxPitch: 0.35 },
  },
  // Class markers: the short code in front of every ship's name ("SF2 SAWTOOTH"). First the faction's letter (CONFIG.factions[f].letter),
  // then the class code below: F fighter (1 light, 2 medium, 3 heavy), G gunboat, C corvette, D destroyer (1 = 4 turrets, 2 = 6), T cargo
  // freighter, B battleship (bosses: `mark` in their mission entry). Faction fighters use their base class's code.
  // Names are written WITHOUT the marker in this file; applyMarkers at the bottom puts it on.
  markers: { kestrel: 'F1', talon: 'F2', bassdrop: 'F3', hihat: 'G1', tamburo: 'G1', canticle: 'G1', corvette: 'C1', lance: 'D1', bastion: 'D2', freighter: 'T1', stgen: 'S', stgun: 'S', stvent: 'S', stcore: 'S' },
  classes: {
    default: 'talon',
    list: {
      talon: {
        label: 'SAWTOOTH', blurb: 'Fast, nimble fighter. Twin cannons.',
        hitRadius: 5, crashRadius: 6,
      },
      kestrel: {
        label: 'ARP', blurb: 'Light interceptor. Quicker and more agile than the Sawtooth, but thin shields and hull.',
        hitRadius: 3.8, crashRadius: 4.5,
        flight: { minSpeed: 1.0, maxSpeed: 1.12, boostMultiplier: 1.0, maxPitchRate: 1.3, maxYawRate: 1.3, maxRollRate: 1.35, speedEase: 1.25 },
        thrusters: { accel: 1.25, maxNudge: 1.1 },
        defenses: { maxShield: 0.6, maxHull: 0.55 },
        ai: {
          mult: { turnRate: 1.3, cruiseSpeed: 1.1, minSpeed: 1.0, maxSpeed: 1.12, boostMultiplier: 1.0 },
          abs: { hitRadius: 3.8 },
        },
      },
      // The heavy fighter / bomber ("Bass Drop", the Collective's name for the class): tougher and slower than the Talon, with a
      // BOMB on the bar line (CONFIG.bomb). Same cannons as everyone.
      bassdrop: {
        label: 'BASS DROP', blurb: 'Heavy bomber. Slow and tough; every bar line drops a bomb (big blast, great against big ships).',
        hitRadius: 7, crashRadius: 8, bomb: true,
        flight: { minSpeed: 0.85, maxSpeed: 0.8, boostMultiplier: 0.85, maxPitchRate: 0.68, maxYawRate: 0.68, maxRollRate: 0.7, speedEase: 0.85 },
        turnRamp: 0.35,
        thrusters: { accel: 0.8, maxNudge: 0.8 },
        defenses: { maxShield: 2.2, maxHull: 2.5 },
        asteroidDamage: 0.8,
        ai: {
          mult: { turnRate: 0.82, cruiseSpeed: 0.85, minSpeed: 0.85, maxSpeed: 0.8, boostMultiplier: 0.85 },
          abs: { hitRadius: 7, muzzle: { x: 2.0, y: -0.5, z: -4.2 }, turnAccelDeg: 260 },
        },
      },
      corvette: {
        label: 'SEQUENCER', blurb: 'Corvette. ' + '' +  'Big, slow and tough. Pilot seat with forward guns, plus two turrets you can swap into.',
        hitRadius: 16, crashRadius: 12,
        flight: { minSpeed: 0.7, maxSpeed: 0.68, boostMultiplier: 0.8, maxPitchRate: 0.21, maxYawRate: 0.21, maxRollRate: 0.21, speedEase: 0.7 },
        turnRamp: 1.0,                            // seconds for the turn / roll rate to build to full (heavy ship feel)
        thrusters: { accel: 0.6, maxNudge: 0.6 },
        defenses: { maxShield: 2.6, maxHull: 3 },
        weapons: { fireRate: 0.85, damage: 1.5 },
        gunOffset: { x: 3.2, y: -2.6, z: -16 },   // forward guns: out on the bow sponsons (ship metres)
        asteroidDamage: 0.6,                      // a heavy hull shrugs off scrapes a little
        // The AI flying a corvette (also the autopilot for your ship while you are in a turret): multipliers on CONFIG.enemy, plus fixed extras.
        ai: {
          mult: { turnRate: 0.19, cruiseSpeed: 0.7, minSpeed: 0.7, maxSpeed: 0.68, boostMultiplier: 0.85, fireRate: 0.85 },
          abs: { hitRadius: 16, muzzle: { x: 3.2, y: -2.6, z: -16 }, boomScale: 3, turnAccelDeg: 24, orbitK: 0.3 },   // turnAccelDeg: deg/s2, about 1 s to full turn rate
        },
      },
      // --- Destroyers (src/enemies/destroyerModels.js): NO forward guns, turrets only. From the bridge you fly it and lock
      // a target (every turret that can reach it switches to it: focus fire); swap into any turret with the seat button.
      // capital: a big ship (spawn spacing, the AI's blind-spot attack runs, bolt hits against its box shape)
      // hitRadius: its size for AI avoidance; bolts test its real box shape (src/world/shipShapes.js)
      // blindSpots: where fighters attacking it head for ([x, y, z] ship-space direction, how far out, cone in degrees)
      lance: {
        label: 'LANCE', blurb: 'Destroyer, 113 m. No forward guns: a heavy triple turret and three twins on the centre line. Fly it from the bridge (lock a target = focus fire) or take any turret.',
        capital: true, noGuns: true,
        hitRadius: 24, crashRadius: 20,
        flight: { minSpeed: 0.6, maxSpeed: 0.55, boostMultiplier: 0.75, maxPitchRate: 0.105, maxYawRate: 0.105, maxRollRate: 0.105, speedEase: 0.55 },
        turnRamp: 1.8,
        thrusters: { accel: 0.45, maxNudge: 0.5 },
        defenses: { maxShield: 7.8, maxHull: 9 },   // 3 x the corvette
        asteroidDamage: 0.4,
        blindSpots: [{ dir: [0, 0, 1], dist: 260, deg: 22 }],
        ai: {
          mult: { turnRate: 0.095, cruiseSpeed: 0.6, minSpeed: 0.6, maxSpeed: 0.55, boostMultiplier: 0.75 },
          abs: { hitRadius: 24, boomScale: 6, turnAccelDeg: 7, orbitK: 0.35, orbitRange: 650, standoff: 380, noGuns: true },
        },
      },
      bastion: {
        label: 'BASTION', blurb: 'Destroyer, 90 m broadside. No forward guns: three turrets down each flank (the middle ones heavy), blind off the nose and tail. It fights side-on.',
        capital: true, noGuns: true,
        hitRadius: 22, crashRadius: 20,
        flight: { minSpeed: 0.6, maxSpeed: 0.52, boostMultiplier: 0.75, maxPitchRate: 0.105, maxYawRate: 0.105, maxRollRate: 0.105, speedEase: 0.55 },
        turnRamp: 1.8,
        thrusters: { accel: 0.45, maxNudge: 0.5 },
        defenses: { maxShield: 7.8, maxHull: 9 },
        asteroidDamage: 0.4,
        blindSpots: [{ dir: [0, 0, 1], dist: 240, deg: 25 }, { dir: [0, 0, -1], dist: 240, deg: 25 }],
        ai: {
          mult: { turnRate: 0.095, cruiseSpeed: 0.6, minSpeed: 0.6, maxSpeed: 0.52, boostMultiplier: 0.75 },
          abs: { hitRadius: 22, boomScale: 6, turnAccelDeg: 7, orbitK: 0.9, orbitRange: 650, standoff: 380, noGuns: true },   // orbitK 0.9: turns side-on to bring a flank to bear
        },
      },
      // --- Faction fighters (src/enemies/factionModels.js, design doc phase 5a). base = the class whose numbers they start from (flight,
      // defences, AI, hit / crash sizes, collision shape); anything here goes on top (multipliers multiply). faction = whose ship it is.
      // turrets: Syndicate fighters carry small bolted-on turrets (AI-crewed, they fire at whoever is in reach).
      scat: { base: 'kestrel', faction: 'syndicate', label: 'SCAT', blurb: 'Syndicate light fighter. Odd wings, one big engine, a bit slower than an Arp but tougher.', card: 'light, scrappy',
        flight: { maxSpeed: 0.96 }, defenses: { maxHull: 1.25 }, ai: { mult: { cruiseSpeed: 0.96, maxSpeed: 0.96 } } },
      shuffle: { base: 'talon', faction: 'syndicate', label: 'SHUFFLE', blurb: 'Syndicate fighter. Two engines and two wings, none of them a pair, with a bolted-on tail turret.', card: 'fighter + tail turret',
        defenses: { maxShield: 0.85, maxHull: 1.2 }, flight: { maxPitchRate: 0.94, maxYawRate: 0.94 }, ai: { mult: { turnRate: 0.94 } } },
      lowdown: { base: 'bassdrop', faction: 'syndicate', label: 'LOWDOWN', blurb: 'Syndicate bomber. Broad, low and armoured: bombs on the bar line and two bolted-on turrets.', card: 'bomber + 2 turrets',
        defenses: { maxShield: 0.8, maxHull: 1.15 } },
      staccato: { base: 'kestrel', faction: 'authority', label: 'STACCATO', blurb: 'Authority light fighter. A crisp arrowhead, its wings held clear of the body: very fast, flies in tight formation.', card: 'light, formation',
        flight: { maxSpeed: 1.04 }, defenses: { maxShield: 1.15 }, ai: { mult: { cruiseSpeed: 1.04, maxSpeed: 1.04 } } },
      allegro: { base: 'talon', faction: 'authority', label: 'ALLEGRO', blurb: 'Authority fighter. Wings swept forward, a cannon on each tip, good shields; flights of them focus one target.', card: 'fighter, formation',
        defenses: { maxShield: 1.2, maxHull: 0.9 } },
      sforzando: { base: 'bassdrop', faction: 'authority', label: 'SFORZANDO', blurb: 'Authority bomber. A broad armoured flying wing: bombs on the bar line, heavy shields.', card: 'bomber, heavy shields',
        defenses: { maxShield: 1.2, maxHull: 0.9 } },
      cantor: { base: 'kestrel', faction: 'choir', label: 'CANTOR', blurb: 'Choir light fighter. A slim spire with organ-pipe engines: the fastest ship in the sky, thin armour.', card: 'light, fastest',
        flight: { maxSpeed: 1.08, minSpeed: 1.05 }, defenses: { maxHull: 0.9 }, ai: { mult: { cruiseSpeed: 1.08, maxSpeed: 1.08 } } },
      chorister: { base: 'talon', faction: 'choir', label: 'CHORISTER', blurb: 'Choir fighter. Gothic arch wings, stained-glass canopy; fast slashing passes.', card: 'fighter, fast passes',
        flight: { maxSpeed: 1.05 }, defenses: { maxShield: 1.1, maxHull: 0.95 }, ai: { mult: { cruiseSpeed: 1.06, maxSpeed: 1.05 } } },
      requiem: { base: 'bassdrop', faction: 'choir', label: 'REQUIEM', blurb: 'Choir bomber. A chapel swept back into a blade, with a raked spire and organ-pipe engines; bombs on the bar line.', card: 'bomber, chapel',
        defenses: { maxShield: 1.15, maxHull: 0.9 } },
      // --- Gunboats (design doc: a small capital ship, NO forward guns, turrets only). AI pilots only for now (no bridge to fly from yet).
      hihat: {
        faction: 'syndicate', label: 'HI-HAT', blurb: 'Syndicate gunboat, 53 m. A tug hung with cargo pods, five turrets bolted on all over. No forward guns.', card: 'gunboat, 5 turrets',
        capital: true, noGuns: true, aiOnly: true, gunboat: true,
        hitRadius: 15, crashRadius: 13,
        defenses: { maxShield: 1.2, maxHull: 2.8 },
        asteroidDamage: 0.6,
        blindSpots: [{ dir: [0, 0, 1], dist: 170, deg: 24 }],
        ai: {
          mult: { turnRate: 0.21, cruiseSpeed: 0.7, minSpeed: 0.7, maxSpeed: 0.62, boostMultiplier: 0.8 },
          abs: { hitRadius: 15, boomScale: 3.5, turnAccelDeg: 21, orbitK: 0.6, orbitRange: 520, standoff: 300, noGuns: true },
        },
      },
      tamburo: {
        faction: 'authority', label: 'TAMBURO', blurb: 'Authority gunboat, 38 m. An eight-sided fort with the same gun deck on all four sides, strong shields. No forward guns.', card: 'gunboat, 4 turrets',
        capital: true, noGuns: true, aiOnly: true, gunboat: true,
        hitRadius: 14, crashRadius: 12,
        defenses: { maxShield: 2.4, maxHull: 1.9 },
        asteroidDamage: 0.6,
        blindSpots: [{ dir: [0, 0, 1], dist: 170, deg: 22 }, { dir: [0, 0, -1], dist: 170, deg: 18 }],
        ai: {
          mult: { turnRate: 0.225, cruiseSpeed: 0.72, minSpeed: 0.7, maxSpeed: 0.64, boostMultiplier: 0.8 },
          abs: { hitRadius: 14, boomScale: 3.5, turnAccelDeg: 21, orbitK: 0.8, orbitRange: 560, standoff: 340, noGuns: true },
        },
      },
      canticle: {
        faction: 'choir', label: 'CANTICLE', blurb: 'Choir gunboat, 46 m. A cathedral drawn out into a blade, with a raked rose window; a heavy triple in each of its two bell towers. No forward guns.', card: 'gunboat, 3 turrets',
        capital: true, noGuns: true, aiOnly: true, gunboat: true,
        hitRadius: 15, crashRadius: 13,
        defenses: { maxShield: 2.0, maxHull: 1.8 },
        asteroidDamage: 0.6,
        blindSpots: [{ dir: [0, -1, 0.2], dist: 160, deg: 30 }],
        ai: {
          mult: { turnRate: 0.24, cruiseSpeed: 0.76, minSpeed: 0.72, maxSpeed: 0.68, boostMultiplier: 0.8 },
          abs: { hitRadius: 15, boomScale: 3.5, turnAccelDeg: 22, orbitK: 0.5, orbitRange: 600, standoff: 380, noGuns: true },
        },
      },
      // --- The cargo freighter (src/enemies/freighterModel.js, design doc phase 4): an NPC ship for the cargo missions, never flown by you
      // and not in the skirmish lobby (npcOnly). No forward guns, one light turret. It flies a ROUTE (f.route, set by run/objectives.js)
      // to a jump point and jumps out. Its look comes from a faction paint (CONFIG.paints), the slot phase 5 reskins.
      freighter: {
        label: 'FREIGHTER', blurb: 'Cargo hauler, 74 m. Slow, tough, one light turret. Flies its route to a jump point.',
        capital: true, noGuns: true, npcOnly: true,
        hitRadius: 26, crashRadius: 22,
        defenses: { maxShield: 1.6, maxHull: 3.6 },
        blindSpots: [{ dir: [0, -1, 0.3], dist: 160, deg: 30 }, { dir: [0, 0, 1], dist: 200, deg: 22 }],   // under the belly and astern: the turret cannot reach
        ai: {
          mult: { turnRate: 0.09, cruiseSpeed: 0.42, minSpeed: 0.4, maxSpeed: 0.45, boostMultiplier: 0.7 },
          abs: { hitRadius: 26, boomScale: 5, turnAccelDeg: 6.5, orbitK: 0, noGuns: true },
        },
      },
      // The parts of a station you can shoot (run/assault.js; models: enemies/stationParts.js). `fixed`: they are bolted on.
      stgen: { label: 'SHIELD GENERATOR', blurb: 'Part of a station.', fixed: true, capital: true, noGuns: true, npcOnly: true, hitRadius: 15, crashRadius: 15, defenses: { maxShield: 0.35, maxHull: 0.6 }, ai: { mult: {}, abs: { hitRadius: 15, boomScale: 3.5, orbitK: 0, noGuns: true } } },
      stgun: { label: 'GUN BATTERY', blurb: 'Part of a station.', fixed: true, capital: true, noGuns: true, npcOnly: true, hitRadius: 11, crashRadius: 11, defenses: { maxShield: 0.2, maxHull: 0.5 }, ai: { mult: {}, abs: { hitRadius: 11, boomScale: 2.6, orbitK: 0, noGuns: true } } },
      stvent: { label: 'WEAK POINT', blurb: 'Part of a station.', fixed: true, capital: true, noGuns: true, npcOnly: true, hitRadius: 15, crashRadius: 15, defenses: { maxShield: 0.05, maxHull: 0.8 }, ai: { mult: {}, abs: { hitRadius: 15, boomScale: 4, orbitK: 0, noGuns: true } } },
      stcore: { label: 'STATION CORE', blurb: 'Part of a station.', fixed: true, capital: true, noGuns: true, npcOnly: true, hitRadius: 20, crashRadius: 20, defenses: { maxShield: 0.05, maxHull: 1.9 }, ai: { mult: {}, abs: { hitRadius: 20, boomScale: 8, orbitK: 0, noGuns: true } } },
    },
  },

  // --- Corvette turrets (src/weapons/turrets.js): two ball turrets, dorsal (on the back) and ventral (under the belly) ---
  // Aim is azimuth (0 = dead ahead, + = right) and elevation (0 = flat along the hull, + = away from the hull).
  // Blind spots: nothing can fire dead astern (the engines), the ventral turret cannot fire at the bow
  // (so a fighter tucked in under the nose is safe from it), the dorsal cannot fire low over the bridge tower, and neither can fire into its own hull.
  turrets: {
    elMin: -6, elMax: 90,   // degrees of elevation either turret can reach on one side. Your stick can carry the barrels OVER THE TOP: pitching past straight up carries on down the far side, so the swing is 180 degrees (horizon, over the zenith, to the opposite horizon)
    aftDeg: 40,             // nobody fires inside this cone round dead astern
    bowDeg: 55,             // the ventral turret cannot fire inside this cone round dead ahead
    towerAzDeg: 30, towerElDeg: 20, // the dorsal turret cannot fire within this azimuth of dead ahead below this elevation (the bridge tower is in the way)
    turnRate: 120,          // degrees per second an AI gunner swings the turret
    pointRate: 180,         // Quest: ...and how fast your turret follows where you point
    playerRate: 90,         // ...and the most the stick swings it for you (degrees per second at full deflection)
    fireRate: 3,            // shots per second per turret (AI gunner; yours fires at the cannon rate)
    rhythmDamage: 0.6,      // in Rhythm mode an AI gunner's heavy bolt does this fraction of a fighter's (a turret supports the guns, it is not the main weapon)
    range: 750,             // AI gunners only open fire inside this
    aimConeDeg: 2.5,        // ...and once the barrels are this close to the lead point
    pivotHeight: 1.15,      // barrel pivot above the turret base (metres)
    muzzleLength: 5.0,      // barrels reach this far from the pivot
    eyeLift: [1.9, 1.9],    // where your eyes sit above the turret base (dorsal, ventral)
    gimbalDeg: 4,           // your turret's bolts bend onto a locked target's lead point if it is within this many degrees of your aim
    autopilotOrbit: 0.75,   // while you are in a turret the autopilot circles the enemy this much (0 = pure chase, 1 = flat broadside)
    sideGuns: { x: 1.3, drop: 0.6, muzzle: 2.8 },   // your own guns, one at each side of the gunner's cockpit: how far out to the side, below your eyes, and how far ahead their muzzles are (m)
    seatStepDeg: 45,        // your seat on the Quest looks straight out from the hull; the stick turns it in steps of this, up to 90 degrees either way
    // the line along the edge of what your turret can reach (src/weapons/turretArc.js): how solid it is until you push against it
    edge: { distance: 200, lineDeg: 0.35, hazeDeg: 7, color: 0xffa040, haze: 0xff3a2a, rest: 0.6, markDeg: 1.1 },
    // the two video windows on the bridge showing what each turret sees
    cam: { width: 256, height: 192, fov: 70, fps: 10, panelWidth: 0.4 },   // fps = total window refreshes per second (shared by both: each window 5 a second). Each one is a whole extra scene render.
    viewFadeSeconds: 0.28,  // the screen dips to black this long when you change seats
  },

  // --- Backing Vocals (src/weapons/backingDrones.js): the drones of that upgrade. They fire by themselves on every offbeat.
  backing: {
    share: 0.15,            // each shot does this share of what a GOOD shot of yours does
    range: 650, coneDeg: 70,   // they fire at your locked target, else at the nearest enemy, if it is this close (m) and this near your nose
    orbit: 7.5, ahead: 13,  // metres: how far out they circle, and how far in front of you (more round a big ship)
    turnTime: 7,            // seconds to go once round
    size: 0.75, kick: 0.5,  // how big they are (1 = about 3 m across), and how far a shot knocks them back (m)
    boltScale: 0.6, color: 0x35e0ff,   // color: the lit tips
  },

  // --- The Bass Drop's bomb (src/weapons/turretGuns.js, kind 'bomb'): a slow shell with a big airburst, dropped on the bar line ---
  // Rhythm mode: your cannon shot on beat 1 of the bar (the pink pulse, pip 1) also drops a bomb (a perfect shot makes it bigger).
  // Normal mode: a bomb leaves with the cannons every `cooldown` seconds. AI Bass Drops do the same on the bar line / the cooldown.
  bomb: {
    speed: 260, life: 2.6,      // slow and short: about 700 m of reach
    fuse: 22,                   // it bursts when it passes within this of a ship (plus the ship's own size)
    blast: 110,                 // blast radius (metres): full damage at the centre, 40% at the edge
    damage: 4,                  // normal mode
    rhythmDamage: 8,            // rhythm mode (x1.5 for a PERFECT bar-line shot)
    cooldown: 4,                // normal mode / AI without rhythm: seconds between bombs
    bigMult: 1.8,               // damage to corvettes and destroyers (it is the big-ship killer)
    aiDamage: 8,                // an AI Bass Drop's rhythm bomb
    aiChance: 0.8,              // chance an AI that is lined up drops its bomb on a bar line
    aiRange: 520,               // AI only bombs inside this
    size: 2.4, color: 0xff4fd8,
  },

  // --- Destroyers (Lance, Bastion): see CONFIG.classes.list for their numbers ---
  destroyer: {
    // AI destroyers keep a wide berth from the station, rocks and wrecks (src/enemies/fighter.js keepClear):
    // margin = metres of clearance beyond the hull, ahead = seconds along the flight path that are probed, gain = how hard it turns away
    keepClear: { margin: 220, ahead: [0, 1.5, 4, 9], gain: 2.5 },
    // the heavy triple turret: a flak shell (airburst, area damage, CONFIG.turretGuns.flak's blast) instead of bolts.
    // Rhythm mode: it fires only on the bar line, and the other turrets take turns over the bar (a rolling broadside).
    heavy: { damage: 2.5, rhythmDamage: 6, cooldown: 1.6 },
    turretDamage: 0.6,      // the twin turrets' bolts hit this hard compared with a corvette turret's (there are more of them)
    seatLabel: 'BRIDGE',
  },

  // --- AI big ships (corvette, gunboats, destroyers) with an enemy in their blind spot: they stop chasing it with the nose and swivel,
  // pitching, yawing and rolling, to bring their turrets round to it (src/enemies/fighter.js swivel). ---
  swivel: {
    enabled: true,
    range: 650,             // only for an enemy this close (metres)
    hitMemory: 4,           // whoever hit it in the last few seconds comes before the ship it is chasing
    startBelow: 0.3,        // it starts when less than this share of its guns can reach the enemy...
    startAfter: 0.5,        // ...for this long (seconds)
    stopAbove: 0.5,         // it stops once this share can...
    stopAfter: 1.2,         // ...for this long
    pickEvery: 0.4,         // seconds between looks at which way to turn
    keepOn: 0.35,           // how much it prefers to carry on the way it is already turning (share of its guns), so it does not dither
    lookAhead: 0.8,         // it aims for where the enemy will be this many seconds on
    turnCost: 0.4,          // how much it prefers a short turn (share of its guns that 180 degrees is worth)
    othersWeight: 0.2,      // how much the other enemies in range count, next to the one it is turning for
    // The manoeuvring jets help while it swivels: this much faster than its normal turn, and quicker into it
    turnMul: 2.2, accelMul: 3,
    speed: 0.5,             // share of its slowest fighting speed while it swivels, so whoever is behind it runs past
  },

  // --- The guns in your corvette turrets (no gimbal; swap with X). The AI gunners keep the heavy bolts (turrets above). ---
  turretGuns: {
    plasma: {
      speed: 260, life: 1.5,        // slow: about 400 m of reach, so it only works close in
      size: 1.3,                    // bolt radius (metres): it must touch the target
      damage: 1,                    // normal mode: shots at `rate` per second (about the cannons' damage per second)
      rate: 5,
      rhythmDamage: 1.5,            // rhythm mode: one shot on EVERY beat and half beat while the trigger is held (2.8 per second at 84 bpm = the cannons' damage per second)
      color: 0x40ffb0,
    },
    flak: {
      speed: 480, life: 0.95,       // about 450 m of reach, then it bursts
      fuse: 28,                     // bursts when it passes within this of an enemy (plus the enemy's own radius)
      blast: 55,                    // blast radius (metres): full damage at the centre, 40% at the edge
      damage: 2.5, rate: 1.2,       // normal mode
      rhythmDamage: 6,              // rhythm mode: fired on the beat (x1.5 for a PERFECT press)
      size: 1.6, color: 0xffa83a,
    },
  },

  // --- The lobby (launch screen): up to 10 pilots (you + 9 AI), each with a ship and a team (two rows of five cards) ---
  // Presets fill the lobby: [ship, team] per pilot, in order (the first is YOU); anyone not listed is off.
  // With free-for-all on, teams are ignored and every pilot fights alone.
  lobby: {
    maxPilots: 10, teams: 4,
    defaultPreset: 'duel',
    presets: {
      duel: { label: '1v1 DUEL', ffa: false, pilots: [['talon', 1], ['talon', 2]] },
      team: { label: '2v2 TEAM', ffa: false, pilots: [['talon', 1], ['talon', 1], ['talon', 2], ['talon', 2]] },
      ffa: { label: 'FREE-FOR-ALL', ffa: true, pilots: [['talon', 1], ['talon', 2], ['talon', 3], ['talon', 4]] },
      fleet: { label: 'FLEET 4v4', ffa: false, pilots: [['corvette', 1], ['talon', 1], ['talon', 1], ['talon', 1], ['corvette', 2], ['talon', 2], ['talon', 2], ['talon', 2]] },
      // faction presets (phase 5a): a third entry on a pilot is that card's faction (for the shared big ships; fighters carry their own)
      vsSyndicate: { label: 'VS SYNDICATE', ffa: false, pilots: [['talon', 1], ['kestrel', 1], ['talon', 1], ['scat', 2], ['scat', 2], ['shuffle', 2], ['lowdown', 2], ['hihat', 2]] },
      vsAuthority: { label: 'VS AUTHORITY', ffa: false, pilots: [['talon', 1], ['kestrel', 1], ['talon', 1], ['allegro', 2], ['allegro', 2], ['allegro', 2], ['staccato', 2], ['tamburo', 2]] },
      vsChoir: { label: 'VS CHOIR', ffa: false, pilots: [['talon', 1], ['kestrel', 1], ['talon', 1], ['cantor', 2], ['chorister', 2], ['chorister', 2], ['requiem', 2], ['canticle', 2]] },
      factionWar: { label: 'FACTION WAR', ffa: false, pilots: [['talon', 1], ['kestrel', 1], ['shuffle', 2], ['scat', 2], ['hihat', 2], ['allegro', 3], ['staccato', 3], ['chorister', 4], ['cantor', 4], ['canticle', 4]] },
      fleet5: { label: 'FLEET 5v5', ffa: false, pilots: [['talon', 1], ['lance', 1], ['corvette', 1], ['talon', 1], ['kestrel', 1], ['bastion', 2], ['corvette', 2], ['talon', 2], ['talon', 2], ['kestrel', 2]] },
      // just you, no AI: for flying around and checking the frame rate (key 0). The sortie never ends: pause > quit to leave.
      solo: { label: 'SOLO FLIGHT', ffa: false, pilots: [['talon', 1]] },
      // the carrier battle: five fighters a side and their carriers. `map`: choosing it also chooses that map. The first pilot of each team decides its carrier.
      carriers: { label: 'CARRIER BATTLE', ffa: false, map: 'carriers', pilots: [['talon', 1], ['talon', 1], ['kestrel', 1], ['talon', 1], ['bassdrop', 1], ['allegro', 2], ['allegro', 2], ['staccato', 2], ['allegro', 2], ['sforzando', 2]] },
      carriers2: { label: 'CARRIER BATTLE 2', ffa: false, map: 'carriers', pilots: [['shuffle', 1], ['shuffle', 1], ['scat', 1], ['shuffle', 1], ['lowdown', 1], ['chorister', 2], ['chorister', 2], ['cantor', 2], ['chorister', 2], ['requiem', 2]] },
    },
    // team colours (the AI's lights and bolts; your own team always shows in friendly green)
    teamColors: [0x3a8bff, 0xff4a3a, 0xc24bff, 0xffb02a],
    teamNames: ['BLUE', 'RED', 'VIOLET', 'AMBER'],
  },
  // light and bolt colours for AI pilots in free-for-all (one each)
  foeColors: [0xc24bff, 0xff8a2a, 0xff4aa0, 0x2affd5, 0xffe03a, 0x8aa0ff, 0xff4a3a, 0x9aff3a, 0xff6ad0],   // free-for-all: one per AI pilot of the lobby

  // --- Your wingman (same strength as you; shows in friendly green) ---
  ally: {
    hudColor: '#3affb0',    // bracket and squad-panel colour for friends
    boltColor: 0x3affb0,    // its shots are green so you can tell them from yours (red) and the Talons'
    spawnMin: 120,          // it appears this far from you...
    spawnMax: 220,
    spawnConeDeg: 70,       // ...inside this cone around your nose
    formationX: 45, formationY: 8, formationZ: 30, // when nothing is left to fight it flies here (right, up, ahead of you)
  },

  // --- How AI ships choose a target (all AI ships, friend and foe) ---
  ai: {
    boostRelight: 0.5,      // an AI that ran its boost dry waits until it is this full (0..1) before boosting again (CONFIG.flight.boostSeconds)
    retargetTime: 2,        // seconds between re-thinking who to attack
    stickiness: 0.7,        // <1: it must find a target clearly closer than this fraction before it switches
    retaliate: 0.85,        // <1: a ship that is shooting at it looks a bit closer than it really is
    // Mission roles (run/objectives.js: CONFIG.run.missions[kind].roles). An ESCORT stays with the ship it guards; a capital ship
    // holding its post fights near that spot; attackers go for the mission's target first.
    // a scavenger's dash for a cargo pod (salvage race, fighter.js gotoFly): it fights back only when someone is on its tail
    goto: { fightRange: 450, hitMemory: 2.5, speed: 0.85 },
    escort: {
      leash: 900,           // an escort only takes on enemies this close to the ship it guards...
      dropMul: 1.35,        // ...and gives up a chase that gets this many leashes away (unless that ship is right on its tail)
      selfDefence: 400,     // an enemy on my tail this close counts even outside the leash
      guardWeight: 0.7,     // target score: this share of the distance from the guarded ship, the rest from me
      threatMul: 0.55,      // an enemy going for the guarded ship looks this much closer
      retargetTime: 1.2,    // escorts re-think more often (an attacker can switch to the ship they guard)
      orbit: 280,           // with nothing to fight: circle the guarded ship at this radius
      anchorLeash: 1100, anchorOrbit: 450, anchorRadius: 350,   // a capital ship holding its post (Hold the Line): fights enemies this near its post; past anchorRadius it is pulled back (fully by 2x)
      // Your standing orders (campaign hangar; run/objectives.js applyOrders)
      closeLeash: 600,      // guarding YOU (stay with me): only takes on enemies this close to you
      closeRadius: 400,     // ...and further from you than this, even in a fight, it is pulled back (fully by 2x)
      catchUp: 450,         // ...and burns its afterburner to rejoin when it is this far from its place on your wing
      bigWingMul: 2.4,      // a corvette or destroyer flies this much further out on your wing
      orderEvery: 0.5,      // seconds between looks at who the objective is
      orderFocusMul: 0.05,  // 'attack objective': the target looks this much closer, so only an enemy right on its tail distracts it
      focusMul: 0.55,       // an attacker: the mission's target looks this much closer than it is (you can still pull them off it)
      // the attackers' plan (objectives.js plan): objective or escort? Scores; the highest wins (distance costs perKm per km)
      plan: { every: 1.5, ward: 1.0, wardShieldsDown: 0.5, wardHurt: 0.4, escort: 0.55, perKm: 0.35, hurtTarget: 0.5, onMe: 1.1, onMate: 0.35, threatRange: 700,
              screen: 0.25, screenRange: 700, hurtBelow: 0.35, hurtAvoidWard: 0.6, keep: 0.2, perEscort: 2 },
    },
    // Campaign: your fleet flies on your wing until the two sides meet (run/formation.js). Metres unless it says otherwise.
    wing: {
      on: true,
      gap: 17,              // clear space between neighbours, wing tip to wing tip (less than 14 and they start to swerve round each other)
      back: 2, step: 12,    // the first pair flies this far behind being level with you, each next pair this much further back
      up: 1,                // and a touch higher, clear of the edge of your cockpit
      bigFrom: 20, bigBack: 0.6, bigDown: 0.3,   // ships bigger than this fly outermost, and further back and lower by this share of their size
      turnRate: 3, rollRate: 0.8,                // how quickly the formation follows your nose / your roll (per second)
      close: 0.9, sideMax: 45, nearRange: 140, catchUp: 1.35,   // holding the place: metres a second per metre off; the most sideways; further off than nearRange it turns and flies there; the most speed over yours
      contact: 750,         // an enemy this close to you: the fight is on, everybody picks a target
      contactWing: 550,     // ...or this close to one of yours
      contactWard: 750,     // ...or this close to the ship you protect
      easeSeconds: 4,       // no afterburner for your fleet in the first seconds of a fight, so nobody shoots out ahead of you
      reformAfter: 2,       // seconds without an enemy in sight before they form up on you again (between waves)
    },
    separation: 70,         // metres: it steers away from other ships (not its target) closer than this
    smart: true,            // false = the old simple pilot (kept for comparison tests)
    brain: null,            // name of a trained neural-net pilot in src/enemies/brains/ (null = the scripted pilot only)
    // Smooth turning: the turn rate ramps up and down instead of snapping.
    turnAccel: 1800,         // degrees per second per second (the turn rate takes about 0.2 s to build)
    axisRatio: { yaw: 0.87, roll: 1 },   // its yaw / roll rate as a share of its pitch rate (the player's yaw is within 15% of pitch too); it turns on three axes, no cheating sideways
    turnGain: 12.7,        // how hard it brakes the turn when the nose is nearly on target (bigger = sharper)
    // Using cover: when it is being shot, it dives behind a wreck / rock / arch, then ambushes from there.
    cover: {
      hitWindow: 1.2,       // seconds after a hit during which it counts as "under fire"
      shieldFrac: 0,        // ...and it only runs for cover when its shields are below this fraction (0 = never: evolution found cover runs only hand you its tail)
      maxDist: 260,         // looks for cover this far away
      cooldown: 10,         // minimum seconds between cover runs
      maxTime: 3.5,         // gives up the run after this long
      arriveDist: 50,
      minAhead: 0.1,        // a hiding place must be at least this far ahead of the nose (cosine: 0.1 = within about 85 deg), or it can never get there in time
      ambushMin: 1.8, ambushMax: 3.8, // how long it waits (engine cut, drifting) before it pops out
    },
    // Drift flip: cut the engine, spin round and shoot at the chaser, then relight.
    flip: {
      minDist: 130, maxDist: 380, minSpeed: 45,
      time: 3.2, cooldown: 5, chance: 0.1,
      behindChance: 0.4, behindDeg: 110, behindMin: 70,   // target more than behindDeg off the nose, 70-380 m away: this chance per decision (0.35 s) to flip round on the drift
    },
    // Circle breaker (fighter.js breakCircle): it goes round and round close to its target without getting a shot. Once it has turned `turnDeg` degrees
    // like that (x byLevel for AI level 1-5, +- vary) it either cuts the engine, slides out and shoots back on the drift, or brakes into reverse so the
    // other overshoots. Fighters only; Ace and Hunter pilots, not the neural ones. Measure it with scripts/eval-loops.mjs.
    circle: {
      on: true,
      turnDeg: 270, vary: 0.25, byLevel: [1.3, 1.15, 1, 0.85, 0.7],
      range: 450, shotDeg: 12, shotTime: 0.3,       // only closer than this; its nose this near the target for this long = it had its shot, start counting again
      burst: 0.7,                                   // the drift starts with this many seconds of afterburner, so it gets clear before it swings round
      time: 4.5, slideSeconds: 0.8, cooldown: 2,    // the drift: how long, how long the thrusters push it out of the circle, seconds before the next trick
      dodge: true,                                  // throw the thrusters across your line of fire on every beat while it breaks away (false: random nudges)
      reverseChance: 0.5,                           // how often it reverses instead (only with clear space behind it)
      tailAfter: 2.5, tailRange: 220, tailChance: 0.25,   // someone sitting this close on its tail this long: chance (per 0.5 s) to brake into reverse
      reverse: { time: 4.8, speed: 0.5, clear: 220 },     // seconds, share of top speed, metres that must be free behind it
    },
    // Thread: dive through the hole of an arch to shake a pursuer.
    thread: {
      range: 650, tunnelRange: 950, tunnelMin: 520, minDist: 220, entry: 200, cooldown: 10, chance: 0.1, maxTime: 7, speed: 150, minAlign: 0.85,
    },
    // Going into the station after someone who hides in there (fighter.js siege): start after this many seconds without a view of them;
    // line up `start` metres out from the middle (the mouth is at 446) within `lined` metres of the tunnel's axis, then creep in; `middle` metres from the middle it stops aiming and runs on out of the far side.
    siege: { after: 8, start: 640, mouth: 500, lined: 26, middle: 70, speed: 55, maxTime: 45 },
    // Fixed routes round, through and into the carriers (src/enemies/lanes.js). Metres, seconds, metres per second.
    lanes: {
      berth: 120,             // how wide it goes round a hull
      gather: 320,            // where it lines up: this far outside the opening
      near: 90,               // a point on the way counts as reached this close
      spare: 5, funnel: 0.4,  // room it wants beside its wings in the opening, and how much more it may still be off per metre before it
      lineSpeed: 80, baySpeed: 50, clear: 220,
      tries: 3, maxTime: 90,  // misses before it gives up (a bay then takes it in anyway), and the longest a route may take
      repairHull: 0.6, repairShield: 0.5,   // home to a bay when hull AND shields are below these...
      chaseRange: 500, nearlyHome: 700,     // ...but not with an enemy this close behind (it fights back), unless the bay is nearer than this
      repairSeconds: 4, repairAgain: 30,
      strike: { from: 620, off: 230, speed: 95 },   // an attack run on a part of a carrier: starts this far out, breaks off this close (m), m/s
    },
    fleeHullFrac: 0.13,     // below this much hull the AI will not fight once its shields are drained...
    fleeBackFrac: 0.8,      // ...it runs (to a station tunnel if one is near) until the shields are back to this much
    fleeChaseRange: 600,    // ...but not while someone is on its tail closer than this (it turns and fights instead); corvettes never run
    breakTurn: false,       // evading: true = a hard break turn across the chaser's line of fire, false = the weaving break (evolution preferred the weave)
    realignMax: 1.3,        // seconds: the travel-direction swing after a relight is cut short after this long
    avoidLook: 1.7,         // smart pilot looks this much further ahead for obstacles (1 = like the old pilot)
    avoidNeed: 2.2,         // ...a heading counts as clear if nothing is within this many seconds of flight along it
    avoidGain: 3.2,         // ...and swerves harder (old pilot: 2.2)
    marginFans: [1, 0.4],       // feeler widths (x normal margin) avoidance tries in turn: normal, then narrow for tight spaces (a wider first try was no better)
    wallThrustRange: 50,    // within this many metres of a surface (beyond its own size) it fires its side / vertical thrusters away from it (0 = never)
    avoidWorker: true,      // run the avoidance fan searches on another CPU core (src/enemies/avoidService.js); false = on the main thread as before
    pathTurn: 0.85,         // avoidance checks the arc the ship really flies (nose swinging round at this share of its turn rate), not just a straight line (0 = old straight feelers)
    avoidSlow: 0.35,        // ...and eases off the throttle up to this fraction when something is close ahead
    // Close-range thruster strafing: in a fight it pushes itself up / down / sideways with the d-pad thrusters, so its nose stays on you while its path is hard to hit.
    strafe: { range: 270, aimedRange: 650, aimedConeDeg: 12.5 },
    gimbalErrorDeg: 0.25,   // smart pilot: its cannons' gimbal swings onto the true lead point (like yours), give or take this much (x the difficulty level's `aim`)
    aimLooseDeg: 2.5,      // ...plus this much for every AI at every level (22 Dec: Stephen wanted to die a little more slowly). Bigger = more misses
    corner: { fromDeg: 43, fullDeg: 61, speedMul: 1.0, range: 875, fightFrac: 0.4 },   // turning fight: from fromDeg off the nose it eases off (all the way at fullDeg), so it turns tighter, but no slower than fightFrac of the way from its lowest to its top speed
    pursuit: { standoff: 350, gain: 0.05, closeDist: 205, closeMul: 0.68 },   // chasing: speed = target's speed + (distance - standoff) x gain; inside closeDist no faster than closeMul x its speed
    jinkInterval: 0.45,
    // HUNTER personality (lobby: P / pad X / click the pilot name): the test bot as an AI pilot. Works a stick like yours (your Rhythm-mode rates),
    // aims at where you were `lag` seconds ago, never breaks off, fires on every beat it has a shot.
    hunter: { lag: 0.25, pitchRate: 85, yawRate: 74, rollRate: 90, smoothing: 8, bankDeg: 20, farDist: 500, boostAt: 900, closeDist: 180, fightThrottle: 0.7, closeThrottle: 0.35 },     // thruster jinks: how often it changes direction (seconds)
  },

  // --- Match structure: lives, the death fade, spectating (lives are chosen on the launch screen) ---
  // The carrier battle (src/world/carrierBattle.js; where the carriers lie: maps.js). First guesses, to be tuned by flying it.
  carrierBattle: {
    scrapSeconds: 180,      // phase 1
    salvos: 8, salvoBeats: 16,   // phase 2 lasts this many times 16 beats (4 bars): by then the carriers have arrived, and the shields fall. A big gun fires every half beat, the two sides in turn
    hullMinutes: 14,        // after that a hull lasts this long against all four enemy guns
    songs: [[0, 84], [1, 90], [6, 96], [3, 102]],   // the music of the four phases: [index into rhythm/tracks.js, beats a minute]. It takes the place of the song picked in the lobby
    cards: { distance: 14, widthDeg: 40, upDeg: 13, seconds: 5, least: 2.5 },   // what this phase is about, in big letters (phaseCards.js): how far, wide and high over your crosshair, how long; least = before the next may take its place
    // phase 3: three shield domes keep the reactor shut (hull = the share of the hull that goes with each); two of the three launch bays can be shot to
    // pieces: stock and refill = fighters in the hangar and seconds for a new one with 2, 1 and 0 of them left (the third always works)
    domes: { health: 60, hull: 0.08 },
    bays: { health: 80, stock: [12, 8, 4], refill: [60, 90, 120] },
    // phase 4: the reactor hangs over the middle of the tunnel. escape = seconds to get out once it blows; blastLeaves = share of your hull if you don't; ai = how much harder the AI pilots' shots hit it (their passes are quick)
    reactor: { health: 90, radius: 36, ai: 2.5, escape: 11, blastLeaves: 0.2 },
    lockRange: 1100,        // from how far you can lock on to all these (m)
    strikers: 2, defend: 0.6,   // AI pilots of a team on attack runs at the same time; how much rather they go for an enemy who is attacking their carrier (1 = no more than for others)
    // the turrets, awake from phase 3 on. kinds: every = beats between shots, range (m), loose = degrees of wobble, size x the smallest
    turrets: { boltSpeed: 430, boltLife: 2.2, damage: 3, color: 0xff7a2a, track: 3,
      hull: { health: 9, size: 1.5, every: 2, range: 800, loose: 1.4, dmg: 1 }, flak: { health: 15, size: 2, every: 4, range: 520, loose: 1.6, dmg: 1.2 }, tunnel: { health: 7, size: 1, every: 2, range: 520, loose: 1.6, dmg: 0.8 } },
    guns: {
      health: 150, radius: 50, lockRange: 1100,   // damage it takes, size of the target (m, times the gun's own size), from how far you can lock it
      warnBeats: 1, width: 25, damage: 25,        // the line of fire is lit this many beats before; the bolt hurts this close to it (m)
      flight: 8,                                  // beats a bolt is under way: it lands on a half beat too, two bars later
      size: 42, length: 230, glow: 1.7,           // looks: how far the glow of a bolt reaches from its middle (m; the white core is a tenth of it), its length with the tail, how bright
      dodge: 0.85, dodgePush: 45,                 // share of the AI pilots that get out of the way, and how hard (m/s)
    },
    repair: { fade: 0.4, rearm: 150, hint: 0.6 }, // seconds to black; how far off (m) you must have been before a bay takes you in again; hull share below which an arrow shows the way
  },

  match: {
    livesDefault: 3, livesMin: 1, livesMax: 9,
    // Big ships get fewer lives: a share of the LIVES setting (rounded, at least 1). Any card's lives can also be
    // set by hand on the launch screen (click the heart in the card's top bar, L key, or pad d-pad up / down on the card).
    livesByClass: { corvette: 0.67, lance: 0.34, bastion: 0.34, hihat: 0.67, tamburo: 0.67, canticle: 0.67 },
    // Your ship is destroyed: a warm glow fills the cockpit, then it fades gently to black. No shake, no spin.
    deathGlowSeconds: 0.8,      // fade up to the glow
    deathGlowAlpha: 0.7,        // how strong the glow gets (0..1)
    deathGlowColor: 0xff7a2a,
    deathBlackSeconds: 2.0,     // glow to full black
    blackHoldSeconds: 0.7,      // fully black before the next life / spectator view appears
    respawnFadeSeconds: 2.2,    // slow fade back in
    respawnProtect: 3,          // seconds you cannot be hurt after coming back
    endDelay: 2.5,              // seconds between the last kill and the fade to the results screen
    endFadeSeconds: 1.2,
  },

  // --- Where ships appear (src/spawns.js): team groups at the start, safe spots on a new life ---
  spawns: {
    teamRadius: 1150,       // each team's group starts this far from the arena centre (2 teams = ~2.3 km apart)
    minTeamGap: 1100,       // with many groups (free-for-all) the circle grows so neighbours are at least this far apart
    ffaHeight: 140,         // with more than 4 groups, alternate ones sit this far above / below
    formationGap: 90,       // side-by-side spacing inside a team's group (corvettes get 1.6x)
    formationStagger: 25,   // outer ships sit this much further back per place
    starView: 1800,         // at a pulsar or the black hole: you start where nothing nearer than this hides it (CONFIG.world.faceStar)
    altMargin: 120,         // spawns stay this far above where the AI starts steering away from the planet
    respawnTries: 80,       // candidate spots tried for each respawn
    respawnMin: 900, respawnMax: 2200, // candidates are this far from the middle of the fight / the arena centre
    respawnHeight: 350,     // and up to this far above or below it
    scoreCap: 2000,         // further than this from every enemy counts as "safe enough"
    lineOfFirePenalty: 900, // a candidate an enemy is pointing straight at scores this much worse
  },

  // --- Duel rules (simple; the full arcade loop with score comes in milestone 4) ---
  duel: {
    enemyRespawnDelay: 3,   // seconds after the enemy dies before a fresh one appears
    killRepair: { shield: 12, hull: 8 }, // reward for a kill: shields refilled, this much hull repaired
  },

  // --- A duel against another player over the internet (src/net/) ---
  net: {
    sendHz: 30,             // how often your ship's position goes to the other player
    pingSeconds: 1,         // how often the two clocks are compared
    leadSeconds: 4,         // from "both are ready" to the first beat (the countdown)
    maxGuess: 0.3,          // seconds a ship keeps flying straight on when news of it is late; after that it stops
    waitingAfter: 2,        // seconds without news before it says WAITING FOR THE OTHER PLAYER
    lostAfter: 20,          // seconds without a sign of life before the duel is called off
    joinSeconds: 20,        // give up joining after this long
    judgeSeconds: 0.6,      // after the last ship goes down, how long the host waits before calling it (both down in that time = a draw)
    ships: ['talon', 'kestrel'], livesDefault: 3,
    // Side by side against the AI (src/net/coop.js): the host's machine flies every AI ship
    // Another player as a wingman in your campaign (src/net/campaign.js): they fly in these missions, the others are still yours alone
    campaign: { missions: ['patrol', 'aceduel', 'crossfire', 'skirmish', 'elite', 'bomber', 'strike'], pay: 0.5, picHz: 3, picWidth: 960, picQuality: 0.6, pointSeconds: 5, pauseMs: 150, offBeat: 0.02, syncMs: 400, lostPaused: 300 },   // pay = share of the usual credits per hit and kill (two of you earn them); pic* = the picture of your map they see; pauseMs = notice before both games stop; lostPaused = lostAfter while paused
    aiHz: 20,               // how often it sends the other player where they all are
    coop: { wingmen: 2, wingmenMax: 3, foes: 4, foesMin: 2, foesMax: 6, wings: ['kestrel', 'talon'], foes: ['talon', 'kestrel', 'talon'] },
  },

  // --- Launch screen (the title screen you start on and return to after being destroyed) ---
  launch: {
    title: 'PULSAR SUPERSTAR',    // on the title screen (also in index.html)
    armDelay: 0.6,          // seconds before the screen accepts a launch press (stops an accidental one)
    panelWidthDeg: 56,      // how wide a menu looks (the pause menu: ui/pauseMenu.js)
    // The menus hang out in space, seen through the canopy: the cockpit covers them where they overlap (src/ui/menuPanel.js).
    space: {
      distance: 40,         // metres away
      upDeg: 15,            // their middle is this far above straight ahead: you look up a little to see all of them, and the dashboard stays below their buttons
      desktopFov: 50,       // on a PC the view tilts up to them by itself, and closes in to this many degrees so that they can be read
      titleFov: 60,         // ...for the title screen, which has less small print
      gunnerDistance: 2,    // the pause menu in a turret stays inside, this close (m): bars and barrels would cross it out there
      sharp: 1.5,           // dots on a menu, as against its 1280 x 960 layout (each way)
      behind: 6,            // they hide behind anything nearer than this (m): the whole cockpit, but no passing rock or ship
    },
  },

  // --- The hangar the game starts in, and the flight out of it (src/deck/) ---
  deck: {
    enabled: true,
    // metres, from your eyes (you sit on the deck): half = half the width; back / mouth = the wall behind you and the open end; lane = half the runway
    room: { half: 48, floor: -1.2, roof: 31.3, back: 14, mouth: -190, lane: 8 },
    menu: { distance: 15, upDeg: 20, fov: 1.15 },   // the menus hang this far away in here, just clear of the deck; fov: a PC's view closes in a little less on them
    // where you can sit (SETTINGS: HANGAR SEAT): at = your eyes, turn = degrees to the left, under = what the chair stands on (deckModel.js), upDeg = how high the menus hang there
    seat: 'walkway',   // ...until you choose another
    seats: [
      { id: 'deck', label: 'DECK', sub: 'Down among the ships', at: [0, 0, 0], turn: 0, under: 'ring' },
      { id: 'balcony', label: 'BALCONY', sub: 'Above the end of the runway', at: [0, 4.3, 0], turn: 0, under: 'balcony', upDeg: 15 },
      { id: 'walkway', label: 'WALKWAY', sub: 'High on the wall, over the ships', at: [-44.7, 11.7, -12], turn: -60, under: 'step', upDeg: 20 },
      { id: 'edge', label: 'OPEN END', sub: 'At the edge of space', at: [4, 0, -174], turn: 22, under: 'ring' },
    ],
    seatPanelDeg: 50, seatPause: 0.7,      // the "take a seat" panel; how long it says ALL SET (s)
    // parked: class, place, turn (degrees; 0 = nose to the open end), legs = how high the hull stands, feet = [x, z] of its legs, which reach this far up into it
    ships: [
      { cls: 'talon', x: -18.5, z: -20, turn: -24, legs: 2.6, reach: 0.8, leg: 1, feet: [[0, -6], [-2.5, 3], [2.5, 3]] },
      { cls: 'bassdrop', x: 20.5, z: -10, turn: 30, legs: 2.6, reach: 1.6, leg: 1.3, feet: [[0, -5], [-3, 3], [3, 3]] },
      { cls: 'kestrel', x: -19, z: 1, turn: -38, legs: 2.2, reach: 0.8, leg: 0.8, feet: [[0, -4], [-1.5, 2.5], [1.5, 2.5]] },
      { cls: 'corvette', x: 31, z: -47, turn: 14, legs: 3, reach: 4, leg: 3, feet: [[0, -14], [-5, 8], [5, 8]] },
    ],
    // a song of the campaign next door: hz = what comes through the wall, beatHz = the same for the kick, beat = how much louder it is, bodyHz / bodyDb = its
    // thump on small speakers; level = beside the music of a fight; leave = it dies away over this long as you fly out (s)
    music: { hz: 650, beatHz: 800, beat: 1.5, bodyHz: 120, bodyDb: 5, level: 0.5, leave: 3.5 },
    flight: {
      enabled: true,
      hum: [0.15, 0.45],                   // the engine, standing and at full speed (1 = flat out in a fight)
      fade: 0.45, rest: 2.2, lift: 1.6,    // to black and back (s); then it lifts this far (m) off the floor until `rest` (s)
      accel: 17, soft: 1.2, top: 95,       // down the runway: m/s2 (building up over `soft` s), m/s at most. Straight ahead only, which is easy on the stomach
      room: 13,                            // the parked ships stand further out when the one you fly is wider than this to each side (m): a destroyer
      stand: 1.2, tail: 7,                 // at the start: height of the belly over the floor, and of its tail from your chair (m)
      beyond: 150, flash: 0.35,            // the flash comes this far (m) outside, and takes this long (s)
    },
  },

  // --- Sound calibration (src/ui/calibrate.js): tap along to a click to measure how late your sound arrives ---
  calibrate: {
    interval: 0.75,         // seconds between clicks (80 a minute)
    leadIn: 4, clicks: 16,  // clicks to listen to first, then clicks to tap to
    startDelay: 0.6, volume: 0.35,
    earliest: 0.2,          // a tap up to this many seconds before a click belongs to it; anything later than that belongs to the click before
    minTaps: 10,            // fewer than this: try again
    spread: 0.05,           // half of the taps must be within this many seconds of the middle one, or they are too uneven to use
    pause: 0.9,             // seconds before the buttons of the result work: a tap too many must not press one
    stepMs: 5,              // left / right on the screen changes the setting by this much
  },

  // --- The flying lesson (src/run/tutorial.js), from the title screen ---
  tutorial: {
    cardDeg: 44, cardUpDeg: 17,   // the card with the words: width and height above the crosshair, in degrees of view
    listenSeconds: 6, shots: 4,
    ringRadius: 34, ringLost: 1100,
    rings: [[420, 12, 4], [420, 28, 10], [420, 35, -12]],   // [metres ahead, degrees right, degrees up] of where you are facing (the side may flip)
    boostRing: [650, 8, 0], boostSeconds: 1,   // ...and how long you must have boosted on the way to it
    slideRings: [[420, 10, 0], [420, 0, 10]], slideSeconds: 0.5,   // off to one side, then above: slide there; the least time on the thrusters
    driftRock: 260, driftLost: 850,   // metres behind you, and how far away is too far
    reverseSeconds: 1.5, trickAfter: 7, trickRange: 450,   // the trainer drifts on you once, this many seconds into the fight
    rocks: [[330, 0, 5], [380, 22, 8], [400, -25, -4]], rockRadius: 16,
    jamReadSeconds: 5, jamSkipSeconds: 25,
    fetchedReadSeconds: 7,   // the ejector seat: time to read the last words, in the ship that fetched you
    mission: {
      kind: 'tutorial', map: 'gas', track: 2,   // (track 2 = Chrome Horizon, 80 BPM, the slowest)
      lobby: { ffa: false, slots: [{ on: true, ship: 'talon', team: 1, pilot: 'ace', lives: 1 },
        { on: true, ship: 'kestrel', team: 2, pilot: 'ace', lives: 1, level: 1, scale: 0.25, speed: 0.8, turn: 0.6, hold: 'drill', name: 'TRAINER' },   // (two or three good shots; it turns slower than you, so you can always get your nose on it)
        { on: true, ship: 'kestrel', team: 1, pilot: 'ace', lives: 9, hold: 'friend', name: 'BUDDY' }] },   // (fetches you when you eject)
      script: { type: 'tutorial', hpPerMetre: 0.4, valuePerMetre: 0, perfectMult: 1 },
    },
  },

  // --- Targeting HUD ---
  targeting: {
    leadIndicator: true,    // show the lead pip on the locked target
    leadColor: 0xffd21a,    // pip colour normally
    leadOnColor: 0x7dff6b,  // pip colour when your crosshair is on it (shoot now!)
    leadHideDeg: 40,        // pip hides when it is farther than this from your nose (off screen)
    autoLock: true,         // lock the first target automatically (handy with one enemy)
    arrowRingDeg: 8,        // the off-screen arrow sits on a ring this far from the crosshair
    arrowHideDeg: 12,       // arrow hides when the target is within this angle of your nose
    color: 0xffd21a,
  },

  // --- Sound ---
  // --- Far-away ships as one merged piece (src/effects/shipLod.js): far fewer draw calls in big fights ---
  lod: {
    enabled: true,
    switchFactor: 26,   // the copy is shown beyond this many ship radii (~35 px wide on a Quest 3): Talon ~230 m, corvette ~800 m, destroyer ~1.5 km
    margin: 0.12,       // a little further out before switching to the copy than back (no flicker at the edge)
    mapShade: 0.85,     // textured hull parts: their colour times this in the copy (the metal texture darkens them on average)
  },

  audio: {
    enabled: true, volume: 0.35,
    hangar: 0.07,             // the air of the hangar behind the menus (deck/flightDeck.js)
    // How big a buffer the browser's sound thread works ahead with. 'interactive' = the smallest (least delay, but on a busy
    // headset any hiccup is an audible crackle), 'playback' = the largest (most robust). Rhythm mode's timing already allows for
    // the delay (rhythm.js uses the context's outputLatency). URL ?audioLatency=interactive|balanced|playback overrides it.
    latencyHint: 'playback', prerender: true,
    foghorn: { duck: 0.35 },   // the music drops to this share of its level while a carrier's foghorn sounds
    // Sounds come from where they happen: panned left / right, and duller from behind (audio.from). The nearest enemy's engine
    // can be heard within `range` metres, its pitch bending as it passes.
    direction: { pan: 0.9, behindHz: 1100 },
    enemyEngine: { range: 380, volume: 0.5, doppler: 1 / 500, updateHz: 20 },
  },

  // --- The campaign run (src/run/): a roguelite journey of missions across sector maps (design doc phase 1) ---
  run: {
    startShip: 'talon',
    // --- Phase 7: what the pilot keeps between runs (run/career.js, shown in the Patchbay) ---
    // XP is kept however a run ends. Ranks only add things: 'item:' joins the upgrade cards, 'ship:' is a free ship to start in,
    // 'offers' = more cards for the free starting upgrade, 'paint:' = a cockpit colour in the hangar, 'wingman:' = start with one from your roster.
    career: {
      xp: { mission: 10, boss: 50, core: 150, escape: 30, scan: 40, showdown: 80,   // a won mission; a sector boss; the last boss; out through the gate after it, and the Oratorio scanned
        timing: 10, good: 0.7, fair: 0.4, timingShots: 12 },   // up to `timing` per mission for being on the beat: PERFECT counts 1, a miss 0; in full from this many trigger presses
      starters: ['talon', 'kestrel', 'bassdrop'],
      rankOffers: 5,
      ranks: [
        { xp: 0, name: 'MOONLIGHT MIXER', unlocks: [] },
        { xp: 100, name: 'ONE PLANET WONDER', unlocks: ['ship:kestrel'] },
        { xp: 300, name: 'ASTEROID BELTER', unlocks: ['wingman:1', 'item:reverb'] },
        { xp: 600, name: 'STARSYSTEM SENSATION', unlocks: ['ship:bassdrop', 'item:encore'] },
        { xp: 1000, name: 'SUPERNOVA SOLOIST', unlocks: ['item:crowdsurfing', 'item:backing'] },
        { xp: 1600, name: 'GALACTIC GROOVEMASTER', unlocks: ['offers', 'item:glasscannon'] },
        { xp: 2500, name: 'PULSAR SUPERSTAR', unlocks: ['paint:gold', 'wingman:2'] },
      ],
    },
    // --- Phase 7c: the people who remember you between runs (run/people.js) ---
    people: {
      rosterMax: 4, missingMax: 4,            // wingmen who wait at the Patchbay; lost ones who may turn up in a rescue
      standingShare: 0.5, standingMax: 2,     // this share of your standing carries over to the next run, at most this far either way
      eliteChance: 0.6,                       // how often an elite hunt has a Descant ace in it (an ace duel always has)
      levelMax: 2, levelScale: 0.15,          // an ace gets a level better for each time they shot you down, with this much more shields and hull (the pilots' level itself stops at 5)
      habitsMax: 2,                           // and keeps this many habits
      callAfter: 5,                           // seconds into the fight before the ace calls you
      habits: {                               // what a beaten ace changes before they come back
        swift: { text: 'faster engines', speed: 1.1 },
        armoured: { text: 'thicker armour', scale: 1.25 },
        restless: { text: 'a new flying style', swapStyle: true },
      },
      grudge: 'You again. I sang you to sleep once already.',
      scarred: 'You left me drifting. I have learned a new verse.',
      eject: 'Ejecting! This song is not over.',
      // The Descant, the Choir's ace squadron (entries marked `ace` in the missions below)
      aces: [
        { id: 'kyrie', name: 'KYRIE', ship: 'cantor', pilot: 'hunter', hello: 'I am Kyrie. Ask for mercy now, it saves time.', gloat: 'Mercy was never in this hymn.' },
        { id: 'gloria', name: 'GLORIA', ship: 'chorister', pilot: 'ace', hello: 'Gloria, of the Descant. Do try to be worth it.', gloat: 'Glorious. For me.' },
        { id: 'sanctus', name: 'SANCTUS', ship: 'chorister', pilot: 'hunter', hello: 'This is holy space. I am Sanctus. Kneel or burn.', gloat: 'And so the noise ends.' },
        { id: 'lacrimosa', name: 'LACRIMOSA', ship: 'cantor', pilot: 'ace', hello: 'Lacrimosa here. I always weep for them afterwards.', gloat: 'I will shed one tear. Only one.' },
        { id: 'tenebrae', name: 'TENEBRAE', ship: 'chorister', pilot: 'hunter', hello: 'I am Tenebrae. I put the candles out.', gloat: 'One more candle out.' },
      ],
    },
    // --- Phase 7d: harder runs (run/volume.js) ---
    // A normal run is played at Volume 6. Winning at the Core opens the next one; each keeps the changes of those before it.
    volume: {
      base: 6,
      levels: [
        { at: 7, text: 'enemy pilots are a level better in the first two sectors', foeLevels: 1, foeSectors: 2 },
        { at: 8, text: 'traders stock one upgrade fewer and charge 20% more', shopLess: 1, price: 1.2 },
        { at: 9, text: 'the songs play 8% faster', tempo: 1.08 },
        { at: 10, text: 'every boss launches one more wave, with a gunboat',
          bossWave: { after: 38, msg: 'ONE MORE WAVE: GUNBOAT INBOUND', foes: ['gunboat', 'talon'], gunboats: { syndicate: 'hihat', authority: 'tamburo', choir: 'canticle' } } },   // seconds after the boss's own last wave
        { at: 11, text: 'no free hull repair after a win, and an ace in every elite hunt', noRepair: true, aceAlways: true },
      ],
    },
    maxLevel: 2,             // an upgrade can be taken twice (Mk I, Mk II), unless the item says otherwise
    sectorPriceRise: 0.25,   // prices rise this much per sector
    skipCredits: 20,         // credits for skipping a reward pick
    rewardChoices: 3,        // pick 1 of this many after a won mission
    shopItems: 4,            // items on a trader's shelf
    repairPrice: 60, repairShare: 0.5,   // trader: hull repaired (share of max hull) for this many credits
    dockRepairShare: 0.6,    // repair dock: free hull repair
    secondWay: 0.8,          // how often a stop on a sector map with one way on gets a second one, if there is a neighbour to lead to without crossing a path (map.js)
    bossTrader: true,        // every sector map ends with a trader, on every way to the boss (map.js)
    services: ['trader', 'repair', 'contact'],   // non-combat nodes every sector map gets (see run/map.js; a contact can sit in the first row)
    nodes: {
      trader: { label: 'TRADER', blurb: 'spend credits: upgrades, ships, pilots, repairs' },
      repair: { label: 'REPAIR DOCK', blurb: 'free repair, or overhaul one upgrade' },
      contact: { label: 'FACTION CONTACT', blurb: 'do a job for the Authority or the Syndicate: standing, and fighters on loan' },
      signal: { label: 'UNKNOWN SIGNAL', blurb: 'something out there is on the radio. Listen, and then decide' },
      distress: { label: 'DISTRESS CALL', blurb: 'somebody is calling for help. Listen, then answer it or fly on' },
    },
    // What an UNKNOWN SIGNAL can be (run/events.js). A sector's `signals` = how many are on its map. None comes twice in a run.
    events: {
      list: ['derelict', 'crate', 'favour', 'sound', 'distress'],
      // how often an event's best prize is a relic (run/relics.js) and not a Mk II upgrade: the derelict's vault, the crate if you open it, a flawless SOUNDCHECK
      relic: { derelict: 1 / 3, crate: 0.25, sound: 1 },
      // the decks of the dead ship, in order: what lies there, and the risk of trouble instead. awake = how often the trouble is a crew (a fight) and not a blast
      derelict: { awake: 0.5, blast: 0.15, leastHull: 0.1, repairBelow: 0.75, choices: 2,   // blast = share of your hull (never below leastHull); repairBelow: hull this low = the engine room gives you a repair; choices = upgrade cards to pick from
        decks: [
          { id: 'hold', name: 'CARGO HOLD', finds: 'some credits', risk: 0, money: 60 },
          { id: 'engine', name: 'ENGINE ROOM', finds: 'a hull repair or credits', risk: 0.25, money: 120, repair: 0.3 },
          { id: 'bridge', name: 'BRIDGE', finds: 'a free upgrade', risk: 0.45, item: true },
          { id: 'vault', name: 'SEALED VAULT', finds: 'a Mk II upgrade or a relic', risk: 0.65, top: true },
        ] },
      // the crate: hunters join your next `fights` fights after `at` seconds or your first kill; then he pays (more in later sectors, like the traders' prices)
      crate: { fights: 2, pay: 250, standing: 1, opened: -2, hunters: [['talon', 'ace'], ['kestrel', 'hunter']], arrive: { at: 20, from: 'behind' }, never: ['sosPilot', 'sosShip', 'sosTrap', 'evDerelict', 'evFavour', 'hardpoints'] },
      favour: { level: 1, lives: 2, gone: 0.25 },   // won: levels gained, lives in each mission from then on; refused: the chance they do not come back
      // SOUNDCHECK: credits for a win (more in later sectors), the score that also earns an upgrade, and how many cards to pick from (flawless: they are Mk II)
      sound: { pay: 120, upgrade: 0.8, choices: 3 },
    },
    // The distress call (run/distress.js): how likely each truth behind it is, and what helping a faction's freighter does for your standing with it
    distress: { odds: { pilot: 35, ship: 30, trap: 35 }, standing: 2, rival: -1 },   // (rival = the other faction hears of it)
    // --- Relics (run/relics.js): rare finds that change a rule, one of each per run ---
    relics: {
      from: ['elite', 'aceduel', 'strike'], choices: 2,   // a win in one of these missions lets you pick 1 of `choices`
      skip: 60,                                          // credits for taking neither
      slingshot: { mult: 3, drift: 1 },                  // the drift must last this many seconds
      sidestep: { seconds: 0.5, window: 0.1, rest: 4, gap: 0.5 },   // window: seconds either side of the beat; rest: beats before it works again; gap: beats since the last push of the thrusters
      slipstream: { reach: 45, speed: 0.6, fill: 2.5 },  // reach: metres from the rock's surface; speed: share of top speed you must fly; fill: seconds for a full boost
      laststand: { hull: 0.1 },                          // what is left of the ship's hull
      overdrive: { pay: 1.5 },
      // POWER CHORD: every `every` PERFECTs add a bolt to each shot, up to `max` (a shot is 2). An added bolt does `share` of a normal one's damage (all 6 = twice the damage).
      // layout = where the bolts leave, for 2, 3, ... bolts: [times the cannon's distance from the middle, metres up]
      chord: { every: 2, max: 6, share: 0.5, layout: [[[-1, 0], [1, 0]], [[-1, 0], [1, 0], [0, -0.9]], [[-1, 0], [1, 0], [-3, -0.3], [3, -0.3]], [[-1, 0], [1, 0], [-3, -0.3], [3, -0.3], [0, -0.9]], [[-1, 0], [1, 0], [-3, -0.3], [3, -0.3], [-5, -0.6], [5, -0.6]]] },
      // THE DROP: fire, keep the trigger held, let go on beat 1. full = beats held for a full charge, min = the fewest that work, show = when the gauge appears;
      // power = a full one's damage, in GOOD shots (x1.5 for a PERFECT release); reach = metres; wide = how far beside the beam it still hits; pays = credits, in bolt hits, per ship;
      // auto = with AUTO-TUNE (which keeps firing while you hold) each beat 1 is a Drop this much as strong
      drop: { full: 3, min: 2, show: 0.75, power: 7, reach: 1000, wide: 3, pays: 6, auto: 0.5 },
      syncopation: { window: 0.8 },                      // every timing window is this much of what it was
    },
    // --- Phase 6: fleet and allies (run/fleet.js) ---
    //   Ships you own: buy them at traders (shipyard card) or win one after a boss. You fly one (the flagship); the others fly
    //   with you as AI escorts (or stay in the hangar: the HANGAR screen's ESCORTS switch). Any owned ship shot down is LOST.
    //   TELEPORTER (a trader relic): when your ship dies you jump into another of your ships that is flying with you (never one in
    //   the hangar). Without it, or with none of them left on the field, your death ends the run (ejecting in time does not: src/ship/eject.js).
    fleet: {
      // The places in your fleet (flagship included): a ship only takes a place in the slot that lists its class. A full slot
      // means a new ship has to replace one of the ships in it. Two places are reserved: one corvette, one destroyer.
      slots: [
        { id: 'fighters', label: 'FIGHTERS', max: 4, ships: ['kestrel', 'talon', 'bassdrop'] },
        { id: 'corvette', label: 'CORVETTE', max: 1, ships: ['corvette'] },
        { id: 'destroyer', label: 'DESTROYER', max: 1, ships: ['lance', 'bastion'] },
      ],
      tradeIn: 0.5,              // swapping at a trader: the old ship pays this share of its list price...
      tradeInWreck: 0.5,         // ...down to this share of THAT when its hull is nearly gone (boss rewards: no trade-in, the new ship is free)
      escortLives: 1,            // an owned ship flown by the AI: one life (shot down = gone for the run)
      squad: 6,                  // the most of yours that fly one mission: you + five of your ships, wingmen and loaners (chosen in the hangar)
      shipOffers: 1,             // ship cards on a trader's shelf
      // price per class (and the first sector it is sold in); a boss win offers one of these free (reward card)
      ships: { kestrel: { price: 250 }, talon: { price: 300 }, bassdrop: { price: 400 }, corvette: { price: 1000, from: 1 }, lance: { price: 1900, from: 2 }, bastion: { price: 1900, from: 2 } },
      bossShip: true,            // a boss win puts a free ship among the reward cards (fleet full: swap one of yours for it)...
      bossShips: ['kestrel', 'talon', 'bassdrop'],   // ...one of these: the big ones have to be bought
      teleporter: { price: 220, name: 'TELEPORTER', blurb: 'when your ship dies, jump into another of your ships flying with you. The run ends when none is left out there' },
    },
    //   The Patch: permanent wingmen. Rescue a pilot (rescue mission) or hire one at a trader. One life: shot down = gone for the run.
    patch: {
      max: 3, lives: 1, level: 3,
      hirePrice: 170,
      ships: ['talon', 'kestrel', 'bassdrop'], pilots: ['ace', 'hunter'],
      names: ['FUZZ', 'ECHO', 'GLIDE', 'SIDECHAIN', 'VOCODER', 'TREMOLO', 'LFO', 'RESO', 'CHORUS', 'FLANGER', 'PORTAMENTO', 'BITRATE', 'VOLT', 'PHASER', 'CUTOFF', 'WAVETABLE', 'OCTAVE', 'DECAY'],
    },
    //   Fighters on loan from a faction (faction contact node): how many depends on your standing with it after the job.
    loans: {
      missions: 2,               // combat missions a loan lasts
      job: 2, rival: -2,         // standing for the faction you help / the other one
      byStanding: [[1, 1], [3, 2]],   // [standing at least, fighters lent]
      level: 3, lives: 1,
      priceStanding: 0.04,       // their sector's trader prices: -4% per point of standing with its owner (+4% per point below 0)
    },
    maxShips: 14,            // the most ships in one campaign mission, you included (the pilot pool; the skirmish lobby keeps its own lobby.maxPilots)
                             // a mission with several waves may set its own, higher maxShips: its waves then wait while this many are flying (run/objectives.js sendWave)
    // Missions grow with the squad you bring (run/missions.js): each pilot of yours counts `weight` points (1 if not listed), less the
    // wingmen the mission gives anyway. Every point brings `foes` more enemy fighters, and each of those adds `pay` credits to the win bonus.
    // A mission's own `growBy` replaces `foes` (no mission uses it now).
    // `perWave` instead sizes every wave, and the enemies there at the start, by your squad: your ships plus that many (-1 = one fewer), and never fewer than the mission lists (no extra win bonus: more ships to hit pay for themselves).
    // `escorts` instead lists them outright, for a squad of 1 (just you, with the wingman the mission gives), 2, 3... of your own ships, you included and every ship counted as one (Destroyer Strike).
    // At a boss with no room left for more ships, each missing one makes the boss `bossTough` tougher instead.
    scaling: { weight: { corvette: 2, lance: 3, bastion: 3 }, foes: 0.4, pay: 35, bossTough: 0.08, duoFoes: 1, ships: [['talon', 'ace'], ['kestrel', 'hunter']] },   // duoFoes: extra enemies when a second player comes along on a solo mission
    playerLives: 1,          // death ends the run (unless you carry the TELEPORTER and own another ship)
    allyLives: 2, enemyLives: 1,   // enemies get ONE life in standard missions (a mission can still set its own, e.g. the boss)
    repairAfterWin: 0.3,     // hull repaired after a win, as a share of max hull (stand-in until repair docks / traders exist)
    minHull: 0.05,           // leave a mission nearly dead and your ship still has this share of its hull
    // Money (credits): a little for every hit on an enemy ship, more for on-beat hits, a bonus per kill and per mission won.
    money: { hit: 0.7, fair: 1.4, onBeat: 2.8, perfect: 5.6, kill: 28 },
    // The songs for ordinary missions (indexes into rhythm/tracks.js), played in turn: each mission you fly gets the next one.
    songs: [0, 1, 2, 3],
    // The sectors of a run, in a FIXED order (phase 5b; design doc "Factions in the run"). Each is owned by a faction: its ships
    // fill the sector's missions (run/missions.js swaps the Collective foes for that faction's ships of the same class).
    //   signals how many UNKNOWN SIGNALs are on its map (run/events.js)
    //   rows    columns of mission choices before the boss      kinds  which row of rowKinds each row draws from (harder further on)
    //   levels  the foes' AI level per row (elites, aces and the boss get +1: difficulty.runBonus)
    //   (22 Dec: two more rows in every sector, no harder than the ones before them, so you reach each boss with more upgrades and ships)
    //   map     where the sector's missions are flown            bossMap  the boss is always at a pulsar (the Core: the black hole)
    //   easy    the first sector: missions with an `easy` block use it (fewer foes in the ones that were beating new pilots)
    //   boss    the mission key of the sector boss               bossTrack  the music of its boss fight: the faction's own track (index into rhythm/tracks.js)
    sectors: [
      { id: 'syndicate', name: 'THE OFF-BEAT REACHES', faction: 'syndicate', map: 'ice', easy: true, bossMap: 'pulsar_syndicate', boss: 'bossSyndicate', rows: 5, signals: 2, width: 3, kinds: [0, 1, 1, 2, 2], levels: [1, 1, 1, 2, 2], bossTrack: 4 },
      { id: 'choir', name: 'THE CHOIR PULSAR', faction: 'choir', map: 'neutron', bossMap: 'pulsar_choir', boss: 'bossChoir', rows: 5, signals: 2, width: 3, kinds: [1, 2, 2, 3, 3], levels: [2, 2, 2, 3, 3], bossTrack: 5 },
      { id: 'authority', name: 'GARRISON ORBIT', faction: 'authority', map: 'garrison', bossMap: 'pulsar_authority', boss: 'bossAuthority', rows: 5, signals: 2, width: 3, kinds: [2, 3, 3, 4, 4], levels: [3, 3, 3, 4, 4], bossTrack: 6 },
      { id: 'core', name: 'THE CORE', faction: 'choir', map: 'core', bossMap: 'core', boss: 'finale', rows: 3, width: 3, kinds: [4], levels: [4], bossTrack: 7 },
    ],
    // Where a campaign starts (run/arrival.js): you come out of hyperspace at `you`, near the Fat Cat and his ships. at = metres from the middle of the map, turn =
    // degrees to the left, sway = up and down (m); circle = [x, z, radius, m/s]: it flies round that point
    arrival: {
      map: 'gas', you: [0, 0, 0], look: 2.5,   // look: seconds before the first message
      ships: [
        { cls: 'bastion', at: [-118, 20, -92], turn: -50, sway: 1.5 },
        { cls: 'hihat', at: [95, 16, -95], turn: 48, sway: 1 },
        { cls: 'shuffle', at: [0, 52, 0], turn: 0, sway: 2, circle: [-118, -92, 72, 26] }, { cls: 'shuffle', at: [0, 48, 0], turn: 0, sway: 2, circle: [-118, -92, 84, 26] },
        { cls: 'shuffle', at: [58, 4, -52], turn: 58, sway: 0.8 },
      ],
    },
    // Where each sector's missions are flown (src/run/places.js; map names from src/maps.js): one list per row of the sector map, from
    // the way in to the boss. The run goes from the barren rim (ice, gas, dead moons, lava) by the pulsar and the first settled worlds
    // to cities and megastructures round the core. Bosses keep their own map (bossMap above).
    places: {
      syndicate: [['ice', 'gas'], ['gas', 'moon'], ['moon', 'ice'], ['lava', 'moon'], ['ice', 'lava']],
      choir: [['lava', 'neutron'], ['neutron', 'moon'], ['neutron', 'gas'], ['neutron', 'colony'], ['colony', 'neutron']],
      authority: [['garrison', 'colony'], ['garrison', 'neon'], ['neon', 'ring'], ['ring', 'garrison', 'topo'], ['neon', 'topo', 'ring']],
      core: [['ring', 'topo', 'dyson'], ['dyson', 'neon', 'topo'], ['dyson', 'core']],
      long: ['escort', 'sosShip', 'raid', 'asteroidrun', 'timetrial'],   // these need kilometres of clear space ahead, so they are never flown inside the topopolis
      stations: { kinds: ['hardpoints'], choir: ['orbit', 'ice'], authority: ['orbit', 'ring'], core: ['orbit', 'dyson'] },   // orbit = the station with tunnels: its last weak point is deep inside
      planet: ['dive'], worlds: ['lava', 'colony', 'neon'],   // these need a world below: worlds = where, if none of the row's places has one
    },
    // Standing with the two factions that can be friend or foe (Choir: always an enemy). It goes from -5 to +5.
    //   Winning a mission against a faction's ships in its sector changes it (onWin; ring trials and mining do not count); the Fat Cat's offer in the Syndicate sector does too (run/story.js).
    //   At that faction's boss (and the finale) good standing means fewer escorts and a chance each escort DEFECTS to your side.
    standing: {
      min: -5, max: 5,
      // (24 Dec: what pleases one costs you nearly as much with the other, so staying friends with both is very hard)
      sided: { won: [2, -2], lost: [1, -1] },   // crossfire: [the side you fought for, the other one]
      onWin: { syndicate: { authority: 1, syndicate: -1 }, authority: { authority: -1 }, choir: {} },
      offer: { price: 85, pay: { syndicate: 3, authority: -2 }, refuse: { syndicate: -1, authority: 0.5 } },
      // After any other win against the Syndicate's ships in its sector (never the boss) there is this chance that the Fat Cat offers to
      // overlook it: pay `cut` of what the mission paid you, and the Syndicate standing it cost comes back. Refuse: nothing more happens.
      overlook: { chance: 0.5, cut: 0.25 },
      // Each boss escort's chance to defect, by your standing with its faction: 0, 1, 2, 3, 4, 5 (in between: in proportion; below 0: none).
      // Ships there from the start roll; a boss marked `wavesDefect` lets the ones it launches later roll too.
      defect: [0, 0.15, 0.3, 0.45, 0.6, 0.6],
      dropPerPoints: 2,                       // one escort fewer per this many points (always at least one left)
      finaleHelp: 3,                          // at the Core: standing this high with the Authority or the Syndicate sends you 2 of their fighters
      // Help in a boss fight, from sector number `from` on: when you are behind in numbers, from `first` seconds in and at least `every` seconds apart, each OTHER faction you stand well with (never the
      // boss's own, never the Choir) has this chance, by your standing 0, 1, 2, 3, 4, 5, to send fighters. Whole points only (2.5 counts
      // as 2). One faction at a time, and each comes once a fight. How many is luck: at most the enemies flying at that moment (the
      // boss counts) less the ships on your side (you count), so help never takes you past even numbers; the first ship is sure and each
      // further one has the same chance again. No room for them: they do not come yet, and the roll waits until there is.
      // Nobody sends help? Then your own reserve comes in, for ships of yours that were shot down (run/objectives.js bossHelp).
      // `easier` = a faction's own chances at the lowest standings instead (you fight your way through the Syndicate's sector, so +2 is hard to reach).
      // `max` = the most ships kept ready for each faction, whatever the fight (they are all built while the mission loads).
      bossHelp: { from: 2, first: 20, every: 25, chance: [0, 0, 0.3, 0.45, 0.6, 0.6], easier: { syndicate: [0, 0.15] }, ship: 'talon', max: 5, level: 3 },
    },
    // A boss goes on launching fighters for as long as its battleship flies (run/objectives.js bossLaunches), but only to even the numbers:
    // never more enemies than there are ships on your side (`even`; the boss's own waves wait for room too). `every` = the least time between
    // two launches, `most` = ships at a time once the waves are out. Those later ones are its shot-down fighters again and a reserve of
    // `reserve` light fighters nobody has seen yet (so it never runs out, however many escorts changed sides), and pay no credits.
    // Behind by `far` ships or more it hurries: `everyFar` seconds between launches, and enough ships to close half the gap, up to `mostFar`,
    // from `first` seconds into the fight, without waiting for its waves to come first.
    // `total` = the most enemies that may join after the start of the fight, waves and all, plus one for every ship you have in reserve. Then it is out of fighters.
    // `counts` = how many ships a big one counts for, on either side (a faction gunboat is a corvette; everything else is 1, and so is the boss itself).
    bossLaunch: { counts: { corvette: 2, lance: 2, bastion: 2 }, every: 56, most: 2, far: 3, everyFar: 31, mostFar: 3, first: 19, reserve: 4, total: 5, even: true, msg: 'MORE FIGHTERS INBOUND' },
    // Where ships that join a boss fight appear: yours on the side you came from, theirs on the far side, within `spreadDeg` of that line, and so
    // far from every ship in the fight that even at full boost they need `seconds` to get within firing range of anybody.
    bossArrive: { seconds: 6, spreadDeg: 35 },   // (6 on paper: the fight often moves towards them, so in practice it is 5 or a little more)
    // The end of the campaign: the Choir's carrier jumps in after the last boss (run/oratorio.js). Seconds, metres.
    oratorio: {
      on: true, scanVolume: 7,       // from this volume on you can scan it, once you have met it
      lastWords: 1.2, calm: 6,       // the Precentor's last words, and the quiet before it comes
      jumpTime: 1.4, jumpFrom: 14000,
      arriveAt: 2400, leastAt: 1300, perKm: 25,   // how far away it should be, and at least is; a km more or less counts as much as this many degrees off your nose
      starSide: 0.2,                 // ...and a degree away from the black hole's side as much as this many: of the places ahead of you, rather one in front of it
      hornAt: 0.35, warnAt: 3.3, gateAfter: 6, saySeconds: 5,   // after it has arrived: its foghorn (2.7 s), the warning, and the gate (something to scan? then only after that)
      launch: { first: 0.6, every: 9, atOnce: 3, most: 5, off: 150, rest: 6 },   // fighters out of its bays: up to `atOnce` every so often, never more than `most` enemies in the air (the Quest's frame rate). rest = a fighter you shot down needs this long
      // gateAfter = the gate opens this long after the scan. hunters = so many of the enemies go for you while you scan (from huntAfter s on), the others for your side.
      // help = who jumps in for the scan, `at` seconds after the carrier (they fill up the shields of your side, and its hulls to at least `repair`): `fighters` fighters and a gunboat, from the Authority or the Syndicate, whichever likes you best
      // (at least `standing`), otherwise from The Patch, with a corvette of Collective command. Fewer if the sky is full, but never under `least`.
      scan: { range: 800, seconds: 15, showSeconds: 8, gateAfter: 2, hunters: 1, huntAfter: 12, help: { at: 4.6, repair: 0.5, standing: 1, fighters: 4, least: 3, level: 4, gunboats: { authority: 'tamburo', syndicate: 'hihat' } } },   // range = to its hull; it pauses while you are further away. Then its weak points are marked for a while
      // The showdown: once you bring a carrier of your own (loopStation below), it jumps in `at` seconds after the Oratorio, `from` metres from it, in front of its guns. They close in: the big guns open fire at `range` metres, after `closing` seconds, and they end up `apart`
      // (the lane between them is free of rocks: maps.js). Of the places there are, rather one that puts your carrier near you too (perKm, as above).
      // It keeps at least `least` from you, and the battle (carrierBattle.js) begins `join` seconds later. side = ships on your side by then, you included (help fills it up; `most` of theirs).
      // stocks and refills = the Oratorio's fighters, and seconds for a new one, with 2, 1 and 0 of its bays left.
      showdown: { at: 7, from: 4400, range: 3200, apart: 1600, closing: 45, least: 500, perKm: 30, join: 6.5, side: 5, stocks: [12, 8, 4], refills: [60, 90, 120] },
      adriftSeconds: 6,              // you ejected on the way out: picked up after this long
      track: 5,                      // its music: Neutron Vespers
    },
    // Building your own carrier, the Loop Station, over a run (run/carrierBuild.js), once the Oratorio is scanned. parts = what each sector's boss has for it;
    // marks = missions per sector map that offer an extra for it instead of an upgrade for your ship. base = without extras, add = what each level adds
    // (stock: fighters in its bays, domes: share of more health, refill: seconds off the time for a new fighter). guests = at most so many fighters from each faction that likes you, one per point of standing.
    loopStation: {
      on: true, fromVolume: 8,
      parts: { syndicate: 'engine', choir: 'domes', authority: 'guns' },
      marks: { syndicate: 3, choir: 3, authority: 3, core: 1 },
      stock: { base: 8, add: [3, 3, 3] }, domes: { add: [0.3, 0.3] }, refill: { base: 60, add: [15, 15] },
      guests: 3,
    },
    // How a boss fight opens (run/bossHail.js): the boss jumps in after you, hails you on a big screen, and then the fight begins. Seconds, metres, degrees.
    bossHail: {
      on: true,
      wait: 3,                       // after your own arrival, before they come
      arriveAt: 1500, offDeg: 14,    // how far in front of you the boss appears (Stephen: 1.5 to 2 km, a little travel before the lasers start; at 2 km the ship itself was too small to see), and how far off the straight line at most to find a place you can see
      starDeg: 20, besideDeg: 5,     // at a pulsar or the black hole: moved up to this far from straight ahead towards it, so that they arrive between you and it (but that far beside it, out of its glare)
      crossDeg: 50,                  // they come in across your view, this far off flying straight at you (so you see the streak, and the ship from the side)
      jumpTime: 0.8, jumpFrom: 2600, // the streak: how long it takes, and from how far behind their place
      escortDelay: 0.9, escortGap: 0.18, jumpHold: 2.2,   // the escort follows the boss one by one; the hail starts this long after the boss's jump
      flareTime: 1.1, flareSize: 16, flareNear: 800, // the glow on each one's nose as it comes, and the flash as it arrives (size = times the ship's radius, seen from flareNear metres; from further off it is drawn larger, to look the same)
      distance: 14, widthDeg: 48, upDeg: 18,   // the screen: how far away, how wide, and how high above your crosshair its middle is
      openTime: 0.45,
      readBase: 1.1, readWord: 0.3, readAfter: 0.5,       // a message stays for its voice, or long enough to read, whichever is longer
      slamGap: 0.95, slamTime: 0.13, slamFrom: 2.3,       // name, ship, ship's name: each on the first beat at least slamGap after the one before; how fast it lands, from how big
      cardHold: 2.0, flash: 0.45,    // how long the finished comic panel stays; how strong its short white flash is (three in some 4 s: no strobe)
      shipSize: 0.6, shipFlat: 0.3, shipGlow: 0.3,   // their ship on the screen: share of its width, how deep it is (1 = as built), and how much it is lit from within
      skipHold: 0.8,                 // hold FIRE this long to skip the rest
      slowTo: 0.05,                  // your engine is held to this much throttle from their jump until the fight, so that it begins at a distance
    },
    // Each boss's own trick (run/bossTricks.js). The Fat Cat's jammer (a mission's `jammers` = the groups that
    // have one, '' = there from the start; missions.js picks the ship): `gentle` = its armour on an easier mix; `size` = its rings in metres,
    // but never smaller than `sizeFar` of the distance; `tellEvery` = the least time between two "boost jammed" messages, seconds.
    bossTricks: {
      jammer: { color: '#ff5cf0', rings: 4, size: 26, sizeFar: 0.05, glow: 0.8, gentle: 0.6, tellEvery: 4, plainName: 'SCAT',
        taunt: 'No boost for you, kid!', again: 'Another jammer, on the house!' },
      // The Maestoso's volley: after `free` bars of ordinary fire its guns go quiet for a bar and count (2, 3, 4), all fire together on the next
      // beat 1, and reload for the rest of that bar, when it takes `exposed` times the damage. mult, heavy = how much harder each bolt / flak shell
      // hits than usual (both barrels fire), size = how big the bolts look. `near` = you see and hear the count within this many metres.
      // gentle = on an easier mix. upDeg, wideDeg = where the count hangs over your crosshair, and its size.
      volley: { free: 2, mult: 4, heavy: 1.5, size: 1.6, exposed: 1.5, near: 900, fireSeconds: 0.3, gentle: { free: 3, mult: 2.4, heavy: 1 },
        upDeg: 14, wideDeg: 15, color: '#ffb43a', openColor: '#7dff9a', call: 'All guns, on my count. Two, three, four!' },
      // The Magnificat's choir: while its singers live, its shield cannot fall below their share of it (3 of 3 = no shot hurts it at all) and the
      // hull is safe. Hits on it pay nothing until then. gentle = how many of them sing on an easier mix. beam = metres wide, glow = how bright.
      choir: { gentle: 2, color: '#8ad8ff', beam: 1.6, glow: 0.5, tellEvery: 4, call: 'Sing, Descant. While you sing, nothing can touch her.', last: 'The hymn has stopped. Hold the Magnificat!' },
      // The Precentor steals the music, for as long as the flagship flies (he himself often falls early): `first` bars into the fight and then `every` bars after it came back, the song stops for up to
      // `bars` bars and so do the ring, the pips and the vibration; the cockpit lights still pulse. `need` PERFECTs bring it back at once and stun the
      // flagship for `stun` bars: its guns are silent and it takes `exposed` times the damage. gentle = on an easier mix: `ring` true keeps the ring.
      silence: { first: 6, every: 14, bars: 4, need: 3, stun: 2, exposed: 1.5, gentle: { need: 2, ring: true }, color: '#c9a2ff',
        call: 'No more noise. Hear how silent the end will be.', back: 'Impossible. You carry the beat yourself?', over: 'You see? Without me there is no song.' },
    },
    // Only you and the boss left: after `after` seconds of that, and every `after` seconds more, somebody may come to your aid after all:
    // `ships` at most, the first sure and the second at the same chance: the one your best friend in another faction gives (standing.bossHelp),
    // but at least `chance`. Nobody likes you? Then it is a Collective pilot.
    bossAlone: { after: 30, chance: 0.4, ships: 2 },
    // A boss fight that has gone on for `after` seconds: one ally jumps in for sure, from whoever likes you best (or the Collective), even past even numbers. Once a fight.
    bossLong: { after: 300 },
    // Mission types. A pilot entry is [ship, personality].
    // danger = how hard the whole mission is, 1-5, from test flights (the map shows it: missions.js dangerFor adds the pilots' level and `easy`)
    //   fullSong: nothing to build a combo on here, so the song plays in full (CONFIG.rhythm.combo)
    missions: {
      patrol:   { danger: 1, solo: true, label: 'PATROL',        blurb: '1 v 1 duel',                    bonus: 85, allies: [], foes: [['talon', 'ace']] },
      skirmish: { danger: 2, label: 'SKIRMISH',      blurb: 'you + wingman v 2',             bonus: 150, allies: [['talon', 'ace']], foes: [['talon', 'ace'], ['talon', 'ace']] },
      elite:    { danger: 3, label: 'ELITE HUNT',    blurb: 'you + wingman v 3 (hunters)',   bonus: 280, allies: [['talon', 'ace']], foes: [['talon', 'hunter'], ['kestrel', 'hunter'], ['talon', 'ace', null, { ace: true }]], elite: true },
      bomber:   { danger: 3, label: 'BOMBER ASSAULT', blurb: 'shoot down a heavy bomber and its escorts', info: 'BASS DROP + an escort for every ship you bring', perWave: -1, maxShips: 20,  roles: { escort: 'foe' }, bonus: 220, allies: [['talon', 'ace']], foes: [['bassdrop', 'hunter'], ['talon', 'ace']],
                  easy: { foes: [['bassdrop', 'ace'], ['kestrel', 'ace']], info: 'BASS DROP + a light escort, and more for a bigger squad' } },
      // --- Phase 3 missions (scripts: src/run/objectives.js). A pilot entry is [ship, personality, lives, { hold, scale, level, strike }]. ---
      // hold = arrives later with its wave group; scale = share of shields + hull; strike = scaled by the sector (scaleBySector)
      // script.quiet = { seconds, from, msg }: nobody to fight at the start. The first enemies arrive after that long, as a wave of their own (Hold the Line's clock waits for them)
      // roles = what the AI does about the objective (run/objectives.js applyRoles, tuning CONFIG.ai.escort): escort side guards its ward, focus side goes for the other ward
      // --- CROSSFIRE (run/crossfire.js): the Authority and the Syndicate at war, and you alone in the middle. side 1 / 2 = which fleet; hold: r1 / r2 =
      //   its reserve (one for every ship it loses), x1 / x2 = the extra fighters it calls in if you turn on it (two, and a third against two players: duo). The two fleets must stay equally strong:
      //   one to one a SHUFFLE beats an ALLEGRO, so the Authority's pilots are a level better, and scaleBySector (their shields + hull) does the rest
      //   (AI only: each side wins about half; scripts/eval-crossfire.mjs).
      //   callAt = seconds until each leader calls you; hitsToJoin = hits on one side that make you join the other, sameShot = hits this close together count
      //   as one, forget = a stray hit is forgotten after so long; behindAt = your side has less than this share of the other's strength when you join: it
      //   is losing, and pays behindPay times as much; extraAfter = seconds until those come; mostOnYou = with this many already after you, the others look for somebody else; roomForTwo = with two players, this many more ships in the air than maxShips (their PC flies them all); pay = credits when you did fullShare of the damage or more (alone / two of you together; basePay of it for nothing);
      //   aloneAgainst = with your side gone you may still win against this many
      crossfire: { danger: 3, solo: true, neutral: true, label: 'CROSSFIRE', blurb: 'the Authority and the Syndicate are at war here: shoot one side and you join the other', info: 'two equal fleets: a GUNBOAT + 4 fighters each, 2 more in reserve. Pay by your share of the fight, more on the losing side', bonus: 60, maxShips: 30, allies: [], scaleBySector: [0.95, 1, 1.12, 1.05],
                  foes: [['tamburo', 'ace', 1, { side: 1, level: 1, strike: true }], ['allegro', 'ace', null, { side: 1, level: 1, strike: true }], ['allegro', 'ace', null, { side: 1, level: 1, strike: true }], ['allegro', 'hunter', null, { side: 1, level: 1, strike: true }], ['staccato', 'ace', null, { side: 1, level: 1, strike: true }],
                         ['hihat', 'ace', 1, { side: 2 }], ['shuffle', 'ace', null, { side: 2 }], ['shuffle', 'ace', null, { side: 2 }], ['shuffle', 'hunter', null, { side: 2 }], ['scat', 'ace', null, { side: 2 }],
                         ['allegro', 'ace', null, { side: 1, level: 1, strike: true, hold: 'r1' }], ['staccato', 'ace', null, { side: 1, level: 1, strike: true, hold: 'r1' }], ['shuffle', 'ace', null, { side: 2, hold: 'r2' }], ['scat', 'ace', null, { side: 2, hold: 'r2' }],
                         ['allegro', 'ace', null, { side: 1, level: 1, strike: true, hold: 'x1' }], ['shuffle', 'ace', null, { side: 2, hold: 'x2' }], ['staccato', 'ace', null, { side: 1, level: 1, strike: true, hold: 'x1' }], ['scat', 'ace', null, { side: 2, hold: 'x2' }],
                         ['allegro', 'ace', null, { side: 1, level: 1, strike: true, hold: 'x1', duo: true }], ['shuffle', 'ace', null, { side: 2, hold: 'x2', duo: true }]],
                  script: { type: 'crossfire', sides: ['authority', 'syndicate'], callAt: [3, 10], hitsToJoin: 2, sameShot: 0.25, forget: 12, extraAfter: 2, mostOnYou: 2, roomForTwo: 2, behindAt: 0.8, behindPay: 1.4, pay: 260, basePay: 0.15, fullShare: [0.3, 0.45], aloneAgainst: 1 } },
      ambush:   { danger: 2, label: 'AMBUSH', blurb: 'a quiet patrol, until reinforcements jump in behind you', info: '2 SAWTOOTH + 2 more soon after', bonus: 210, allies: [['talon', 'ace']],
                  foes: [['talon', 'ace'], ['talon', 'hunter', null, { hold: 'a' }], ['kestrel', 'hunter', null, { hold: 'a' }]],
                  script: { type: 'waves', win: 'clear', title: 'AMBUSH', intro: 'CLEAR THE PATROL', waves: [{ group: 'a', at: 26, afterKills: 1, from: 'behind', msg: 'AMBUSH! CONTACTS BEHIND YOU' }] } },
      aceduel:  { danger: 3, solo: true, label: 'ACE DUEL', blurb: 'one rival ace, far tougher than an ordinary pilot', info: '1 ACE', bonus: 320, elite: true, allies: [],
                  foes: [['talon', 'hunter', 1, { level: 1, scale: 1.6, ace: true }]], script: { type: 'duel' } },
      holdline: { danger: 3, label: 'HOLD THE LINE', blurb: 'keep your corvette alive for two minutes while waves of fighters hit it', info: 'your CORVETTE + wingman v 4 waves, each bigger for a bigger squad', perWave: -1, roles: { escort: 'ally', focus: 'foe', hold: true }, bonus: 240, maxShips: 30, allies: [['corvette', 'ace', 1], ['talon', 'ace']],
                  foes: [['talon', 'ace'], ['talon', 'ace'], ['talon', 'hunter', null, { hold: 'a' }], ['kestrel', 'hunter', null, { hold: 'a' }], ['talon', 'ace', null, { hold: 'b' }], ['kestrel', 'hunter', null, { hold: 'b' }], ['talon', 'hunter', null, { hold: 'c' }], ['talon', 'ace', null, { hold: 'c' }]],
                  easy: { foes: [['talon', 'ace'], ['kestrel', 'ace'], ['kestrel', 'hunter', null, { hold: 'a' }], ['kestrel', 'ace', null, { hold: 'b' }], ['talon', 'ace', null, { hold: 'c' }], ['kestrel', 'hunter', null, { hold: 'c' }]] },
                  script: { type: 'waves', win: 'time', time: 120, guard: true, intro: 'PROTECT THE CORVETTE', quiet: { seconds: 10, from: 'guard', msg: 'FIRST WAVE' }, waves: [{ group: 'a', at: 35, from: 'guard', msg: 'WAVE 2' }, { group: 'b', at: 65, from: 'guard', msg: 'WAVE 3' }, { group: 'c', at: 95, from: 'guard', msg: 'FINAL WAVE' }] } },
      strike:   { danger: 4, label: 'DESTROYER STRIKE', blurb: 'knock out a crippled destroyer (its shields and hull scale with the sector) and any escort it has', info: 'LANCE{damaged}, with more escorts the bigger your squad', roles: { escort: 'foe', focus: 'ally' }, bonus: 350, escorts: [0, 1, 2, 2, 3, 3], allies: [['talon', 'ace']],
                  foes: [['lance', 'ace', 1, { strike: true }]], scaleBySector: [0.2, 0.45, 1], script: { type: 'strike' } },
      asteroidrun: { danger: 3, solo: true, label: 'ASTEROID RUN', blurb: 'fly through the belt to THREE beacons, past the hunters; more of them lie in wait on the way to the second and third', info: '3 very fast ARP hunters, 2 more before beacons 2 and 3; rocks are solid', bonus: 250, allies: [],
                  foes: [['kestrel', 'hunter', null, { speed: 1.2, minLevel: 2 }], ['kestrel', 'hunter', null, { speed: 1.2, minLevel: 2 }], ['kestrel', 'hunter', null, { speed: 1.2, minLevel: 2 }],
                         ['talon', 'hunter', null, { hold: 'b1', minLevel: 2 }], ['kestrel', 'hunter', null, { hold: 'b1', minLevel: 2 }], ['talon', 'hunter', null, { hold: 'b2', minLevel: 2 }], ['kestrel', 'hunter', null, { hold: 'b2', minLevel: 2 }]],
                  script: { type: 'run', beacons: 3, legLater: 1500, distance: 3200, pastFoes: 900, rocks: 170, beltStart: 350, beltEnd: 300, beltRadius: 300, rockMin: 18, rockMax: 48, gap: 80, goalRadius: 70,
                            exitRocks: 40, exitPast: 120,   // the belt goes on to the jump gate behind the last beacon: rocks per km there, and how far past the gate it runs (m)
                            waves: [{ group: 'b1', beacon: 1, msg: 'AMBUSH AHEAD' }, { group: 'b2', beacon: 2, msg: 'AMBUSH AHEAD' }] } },   // beacon = arrives across your way once you have passed this many
      timetrial: { danger: 2, solo: true, label: 'RING TRIAL', blurb: 'fly the rings before time runs out; fire ON the beat just after each ring for a speed boost', info: 'no enemies. Rings pulse on the beat', bonus: 40, allies: [], foes: [],
                  // countBySector = how many rings in sector 1, 2, 3, 4 (each course shrinks from radiusStart to radiusEnd); count = anywhere else
                  // dipAlts = the rings that dip into a planet's atmosphere, in metres over the height where it starts to burn (the middle one lies just under it)
                  // Medals: gold = the path (start to last ring) at goldSpeed metres a second (sector 1, 2, 3, 4), silver = that time x silverMul, bronze = any later finish;
                  //   out of time at x limitMul: a fail if failLate. The times are stretched to fit how fast your ship is,
                  //   its class and its afterburner upgrades (otherwise a ship with a full afterburner got gold every time).
                  //   Test pilots: no boosts 107 m/s; afterburner + most beat boosts 137 to 141; all but perfect 156 to 160
                  // Pay: gold / silver / bronze are for 25 rings, and grow with the length of the course; perRing on top
                  script: { type: 'rings', count: 25, countBySector: [25, 30, 35, 40], dipAlts: [90, -35, 90], radiusStart: 36, radiusEnd: 7, nearBias: 2.2, legMin: 200, legMax: 380, minGap: 150, goldSpeed: [142, 144, 146, 148], limitMul: 1.6, silverMul: 1.18, failLate: true, perRing: 2, gold: 290, silver: 130, bronze: 20, boostWindow: 1.8, boost: 130, boostPerfect: 190 } },
      mining:   { danger: 1, solo: true, label: 'ORE MINING', fullSong: true, blurb: 'shoot as many ore rocks as you can before time runs out: credits per rock', info: 'no enemies. 75 seconds', bonus: 55, allies: [], foes: [],
                  script: { type: 'mine', time: 75, count: 26, centreAhead: 700, minDist: 150, maxDist: 950, rockMin: 14, rockMax: 36, hpPerMetre: 0.55, valuePerMetre: 0.52, perfectMult: 1.5, clearBonus: 70 } },
      // --- Phase 4: cargo missions (scripts: run/objectives.js). The freighter (CONFIG.classes.list.freighter) flies a route to a jump point.
      // A cargo mission you fail without dying (freighter lost, convoy escaped, race lost) is a FAIL: no bonus or reward, but the run goes on.
      escort:   { danger: 2, label: 'CARGO ESCORT', blurb: 'see your SUSTAIN freighter to its jump point; raiders hit it on the way (pay rises with its hull)', info: 'your FREIGHTER + wingman v 3 raiders, then 3 waves, each bigger for a bigger squad', perWave: -1, roles: { escort: 'ally', focus: 'foe', press: { near: 0.5, away: 0.8, awayRange: 1100, chase: 350, engage: 1000, mul: 0.2 } }, scaleBySector: [1.35, 1.4, 2.4, 2.8], bonus: 70, maxShips: 30,
                  allies: [['freighter', 'ace', 1, { paint: 'collective', strike: true }], ['talon', 'ace']],
                  foes: [['talon', 'ace'], ['kestrel', 'hunter'], ['talon', 'hunter'], ['talon', 'ace', null, { hold: 'a' }], ['kestrel', 'hunter', null, { hold: 'a' }],
                         ['kestrel', 'hunter', null, { hold: 'b' }], ['kestrel', 'ace', null, { hold: 'b' }], ['bassdrop', 'hunter', null, { hold: 'c' }], ['talon', 'ace', null, { hold: 'c' }]],
                  script: { type: 'escort', routeTime: 105, turnDeg: 35, startAhead: 260, cargoPay: 290, basePay: 0.2, gateRadius: 70,
                            quiet: { seconds: 10, from: 'ahead', msg: 'RAIDERS INBOUND' },
                            waves: [{ group: 'a', at: 30, from: 'ahead', msg: 'MORE RAIDERS INBOUND' }, { group: 'b', at: 50, from: 'ahead', msg: 'ANOTHER WAVE OF RAIDERS' }, { group: 'c', at: 70, from: 'ahead', msg: 'BOMBER RUN ON THE FREIGHTER!' }] } },
      raid:     { danger: 4, label: 'CONVOY RAID', blurb: 'three BOOTLEG freighters are running for their jump point: hit as many as you can before they jump (TECH pays most)', info: '3 FREIGHTERS + 2 escorts, more on the way, and for a bigger squad', bonus: 40, perWave: -1, maxShips: 20,
                  allies: [['talon', 'ace']],
                  foes: [['freighter', 'ace', 1, { paint: 'syndicate', cargo: 'ORE' }], ['freighter', 'ace', 1, { paint: 'syndicate', cargo: 'TECH', scale: 1.25 }], ['freighter', 'ace', 1, { paint: 'syndicate', cargo: 'FUEL' }],
                         ['talon', 'ace'], ['kestrel', 'hunter'], ['talon', 'hunter', null, { hold: 'a' }]],
                  easy: { blurb: 'two BOOTLEG freighters are running for their jump point: hit them before they jump (TECH pays most)', info: '2 FREIGHTERS + 1 escort, more on the way, and for a bigger squad',
                          foes: [['freighter', 'ace', 1, { paint: 'syndicate', cargo: 'ORE', scale: 0.55 }], ['freighter', 'ace', 1, { paint: 'syndicate', cargo: 'TECH', scale: 0.7 }], ['kestrel', 'ace'], ['kestrel', 'hunter', null, { hold: 'a' }]] },
                  script: { type: 'raid', routeTime: 95, ahead: 1500, side: 1300, spacing: 240, basePay: 0.25, gateRadius: 90,
                            waves: [{ group: 'a', at: 40, from: 'convoy', msg: 'CONVOY ESCORT JUMPS IN' }] } },
      salvage:  { danger: 1, solo: true, label: 'SALVAGE RACE', blurb: 'grab cargo pods from the wrecks before two rival scavengers do; shoot a scavenger and it drops its haul', info: '2 ARP scavengers + a SAWTOOTH claim-jumper, 100 s', bonus: 110, allies: [],
                  foes: [['kestrel', 'hunter', 2, { role: 'scavenger' }], ['kestrel', 'hunter', 2, { role: 'scavenger' }], ['talon', 'ace']],
                  script: { type: 'salvage', time: 100, pods: 16, podValue: 20, beatBonus: 1.5, pickRadius: 28, aiPickRadius: 22, spread: 2300, minDist: 350, podGap: 140 } },
      rescue:   { danger: 3, label: 'RESCUE', blurb: 'a Collective pilot is stranded in a crippled fighter: fly through their beacon to jump-start it, then get them out alive', info: '2 SAWTOOTH circle the wreck; 2 hunters jump in when you reach it', bonus: 200,
                  allies: [['talon', 'ace', 1, { hold: 'rescued', role: 'rescued' }]],
                  foes: [['talon', 'ace', null, { role: 'picket' }], ['talon', 'hunter', null, { role: 'picket' }], ['talon', 'hunter', null, { hold: 'a' }], ['kestrel', 'hunter', null, { hold: 'a' }]],
                  easy: { info: '1 SAWTOOTH circles the wreck; 2 hunters jump in when you reach it',
                          foes: [['talon', 'ace', null, { role: 'picket' }], ['kestrel', 'hunter', null, { hold: 'a' }], ['kestrel', 'hunter', null, { hold: 'a' }]] },
                  script: { type: 'rescue', distMin: 1100, distMax: 2000, pickRadius: 40, picketRange: 320, savedPay: 100, waves: [{ group: 'a', from: 'behind', msg: 'HUNTERS JUMP IN!' }] } },
      // --- Phase 8: HARDPOINTS (run/assault.js says what each number does). From sector 2, on a map with a station (places.stations). ---
      hardpoints: { danger: 4, label: 'HARDPOINTS', blurb: 'break a station open: shield generators first, then its weak points, then the core', info: '3 GENERATORS, 2 GUN BATTERIES + 2 fighters, more later. Bombers and corvettes shine here', bonus: 450, maxShips: 24,
                  allies: [['talon', 'ace'], ['talon', 'ace']],
                  foes: [['stgen', 'ace', 1, { role: 'gen', name: 'GENERATOR 1' }], ['stgen', 'ace', 1, { role: 'gen', name: 'GENERATOR 2' }], ['stgen', 'ace', 1, { role: 'gen', name: 'GENERATOR 3' }],
                         ['stgun', 'ace', 1, { role: 'gun', name: 'BATTERY 1' }], ['stgun', 'ace', 1, { role: 'gun', name: 'BATTERY 2' }], ['talon', 'ace'], ['kestrel', 'hunter'],
                         ['stvent', 'ace', 1, { role: 'vent', name: 'WEAK POINT 1', hold: 'vents' }], ['stvent', 'ace', 1, { role: 'vent', name: 'WEAK POINT 2', hold: 'vents' }], ['stcore', 'ace', 1, { role: 'core', name: 'THE CORE', hold: 'core' }],
                         ['talon', 'ace', null, { hold: 'b' }], ['talon', 'hunter', null, { hold: 'b' }]],
                  script: { type: 'assault', apart: 260, gunNear: 170, perPart: 30, corePay: 100, perfectCore: 1, escapeTime: 20, escapeFar: 620, escapeFarOpen: 380, blastLeaves: 0.2,
                            waves: [{ group: 'b', from: 'behind', msg: 'SHIELD DOWN! FIGHTERS!' }] } },
      // --- Phase 8: the PLANET DIVE (run/dive.js says what each number does). Always over a world with an atmosphere (places.planet). ---
      dive:     { danger: 4, solo: true, label: 'PLANET DIVE', blurb: 'too many to fight: hide in a thin band of the atmosphere and follow the markers to the escape point', info: 'you alone against 7 hunters who shoot straight. Stay between the red and the blue; dodge on the thrusters', bonus: 180, allies: [],
                  foes: [['talon', 'ace', null, { hold: 'a', minLevel: 2, maxLevel: 2 }], ['talon', 'hunter', null, { hold: 'a', minLevel: 2, maxLevel: 2 }], ['kestrel', 'ace', null, { hold: 'a', minLevel: 2, maxLevel: 2 }], ['kestrel', 'hunter', null, { hold: 'a', minLevel: 2, maxLevel: 2 }],
                         ['talon', 'ace', null, { hold: 'b', minLevel: 2, maxLevel: 2 }], ['kestrel', 'hunter', null, { hold: 'b', minLevel: 2, maxLevel: 2 }], ['kestrel', 'hunter', null, { hold: 'b', minLevel: 2, maxLevel: 2 }]],
                  // window = how tall the safe band is (metres over the burn) at the first and at the last marker. climbs = which markers lie up in the open, and how high
                  // (1 = the top of the atmosphere). hunters: aimLoose = their extra wobble (everyone else's is ai.aimLooseDeg), floor = how far over the band they dare to come
                  script: { type: 'dive', markers: 25, window: [80, 40], climbs: { 3: 1.4, 4: 1.4, 5: 1.4, 12: 1.4, 13: 1.4, 14: 1.4, 15: 1.4 }, leg: 620, bendDeg: 24, radius: 34, pace: 130, spare: 15,
                            loseAfter: 1.5, flashSeconds: 3, sink: 10, boostBack: 0.35, shadowAbove: 200, shadowSpread: 160, shadowSpeed: 2, perGate: 10, hunters: { aimLoose: 1.5, floor: 60 },
                            waves: [{ group: 'a', at: 4, from: 'behind', msg: 'TOO MANY! DIVE!' }, { group: 'b', msg: 'MORE OF THEM ABOVE' }] } },   // (no time = at the first climb)
      // --- The REACTOR RUN (run/trench.js, trenchTrack.js, trenchGuns.js say what each number does). From sector 2, on a map of its own (fortress_<faction>). ---
      trench:   { danger: 4, solo: true, label: 'REACTOR RUN', blurb: 'fly down a trench in the hull of a giant fortress, in the thin band between its shield and its big guns, and put your shots into the reactor at the end', info: 'you alone v about 50 TURRETS, no fighters. Flying the trench brings the reactor\'s shield down. Over the blue line the hull guns kill in seconds. Take a small, quick ship', bonus: 220, allies: [], foes: [],
                  // the trench: from = where it starts (share of the station's radius), bowl = radius of the open space round the reactor tower, turn = how far round it winds (radians)
                  // floor = where the shield starts to burn (= the map's planet.damageAlt), window = how tall the safe band over it is at the start and at the end
                  // towers = buildings on the hull beside the trench
                  // relayEvery = metres of trench per pair of shield relays, relayShare = the share you must fly past, low, before the reactor's shield (shieldRadius) falls
                  // gateEvery = metres between the rings, each with something in the way before it; coreHealth = per sector; pace + spare = the time allowed
                  // guns: every = each fires on every 2nd beat; apart = metres between them at the start and at the end, x crowd per sector; loose = degrees of wobble
                  script: { type: 'trench', from: 0.86, bowl: 900, turn: 1.7, half: 110, wall: 165, wallThick: 34, ribEvery: 130, crashDamage: 0.8, floor: 30, window: [95, 62], towers: 70, runUp: 1150, startAlt: 340, entry: [[-780, 255, 40], [-390, 165, 36], [30, 90, 30]],
                            gateEvery: 450, gateRadius: 26, perGate: 6, boostBack: 0.22, relayEvery: 100, relayShare: 0.8, shieldRadius: 34, coreAlt: 72, coreRadius: 21, coreHealth: [16, 20, 24, 28], corePay: 90, perGun: 5,
                            pace: 0.6, spare: 35, seenAfter: 1.2, escapeTime: 14, escapeFar: 1000, blastLeaves: 0.2,
                            guns: { every: 2, range: 720, behind: 60, lockAhead: 900, seenRange: 1300, tooClose: 60, track: 3, loose: 1.3, boltSpeed: 430, boltLife: 2.4, damage: 4, color: 0xff7a2a, health: 4, radius: 10,
                                    apart: [165, 110], crowd: [1.1, 1.05, 0.97, 0.9] },
                            // the guns on the hull, outside the trench: only when you are seen. apart = metres between pairs, yard = how many round the reactor, line = how many along the short cut, high / low = metres up on their towers (by the trench / elsewhere), mix = who stands where; wild = degrees they miss by when they first see you, gone after `settle` seconds;
                            // per kind: every = beats between shots (0.5 = every half beat), damage x the trench guns', loose = degrees of wobble, speed = its shells'
                            hullGuns: { apart: 300, wild: 3.5, settle: 3.5, yard: 8, line: 34, high: 200, low: 70, size: 1.9, health: 8, track: 6, range: 1200, boltSpeed: 800, color: 0xff3a6a, mix: ['rapid', 'flak', 'rapid', 'cannon', 'flak', 'rapid'],
                                        rapid: { every: 0.5, range: 1000, loose: 0.5, damage: 0.35, scale: 1.6 }, cannon: { every: 2, range: 1200, loose: 0.3, damage: 1.5, scale: 3.4 }, flak: { every: 1, range: 470, loose: 1, damage: 1, scale: 1, speed: 480 } } } },
      // --- Phase 8: what a DISTRESS CALL turns out to be (run/distress.js). The first and the last start out alike: a wreck with a beacon. ---
      sosPilot: { danger: 2, label: 'DISTRESS CALL', blurb: 'fly through the beacon to jump-start the pilot, then get them out alive', bonus: 110,
                  allies: [['talon', 'ace', 1, { hold: 'rescued', role: 'rescued' }]],
                  foes: [['talon', 'ace', null, { hold: 'a' }], ['kestrel', 'hunter', null, { hold: 'a' }]],
                  script: { type: 'rescue', title: 'DISTRESS CALL', distMin: 900, distMax: 1500, pickRadius: 40, picketRange: 320, savedPay: 70, waves: [{ group: 'a', from: 'behind', msg: 'HUNTERS JUMP IN!' }] } },
      sosShip:  { danger: 2, label: 'DISTRESS CALL', blurb: 'see the freighter to its jump point', bonus: 110, roles: { escort: 'ally', focus: 'foe', press: { near: 0.5, away: 0.8, awayRange: 1100, chase: 350, engage: 1000, mul: 0.2 } }, scaleBySector: [1, 1, 1.8, 2.1],
                  allies: [['freighter', 'ace', 1, { role: 'caller', strike: true }], ['talon', 'ace']],
                  foes: [['talon', 'ace'], ['kestrel', 'hunter'], ['talon', 'ace', null, { hold: 'a' }]],
                  easy: { foes: [['kestrel', 'ace'], ['kestrel', 'hunter'], ['talon', 'ace', null, { hold: 'a' }]] },
                  script: { type: 'escort', title: 'DISTRESS CALL', routeTime: 65, turnDeg: 35, startAhead: 260, cargoPay: 140, basePay: 0.4, gateRadius: 70, waves: [{ group: 'a', at: 28, from: 'ahead', msg: 'MORE RAIDERS' }] } },
      sosTrap:  { danger: 3, label: 'DISTRESS CALL', blurb: 'it was a trap: fight your way out', bonus: 180, allies: [],
                  foes: [['talon', 'ace', null, { hold: 'a' }], ['talon', 'hunter', null, { hold: 'a' }], ['kestrel', 'hunter', null, { hold: 'a' }]],
                  easy: { foes: [['kestrel', 'hunter', null, { hold: 'a' }], ['kestrel', 'hunter', null, { hold: 'a' }]] },
                  script: { type: 'rescue', title: 'DISTRESS CALL', trap: 320, distMin: 900, distMax: 1500, pickRadius: 40, picketRange: 320, savedPay: 0, waves: [{ group: 'a', from: 'behind', msg: "IT'S A TRAP!" }] } },   // trap = sprung when you are this close (m)
      // --- What an UNKNOWN SIGNAL can lead to (run/events.js) ---
      evDerelict: { danger: 3, label: 'THE DERELICT', blurb: 'the crew of the dead ship is awake: fight them off', bonus: 120, allies: [],
                  foes: [['talon', 'ace', null, { hold: 'a' }], ['talon', 'hunter', null, { hold: 'a' }], ['kestrel', 'hunter', null, { hold: 'a' }]],
                  easy: { foes: [['kestrel', 'hunter', null, { hold: 'a' }], ['kestrel', 'ace', null, { hold: 'a' }]] },
                  script: { type: 'waves', win: 'clear', title: 'THE DERELICT', intro: 'THEY ARE LAUNCHING!', derelict: true, waves: [{ group: 'a', at: 5, from: 'wreck', msg: 'FIGHTERS LEAVE THE WRECK' }] } },
      evFavour: { danger: 3, label: 'OLD SCORES', blurb: 'you and your wingman against their old rival and two escorts', bonus: 130, allies: [],
                  foes: [['talon', 'hunter', null, { name: 'THE RIVAL', level: 1, scale: 1.3 }], ['talon', 'ace'], ['kestrel', 'ace']],
                  easy: { foes: [['talon', 'hunter', null, { name: 'THE RIVAL', scale: 1.2 }], ['kestrel', 'ace'], ['kestrel', 'ace']] } },
      // the beat contest (run/soundcheck.js). rounds: how many of the three sounds are in it (fire, boost, target), notes in the pattern, its length in bars, blind = no lamps.
      // points per note; stray = what a press on a rest, off the beat or twice costs; pass = the score that wins, great = what a flawless one needs besides no mistakes
      // The song is off: a metronome keeps the beat. countBeats = the 4, 3, 2, 1 before you listen and before your turn. introBars before a new sound; flash = seconds a lamp stays lit; ahead = seconds the DJ's sounds are booked early; tail = beats after the last note
      evSound:  { danger: 1, solo: true, label: 'SOUNDCHECK', fullSong: true, blurb: 'play the beat back with your fire, boost and target buttons', info: 'no enemies, just your timing', bonus: 0, allies: [], foes: [],
                  script: { type: 'sound', points: { perfect: 1, good: 0.85, fair: 0.6 }, stray: 0.5, pass: 0.6, great: 0.8, introBars: 1, countBeats: 4, flash: 0.35, ahead: 0.25, tail: 2,
                    rounds: [{ sounds: 1, notes: 2 }, { sounds: 1, notes: 3 }, { sounds: 2, notes: 3 }, { sounds: 2, notes: 3 }, { sounds: 3, notes: 3 }, { sounds: 3, notes: 4 }, { sounds: 3, notes: 5, bars: 2, blind: true }, { sounds: 3, notes: 6, bars: 2, blind: true }] } },
      boss:     { danger: 5, label: 'SECTOR BOSS',   blurb: 'Corvette SEQUENCER + escort',     bonus: 560, allies: [['talon', 'ace'], ['talon', 'ace']], foes: [['corvette', 'ace', 1], ['talon', 'hunter'], ['talon', 'hunter']], boss: true },
      // --- Phase 5b: the faction bosses (script 'boss', run/objectives.js). Foes are written as FACTION ships (no swapping).
      // role 'boss' = the ship you must destroy to win; name = its call sign; waves come from the far side of the fight (from: 'boss'; bossArrive).
      // guns = its turrets' damage: bosses hit softer, now that they bring their turrets to bear (swivel).
      // Battleships are reskinned destroyers with more shields + hull (scale) until the parts kit builds real ones. guns = share of a destroyer's firepower.
      // (27 Dec, Stephen found the bosses a bit weak: every scale here +10%, guns 0.5 -> 0.6)
      bossSyndicate: { danger: 5, label: 'THE FAT CAT', blurb: 'sink the HONKY-TONK. It calls in swarms of Scats, and the JAMMER beside it kills your boost', wavesDefect: true, jammers: ['', 'b'], info: 'HONKY-TONK battleship + 2 SHUFFLE (one a JAMMER), SCAT swarms in waves', boss: true, bonus: 490,
                  roles: { escort: 'foe', focus: 'ally' }, allies: [['talon', 'ace', 1, { keep: true }]],
                  foes: [['bastion', 'ace', 1, { role: 'boss', name: 'HONKY-TONK', mark: 'B1', scale: 0.605, faction: 'syndicate', guns: 0.6 }], ['shuffle', 'ace'], ['shuffle', 'hunter'],
                         ['scat', 'hunter', null, { hold: 'a' }], ['scat', 'hunter', null, { hold: 'a' }], ['scat', 'ace', null, { hold: 'b' }], ['scat', 'hunter', null, { hold: 'b' }]],
                  script: { type: 'boss', title: 'THE FAT CAT', intro: 'SINK THE HONKY-TONK', waves: [{ group: 'a', at: 38, from: 'boss', msg: 'SCAT SWARM INBOUND' }, { group: 'b', at: 94, from: 'boss', msg: 'MORE SCATS!' }] } },
      bossChoir: { danger: 5, label: 'THE MAGNIFICAT', blurb: 'the Choir battleship: the three Descant aces sing its shield up, so silence them first', info: 'MAGNIFICAT battleship + 3 DESCANT aces, REQUIEM bombers later', boss: true, bonus: 630,
                  roles: { escort: 'foe', focus: 'ally' }, allies: [['talon', 'ace'], ['talon', 'ace']],
                  foes: [['lance', 'ace', 1, { role: 'boss', name: 'MAGNIFICAT', mark: 'B1', scale: 0.88, faction: 'choir', guns: 0.6 }], ['cantor', 'hunter', null, { level: 1, name: 'DESCANT I', ace: true, role: 'singer' }], ['chorister', 'hunter', null, { level: 1, name: 'DESCANT II', ace: true, role: 'singer' }], ['chorister', 'hunter', null, { level: 1, name: 'DESCANT III', ace: true, role: 'singer' }],
                         ['requiem', 'ace', null, { hold: 'a' }], ['requiem', 'ace', null, { hold: 'a' }]],
                  script: { type: 'boss', trick: 'choir', title: 'THE MAGNIFICAT', intro: 'SILENCE THE MAGNIFICAT', waves: [{ group: 'a', at: 100, from: 'boss', msg: 'REQUIEM BOMBERS' }] } },
      bossAuthority: { danger: 5, label: 'IL MAESTRO', blurb: 'the MAESTOSO battleship holds the blockade and fires all its guns on the count: 2, 3, 4, dodge!', info: 'MAESTOSO battleship + 4 A BATTUTA fighters, SFORZANDO wave', boss: true, bonus: 770,
                  roles: { escort: 'foe', focus: 'ally' }, allies: [['talon', 'ace'], ['talon', 'ace']],
                  foes: [['bastion', 'ace', 1, { role: 'boss', name: 'MAESTOSO', mark: 'B1', scale: 1.1, faction: 'authority', guns: 0.6 }], ['allegro', 'ace', null, { name: 'A BATTUTA 1' }], ['allegro', 'ace', null, { name: 'A BATTUTA 2' }], ['allegro', 'hunter', null, { name: 'A BATTUTA 3' }], ['staccato', 'hunter', null, { name: 'A BATTUTA 4' }],
                         ['sforzando', 'ace', null, { hold: 'a' }], ['sforzando', 'ace', null, { hold: 'a' }]],
                  script: { type: 'boss', trick: 'volley', title: 'IL MAESTRO', intro: 'BREAK THE BLOCKADE', waves: [{ group: 'a', at: 100, from: 'boss', msg: 'SFORZANDO STRIKE' }] } },
      // The Oratorio's two chapters without the boss before them (SINGLE MISSION only)
      oratorio1: { danger: 5, label: 'THE ORATORIO: ESCAPE', blurb: 'the end of the campaign, without the boss: a Choir carrier jumps in, and nothing you have can hurt it. Get out through the ring', info: 'Choir CARRIER + its fighters', bonus: 0,
                  allies: [], foes: [['chorister', 'ace', null, { hold: 'a' }], ['chorister', 'hunter', null, { hold: 'a' }], ['cantor', 'hunter', null, { hold: 'a' }], ['chorister', 'ace', null, { hold: 'a' }], ['cantor', 'ace', null, { hold: 'a' }]], script: { type: 'oratorio', chapter: 'escape' } },
      oratorio2: { danger: 5, label: 'THE ORATORIO: SCAN', blurb: 'the end of a volume 7 campaign, without the boss: stay close to the Choir carrier for 15 seconds to find its weak points, then get out through the ring', info: 'Choir CARRIER + its fighters', bonus: 0,
                  allies: [], foes: [['chorister', 'ace', null, { hold: 'a' }], ['chorister', 'hunter', null, { hold: 'a' }], ['cantor', 'hunter', null, { hold: 'a' }], ['chorister', 'ace', null, { hold: 'a' }], ['cantor', 'ace', null, { hold: 'a' }]], script: { type: 'oratorio', chapter: 'scan' } },
      oratorio3: { danger: 5, label: 'THE SHOWDOWN', blurb: 'the end of a volume 8 campaign, without the boss: the Choir carrier jumps in, and then yours. Break its three shield domes, fly in, destroy the reactor and get out', info: 'Choir CARRIER + its fighters', bonus: 0,
                  allies: [], foes: [['chorister', 'ace', null, { hold: 'a' }], ['chorister', 'hunter', null, { hold: 'a' }], ['cantor', 'hunter', null, { hold: 'a' }], ['chorister', 'ace', null, { hold: 'a' }], ['cantor', 'ace', null, { hold: 'a' }]], script: { type: 'oratorio', chapter: 'showdown' } },
      finale:   { danger: 5, label: 'THE PRECENTOR', blurb: 'the Precentor has reached the core first, in THE AMEN, and can steal your music: keep the beat, and destroy them both', info: 'THE AMEN battleship + THE PRECENTOR + Descant aces', boss: true, bonus: 1050,
                  roles: { escort: 'foe', focus: 'ally' }, allies: [['talon', 'ace'], ['talon', 'ace']],
                  foes: [['bastion', 'ace', 1, { role: 'boss', name: 'THE AMEN', mark: 'B1', scale: 1.43, faction: 'choir', guns: 0.6 }], ['chorister', 'hunter', 1, { role: 'boss', name: 'THE PRECENTOR', level: 2, scale: 1.98 }],
                         ['cantor', 'hunter', null, { level: 1, name: 'DESCANT I', ace: true }], ['chorister', 'hunter', null, { level: 1, name: 'DESCANT II', ace: true }],
                         ['canticle', 'ace', null, { hold: 'a' }], ['chorister', 'ace', null, { hold: 'a' }]],
                  script: { type: 'boss', trick: 'silence', title: 'THE CORE', intro: 'STOP THE PRECENTOR', waves: [{ group: 'a', at: 100, from: 'boss', msg: 'THE CHOIR SINGS FOR HELP' }] } },
    },
    // (the three missions a distress call can lead to are not in this list: run/distress.js)
    // Which mission types can appear in each row of a sector (rows count from 0).
    rowKinds: [['patrol', 'skirmish', 'timetrial', 'mining', 'salvage'], ['skirmish', 'ambush', 'asteroidrun', 'timetrial', 'escort', 'rescue', 'salvage'], ['skirmish', 'ambush', 'holdline', 'bomber', 'mining', 'escort', 'raid', 'salvage', 'dive', 'crossfire'],
               ['ambush', 'holdline', 'bomber', 'strike', 'elite', 'raid', 'rescue', 'escort', 'timetrial', 'dive', 'hardpoints', 'trench', 'crossfire'], ['bomber', 'strike', 'elite', 'aceduel', 'holdline', 'raid', 'escort', 'timetrial', 'hardpoints', 'trench']],
    // What a convoy freighter's cargo pays when you destroy it (convoy raid)
    cargo: { ORE: 85, FUEL: 125, TECH: 210 },   // full value: you did all the damage (less your wingman's share, down to the raid's basePay)
    // Mission scripts (run/objectives.js)
    objectives: {
      frontDistance: 650,   // the tutorial's fighter appears this far in front of you
      altMargin: 150, ambushDistance: 650, waveDistance: 1700,
      // HUD arrows to the mission's key objectives (run/objectiveArrows.js), degrees from the crosshair: ringDeg = where they sit (outside
      // the yellow target arrow), hideDeg = hidden when the objective is this close to your nose, spreadDeg = kept this far apart round the ring
      arrows: { max: 2, ringDeg: 13, hideDeg: 12, sizeDeg: 1.1, labelDeg: 13, spreadDeg: 28 },
    },
  },

  // --- The radio: a wordless voice for whoever speaks (src/radio/) ---
  radio: {
    volume: 0.7, fightVolume: 0.6,   // on the story pages / in a fight
    duck: 0.65,                      // the music drops to this share of its level under a voice in a fight
    // What your wingmen say (radio/chatter.js), in seconds. gap = quiet after any message before small talk; urgentGap = before a warning.
    chatter: { on: true, seconds: 2.6, hello: 5, gap: 13, urgentGap: 5, tailEvery: 18, hurtEvery: 45, killChance: 0.55, praiseChance: 0.45, tailRange: 450, tailDeg: 110, lowHull: 0.35,
      arriveWait: 2.2, arriveOld: 10,   // enemies arriving are ALWAYS called out, whatever `gap` says: only a wingman's message that began less than this many seconds ago, or anybody else's line, is let finish first. Older than arriveOld: old news
      hitAge: 5, ramRange: 60 },        // "you are badly hit" only this soon after a hit; an enemy that crashes nearer to you than this (m) hit YOU
  },

  // --- Maps (src/maps.js): the arena picked in the lobby (your choice is then remembered) ---
  maps: { default: 'orbit' },

  // --- The world ---
  world: {
    starCount: 4000,
    starRadius: 5000,
    dustCount: 700,         // speed-streak specks around the ship
    dustBox: 160,           // size of the cube of dust around the ship
    asteroidCount: 35,       // a few rocks around the station (none near it)
    asteroidFieldSize: 3000, // asteroids wrap around so the field feels endless
    sunDistance: 4300,
    sunDir: [-0.5, 0.35, -0.75],   // where the sun (or the neutron star) is
    light: { sun: 0xfff2dd, sunIntensity: 2.6, sky: 0x6677aa, ground: 0x151018, hemi: 0.7, glow: 0xffffff, glowSize: 1100 },
    visitor: null,           // room kept free of rocks for a carrier that jumps in later (run/oratorio.js), and beside it for yours: { at, yawDeg, size, keepOut }, as for `carriers`. Only the Core has it
    carriers: null,          // two 2 km carriers (src/world/carriers.js); only the carrier battle map has them
    sky: [],                 // things hanging in the sky: moons, suns, a nebula (src/world/sky.js; see src/maps.js)
    faceStar: false,        // a map with a neutron star or black hole: you start looking straight at it, the other side between you and it (spawns.js)
    arenaCentre: [-450, 330, -850], // with no station: where the opposing teams gather round at the start
  },

  // --- The planet (src/world/planet.js): a real, huge world you can fly toward ---
  // Positions are metres from where you start. Altitude = distance above the surface.
  planet: {
    enabled: true,
    kind: 'planet',          // 'planet' = a world below you, 'disk' = the neutron star's accretion disk (a flat burning plane, see neutronDisk.js), 'mega' = a megastructure (see megastructures.js)
    palette: 'earth',        // 'earth' = seas and continents, 'ice' = an ice giant's cyan cloud bands; 'gas', 'lava', 'city', 'moon': see planetSkins.js
    rings: null,             // ice giant: { inner, outer, lat (deg: how high the ring arc stands), azimuth (deg), color }
    burnText: 'HULL BURNING', // the sign deeper in, where it hurts
    warnText: 'ATMOSPHERIC ENTRY', // the cockpit warning sign inside the danger zone
    direction: [0.2, -0.97, -0.1], // which way the planet's centre lies from the start (mostly below you, like low orbit)
    radius: 120000,          // 120 km: you see a gently curved horizon, never the whole disc
    startAlt: 1200,          // altitude of the fight arena at the start (the surface is this far below)
    tilt: -0.6, spin: 0.8,    // turns the planet (radians) to choose which part of the world lies below the arena
    visualScale: 0.05,       // the planet is DRAWN at this fraction of its size and distance (same look, fits the depth buffer)
    entryAlt: 900,           // atmosphere top: "ATMOSPHERIC ENTRY" warning + heat effects start here
    glow: true,              // blue atmosphere glow around the limb and a blue edge on the surface. It is masked to the horizon and below, so the sky overhead stays black
    glowRise: 0.055,         // how far the glow rises over the horizon (the sine of the angle: 0.055 = 3 degrees). It was 0.22: a haze over half the view
    rimPower: 70,            // the edge of the surface takes the atmosphere's colour; higher = a thinner line (it was 9: it washed out the gas giant)
    haloAlt: 2200,           // the blue glow around the limb extends this high (looks, not rules)
    damageAlt: 650,          // below this the hull starts burning
    damageMin: 1.2,          // damage per second just inside the burn zone...
    damageMax: 10,           // ...rising toward this the deeper (and longer) you stay (shields 10 + hull 10 = 20 points)
    rampSeconds: 8,          // how long in the burn zone for the exposure part of the ramp to reach full
    tickSeconds: 0.4,        // damage lands in ticks this far apart (keeps sound and rumble sane)
    aiMargin: 250,           // AI ships start steering away this far above the atmosphere top
    aiLookSeconds: 3,        // ...looking this many seconds ahead
    textureSize: [1024, 512],// painted once at start-up
    heatMax: 0.9,            // strength of the cockpit heat glow (0..1; lower if it feels strong in VR)
    atmosphereColor: 0x4f9bff,
    cloudColor: [0.72, 0.72, 0.72], // cloud tops (the ice giant's are pale cyan)
    disk: null,              // neutron star map: { distance, inner, outer, spin } (see neutronDisk.js; hole, lens = the black hole of maps.js 'core')
    mega: null,              // megastructure maps: { kind: 'ringworld' | 'topopolis' | 'dyson', ...its sizes in metres } (see megastructures.js)
  },

  // --- Hit direction (src/ship/hud.js): the edge flash lights the side a shot came from ---
  hud: {
    // Your shield (left) and hull (right) beside the crosshair (src/ship/statusArcs.js); sizes in degrees of view
    arcs: {
      innerDeg: 10.8, outerDeg: 11.6, halfSpanDeg: 24, segments: 10, gapDeg: 0.9,   // halfSpanDeg = how far each arc runs above and below the middle
      opacity: 0.9, emptyOpacity: 0.2, blinkOpacity: 0.6,
      lowShield: 0.25, lowHull: 0.35,                // red below these shares
      gunLineDeg: 12.5, gunLabelDeg: 18,             // the gunner's line: how far under the crosshair, and how wide
    },
    // Your throttle, just outside the shield arc (src/ship/throttleArc.js): fills up from the notch for ahead, down for reverse
    throttleArc: {
      innerDeg: 12.4, outerDeg: 13.2, halfSpanDeg: 24, // same height and thickness as the shield arc
      step: 0.05,                                    // throttle per step of the arc
      notchDeg: 0.45,                                // how far the zero mark sticks out on each side
      labelDeg: 4.8, labelGapDeg: 6,                 // width of the word under it, and how far below the arc
      color: '#e8f4ff', reverseColor: '#ffd34a', opacity: 0.9, emptyOpacity: 0.18,
    },
    // Your real speed, outside the hull arc (src/ship/speedArc.js): the mirror image of the throttle arc, with its place, scale and colours
    speedArc: {
      step: 0.025,                                   // share of top speed per step of the arc
      boostSteps: 10, boostGapDeg: 1, boostColor: '#c79bff',   // the piece on top for speed past top speed (it is full at the top boosted speed)
      arrowDeg: 1.6, arrowHalfDeg: 3.2,              // the two full-turning arrows: length, and half their width (degrees round the arc)
      turnColor: '#3affb0', turnOff: 0.7,            // green while the ship is fast enough for its full turn rate, else white and this faint
      numberDeg: 2.3,                                // height of the digits' picture (m/s, under the arc)
    },
    hitDirection: {
      seconds: 1.0,          // how long it shows
      arcDeg: 95,            // how much of the edge lights up (wider when the shot came from behind)
      innerDeg: 22, fullDeg: 36,   // degrees off the middle of your view where the light starts, and where it is strongest
      aheadDeg: 12,          // an attacker this close to dead ahead lights the whole edge instead
      shieldPeak: 0.6, hullPeak: 0.9,   // brightness
      max: 4,                // attackers shown at once
    },
  },

  // --- You: the seated pilot with gloved hands, in VR only (src/ship/pilotBody.js) ---
  // Seat space, metres: your eyes are at 0,0,0. Angles in degrees.
  body: {
    mode: 'male',            // 'male', 'female', 'gloves' (hands only) or 'off'. SETTINGS, PILOT BODY remembers your choice
    grip: { at: [0, 0, 0], tilt: 0 },   // the glove against the controller: shift (x outward) and tilt, if it does not sit where your real hand is
    stick: { at: [-0.002, 0.118, -0.002], turn: [0, 0, 0] },      // the right hand on the stick, in the stick's own space; turn: from a straight grip, degrees about the hand's x, y, z
    throttle: { at: [0, 0.158, 0], turn: [0, 0, 0] },             // the left hand on the throttle
    glide: 0.14,             // seconds a hand takes to settle on a handle, or to leave it
    elbow: [0.55, -1, 0.25], elbowFollowsHand: 0.9,   // where a bent elbow points: outward, down, back, and how much it follows the heel of the hand
    shoulderReach: 0.09,     // a far reach brings the shoulder along this much (m); beyond that the arm stretches
    chestTurns: 0.22,        // how much of a turn of your head the chest joins in
  },

  // --- Cockpit instruments (src/ship/instruments.js) ---
  // All positions are in ship space, metres: x right, y up, -z forward. The pilot's eyes are at 0,0,0.
  cockpit: {
    detail: true,            // the lived-in detail layer (src/ship/cockpitDetail.js): switches, dials, screens, fan...
    radarRange: 3000,        // metres from the centre of the radar disc to its rim (near distances get more room: see drawRadar)
    radarMines: 700,         // mines closer than this show on it as small dots
    wingFps: 10,             // most redraws per second of each wing panel (flight + allies, defences + opponents)
    listMinRow: 20, listMaxRow: 30,   // row height (pixels of a 384 px panel) of the ship lists: rows shrink to fit, then the rest is "+3 MORE"
    radarFps: 15,            // radar redraws per second (everything else only redraws when its numbers change)
    targetFps: 8,            // most redraws per second of the target's numbers, on its panel and under the crosshair. In a fight they change every frame, and sending a new picture of them is slow on the Quest
    stickThrow: 0.38,        // radians the 3D flight stick leans at full deflection
    throttleIdle: 0.2,       // throttle lever angle at zero throttle (radians, + = leaning toward you)
    throttleFull: -0.6,      // ...and at full throttle (leaning away from you)
    stickPos: [0.3, -0.5, -0.37],     // base of the flight stick (right hand). 13 cm closer since 1 Jan 2027: holding it, Stephen had to lean forward
    throttlePos: [-0.3, -0.5, -0.37], // base of the throttle (left hand)
    wireRadius: 0.05,        // size (metres) of the target hologram
    colors: { main: '#ff9d2e', dim: '#7a4210', shield: '#58d8ff', warn: '#ff4a3a', friend: '#3affb0' },
    // see-through glass above and below the seat in every cockpit (src/ship/glass.js), for spatial awareness in VR
    glass: { tint: 0x9fd8ff, opacity: 0.06, edge: 0.45 },
  },

  // --- Rhythm mode (src/rhythm/*): an optional on-beat firing game, switched on from the launch screen ---
  // Everything about it lives here. With the launch-screen switch off, none of this runs.
  rhythm: {
    enabled: true,          // the launch-screen switch starts here (your choice is then remembered; Rhythm is the default since 14 Dec)
    bpm: 84,                // fallback only: each track in src/rhythm/tracks.js sets its own BPM (kept at 80-90)
    // Timing: how many seconds either side of a beat a press may land for each grade. Outside `window` it is a miss.
    perfect: 0.07,          // PERFECT (was 0.05)
    good: 0.17,             // GOOD (was 0.14)
    window: 0.23,           // FAIR: the outer edge (keep it, plus the metronome upgrade's 0.04, under half a beat = 0.33 s at 90 BPM)
    latencyMax: 500,        // (the calibration screen and the keys stay within this)
    latencyMs: 0,           // fine-tune: if you press on the sound but are called EARLY make this smaller (negative); LATE: larger. The title screen's CALIBRATE SOUND measures it; in game [ and ] change it by 10 ms
    lockBeats: 0.5,         // an off-beat press jams the guns for this many beats
    missesToJamBar: 2,      // ...and this many misses in a row jam them for the rest of the bar (pressing while jammed counts as a miss)
    damageMult: 3,          // a GOOD shot hits this hard (normal bolts do 1)
    perfectMult: 1.5,       // ...times this for a PERFECT shot (4.5)
    fairMult: 0.5,          // ...times this for a FAIR shot (1.5)
    boltScale: 2.0,         // heavy bolts are this much fatter
    aiDamageMult: 4,          // enemy shots (they also fire only on the beat); 4 ~ your typical mix of GOOD (3) and PERFECT (4.5) shots
    aiFireChance: 0.9,       // chance an enemy that is lined up actually fires on a given beat
    // The combo: shots fired on the beat that hit an enemy, and boosts won at a ring (Ring Trial). A shot on the beat that hits nothing leaves it
    // alone; a press off the beat takes it down one step (to the first hit of the step below).
    combo: {
      steps: [4, 10, 20],     // hits to reach step 1, 2, 3. Each step adds a part to the song (rhythm/tracks.js)...
      pay: [1, 1.1, 1.25, 1.5],   // ...and pays your hits this many times the credits (step 0 to 3)
      damage: [1, 1.05, 1.1, 1.15],   // ...and your shots on the beat hit this many times as hard (cannons, flak, bombs and The Drop)
      music: true,            // false = every song always plays in full
    },
    // Campaign upgrades that change how you play (run/items.js sets the levels for a mission; 0 = not fitted). Lists: Mk I, Mk II.
    tricks: {
      burst: 0, burstEvery: 4, burstAt: [1 / 6, 1 / 3], burstShare: [0.5, 1],   // ARPEGGIATOR: every 4th PERFECT in a row fires 2 more shots, this many beats later, each doing this share of the damage
      repeat: 0, repeatAt: 0.5, repeatShare: [1, 2],                            // OFFBEAT REPEATER: a shot on beat 4 fires again half a beat later, doing this share of the damage
      sidechain: 0, sidechainRest: [4, 2], sidechainTime: 0.7, sidechainPush: 32,   // SIDECHAIN: a PERFECT hit throws a fighter off course for this many seconds (push in m/s); beats before the same ship can be thrown again
      stabiliser: 0,                                                            // LASER STABILISER: the first miss in each bar does not jam the guns
      sync: 0,                                                                  // SYNCOPATION (a relic, run/relics.js): you may fire on the half beats too
      chord: 0, drop: 0,                                                        // POWER CHORD and THE DROP (relics; numbers: CONFIG.run.relics)
      reverb: 0, reverbShare: [1 / 3, 1 / 2],                                   // REVERB: every shot fires again one beat later, doing this share of the damage
      encore: 0, encoreShots: [4, 6],                                           // ENCORE: after a kill this many of your shots count as PERFECT
      backing: 0,                                                               // BACKING VOCALS: how many drones fly round you (CONFIG.backing)
      surf: 0, surfBoost: [0.05, 0.09],                                         // CROWD SURFING: each cannon bolt that lands a PERFECT hit refills this share of the boost (a shot is two bolts)
    },
    startDelay: 0.8,        // seconds from launch to the first beat
    musicVolume: 0.9,       // synthwave level (effects use audio.volume)
    haptics: true,          // tick in both Quest controllers on every beat (stronger on the bar line)
    padRumble: true,        // tick in the Xbox pad too
    // How hard and how long each tick is. quest = [strength 0..1, ms], in both hands; pad = [heavy motor, light motor, ms].
    // These are the 100% strengths; the player's BEAT VIBRATION setting (settings screen, pause menu) scales them. Your own shots are not scaled.
    beatBuzz: { quest: [0.65, 45], pad: [0.56, 0.62, 90] },
    barBuzz: { quest: [1, 70], pad: [1, 1, 130] },
    beatBuzzLevels: [0, 20, 40, 60, 80, 100], beatBuzzLevel: 80,   // the choices in percent (0 = off), and the one to start with
    // Your own shot, by timing grade: longer than a beat tick, so it still stands out (Quest: right hand).
    shotBuzz: { drop: { quest: [1, 380], pad: [1, 1, 420] }, perfect: { quest: [1, 130], pad: [1, 0.8, 170] }, good: { quest: [0.85, 100], pad: [0.7, 0.6, 130] }, fair: { quest: [0.7, 80], pad: [0.5, 0.5, 110] } },
    // Easier pacing while rhythm mode is on: these CONFIG values (dotted paths) are swapped in at launch and
    // put back afterwards, so the normal game is untouched. Slower ships and a wider gimbal give you time to
    // line up and fire on the pulse instead of chasing.
    overrides: {
      'flight.minSpeed': 20, 'flight.maxSpeed': 110, 'flight.boostMultiplier': 1.5,
      'flight.maxPitchRate': 85, 'flight.maxYawRate': 74, 'flight.maxRollRate': 90,
      'enemy.cruiseSpeed': 60, 'enemy.minSpeed': 40, 'enemy.maxSpeed': 110, 'enemy.boostMultiplier': 1.3, 'enemy.boostRange': 600,
      'enemy.turnRate': 92, 'enemy.spawnMin': 450, 'enemy.spawnMax': 650,
      'weapons.gimbal.coneDeg': 10, 'enemy.gimbalDeg': 10, 'enemy.fireConeDeg': 9, 'enemy.fireRange': 850,
    },
  },
};

// Faction classes start from their base class (CONFIG.classes.list[k].base): its numbers are copied in, the class's own go on top
// (flight / thrusters / defences / weapons multipliers multiply; ai.mult multiplies, ai.abs replaces). Then each faction's AI flavour
// (CONFIG.factions[f].ai.mult / abs) goes onto every class of that faction.
export const baseClass = (k) => (CONFIG.classes.list[k] && CONFIG.classes.list[k].base) || k;
export const factionOf = (k, fallback = null) => (CONFIG.classes.list[k] && CONFIG.classes.list[k].faction) || fallback;
(function deriveFactionClasses() {
  const L = CONFIG.classes.list;
  const mulMerge = (a = {}, b = {}) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = (o[k] ?? 1) * v; return o; };
  for (const [k, C] of Object.entries(L)) {
    if (!C.base || !L[C.base]) continue;
    const B = L[C.base];
    const out = { ...B, ...C };
    for (const g of ['flight', 'thrusters', 'defenses', 'weapons']) if (B[g] || C[g]) out[g] = mulMerge(B[g], C[g]);
    out.ai = { mult: mulMerge((B.ai || {}).mult, ((C.ai || {}).mult)), abs: { ...((B.ai || {}).abs || {}), ...(((C.ai || {}).abs) || {}) } };
    L[k] = out;
  }
  for (const [k, C] of Object.entries(L)) {
    const F = C.faction && CONFIG.factions[C.faction];
    if (!F || !F.ai) continue;
    const ai = C.ai || { mult: {}, abs: {} };
    C.ai = { mult: mulMerge(ai.mult, F.ai.mult), abs: { ...(F.ai.abs || {}), ...(ai.abs || {}) } };
    if (F.ai.fleeHullFrac !== undefined && C.ai.abs.fleeHullFrac === undefined) C.ai.abs.fleeHullFrac = F.ai.fleeHullFrac;
  }
})();

// The class marker of a ship ("SF2"); mark = a class code to use instead of the ship's own (a battleship flies as a reskinned destroyer).
export function shipMarker(cls, faction = null, mark = null) {
  const F = CONFIG.factions[factionOf(cls, faction)] || CONFIG.factions.collective;
  const code = mark || CONFIG.markers[cls] || CONFIG.markers[baseClass(cls)];
  return code ? F.letter + code : '';
}
// Puts the marker in front of a name or call sign, unless it is already in there ("YOUR SF1 ARP").
export const withMarker = (name, marker) => (!marker || name.split(' ').includes(marker) ? name : `${marker} ${name}`);
// Every class name gets its marker here, once, so whatever shows a label shows it too. plainNames maps the plain
// names to the marked ones, for names inside mission texts (run/missions.js factionText).
export const plainNames = {};
(function applyMarkers() {
  for (const [k, C] of Object.entries(CONFIG.classes.list)) {
    if (k === 'freighter') continue;   // (named by its paint, below)
    const plain = C.label;
    C.label = withMarker(plain, shipMarker(k));
    plainNames[plain] = C.label;
  }
  for (const [f, F] of Object.entries(CONFIG.factions)) for (const k of Object.keys(F.names)) F.names[k] = withMarker(F.names[k], shipMarker(k, f));
  for (const [f, P] of Object.entries(CONFIG.paints)) { const plain = P.name; P.name = withMarker(plain, shipMarker('freighter', f)); plainNames[plain] = P.name; }
})();
