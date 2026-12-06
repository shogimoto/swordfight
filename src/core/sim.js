// The deterministic 60 Hz simulation. stepSim(sim, input) advances exactly one frame.
// Nothing here touches the DOM, Three.js or wall-clock time, so replays are bit-identical.
import { config } from '../config.js';
import { createRng } from './rng.js';
import { createInputBuffer, recordPresses } from './inputBuffer.js';
import { createPlayer, updatePlayer } from '../combat/player.js';
import { createBoss, updateBoss, startString } from '../ai/boss.js';
import { resolveBossAttack, resolvePlayerAttack, performDeathblow, performJumpKick } from '../combat/hits.js';
import { collideWorld, separate } from '../world/collision.js';
import { difficultyMods } from '../combat/difficulty.js';

export function createSim({ seed = 1234, bossAI = true, player = [0, -4], boss = [0, 3], opponent = 'boss', difficulty = 'normal' } = {}) {
  const sim = {
    frame: 0, // every step
    activeFrame: 0, // steps not frozen by hit-stop (all combat timers use this)
    hitstop: 0,
    rng: createRng(seed),
    buffer: createInputBuffer(),
    bossAI,
    difficulty,
    mods: difficultyMods(difficulty),
    wallBroken: false,
    events: [],
    player: createPlayer(player[0], player[1]),
    boss: createBoss(boss[0], boss[1], opponent, difficulty),
    onDeathblow: performDeathblow,
    onJumpKick: performJumpKick,
  };
  sim.player.yaw = 0;
  return sim;
}

export function stepSim(sim, input) {
  // Events emitted outside a step (e.g. forceBossString) are delivered with this step.
  sim.frame++;
  const p = sim.player, b = sim.boss;
  p.prev = { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw };
  b.prev = { x: b.pos.x, y: b.pos.y, z: b.pos.z, yaw: b.yaw };

  recordPresses(sim.buffer, input, sim.activeFrame);
  if (input.pressed.attack) b.attackPresses.push(sim.activeFrame);

  if (sim.hitstop > 0) { sim.hitstop--; return drain(sim); }
  sim.activeFrame++;

  updatePlayer(sim, input);
  updateBoss(sim);
  resolveBossAttack(sim);
  resolvePlayerAttack(sim);

  const shareP = b.state === 'attack' ? 0.85 : 0.6;
  if (p.pos.y < 1.2) separate(p, config.player.radius, b, b.cfg.radius, shareP);
  collideWorld(p, config.player.radius, sim.wallBroken);
  collideWorld(b, b.cfg.radius, sim.wallBroken);
  return drain(sim);
}

function drain(sim) {
  const out = sim.events;
  sim.events = [];
  return out;
}

export function forceBossString(sim, name, branch = null) {
  sim.boss.forcedBranch = branch;
  startString(sim, sim.boss, name);
}

// Stable digest of the whole simulation state, for determinism tests.
export function hashSim(sim) {
  const p = sim.player, b = sim.boss;
  const nums = [sim.frame, sim.activeFrame, sim.hitstop, sim.rng.state,
    p.pos.x, p.pos.y, p.pos.z, p.yaw, p.t, p.stats.vitality, p.stats.posture, p.guardT, p.combo,
    b.pos.x, b.pos.z, b.yaw, b.t, b.stats.vitality, b.stats.posture, b.deathblows, b.turtle, sim.wallBroken ? 1 : 0];
  const str = nums.map((n) => (typeof n === 'number' ? n.toFixed(6) : String(n))).join(',') + p.state + b.state + (b.moveName || '');
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
