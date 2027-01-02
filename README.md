# Pulsar Superstar

An original arcade starfighter game that runs in the web browser of a **Meta Quest 3** (and also on a PC for testing). You sit in a cockpit, fly through space with the Quest controllers, and dodge asteroids. You fire on the beat of a synthwave soundtrack, in a campaign or in skirmishes you set up yourself.

## How to play on the Quest 3

1. Put on the headset and open the **Meta Quest Browser**.
2. Go to **https://sjdolan.github.io/vr-star/**
3. Wait for the page to load, then press the **Enter VR** button at the bottom of the page.
4. Sit comfortably and look straight ahead. After a moment the game places you in the pilot seat.

Tip: bookmark the page so you can open it again quickly.

### Playing without internet

Open the page once while online and wait until the title screen says **Ready to play offline**. From then on the same link or bookmark opens without internet, with your campaign and settings. Two players still needs internet.

When you open the game online it also looks for a newer version and saves it in the background. The title screen then says **New version: reload to play it**. If you do not reload, you get it the next time you open the game. Clearing the browser's data removes the saved game *and* your campaign.

(`src/offline/`: `sw.js` keeps the copy, `offline.js` is the page's side. `vite.config.js` writes the list of files at build time. `vite dev` and the one-file PC build do not use it. Test: `node scripts/test-offline.mjs`.)

## Controls (Quest)

| Control | What it does |
|---|---|
| **Right thumbstick** | Steer: push forward = nose down, pull back = nose up, left / right = turn |
| **Left thumbstick** | Up / down = throttle up / down (it stays where you leave it; below zero = reverse), left / right = roll |
| **Grips (squeeze)** | Thrusters: left grip slides left, right grip slides right (squeeze harder = stronger) |
| **Y / X (hold)** | Thrusters: slide up / down |
| **Left trigger** | Afterburner boost while held |
| **Right trigger** | Fire (hold for continuous fire; the controller buzzes) |
| **A** | Lock a target / cycle to the next |
| **B** | Drift mode on / off (engine off, keep your momentum, turn freely) |
| **Left thumbstick click** | Turret weapon swap (plasma / flak). **Hold** it = big ships: next seat (bridge / turrets) |
| **Right thumbstick click (hold)** | Pause menu: hold it for half a second without steering, so a stick pushed in by accident does not pause. A quick click resumes (the Quest's own Menu button also pauses) |
| **Both thumbstick clicks together** | Re-centre your view (use if your head is not in the cockpit) |

In a turret, point the right controller to aim.

Every button can be changed under **SETTINGS > CONTROLS** (also in the pause menu), with a page for the Quest and one for the Xbox pad (`src/input/bindings.js`, `src/ui/controlsScreen.js`). Menus always keep their buttons.

### Hands-on flying (off by default)

Switch it on under **CONTROLS > QUEST**. You then fly by holding the cockpit's own stick and throttle (`src/input/grab.js`, tuning in `CONFIG.xr.handsOn`):

| Control | What it does |
| --- | --- |
| **Right trigger**, hand at the stick | Hold on. Tilt or move your hand: back = nose up, sideways = turn. Let go and it centres |
| **Left trigger**, hand at the throttle | Hold on. Push = faster, pull = slower, past the click at zero = reverse. It stays where you leave it |
| **Left thumbstick** | Thrusters: slide left / right / up / down |
| **Grips** | Roll left / right |
| **A** | Fire |
| **B** / **X** / **Y** | Next target / boost (hold) / drift |

Menus (lobby and pause) work like the Xbox pad: either thumbstick moves, **A** or the **right trigger** clicks, **B** team, **Y** ship, **X** AI personality, right stick click pilot on / off, grips presets, left stick click map. You can also **point the right controller** at the panel and pull the trigger, like a mouse.

Tuning is in `src/config.js` under `xr` (dead zones, throttle rate, the hold time for the seat change).

## Rhythm mode (experimental)

The menus hang out in space, seen through the canopy: in the headset, look up a little to see all of them. **SINGLE MISSION** flies any campaign mission straight away, in the sector and with the fleet you choose. It never changes your campaign. **TUTORIAL** teaches the basics in a few minutes and **CALIBRATE SOUND** measures how late your headphones play the beat (tap along to a click for 15 seconds; also in the pause menu). The very first start asks for your name and offers this too (add `?welcome` to the address to see that again). **SETTINGS** has the pause menu's settings, so you can set them before a flight: the look, VR detail, how hard the campaign and skirmish are (the mixing deck), sound calibration, the frame rate readout and the test renderer.

In the skirmish lobby there is a **RHYTHM MODE** switch (key **R**, Xbox **Back**, or click / point at it). It is ON by default.

With it on, slow original synthwave plays (84 BPM, generated in the browser) and you can **only fire on the beat**. Pull the trigger as the ring closes on the crosshair: inside the window you fire one heavy shot whose damage depends on your timing: PERFECT (within 70 ms) 4.5x, GOOD (170 ms) 3x, FAIR (230 ms) 1.5x, each with its own sound; off the beat your guns misfire and jam for half a beat. Enemies fire on the beat too. Rhythm mode also slows every ship down and widens the cannon auto-aim cone (CONFIG.rhythm.overrides) so the fight matches the pulse. Cockpit lights pulse with the beat and the Quest controllers tick on every beat. If you feel called EARLY or LATE while pressing on the sound, press **[** or **]** to nudge the sync by 10 ms. All the numbers are in `CONFIG.rhythm` (`src/config.js`); the code is in `src/rhythm/`. To remove the feature, delete that folder and the few `rhythm` lines (search for `rhythm`).

## Two players

**TWO PLAYERS** on the title screen connects you with somebody on another machine (a PC and a Quest, for example). Both open the game.

1. The host (best the PC) chooses **HOST** and reads out the 4-digit code.
2. The other player chooses **JOIN** and types the code. Each picks a ship; the host picks the arena, the song and the kind of fight:
   - **DUEL**: one against one, with a number of lives each.
   - **SIDE BY SIDE**: both of you against AI ships, with up to three AI wingmen. The host's machine flies every AI ship. Shot down, you take over a wingman's ship, with the damage it has; if none is left, you watch.
3. The host presses **START**. The song and the fight begin at the same moment on both. Afterwards you are back on the same screen, still connected, for a rematch.

### A wingman in your campaign

The owner of the campaign (best on the Quest) presses **INVITE** on the sector map (key I) and reads out the code. The other player (best on a PC, whose machine then flies all the AI ships) chooses **TWO PLAYERS**, **JOIN** and types it.

- The owner makes every choice, holds the money and has the only save. Between missions the wingman sees the owner's screen and can click it to point at something.
- The wingman flies one of the owner's squad: **CONNECT PLAYER 2** in the hangar chooses the ship. With nobody to fly, a wingman in an Arp turns up, once a run.
- Both fly in Patrol, Ace Duel, Skirmish, Elite Hunt, Bomber Assault and Destroyer Strike. In all other missions the owner flies alone for now.
- Hits and kills pay half with two. Patrol and Ace Duel have one more enemy.
- The wingman shot down takes over another ship of the squad, or watches. The owner shot down with no ship left ends the run, as always.
- A pause stops both games. If the wingman leaves or the line breaks, the mission counts as never flown.

The code is in `src/net/campaign.js`, the test is `scripts/test-together.mjs`.

### Good to know

In a duel or a side-by-side fight nobody can pause: the menu opens over the running fight. The mixing deck does not count there; in a campaign the owner's counts for both. The two machines find each other through the free public PeerJS service, then talk directly to each other (or through its relay if a router will not allow that). The code is in `src/net/`, the numbers in `CONFIG.net`. Tests: `scripts/test-duel.mjs` and `scripts/test-coop.mjs`.

## Boost

A full charge gives 4 seconds of boost and refills over 10. The BOOST gauge on the left cockpit panel shows what is left. If it runs dry, let go of the button and press again. AI ships have the same limit. Numbers: `boostSeconds` and `boostRefillSeconds` in `CONFIG.flight`.

## Test on a PC (no headset)

You need [Node.js](https://nodejs.org) (version 22 or newer).

```
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173). The VR button will say "VR not supported" on a normal PC, but you can fly with the keyboard:

| Key | Action |
|---|---|
| W / S | Throttle up / down (below zero = reverse) |
| Space | Boost |
| V | Drift mode on / off |
| Arrow keys, or drag the mouse | Pitch and yaw |
| Q / E | Roll left / right |
| F, Ctrl, Enter or right mouse button | Fire lasers |
| T | Lock the drone closest to your crosshair; press again for the next one |

Xbox controller: right stick steers, left stick up/down is throttle, **right trigger (or X) fires**, **Y locks / cycles target**, **A or left trigger boosts**, **B toggles drift mode**, LB / RB roll, D-pad looks around. Sound (engine hum and laser zaps) starts after your first click or key press on the page.

### The duel (milestone 3)

One enemy fighter, the **Talon**, is as strong as you: same shields (10) and hull (10), same top speed, similar turn rate, and cannons that do the same damage as yours. Its shots are violet and a bit slower than yours, so you can dodge them.

- **Shields** (blue) soak damage first and recharge slowly (after 5 s without being hit). **Hull** (orange) never recharges. At zero hull the ship is destroyed.
- Your shield/hull bars are on the HUD, low-left of the crosshair. The locked enemy's bars are in the readout under the crosshair. The enemy is locked automatically; the yellow arrow points to it when it is off to the side.
- When you are hit: a coloured flash at the edge of the view (blue = shields, red = hull), a sound, controller rumble, and (PC only) a shake. VR has no camera shake on purpose.
- The Talon chases you and fires in bursts with imperfect aim. When you sit on its tail it breaks away and weaves. After a close pass it flies off and comes back.
- Destroy it: shields refill and 3 hull is repaired, and a fresh Talon appears after 3 s. Get destroyed: after 3 s you respawn with full shields and hull and a fresh Talon. (Score and a proper game loop come in milestone 4.)
- **Asteroids are solid and block lasers** (yours and the Talon's, with a small spark and tick; the Talon holds fire when a rock is in the way) (milestone 3b). Crash into one and you take damage (shields first, then hull) scaled by how fast you hit it: full throttle head-on costs about 8 of your 20 points, a gentle scrape under 15 m/s costs nothing, and afterburner head-on can destroy you. You also lose most of your speed, get shoved back from the rock and your nose is knocked away, with a flash, a crunch and rumble. The Talon follows the same rules and steers around rocks. Tuning is under `asteroids` in `src/config.js`.
- **Lead pip:** on the locked target a small ring-and-dot shows where it will be when your bolts arrive (from its speed, yours and the bolt speed). Put the crosshair on the pip and fire: it turns green when you are on it. It hides when the target is far off to the side, behind you, or too far for a bolt to reach. Settings under `targeting` in `src/config.js`.
- **Gimbal (auto-lead):** your cannons swing up to 6 degrees off your nose to aim at the lead pip of the locked target. A faint green ring around the crosshair shows that 6 degree reach. When the pip is inside it, the pip turns green and the crosshair turns cyan and slides onto the pip, showing where the cannons are really aimed (a tiny dot stays at the nose for reference): fire and the bolts go to the lead point on their own. Outside the ring (or with no lock) the cannons fire straight ahead and you lead by hand. The Talon has the same 6 degree gimbal, but its lead is deliberately imperfect. Ship turning is about 20% quicker for both of you. See `weapons.gimbal`, `flight`, and `enemy` in `src/config.js`.
- **Wrecks and debris** (milestone 3c): nine large derelict starship hulks of three original designs are scattered around (a few near the start so you can see them straight away):
  - **Frigate** wreck: exposed ribs 20 m apart, a breach in its side you can fly into, an engine block and a torn-off bow.
  - **Truss** skeleton: four long beams and open square frames, so you can fly down the middle or out between the frames.
  - **Hangar** section: a hollow tube with a breach in the roof and a door at the back, so you can fly through it.
  They collide the way they look (compound boxes, not one big bubble) so skimming close is fair, hit them hard and you take 20% more damage than from a rock, and they block lasers. About 340 plates, beams and chunks of debris drift and tumble around you; they hurt about half as much as rocks and also block lasers. The Talon steers around all of it (it feels ahead with five feelers), holds fire when something is in the way, and when you get on its tail it breaks toward the far side of a nearby wreck. Counts and sizes: `hulks` and `debris` in `src/config.js`. Cost: about a dozen extra draw calls (each wreck is one merged mesh, debris is three instanced meshes).
- **Game modes** (pick on the launch screen: keys 1 / 2 / 3 or left / right, click, Xbox d-pad or LB / RB, Quest thumbstick left / right; your choice is remembered):
  - **1v1 duel**: you against one Talon, as before.
  - **2v2 team**: you and an AI wingman, the **Sabre** (pale hull, broad delta wings, green lights, green bolts and a green bracket), against two Talons. Your bolts pass through the Sabre, nothing on your team can hurt anything else on your team, and target lock only cycles through opponents. The Sabre and the Talons all pick their own targets (the nearest enemy, sticking with it, hitting back at whoever shoots at them), so the Talons will go after your wingman as well as you. A small **squad panel** above your shield / hull bars shows every other ship's shield and hull (friends green, opponents red).
  - **Free-for-all**: you and three Talons (violet, orange and pink lights), everyone against everyone. Each Talon attacks whichever other ship is nearest, which is not always you.
  - Everything is set up in `modes`, `foeColors`, `ally` and `ai` in `src/config.js`; ships on the same `team` are friends. Kills you score count, other ships' kills do not. Destroyed AI ships come back after 3 seconds (the proper score loop is milestone 4).
- The practice drones are off now (`drones.count: 0` in `src/config.js`; set it to 3 to bring them back).
- All the numbers (`defenses`, `enemy`, `duel` in `src/config.js`) are easy to change, e.g. make the Talon tougher or the shields recharge faster.

**Frame-rate readout (PC):** press **P** to show FPS, average and worst frame time, the number of frames over 50 ms in the last 10 s, draw calls and triangles (or add `?perf` to the address). Quote these when reporting stutter.

## Publishing

Every push to the `main` branch is built and published automatically to GitHub Pages by `.github/workflows/pages.yml`. One-time setup: in the GitHub repository go to **Settings > Pages** and set **Source** to **GitHub Actions**.

## Changing how the ship feels

Everything adjustable (speeds, turn rates, dead zones, graphics quality, number of stars and asteroids) is in one file: `src/config.js`. Each setting has a plain-English comment.

## Troubleshooting

- **No "Enter VR" button / it says VR not supported:** WebXR needs a secure (**https**) page. The GitHub Pages address is https, so use that. On a PC, `localhost` is also allowed. A plain `http://192.168...` address will not work in the headset.
- **Button still missing on the Quest:** update the headset and the Meta Quest Browser (Settings > System > Software Update, and the browser's about page). Old versions lack WebXR features.
- **Controllers do nothing / hands show instead:** put the controllers in your hands and wake them (press a button). If the Quest is in hand-tracking mode, pick up the controllers so it switches back.
- **Cockpit seems too high or too low:** sit how you like, then click both thumbsticks together to re-seat.
- **Choppy frame rate:** lower `xrFramebufferScale` (for example 0.8) or `asteroidCount` / `starCount` in `src/config.js`.
- **Page looks old after an update:** reload it (the Quest browser caches pages).

## Project layout

```
index.html           the page (and the PC help overlay)
src/main.js          starts everything, runs the game loop
src/config.js       all the tunable numbers
src/entities.js     tiny list of "things updated every frame" (for future weapons/enemies)
src/input/           xrInput.js (Quest controllers), desktopInput.js (keyboard/mouse)
src/ship/            defenses.js (shields + hull), player.js (your ship can be shot), hud.js (your bars, hit flash, messages), targeting.js (target lock + HUD arrow/readout), flight.js (flight model), cockpit.js (cockpit, hands, seat), reticle.js (crosshair)
src/weapons/         lasers.js (your cannons + gimbal), lead.js (where to aim at a moving target), enemyLasers.js (enemy bolts)
src/enemies/         fighter.js (the Talon and its AI), drones.js (practice drones)
src/effects/         explosions.js
src/audio.js         synthesised sound effects
src/world/           collisions.js (crash rules), solids.js (one "is it solid" lookup), sphereField.js, hulks.js (wrecks), debris.js, stars.js (star sphere + speed dust), space.js (planet, sun, asteroids, gates)
scripts/             test for the controller mapping
```

All art is made from code: there are no model or image files, and all names and designs are original.

## Reverse

Pull the throttle back past zero and the ship flies backwards, up to half of its top speed (`flight.reverseMax`). The throttle catches at zero for a moment (`flight.throttleCatch`), so you can still just stop. A two-note beep tells you when it goes into reverse and another when it comes out, and the FLIGHT panel shows REVERSE. The boost pushes whichever way the throttle is set, whatever the ship is doing.

Enemy fighters that end up circling with you break it off after about five seconds: they cut the engine and shoot back on the drift, or brake into reverse so that you overshoot. While they do it they throw their thrusters from side to side right after every beat, to dodge the shot you are about to land. Numbers: `ai.circle`.

## Drift mode

Press **V** (Xbox **B**, Quest **B**) to cut the engine. The ship keeps flying exactly the way it was going while you turn freely, so you can spin round and shoot back along your path. A cyan **DRIFT** label shows under the crosshair and a ring-with-wings marker shows where you are really travelling (it pins to the edge of the view and blinks when it is behind you). Engine hum drops to a faint rumble and the afterburner is off. Press the button again to relight: the travel direction swings round to your nose over a second or two (it shows REALIGNING). Bumps off rocks still bounce you, and the bounce sticks in drift. Tunables are under `drift` in `src/config.js` (`realignRate`, `drag`, marker size).
