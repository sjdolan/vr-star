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
    desktopFov: 75,            // field of view on a PC monitor
    near: 0.05,
    far: 12000,
  },

  // --- Where the pilot's eyes sit inside the ship (ship-local metres) ---
  // In VR the game moves the play-space so your real head ends up here.
  seat: { x: 0, y: 0, z: 0 },

  // --- Flight model ---
  flight: {
    minSpeed: 40,           // speed at zero throttle (ship never stops)
    maxSpeed: 260,          // speed at full throttle
    boostMultiplier: 1.8,   // afterburner makes you this much faster
    speedEase: 1.2,         // how quickly speed catches up with the throttle (bigger = snappier)
    throttleEase: 2.0,      // how quickly the throttle catches up with the target
    inputSmoothing: 8,      // smoothing of the stick (bigger = more immediate)
    maxPitchRate: 90,       // degrees per second at full stick
    maxRollRate: 90,
    maxYawRate: 45,
  },

  // --- VR controllers ---
  xr: {
    // HOW THE RIGHT CONTROLLER STEERS. Change this one word to switch:
    //   'motion'     = tilt/point the controller like a joystick (default)
    //   'thumbstick' = use the right thumbstick for pitch + yaw, left thumbstick
    //                  left/right for roll (comfortable fallback)
    rightStickMode: 'motion',

    // Motion mode: how far (degrees) you tilt the controller for FULL deflection.
    motionRangeDeg: { pitch: 35, yaw: 35, roll: 50 },
    motionDeadZone: 0.12,       // 0..1 fraction of full range that is ignored near the neutral pose
    motionCurve: 1.6,           // 1 = linear, higher = gentler near the centre, stronger at the edge
    neutralWarmupSeconds: 0.75, // neutral pose is captured this long after the controller appears

    thumbDeadZone: 0.15,        // for thumbsticks (both modes)
    thumbCurve: 1.5,
    invertThumbPitch: false,    // false: push stick forward = nose DOWN (like a plane). true: forward = nose up.

    throttleRate: 0.6,          // left thumbstick: throttle change per second at full push
  },

  // --- Desktop keyboard/mouse testing ---
  desktop: {
    invertPitch: false,     // false: Up arrow / drag mouse up = nose DOWN (flight-stick style)
    mouseDragRange: 160,    // pixels of mouse drag for full stick
    throttleRate: 0.5,      // W/S throttle change per second
    lookMaxYaw: 1.9,        // d-pad look left/right limit (radians, ~110 degrees)
    lookMaxPitch: 1.0,      // d-pad look up/down limit (radians, ~57 degrees)
    lookSmoothing: 8,       // how quickly the view turns and springs back
  },

  // --- Weapons: twin laser cannons ---
  weapons: {
    fireRate: 6,            // shots per second (cannons alternate left / right)
    pattern: 'alternate',   // 'alternate' = one cannon per shot, 'linked' = both cannons every shot
    gunOffset: { x: 0.85, y: -0.5, z: -0.9 }, // where the cannons sit on the ship (+/- x for left / right)
    convergence: 300,       // metres ahead where both cannons' bolts meet (the crosshair distance)
    boltSpeed: 650,         // bolt speed on top of the ship's own speed
    boltLife: 1.6,          // seconds before a bolt fizzles out
    boltLength: 7,
    boltColor: 0xff3a2a,
    damage: 1,
    reticleAngleDeg: 1.8,   // apparent size of the crosshair ring
  },

  // --- Target drones (practice targets: they fly around but do not shoot yet) ---
  drones: {
    count: 3,               // how many are alive at once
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

  // --- Targeting HUD ---
  targeting: {
    arrowRingDeg: 8,        // the off-screen arrow sits on a ring this far from the crosshair
    arrowHideDeg: 12,       // arrow hides when the target is within this angle of your nose
    color: 0xffd21a,
  },

  // --- Sound ---
  audio: { enabled: true, volume: 0.35 },

  // --- The world ---
  world: {
    starCount: 4000,
    starRadius: 5000,
    dustCount: 700,         // speed-streak specks around the ship
    dustBox: 160,           // size of the cube of dust around the ship
    asteroidCount: 90,
    asteroidFieldSize: 3000, // asteroids wrap around so the field feels endless
    gateCount: 8,           // glowing rings to fly through (landmarks)
    planetDistance: 3300,
    planetRadius: 650,
    sunDistance: 4300,
  },
};
