// Milestone 1 test arena: a moonlit stone ring with four pillars. Built from primitives + a canvas texture.
import * as THREE from 'three';
import { config } from '../config.js';
import { pillarList } from './collision.js';

function floorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#5a564f'; g.fillRect(0, 0, 512, 512);
  // stone slabs with subtle variation (fixed pattern, no randomness needed for determinism but fine either way)
  let s = 3;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const v = 92 + Math.floor(r() * 20);
    g.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
    g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.12})`; g.fillRect(x * 64 + r() * 60, y * 64 + r() * 60, 3, 3); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(8, 8);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildArena(scene) {
  scene.background = new THREE.Color(0x34405a);
  scene.fog = new THREE.Fog(0x34405a, 26, 70);

  const hemi = new THREE.HemisphereLight(0xb8c6e8, 0x4a3e30, 2.4);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xdde4ff, 3.2);
  moon.position.set(-12, 22, 10);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  const sc = moon.shadow.camera;
  sc.left = sc.bottom = -20; sc.right = sc.top = 20; sc.near = 1; sc.far = 60;
  moon.shadow.bias = -0.0005;
  scene.add(moon);
  const warm = new THREE.PointLight(0xffb070, 14, 36, 1.4);
  warm.position.set(0, 4, 0);
  scene.add(warm);

  const R = config.arena.radius;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(R + 0.5, 64), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const outer = new THREE.Mesh(new THREE.RingGeometry(R + 0.5, 70, 64), new THREE.MeshStandardMaterial({ color: 0x1b1f1a, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.01;
  scene.add(outer);

  // ring wall (low) so the boundary is readable
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x4b4239, roughness: 0.9 });
  const segs = 40;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const w = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 0.5), wallMat);
    w.position.set(Math.sin(a) * (R + 0.4), 0.35, Math.cos(a) * (R + 0.4));
    w.rotation.y = a;
    w.castShadow = w.receiveShadow = true;
    scene.add(w);
  }

  // pillars with lanterns
  const pMat = new THREE.MeshStandardMaterial({ color: 0x5a2a20, roughness: 0.7 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x2a2522, roughness: 0.8 });
  for (const pl of pillarList()) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(pl.r, pl.r, 6, 12), pMat);
    p.position.set(pl.x, 3, pl.z);
    p.castShadow = p.receiveShadow = true;
    scene.add(p);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(pl.r + 0.15, pl.r + 0.2, 0.3, 12), capMat);
    base.position.set(pl.x, 0.15, pl.z);
    scene.add(base);
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), new THREE.MeshBasicMaterial({ color: 0xffb060 }));
    lantern.position.set(pl.x * 0.93, 2.4, pl.z * 0.93);
    scene.add(lantern);
    const ll = new THREE.PointLight(0xffa860, 5, 14, 1.5);
    ll.position.copy(lantern.position);
    scene.add(ll);
  }

  // distant silhouettes: moon + hills
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(4, 32), new THREE.MeshBasicMaterial({ color: 0xe8ecff, fog: false }));
  moonDisc.position.set(-30, 26, 45); moonDisc.lookAt(0, 0, 0);
  scene.add(moonDisc);
  const hillMat = new THREE.MeshBasicMaterial({ color: 0x1c2333, fog: false });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const h = new THREE.Mesh(new THREE.ConeGeometry(10 + (i % 3) * 4, 8 + (i % 4) * 3, 6), hillMat);
    h.position.set(Math.sin(a) * 60, 2, Math.cos(a) * 60);
    scene.add(h);
  }
  return { moon };
}
