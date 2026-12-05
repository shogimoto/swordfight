// Simulation-side world collision: circle bodies vs. arena boundary and pillars.
// Pure data, shared by the renderer (camera occlusion) and the simulation.
import { config } from '../config.js';

export function pillarList() {
  return config.arena.pillars.map(([x, z]) => ({ x, z, r: config.arena.pillarRadius }));
}

export function collideWorld(body, radius) {
  const R = config.arena.radius - radius;
  const d = Math.hypot(body.pos.x, body.pos.z);
  if (d > R) { body.pos.x *= R / d; body.pos.z *= R / d; }
  for (const pl of pillarList()) {
    const dx = body.pos.x - pl.x, dz = body.pos.z - pl.z;
    const dd = Math.hypot(dx, dz), min = pl.r + radius;
    if (dd < min && dd > 1e-6) { body.pos.x = pl.x + (dx / dd) * min; body.pos.z = pl.z + (dz / dd) * min; }
  }
}

export function separate(a, ra, b, rb, shareA = 0.5) {
  const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
  const d = Math.hypot(dx, dz), min = ra + rb;
  if (d >= min) return;
  const nx = d > 1e-6 ? dx / d : 0, nz = d > 1e-6 ? dz / d : 1;
  const push = min - d;
  a.pos.x += nx * push * shareA; a.pos.z += nz * push * shareA;
  b.pos.x -= nx * push * (1 - shareA); b.pos.z -= nz * push * (1 - shareA);
}

// Ray (origin o, unit dir d, length len) against vertical pillar cylinders. Returns hit distance or len.
export function raycastPillars(o, d, len, pad = 0.25) {
  let best = len;
  const h = Math.hypot(d.x, d.z);
  if (h < 1e-6) return best;
  for (const pl of pillarList()) {
    const r = pl.r + pad;
    const fx = o.x - pl.x, fz = o.z - pl.z;
    const a = d.x * d.x + d.z * d.z;
    const b = 2 * (fx * d.x + fz * d.z);
    const c = fx * fx + fz * fz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) continue;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t > 0 && t < best) best = t;
  }
  return best;
}
