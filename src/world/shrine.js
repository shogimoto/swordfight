// A wayside shrine (rest point) with its torii in front, shared by every area. Built at the shrine's
// spot (sh.x, sh.z = where you stand to rest; the shrine itself is 1.2 m north, the torii 1.8 m south).
// Its flame has its own material so lighting one shrine doesn't light them all after merging.
import * as THREE from 'three';

const stone = new THREE.MeshStandardMaterial({ color: 0x6d6a62, roughness: 0.9 });
const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a2e, roughness: 0.8 });
const tile = new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.7 });
const red = new THREE.MeshStandardMaterial({ color: 0xa3281e, roughness: 0.7 });
for (const m of [stone, wood, tile, red]) m.userData.shared = true; // used by every area: never disposed with one

function box(w, h, d, mat, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}

export function makeShrine(parent, sh, y = 0) {
  const g = new THREE.Group();
  g.position.set(sh.x, y, sh.z);
  parent.add(g);
  const s = new THREE.Group();
  s.position.z = 1.2;
  g.add(s);
  box(1.6, 0.4, 1.6, stone, 0, 0.2, 0, s);
  box(1.0, 1.0, 0.9, wood, 0, 0.9, 0, s);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.6, 4), tile);
  roof.position.y = 1.7; roof.rotation.y = Math.PI / 4; roof.castShadow = true; s.add(roof);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x664422 });
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), flameMat);
  flame.position.set(0, 0.55, -0.7); s.add(flame);
  const light = new THREE.PointLight(0xffaa55, 0.5, 9, 1.6);
  light.position.set(0, 1.0, -1.0); s.add(light);
  for (const sx of [-1, 1]) box(0.18, 2.6, 0.18, red, sx * 1.3, 1.3, -1.8, g);
  box(3.4, 0.2, 0.25, red, 0, 2.6, -1.8, g);
  box(3.0, 0.14, 0.2, red, 0, 2.2, -1.8, g);
  let lit = false;
  return {
    id: sh.id,
    group: g,
    setLit(on) { lit = on; flameMat.color.set(on ? 0xffc070 : 0x664422); light.intensity = on ? 6 : 0.5; },
    update(t) { if (lit) light.intensity = 6 + Math.sin(t * 9 + sh.x) * 0.6; },
  };
}
