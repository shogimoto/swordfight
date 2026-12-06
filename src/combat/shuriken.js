// Shuriken (pure simulation, deterministic). A plain throwing star: press throw (E / X) and the star
// leaves your hand after a short wind-up, homing in on the locked target, or the enemy nearest to
// where you face / the camera looks; with nobody there it flies straight ahead.
//   • enemies that see it coming block it (a little posture)
//   • a clean hit chips health + posture and makes a non-attacking enemy flinch: it breaks an
//     archer's draw, catches an enemy backing away, and from the side drops a shield-bearer's guard
//   • misses stick in walls / the ground and can be picked up again; the shrine refills your stars
import { config } from '../config.js';
import { DT, DEG, wrapAngle, yawTo, dist2D } from '../core/math.js';
import { lockedTarget, isAlive } from './targets.js';
import { blockedAt } from './arrows.js';
import { worldGround } from '../world/level.js';
import { shurikenHitsEnemy } from './hits.js';

const HAND = 1.35; // release height above your feet
const CHEST = 1.2;

// Who the star flies at: the locked target, else the best enemy inside the aim cone.
export function shurikenTarget(sim, viewYaw) {
  const p = sim.player, S = config.shuriken;
  const lt = lockedTarget(sim);
  if (lt) return lt;
  let best = null, bs = Infinity;
  for (const e of sim.enemies) {
    if (!isAlive(e) || e.state === 'deathblown') continue;
    const d = dist2D(p.pos, e.pos);
    if (d > S.aimRange) continue;
    const ang = Math.min(Math.abs(wrapAngle(yawTo(p.pos.x, p.pos.z, e.pos.x, e.pos.z) - viewYaw)), Math.abs(wrapAngle(yawTo(p.pos.x, p.pos.z, e.pos.x, e.pos.z) - p.yaw)));
    if (ang > (S.aimCone * DEG) / 2) continue;
    if ((sim.mode === 'level' || sim.mode === 'berg') && !lineFree(sim, p.pos, e.pos)) continue;
    const score = d + ang * 8;
    if (score < bs) { bs = score; best = e; }
  }
  return best;
}

function lineFree(sim, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  for (let t = 0.6; t < len - 0.4; t += 0.3) if (blockedAt(sim.world, a.x + (dx / len) * t, a.z + (dz / len) * t)) return false;
  return true;
}

// Called by the player state machine on the release frame.
export function releaseShuriken(sim) {
  const p = sim.player, S = config.shuriken;
  const tg = sim.enemies[p.throwTarget];
  const o = { x: p.pos.x + Math.sin(p.yaw) * 0.45, y: p.pos.y + HAND, z: p.pos.z + Math.cos(p.yaw) * 0.45 };
  let dx, dy, dz;
  if (tg && isAlive(tg)) { dx = tg.pos.x - o.x; dy = tg.pos.y + CHEST - o.y; dz = tg.pos.z - o.z; }
  else { dx = Math.sin(p.yaw); dy = 0; dz = Math.cos(p.yaw); }
  const L = Math.hypot(dx, dy, dz) || 1;
  sim.shuriken.push({ id: sim.nextArrowId++, x: o.x, y: o.y, z: o.z, vx: (dx / L) * S.speed, vy: (dy / L) * S.speed, vz: (dz / L) * S.speed, t: 0, ox: o.x, oz: o.z, done: null, doneT: 0 });
  p.ammo--;
  sim.events.push({ type: 'shurikenThrow', at: o });
}

export function updateShuriken(sim) {
  const S = config.shuriken, p = sim.player;
  for (const s of sim.shuriken) {
    if (s.done) {
      s.doneT++;
      // walk over a stuck star to take it back
      if ((s.done === 'wall' || s.done === 'ground') && p.state !== 'dead' && Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < S.pickupRadius && Math.abs(p.pos.y + 0.8 - s.y) < 1.8 && p.ammo < S.ammo) {
        p.ammo++; s.done = 'taken';
        sim.events.push({ type: 'shurikenPickup', at: { x: s.x, y: s.y, z: s.z } });
      }
      continue;
    }
    s.t++;
    const sub = 3;
    for (let i = 0; i < sub && !s.done; i++) {
      s.x += (s.vx * DT) / sub; s.y += (s.vy * DT) / sub; s.z += (s.vz * DT) / sub;
      if ((sim.mode === 'level' || sim.mode === 'berg') && Math.hypot(s.x - s.ox, s.z - s.oz) > 0.5 && blockedAt(sim.world, s.x, s.z)) { stick(sim, s, 'wall'); break; }
      const g = worldGround(sim.world, s.x, s.z, s.y + 0.2);
      if (s.y < g + 0.02) { s.y = g + 0.02; stick(sim, s, 'ground'); break; }
      for (const e of sim.enemies) {
        if (e.state === 'dead') continue;
        const dyE = s.y - e.pos.y;
        if (dyE < 0 || dyE > 2.0 || Math.hypot(s.x - e.pos.x, s.z - e.pos.z) > e.cfg.radius + S.hitRadius) continue;
        s.done = 'hit';
        shurikenHitsEnemy(sim, e, s);
        break;
      }
    }
    if (!s.done && s.t > S.life) { s.vy -= 0.4; } // spent: it tips and drops to the ground
  }
  sim.shuriken = sim.shuriken.filter((s) => !s.done || ((s.done === 'wall' || s.done === 'ground') && s.doneT < S.stuckFrames));
}

function stick(sim, s, where) {
  s.done = where;
  sim.events.push({ type: 'shurikenStuck', where, at: { x: s.x, y: s.y, z: s.z } });
}
