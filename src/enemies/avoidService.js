// ---------------------------------------------------------------------------
// avoidService.js - the main-thread side of the AI's avoid worker (avoidWorker.js): ctx.avoid.
//
//   ctx.avoid.request(q, onResult) -> true if the probe went to the worker (onResult(out) runs a frame or
//                                     two later), false if the caller must run probeAvoid() itself right now
//   ctx.avoid.flush()              -> once a frame, after the entities: sends this frame's requests in one batch
//                                     (and the solids first, whenever the map or a mission changed them)
//
// Falls back to the main thread (request() returns false) when:
//   - CONFIG.ai.avoidWorker is off, or workers are not available, or the worker failed;
//   - a solid in ctx.solids has no snapshot() (it cannot be copied over);
//   - flush() has not run for a while (a test harness stepping the game itself, or the game paused): answers
//     would never come back in time, so it is better to answer at once.
//   - the worker is more than a few batches behind (it should never be: it does the same work as before, alone).
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import AvoidWorker from './avoidWorker.js?worker&inline';

export function createAvoidService(ctx) {
  let worker = null, failed = false;
  let ver = 0, sentProviders = [], usable = false, dynIdx = [];
  let reqs = [], cbs = new Map(), nextId = 1, lastFlush = -1e9, inFlight = 0;
  const stats = { sent: 0, answered: 0, local: 0, batches: 0 };
  let enabled = null;   // null = follow CONFIG.ai.avoidWorker; true / false = forced (tests, console)

  function start() {
    if (worker || failed) return !!worker;
    try {
      worker = new AvoidWorker();
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.t !== 'res') return;
        inFlight = Math.max(0, inFlight - 1);
        if (m.ver !== ver) { for (const [id] of m.res) cbs.delete(id); return; }   // answers for an old world: drop them
        for (const [id, urgency, held, x, y, z] of m.res) {
          const cb = cbs.get(id); if (!cb) continue;
          cbs.delete(id); stats.answered++;
          out.urgency = urgency; out.held = held; out.choice[0] = x; out.choice[1] = y; out.choice[2] = z;
          cb(out);
        }
      };
      worker.onerror = (e) => { console.warn('avoid worker failed, AI avoidance back on the main thread', e.message || e); stop(true); };
    } catch (e) { console.warn('avoid worker not available', e); failed = true; worker = null; }
    return !!worker;
  }
  function stop(fail) { if (worker) worker.terminate(); worker = null; if (fail) failed = true; cbs.clear(); reqs = []; inFlight = 0; sentProviders = []; }
  const out = { urgency: 0, held: false, choice: [0, 0, 0] };

  // Has the list of solids changed since the worker got it? (map swap, mission rocks added / removed)
  function syncWorld() {
    const pr = ctx.solids ? ctx.solids.providers : [];
    if (pr.length === sentProviders.length && pr.every((p, i) => p === sentProviders[i])) return;
    sentProviders = pr.slice();
    ver++;
    cbs.clear(); reqs = [];
    usable = pr.every((p) => typeof p.snapshot === 'function');
    dynIdx = [];
    if (!usable) return;
    pr.forEach((p, i) => { if (p.dynamic) dynIdx.push(i); });
    worker.postMessage({ t: 'world', ver, solids: pr.map((p) => p.snapshot()) });
  }

  return {
    stats,
    get active() { return !!worker && usable; },
    get enabled() { return enabled === null ? !!CONFIG.ai.avoidWorker : enabled; },
    set enabled(v) { enabled = v; },
    request(q, onResult) {
      if (!worker || !usable || performance.now() - lastFlush > 250 || inFlight > 4) { stats.local++; return false; }
      const id = nextId++;
      // (a copy: the caller reuses its arrays)
      reqs.push([id, { ...q, pos: q.pos.slice(), fwd: q.fwd.slice(), right: q.right.slice(), up: q.up.slice(), h0: q.h0.slice(), want: q.want.slice(), choice: q.choice.slice() }]);
      cbs.set(id, onResult);
      stats.sent++;
      return true;
    },
    flush() {
      if (!this.enabled) { if (worker) stop(false); return; }
      if (!start()) return;
      lastFlush = performance.now();
      syncWorld();
      if (!reqs.length || !usable) return;
      const pr = ctx.solids.providers;
      const dyn = dynIdx.map((i) => (pr[i].radii ? [i, pr[i].positions(), pr[i].radii()] : [i, pr[i].positions()]));
      worker.postMessage({ t: 'probe', ver, dyn, reqs });
      reqs = []; inFlight++; stats.batches++;
    },
    stop: () => stop(false),
  };
}
