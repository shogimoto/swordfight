// Simulation-side world collision against the data from world/level.js:
// a bounds rectangle, axis-aligned wall boxes and round obstacles. Also used by the camera
// (rayFree) and by enemy line of sight (lineOfSight). Pure: no Three.js.
import { config } from '../config.js';

export function activeBox(world, b) {
  if (b.tag === 'backWall') return !world.wallBroken;
  if (b.tag === 'door') return world.doorSealed;
  return true;
}

export function collideWorld(body, radius, world) {
  const p = body.pos;
  const B = world.bounds;
  p.x = Math.min(Math.max(p.x, B[0] + radius), B[2] - radius);
  p.z = Math.min(Math.max(p.z, B[1] + radius), B[3] - radius);
  for (const b of world.boxes) {
    if (!activeBox(world, b)) continue;
    const cx = Math.min(Math.max(p.x, b.x0), b.x1), cz = Math.min(Math.max(p.z, b.z0), b.z1);
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    if (d2 > 1e-10) {
      const d = Math.sqrt(d2);
      p.x = cx + (dx / d) * radius; p.z = cz + (dz / d) * radius;
    } else {
      // centre inside the box: push out along the shallowest axis
      const pen = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z];
      const m = Math.min(...pen);
      if (m === pen[0]) p.x = b.x0 - radius; else if (m === pen[1]) p.x = b.x1 + radius;
      else if (m === pen[2]) p.z = b.z0 - radius; else p.z = b.z1 + radius;
    }
  }
  for (const c of world.circles) {
    if (c.tag === 'gardenRock' && !world.wallBroken) continue;
    const dx = p.x - c.x, dz = p.z - c.z;
    const dd = Math.hypot(dx, dz), min = c.r + radius;
    if (dd < min && dd > 1e-6) { p.x = c.x + (dx / dd) * min; p.z = c.z + (dz / dd) * min; }
  }
}

// The abyss beside the mountain path: walls for enemies (they never walk off), open air for you.
export function collidePits(body, radius, world) {
  if (!world.pits || !world.pits.length) return;
  collideWorld(body, radius, { bounds: world.bounds, boxes: world.pits, circles: [] });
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

// Is a point at least `pad` away from walls and obstacles?
export function pointFree(world, x, z, pad, includeCircles = true) {
  const B = world.bounds;
  if (x < B[0] + pad || x > B[2] - pad || z < B[1] + pad || z > B[3] - pad) return false;
  for (const b of world.boxes) {
    if (!activeBox(world, b) || b.tag === 'stream') continue;
    if (x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) return false;
  }
  if (includeCircles) for (const c of world.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return false;
  return true;
}

// March a ray from o along unit (dx,dz); how far can it go before hitting something?
export function rayFree(world, o, d, len, pad) {
  const step = 0.1;
  let t = 0;
  while (t + step <= len) {
    if (!pointFree(world, o.x + d.x * (t + step), o.z + d.z * (t + step), pad)) return t;
    t += step;
  }
  return len;
}

// Line of sight between two points: walls block, thin obstacles (pillars, trees) only if wide.
export function lineOfSight(world, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.5) return true;
  const ux = dx / len, uz = dz / len;
  for (let t = 0.4; t < len - 0.4; t += 0.35) {
    const x = a.x + ux * t, z = a.z + uz * t;
    for (const w of world.boxes) {
      if (!activeBox(world, w) || w.tag === 'stream') continue;
      if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1) return false;
    }
    for (const c of world.circles) if (c.r > 0.8 && Math.hypot(x - c.x, z - c.z) < c.r * 0.8) return false;
  }
  return true;
}

export { config };
