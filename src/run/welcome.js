// ---------------------------------------------------------------------------
// welcome.js - the very first time the game is opened on this device: your name (playersScreen.js), then the sound (ui/calibrate.js), then the title screen.
//
// First time = the browser holds nothing of ours yet. localStorage 'vrstar.welcome' is '0' once it has been shown and '1' when it is over, so a page
// closed half-way asks again. Add ?welcome to the address to see it again (your name is filled in, nothing is lost). ?once and ?lobby (the test scripts) skip it.
// In VR it comes after the question about your seat (deck/flightDeck.js has the first say in every frame).
// ---------------------------------------------------------------------------
const KEY = 'vrstar.welcome', BOOT = [KEY, 'vrstar.look'];   // (the look is written at every start)

function due() {
  const q = location.search;
  if (/[?&]welcome\b/.test(q)) return true;
  if (/[?&](once|lobby)\b/.test(q)) return false;
  try {
    const was = localStorage.getItem(KEY);
    return was === '0' || (was === null && !Object.keys(localStorage).some((k) => k.startsWith('vrstar.') && !BOOT.includes(k)));
  } catch (e) { return false; }   // (nothing can be remembered here: it would ask every time)
}
const mark = (v) => { try { localStorage.setItem(KEY, v); } catch (e) { /* fine */ } };

export function startWelcome(ctx) {
  if (!due()) return;
  mark('0');
  ctx.openPlayers(() => ctx.calibrate.open(() => mark('1'), { first: true }));
}
