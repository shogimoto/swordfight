// Posture + vitality shared by every fighter (player, boss, later guards).
import { clamp, lerp, DT } from '../core/math.js';

export function createStats(maxVitality, maxPosture) {
  return { vitality: maxVitality, maxVitality, posture: 0, maxPosture, regenDelay: 0 };
}

export function addPosture(stats, amount, regenCfg) {
  if (amount <= 0) return false;
  stats.posture = Math.min(stats.maxPosture, stats.posture + amount);
  stats.regenDelay = regenCfg.delay;
  return stats.posture >= stats.maxPosture;
}

export function addDamage(stats, amount) {
  stats.vitality = Math.max(0, stats.vitality - amount);
  return stats.vitality <= 0;
}

// Posture regenerates faster at higher vitality (Sekiro rule) and while guarding.
export function regenPosture(stats, regenCfg, guarding) {
  if (stats.regenDelay > 0) { stats.regenDelay--; return; }
  const vit = clamp(stats.vitality / stats.maxVitality, 0, 1);
  let rate = regenCfg.perSecond * lerp(regenCfg.lowVitalityMult, 1, vit);
  if (guarding) rate *= regenCfg.guardMult;
  stats.posture = Math.max(0, stats.posture - rate * DT);
}
