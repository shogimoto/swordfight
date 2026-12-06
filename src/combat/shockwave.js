// Shockwaves from the Oni's ground slams (pure simulation, deterministic).
// A wave is a ring spreading from the slam at `speed` m/s until `maxRadius`. It hits you once if the
// ring passes under your feet while they are lower than clearHeight above the ground: jump over it.
// Guard and the dodge's invulnerability do not help (it runs along the ground).
import { config } from '../config.js';
import { DT } from '../core/math.js';
import { addDamage, addPosture } from './stats.js';
import { setState } from './player.js';

export function updateWaves(sim) {
  const p = sim.player, C = config.combat;
  for (const w of sim.waves) {
    const r0 = w.r;
    w.r += w.speed * DT;
    if (w.hit || p.state === 'dead') continue;
    const d = Math.hypot(p.pos.x - w.x, p.pos.z - w.z);
    // the ring's band swept this frame: [r0 - width/2, r + width/2]
    if (d < r0 - w.width / 2 || d > w.r + w.width / 2) continue;
    if (p.pos.y - p.groundY > w.clearHeight) { if (!w.cleared) { w.cleared = true; sim.events.push({ type: 'waveCleared' }); } continue; }
    w.hit = true;
    const at = { x: p.pos.x, y: p.pos.y + 0.6, z: p.pos.z };
    const dead = addDamage(p.stats, w.damage * sim.mods.bossDamageMult);
    const broke = addPosture(p.stats, w.postureDmg * sim.mods.playerPostureTakenMult, config.player.postureRegen);
    sim.hitstop = Math.max(sim.hitstop, C.hitstop.hitPlayer);
    sim.events.push({ type: 'playerHit', at, perilous: 'wave', shake: C.shake.hit });
    if (dead) { setState(p, 'dead'); p.lockOn = false; sim.events.push({ type: 'playerDied' }); }
    else if (broke) setState(p, 'guardbroken', config.player.guardBreakStun);
    else { setState(p, 'hitstun', config.player.hitstun); p.pos.y = p.groundY; p.vy = 0; }
  }
  sim.waves = sim.waves.filter((w) => w.r < w.maxRadius);
}
