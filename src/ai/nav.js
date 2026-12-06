// Ground navigation for enemies in the level: a 1 m walkability grid over the world, A* with
// 8-way moves, string-pulled to a few waypoints. Pure and deterministic (no Three.js, no randomness),
// so replays stay exact. Enemies walk straight when the line is clear and only path around walls,
// the stream or buildings when it isn't. They never climb (the watchtower stays a safe perch).
import { activeBox } from '../world/collision.js';

const CELL = 1.0, PAD = 0.5, MAX_EXPANSIONS = 8000, REPATH_FRAMES = 45;

function blockedAt(world, x, z) {
  const B = world.bounds;
  if (x < B[0] + PAD || x > B[2] - PAD || z < B[1] + PAD || z > B[3] - PAD) return true;
  for (const b of world.boxes) {
    if (!activeBox(world, b)) continue;
    if (x > b.x0 - PAD && x < b.x1 + PAD && z > b.z0 - PAD && z < b.z1 + PAD) return true;
  }
  for (const b of world.pits || []) if (x > b.x0 - PAD && x < b.x1 + PAD && z > b.z0 - PAD && z < b.z1 + PAD) return true;
  for (const c of world.circles) {
    if (c.tag === 'gardenRock' && !world.wallBroken) continue;
    if (Math.hypot(x - c.x, z - c.z) < c.r + PAD) return true;
  }
  return false;
}

export function getNav(world) {
  const key = `${world.wallBroken ? 1 : 0}${world.doorSealed ? 1 : 0}`;
  if (world._nav && world._nav.key === key) return world._nav;
  const B = world.bounds;
  const w = Math.ceil((B[2] - B[0]) / CELL), h = Math.ceil((B[3] - B[1]) / CELL);
  const block = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) block[j * w + i] = blockedAt(world, B[0] + (i + 0.5) * CELL, B[1] + (j + 0.5) * CELL) ? 1 : 0;
  world._nav = { key, w, h, x0: B[0], z0: B[1], block, g: new Float32Array(w * h), from: new Int32Array(w * h), stamp: new Uint32Array(w * h), run: 0 };
  return world._nav;
}

const cellOf = (n, x, z) => [Math.floor((x - n.x0) / CELL), Math.floor((z - n.z0) / CELL)];
const free = (n, i, j) => i >= 0 && j >= 0 && i < n.w && j < n.h && !n.block[j * n.w + i];
const centre = (n, i, j) => ({ x: n.x0 + (i + 0.5) * CELL, z: n.z0 + (j + 0.5) * CELL });

// Is the straight walk from a to b clear? Samples every quarter metre against the grid.
export function clearLine(n, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(d / 0.25));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const [i, j] = cellOf(n, ax + (bx - ax) * t, az + (bz - az) * t);
    if (!free(n, i, j)) return false;
  }
  return true;
}

function nearestFree(n, i, j) {
  if (free(n, i, j)) return [i, j];
  for (let r = 1; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    if (free(n, i + di, j + dj)) return [i + di, j + dj];
  }
  return null;
}

// A* on the grid; returns world-space waypoints (excluding the start), or null.
export function findPath(n, ax, az, bx, bz) {
  const s = nearestFree(n, ...cellOf(n, ax, az)), t = nearestFree(n, ...cellOf(n, bx, bz));
  if (!s || !t) return null;
  const W = n.w, start = s[1] * W + s[0], goal = t[1] * W + t[0];
  const run = ++n.run;
  const heap = [], hf = [];
  const push = (id, f) => { heap.push(id); hf.push(f); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (hf[p] < hf[k] || (hf[p] === hf[k] && heap[p] <= heap[k])) break; [heap[p], heap[k]] = [heap[k], heap[p]]; [hf[p], hf[k]] = [hf[k], hf[p]]; k = p; } };
  const pop = () => { const top = heap[0], lastId = heap.pop(), lastF = hf.pop(); if (heap.length) { heap[0] = lastId; hf[0] = lastF; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && (hf[l] < hf[m] || (hf[l] === hf[m] && heap[l] < heap[m]))) m = l; if (r < heap.length && (hf[r] < hf[m] || (hf[r] === hf[m] && heap[r] < heap[m]))) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; [hf[m], hf[k]] = [hf[k], hf[m]]; k = m; } } return top; };
  const hcost = (id) => { const dx = Math.abs((id % W) - t[0]), dz = Math.abs(((id / W) | 0) - t[1]); return Math.max(dx, dz) + 0.41421356 * Math.min(dx, dz); };
  n.stamp[start] = run; n.g[start] = 0; n.from[start] = -1;
  push(start, hcost(start));
  let found = false, expansions = 0;
  while (heap.length && expansions++ < MAX_EXPANSIONS) {
    const cur = pop();
    if (cur === goal) { found = true; break; }
    const ci = cur % W, cj = (cur / W) | 0, cg = n.g[cur];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ci + di, nj = cj + dj;
      if (!free(n, ni, nj)) continue;
      if (di && dj && (!free(n, ci + di, cj) || !free(n, ci, cj + dj))) continue; // no corner cutting
      const id = nj * W + ni, ng = cg + (di && dj ? 1.41421356 : 1);
      if (n.stamp[id] === run && n.g[id] <= ng) continue;
      n.stamp[id] = run; n.g[id] = ng; n.from[id] = cur;
      push(id, ng + hcost(id));
    }
  }
  if (!found) return null;
  const cells = [];
  for (let id = goal; id !== -1; id = n.from[id]) cells.push(id);
  cells.reverse();
  // string-pull: keep only the corners needed for straight, clear segments
  const pts = cells.map((id) => centre(n, id % W, (id / W) | 0));
  pts[pts.length - 1] = free(n, ...cellOf(n, bx, bz)) ? { x: bx, z: bz } : pts[pts.length - 1];
  const out = [];
  let ax2 = ax, az2 = az, k = 0;
  while (k < pts.length - 1) {
    let far = k + 1;
    for (let m = pts.length - 1; m > k + 1; m--) if (clearLine(n, ax2, az2, pts[m].x, pts[m].z)) { far = m; break; }
    out.push(pts[far]); ax2 = pts[far].x; az2 = pts[far].z; k = far;
  }
  if (!out.length) out.push(pts[pts.length - 1]);
  return out;
}

// Where should e head next to reach (x, z)? Returns a point: the target itself when the line is
// clear, otherwise the next waypoint of a (cached, periodically refreshed) path.
export function steerTarget(sim, e, x, z) {
  if (sim.mode !== 'level' && sim.mode !== 'berg') return { x, z };
  const n = getNav(sim.world);
  if (clearLine(n, e.pos.x, e.pos.z, x, z)) { e.path = null; return { x, z }; }
  const stale = !e.path || !e.path.length || Math.hypot(e.pathGoal.x - x, e.pathGoal.z - z) > 1.5 || sim.frame - e.pathAt > REPATH_FRAMES;
  if (stale) {
    e.path = findPath(n, e.pos.x, e.pos.z, x, z) || [];
    e.pathGoal = { x, z }; e.pathAt = sim.frame;
  }
  while (e.path.length > 1 && Math.hypot(e.path[0].x - e.pos.x, e.path[0].z - e.pos.z) < 0.5) e.path.shift();
  // skip ahead when a later waypoint is already in clear view
  if (e.path.length > 1 && clearLine(n, e.pos.x, e.pos.z, e.path[1].x, e.path[1].z)) e.path.shift();
  return e.path.length ? e.path[0] : { x, z };
}
