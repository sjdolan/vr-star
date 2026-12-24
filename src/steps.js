// ---------------------------------------------------------------------------
// steps.js - long jobs in small pieces. A job is a generator that says `yield` wherever it can take a break.
//   drain(job)            do all of it now (a freeze as long as the job) -> what the job returns
// loading.js runs a mission's jobs a little every frame instead, so that the picture keeps moving.
// ---------------------------------------------------------------------------
export function drain(job) { let r; do r = job.next(); while (!r.done); return r.value; }
