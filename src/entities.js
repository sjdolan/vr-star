// ---------------------------------------------------------------------------
// entities.js - a tiny "things that update every frame" list.
//
// Anything with an update(dt, ctx) function can be added: a laser bolt, an enemy
// ship, a score display. main.js calls entities.update() once per frame.
// Example for a future weapons module:
//
//   entities.add({ update(dt, ctx) { /* move bullets, read ctx.controls.fire */ } });
//
// There is also a very small event system (on / emit) so modules can talk to
// each other without knowing about each other, e.g. emit('enemyDestroyed').
// ---------------------------------------------------------------------------

export function createEntities() {
  const list = new Set();
  const handlers = new Map();

  return {
    list,   // (the perf probe times each entity: scripts/perf-probe.mjs)
    add(entity) { list.add(entity); return entity; },
    remove(entity) {
      if (list.delete(entity) && entity.dispose) entity.dispose();
    },
    update(dt, ctx) {
      // Copy first so entities can add/remove others while updating.
      for (const e of [...list]) {
        if (!e.update) continue;
        try { e.update(dt, ctx); } catch (err) {
          // A bug in one entity must not stop the whole game loop (that looks like a freeze).
          if (!e.__failed) { e.__failed = true; console.error('entity update failed', err); }
        }
      }
    },
    on(event, fn) {
      if (!handlers.has(event)) handlers.set(event, []);
      handlers.get(event).push(fn);
    },
    emit(event, data) {
      for (const fn of handlers.get(event) || []) fn(data);
    },
  };
}
