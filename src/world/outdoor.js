// Outdoor slice (Milestone 3): noise terrain with the path, stream + bridge, compound walls and
// gates, watchtower, shrine, rocks, pines, instanced tall grass that sways in the wind and bends
// away from the player, drifting leaves. Built from primitives; all positions come from LEVEL.
import * as THREE from 'three';
import { addCameraOccluders } from '../fx/camera.js';
import { mergeStatic } from '../fx/mergeStatic.js';
import { config } from '../config.js';
import { LEVEL, terrainHeight, pathX, bridgeX, platforms, buildWorld } from './level.js';

let seed = 99;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function box(w, h, d, mat, x, y, z, parent, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function buildOutdoor(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const [bx0, bz0, bx1] = LEVEL.bounds;

  // ---- terrain ---------------------------------------------------------------
  const tw = 130, td = 240, tcx = 0, tcz = -100;
  const geo = new THREE.PlaneGeometry(tw, td, 110, 200); // ~1.2 m grid
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const grassC = new THREE.Color(0x56663a), grassC2 = new THREE.Color(0x6b7442), dirt = new THREE.Color(0x8a7656), compound = new THREE.Color(0x5e594f), bed = new THREE.Color(0x3c3a30);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + tcx, z = pos.getZ(i) + tcz;
    const h = terrainHeight(x, z) - 0.04;
    pos.setX(i, x); pos.setZ(i, z); pos.setY(i, h);
    const [cx0, cz0, cx1, cz1] = LEVEL.compound;
    const inCompound = x > cx0 && x < cx1 && z > cz0 && z < cz1;
    c.copy(grassC).lerp(grassC2, (Math.sin(x * 0.3) * Math.cos(z * 0.23) + 1) / 2);
    const dp = Math.abs(x - pathX(z));
    if (z < -72 && dp < 2.6) c.lerp(dirt, Math.min(1, (2.6 - dp) / 1.2));
    if (inCompound) c.copy(compound);
    if (Math.abs(z - LEVEL.streamZ) < 3) c.lerp(bed, 1 - Math.abs(z - LEVEL.streamZ) / 3);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  terrain.receiveShadow = true;
  root.add(terrain);

  // gravel courtyard + outer grounds tint
  const gravelMat = new THREE.MeshStandardMaterial({ color: 0x6c675d, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const court = new THREE.Mesh(new THREE.PlaneGeometry(32, 21), gravelMat);
  court.rotation.x = -Math.PI / 2; court.position.set(0, 0.02, -22.6); court.receiveShadow = true;
  root.add(court);

  // ---- stream + bridge --------------------------------------------------------
  const waterGeo = new THREE.PlaneGeometry(bx1 - bx0 + 40, 4.6, 80, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const wp = waterGeo.attributes.position;
  for (let i = 0; i < wp.count; i++) wp.setY(i, terrainHeight(wp.getX(i), LEVEL.streamZ) + 0.55);
  const waterUniforms = { uTime: { value: 0 } };
  const water = new THREE.Mesh(waterGeo, new THREE.ShaderMaterial({
    transparent: true, uniforms: waterUniforms,
    vertexShader: 'varying vec3 vp; void main(){ vp=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vp,1.0); }',
    fragmentShader: `uniform float uTime; varying vec3 vp;
      void main(){ float r = sin(vp.x*1.7 + uTime*2.5 + sin(vp.z*3.0))*0.5+0.5; float r2 = sin(vp.x*4.3 - uTime*3.1 + vp.z*2.0)*0.5+0.5;
      vec3 c = mix(vec3(0.12,0.2,0.3), vec3(0.45,0.55,0.7), r*r2*0.6); gl_FragColor = vec4(c, 0.82); }`,
  }));
  water.position.z = LEVEL.streamZ;
  root.add(water);
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a2e, roughness: 0.8 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x33231a, roughness: 0.85 });
  const bridge = platforms().find((p) => p.tag === 'bridge');
  const bxc = bridgeX();
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const z0 = bridge.z0 + ((bridge.z1 - bridge.z0) * i) / segs, z1 = bridge.z0 + ((bridge.z1 - bridge.z0) * (i + 1)) / segs;
    const zm = (z0 + z1) / 2;
    const k = (zm - bridge.z0) / (bridge.z1 - bridge.z0);
    const y = bridge.y0 + (bridge.y1 - bridge.y0) * k + bridge.arch * Math.sin(Math.PI * k);
    const plank = box(LEVEL.bridgeHalf * 2 + 0.3, 0.12, z1 - z0 + 0.02, wood, bxc, y - 0.06, zm, root);
    plank.rotation.x = -Math.cos(Math.PI * (zm - bridge.z0) / (bridge.z1 - bridge.z0)) * 0.18;
    for (const sx of [-1, 1]) box(0.1, 0.9, 0.1, darkWood, bxc + sx * (LEVEL.bridgeHalf + 0.1), y + 0.4, zm, root);
  }
  // Handrails follow the deck: a tube through the post tops along the same rise + arch as the planks.
  const railMat = new THREE.MeshStandardMaterial({ color: 0x9b2c22, roughness: 0.6 });
  const deckY = (k) => bridge.y0 + (bridge.y1 - bridge.y0) * k + bridge.arch * Math.sin(Math.PI * k);
  for (const sx of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) { const k = i / 16; pts.push(new THREE.Vector3(bxc + sx * (LEVEL.bridgeHalf + 0.1), deckY(k) + 0.85, bridge.z0 + (bridge.z1 - bridge.z0) * k)); }
    const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.05, 6, false), railMat);
    rail.castShadow = true;
    root.add(rail);
  }

  // ---- walls (compound, inner, flanking buildings) -----------------------------
  const plaster = new THREE.MeshStandardMaterial({ color: 0xd2c8b0, roughness: 0.95 });
  const stone = new THREE.MeshStandardMaterial({ color: 0x6d6a62, roughness: 0.9 });
  const tile = new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.7 });
  const world = buildWorld('level');
  // Wall segments overlap at corners and butt against the dojo: each one is inflated by a slightly
  // different amount (render only, collision unchanged) so no two faces are coplanar (z-fighting).
  let wi = 0;
  for (const b of world.boxes) {
    if (!['outer', 'inner', 'flank'].includes(b.tag)) continue;
    const j = 0.012 * (1 + (wi++ % 4));
    const w = b.x1 - b.x0 + 2 * j, d = b.z1 - b.z0 + 2 * j, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const H = (b.tag === 'outer' ? 2.8 : b.tag === 'inner' ? 1.5 : 4.2) + j;
    box(w + 0.06, 0.7, d + 0.06, stone, cx, 0.35, cz, root);
    box(w, H - 0.7, d, plaster, cx, 0.7 + (H - 0.7) / 2, cz, root);
    box(w + 0.5 + j, 0.22, d + 0.5 + j, tile, cx, H + 0.11 + j, cz, root);
    if (b.tag === 'flank') { const r = box(w + 0.8, 0.5, d + 0.8, tile, cx, H + 0.4, cz, root); r.scale.set(1, 1, 1); }
  }
  // outer gate house
  const g = LEVEL.gateHalf, oz = LEVEL.outerWallZ;
  for (const sx of [-1, 1]) box(0.5, 4, 0.5, darkWood, sx * (g + 0.2), 2, oz - 0.25, root);
  box(2 * g + 2, 0.3, 2.2, tile, 0, 4.15, oz - 0.25, root);
  box(2 * g + 1, 0.4, 0.4, darkWood, 0, 3.7, oz - 0.25, root);
  // inner gate posts
  for (const sx of [-1, 1]) box(0.35, 2.4, 0.35, darkWood, sx * (g + 0.15), 1.2, LEVEL.innerWallZ - 0.15, root);

  // ---- watchtower -------------------------------------------------------------
  const T = LEVEL.tower;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, T.height + 2.6, 6), darkWood);
    leg.position.set(T.x + sx * (T.half - 0.2), (T.height + 2.6) / 2, T.z + sz * (T.half - 0.2));
    leg.castShadow = true; root.add(leg);
  }
  box(T.half * 2, 0.2, T.half * 2, wood, T.x, T.height - 0.1, T.z, root);
  const troof = new THREE.Mesh(new THREE.ConeGeometry(T.half * 1.9, 1.2, 4), tile);
  troof.position.set(T.x, T.height + 3.2, T.z); troof.rotation.y = Math.PI / 4; troof.castShadow = true;
  root.add(troof);
  const r = T.ramp, steps = 14;
  for (let i = 0; i < steps; i++) {
    const z = r.z0 + ((r.z1 - r.z0) * (i + 0.5)) / steps;
    const y = (T.height * (i + 0.5)) / steps;
    box(r.half * 2, 0.12, (r.z1 - r.z0) / steps + 0.05, wood, r.x, y - 0.06, z, root);
  }
  for (const sx of [-1, 1]) {
    const stringer = box(0.1, 0.1, Math.hypot(r.z1 - r.z0, T.height), darkWood, r.x + sx * r.half, T.height / 2, (r.z0 + r.z1) / 2, root);
    stringer.rotation.x = -Math.atan2(T.height, r.z1 - r.z0);
  }

  // ---- shrine (checkpoint) ------------------------------------------------------
  const sh = LEVEL.shrine;
  const shrine = new THREE.Group();
  shrine.position.set(sh.x, 0, sh.z + 1.2);
  root.add(shrine);
  box(1.6, 0.4, 1.6, stone, 0, 0.2, 0, shrine);
  box(1.0, 1.0, 0.9, wood, 0, 0.9, 0, shrine);
  const sroof = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.6, 4), tile);
  sroof.position.y = 1.7; sroof.rotation.y = Math.PI / 4; shrine.add(sroof);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x664422 });
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), flameMat);
  flame.position.set(0, 0.55, -0.7); shrine.add(flame);
  const shrineLight = new THREE.PointLight(0xffaa55, 0.5, 9, 1.6);
  shrineLight.position.set(0, 1.0, -1.0); shrine.add(shrineLight);
  // torii in front of the shrine
  const red = new THREE.MeshStandardMaterial({ color: 0xa3281e, roughness: 0.7 });
  for (const sx of [-1, 1]) box(0.18, 2.6, 0.18, red, sh.x + sx * 1.3, 1.3, sh.z - 1.8, root);
  box(3.4, 0.2, 0.25, red, sh.x, 2.6, sh.z - 1.8, root);
  box(3.0, 0.14, 0.2, red, sh.x, 2.2, sh.z - 1.8, root);

  // ---- rocks + pines ------------------------------------------------------------
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6a6760, roughness: 0.9, flatShading: true });
  for (const [x, z, rr] of LEVEL.rocks) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 0), rockMat);
    m.position.set(x, terrainHeight(x, z) + rr * 0.35, z); m.scale.y = 0.75; m.rotation.y = x + z;
    m.castShadow = m.receiveShadow = true; root.add(m);
  }
  const pineCount = LEVEL.trees.length + 140;
  const trunkMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.3, 4, 5), darkWood, pineCount);
  const coneGeo = new THREE.ConeGeometry(1.8, 4.2, 7); coneGeo.translate(0, 2.1, 0);
  const foliage = new THREE.InstancedMesh(coneGeo, new THREE.MeshStandardMaterial({ color: 0x24392a, roughness: 0.9, flatShading: true }), pineCount * 2);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
  const trees = LEVEL.trees.map(([x, z]) => [x, z]);
  for (let i = 0; i < 140; i++) { // background forest outside the walkable bounds
    const side = i % 2 ? 1 : -1;
    trees.push([side * (42 + rnd() * 18), -165 + rnd() * 190]);
  }
  trees.forEach(([x, z], i) => {
    const s = 0.8 + rnd() * 0.7, y = terrainHeight(x, z);
    mtx.compose(pv.set(x, y + 2 * s, z), q.identity(), sc.set(s, s, s)); trunkMesh.setMatrixAt(i, mtx);
    mtx.compose(pv.set(x, y + 2.2 * s, z), q, sc.set(s, s, s)); foliage.setMatrixAt(i * 2, mtx);
    mtx.compose(pv.set(x, y + 4.2 * s, z), q, sc.set(s * 0.7, s * 0.8, s * 0.7)); foliage.setMatrixAt(i * 2 + 1, mtx);
  });
  trunkMesh.castShadow = foliage.castShadow = true;
  root.add(trunkMesh, foliage);

  // ---- tall grass (instanced, wind + player bend) -------------------------------
  const bladeGeo = new THREE.PlaneGeometry(0.09, 1.15, 1, 2);
  bladeGeo.translate(0, 0.575, 0);
  const grassUniforms = { uTime: { value: 0 }, uPlayer: { value: new THREE.Vector3(0, -99, 0) } };
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
  grassMat.onBeforeCompile = (sh2) => {
    sh2.uniforms.uTime = grassUniforms.uTime;
    sh2.uniforms.uPlayer = grassUniforms.uPlayer;
    sh2.vertexShader = 'uniform float uTime; uniform vec3 uPlayer;\n' + sh2.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wpos = modelMatrix * instanceMatrix * vec4(position, 1.0);
      float h = position.y / 1.15;
      float w = sin(uTime * 1.6 + wpos.x * 0.35 + wpos.z * 0.2) * 0.18 + sin(uTime * 3.7 + wpos.x * 1.3) * 0.05;
      vec2 away = wpos.xz - uPlayer.xz;
      float d = length(away);
      float push = (1.0 - smoothstep(0.2, 1.3, d)) * step(abs(wpos.y - uPlayer.y), 1.6);
      vec2 dir = d > 0.001 ? away / d : vec2(0.0);
      vec3 bend = vec3(w + dir.x * push * 0.9, -push * 0.45, w * 0.4 + dir.y * push * 0.9) * h * h;
      // world -> blade space without a per-vertex inverse(): instance = rotation x axis scale, so
      // inverse(m) * v = transpose(m) * v / scale^2 (root group has an identity transform)
      mat3 gim = mat3(instanceMatrix);
      transformed += (transpose(gim) * bend) / vec3(dot(gim[0], gim[0]), dot(gim[1], gim[1]), dot(gim[2], gim[2]));`);
  };
  // one instanced mesh per patch, so patches off screen are culled (a single mesh for all ~20k
  // blades was always drawn in full)
  const gcol = new THREE.Color();
  for (const [gx, gz, gr] of LEVEL.grass) {
    const n = Math.floor(Math.PI * gr * gr * 22);
    const grass = new THREE.InstancedMesh(bladeGeo, grassMat, n);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * gr;
      const x = gx + Math.cos(a) * rr, z = gz + Math.sin(a) * rr, sy = 0.75 + rnd() * 0.5;
      q.setFromAxisAngle(pv.set(0, 1, 0), rnd() * Math.PI);
      mtx.compose(pv.set(x, terrainHeight(x, z) - 0.02, z), q, sc.set(1, sy, 1));
      grass.setMatrixAt(i, mtx);
      grass.setColorAt(i, gcol.setHSL(0.2 + rnd() * 0.05, 0.35, 0.28 + rnd() * 0.12));
    }
    grass.computeBoundingSphere();
    grass.boundingSphere.radius += 1.5; // wind / bend displacement
    grass.receiveShadow = true;
    root.add(grass);
  }

  // ---- sky: stars + low moon ------------------------------------------------------
  const starGeo = new THREE.BufferGeometry();
  const sp = [];
  for (let i = 0; i < 700; i++) {
    const th = rnd() * Math.PI * 2, ph = 0.15 + rnd() * 1.3;
    sp.push(Math.cos(th) * Math.cos(ph) * 300, Math.sin(ph) * 300, Math.sin(th) * Math.cos(ph) * 300);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.2, sizeAttenuation: false, fog: false }));
  root.add(stars);
  const lowMoon = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: 0xf6e9c8, fog: false }));
  lowMoon.position.set(-140, 28, -160); lowMoon.lookAt(0, 0, -60);
  root.add(lowMoon);

  // ---- drifting leaves around the player --------------------------------------------
  const leafCount = 160;
  const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.07), new THREE.MeshBasicMaterial({ color: 0xb0582a, side: THREE.DoubleSide }), leafCount);
  const leafData = Array.from({ length: leafCount }, () => ({ x: (rnd() - 0.5) * 40, y: rnd() * 8, z: (rnd() - 0.5) * 40, s: 0.4 + rnd() * 0.6, ph: rnd() * 6.28 }));
  leaves.frustumCulled = false; // it follows you: its stale bounds used to cull every leaf at once
  root.add(leaves);
  const dummy = new THREE.Object3D();

  let shrineLit = false;
  addCameraOccluders(root); // walls, caps, roofs, tower: the camera stays out of them
  mergeStatic(root); // one draw call per material for walls, bridge, tower, shrine, torii, rocks

  return {
    root,
    setShrineLit(on) {
      shrineLit = on;
      flameMat.color.set(on ? 0xffc070 : 0x664422);
      shrineLight.intensity = on ? 6 : 0.5;
    },
    update(dt, t, player) {
      waterUniforms.uTime.value = t;
      grassUniforms.uTime.value = t;
      grassUniforms.uPlayer.value.set(player.x, player.y, player.z);
      for (let i = 0; i < leafCount; i++) {
        const L = leafData[i];
        L.y -= L.s * dt * 0.7;
        L.x += (Math.sin(t * 0.8 + L.ph) * 0.5 + 0.6) * dt;
        L.z += Math.cos(t * 0.5 + L.ph) * 0.3 * dt;
        if (L.y < 0 || Math.abs(L.x) > 22 || Math.abs(L.z) > 22) { L.x = (rnd() - 0.5) * 40; L.z = (rnd() - 0.5) * 40; L.y = 6 + rnd() * 3; }
        dummy.position.set(player.x + L.x, player.y + L.y, player.z + L.z);
        dummy.rotation.set(t * L.s * 3 + L.ph, t * L.s * 2, L.ph);
        dummy.updateMatrix();
        leaves.setMatrixAt(i, dummy.matrix);
      }
      leaves.instanceMatrix.needsUpdate = true;
      if (shrineLit) shrineLight.intensity = 6 + Math.sin(t * 9) * 0.6;
    },
  };
}

export { config };
