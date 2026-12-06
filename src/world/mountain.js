// The mountain path (milestone 6): snowy paths between cliffs and over the abyss, two rope bridges,
// a bandit camp and the mountain temple with its courtyard (the Oni). Built when you enter the area and disposed when you leave.
// Also the gate between areas (makeAreaGate), used at both ends.
import * as THREE from 'three';
import { BERG } from './level.js';
import { makeShrine } from './shrine.js';
import { addCameraOccluders, occluderSet, clearCameraOccluders } from '../fx/camera.js';
import { mergeStatic } from '../fx/mergeStatic.js';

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
  const dark = new THREE.MeshStandardMaterial({ color: 0x3e3f44, roughness: 1, flatShading: true });
  const pine = new THREE.MeshStandardMaterial({ color: 0x2a3d34, roughness: 0.9, flatShading: true });
  const plank = new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 0.9 });
  const rope = new THREE.MeshStandardMaterial({ color: 0xa08a60, roughness: 1 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.8 });
  const lacq = new THREE.MeshStandardMaterial({ color: 0x8a2a1e, roughness: 0.6 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.7 });
  const stoneM = new THREE.MeshStandardMaterial({ color: 0x8a867c, roughness: 0.95 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x7a6a4e, roughness: 1, side: THREE.DoubleSide });
  const [X0, , X1, Z1] = BERG.bounds;
  const solid = new THREE.Group(); root.add(solid); // blocks the camera
  const deco = new THREE.Group(); root.add(deco); // does not
  const mesh = (geo, mat, x, y, z, parent = deco, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m; };

  // the abyss: far below, lost in the fog
  const voidM = new THREE.MeshBasicMaterial({ color: 0x6f7a8c });
  const deep = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), voidM); deep.rotation.x = -Math.PI / 2; deep.position.set(0, -45, 90); root.add(deep);

  for (const [z0, z1, xa, xb, left, right, kind] of BERG.sections) {
    const len = z1 - z0, zc = (z0 + z1) / 2;
    if (kind === 'bridge') {
      // rope bridge: planks, two hand ropes on posts at both ends
      for (let z = z0 + 0.15; z < z1; z += 0.42) mesh(new THREE.BoxGeometry(xb - xa + 0.3, 0.07, 0.32), plank, 0, -0.04 - 0.25 * Math.sin(Math.PI * (z - z0) / len), z);
      for (const sx of [xa - 0.1, xb + 0.1]) {
        for (const z of [z0 - 0.3, z1 + 0.3]) mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.5, 6), wood, sx, 0.55, z);
        const n = 24, pts = [];
        for (let i = 0; i <= n; i++) { const k = i / n; pts.push(new THREE.Vector3(sx, 1.05 - 0.45 * Math.sin(Math.PI * k), z0 - 0.3 + k * (len + 0.6))); }
        mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.025, 4), rope, 0, 0, 0, deco, false);
      }
    } else {
      const floor = mesh(new THREE.PlaneGeometry(xb - xa, len), kind === 'temple' ? stoneM : snow, (xa + xb) / 2, 0, zc, deco, false);
      floor.rotation.x = -Math.PI / 2;
      if (kind !== 'temple') { const tr = mesh(new THREE.PlaneGeometry(Math.min(2.6, xb - xa - 0.6), len), path, (xa + xb) / 2 * 0.3, 0.005, zc, deco, false); tr.rotation.x = -Math.PI / 2; }
    }
    // the two sides
    for (const [side, edge, kindSide] of [[-1, xa, left], [1, xb, right]]) {
      if (kindSide === 'cliff') {
        // stacked boulders rising from the path's edge, snow on top
        for (let z = z0; z < z1; z += 3.0) {
          const h = 4 + r() * 6, w = 2.4 + r() * 1.8;
          const m = mesh(new THREE.DodecahedronGeometry(w, 0), rock, edge + side * (w * 0.62 + r() * 0.4), h * 0.35, z + 1.5 + (r() - 0.5), solid);
          m.scale.set(0.8, h / w, 1.1); m.rotation.y = r() * 6;
          const cap = mesh(new THREE.DodecahedronGeometry(w * 0.75, 0), snow, m.position.x, m.position.y + h * 0.55, m.position.z, deco);
          cap.scale.set(0.85, 0.35, 1.0); cap.rotation.y = m.rotation.y;
        }
        // the mountain behind
        mesh(new THREE.BoxGeometry(14, 12, len), rock, edge + side * 10, 4, zc, deco, false);
      } else {
        // the drop: a sheer rock face down into the fog under the edge
        const face = mesh(new THREE.BoxGeometry(1.2, 40, len), dark, edge + side * 0.6 - (kind === 'bridge' ? 0 : side * 1.2), -20.05, zc, deco, false);
        if (kind === 'bridge') face.visible = false;
        // a few rocks at the rim
        if (kind !== 'bridge') for (let z = z0 + 1; z < z1; z += 4 + r() * 3) mesh(new THREE.DodecahedronGeometry(0.35 + r() * 0.3, 0), rock, edge - side * 0.3, 0.1, z);
      }
    }
  }
  // the ends of the chasms: rock faces under the path where a bridge begins and ends
  for (const [z0, z1, , , , , kind] of BERG.sections) {
    if (kind !== 'bridge') continue;
    for (const z of [z0, z1]) mesh(new THREE.BoxGeometry(X1 - X0 + 30, 40, 1.0), dark, 0, -20.05, z + (z === z0 ? 0.5 : -0.5), deco, false);
    // pillars of rock rising out of the abyss beside the bridge
    for (let i = 0; i < 3; i++) {
      const side = i % 2 ? 1 : -1, z = z0 + 3 + r() * (z1 - z0 - 6), h = 30 + r() * 20;
      mesh(new THREE.CylinderGeometry(1.5 + r(), 3 + r() * 2, h, 7), dark, side * (7 + r() * 5), -40 + h / 2 - 3 - r() * 6, z, deco, false);
    }
  }
  // the far range beyond the abyss, in the fog
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1, h = 40 + r() * 40;
    mesh(new THREE.ConeGeometry(18 + r() * 14, h, 6), dark, side * (55 + r() * 40), -30 + h / 2, -10 + i * 15 + r() * 10, deco, false);
  }
  for (const [x, z, rr] of BERG.rocks) {
    const m = mesh(new THREE.DodecahedronGeometry(rr, 0), rock, x, rr * 0.4, z, solid); m.scale.y = 0.75;
  }
  // pines on the slopes above the cliffs
  for (let i = 0; i < 70; i++) {
    const side = i % 2 ? 1 : -1, z = -10 + r() * (Z1 + 10), s = 0.8 + r() * 0.9;
    const sec = BERG.sections.find((q) => z >= q[0] && z < q[1]);
    if (!sec || (side < 0 ? sec[4] : sec[5]) !== 'cliff') continue;
    const edge = side < 0 ? sec[2] : sec[3];
    mesh(new THREE.ConeGeometry(1.4 * s, 5 * s, 6), pine, edge + side * (6 + r() * 8), 2.5 * s + 13.5, z);
  }

  // the bandit camp: tents round a fire
  const fire = new THREE.PointLight(0xff8a3a, 6, 14, 1.6); fire.position.set(-1.5, 1.0, 120); root.add(fire);
  const ember = mesh(new THREE.ConeGeometry(0.35, 0.6, 6), new THREE.MeshBasicMaterial({ color: 0xff7a2a }), -1.5, 0.3, 120, root, false); ember.userData.dynamic = true;
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const l = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 5), wood, -1.5 + Math.cos(a) * 0.45, 0.08, 120 + Math.sin(a) * 0.45); l.rotation.set(Math.PI / 2, 0, a); }
  for (const [x, z, ry] of [[-6.2, 113, 0.6], [6.0, 116, -0.5], [-6.0, 131, 2.4], [5.8, 131, -2.2]]) {
    const t = mesh(new THREE.ConeGeometry(1.5, 2.0, 4), cloth, x, 1.0, z, solid); t.rotation.y = ry + Math.PI / 4;
  }
  // the temple: steps, a gate that closes behind you, the courtyard with lanterns, the hall
  for (let i = 0; i < 6; i++) mesh(new THREE.BoxGeometry(6, 0.12, 1.2), stoneM, 0, 0.02 + i * 0.0, 151 + i * 1.5, deco);
  const G = BERG.gateZ;
  for (const s of [-1, 1]) {
    mesh(new THREE.BoxGeometry(0.4, 4.2, 0.4), lacq, s * 3.2, 2.1, G, solid);
    mesh(new THREE.BoxGeometry(8.0, 5, 0.8), stoneM, s * 7.4, 2.5, G, solid); // the courtyard wall
  }
  mesh(new THREE.BoxGeometry(8.4, 0.3, 1.4), roofM, 0, 4.4, G, solid);
  mesh(new THREE.BoxGeometry(7.2, 0.25, 0.35), lacq, 0, 3.7, G, deco);
  const doors = [-1, 1].map((s) => { const d = mesh(new THREE.BoxGeometry(3.0, 3.4, 0.14), wood, s * 4.6, 1.7, G, root); d.userData.dynamic = true; d.userData.side = s; return d; });
  for (const [x, z] of [[-7, 166], [7, 166], [-7, 176], [7, 176]]) {
    mesh(new THREE.BoxGeometry(0.5, 1.0, 0.5), stoneM, x, 0.5, z, deco);
    mesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), stoneM, x, 1.25, z, deco);
    mesh(new THREE.ConeGeometry(0.6, 0.4, 4), stoneM, x, 1.7, z, deco).rotation.y = Math.PI / 4;
  }
  const hall = new THREE.Group(); hall.position.set(0, 0, 192); root.add(hall);
  mesh(new THREE.BoxGeometry(20, 1.0, 10), stoneM, 0, 0.5, 0, hall);
  for (let i = -4; i <= 4; i += 2) mesh(new THREE.CylinderGeometry(0.28, 0.28, 5, 8), lacq, i * 2.2, 3.5, -4.2, hall);
  mesh(new THREE.BoxGeometry(19, 4.6, 7), wood, 0, 3.4, 0.5, hall);
  mesh(new THREE.BoxGeometry(24, 0.6, 13), roofM, 0, 6.2, 0, hall);
  const ridge = mesh(new THREE.ConeGeometry(9, 3, 4), roofM, 0, 7.9, 0, hall); ridge.scale.set(1.3, 1, 0.75); ridge.rotation.y = Math.PI / 4;
  mesh(new THREE.BoxGeometry(32, 20, 4), dark, 0, 8, 8, hall); // the mountain behind the hall

  const shrines = BERG.shrines.map((sh) => makeShrine(root, sh, 0));
  const gate = makeAreaGate(root, 0, -2.4, 0);
  gate.setOpen(true);

  // falling snow
  const N = 700, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = (r() - 0.5) * 40; pos[i * 3 + 1] = r() * 14; pos[i * 3 + 2] = (r() - 0.5) * 40; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const flakes = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.85, depthWrite: false }));
  flakes.frustumCulled = false; root.add(flakes);

  mergeStatic(solid);
  mergeStatic(deco, { exclude: new Set([deep]) });
  occluderSet('berg');
  addCameraOccluders(solid);
  const oldFog = scene.fog, oldBg = scene.background;
  scene.fog = new THREE.Fog(0x9aa6b8, 8, 48);
  scene.background = new THREE.Color(0x9aa6b8);
  let doorK = 0;

  return {
    root,
    setShrineLit(id) { for (const sh of shrines) sh.setLit(sh.id === id); },
    update(dt, t, player, world) {
      for (const sh of shrines) sh.update(t);
      const a = sg.attributes.position;
      for (let i = 0; i < N; i++) {
        let y = a.array[i * 3 + 1] - dt * (0.8 + (i % 7) * 0.12);
        if (y < 0) y += 14;
        a.array[i * 3 + 1] = y;
        a.array[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.3;
      }
      a.needsUpdate = true;
      flakes.position.set(player.x, Math.max(player.y, -4), player.z);
      fire.intensity = 5 + Math.sin(t * 13) * 0.8 + Math.sin(t * 7.3) * 0.6;
      ember.scale.y = 1 + Math.sin(t * 11) * 0.15;
      // the temple gate swings shut while the Oni fight runs
      const want = world && world.doorSealed ? 1 : 0;
      doorK += (want - doorK) * Math.min(1, dt * 3);
      for (const d of doors) d.position.x = d.userData.side * (4.6 - 3.1 * doorK);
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
