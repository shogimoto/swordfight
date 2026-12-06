// Player state machine. Pure simulation: no rendering, no wall-clock time.
import { config } from '../config.js';
import { DT, DEG, turnToward, wrapAngle, yawTo, dist2D } from '../core/math.js';
import { consume, peek, clearBuffer } from '../core/inputBuffer.js';
import { createStats, regenPosture } from './stats.js';
import { releaseShuriken, shurikenTarget } from './shuriken.js';
import { focusEnemy, lockedTarget, nearestEnemy, pickLockTarget, deathblowTarget, stealthTarget } from './targets.js';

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
    lockId: -1,
    groundY: 0,
    jumpKickTarget: -1,
    grabbedBy: -1,
    targetId: -1, // deathblow / stealth-kill victim
    crouch: false,
    moveAmount: 0, // 0..1 for animation
    stun: 0,
    ammo: config.shuriken.ammo,
    throwT: -1, // frames into a throw (an overlay: you keep moving), -1 = not throwing
    throwReadyAt: -1e9,
    throwTarget: -1,
    artName: null,
    artHit: [],
    artReadyAt: { whirl: -1e9, cleave: -1e9 },
    arts: null, // null = all combat arts available (practice); the campaign sets { whirl, cleave }
    flasks: config.flask.charges,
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
  return p.state === 'deathblow' || p.state === 'stealthKill' || p.state === 'mikiri' || p.state === 'dead';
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
  const tg = lockedTarget(sim);
  if (tg) p.yaw = yawTo(p.pos.x, p.pos.z, tg.pos.x, tg.pos.z);
  sim.events.push({ type: 'swing', who: 'player', combo });
}

function startDodge(sim, p, mv) {
  const boss = focusEnemy(sim);
  let dx, dz;
  if (mv.len > 0.2) { dx = mv.x / mv.len; dz = mv.z / mv.len; }
  else { dx = -Math.sin(p.yaw); dz = -Math.cos(p.yaw); } // neutral = backstep
  p.dodgeDir = { x: dx, z: dz };
  p.dodgeForward = false;
  if (boss) {
    const toBoss = yawTo(p.pos.x, p.pos.z, boss.pos.x, boss.pos.z);
    const dot = dx * Math.sin(toBoss) + dz * Math.cos(toBoss);
    p.dodgeForward = dot >= config.player.dodge.forwardDot && dist2D(p.pos, boss.pos) < 8;
  }
  setState(p, 'dodge');
  sim.events.push({ type: 'dodge', forward: p.dodgeForward });
}

function startJump(sim, p) {
  p.vy = config.player.jump.velocity;
  setState(p, 'air');
  sim.events.push({ type: 'jump' });
}

function canDeathblow(sim, p) {
  return !!deathblowTarget(sim) || !!stealthTarget(sim, false);
}

function startDeathblow(sim, p) {
  const b = deathblowTarget(sim);
  if (!b) { startStealthKill(sim, p, stealthTarget(sim, false), false); return; }
  p.yaw = yawTo(p.pos.x, p.pos.z, b.pos.x, b.pos.z);
  p.targetId = b.id;
  setState(p, 'deathblow', config.player.deathblow.frames);
  sim.onDeathblow(sim, b);
}

function startStealthKill(sim, p, e, aerial) {
  p.yaw = yawTo(p.pos.x, p.pos.z, e.pos.x, e.pos.z);
  p.targetId = e.id;
  if (aerial) {
    // land just in front of his back, blade first
    const a = yawTo(e.pos.x, e.pos.z, p.pos.x, p.pos.z);
    p.pos.x = e.pos.x + Math.sin(a) * 0.9; p.pos.z = e.pos.z + Math.cos(a) * 0.9;
    p.pos.y = e.pos.y; p.vy = 0;
  }
  setState(p, 'stealthKill', Math.round(config.player.deathblow.frames * 0.85));
  sim.onStealthKill(sim, e, aerial);
}

function faceTarget(sim, p, degPerSec) {
  const tg = lockedTarget(sim);
  if (tg) p.yaw = turnToward(p.yaw, yawTo(p.pos.x, p.pos.z, tg.pos.x, tg.pos.z), degPerSec * DEG * DT);
}

// Combat arts: deflect held + attack = cleave (two-hit overhead), deflect held + throw = whirl.
function tryArt(sim, p) {
  if (!p.deflectHeld) return false;
  const f = sim.activeFrame, buf = sim.buffer;
  for (const [btn, name] of [['attack', 'cleave'], ['throw', 'whirl']]) {
    if (!peek(buf, btn, f)) continue;
    if (p.arts && !p.arts[name]) {
      // not learned yet: block + attack stays a normal swing, block + throw does nothing
      sim.events.push({ type: 'artLocked', art: name });
      if (btn === 'attack') return false;
      consume(buf, btn, f);
      return true;
    }
    if (f < p.artReadyAt[name]) {
      // still cooling down: block + attack is then a normal swing out of the guard; block + throw does nothing
      sim.events.push({ type: 'artNotReady', art: name });
      if (btn === 'attack') return false;
      consume(buf, btn, f);
      return true;
    }
    consume(buf, btn, f);
    startArt(sim, p, name);
    return true;
  }
  return false;
}

function startArt(sim, p, name) {
  const art = config.player.arts[name];
  p.artName = name;
  p.artHit = [];
  p.artReadyAt[name] = sim.activeFrame + art.cooldown;
  p.throwT = -1;
  setState(p, 'art');
  const tg = lockedTarget(sim) || focusEnemy(sim);
  if (tg) p.yaw = yawTo(p.pos.x, p.pos.z, tg.pos.x, tg.pos.z);
  sim.events.push({ type: 'art', art: name });
}

// Shuriken: a throw is an overlay on free / guard / air, so you keep moving.
function tryThrow(sim, p, camYaw) {
  const f = sim.activeFrame, buf = sim.buffer;
  if (p.throwT >= 0 || !peek(buf, 'throw', f) || f < p.throwReadyAt) return false;
  consume(buf, 'throw', f);
  if (p.ammo <= 0) { sim.events.push({ type: 'shurikenEmpty' }); return false; }
  const tg = shurikenTarget(sim, camYaw);
  p.throwTarget = tg ? tg.id : -1;
  p.throwYaw = tg ? yawTo(p.pos.x, p.pos.z, tg.pos.x, tg.pos.z) : (p.lockOn ? p.yaw : camYaw);
  p.throwT = 0;
  p.throwReadyAt = f + config.shuriken.frames + config.shuriken.cooldown;
  return true;
}

function tickThrow(sim, p) {
  if (p.throwT < 0) return;
  if (p.state !== 'free' && p.state !== 'guard' && p.state !== 'air') { p.throwT = -1; return; }
  const S = config.shuriken;
  p.throwT++;
  if (p.throwT <= S.startup) p.yaw = turnToward(p.yaw, p.throwYaw, 1080 * DEG * DT);
  if (p.throwT === S.startup) { p.yaw = p.throwYaw; releaseShuriken(sim); }
  if (p.throwT >= S.frames) p.throwT = -1;
}

// Healing flask: drink for config.flask.frames; the health comes back at healAt.
function tryDrink(sim, p) {
  if (!consume(sim.buffer, 'heal', sim.activeFrame)) return false;
  if (p.flasks <= 0) { sim.events.push({ type: 'flaskEmpty' }); return false; }
  p.flasks--;
  p.throwT = -1;
  setState(p, 'drink');
  sim.events.push({ type: 'drink', left: p.flasks });
  return true;
}

// Grounded actions available from neutral-ish states. Returns true if an action started.
function tryGroundActions(sim, p, mv, { allowDeflect = true } = {}) {
  const f = sim.activeFrame, buf = sim.buffer;
  if (peek(buf, 'attack', f) && canDeathblow(sim, p)) { consume(buf, 'attack', f); startDeathblow(sim, p); return true; }
  if (tryArt(sim, p)) return true;
  if (tryDrink(sim, p)) return true;
  if (allowDeflect && consume(buf, 'deflect', f)) { startGuard(sim, p); return true; }
  if (consume(buf, 'dodge', f)) { startDodge(sim, p, mv); return true; }
  if (consume(buf, 'jump', f)) { startJump(sim, p); return true; }
  if (consume(buf, 'attack', f)) { startAttack(sim, p, 0); return true; }
  return false;
}

function faceAndMove(sim, p, mv, speed) {
  const turn = config.player.turnRate * DEG * DT;
  const tg = lockedTarget(sim);
  if (tg) {
    p.yaw = turnToward(p.yaw, yawTo(p.pos.x, p.pos.z, tg.pos.x, tg.pos.z), turn);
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
  p.deflectHeld = deflectHeld;
  p.crouch = !!input.held.crouch && (p.state === 'free');
  p.moveAmount = 0;

  if (consume(buf, 'lockon', f)) {
    if (p.lockOn) p.lockOn = false;
    else {
      const e = pickLockTarget(sim, input.camYaw);
      if (e) { p.lockOn = true; p.lockId = e.id; }
    }
    sim.events.push({ type: 'lockon', on: p.lockOn });
  }
  if (p.lockOn && !lockedTarget(sim)) {
    // target died: hop to the next one fighting you, if any
    const next = nearestEnemy(sim, p.pos, (e) => e.awareness === 'alerted' && dist2D(p.pos, e.pos) < config.camera.lockOnRange);
    if (next) p.lockId = next.id; else p.lockOn = false;
  }

  p.t++;
  switch (p.state) {
    case 'free': {
      if (tryGroundActions(sim, p, mv)) break;
      tryThrow(sim, p, input.camYaw);
      const speed = p.crouch ? c.crouchSpeed : p.lockOn ? c.lockedMoveSpeed : c.moveSpeed;
      faceAndMove(sim, p, mv, speed);
      break;
    }
    case 'guard': {
      p.guardT++;
      // A tap still gives the full perfect window; releasing only ends the guard after it.
      if (!deflectHeld && p.guardT >= p.perfectWindowNow) { setState(p, 'free'); tryGroundActions(sim, p, mv); break; }
      if (peek(buf, 'attack', f) && canDeathblow(sim, p)) { consume(buf, 'attack', f); startDeathblow(sim, p); break; }
      if (tryArt(sim, p)) break;
      if (consume(buf, 'dodge', f)) { startDodge(sim, p, mv); break; }
      if (consume(buf, 'jump', f)) { startJump(sim, p); break; }
      if (consume(buf, 'attack', f)) { startAttack(sim, p, 0); break; }
      tryThrow(sim, p, input.camYaw);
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
        if (p.t <= a.startup) faceTarget(sim, p, 540);
        const near = nearestEnemy(sim, p.pos);
        const close = near && dist2D(p.pos, near.pos) < c.radius + near.cfg.radius + 0.9;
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
      faceTarget(sim, p, 720);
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
        tryThrow(sim, p, input.camYaw);
        const kt = sim.enemies[p.jumpKickTarget];
        if (f <= p.jumpKickUntil && kt && dist2D(p.pos, kt.pos) <= c.jumpKick.range && consume(buf, 'jump', f)) {
          sim.onJumpKick(sim, kt);
        } else if (p.vy < 0 && peek(buf, 'attack', f)) {
          const victim = stealthTarget(sim, true);
          if (victim) { consume(buf, 'attack', f); startStealthKill(sim, p, victim, true); break; }
        }
      }
      faceTarget(sim, p, 720);
      if (p.pos.y <= p.groundY && p.vy < 0) {
        p.pos.y = p.groundY; p.vy = 0;
        setState(p, 'land', j.landingLag);
        sim.events.push({ type: 'land' });
      }
      break;
    }
    case 'grabbed': {
      // held, then thrown away from him
      const b = sim.enemies[p.grabbedBy] || sim.boss;
      const k = p.t / p.stun;
      if (k > 0.45 && k < 0.65) {
        const a = yawTo(b.pos.x, b.pos.z, p.pos.x, p.pos.z);
        p.pos.x += Math.sin(a) * 9 * DT; p.pos.z += Math.cos(a) * 9 * DT;
      }
      if (p.t >= p.stun) { setState(p, 'free'); }
      break;
    }
    case 'drink': {
      const F = config.flask;
      if (p.t === F.healAt) {
        p.stats.vitality = Math.min(p.stats.maxVitality, p.stats.vitality + F.heal);
        sim.events.push({ type: 'healed', at: { x: p.pos.x, y: p.pos.y + 1.2, z: p.pos.z } });
      }
      faceAndMove(sim, p, mv, c.moveSpeed * F.moveMult);
      if (p.t >= F.frames) { setState(p, 'free'); tryGroundActions(sim, p, mv); }
      break;
    }
    case 'art': {
      const art = c.arts[p.artName];
      const first = art.strikes[0], last = art.strikes[art.strikes.length - 1];
      if (p.t < first.at) faceTarget(sim, p, 540);
      // step in while the strikes come out (unless already on top of someone)
      if (p.t >= first.at - 4 && p.t < last.at + last.active) {
        const near = nearestEnemy(sim, p.pos);
        const close = near && dist2D(p.pos, near.pos) < c.radius + near.cfg.radius + 0.7;
        if (!close) { p.pos.x += Math.sin(p.yaw) * art.lunge * DT; p.pos.z += Math.cos(p.yaw) * art.lunge * DT; }
      }
      if (p.t === first.at - 2) sim.events.push({ type: 'swing', who: 'player', combo: 2, art: p.artName });
      for (const st of art.strikes.slice(1)) if (p.t === st.at - 2) sim.events.push({ type: 'swing', who: 'player', combo: 2, art: p.artName });
      if (peek(buf, 'attack', f) && canDeathblow(sim, p) && p.t > last.at) { consume(buf, 'attack', f); startDeathblow(sim, p); break; }
      if (p.t >= last.at + last.active && peek(buf, 'dodge', f)) { consume(buf, 'dodge', f); startDodge(sim, p, mv); break; }
      if (p.t >= art.frames) { setState(p, 'free'); tryGroundActions(sim, p, mv); }
      break;
    }
    case 'mikiri': {
      // Punish window: an attack pressed at any point of the counter is kept and comes out as soon
      // as the counter can be cancelled (mikiri.attackFrom), while she is still staggered.
      if (consume(buf, 'attack', f)) p.mikiriAttack = true;
      if (p.t >= c.mikiri.attackFrom && p.mikiriAttack) {
        p.mikiriAttack = false;
        if (canDeathblow(sim, p)) startDeathblow(sim, p); else startAttack(sim, p, 0);
        break;
      }
      if (p.t >= p.stun) { p.mikiriAttack = false; setState(p, 'free'); tryGroundActions(sim, p, mv); }
      break;
    }
    case 'land':
    case 'hitstun':
    case 'guardbroken':
    case 'recoil':
    case 'stealthKill':
    case 'deathblow': {
      const victim = sim.enemies[p.targetId];
      if ((p.state === 'deathblow' || p.state === 'stealthKill') && victim) p.yaw = yawTo(p.pos.x, p.pos.z, victim.pos.x, victim.pos.z);
      if (p.t >= p.stun) { setState(p, 'free'); tryGroundActions(sim, p, mv); }
      break;
    }
    case 'dead':
      break;
  }

  tickThrow(sim, p);
  regenPosture(p.stats, c.postureRegen, p.state === 'guard');
}

export function clearAllBuffered(sim) {
  for (const a of ['attack', 'deflect', 'dodge', 'jump', 'throw', 'heal']) clearBuffer(sim.buffer, a);
}

export { wrapAngle };
