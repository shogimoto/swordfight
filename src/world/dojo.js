// Milestone 2 arena: dojo interior (wood floor, pillars, shoji screens, moonlit windows),
// a breakable back wall, and the veranda + garden revealed in phase 2.
// Everything is built from primitives + canvas textures. Walkable areas come from config.arena
// (shared with world/collision.js), so visuals and collision cannot drift apart.
import * as THREE from 'three';
import { addCameraOccluders } from '../fx/camera.js';
import { mergeStatic } from '../fx/mergeStatic.js';
import { config } from '../config.js';

function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const planks = (g, w, h) => {
  for (let i = 0; i < 8; i++) {
    const v = 120 + rnd() * 30;
    g.fillStyle = `rgb(${v},${v * 0.72},${v * 0.48})`;
    g.fillRect(i * (w / 8), 0, w / 8, h);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(60,35,15,${rnd() * 0.15})`; g.fillRect(i * (w / 8) + rnd() * (w / 8), rnd() * h, 1.5, 8 + rnd() * 30); }
    g.fillStyle = 'rgba(30,18,8,.6)'; g.fillRect(i * (w / 8), 0, 2, h);
    const cut = rnd() * h; g.fillRect(i * (w / 8), cut, w / 8, 2);
  }
};
const shoji = (g, w, h) => {
  g.fillStyle = '#efe6cf'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#4a3020'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
  g.lineWidth = 3;
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo((i * w) / 4, 0); g.lineTo((i * w) / 4, h); g.stroke(); }
  for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (i * h) / 6); g.lineTo(w, (i * h) / 6); g.stroke(); }
};
const plaster = (g, w, h) => {
  g.fillStyle = '#c9bea6'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 600; k++) { g.fillStyle = `rgba(80,70,50,${rnd() * 0.06})`; g.fillRect(rnd() * w, rnd() * h, 4, 4); }
};
const gravel = (g, w, h) => {
  g.fillStyle = '#8d8a84'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 4000; k++) { const v = 100 + rnd() * 90; g.fillStyle = `rgb(${v},${v},${v - 6})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  g.strokeStyle = 'rgba(60,60,60,.25)'; g.lineWidth = 2;
  for (let y = 8; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.05) * 3); g.stroke(); }
};

// Surfaces laid flat on another surface (floors over terrain, windows/scrolls on walls) are pulled
// toward the camera in depth so they never z-fight with what is behind them.
function decal(m, n = 2) { m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -2 * n; return m; }

function box(w, h, d, mat, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function buildDojo(scene) {
  const before = new Set(scene.children);
  const A = config.arena;
  const [x0, z0, x1, z1] = A.room;
  const H = A.ceiling;
  const W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;

  scene.background = new THREE.Color(0x2c3650);
  scene.fog = new THREE.Fog(0x2c3650, 30, 80);

  const wood = new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.75 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x2e1d12, roughness: 0.8 });
  const plasterMat = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, plaster, [3, 1]), roughness: 0.95 });
  const shojiTex = canvasTex(128, 192, shoji);
  const shojiMat = new THREE.MeshStandardMaterial({ map: shojiTex, roughness: 0.9, emissive: 0x6d6a80, emissiveIntensity: 0.35, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });

  // --- lighting ---------------------------------------------------------------
  scene.add(new THREE.HemisphereLight(0xc4cfee, 0x5a4026, 1.9));
  const moon = new THREE.DirectionalLight(0xd4ddff, 3.4);
  moon.position.set(-16, 20, 12);
  moon.target.position.set(0, 0, 0);
  moon.castShadow = true;
  // Shadow box size, map resolution and depth range come from config.render.shadow* and are re-applied
  // live (applyShadowConfig) so the tweak panel can change them.
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.02;
  // light-space basis for texel snapping (see update)
  const lsD = new THREE.Vector3(16, -20, -12).normalize();
  let lightDist = 30;
  const lsR = new THREE.Vector3().crossVectors(lsD, new THREE.Vector3(0, 1, 0)).normalize();
  const lsU = new THREE.Vector3().crossVectors(lsR, lsD).normalize();
  let texel = 48 / 2048, shadowKey = '';
  const tmpF = new THREE.Vector3(), tmpC = new THREE.Vector3();
  function applyShadowConfig() {
    const R = config.render;
    const half = Math.max(8, R.shadowDistance), size = Math.max(512, Math.min(8192, 2 ** Math.round(Math.log2(R.shadowMapSize || 2048))));
    const key = half + '/' + size;
    if (key === shadowKey) return;
    shadowKey = key;
    // The ground is tilted against the light (~44 deg), so ground at the box's far edge sits up to about
    // one half-size deeper or shallower than the centre: give the depth range room for that plus tall
    // things (tower, trees).
    lightDist = half * 1.3 + 25;
    Object.assign(moon.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: lightDist + half * 1.5 + 10 });
    moon.shadow.camera.updateProjectionMatrix();
    if (moon.shadow.mapSize.x !== size) {
      moon.shadow.mapSize.set(size, size);
      if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; }
    }
    texel = (2 * half) / size;
  }
  applyShadowConfig();
  const shadowKeyHalf = () => moon.shadow.camera.right;
  scene.add(moon, moon.target);
  const lanterns = [];
  for (const [lx, lz] of [[x0 + 0.6, -8], [x1 - 0.6, -8], [x0 + 0.6, 2], [x1 - 0.6, 2], [x0 + 0.6, 7.5], [x1 - 0.6, 7.5]]) {
    const andon = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.7, 0.35), new THREE.MeshBasicMaterial({ color: 0xffd59a }));
    andon.position.set(lx, 0.35, lz);
    scene.add(andon);
    const l = new THREE.PointLight(0xffb070, 9, 13, 1.4);
    l.position.set(lx, 1.1, lz);
    scene.add(l);
    lanterns.push(l);
  }
  const center = new THREE.PointLight(0xffc890, 10, 22, 1.3);
  center.position.set(0, H - 0.4, -1);
  scene.add(center);

  // --- room shell -------------------------------------------------------------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), decal(new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, planks, [W / 4, D / 4]), roughness: 0.6, metalness: 0.05 }), 3));
  floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0, cz); floor.receiveShadow = true;
  scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), darkWood);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, H, cz);
  scene.add(ceil);
  for (let z = z0 + 1.5; z < z1; z += 3) box(W, 0.25, 0.3, darkWood, cx, H - 0.15, z, scene);

  // Side walls: lower shoji screens (cuttable), upper plaster with windows (moonlight) on the -X side.
  const screens = [];
  const panelW = 1.5, panelH = 2.3;
  for (const side of [-1, 1]) {
    const wx = side < 0 ? x0 : x1;
    box(0.3, H, D, plasterMat, wx + side * 0.15, H / 2, cz, scene).castShadow = side > 0; // the -X wall lets moonlight through its windows
    for (let z = z0 + 1; z + panelW <= z1 - 0.5; z += panelW + 0.1) {
      const geo = new THREE.PlaneGeometry(panelW, panelH);
      const p = new THREE.Mesh(geo, shojiMat);
      p.position.set(wx - side * 0.02, panelH / 2 + 0.05, z + panelW / 2);
      p.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(p);
      screens.push({ mesh: p, x: wx, z0: z, z1: z + panelW, cut: false, side });
      box(0.08, panelH + 0.1, 0.08, darkWood, wx - side * 0.04, panelH / 2, z, scene);
    }
    box(0.12, 0.12, D, darkWood, wx - side * 0.06, panelH + 0.1, cz, scene);
  }
  // windows on the -X wall: real openings (glow planes) + light shafts
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xbfd0ff, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  for (let z = z0 + 3; z < z1 - 1; z += 4.2) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.9), decal(new THREE.MeshBasicMaterial({ color: 0xcfdcff })));
    win.position.set(x0 + 0.01, 3.4, z); win.rotation.y = Math.PI / 2;
    scene.add(win);
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 5.5), shaftMat);
    shaft.position.set(x0 + 2.2, 1.9, z);
    shaft.rotation.set(0, Math.PI / 2, -0.75);
    scene.add(shaft);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.0), decal(new THREE.MeshBasicMaterial({ color: 0x9fb2e8, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }), 4));
    pool.rotation.x = -Math.PI / 2; pool.position.set(x0 + 4.2, 0.012, z);
    scene.add(pool);
  }
  // front wall with a doorway (open in the full level until the boss fight starts)
  const dw = 1.3;
  box(cx - dw - x0, H, 0.3, plasterMat, (x0 + cx - dw) / 2, H / 2, z0 - 0.15, scene);
  box(x1 - cx - dw, H, 0.3, plasterMat, (x1 + cx + dw) / 2, H / 2, z0 - 0.15, scene);
  box(dw * 2, H - 2.7, 0.3, plasterMat, cx, 2.7 + (H - 2.7) / 2, z0 - 0.15, scene);
  const door = box(dw * 2, 2.7, 0.12, new THREE.MeshStandardMaterial({ map: shojiTex, color: 0xb8a88a, roughness: 0.9 }), cx, 1.35, z0 - 0.15, scene);
  let doorTarget = 0, doorX = 0;
  // scroll on the front wall
  // hanging scroll 心剣: drawn with the inlined glyph font, redrawn once that font has loaded
  const drawScroll = (g, w, h) => { g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, w, h); g.fillStyle = '#1a1410'; g.font = 'bold 40px "Dojo Glyphs", serif'; g.textAlign = 'center'; g.fillText('心', w / 2, 60); g.fillText('剣', w / 2, 120); };
  const scrollTex = canvasTex(64, 160, drawScroll);
  if (document.fonts) document.fonts.load('bold 40px "Dojo Glyphs"', '心剣').then(() => { drawScroll(scrollTex.image.getContext('2d'), 64, 160); scrollTex.needsUpdate = true; }).catch(() => {});
  const scroll = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.2), decal(new THREE.MeshStandardMaterial({ map: scrollTex })));
  scroll.position.set(cx + 4, 2.2, z0 + 0.02);
  scene.add(scroll);

  // pillars
  for (const [px, pz] of A.pillars) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(A.pillarRadius, A.pillarRadius, H, 10), wood);
    p.position.set(px, H / 2, pz);
    p.castShadow = p.receiveShadow = true;
    scene.add(p);
    box(A.pillarRadius * 2.4, 0.18, A.pillarRadius * 2.4, darkWood, px, 0.09, pz, scene);
  }

  // --- breakable back wall (chunks) ------------------------------------------
  const chunks = [];
  const cols = 9, rows = 4, cw = W / cols, ch = H / rows;
  const chunkMats = [plasterMat, new THREE.MeshStandardMaterial({ color: 0xb8ad94, roughness: 0.95 })];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const m = box(cw * 0.98, ch * 0.98, 0.3, chunkMats[(r + c) % 2], x0 + cw * (c + 0.5), ch * (r + 0.5), z1 + 0.15, scene);
    chunks.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), live: false });
  }
  const beam = box(W, 0.3, 0.35, darkWood, cx, H - 0.15, z1 + 0.15, scene);

  // --- veranda + garden (hidden behind the wall until phase 2) --------------
  const outside = new THREE.Group();
  scene.add(outside);
  const [vx0, vz0, vx1, vz1] = A.veranda;
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(vx1 - vx0 + 2, vz1 - z1), decal(new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, planks, [5, 1]), roughness: 0.65 }), 3));
  deck.rotation.x = -Math.PI / 2; deck.position.set((vx0 + vx1) / 2, 0.005, (z1 + vz1) / 2); deck.receiveShadow = true;
  outside.add(deck);
  // roof posts sit just outside the walkable deck so they never need collision
  for (const x of [vx0 - 0.4, vx1 + 0.4]) for (const z of [z1 + 0.6, vz1]) box(0.24, H, 0.24, wood, x, H / 2, z, outside);
  const roof = box(vx1 - vx0 + 3, 0.2, vz1 - z1 + 1.5, darkWood, (vx0 + vx1) / 2, H + 0.3, (z1 + vz1) / 2, outside);
  roof.rotation.x = 0.12;
  const [gx0, gz0, gx1, gz1] = A.garden;
  const gfloor = new THREE.Mesh(new THREE.PlaneGeometry(gx1 - gx0 + 30, gz1 - gz0 + 30), decal(new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, gravel, [14, 14]), roughness: 1 }), 1));
  gfloor.rotation.x = -Math.PI / 2; gfloor.position.set((gx0 + gx1) / 2, -0.01, (gz0 + gz1) / 2 + 10); gfloor.receiveShadow = true;
  outside.add(gfloor);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x5e5d58, roughness: 0.9, flatShading: true });
  for (const [rx, rz, rr] of A.gardenRocks) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 0), rockMat);
    rock.position.set(rx, rr * 0.45, rz); rock.scale.y = 0.7; rock.rotation.y = rx;
    rock.castShadow = rock.receiveShadow = true;
    outside.add(rock);
  }
  // garden wall
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xa89f8a, roughness: 0.95 });
  box(gx1 - gx0 + 1, 1.8, 0.5, wallMat, (gx0 + gx1) / 2, 0.9, gz1 + 0.25, outside);
  box(0.5, 1.8, gz1 - z1, wallMat, gx0 - 0.25, 0.9, (z1 + gz1) / 2, outside);
  box(0.5, 1.8, gz1 - z1, wallMat, gx1 + 0.25, 0.9, (z1 + gz1) / 2, outside);
  // stone lantern
  const stone = new THREE.MeshStandardMaterial({ color: 0x77746c, roughness: 0.9 });
  const tl = new THREE.Group(); tl.position.set(-12, 0, 15);
  box(0.4, 1.0, 0.4, stone, 0, 0.5, 0, tl); box(0.8, 0.5, 0.8, stone, 0, 1.25, 0, tl);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.5, 4), stone); cap.position.y = 1.75; cap.rotation.y = Math.PI / 4; tl.add(cap);
  const glow = new THREE.PointLight(0xffb060, 6, 10, 1.5); glow.position.y = 1.25; tl.add(glow);
  outside.add(tl);
  // cherry tree
  const tree = new THREE.Group(); tree.position.set(12, 0, 23);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 4, 7), darkWood); trunk.position.y = 2; trunk.rotation.z = 0.15; tree.add(trunk);
  const bloomMat = new THREE.MeshStandardMaterial({ color: 0xe9a3b8, roughness: 0.8, flatShading: true });
  for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + rnd() * 0.7, 0), bloomMat); b.position.set((rnd() - 0.5) * 3.5, 4 + rnd() * 1.5, (rnd() - 0.5) * 3); b.castShadow = true; tree.add(b); }
  outside.add(tree);

  // bamboo: one instanced mesh, swaying in a vertex shader
  const bambooCount = 70;
  const bGeo = new THREE.CylinderGeometry(0.06, 0.07, 7, 5);
  bGeo.translate(0, 3.5, 0);
  const bMat = new THREE.MeshStandardMaterial({ color: 0x6f8a3c, roughness: 0.7 });
  const wind = { value: 0 };
  bMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float h = position.y / 7.0;
      float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
      transformed.x += sin(uTime * 1.3 + ph) * h * h * 0.45;
      transformed.z += cos(uTime * 0.9 + ph) * h * h * 0.25;`);
  };
  const bamboo = new THREE.InstancedMesh(bGeo, bMat, bambooCount);
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < bambooCount; i++) {
    const left = i % 2 === 0;
    const x = left ? gx0 + 0.6 + rnd() * 3 : gx1 - 0.6 - rnd() * 3;
    const z = z1 + 4 + rnd() * (gz1 - z1 - 5);
    mtx.makeScale(1, 0.7 + rnd() * 0.5, 1).setPosition(x, 0, z);
    bamboo.setMatrixAt(i, mtx);
  }
  bamboo.castShadow = true;
  outside.add(bamboo);
  // moon + distant hills
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(5, 32), new THREE.MeshBasicMaterial({ color: 0xf2f4ff, fog: false }));
  moonDisc.position.set(-25, 30, 80); moonDisc.lookAt(0, 0, 0);
  outside.add(moonDisc);
  const hillMat = new THREE.MeshBasicMaterial({ color: 0x1e2638, fog: false });
  for (let i = 0; i < 9; i++) { const h = new THREE.Mesh(new THREE.ConeGeometry(14 + (i % 3) * 5, 10 + (i % 4) * 4, 6), hillMat); h.position.set(-60 + i * 15, 2, 75 + (i % 2) * 10); outside.add(h); }

  // --- petals (phase 2) ----------------------------------------------------------
  const petalCount = 260;
  const petals = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.07, 0.05), new THREE.MeshBasicMaterial({ color: 0xf4b8c8, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }), petalCount);
  const petalData = [];
  for (let i = 0; i < petalCount; i++) petalData.push({ x: gx0 + rnd() * (gx1 - gx0), y: rnd() * 7, z: z0 + rnd() * (gz1 - z0), s: 0.4 + rnd() * 0.6, ph: rnd() * 6.28 });
  petals.visible = false;
  petals.frustumCulled = false; // same as the leaves: never culled as one stale block
  scene.add(petals);
  const dummy = new THREE.Object3D();

  let broken = false;

  // the camera stays out of the building and its roofs (the room itself is clamped by the camera)
  for (const o of scene.children.filter((o) => !before.has(o))) addCameraOccluders(o, new Set([door, ...screens.map((sc) => sc.mesh), ...chunks.map((c) => c.mesh)]));
  // bake the static shell into one mesh per material (draw calls)
  mergeStatic(scene, { candidates: scene.children.filter((o) => !before.has(o)), exclude: new Set([door, outside, ...screens.map((sc) => sc.mesh), ...chunks.map((c) => c.mesh)]) });
  mergeStatic(outside);

  // everything this area added, except the moon and sky light (shared by every area): hidden while away
  let hiddenWhileAway = [];
  const areaObjects = scene.children.filter((o) => !before.has(o) && o !== moon && o !== moon.target && !o.isHemisphereLight);
  return {
    moon,
    setVisible(v) { // remembers what it hid, so things meant to stay hidden (petals before phase 2) stay so
      if (!v) { hiddenWhileAway = areaObjects.filter((o) => o.visible); for (const o of hiddenWhileAway) o.visible = false; }
      else { for (const o of hiddenWhileAway) o.visible = true; hiddenWhileAway = []; }
    },
    setDoor(s) { doorTarget = s === 'open' ? 2.5 : 0; if (s === 'open') doorX = 2.5; },
    breakWall(impactAt) {
      if (broken) return;
      broken = true;
      for (const c of chunks) {
        c.live = true;
        const p = c.mesh.position;
        const dx = p.x - (impactAt ? impactAt.x : 0);
        c.vel.set(dx * 0.6 + (rnd() - 0.5) * 2, 2 + rnd() * 4, 5 + rnd() * 6);
        c.spin.set((rnd() - 0.5) * 8, (rnd() - 0.5) * 8, (rnd() - 0.5) * 8);
      }
      beam.visible = false;
      petals.visible = true;
    },
    reset() {
      broken = false;
      beam.visible = true;
      petals.visible = false;
      chunks.forEach((c, i) => {
        const r = Math.floor(i / cols), col = i % cols;
        c.live = false; c.mesh.visible = true;
        c.mesh.position.set(x0 + cw * (col + 0.5), ch * (r + 0.5), z1 + 0.15);
        c.mesh.rotation.set(0, 0, 0);
      });
      for (const s of screens) if (s.cut) { s.cut = false; s.mesh.visible = true; }
    },
    // Render-side only: a blade tip passing through a screen tears it. Returns the torn screen's centre.
    cutScreens(tip) {
      for (const s of screens) {
        if (s.cut) continue;
        if (Math.abs(tip.x - s.x) < 0.35 && tip.z > s.z0 && tip.z < s.z1 && tip.y > 0.1 && tip.y < panelH) {
          s.cut = true; s.mesh.visible = false;
          return s.mesh.position.clone();
        }
      }
      return null;
    },
    shadowInfo: () => ({ half: moon.shadow.camera.right, mapSize: moon.shadow.mapSize.x, centre: moon.target.position.clone() }),
    update(dt, t, focus, viewDir) {
      wind.value = t;
      doorX += (doorTarget - doorX) * Math.min(1, dt * 6);
      door.position.x = cx - doorX;
      if (focus) { // keep the moon's shadow map centred on the action
        applyShadowConfig();
        // Shift the box towards where the camera looks: behind you a few metres of shadow are enough,
        // ahead of you it should reach across the courtyard.
        tmpC.set(focus.x, 0, focus.z);
        if (viewDir) {
          const k = Math.hypot(viewDir.x, viewDir.z), fwd = config.render.shadowForward * shadowKeyHalf();
          if (k > 1e-3) { tmpC.x += viewDir.x / k * fwd; tmpC.z += viewDir.z / k * fwd; }
        }
        focus = tmpC;
        // Snap the centre to whole shadow-map texels in light space, otherwise every step re-samples
        // the map at sub-texel offsets and shadow edges and lit surfaces shimmer.
        const a = Math.round((focus.x * lsR.x + focus.z * lsR.z) / texel) * texel;
        const b = Math.round((focus.x * lsU.x + focus.z * lsU.z) / texel) * texel;
        const c = focus.x * lsD.x + focus.z * lsD.z;
        tmpF.copy(lsR).multiplyScalar(a).addScaledVector(lsU, b).addScaledVector(lsD, c);
        moon.target.position.copy(tmpF);
        moon.position.copy(tmpF).addScaledVector(lsD, -lightDist);
      }
      for (const c of chunks) {
        if (!c.live) continue;
        c.vel.y -= 14 * dt;
        c.mesh.position.addScaledVector(c.vel, dt);
        c.mesh.rotation.x += c.spin.x * dt; c.mesh.rotation.y += c.spin.y * dt; c.mesh.rotation.z += c.spin.z * dt;
        if (c.mesh.position.y < 0.15) { c.mesh.position.y = 0.15; c.vel.multiplyScalar(0.4); c.vel.y = Math.abs(c.vel.y) * 0.3; c.spin.multiplyScalar(0.5); if (c.vel.lengthSq() < 0.05) c.live = false; }
      }
      if (petals.visible) {
        for (let i = 0; i < petalCount; i++) {
          const p = petalData[i];
          p.y -= p.s * dt * 0.8;
          p.x += Math.sin(t * 0.7 + p.ph) * dt * 0.6 - 0.25 * dt;
          p.z -= dt * 0.5 * p.s;
          if (p.y < 0.02) { p.y = 6 + rnd() * 2; p.z = z1 + rnd() * (gz1 - z1); p.x = gx0 + rnd() * (gx1 - gx0); }
          if (p.z < z0) p.z = gz1;
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(t * p.s * 2 + p.ph, t * p.s + p.ph, 0);
          dummy.updateMatrix();
          petals.setMatrixAt(i, dummy.matrix);
        }
        petals.instanceMatrix.needsUpdate = true;
      }
      // lantern flicker
      for (let i = 0; i < lanterns.length; i++) lanterns[i].intensity = 9 + Math.sin(t * 7 + i * 1.7) * 0.6 + Math.sin(t * 13 + i) * 0.4;
    },
  };
}
