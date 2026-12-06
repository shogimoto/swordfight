// Procedural spark / blood particles + a flash light for deflects.
import * as THREE from 'three';

const MAX = 400;

export function createSparks(scene) {
  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  const vel = new Float32Array(MAX * 3);
  const life = new Float32Array(MAX);
  const drag = new Float32Array(MAX);
  const grav = new Float32Array(MAX);
  const base = new Float32Array(MAX * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.08, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  const light = new THREE.PointLight(0xffd9a0, 0, 9, 2);
  scene.add(light);
  let next = 0, flash = 0;

  function emit(at, n, { speed = 6, color = [1, 0.8, 0.4], up = 1.5, g = 9, life: L = 0.5, dragK = 2.5 } = {}) {
    for (let i = 0; i < n; i++) {
      const k = next; next = (next + 1) % MAX;
      pos[k * 3] = at.x; pos[k * 3 + 1] = at.y; pos[k * 3 + 2] = at.z;
      const th = Math.random() * Math.PI * 2, ph = Math.random() * 2 - 1;
      const s = speed * (0.3 + Math.random() * 0.9);
      vel[k * 3] = Math.cos(th) * Math.sqrt(1 - ph * ph) * s;
      vel[k * 3 + 1] = ph * s * 0.6 + up;
      vel[k * 3 + 2] = Math.sin(th) * Math.sqrt(1 - ph * ph) * s;
      life[k] = L * (0.5 + Math.random() * 0.7);
      drag[k] = dragK; grav[k] = g;
      base[k * 3] = color[0]; base[k * 3 + 1] = color[1]; base[k * 3 + 2] = color[2];
    }
  }

  return {
    burst(kind, at) {
      if (kind === 'perfect') { emit(at, 70, { speed: 9, color: [1, 0.95, 0.75], life: 0.55 }); flash = 1; light.color.set(0xfff0c8); light.position.set(at.x, at.y, at.z); }
      else if (kind === 'block') { emit(at, 22, { speed: 5, color: [1, 0.55, 0.2], life: 0.35 }); flash = Math.max(flash, 0.35); light.color.set(0xffa050); light.position.set(at.x, at.y, at.z); }
      else if (kind === 'hit') emit(at, 30, { speed: 4, color: [0.55, 0.03, 0.03], up: 1, g: 12, life: 0.6, dragK: 1.5 });
      else if (kind === 'death') { emit(at, 120, { speed: 6, color: [0.7, 0.02, 0.02], up: 2.5, g: 10, life: 1.1, dragK: 1.2 }); }
      else if (kind === 'paper') emit(at, 40, { speed: 2.5, color: [0.85, 0.82, 0.72], up: 0.8, g: 2.5, life: 1.4, dragK: 2.5 });
      else if (kind === 'dust') emit(at, 16, { speed: 2, color: [0.25, 0.23, 0.2], up: 0.6, g: 1, life: 0.6, dragK: 3 });
    },
    update(dt) {
      for (let k = 0; k < MAX; k++) {
        if (life[k] <= 0) { col[k * 3] = col[k * 3 + 1] = col[k * 3 + 2] = 0; continue; }
        life[k] -= dt;
        const d = Math.exp(-drag[k] * dt);
        vel[k * 3] *= d; vel[k * 3 + 1] = vel[k * 3 + 1] * d - grav[k] * dt; vel[k * 3 + 2] *= d;
        pos[k * 3] += vel[k * 3] * dt; pos[k * 3 + 1] += vel[k * 3 + 1] * dt; pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
        if (pos[k * 3 + 1] < 0.01) { pos[k * 3 + 1] = 0.01; vel[k * 3 + 1] *= -0.3; }
        const a = Math.min(1, life[k] * 3);
        col[k * 3] = base[k * 3] * a; col[k * 3 + 1] = base[k * 3 + 1] * a; col[k * 3 + 2] = base[k * 3 + 2] * a;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      flash = Math.max(0, flash - dt * 6);
      light.intensity = flash * 30;
    },
  };
}
