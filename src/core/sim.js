// The deterministic 60 Hz simulation. stepSim(sim, input) advances exactly one frame.
// Nothing here touches the DOM, Three.js or wall-clock time, so replays are bit-identical.
//
// Modes:  'duel'  = the dojo arena with one opponent (boss / trainee), as in Milestones 1–2
//         'level' = the whole slice: hillside, compound with guards, courtyard, dojo boss
import { config } from '../config.js';
import { createRng } from './rng.js';
import { createInputBuffer, recordPresses } from './inputBuffer.js';
import { createPlayer, updatePlayer, setState } from '../combat/player.js';
import { createBoss, updateEnemy, startString } from '../ai/boss.js';
import { resolveBossAttack, resolvePlayerAttack, performDeathblow, performJumpKick, performStealthKill } from '../combat/hits.js';
import { collideWorld, collidePits, separate } from '../world/collision.js';
import { buildWorld, worldGround, LEVEL, pathX, areaOf } from '../world/level.js';
import { difficultyMods } from '../combat/difficulty.js';
import { updatePerception, alert } from '../stealth/perception.js';
import { dist2D } from './math.js';
import { updateArrows } from '../combat/arrows.js';
import { updateShuriken } from '../combat/shuriken.js';
import { updateWaves } from '../combat/shockwave.js';

// progress (campaign only): { defeated: [enemy keys], arts: { whirl, cleave }, trialDone } from the save.
// Without it (practice duels, tests) every combat art is available and nothing has been beaten.
export function createSim({ seed = 1234, bossAI = true, player = [0, -4], boss = [0, 3], opponent = 'boss', difficulty = 'normal', mode = 'duel', spawnAt = null, progress = null } = {}) {
  const world = buildWorld(mode);
  const sim = {
    mode,
    frame: 0, // every step
    activeFrame: 0, // steps not frozen by hit-stop (all combat timers use this)
    hitstop: 0,
    rng: createRng(seed),
    buffer: createInputBuffer(),
    bossAI,
    difficulty,
    mods: difficultyMods(difficulty),
    world,
    events: [],
    enemies: [],
    arrows: [], // in flight or stuck (src/combat/arrows.js)
    nextArrowId: 0,
    waves: [], // the Oni's ground-slam shockwaves (src/combat/shockwave.js)
    shuriken: [], // your thrown stars, in flight or stuck (src/combat/shuriken.js)
    checkpoint: spawnAt,
    progress,
    trialDone: !!(progress && progress.trialDone),
    nearShrine: null, // the shrine you could rest at right now (HUD prompt)
    onDeathblow: performDeathblow,
    onJumpKick: performJumpKick,
    onStealthKill: performStealthKill,
  };
  Object.defineProperty(sim, 'wallBroken', { get: () => world.wallBroken, set: (v) => { world.wallBroken = v; }, enumerable: false });

  const A = areaOf(mode);
  if (A) {
    const beaten = new Set((progress && progress.defeated) || []);
    const prefix = mode === 'level' ? 'dojo:' : 'berg:';
    A.enemies.forEach((d, i) => {
      const e = createBoss(d.x, d.z, d.kind, difficulty, {
        id: i, yaw: d.yaw, patrol: d.patrol, dormant: d.dormant, y: d.y,
        perceptive: !d.dormant, awareness: 'unaware',
      });
      e.key = prefix + i; // stable id in the save
      e.rank = d.rank || null;
      if (beaten.has(e.key)) {
        if (d.rank === 'boss' && mode === 'level') { e.state = 'yielded'; e.perceptive = false; } // the master kneels where the trial ended
        else { e.state = 'dead'; e.t = 1e6; } // beaten bosses and mini-bosses stay gone
      }
      sim.enemies.push(e);
    });
    sim.boss = sim.enemies.find((e) => e.rank === 'boss') || null;
    if (mode === 'level' && sim.boss && sim.boss.state === 'yielded') { world.wallBroken = true; sim.trialDone = true; }
    const sh = A.shrines.find((s) => s.id === spawnAt);
    if (sh) sim.player = createPlayer(sh.x, sh.z - 1.2);
    else if (mode === 'level') sim.player = createPlayer(pathX(LEVEL.spawn.z), LEVEL.spawn.z);
    else sim.player = createPlayer(A.spawn.x, A.spawn.z);
    sim.player.yaw = sh ? Math.PI : 0;
  } else {
    sim.boss = createBoss(boss[0], boss[1], opponent, difficulty, { id: 0 });
    sim.enemies.push(sim.boss);
    sim.player = createPlayer(player[0], player[1]);
    sim.player.yaw = 0;
  }
  if (spawnAt && typeof spawnAt === 'object') { // arriving through an area gate
    sim.player.pos.x = sim.player.prev.x = spawnAt.x; sim.player.pos.z = sim.player.prev.z = spawnAt.z;
    sim.player.yaw = spawnAt.yaw || 0;
  }
  if (progress) sim.player.arts = { whirl: !!(progress.arts && progress.arts.whirl), cleave: !!(progress.arts && progress.arts.cleave) };
  for (const b of [sim.player, ...sim.enemies]) b.pos.y = b.prev.y = ground(sim, b);
  sim.player.groundY = sim.player.pos.y;
  return sim;
}

// Ground under a body. Enemies never walk over the mountain's abyss (it is a wall to them).
function ground(sim, body) {
  if (sim.mode === 'berg' && body.kind !== 'player') return 0;
  return worldGround(sim.world, body.pos.x, body.pos.z, body.pos.y);
}

const AIRBORNE = new Set(['air', 'kick']);

export function stepSim(sim, input) {
  // Events emitted outside a step (e.g. forceBossString) are delivered with this step.
  sim.frame++;
  const p = sim.player;
  p.prev = { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw };
  for (const e of sim.enemies) e.prev = { x: e.pos.x, y: e.pos.y, z: e.pos.z, yaw: e.yaw };

  recordPresses(sim.buffer, input, sim.activeFrame);
  if (input.pressed.attack) for (const e of sim.enemies) if (e.awareness === 'alerted' && dist2D(e.pos, p.pos) < 6) e.attackPresses.push(sim.activeFrame);

  if (sim.hitstop > 0) { sim.hitstop--; return drain(sim); }
  sim.activeFrame++;

  p.groundY = ground(sim, p);
  updatePlayer(sim, input);
  for (const e of sim.enemies) {
    updatePerception(sim, e);
    updateEnemy(sim, e);
  }
  for (const e of sim.enemies) if (e.state !== 'dead') resolveBossAttack(sim, e);
  resolvePlayerAttack(sim);
  updateArrows(sim);
  updateWaves(sim);
  updateShuriken(sim);

  // bodies
  for (const e of sim.enemies) {
    if (e.state === 'dead') continue;
    const share = e.state === 'attack' ? 0.85 : 0.6;
    if (Math.abs(p.pos.y - e.pos.y) < 1.2 && p.state !== 'stealthKill') separate(p, config.player.radius, e, e.cfg.radius, share);
    for (const o of sim.enemies) if (o !== e && o.id > e.id && o.state !== 'dead') separate(e, e.cfg.radius, o, o.cfg.radius, 0.5);
  }
  collideWorld(p, config.player.radius, sim.world);
  for (const e of sim.enemies) if (e.state !== 'dead') { collideWorld(e, e.cfg.radius, sim.world); collidePits(e, e.cfg.radius, sim.world); e.pos.y = ground(sim, e); }
  settlePlayer(sim, p);
  regenPlayer(sim, p);
  if (sim.mode === 'level' || sim.mode === 'berg') bossRoomTrigger(sim);
  areaTriggers(sim, input);
  return drain(sim);
}

// Keep the player on the ground, or start a fall when he walks off a ledge.
// Easy mode: after a while without taking damage, your health refills on its own (sim-side, so it
// is deterministic and shows up in replays). Not while dead or being finished off.
function regenPlayer(sim, p) {
  const m = sim.mods;
  const v = p.stats.vitality;
  if (p.lastVit === undefined || v < p.lastVit) p.calmFrames = 0; else p.calmFrames++;
  if (m.vitalityRegenPerSecond > 0 && p.state !== 'dead' && v > 0 && v < p.stats.maxVitality && p.calmFrames >= m.vitalityRegenDelay) {
    p.stats.vitality = Math.min(p.stats.maxVitality, v + m.vitalityRegenPerSecond / 60);
  }
  p.lastVit = p.stats.vitality;
}

function settlePlayer(sim, p) {
  if (sim.mode !== 'level' && sim.mode !== 'berg') return;
  if (AIRBORNE.has(p.state)) {
    p.groundY = ground(sim, p);
    // fell into the abyss
    if (p.pos.y < config.progress.fallDeathY && p.state !== 'dead') {
      setState(p, 'dead'); p.lockOn = false; p.stats.vitality = 0;
      sim.events.push({ type: 'playerDied', fell: true });
    }
    return;
  }
  const g = ground(sim, p);
  p.groundY = g;
  if (g < p.pos.y - 0.35 && p.state !== 'stealthKill' && p.state !== 'dead') {
    setState(p, 'air'); // stepped off the watchtower or a bank
    p.vy = 0;
  } else p.pos.y = g;
}

// Shrines and exits of the campaign areas. Resting itself (refills, enemy reset, saving, the menu)
// is done by the game around the sim: it gets a 'rest' event and rebuilds the sim at that shrine.
function areaTriggers(sim, input) {
  const A = areaOf(sim.mode), p = sim.player, P = config.progress;
  if (!A) return;
  sim.nearShrine = null;
  if (p.state === 'dead') return;
  for (const sh of A.shrines) {
    if (Math.hypot(p.pos.x - sh.x, p.pos.z - (sh.z + 0.2)) > P.restRadius) continue;
    const danger = sim.enemies.some((e) => e.awareness === 'alerted' && e.state !== 'dead' && e.state !== 'yielded' && e.state !== 'dormant' && dist2D(e.pos, p.pos) < P.restSafeRange);
    sim.nearShrine = { id: sh.id, danger };
    if (input.pressed.interact && (p.state === 'free' || p.state === 'guard')) {
      if (danger) sim.events.push({ type: 'restBlocked', id: sh.id });
      else sim.events.push({ type: 'rest', id: sh.id });
    }
    break;
  }
  for (const x of A.exits) {
    if (p.pos.x < x.x0 || p.pos.x > x.x1 || p.pos.z < x.z0 || p.pos.z > x.z1) continue;
    if (x.needs === 'trial' && !sim.trialDone) continue;
    if (!sim.leaving) { sim.leaving = x.to; sim.events.push({ type: 'areaExit', to: x.to }); }
  }
}

function bossRoomTrigger(sim) {
  const p = sim.player;
  // entering the boss's room (the dojo, the temple courtyard) seals the door and wakes the boss
  const b = sim.boss;
  const R = sim.mode === 'level' ? [config.arena.room[0], config.arena.room[1] + 1.2, config.arena.room[2], config.arena.room[3]] : areaOf(sim.mode).bossRoom;
  if (!sim.world.doorSealed && b && b.state === 'dormant' && p.pos.x > R[0] && p.pos.x < R[2] && p.pos.z > R[1] && p.pos.z < R[3]) {
    sim.world.doorSealed = true;
    b.perceptive = false;
    alert(sim, b, false);
    sim.events.push({ type: 'bossStart' });
  }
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
  const p = sim.player;
  const nums = [sim.frame, sim.activeFrame, sim.hitstop, sim.rng.state, sim.world.wallBroken ? 1 : 0, sim.world.doorSealed ? 1 : 0,
    p.pos.x, p.pos.y, p.pos.z, p.yaw, p.t, p.stats.vitality, p.stats.posture, p.guardT, p.combo];
  let str = '';
  for (const a of sim.arrows) nums.push(a.x, a.y, a.z, a.t);
  for (const s of sim.shuriken) nums.push(s.x, s.y, s.z, s.t);
  for (const w of sim.waves) nums.push(w.x, w.z, w.r, w.hit ? 1 : 0);
  nums.push(p.ammo, p.throwT, p.flasks);
  for (const b of sim.enemies) {
    nums.push(b.pos.x, b.pos.z, b.yaw, b.t, b.stats.vitality, b.stats.posture, b.deathblows, b.turtle, b.meter);
    str += b.state + (b.moveName || '') + b.awareness;
  }
  str = nums.map((n) => (typeof n === 'number' ? n.toFixed(6) : String(n))).join(',') + p.state + str;
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
