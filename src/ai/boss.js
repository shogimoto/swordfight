// Boss (phase 1) — a readable state machine.
//
//   idle/approach/strafe --think--> attack(string) --> rest --> idle
//         |  (player hits him)                 \--mikiri/kick--> stagger
//         v                                     \--posture full--> broken --deathblow--> deathblown --> rest (phase+1) / dead
//       block --(streak or spam)--> counter string
//
// Weighted attack choice uses distance plus two behaviour meters:
//   turtle: how much the player has been holding guard near him  -> perilous attacks become likelier
//   spam:   how many attack presses recently                      -> he deflects and counters instantly
import { steerTarget } from './nav.js';
import { config } from '../config.js';
import { DT, DEG, turnToward, yawTo, dist2D } from '../core/math.js';
import { createStats, regenPosture } from '../combat/stats.js';
import { resolveOpponentCfg } from '../combat/difficulty.js';
import { updateCalm } from '../stealth/perception.js';
import { hasBow, updateArcher } from '../combat/arrows.js';

export function createBoss(x = 0, z = 4, opponent = 'boss', difficulty = 'normal', opts = {}) {
  const c = resolveOpponentCfg(opponent, difficulty);
  const yaw = opts.yaw ?? Math.PI;
  const b = {
    id: opts.id ?? 0,
    kind: opponent,
    opponent,
    cfgName: opponent, // becomes e.g. 'boss2' in phase 2
    difficulty,
    pos: { x, y: opts.y || 0, z },
    prev: { x, y: opts.y || 0, z, yaw },
    home: { x, z }, // post (cfg.leash keeps him near it)
    aimPitch: 0,
    yaw,
    state: opts.dormant ? 'dormant' : opts.awareness && opts.awareness !== 'alerted' ? 'patrol' : 'idle',
    t: 0,
    stun: 0,
    stats: createStats(c.maxVitality, c.maxPosture),
    phase: 1,
    deathblows: 0,
    // attack string execution
    stringName: null,
    queue: [],
    branchUsed: false,
    moveName: null,
    hitDone: false,
    // locomotion
    strafeDir: 1,
    plan: 0, // frames left in the current locomotion plan
    // behaviour meters
    turtle: 0,
    attackPresses: [],
    blockStreak: 0,
    lastBlockAt: -1e9,
    forcedBranch: null, // tests: force the mix-up choice
    retaliate: false,
    // stealth (Milestone 3)
    perceptive: !!opts.perceptive, // false = always knows where you are (duels) or dormant
    awareness: opts.awareness || 'alerted', // unaware | suspicious | searching | alerted
    meter: opts.awareness && opts.awareness !== 'alerted' ? 0 : 1,
    unseen: 0,
    lastSeen: { x, z },
    patrol: opts.patrol || [[x, z]],
    patrolIdx: 0,
    wait: 0,
    homeYaw: yaw,
    searchT: 0,
  };
  // Live lookup so tweak-panel edits (and Easy-mode rebuilds) apply immediately.
  Object.defineProperty(b, 'cfg', { get() { return resolveOpponentCfg(b.cfgName, b.difficulty); }, enumerable: false });
  return b;
}

function setState(b, state, stun = 0) {
  b.state = state;
  b.t = 0;
  b.stun = stun;
}

export function currentMove(b) {
  return b.moveName ? b.cfg.moves[b.moveName] : null;
}

export function moveActive(b) {
  const m = currentMove(b);
  return b.state === 'attack' && m && b.t >= m.startup && b.t < m.startup + m.active;
}

export function canBlock(b) {
  if (b.cfg.neverBlocks) return false;
  return b.state === 'idle' || b.state === 'approach' || b.state === 'strafe' || b.state === 'rest' || b.state === 'block';
}

function beginMove(sim, b, name) {
  b.moveName = name;
  b.hitDone = false;
  b.state = 'attack';
  b.t = 0;
  const m = b.cfg.moves[name];
  sim.events.push({ type: 'bossMove', id: b.id, kind: b.kind, move: name, perilous: m.perilous || null, startup: m.startup });
}

export function startString(sim, b, name) {
  const s = b.cfg.strings[name];
  b.stringName = name;
  b.queue = s.moves.slice(1);
  b.branchUsed = false;
  beginMove(sim, b, s.moves[0]);
}

function nextMoveName(sim, b) {
  if (b.queue.length) return b.queue.shift();
  const s = b.cfg.strings[b.stringName];
  if (!b.branchUsed && s.branch) {
    b.branchUsed = true;
    const pick = b.forcedBranch ?? sim.rng.weighted(s.branch);
    if (pick && pick !== 'stop') return pick;
  }
  return null;
}

function think(sim, b) {
  const c = b.cfg, ai = c.ai;
  const p = sim.player;
  const d = dist2D(b.pos, p.pos);
  if (p.state === 'dead') { setState(b, 'idle'); return; }

  if (b.retaliate) {
    b.retaliate = false;
    if (d < c.strings.counter.range[1] && d < 3.4) { startString(sim, b, 'counter'); return; }
  }

  if (d <= ai.midRange + 2.5 && sim.rng.next() < ai.attackChance) {
    const turtling = b.turtle > ai.turtleRatio;
    const options = [];
    for (const [name, s] of Object.entries(c.strings)) {
      if (!s.weight || d < s.range[0] || d > s.range[1]) continue;
      options.push([name, s.weight * (s.perilous && turtling ? ai.turtlePerilousMult : 1)]);
    }
    const pick = sim.rng.weighted(options);
    if (pick) { startString(sim, b, pick); return; }
  }

  if (d > ai.midRange) { setState(b, 'approach'); b.plan = 30; return; }
  if (d > ai.closeRange + 0.6 && sim.rng.next() < 0.5) { setState(b, 'approach'); b.plan = 24; return; }
  setState(b, 'strafe');
  b.strafeDir = sim.rng.next() < 0.5 ? -1 : 1;
  b.plan = sim.rng.int(ai.strafeFrames[0], ai.strafeFrames[1]);
}

function face(b, p, degPerSec) {
  b.yaw = turnToward(b.yaw, yawTo(b.pos.x, b.pos.z, p.pos.x, p.pos.z), degPerSec * DEG * DT);
}

export function updateBoss(sim) { updateEnemy(sim, sim.boss); }

export function updateEnemy(sim, b) {
  const p = sim.player;
  if (b.state === 'dead' || b.state === 'yielded') return; // yielded: the master, trial over
  const c = b.cfg, ai = c.ai;
  const d = dist2D(b.pos, p.pos);

  // behaviour meters
  const nearGuard = (p.state === 'guard' || p.state === 'blockstun') && d < 4.5 ? 1 : 0;
  b.turtle += (nearGuard - b.turtle) / Math.max(1, ai.turtleWindow);
  while (b.attackPresses.length && sim.activeFrame - b.attackPresses[0] > c.spamPunish.windowFrames) b.attackPresses.shift();
  if (sim.activeFrame - b.lastBlockAt > 90) b.blockStreak = 0;

  b.t++;
  b.air = 0;
  b.walking = 0; b.backing = false; // set again below by whatever moves him this frame (drives the walk cycle)
  switch (b.state) {
    case 'dormant':
    case 'patrol':
    case 'investigate':
    case 'search':
      updateCalm(sim, b);
      break;
    case 'aim':
      if (!updateArcher(sim, b)) setState(b, 'idle');
      break;
    case 'idle':
    case 'approach':
    case 'strafe': {
      if (hasBow(b) && updateArcher(sim, b)) break; // out of blade reach: shoots from his post
      if (b.perceptive && b.unseen > 45) {
        // lost sight of you: head for where he last saw you instead of homing in
        const ls = b.lastSeen;
        if (dist2D(b.pos, ls) > 0.6) {
          const to = steerTarget(sim, b, ls.x, ls.z);
          b.yaw = turnToward(b.yaw, yawTo(b.pos.x, b.pos.z, to.x, to.z), c.turnRate * DEG * DT);
          b.pos.x += Math.sin(b.yaw) * c.walkSpeed * DT; b.pos.z += Math.cos(b.yaw) * c.walkSpeed * DT;
          b.walking = c.walkSpeed;
        }
        break;
      }
      // in the level, a wall between you and him: path around it instead of pressing into it
      const to = d > ai.closeRange ? steerTarget(sim, b, p.pos.x, p.pos.z) : p.pos;
      const detour = to !== p.pos && (to.x !== p.pos.x || to.z !== p.pos.z);
      if (detour) {
        b.yaw = turnToward(b.yaw, yawTo(b.pos.x, b.pos.z, to.x, to.z), c.turnRate * DEG * DT);
        b.pos.x += Math.sin(b.yaw) * c.runSpeed * DT; b.pos.z += Math.cos(b.yaw) * c.runSpeed * DT;
        b.walking = c.runSpeed;
        if (b.state === 'strafe') setState(b, 'approach');
        b.plan = Math.max(b.plan, 10);
        break;
      }
      face(b, p, c.turnRate);
      if (b.state === 'approach') {
        const sp = d > ai.midRange ? c.runSpeed : c.walkSpeed;
        if (d > ai.closeRange - 0.3) { b.pos.x += Math.sin(b.yaw) * sp * DT; b.pos.z += Math.cos(b.yaw) * sp * DT; }
      } else if (b.state === 'strafe') {
        const sx = -Math.cos(b.yaw) * b.strafeDir, sz = Math.sin(b.yaw) * b.strafeDir;
        b.pos.x += sx * c.strafeSpeed * DT;
        b.pos.z += sz * c.strafeSpeed * DT;
        if (d < ai.closeRange - 0.8) { const k = c.walkSpeed * (ai.backOff ?? 0.6) * DT; b.pos.x -= Math.sin(b.yaw) * k; b.pos.z -= Math.cos(b.yaw) * k; b.backing = true; }
      }
      b.plan--;
      if (sim.bossAI && (b.state === 'idle' ? b.t % ai.thinkEvery === 0 : b.plan <= 0 || b.t % ai.thinkEvery === 0 && b.t > 20)) {
        if (b.state === 'idle' || b.plan <= 0 || sim.rng.next() < 0.35) think(sim, b);
      }
      break;
    }
    case 'attack': {
      const m = currentMove(b);
      if (b.t <= m.startup) face(b, p, m.track);
      // feint: the wind-up breaks off and the real attack follows at once
      if (m.feint && b.t >= m.startup) {
        const next = nextMoveName(sim, b);
        sim.events.push({ type: 'feint', id: b.id, kind: b.kind });
        if (next) { beginMove(sim, b, next); break; }
        b.moveName = null; setState(b, 'rest', 20); break;
      }
      // a leaping attack: up during the wind-up, down onto you as it lands (presentation height only)
      if (m.hop) { const T = m.startup + m.active; b.air = b.t < T ? m.hop * Math.sin(Math.PI * Math.min(1, b.t / T)) : 0; }
      // a ground slam sends out a shockwave as it lands
      if (m.wave && b.t === m.startup) spawnWave(sim, b, m.wave);
      const lungeFrom = Math.max(0, m.startup - 12);
      if (b.t >= lungeFrom && b.t < m.startup + m.active && d > c.radius + config.player.radius + 0.5) {
        b.pos.x += Math.sin(b.yaw) * m.lunge * DT;
        b.pos.z += Math.cos(b.yaw) * m.lunge * DT;
      }
      const activeEnd = m.startup + m.active;
      if (b.t === activeEnd + m.link) {
        const next = nextMoveName(sim, b);
        if (next) { beginMove(sim, b, next); break; }
        b.queue = null; // string finished: play out full recovery
      }
      if (b.t >= activeEnd + m.recovery) {
        b.moveName = null;
        setState(b, 'rest', sim.rng.int(ai.afterStringRest[0], ai.afterStringRest[1]));
      }
      break;
    }
    case 'rest':
      face(b, p, c.turnRate * 0.6);
      if (b.t >= b.stun) setState(b, 'idle');
      break;
    case 'block':
      face(b, p, c.turnRate);
      if (b.t >= b.stun) setState(b, 'idle');
      break;
    case 'hitstun':
      if (b.t >= b.stun) {
        setState(b, 'idle');
        if (sim.bossAI && sim.rng.next() < ai.afterHitRetaliate) b.retaliate = true;
      }
      break;
    case 'stagger':
      if (b.t >= b.stun) { setState(b, 'idle'); b.retaliate = true; }
      break;
    case 'broken':
      if (b.t >= c.brokenFrames) {
        b.stats.posture = c.maxPosture * c.brokenRecoverPosture;
        if (b.stats.vitality <= 0) b.stats.vitality = 1;
        setState(b, 'idle');
        b.retaliate = true;
      }
      break;
    case 'deathblown':
      if (b.t >= b.stun) {
        b.deathblows++;
        if (b.deathblows >= c.deathblowsToKill) {
          b.moveName = null;
          if (sim.mode === 'level' && b.rank === 'boss' && b.kind === 'boss') {
            // the master's trial: he yields instead of dying, and the way on opens
            setState(b, 'yielded');
            b.perceptive = false; b.awareness = 'unaware'; b.meter = 0;
            sim.trialDone = true;
            sim.events.push({ type: 'trialPassed', id: b.id, key: b.key, rank: b.rank, kind: b.kind });
          } else {
            setState(b, 'dead');
            if (sim.mode !== 'level' && sim.mode !== 'berg') sim.events.push({ type: 'bossDefeated' }); // any duel opponent ends the duel
            else sim.events.push({ type: 'enemyKilled', id: b.id, kind: b.kind, key: b.key, rank: b.rank });
          }
        } else {
          b.phase++;
          const next = b.opponent + b.phase;
          if (config[next]) b.cfgName = next;
          b.stats.maxVitality = b.cfg.maxVitality;
          b.stats.maxPosture = b.cfg.maxPosture;
          b.stats.vitality = b.stats.maxVitality;
          b.stats.posture = 0;
          setState(b, 'rest', 90);
          b.awareness = 'alerted'; b.meter = 1;
          sim.events.push({ type: 'phase', phase: b.phase, id: b.id, kind: b.kind });
          if (b.phase === 2 && b.opponent === 'boss') {
            sim.world.wallBroken = true;
            sim.events.push({ type: 'wallBreak' });
          }
        }
      }
      break;
    case 'throw':
      face(b, p, c.turnRate * 0.5);
      if (b.t >= b.stun) setState(b, 'rest', 30);
      break;
    case 'dead':
      break;
  }

  if (b.state !== 'broken' && b.state !== 'deathblown' && b.state !== 'dead') {
    regenPosture(b.stats, c.postureRegen, canBlock(b));
  }
  if (c.leash) { // stays at his post (the archer never walks off the tower)
    const dx = b.pos.x - b.home.x, dz = b.pos.z - b.home.z, L = Math.hypot(dx, dz);
    if (L > c.leash) { b.pos.x = b.home.x + (dx / L) * c.leash; b.pos.z = b.home.z + (dz / L) * c.leash; }
  }
}

// A ring that spreads along the ground from the slam. Jump over it (src/combat/shockwave.js).
function spawnWave(sim, b, w) {
  const x = b.pos.x + Math.sin(b.yaw) * (w.offset || 0), z = b.pos.z + Math.cos(b.yaw) * (w.offset || 0);
  sim.waves.push({ x, z, r: 0, from: b.id, hit: false, speed: w.speed, maxRadius: w.maxRadius, width: w.width, clearHeight: w.clearHeight, damage: w.damage, postureDmg: w.postureDmg });
  sim.events.push({ type: 'slam', id: b.id, at: { x, y: 0, z }, shake: 0.5 });
}

export function setBossState(b, state, stun = 0) {
  if (state !== 'attack') b.moveName = null;
  setState(b, state, stun);
}
