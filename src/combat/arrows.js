// Archer + arrows (pure simulation, deterministic).
//
// An enemy whose config has a `bow` block shoots while you are out of blade reach:
//   idle --you are seen, in range, clear line--> aim (drawFrames: tracks you, then holds still for
//   releaseLock frames) --> fires one arrow --> rest (reloadFrames) --> ...
// Closer than bow.minRange he fights with his blade (the normal duel AI). He never leaves his post
// (cfg.leash). Arrows fly straight at where you stood when he let go:
//   • step aside, or put a wall / building between you (walls stop arrows)
//   • block: posture chip, like a sword hit      • perfect deflect: knocked away, almost free
//   • dodge invulnerability lets it pass through you
import { config } from '../config.js';
import { DT, DEG, turnToward, yawTo, dist2D, wrapAngle } from '../core/math.js';
import { addDamage, addPosture } from './stats.js';
import { setState, isInvulnerable } from './player.js';
import { activeBox } from '../world/collision.js';
import { worldGround } from '../world/level.js';

const CHEST = 1.25; // aim height above the feet
const BOW_HEIGHT = 1.45; // arrow leaves the bow this high above the archer's feet

export function hasBow(b) { return !!b.cfg.bow; }

function setEnemyState(b, state, stun = 0) { b.state = state; b.t = 0; b.stun = stun; b.moveName = null; }

// Called by updateEnemy for bow users while alerted. Returns true when it handled this frame.
export function updateArcher(sim, b) {
  const c = b.cfg, bow = c.bow, p = sim.player;
  const d = dist2D(b.pos, p.pos);
  const reachable = d < bow.minRange && Math.abs(p.pos.y - b.pos.y) < 1.2;
  if (b.state === 'aim') {
    if (p.state === 'dead' || reachable || !clearShot(sim, b, p)) { setEnemyState(b, 'rest', 20); return true; }
    const lock = b.t >= bow.drawFrames - bow.releaseLock;
    if (!lock) {
      b.yaw = turnToward(b.yaw, yawTo(b.pos.x, b.pos.z, p.pos.x, p.pos.z), bow.trackDegPerSec * DEG * DT);
      const dy = p.pos.y + CHEST - (b.pos.y + BOW_HEIGHT);
      b.aimPitch = Math.atan2(dy, Math.max(0.5, d));
      b.aimAt = { x: p.pos.x, y: p.pos.y + CHEST, z: p.pos.z };
    }
    if (b.t >= bow.drawFrames) { fire(sim, b); setEnemyState(b, 'rest', bow.reloadFrames); }
    return true;
  }
  if (b.state !== 'idle' && b.state !== 'approach' && b.state !== 'strafe') return false;
  if (reachable || p.state === 'dead' || !sim.bossAI) return false;
  if (bow.mobile && (sim.activeFrame < (b.nextThrowAt || 0) || d > bow.range)) return false; // a shinobi: closes in between throws
  // out of reach: stand at the post, face you and shoot when there's a clear line
  b.walking = 0;
  b.yaw = turnToward(b.yaw, yawTo(b.pos.x, b.pos.z, p.pos.x, p.pos.z), c.turnRate * DEG * DT);
  if (b.t >= bow.firstShotDelay && d <= bow.range && clearShot(sim, b, p)) {
    setEnemyState(b, 'aim');
    b.aimPitch = 0;
    sim.events.push({ type: 'arrowDraw', id: b.id, at: { x: b.pos.x, y: b.pos.y + BOW_HEIGHT, z: b.pos.z } });
  }
  return true;
}

function clearShot(sim, b, p) {
  if (sim.mode !== 'level' && sim.mode !== 'berg') return true;
  return segmentFree(sim.world, b.pos, p.pos, 0.6);
}

function fire(sim, b) {
  const bow = b.cfg.bow, t = b.aimAt || { x: sim.player.pos.x, y: sim.player.pos.y + CHEST, z: sim.player.pos.z };
  // leave from just in front of the archer, along his facing
  const o = { x: b.pos.x + Math.sin(b.yaw) * 0.5, y: b.pos.y + BOW_HEIGHT, z: b.pos.z + Math.cos(b.yaw) * 0.5 };
  const dx = t.x - o.x, dy = t.y - o.y, dz = t.z - o.z, L = Math.hypot(dx, dy, dz) || 1;
  const s = bow.arrowSpeed;
  if (bow.mobile) b.nextThrowAt = sim.activeFrame + bow.cooldown;
  sim.arrows.push({ star: !!bow.star, id: sim.nextArrowId++, from: b.id, x: o.x, y: o.y, z: o.z, vx: (dx / L) * s, vy: (dy / L) * s, vz: (dz / L) * s, t: 0, ox: o.x, oz: o.z });
  sim.events.push({ type: 'arrowFire', id: b.id, at: o });
}

// Walls and buildings (not the stream, not thin poles) block a straight line.
export function blockedAt(world, x, z) {
  for (const w of world.boxes) {
    if (!activeBox(world, w) || w.tag === 'stream') continue;
    if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1) return true;
  }
  for (const c of world.circles) if (c.r > 0.8 && Math.hypot(x - c.x, z - c.z) < c.r * 0.8) return true;
  return false;
}
function segmentFree(world, a, b, skip = 0) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  if (len < 0.5) return true;
  for (let t = skip; t < len - 0.4; t += 0.3) if (blockedAt(world, a.x + (dx / len) * t, a.z + (dz / len) * t)) return false;
  return true;
}

function guardFacing(p, x, z) {
  const ang = Math.abs(wrapAngle(yawTo(p.pos.x, p.pos.z, x, z) - p.yaw));
  return ang <= (config.combat.guardArc * DEG) / 2;
}

// Move arrows, stop them on walls / ground, resolve hits on the player.
export function updateArrows(sim) {
  const p = sim.player, C = config.combat, P = config.player;
  for (const a of sim.arrows) {
    if (a.done) { a.doneT = (a.doneT || 0) + 1; continue; }
    a.t++;
    const shooter = sim.enemies[a.from];
    const bow = shooter ? shooter.cfg.bow : config.archer.bow;
    const sub = 3; // sub-steps so a fast arrow can't skip through you or a wall
    for (let i = 0; i < sub && !a.done; i++) {
      a.x += (a.vx * DT) / sub; a.y += (a.vy * DT) / sub; a.z += (a.vz * DT) / sub;
      const travelled = Math.hypot(a.x - a.ox, a.z - a.oz);
      if ((sim.mode === 'level' || sim.mode === 'berg') && travelled > 0.6 && blockedAt(sim.world, a.x, a.z)) { a.done = 'wall'; sim.events.push({ type: 'arrowStuck', at: { x: a.x, y: a.y, z: a.z } }); break; }
      const g = worldGround(sim.world, a.x, a.z, a.y + 0.2);
      if (a.y < g) { a.done = 'ground'; a.y = g; sim.events.push({ type: 'arrowStuck', at: { x: a.x, y: a.y, z: a.z } }); break; }
      // the player: a vertical capsule
      const hd = Math.hypot(a.x - p.pos.x, a.z - p.pos.z), dyp = a.y - p.pos.y;
      if (hd < P.radius + bow.hitRadius * 0.5 && dyp > 0.1 && dyp < 1.9 && p.state !== 'dead' && !a.passed) hitPlayer(sim, p, a, bow, C, P);
    }
    if (a.t > bow.arrowLife) a.done = a.done || 'gone';
  }
  // forget finished arrows; ones stuck in a wall or the ground stay visible for a while
  sim.arrows = sim.arrows.filter((a) => !a.done || ((a.done === 'wall' || a.done === 'ground') && (a.doneT || 0) < 150));
}

function hitPlayer(sim, p, a, bow, C, P) {
  const at = { x: a.x, y: a.y, z: a.z };
  if (isInvulnerable(p)) { a.passed = true; sim.events.push({ type: 'arrowDodged', at }); return; }
  const guarding = p.state === 'guard' && guardFacing(p, a.ox, a.oz);
  if (guarding && p.guardT < p.perfectWindowNow) {
    addPosture(p.stats, bow.postureDmg * bow.deflectSelfPosture * sim.mods.playerPostureTakenMult, P.postureRegen);
    a.done = 'deflected';
    sim.hitstop = Math.max(sim.hitstop, C.hitstop.block);
    sim.events.push({ type: 'arrowDeflect', at, shake: C.shake.block });
    return;
  }
  if (guarding || p.state === 'blockstun') {
    a.done = 'blocked';
    const broke = addPosture(p.stats, bow.postureDmg * C.blockSelfPosture * sim.mods.playerPostureTakenMult, P.postureRegen);
    if (broke) { setState(p, 'guardbroken', P.guardBreakStun); sim.events.push({ type: 'postureBreak', who: 'player', at, shake: C.shake.postureBreak }); }
    else { setState(p, 'blockstun', P.blockstun); sim.events.push({ type: 'arrowBlock', at, shake: C.shake.block }); }
    return;
  }
  a.done = 'hit';
  const dead = addDamage(p.stats, bow.damage * sim.mods.bossDamageMult);
  sim.hitstop = Math.max(sim.hitstop, C.hitstop.hitPlayer);
  sim.events.push({ type: 'playerHit', at, arrow: true, perilous: null, shake: C.shake.hit });
  if (dead) { setState(p, 'dead'); p.lockOn = false; sim.events.push({ type: 'playerDied' }); }
  else setState(p, 'hitstun', P.hitstun);
}
