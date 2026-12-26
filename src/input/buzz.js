// Which controller buzzes get through. A controller plays one buzz at a time and a new one replaces it, so a beat tick landing just after a
// shot or a hull hit would cut that short. gate(motor, strength, ms) says no to a buzz while a stronger one is running that would outlast it.
export function createBuzzGate(now = () => performance.now()) {
  const playing = {};
  return (motor, strength, ms) => {
    const t = now(), p = playing[motor];
    if (p && p.strength > strength && p.end > t + ms) return false;
    playing[motor] = { strength, end: t + ms };
    return true;
  };
}
