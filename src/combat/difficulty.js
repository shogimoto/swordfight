// Difficulty presets. Normal = the live config objects themselves (tweaks apply instantly).
// Easy = a derived copy rebuilt whenever the tweak panel changes something.
import { config, configMeta } from '../config.js';

const NEUTRAL = { perfectWindowBonus: 0, spamPenaltyMult: 1, bossStartupMult: 1, bossDamageMult: 1, playerPostureTakenMult: 1, bossPostureTakenMult: 1, attackChanceMult: 1, vitalityRegenDelay: 0, vitalityRegenPerSecond: 0 };

export function difficultyMods(difficulty) {
  return difficulty === 'easy' ? config.difficulty.easy : NEUTRAL;
}

let cacheVersion = -1;
const cache = new Map();

export function resolveOpponentCfg(name, difficulty) {
  const base = config[name] || config.boss;
  if (difficulty !== 'easy') return base;
  if (cacheVersion !== configMeta.version) { cache.clear(); cacheVersion = configMeta.version; }
  let c = cache.get(name);
  if (c) return c;
  const m = config.difficulty.easy;
  c = JSON.parse(JSON.stringify(base));
  for (const mv of Object.values(c.moves)) {
    mv.startup = Math.round(mv.startup * m.bossStartupMult);
    if (mv.hold) mv.hold = mv.hold.map((h) => Math.round(h * m.bossStartupMult));
    mv.damage *= m.bossDamageMult;
  }
  c.ai.attackChance *= m.attackChanceMult;
  if (c.bow) c.bow.drawFrames = Math.round(c.bow.drawFrames * m.bossStartupMult); // slower aim (damage: sim.mods)
  cache.set(name, c);
  return c;
}
