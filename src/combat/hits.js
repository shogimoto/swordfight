// Hit detection + resolution. Blades are modelled as sectors (range + arc) checked during
// a move's active frames; each move connects at most once.
import { config } from '../config.js';
import { DEG, wrapAngle, yawTo, dist2D } from '../core/math.js';
import { addPosture, addDamage } from './stats.js';
import { setState, isInvulnerable, currentAttack } from './player.js';
import { currentMove, moveActive, canBlock, startString, setBossState } from '../ai/boss.js';
import { alert } from '../stealth/perception.js';

function inSector(att, target, range, arcDeg, targetRadius) {
  const d = dist2D(att.pos, target.pos);
  if (d > range + targetRadius) return false;
  const ang = Math.abs(wrapAngle(yawTo(att.pos.x, att.pos.z, target.pos.x, target.pos.z) - att.yaw));
  return ang <= (arcDeg * DEG) / 2 || d < targetRadius + 0.3;
}

function facing(def, att, arcDeg) {
  const ang = Math.abs(wrapAngle(yawTo(def.pos.x, def.pos.z, att.pos.x, att.pos.z) - def.yaw));
  return ang <= (arcDeg * DEG) / 2;
}

function midpoint(a, b, dy = 1.3) {
  return { x: (a.pos.x + b.pos.x) / 2, y: (a.pos.y + b.pos.y) / 2 + dy, z: (a.pos.z + b.pos.z) / 2 };
}

function hitstop(sim, n) { sim.hitstop = Math.max(sim.hitstop, n); }

export function breakBoss(sim, b = sim.boss) {
  setBossState(b, 'broken');
  b.stats.posture = b.stats.maxPosture;
  hitstop(sim, config.combat.hitstop.postureBreak);
  sim.events.push({ type: 'postureBreak', who: 'boss', shake: config.combat.shake.postureBreak, at: midpoint(b, b, 1.4) });
}

function bossPosture(sim, b, amount) {
  amount *= sim.mods.bossPostureTakenMult;
  if (addPosture(b.stats, amount, b.cfg.postureRegen)) { breakBoss(sim, b); return true; }
  return false;
}

// ---- boss blade vs player -------------------------------------------------
export function resolveBossAttack(sim, b = sim.boss) {
  const p = sim.player;
  if (!moveActive(b) || b.hitDone) return;
  const m = currentMove(b);
  if (m.wave || m.feint) return; // a slam hits only through its shockwave; a feint never lands
  if (!inSector(b, p, m.range, m.arc, config.player.radius)) return;
  const C = config.combat, P = config.player;
  const at = midpoint(b, p);

  // Mikiri counter: forward step into a perilous thrust.
  if (m.perilous === 'thrust' && p.state === 'dodge' && p.dodgeForward && p.t <= P.mikiri.window) {
    b.hitDone = true;
    setState(p, 'mikiri', P.mikiri.frames);
    hitstop(sim, C.hitstop.mikiri);
    sim.events.push({ type: 'mikiri', at, shake: C.shake.perfectDeflect });
    if (!bossPosture(sim, b, P.mikiri.postureDmg)) setBossState(b, 'stagger', b.cfg.staggerFrames);
    return;
  }

  // Grab: ignores guard and deflect. Hop or dodge through it.
  if (m.perilous === 'grab') {
    if (p.pos.y - p.groundY > m.clearHeight || isInvulnerable(p)) return;
    b.hitDone = true;
    const dead = addDamage(p.stats, m.damage);
    p.pos.y = p.groundY; p.vy = 0;
    hitstop(sim, C.hitstop.hitPlayer);
    sim.events.push({ type: 'grabbed', at, shake: C.shake.hit });
    if (dead) { setState(p, 'dead'); p.lockOn = false; sim.events.push({ type: 'playerDied' }); return; }
    setState(p, 'grabbed', m.throwFrames);
    p.grabbedBy = b.id;
    setBossState(b, 'throw', m.throwFrames);
    return;
  }

  // Sweep: hopping over it is the counter. Keep checking: landing inside the active frames still gets you hit.
  if (m.perilous === 'sweep' && p.pos.y - p.groundY > m.clearHeight) {
    if (p.jumpKickUntil < sim.activeFrame) sim.events.push({ type: 'sweepDodged', at });
    p.jumpKickUntil = sim.activeFrame + P.jumpKick.window;
    p.jumpKickTarget = b.id;
    return;
  }

  if (isInvulnerable(p)) return;
  b.hitDone = true;

  const guarding = (p.state === 'guard') && facing(p, b, C.guardArc);
  const perfect = guarding && p.guardT < p.perfectWindowNow * (m.deflectWindowMult ?? 1);

  if (perfect && m.perilous !== 'sweep') {
    addPosture(p.stats, m.postureDmg * C.perfectDeflectSelfPosture * sim.mods.playerPostureTakenMult, P.postureRegen);
    setState(p, 'deflectstun', P.perfectDeflectStun);
    hitstop(sim, C.hitstop.perfectDeflect);
    sim.events.push({ type: 'perfectDeflect', at, shake: C.shake.perfectDeflect });
    bossPosture(sim, b, m.deflectPosture);
    return;
  }
  if (guarding && !m.perilous) {
    const broke = addPosture(p.stats, m.postureDmg * C.blockSelfPosture * sim.mods.playerPostureTakenMult, P.postureRegen);
    if (broke) {
      setState(p, 'guardbroken', P.guardBreakStun);
      hitstop(sim, C.hitstop.postureBreak);
      sim.events.push({ type: 'postureBreak', who: 'player', at, shake: C.shake.postureBreak });
    } else {
      setState(p, 'blockstun', P.blockstun);
      hitstop(sim, C.hitstop.block);
      sim.events.push({ type: 'block', at, shake: C.shake.block });
    }
    return;
  }

  // Clean hit.
  const dead = addDamage(p.stats, m.damage);
  const broke = addPosture(p.stats, m.postureDmg * C.hitSelfPosture * sim.mods.playerPostureTakenMult, P.postureRegen);
  p.pos.y = p.groundY; p.vy = 0;
  hitstop(sim, C.hitstop.hitPlayer);
  sim.events.push({ type: 'playerHit', at, perilous: m.perilous || null, shake: C.shake.hit });
  if (dead) {
    setState(p, 'dead');
    p.lockOn = false;
    sim.events.push({ type: 'playerDied' });
  } else if (broke) {
    setState(p, 'guardbroken', P.guardBreakStun);
  } else {
    setState(p, 'hitstun', P.hitstun);
  }
}

// ---- player blade vs boss -------------------------------------------------
export function resolvePlayerAttack(sim) {
  const p = sim.player;
  if (p.state === 'art') return resolveArt(sim, p);
  if (p.state !== 'attack' || p.hitDone) return;
  const a = currentAttack(p);
  if (p.t < a.startup || p.t >= a.startup + a.active) return;
  let hitAny = false;
  for (const b of sim.enemies) {
    if (b.state === 'broken' || b.state === 'deathblown' || b.state === 'dead' || b.state === 'yielded') continue;
    if (Math.abs(b.pos.y - p.pos.y) > 1.5) continue;
    if (!inSector(p, b, a.range, a.arc, b.cfg.radius)) continue;
    hitAny = true;
    swordHitsEnemy(sim, p, b, a);
    if (p.state !== 'attack') break; // deflected
  }
  if (hitAny) p.hitDone = true;
}

// Combat arts: each strike hits every enemy in its sector once (p.artHit holds who it already hit).
function resolveArt(sim, p) {
  const art = config.player.arts[p.artName];
  if (!art) return;
  art.strikes.forEach((st, i) => {
    if (p.t < st.at || p.t >= st.at + st.active) return;
    const hit = p.artHit[i] ||= [];
    const a = { ...st, art: p.artName, blockPostureMult: art.blockPostureMult };
    for (const b of sim.enemies) {
      if (p.state !== 'art') return; // knocked out of it (a shield bash)
      if (hit.includes(b.id) || b.state === 'broken' || b.state === 'deathblown' || b.state === 'dead' || b.state === 'yielded') continue;
      if (Math.abs(b.pos.y - p.pos.y) > 1.5) continue;
      if (!inSector(p, b, st.range, st.arc, b.cfg.radius)) continue;
      hit.push(b.id);
      swordHitsEnemy(sim, p, b, a);
    }
  });
}

function swordHitsEnemy(sim, p, b, a) {
  if (b.awareness !== 'alerted') alert(sim, b); // a clumsy open hit wakes him up (no block this time)
  else if (shieldCovers(b, p)) return shieldBlock(sim, p, b, a);
  else if (canBlockNow(b, p)) return blocked(sim, p, b, a);
  cleanHit(sim, p, b, a);
}

function canBlockNow(b, p) { return canBlock(b) && facing(b, p, 160); }

// Shield-bearer: the shield stops anything from the front unless he is reeling (hit, staggered,
// broken). It works even mid-attack. Posture still builds; a run of blocks earns you a shove.
const SHIELD_DOWN = new Set(['hitstun', 'stagger', 'broken', 'deathblown', 'dead', 'throw']);
function shieldCovers(b, p) {
  const S = b.cfg.shield;
  return !!S && !SHIELD_DOWN.has(b.state) && facing(b, p, S.frontArc);
}
function shieldBlock(sim, p, b, a) {
  const S = b.cfg.shield, C = config.combat;
  const at = midpoint(p, b);
  b.blockStreak = sim.activeFrame - b.lastBlockAt < 120 ? b.blockStreak + 1 : 1;
  b.lastBlockAt = sim.activeFrame;
  hitstop(sim, C.hitstop.block);
  sim.events.push({ type: 'shieldBlock', id: b.id, kind: b.kind, at, shake: C.shake.block * 0.6 });
  if (bossPosture(sim, b, a.postureDmg * (a.art ? Math.max(S.postureMult, a.blockPostureMult) : S.postureMult))) return; // broken: the shield drops
  if (!a.art && b.blockStreak >= S.bashAfterBlocks && b.state !== 'attack') {
    b.blockStreak = 0;
    addPosture(p.stats, S.bashPushPosture * sim.mods.playerPostureTakenMult, config.player.postureRegen);
    setState(p, 'recoil', config.player.recoilStun);
    sim.events.push({ type: 'shieldBash', id: b.id, at });
    startString(sim, b, 'counter');
    return;
  }
  if (b.state !== 'attack') setBossState(b, 'block', 14);
}

function blocked(sim, p, b, a) {
  const B = b.cfg, C = config.combat;
  const at = midpoint(p, b);
  {
    const spam = b.attackPresses.length >= B.spamPunish.presses;
    if (!a.art && (spam || b.blockStreak + 1 >= B.deflectAfterBlocks)) {
      // He deflects you and answers immediately.
      b.blockStreak = 0;
      b.attackPresses.length = 0;
      addPosture(p.stats, a.postureDmg * 1.5 * sim.mods.playerPostureTakenMult, config.player.postureRegen);
      setState(p, 'recoil', config.player.recoilStun);
      hitstop(sim, C.hitstop.perfectDeflect);
      sim.events.push({ type: 'bossDeflect', id: b.id, kind: b.kind, at, shake: C.shake.perfectDeflect });
      startString(sim, b, 'counter');
      return;
    }
    b.blockStreak++;
    b.lastBlockAt = sim.activeFrame;
    setBossState(b, 'block', 14);
    hitstop(sim, C.hitstop.block);
    sim.events.push({ type: 'bossBlock', id: b.id, kind: b.kind, at, shake: C.shake.block * 0.6 });
    bossPosture(sim, b, a.postureDmg * (a.art ? Math.max(B.blockPostureMult, a.blockPostureMult) : B.blockPostureMult));
  }
}

function cleanHit(sim, p, b, a) {
  const B = b.cfg, C = config.combat;
  const at = midpoint(p, b);
  // Clean hit.
  const zero = addDamage(b.stats, a.damage);
  hitstop(sim, C.hitstop.hitBoss);
  sim.events.push({ type: 'bossHit', id: b.id, at, shake: C.shake.hit * 0.4 });
  if (bossPosture(sim, b, a.postureDmg)) return;
  if (zero) { breakBoss(sim, b); return; }
  const armored = b.state === 'attack' && B.armorWhileAttacking;
  if (!armored && !B.noFlinch && b.state !== 'stagger') setBossState(b, 'hitstun', B.hitstun);
}

// ---- shuriken vs enemy ---------------------------------------------------------
const FLINCHABLE = new Set(['idle', 'approach', 'strafe', 'rest', 'block', 'aim', 'patrol', 'investigate', 'search', 'hitstun']);
export function shurikenHitsEnemy(sim, b, s) {
  const S = config.shuriken, at = { x: s.x, y: s.y, z: s.z };
  if (b.state === 'broken' || b.state === 'deathblown' || b.state === 'dormant' || b.state === 'yielded') { sim.events.push({ type: 'shurikenBlocked', id: b.id, at }); return; }
  const from = { pos: { x: s.ox, z: s.oz } };
  const unaware = b.awareness !== 'alerted';
  if (unaware) alert(sim, b);
  else if (b.cfg.shield && !SHIELD_DOWN.has(b.state) && facing(b, from, b.cfg.shield.frontArc)) {
    sim.events.push({ type: 'shurikenBlocked', id: b.id, kind: b.kind, shield: true, at });
    bossPosture(sim, b, S.blockedPosture);
    return;
  } else if (!b.cfg.shield && canBlock(b) && !b.backing && facing(b, from, 160)) {
    sim.events.push({ type: 'shurikenBlocked', id: b.id, kind: b.kind, at });
    if (!bossPosture(sim, b, S.blockedPosture) && b.state !== 'attack') setBossState(b, 'block', 8);
    return;
  }
  const zero = addDamage(b.stats, S.damage);
  const interrupt = b.state === 'aim';
  sim.events.push({ type: 'shurikenHit', id: b.id, kind: b.kind, interrupt, at });
  if (bossPosture(sim, b, S.postureDmg)) return;
  if (zero) { breakBoss(sim, b); return; }
  // caught off guard on the shield side-step: his guard drops for a moment
  if (b.cfg.shield && !SHIELD_DOWN.has(b.state) && b.state !== 'attack') { setBossState(b, 'stagger', Math.round(b.cfg.staggerFrames * 0.6)); return; }
  if (FLINCHABLE.has(b.state) && !b.cfg.noFlinch) setBossState(b, 'hitstun', S.flinchFrames);
}

// Called from the player state machine.
export function performJumpKick(sim, b = sim.boss) {
  const p = sim.player, P = config.player;
  p.jumpKickUntil = -1e9;
  setState(p, 'kick');
  p.vy = P.jumpKick.bounce;
  hitstop(sim, config.combat.hitstop.jumpKick);
  sim.events.push({ type: 'jumpKick', at: midpoint(p, b, 1.8), shake: config.combat.shake.block });
  if (!bossPosture(sim, b, P.jumpKick.postureDmg) && b.state !== 'broken') setBossState(b, 'stagger', b.cfg.staggerFrames);
}

export function performDeathblow(sim, b = sim.boss) {
  setBossState(b, 'deathblown', config.player.deathblow.frames);
  hitstop(sim, config.combat.hitstop.deathblow);
  const trial = sim.mode === 'level' && b.rank === 'boss' && b.deathblows + 1 >= b.cfg.deathblowsToKill; // the master's last: no blood
  sim.events.push({ type: 'deathblow', id: b.id, kind: b.kind, trial, at: midpoint(b, b, 1.3), shake: config.combat.shake.deathblow });
}

// Stealth deathblow (from behind, or plunging from above): costs him one deathblow.
export function performStealthKill(sim, b, aerial) {
  setBossState(b, 'deathblown', Math.round(config.player.deathblow.frames * 0.85));
  b.awareness = 'alerted'; b.meter = 1; // if he survives (two-deathblow enemies) he fights
  hitstop(sim, config.combat.hitstop.deathblow);
  sim.events.push({ type: 'stealthKill', aerial, id: b.id, kind: b.kind, at: midpoint(b, b, 1.3), shake: config.combat.shake.deathblow * 0.7 });
}
