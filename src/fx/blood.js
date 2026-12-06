// Blood spray for clean hits and deathblows (presentation only; the sim never sees it).
// Droplets are short streaks stretched along their velocity, launched along the slash direction
// with some spread, falling under gravity; those that reach the ground leave a small splat that
// fades. Everything comes from config.fx.blood.
import * as THREE from 'three';
import { config } from '../config.js';

const MAX_DROPS = 500, MAX_SPLATS = 160;

export function createBlood(scene) {
  const dropMat = new THREE.MeshBasicMaterial({ color: 0x7a0606 });
  const dropGeo = new THREE.BoxGeometry(1, 1, 1);
  const drops = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPS);
  drops.frustumCulled = false;
  drops.count = 0;
  scene.add(drops);
  const splatGeo = new THREE.CircleGeometry(1, 10); splatGeo.rotateX(-Math.PI / 2);
  const splatMat = new THREE.MeshBasicMaterial({ color: 0x4a0303, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const splats = new THREE.InstancedMesh(splatGeo, splatMat, MAX_SPLATS);
  splats.frustumCulled = false;
  splats.count = 0;
  scene.add(splats);

  const d = []; // { p, v, life, size, ground }
  const s = []; // { p, r, t }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), z = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();
  let nextSplat = 0;

  return {
    // at: where the blade met the body; slash: direction the blade was travelling (any length);
    // ground: floor height under the target; mult scales the amount (deathblows).
    spray(at, slash, ground, mult = 1) {
      const B = config.fx.blood;
      if (!(B.amount > 0)) return;
      const n = Math.round(B.amount * mult);
      dir.copy(slash);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0.3, 1);
      dir.normalize();
      for (let i = 0; i < n; i++) {
        if (d.length >= MAX_DROPS) d.shift();
        const v = dir.clone();
        v.x += (Math.random() - 0.5) * 2 * B.spread; v.y += (Math.random() - 0.3) * 2 * B.spread; v.z += (Math.random() - 0.5) * 2 * B.spread;
        v.normalize().multiplyScalar(B.speed * (0.35 + Math.random() * 0.9) * (mult > 1 ? 1.15 : 1));
        d.push({ p: new THREE.Vector3(at.x, at.y, at.z), v, life: B.life * (0.6 + Math.random() * 0.6), size: B.size * (0.6 + Math.random() * 0.8), ground });
      }
    },
    update(dt) {
      dt = Math.min(dt, 1 / 30); // a long frame must not teleport the spray to the floor
      const B = config.fx.blood;
      let k = 0;
      for (let i = d.length - 1; i >= 0; i--) {
        const p = d[i];
        p.life -= dt;
        p.v.y -= B.gravity * dt;
        p.p.addScaledVector(p.v, dt);
        if (p.p.y <= p.ground + 0.01 || p.life <= 0) {
          if (p.p.y <= p.ground + 0.2 && B.splatSeconds > 0) {
            const sp = { p: new THREE.Vector3(p.p.x, p.ground + 0.015, p.p.z), r: p.size * (1.4 + Math.random() * 1.8), t: 0 };
            if (s.length < MAX_SPLATS) s.push(sp); else { s[nextSplat] = sp; nextSplat = (nextSplat + 1) % MAX_SPLATS; }
          }
          d.splice(i, 1);
        }
      }
      for (const p of d) {
        const sp = p.v.length();
        q.setFromUnitVectors(z, sp > 1e-4 ? dir.copy(p.v).divideScalar(sp) : z);
        sc.set(p.size, p.size, p.size * (1 + Math.min(4, sp * 0.35))); // streaks stretch with speed
        m.compose(p.p, q, sc);
        drops.setMatrixAt(k++, m);
      }
      drops.count = k;
      drops.instanceMatrix.needsUpdate = true;
      let j = 0;
      for (let i = s.length - 1; i >= 0; i--) {
        const sp = s[i];
        sp.t += dt;
        const fade = 1 - sp.t / Math.max(0.1, B.splatSeconds);
        if (fade <= 0) { s.splice(i, 1); continue; }
        m.compose(sp.p, q.identity(), sc.set(sp.r * Math.min(1, sp.t * 12) * (0.6 + 0.4 * fade), 1, sp.r * Math.min(1, sp.t * 12) * (0.6 + 0.4 * fade)));
        splats.setMatrixAt(j++, m);
      }
      splats.count = j;
      splats.instanceMatrix.needsUpdate = true;
    },
    clear() { d.length = 0; s.length = 0; drops.count = 0; splats.count = 0; },
  };
}
