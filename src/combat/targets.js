// Which enemy is the player dealing with? Lock-on, focus, deathblow and stealth-kill targets.
import { config } from '../config.js';
import { DEG, wrapAngle, yawTo, dist2D } from '../core/math.js';

export const isAlive = (e) => e && e.state !== 'dead' && e.state !== 'yielded';

export function lockedTarget(sim) {
  const p = sim.player;
  if (!p.lockOn) return null;
  const e = sim.enemies[p.lockId];
  return isAlive(e) ? e : null;
}

export function nearestEnemy(sim, pos, filter = () => true) {
  let best = null, bd = Infinity;
  for (const e of sim.enemies) {
    if (!isAlive(e) || !filter(e)) continue;
    const d = dist2D(pos, e.pos);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

// The enemy your moves orient to: locked target, else the nearest one fighting you, else anyone close.
export function focusEnemy(sim) {
  const p = sim.player;
  return lockedTarget(sim)
    || nearestEnemy(sim, p.pos, (e) => e.awareness === 'alerted' && e.state !== 'dormant' && dist2D(p.pos, e.pos) < 10)
    || nearestEnemy(sim, p.pos, (e) => dist2D(p.pos, e.pos) < 4);
}

// Lock-on prefers enemies in front of the camera / you and close by.
export function pickLockTarget(sim, viewYaw) {
  const p = sim.player;
  let best = null, bs = Infinity;
  for (const e of sim.enemies) {
    if (!isAlive(e)) continue;
    const d = dist2D(p.pos, e.pos);
    if (d > config.camera.lockOnRange) continue;
    const ang = Math.abs(wrapAngle(yawTo(p.pos.x, p.pos.z, e.pos.x, e.pos.z) - viewYaw));
    const score = d + ang * 6 + (e.awareness === 'alerted' ? 0 : 3);
    if (score < bs) { bs = score; best = e; }
  }
  return best;
}

export function deathblowTarget(sim) {
  const p = sim.player;
  return nearestEnemy(sim, p.pos, (e) => e.state === 'broken' && dist2D(p.pos, e.pos) <= config.player.deathblow.range + Math.max(0, e.cfg.radius - 0.5));
}

export function stealthTarget(sim, aerial) {
  const S = config.stealth, p = sim.player;
  return nearestEnemy(sim, p.pos, (e) => {
    if (e.awareness === 'alerted' || e.state === 'deathblown' || e.state === 'broken') return false;
    const d = dist2D(p.pos, e.pos);
    if (aerial) return d <= S.plungeRange && p.pos.y - e.pos.y >= S.plungeHeight;
    if (d > S.killRange || Math.abs(p.pos.y - e.pos.y) > 0.8) return false;
    if (e.awareness === 'unaware') return true;
    const ang = Math.abs(wrapAngle(yawTo(e.pos.x, e.pos.z, p.pos.x, p.pos.z) - e.yaw));
    return ang > (S.behindAngle * DEG) / 2;
  });
}
