// The radio (src/radio/): the voices themselves, story pages that wait for them, and what your wingmen say in a fight.
// node scripts/test-radio.mjs [voices fight]   (needs vite on :5199 and PW_PATH; SHOTS = a folder for pictures)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const only = process.argv[2]; const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || /no radio voice/.test(m.text())) errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), J = JSON.stringify;
const until = async (f, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(150); } return false; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await ev(() => localStorage.clear()); await p.reload(); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(1000);

if (!only || only === 'voices') {
// --- every voice makes a sound, ends in time, and does not overload ---
const v = await ev(async () => {
  const { VOICES, speaker } = await import('/src/radio/voices.js'), res = {}, text = 'Watch your six! One on your tail.';
  for (const id of Object.keys(VOICES)) for (const shift of [0, 5]) {
    const secs = VOICES[id].secs(text), ac = new OfflineAudioContext(1, Math.ceil(24000 * (secs + 1)), 24000);
    VOICES[id].say(ac, speaker(ac, ac.destination, 0), text, 0.18, shift);
    const d = (await ac.startRendering()).getChannelData(0); let peak = 0, sum = 0, tail = 0, bad = 0;
    for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (!(a < 9)) bad++; peak = Math.max(peak, a); sum += a * a; if (i > d.length - 2400) tail = Math.max(tail, a); }
    res[id + shift] = { secs: +secs.toFixed(1), peak: +peak.toFixed(2), db: Math.round(10 * Math.log10(sum / d.length)), tail: +tail.toFixed(3), bad };
  }
  return res;
});
console.log(J(v)); ok(Object.values(v).every((x) => x.peak > 0.1 && x.peak <= 1.2 && !x.bad && x.db > -30 && x.tail < 0.05), 'all seven voices sound, at both ends of the pitch range, and end');

// --- a story page waits for the voice, and going on stops it ---
await ev(() => {
  const c = window.__vrstar; window.__said = []; const say = c.radio.say; c.radio.say = (voice, text, o) => { const secs = say(voice, text, o); window.__said.push({ voice, text, secs, t: performance.now() / 1000 }); return secs; };
  c.audio.start(); c.run.abandon(); c.openRun();
});
await until(() => window.__said.length >= 2, 30000); await wait(300);
let s = await ev(() => ({ said: window.__said.slice(0, 2), mode: window.__vrstar.runScreen.mode }));
ok(s.said.length === 2 && s.said[1].t - s.said[0].t >= s.said[0].secs - 0.1, 'the second line waits for the first voice: ' + J(s.said.map((x) => [x.voice, +x.secs.toFixed(1), +x.t.toFixed(1)])));
const heard = await until(() => window.__vrstar.radio.speaking, 5000); ok(heard, 'the line is really playing');
await ev(() => window.__vrstar.radio.stop()); ok(!(await ev(() => window.__vrstar.radio.speaking)), 'and stops when told to');
s = await ev(async () => { const { STORY, storyCard, storyLines, lineVoice } = await import('/src/run/story.js'), d = window.__vrstar.run.data, r = {};
  for (const id of Object.keys(STORY)) { try { r[id] = storyLines(id, d).map((l) => lineVoice(storyCard(id, d), l).voice).join(); } catch (e) { r[id] = 'ERR ' + e; } } return r; });
console.log(J(s)); ok(!/ERR/.test(J(s)), 'every story card has a voice for every line');

}
if (!only || only === 'fight') {
// --- a fight: 3 against 3 with the wingmen talking ---
await ev(() => { const c = window.__vrstar; window.__radio = []; c.entities.on('radio', (e) => window.__radio.push({ ...e, t: performance.now() / 1000 })); c.radio.stop();
  c.run.abandon(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.sectorIdx = 1;
  c.run.addWingman({ name: 'FUZZ', ship: 'talon', pilot: 'ace' }); c.run.addWingman({ name: 'ECHO', ship: 'kestrel', pilot: 'hunter' });
  c.runScreen.show('map'); c.run.startMission({ id: 'x1', kind: 'skirmish', row: 4, next: [] }); });
ok(await until(() => window.__vrstar.game.state === 'playing' && window.__vrstar.fighters.all.some((f) => f.active && !f.dead)), 'a mission starts');
ok(await until(() => window.__radio.length > 0, 60000), 'a wingman says hello: ' + J(await ev(() => window.__radio[0])));
await p.screenshot({ path: `${out}/radio-hello.png` });
// one message at a time, by calling for each kind
const kind = async (label, setup, match) => {
  await ev(() => { window.__radio.length = 0; const c = window.__vrstar; c.player.defenses.reset(); window.__chat().update(99); });
  await ev(setup); let hit = false; const t0 = Date.now();
  while (Date.now() - t0 < 15000 && !hit) { hit = await ev((m) => window.__radio.some((e) => e.voice === 'wing' && new RegExp(m).test(e.text)), match); await wait(100); }
  ok(hit, `${label}: ${J(await ev(() => window.__radio.map((e) => e.speaker + ': ' + e.text)))}`);
};
await ev(() => { const c = window.__vrstar; window.__chat = () => [...c.entities.list].find((e) => e.name === 'chatter'); c.CONFIG.radio.chatter.killChance = c.CONFIG.radio.chatter.praiseChance = 1; });
await kind('praise', () => { const c = window.__vrstar, f = c.fighters.all.find((x) => x.active && !x.dead && x.team !== c.player.team); c.entities.emit('enemyDestroyed', { enemy: f, killer: c.player, byPlayer: true }); }, 'shot|beat|Nice');
await kind('a kill of their own', () => { const c = window.__vrstar, w = c.fighters.all.find((x) => x.active && !x.dead && x.team === c.player.team); c.entities.emit('enemyDestroyed', { enemy: c.fighters.all.find((x) => x.active && x.team !== c.player.team), killer: w, byPlayer: false }); }, 'Got|Scratch|off the beat');
await kind('your hull is low', () => { const d = window.__vrstar.player.defenses; d.hull = d.maxHull * 0.2; }, 'smoking|hull');
await kind('a wingman is hurt', () => { const c = window.__vrstar, w = c.fighters.all.find((x) => x.active && !x.dead && x.team === c.player.team); w.defenses.hull = w.defenses.maxHull * 0.2; }, 'Pulling back|beating');
await kind('a wingman is shot down', () => { const c = window.__vrstar, w = c.fighters.all.find((x) => x.active && !x.dead && x.team === c.player.team); w.hit(9999, w.position, {}); }, 'Punching|done');
await p.screenshot({ path: `${out}/radio-down.png` });
// "one left" only when no other wave is coming
const last = async (held) => { await ev((held) => { const c = window.__vrstar, ch = window.__chat(), foes = c.fighters.all.filter((x) => x.active && x.team !== c.player.team);
  window.__radio.length = 0; ch.update(99); foes.forEach((f, i) => { f.out = i > 0; }); const idle = c.fighters.all.find((x) => !x.active); if (held) idle.held = { slot: { team: 'enemy' }, group: 'test' }; else idle.held = null; ch.update(1); foes.forEach((f) => { f.out = false; }); }, held);
  return ev(() => window.__radio.some((e) => /left|Last one/.test(e.text))); };
await ev(() => { const c = window.__vrstar, foe = c.fighters.all.find((x) => x.active && x.team !== c.player.team); for (const f of c.fighters.all.filter((x) => !x.active).slice(0, 2)) f.configure({ team: foe.team, name: 'EXTRA', cls: 'talon' }); window.__chat().update(1); });
ok(!(await last(true)), 'no "one left" while a wave is still to come'); ok(await last(false), '"one left" when it is true');
// an ace has the last word: a wingman does not talk over it
const quiet = await ev(() => { const c = window.__vrstar; window.__chat().update(99); c.entities.emit('radio', { speaker: 'ACE', text: 'You again.', color: '#ff9a3a' }); window.__radio.length = 0; const f = c.fighters.all.find((x) => x.active && x.team !== c.player.team);
  c.entities.emit('enemyDestroyed', { enemy: f, killer: c.player, byPlayer: true }); return window.__radio.length; });
ok(quiet === 0, 'a wingman does not talk over an ace');
}
ok(!errs.length, 'no errors ' + errs.slice(0, 4).join(' | '));
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
