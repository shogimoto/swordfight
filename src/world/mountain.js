// The mountain path (placeholder for milestone 6): a narrow snowy path between cliffs, a shrine, a
// rockfall that closes the way for now. Built when you enter the area and disposed when you leave.
// Also the gate between areas (makeAreaGate), used at both ends.
import * as THREE from 'three';
import { BERG } from './level.js';
import { makeShrine } from './shrine.js';
import { addCameraOccluders, occluderSet, clearCameraOccluders } from '../fx/camera.js';

function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }

// A dark wooden gate with two lanterns. setOpen(true) lights it (the way is open).
export function makeAreaGate(parent, x, z, rotY = 0, width = 3.2) {
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = rotY;
  parent.add(g);
  const wood = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.8 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.7 });
  const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.28, 3.0, 0.28), wood, s * width / 2, 1.5, 0);
  add(new THREE.BoxGeometry(width + 1.2, 0.25, 0.9), roof, 0, 3.1, 0);
  add(new THREE.BoxGeometry(width + 0.4, 0.18, 0.3), wood, 0, 2.6, 0);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x3a3028 });
  const lanterns = [-1, 1].map((s) => add(new THREE.BoxGeometry(0.3, 0.45, 0.3), glowMat, s * (width / 2 + 0.45), 1.3, 0.1));
  const light = new THREE.PointLight(0xffb060, 0, 8, 1.6);
  light.position.set(0, 2.0, 0.6); g.add(light);
  // the passage itself: dark until open, then a faint warm haze
  const veilMat = new THREE.MeshBasicMaterial({ color: 0x0c0d12, transparent: true, opacity: 0.85, depthWrite: false });
  const veil = add(new THREE.PlaneGeometry(width, 2.5), veilMat, 0, 1.25, -0.05);
  veil.castShadow = false;
  return {
    group: g,
    setOpen(on) {
      glowMat.color.set(on ? 0xffd08a : 0x3a3028);
      light.intensity = on ? 5 : 0;
      veilMat.color.set(on ? 0xffe2b0 : 0x0c0d12);
      veilMat.opacity = on ? 0.25 : 0.85;
    },
  };
}

export function buildMountain(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const r = rng(7);
  const snow = new THREE.MeshStandardMaterial({ color: 0xdfe6f0, roughness: 1 });
  const path = new THREE.MeshStandardMaterial({ color: 0x8c8880, roughness: 1 });
  const rock = new THREE.MeshStandardMaterial({ color: 0x5d5c5a, roughness: 0.95, flatShading: true });
  const pine = new THREE.MeshStandardMaterial({ color: 0x2a3d34, roughness: 0.9, flatShading: true });
  const [x0, z0, x1, z1] = BERG.bounds;

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 160), snow);
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.01, 30); ground.receiveShadow = true; root.add(ground);
  const trail = new THREE.Mesh(new THREE.PlaneGeometry(3.2, z1 - z0 + 4), path);
  trail.rotation.x = -Math.PI / 2; trail.position.set(0, 0.005, (z0 + z1) / 2); trail.receiveShadow = true; root.add(trail);

  // cliffs on both sides: stacked boulders rising away from the path, snow on top
  const solid = new THREE.Group(); root.add(solid);
  for (const side of [-1, 1]) {
    for (let z = z0 - 4; z < z1 + 6; z += 3.2) {
      const h = 4 + r() * 5, w = 3 + r() * 2;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(w, 0), rock);
      m.position.set(side * (Math.abs(side > 0 ? x1 : x0) + w * 0.55 + r() * 0.6), h * 0.35, z + r());
      m.scale.set(0.8, h / w, 1.1); m.rotation.y = r() * 6;
      m.castShadow = m.receiveShadow = true; solid.add(m);
      const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(w * 0.75, 0), snow);
      cap.position.copy(m.position); cap.position.y += h * 0.55; cap.scale.set(0.85, 0.35, 1.0); cap.rotation.y = m.rotation.y;
      cap.castShadow = true; solid.add(cap);
    }
  }
  // rockfall closing the path (the rest comes in milestone 6)
  for (let i = 0; i < 7; i++) {
    const w = 1.2 + r() * 1.4;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(w, 0), rock);
    m.position.set(x0 + 0.6 + i * ((x1 - x0) / 6.5), w * 0.5 + r() * 0.8, z1 + 0.6 + r());
    m.rotation.set(r() * 3, r() * 3, 0); m.castShadow = m.receiveShadow = true; solid.add(m);
  }
  for (const [x, z, rr] of BERG.rocks) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 0), rock);
    m.position.set(x, rr * 0.4, z); m.scale.y = 0.75; m.castShadow = m.receiveShadow = true; solid.add(m);
  }
  // pines on the slopes beyond the cliffs
  for (let i = 0; i < 60; i++) {
    const side = i % 2 ? 1 : -1, z = -10 + r() * 80, x = side * (11 + r() * 22), s = 0.8 + r() * 0.9;
    const m = new THREE.Mesh(new THREE.ConeGeometry(1.4 * s, 5 * s, 6), pine);
    m.position.set(x, 2.5 * s + 1.5 + r() * 2, z); m.castShadow = true; root.add(m);
  }
  const shrines = BERG.shrines.map((sh) => makeShrine(root, sh, 0));
  const gate = makeAreaGate(root, 0, -2.4, 0);
  gate.setOpen(true);
  // a tablet by the rockfall
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.25), rock);
  tablet.position.set(-2.4, 0.65, z1 - 2.2); tablet.rotation.y = 0.4; tablet.castShadow = true; root.add(tablet);

  // falling snow
  const N = 600, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = (r() - 0.5) * 40; pos[i * 3 + 1] = r() * 14; pos[i * 3 + 2] = (r() - 0.5) * 40; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const flakes = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.85, depthWrite: false }));
  flakes.frustumCulled = false; root.add(flakes);

  occluderSet('berg');
  addCameraOccluders(solid);
  const oldFog = scene.fog, oldBg = scene.background;
  scene.fog = new THREE.Fog(0x9aa6b8, 12, 60);
  scene.background = new THREE.Color(0x9aa6b8);

  return {
    root,
    setShrineLit(id) { for (const sh of shrines) sh.setLit(sh.id === id); },
    update(dt, t, player) {
      for (const sh of shrines) sh.update(t);
      const a = sg.attributes.position;
      for (let i = 0; i < N; i++) {
        let y = a.array[i * 3 + 1] - dt * (0.8 + (i % 7) * 0.12);
        if (y < 0) y += 14;
        a.array[i * 3 + 1] = y;
        a.array[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.3;
      }
      a.needsUpdate = true;
      flakes.position.set(player.x, player.y, player.z);
    },
    dispose() {
      scene.remove(root);
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !o.material.userData.shared) o.material.dispose(); });
      clearCameraOccluders('berg');
      occluderSet('dojo');
      scene.fog = oldFog; scene.background = oldBg;
    },
  };
}
