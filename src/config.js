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
