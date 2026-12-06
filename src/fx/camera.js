// Third-person orbit camera + lock-on camera. Avoids pillars by pulling in along the view ray.
// Render-side only: its yaw is fed back into the input frame for camera-relative movement.
import * as THREE from 'three';
import { config } from '../config.js';
import { clamp, lerp, wrapAngle, turnToward } from '../core/math.js';
import { rayFree } from '../world/collision.js';
import { terrainHeight } from '../world/level.js';

export function createCameraRig(camera) {
  const rig = { yaw: 0, pitch: 0.22, dist: config.camera.distance, shake: 0, target: new THREE.Vector3(), pos: new THREE.Vector3() };
  const tmp = new THREE.Vector3();

  rig.addShake = (s) => { rig.shake = Math.min(0.6, rig.shake + s); };

  rig.update = (dt, look, playerPos, bossPos, lockOn, world) => {
    const C = config.camera;
    if (lockOn) {
      const want = Math.atan2(bossPos.x - playerPos.x, bossPos.z - playerPos.z);
      rig.yaw = turnToward(rig.yaw, want, Math.max(Math.abs(wrapAngle(want - rig.yaw)) * 8 * dt, 0));
      const d = Math.hypot(bossPos.x - playerPos.x, bossPos.z - playerPos.z);
      const wantPitch = clamp(0.2 - d * 0.008, 0.06, 0.25);
      rig.pitch = lerp(rig.pitch, wantPitch, 1 - Math.exp(-4 * dt));
      rig.yaw = wrapAngle(rig.yaw + look.yaw * 0.15);
    } else {
      rig.yaw = wrapAngle(rig.yaw + look.yaw);
      rig.pitch = clamp(rig.pitch + look.pitch, -0.5, 1.1);
    }
    const dist = lockOn ? C.lockDistance : C.distance;
    const height = lockOn ? C.lockHeight : C.height;
    // look-at target: player's shoulders; when locked, nudged toward the boss to frame both.
    const tgt = tmp.set(playerPos.x, playerPos.y * 0.6 + 1.5, playerPos.z);
    if (lockOn) tgt.lerp(new THREE.Vector3(bossPos.x, bossPos.y + 1.4, bossPos.z), 0.3);
    // over-the-shoulder offset so the player never hides the opponent
    tgt.x += -Math.cos(rig.yaw) * C.shoulder;
    tgt.z += Math.sin(rig.yaw) * C.shoulder;
    rig.target.lerp(tgt, 1 - Math.exp(-C.followLerp * dt));

    const fx = Math.sin(rig.yaw), fz = Math.cos(rig.yaw);
    const cp = Math.cos(rig.pitch), sp = Math.sin(rig.pitch);
    // direction from target back to camera
    const back = { x: -fx * cp, y: sp, z: -fz * cp };
    const origin = { x: rig.target.x, z: rig.target.z };
    // pull in before walls / pillars (march along the horizontal part of the view ray)
    const hl = Math.max(1e-4, Math.hypot(back.x, back.z));
    const free = rayFree(world, origin, { x: back.x / hl, z: back.z / hl }, dist * hl, 0.3) / hl;
    const want = Math.max(0.9, Math.min(dist, free));
    rig.dist = want < rig.dist ? want : lerp(rig.dist, want, 1 - Math.exp(-3 * dt));
    rig.pos.set(rig.target.x + back.x * rig.dist, rig.target.y + back.y * rig.dist + (height - 1.45) * 0.4, rig.target.z + back.z * rig.dist);
    const gy = terrainHeight(rig.pos.x, rig.pos.z) + 0.4;
    if (rig.pos.y < gy) rig.pos.y = gy;
    const R = config.arena.room;
    if (rig.pos.x > R[0] && rig.pos.x < R[2] && rig.pos.z > R[1] && rig.pos.z < R[3]) rig.pos.y = Math.min(rig.pos.y, config.arena.ceiling - 0.35);

    camera.position.copy(rig.pos);
    camera.lookAt(rig.target);
    if (rig.shake > 0.001) {
      const s = rig.shake * rig.shake;
      camera.position.x += (Math.random() * 2 - 1) * s;
      camera.position.y += (Math.random() * 2 - 1) * s;
      camera.rotation.z += (Math.random() * 2 - 1) * s * 0.2;
      rig.shake *= Math.exp(-9 * dt);
    }
  };
  return rig;
}
