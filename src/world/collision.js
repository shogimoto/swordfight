// Simulation-side world collision: circle bodies vs. the dojo's walkable rectangles and round
// obstacles (pillars, garden rocks). Pure data, shared by the renderer (camera) and the simulation.
// Phase 2 sets sim.wallBroken, which opens the veranda + garden.
import { config } from '../config.js';

export function pillarList(wallBroken = false) {
  const A = config.arena;
  const list = A.pillars.map(([x, z]) => ({ x, z, r: A.pillarRadius }));
  if (wallBroken) for (const [x, z, r] of A.gardenRocks) list.push({ x, z, r });
  return list;
}

export function regions(wallBroken = false) {
  const A = config.arena;
  return wallBroken ? [A.room, A.veranda, A.garden] : [A.room];
}

function inRect(x, z, r, pad) {
  return x >= r[0] + pad && x <= r[2] - pad && z >= r[1] + pad && z <= r[3] - pad;
}

// Is a point at least `pad` away from walls and obstacles?
export function pointFree(x, z, pad, wallBroken = false) {
  if (!regions(wallBroken).some((r) => inRect(x, z, r, pad))) return false;
  for (const pl of pillarList(wallBroken)) if (Math.hypot(x - pl.x, z - pl.z) < pl.r + pad) return false;
  return true;
}

export function collideWorld(body, radius, wallBroken = false) {
  const p = body.pos;
  const rs = regions(wallBroken);
  if (!rs.some((r) => inRect(p.x, p.z, r, radius))) {
    let best = null, bd = Infinity;
    for (const r of rs) {
      const x = Math.min(Math.max(p.x, r[0] + radius), r[2] - radius);
      const z = Math.min(Math.max(p.z, r[1] + radius), r[3] - radius);
      const d = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d < bd) { bd = d; best = [x, z]; }
    }
    p.x = best[0]; p.z = best[1];
  }
  for (const pl of pillarList(wallBroken)) {
    const dx = p.x - pl.x, dz = p.z - pl.z;
    const dd = Math.hypot(dx, dz), min = pl.r + radius;
    if (dd < min && dd > 1e-6) { p.x = pl.x + (dx / dd) * min; p.z = pl.z + (dz / dd) * min; }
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

// March a ray from o along unit (dx,dz) and return how far it can go before hitting a wall/pillar.
export function rayFree(o, d, len, pad, wallBroken = false) {
  const step = 0.08;
  let t = 0;
  while (t + step <= len) {
    if (!pointFree(o.x + d.x * (t + step), o.z + d.z * (t + step), pad, wallBroken)) return t;
    t += step;
  }
  return len;
}
