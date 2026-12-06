// Stealth: what an enemy perceives and what he does while he is not fighting you.
//
//   unaware --sees/hears you--> suspicious (investigates) --meter full--> alerted (duel AI)
//      ^                              |  meter drains                        | can't see you for loseTrackFrames
//      +------------- patrol <--------+---------- search (last known spot) <-+
//
// The awareness meter fills faster the closer and more exposed you are; crouching and tall
// grass slow it, walls block it. Pure simulation: deterministic, no rendering.
import { config } from '../config.js';
import { DT, DEG, turnToward, yawTo, dist2D, wrapAngle } from '../core/math.js';
import { lineOfSight } from '../world/collision.js';
import { inGrass } from '../world/level.js';
import { steerTarget } from '../ai/nav.js';

function setState(e, state, stun = 0) { e.state = state; e.t = 0; e.stun = stun; e.moveName = null; }

export function isHidden(sim) {
  const p = sim.player;
  return p.crouch && inGrass(sim.world, p.pos.x, p.pos.z);
}

// 0 = can't see you; otherwise how strongly (scales the meter fill).
export function visibility(sim, e) {
  const S = config.stealth, p = sim.player;
  if (p.state === 'dead') return 0;
  const d = dist2D(e.pos, p.pos);
  const crouch = p.crouch || p.state === 'stealthKill';
  const grass = inGrass(sim.world, p.pos.x, p.pos.z);
  if (d <= S.closeSense) return 1;
  if (crouch && grass && d > S.grassHideRange) return 0;
  const alerted = e.awareness === 'alerted';
  const range = (alerted ? e.cfg.alertedSightRange || S.alertedSightRange : e.cfg.sightRange || S.sightRange) * (crouch ? S.crouchRangeMult : 1);
  if (d > range) return 0;
  const ang = Math.abs(wrapAngle(yawTo(e.pos.x, e.pos.z, p.pos.x, p.pos.z) - e.yaw));
  if (ang > (S.sightAngle * DEG) / 2 && !alerted) return 0;
  if (!lineOfSight(sim.world, e.pos, p.pos)) return 0;
  let f = 0.25 + 0.75 * (1 - d / range);
  if (crouch) f *= S.crouchMult;
  if (grass && !crouch) f *= S.grassStandingMult;
  return f;
}

export function alert(sim, e, shout = true) {
  if (e.state === 'dead' || e.awareness === 'alerted') return;
  const p = sim.player;
  e.awareness = 'alerted';
  e.meter = 1;
  e.unseen = 0;
  e.lastSeen = { x: p.pos.x, z: p.pos.z };
  if (e.state === 'patrol' || e.state === 'investigate' || e.state === 'search' || e.state === 'dormant') setState(e, 'idle');
  sim.events.push({ type: 'alerted', id: e.id, kind: e.kind, at: { x: e.pos.x, y: e.pos.y + 2.4, z: e.pos.z } });
  const bark = e.cfg.barkRadius; // a dog always barks, and much farther than a guard shouts
  if (bark) sim.events.push({ type: 'bark', id: e.id, at: { x: e.pos.x, y: e.pos.y + 0.7, z: e.pos.z } });
  if (!shout && !bark) return;
  for (const o of sim.enemies) {
    if (o === e || !o.perceptive || o.state === 'dead' || o.awareness === 'alerted') continue;
    if (dist2D(o.pos, e.pos) <= (bark || config.stealth.shoutRadius)) alert(sim, o, false);
  }
}

export function updatePerception(sim, e) {
  if (!e.perceptive || e.state === 'dead' || e.state === 'deathblown') return;
  const S = config.stealth, p = sim.player;
  const v = visibility(sim, e);
  if (e.awareness === 'alerted') {
    if (v > 0) { e.lastSeen = { x: p.pos.x, z: p.pos.z }; e.unseen = 0; } else e.unseen++;
    if (e.unseen > S.loseTrackFrames && canDisengage(e)) {
      e.awareness = 'searching';
      e.meter = 0.6;
      e.searchT = 0;
      setState(e, 'search');
      sim.events.push({ type: 'lostTrack', id: e.id });
    }
    return;
  }
  const d = dist2D(e.pos, p.pos);
  let fill = v * S.fillPerSecond * DT;
  const moving = p.moveAmount > 0.5 && !p.crouch && p.pos.y - p.groundY < 0.1;
  if (moving && d < S.hearRange && p.state !== 'dead') fill += S.hearPerSecond * DT;
  if (fill > 0) { e.meter += fill; e.lastSeen = { x: p.pos.x, z: p.pos.z }; }
  else e.meter -= S.drainPerSecond * DT;
  e.meter = Math.max(0, e.meter);
  if (e.meter >= 1) { alert(sim, e); return; }
  if (e.meter >= S.suspiciousAt && e.awareness === 'unaware') {
    e.awareness = 'suspicious';
    setState(e, 'investigate');
    sim.events.push({ type: 'suspicious', id: e.id });
  }
  if (e.meter <= 0 && e.awareness !== 'unaware') {
    e.awareness = 'unaware';
    setState(e, 'patrol');
  }
}

function canDisengage(e) {
  return e.state === 'idle' || e.state === 'approach' || e.state === 'strafe' || e.state === 'rest';
}

function walkTo(sim, e, x, z, speed, turnDeg = 240) {
  const d = Math.hypot(x - e.pos.x, z - e.pos.z);
  if (d < 0.25) return true;
  const to = steerTarget(sim, e, x, z); // around walls when the straight line is blocked
  e.yaw = turnToward(e.yaw, yawTo(e.pos.x, e.pos.z, to.x, to.z), turnDeg * DEG * DT);
  const sp = Math.min(speed * DT, Math.hypot(to.x - e.pos.x, to.z - e.pos.z) || d);
  e.pos.x += Math.sin(e.yaw) * sp;
  e.pos.z += Math.cos(e.yaw) * sp;
  e.walking = speed;
  return false;
}

// Movement while not alerted.
export function updateCalm(sim, e) {
  const c = e.cfg;
  const speed = c.patrolSpeed || 1.2;
  e.walking = 0;
  switch (e.state) {
    case 'dormant':
      break;
    case 'patrol': {
      const wp = e.patrol[e.patrolIdx % e.patrol.length];
      if (e.wait > 0) {
        e.wait--;
        if (e.patrol.length === 1) e.yaw = turnToward(e.yaw, e.homeYaw, 90 * DEG * DT);
        else e.yaw += Math.sin(e.t * 0.04) * 0.008; // glance around
        break;
      }
      if (walkTo(sim, e, wp[0], wp[1], speed)) {
        e.wait = e.patrol.length === 1 ? 1e9 : 90;
        e.patrolIdx++;
      }
      break;
    }
    case 'investigate': {
      const ls = e.lastSeen;
      e.yaw = turnToward(e.yaw, yawTo(e.pos.x, e.pos.z, ls.x, ls.z), 200 * DEG * DT);
      if (dist2D(e.pos, ls) > 2 && e.t > 30) walkTo(sim, e, ls.x, ls.z, speed * 0.7);
      break;
    }
    case 'search': {
      e.searchT++;
      const ls = e.lastSeen;
      if (dist2D(e.pos, ls) > 1 && e.searchT < 240) walkTo(sim, e, ls.x, ls.z, speed * 1.3);
      else e.yaw += Math.sin(e.searchT * 0.03) * 0.02;
      if (e.searchT > config.stealth.searchFrames) e.meter = Math.min(e.meter, 0.05);
      break;
    }
  }
}
