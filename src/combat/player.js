// Player state machine. Pure simulation: no rendering, no wall-clock time.
import { config } from '../config.js';
import { DT, DEG, turnToward, wrapAngle, yawTo, dist2D } from '../core/math.js';
import { consume, peek, clearBuffer } from '../core/inputBuffer.js';
import { createStats, regenPosture } from './stats.js';

export function createPlayer(x = 0, z = -5) {
  const c = config.player;
  return {
    kind: 'player',
    pos: { x, y: 0, z },
    prev: { x, y: 0, z, yaw: 0 },
    vy: 0,
    yaw: 0,
    state: 'free',
    t: 0,
    stats: createStats(c.maxVitality, c.maxPosture),
    combo: 0,
    hitDone: false,
    guardT: 0,
    perfectWindowNow: c.deflect.perfectWindow,
    lastDeflectPress: -1e9,
    deflectPenalty: 0,
    dodgeDir: { x: 0, z: 0 },
    dodgeForward: false,
    jumpKickUntil: -1e9,
    lockOn: false,
    crouch: false,
    moveAmount: 0, // 0..1 for animation
    stun: 0,
  };
}

export function setState(p, state, stun = 0) {
  p.state = state;
  p.t = 0;
  p.stun = stun;
}

export function isGuarding(p) {
  return p.state === 'guard';
}

export function isInvulnerable(p) {
  const d = config.player.dodge;
  if (p.state === 'dodge') return p.t >= d.invulnFrom && p.t <= d.invulnTo;
  return p.state === 'deathblow' || p.state === 'mikiri' || p.state === 'dead';
}

export function currentAttack(p) {
  return config.player.attacks[Math.min(p.combo, config.player.attacks.length - 1)];
}

function worldMove(input) {
  const s = Math.sin(input.camYaw), c = Math.cos(input.camYaw);
  // forward = (sin, cos); right = (-cos, sin)
  let x = s * input.moveY - c * input.moveX;
  let z = c * input.moveY + s * input.moveX;
  const len = Math.hypot(x, z);
  if (len > 1) { x /= len; z /= len; }
  return { x, z, len: Math.min(1, len) };
}

function startGuard(sim, p) {
  const d = config.player.deflect;
  const f = sim.activeFrame;
  const gap = f - p.lastDeflectPress;
  if (gap >= d.penaltyDecay) p.deflectPenalty = 0;
  else if (gap < d.spamWindow) p.deflectPenalty += d.spamPenalty * sim.mods.spamPenaltyMult;
  p.perfectWindowNow = Math.max(d.minWindow, d.perfectWindow + sim.mods.perfectWindowBonus - p.deflectPenalty);
  p.lastDeflectPress = f;
  setState(p, 'guard');
  p.guardT = 0;
}

function startAttack(sim, p, combo) {
  p.combo = combo;
  p.hitDone = false;
  setState(p, 'attack');
  if (p.lockOn) p.yaw = yawTo(p.pos.x, p.pos.z, sim.boss.pos.x, sim.boss.pos.z);
  sim.events.push({ type: 'swing', who: 'player', combo });
}

function startDodge(sim, p, mv) {
  const boss = sim.boss;
  let dx, dz;
  if (mv.len > 0.2) { dx = mv.x / mv.len; dz = mv.z / mv.len; }
  else { dx = -Math.sin(p.yaw); dz = -Math.cos(p.yaw); } // neutral = backstep
  p.dodgeDir = { x: dx, z: dz };
  const toBoss = yawTo(p.pos.x, p.pos.z, boss.pos.x, boss.pos.z);
  const dot = dx * Math.sin(toBoss) + dz * Math.cos(toBoss);
  p.dodgeForward = dot >= config.player.dodge.forwardDot && dist2D(p.pos, boss.pos) < 8;
  setState(p, 'dodge');
  sim.events.push({ type: 'dodge', forward: p.dodgeForward });
}

function startJump(sim, p) {
  p.vy = config.player.jump.velocity;
  setState(p, 'air');
  sim.events.push({ type: 'jump' });
}

function canDeathblow(sim, p) {
  const b = sim.boss;
  return b.state === 'broken' && dist2D(p.pos, b.pos) <= config.player.deathblow.range;
}

function startDeathblow(sim, p) {
  const b = sim.boss;
  p.yaw = yawTo(p.pos.x, p.pos.z, b.pos.x, b.pos.z);
  setState(p, 'deathblow', config.player.deathblow.frames);
  sim.onDeathblow(sim);
}

// Grounded actions available from neutral-ish states. Returns true if an action started.
function tryGroundActions(sim, p, mv, { allowDeflect = true } = {}) {
  const f = sim.activeFrame, buf = sim.buffer;
  if (peek(buf, 'attack', f) && canDeathblow(sim, p)) { consume(buf, 'attack', f); startDeathblow(sim, p); return true; }
  if (allowDeflect && consume(buf, 'deflect', f)) { startGuard(sim, p); return true; }
  if (consume(buf, 'dodge', f)) { startDodge(sim, p, mv); return true; }
  if (consume(buf, 'jump', f)) { startJump(sim, p); return true; }
  if (consume(buf, 'attack', f)) { startAttack(sim, p, 0); return true; }
  return false;
}

function faceAndMove(sim, p, mv, speed) {
  const turn = config.player.turnRate * DEG * DT;
  if (p.lockOn) {
    p.yaw = turnToward(p.yaw, yawTo(p.pos.x, p.pos.z, sim.boss.pos.x, sim.boss.pos.z), turn);
  } else if (mv.len > 0.1) {
    p.yaw = turnToward(p.yaw, Math.atan2(mv.x, mv.z), turn);
  }
  p.pos.x += mv.x * speed * DT;
  p.pos.z += mv.z * speed * DT;
  p.moveAmount = mv.len;
}

export function updatePlayer(sim, input) {
  const p = sim.player;
  const c = config.player;
  const f = sim.activeFrame;
  const buf = sim.buffer;
  const mv = worldMove(input);
  const deflectHeld = input.held.deflect || input.pressed.deflect;
  p.crouch = !!input.held.crouch && (p.state === 'free');
  p.moveAmount = 0;

  if (consume(buf, 'lockon', f)) {
    if (p.lockOn) p.lockOn = false;
    else if (sim.boss.state !== 'dead' && dist2D(p.pos, sim.boss.pos) <= config.camera.lockOnRange) p.lockOn = true;
    sim.events.push({ type: 'lockon', on: p.lockOn });
  }
  if (sim.boss.state === 'dead') p.lockOn = false;

  p.t++;
  switch (p.state) {
    case 'free': {
      if (tryGroundActions(sim, p, mv)) break;
      const speed = p.crouch ? c.crouchSpeed : p.lockOn ? c.lockedMoveSpeed : c.moveSpeed;
      faceAndMove(sim, p, mv, speed);
      break;
    }
    case 'guard': {
      p.guardT++;
      // A tap still gives the full perfect window; releasing only ends the guard after it.
      if (!deflectHeld && p.guardT >= p.perfectWindowNow) { setState(p, 'free'); tryGroundActions(sim, p, mv); break; }
      if (peek(buf, 'attack', f) && canDeathblow(sim, p)) { consume(buf, 'attack', f); startDeathblow(sim, p); break; }
      if (consume(buf, 'dodge', f)) { startDodge(sim, p, mv); break; }
      if (consume(buf, 'jump', f)) { startJump(sim, p); break; }
      if (consume(buf, 'attack', f)) { startAttack(sim, p, 0); break; }
      faceAndMove(sim, p, mv, c.guardMoveSpeed);
      break;
    }
    case 'blockstun':
    case 'deflectstun': {
      p.guardT++;
      // A posture break you just caused can be finished straight away.
      if (peek(buf, 'attack', f) && canDeathblow(sim, p)) { consume(buf, 'attack', f); startDeathblow(sim, p); break; }
      // Re-pressing deflect is always allowed: this is what makes deflecting strings possible.
      if (consume(buf, 'deflect', f)) { startGuard(sim, p); break; }
      if (p.t >= p.stun) {
        if (deflectHeld) { p.state = 'guard'; p.t = 0; } // keep the old guardT: no free perfect window
        else { setState(p, 'free'); tryGroundActions(sim, p, mv); }
      }
      break;
    }
    case 'attack': {
      const a = currentAttack(p);
      const activeEnd = a.startup + a.active;
      const total = activeEnd + a.recovery;
      if (p.t <= activeEnd) {
        if (p.t <= a.startup && p.lockOn) {
          p.yaw = turnToward(p.yaw, yawTo(p.pos.x, p.pos.z, sim.boss.pos.x, sim.boss.pos.z), 540 * DEG * DT);
        }
        const close = dist2D(p.pos, sim.boss.pos) < c.radius + sim.boss.cfg.radius + 0.9;
        if (!close) {
          p.pos.x += Math.sin(p.yaw) * a.lunge * DT;
          p.pos.z += Math.cos(p.yaw) * a.lunge * DT;
        }
      }
      if (peek(buf, 'attack', f) && canDeathblow(sim, p)) { consume(buf, 'attack', f); startDeathblow(sim, p); break; }
      if (p.t >= activeEnd + c.deflect.cancelAttackFrom && peek(buf, 'deflect', f)) { consume(buf, 'deflect', f); startGuard(sim, p); break; }
      if (p.t >= activeEnd && peek(buf, 'dodge', f)) { consume(buf, 'dodge', f); startDodge(sim, p, mv); break; }
      if (p.t >= a.chainFrom && p.combo < c.attacks.length - 1 && consume(buf, 'attack', f)) { startAttack(sim, p, p.combo + 1); break; }
      if (p.t >= total) { setState(p, 'free'); tryGroundActions(sim, p, mv); }
      break;
    }
    case 'dodge': {
      const d = c.dodge;
      const k = 1 - p.t / d.frames; // ease out
      const sp = d.speed * (0.35 + 0.95 * k);
      p.pos.x += p.dodgeDir.x * sp * DT;
      p.pos.z += p.dodgeDir.z * sp * DT;
      if (p.lockOn) p.yaw = turnToward(p.yaw, yawTo(p.pos.x, p.pos.z, sim.boss.pos.x, sim.boss.pos.z), 720 * DEG * DT);
      if (p.t >= d.frames) { setState(p, 'free'); tryGroundActions(sim, p, mv); }
      break;
    }
    case 'air':
    case 'kick': {
      const j = c.jump;
      p.vy -= j.gravity * DT;
      p.pos.y += p.vy * DT;
      if (p.state === 'air') {
        const sp = (p.lockOn ? c.lockedMoveSpeed : c.moveSpeed) * j.airControl;
        p.pos.x += mv.x * sp * DT;
        p.pos.z += mv.z * sp * DT;
        if (f <= p.jumpKickUntil && dist2D(p.pos, sim.boss.pos) <= c.jumpKick.range && consume(buf, 'jump', f)) {
          sim.onJumpKick(sim);
        }
      }
      if (p.lockOn) p.yaw = turnToward(p.yaw, yawTo(p.pos.x, p.pos.z, sim.boss.pos.x, sim.boss.pos.z), 720 * DEG * DT);
      if (p.pos.y <= 0 && p.vy < 0) {
        p.pos.y = 0; p.vy = 0;
        setState(p, 'land', j.landingLag);
        sim.events.push({ type: 'land' });
      }
      break;
    }
    case 'grabbed': {
      // held, then thrown away from him
      const b = sim.boss;
      const k = p.t / p.stun;
      if (k > 0.45 && k < 0.65) {
        const a = yawTo(b.pos.x, b.pos.z, p.pos.x, p.pos.z);
        p.pos.x += Math.sin(a) * 9 * DT; p.pos.z += Math.cos(a) * 9 * DT;
      }
      if (p.t >= p.stun) { setState(p, 'free'); }
      break;
    }
    case 'land':
    case 'hitstun':
    case 'guardbroken':
    case 'recoil':
    case 'mikiri':
    case 'deathblow': {
      if (p.state === 'mikiri' || p.state === 'deathblow') {
        if (p.state === 'deathblow') p.yaw = yawTo(p.pos.x, p.pos.z, sim.boss.pos.x, sim.boss.pos.z);
      }
      if (p.t >= p.stun) { setState(p, 'free'); tryGroundActions(sim, p, mv); }
      break;
    }
    case 'dead':
      break;
  }

  regenPosture(p.stats, c.postureRegen, p.state === 'guard');
}

export function clearAllBuffered(sim) {
  for (const a of ['attack', 'deflect', 'dodge', 'jump']) clearBuffer(sim.buffer, a);
}

export { wrapAngle };
