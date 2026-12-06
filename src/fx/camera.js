// Third-person orbit camera + lock-on camera. Avoids pillars by pulling in along the view ray.
// Render-side only: its yaw is fed back into the input frame for camera-relative movement.
import * as THREE from 'three';
import { config } from '../config.js';
import { clamp, lerp, wrapAngle, turnToward } from '../core/math.js';
import { rayFree, pointFree, activeBox } from '../world/collision.js';
import { terrainHeight } from '../world/level.js';

// Camera occluders: world-space boxes of solid static scenery (walls with their tiled caps, roofs
// and eaves, the watchtower deck and roof, buildings, rocks). Collected from the meshes before they
// are merged. The camera never sits inside or behind one of them: it lowers under roofs and eaves
// first, and pulls in toward you when that is not enough.
// One set per area (the areas share coordinates): occluderSet() picks the set that is filled and used.
const occluderSets = { dojo: [] };
let occluders = occluderSets.dojo;
export function occluderSet(name) { occluders = occluderSets[name] ||= []; }
export function addCameraOccluders(root, exclude = new Set()) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(), size = new THREE.Vector3();
  const visit = (o) => {
    if (exclude.has(o) || o.userData.dynamic) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.visible && o.geometry && o.geometry.type !== 'PlaneGeometry'
      && !Array.isArray(o.material) && !o.material.transparent && !o.material.isMeshBasicMaterial) {
      box.setFromObject(o); box.getSize(size);
      // thin poles, posts and trunks never block (they would only make the camera jump)
      if (Math.max(size.x, size.z) >= 0.6 && size.y >= 0.05) occluders.push(box.clone().expandByScalar(0.25)); // 0.25: near-plane margin
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
}
export function clearCameraOccluders(name) { (name ? occluderSets[name] || [] : occluders).length = 0; }
export function cameraOccluderCount() { return occluders.length; }
const ray = new THREE.Ray(), hitP = new THREE.Vector3();
// Free distance from `from` along unit `dir` (up to len) before the first occluder.
function occludedAt(from, dir, len) {
  ray.origin.copy(from); ray.direction.copy(dir);
  let best = len;
  for (const b of occluders) {
    if (b.containsPoint(from)) continue;
    if (ray.intersectBox(b, hitP)) { const t = hitP.distanceTo(from); if (t < best) best = t; }
  }
  return best;
}

export function createCameraRig(camera) {
  const rig = { yaw: 0, pitch: 0.22, dist: config.camera.distance, shake: 0, target: new THREE.Vector3(), pos: new THREE.Vector3() };
  const tmp = new THREE.Vector3(), dirV = new THREE.Vector3();
  let pitchDrop = 0; // how far the view is currently lowered to clear a roof / eave

  rig.addShake = (s) => { rig.shake = Math.min(0.6, rig.shake + s); };

  rig.update = (dt, look, playerPos, bossPos, lockOn, world, groundY = 0) => {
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
    // (jumps only move it 60%, so the view doesn't bob; standing on the tower it rises fully)
    const tgt = tmp.set(playerPos.x, groundY + (playerPos.y - groundY) * 0.6 + 1.5, playerPos.z);
    if (lockOn) tgt.lerp(new THREE.Vector3(bossPos.x, bossPos.y + 1.4, bossPos.z), 0.3);
    // over-the-shoulder offset so the player never hides the opponent
    // (shortened when a wall is right beside you, so the look-at point never sits inside it)
    const sx = -Math.cos(rig.yaw), sz = Math.sin(rig.yaw);
    const sh = Math.max(0, Math.min(C.shoulder, rayFree(world, playerPos, { x: sx, z: sz }, C.shoulder + 0.4, 0.3) - 0.4));
    tgt.x += sx * sh;
    tgt.z += sz * sh;
    rig.target.lerp(tgt, 1 - Math.exp(-C.followLerp * dt));

    const fx = Math.sin(rig.yaw), fz = Math.cos(rig.yaw);
    const lift = (height - 1.45) * 0.4;
    const origin = { x: rig.target.x, z: rig.target.z };
    // Free distance behind you at a given view pitch: walls / pillars (2D, as before) and the
    // scenery boxes in 3D (roofs, eaves, the tower roof above you).
    const freeAt = (pitch) => {
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const hl = Math.max(1e-4, cp);
      let f = rayFree(world, origin, { x: -fx, z: -fz }, dist * hl, 0.4) / hl;
      if (occluders.length) {
        dirV.set(-fx * cp, sp + lift / dist, -fz * cp).normalize();
        f = Math.min(f, Math.max(0, occludedAt(rig.target, dirV, dist + 0.4) - 0.35));
      }
      return f;
    };
    // Under a roof or an eave: lower the view (up to 0.6 rad, not below level) until it clears;
    // if no pitch clears, take the one with the most room and pull in.
    let bestDrop = 0, bestFree = freeAt(rig.pitch);
    if (bestFree < dist * 0.85) {
      for (let drop = 0.15; drop <= 0.61; drop += 0.15) {
        const ptc = Math.max(-0.05, rig.pitch - drop);
        const f = freeAt(ptc);
        if (f > bestFree + 0.2) { bestFree = f; bestDrop = rig.pitch - ptc; }
        if (f >= dist * 0.85 || ptc <= -0.05) break;
      }
    }
    pitchDrop = lerp(pitchDrop, bestDrop, 1 - Math.exp(-(bestDrop > pitchDrop ? 12 : 3) * dt));
    const pitch = rig.pitch - pitchDrop;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    // direction from target back to camera
    const back = { x: -fx * cp, y: sp, z: -fz * cp };
    const free = freeAt(pitch);
    const want = Math.max(0.5, Math.min(dist, free));
    rig.dist = want < rig.dist ? want : lerp(rig.dist, want, 1 - Math.exp(-3 * dt));
    rig.pos.set(rig.target.x + back.x * rig.dist, rig.target.y + back.y * rig.dist + lift * (rig.dist / dist), rig.target.z + back.z * rig.dist);
    // keep YOU in view too (the look-at point sits off your shoulder, so a post can hide you while
    // the view ray itself is clear): slide in along the view ray until the line to you is free
    for (let i = 0; i < 6; i++) {
      const vx = rig.pos.x - playerPos.x, vz = rig.pos.z - playerPos.z, L = Math.hypot(vx, vz);
      if (L < 0.8 || rayFree(world, playerPos, { x: vx / L, z: vz / L }, L, 0.15) >= L - 0.05) break;
      rig.dist = Math.max(0.3, rig.dist * 0.8);
      rig.pos.set(rig.target.x + back.x * rig.dist, rig.target.y + back.y * rig.dist + lift * (rig.dist / dist), rig.target.z + back.z * rig.dist);
    }
    // Near-plane margin: the camera itself keeps 0.35 m off any wall (a view ray grazing a wall
    // can still leave the lens touching it). Slide in until it does.
    for (let i = 0; i < 12 && rig.dist > 0.3 && !pointFree(world, rig.pos.x, rig.pos.z, 0.35); i++) {
      rig.dist = Math.max(0.3, rig.dist * 0.85);
      rig.pos.set(rig.target.x + back.x * rig.dist, rig.target.y + back.y * rig.dist + lift * (rig.dist / dist), rig.target.z + back.z * rig.dist);
    }
    // Still touching a wall (you stand right against it and it is behind you): push the lens out
    // of the wall along the shortest way, back into open space.
    const M = 0.3;
    for (const b of world.boxes) {
      if (!activeBox(world, b) || b.tag === 'stream') continue;
      if (rig.pos.x <= b.x0 - M || rig.pos.x >= b.x1 + M || rig.pos.z <= b.z0 - M || rig.pos.z >= b.z1 + M) continue;
      const pushes = [[b.x0 - M - rig.pos.x, 0], [b.x1 + M - rig.pos.x, 0], [0, b.z0 - M - rig.pos.z], [0, b.z1 + M - rig.pos.z]];
      pushes.sort((u, v) => Math.hypot(u[0], u[1]) - Math.hypot(v[0], v[1]));
      rig.pos.x += pushes[0][0]; rig.pos.z += pushes[0][1];
    }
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
