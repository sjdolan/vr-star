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
    add(entity) { list.add(entity); return entity; },
    remove(entity) {
      if (list.delete(entity) && entity.dispose) entity.dispose();
    },
    update(dt, ctx) {
      // Copy first so entities can add/remove others while updating.
      for (const e of [...list]) if (e.update) e.update(dt, ctx);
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
