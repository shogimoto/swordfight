export const DT = 1 / 60;
export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

export function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

// Move angle `from` toward `to` by at most `maxStep` radians.
export function turnToward(from, to, maxStep) {
  const d = wrapAngle(to - from);
  if (Math.abs(d) <= maxStep) return to;
  return wrapAngle(from + Math.sign(d) * maxStep);
}

// Yaw convention: yaw 0 faces +Z; forward vector = (sin yaw, cos yaw).
export const yawTo = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);
export const dist2D = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
