// Skinned fighter body built in Blender (tools/blender/make_fighter.py → src/assets/fighter.glb).
// One shared mesh + rig for every character; colours come from a per-character palette (the mesh
// stores a region id per vertex in UV.x). Animation stays procedural: each frame the bones copy the
// invisible "driver" groups that characters.js poses from sim state, so frame data is unchanged.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import fighterUrl from '../assets/fighter.glb?inline';

// Rest arm pitch baked into the mesh (must match ARM_PITCH in make_fighter.py).
export const ARM_PITCH = 1.2;
const REGIONS = ['skin', 'robe', 'trim', 'hair', 'dark', 'under', 'straw', 'scarf'];

let template = null;
const waiting = [];
new GLTFLoader().load(fighterUrl, (gltf) => {
  template = gltf.scene;
  template.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const uv = o.geometry.attributes.uv;
    const region = new Float32Array(uv.count);
    for (let i = 0; i < uv.count; i++) region[i] = Math.floor(uv.getX(i) * 16);
    o.geometry.setAttribute('region', new THREE.BufferAttribute(region, 1));
    o.geometry.deleteAttribute('uv');
  });
  for (const fn of waiting.splice(0)) fn();
}, undefined, (err) => console.error('fighter.glb failed to load', err));

export function whenFighterReady(fn) { if (template) fn(); else waiting.push(fn); }

function paletteMaterial(look) {
  const pal = {
    skin: look.skin ?? 0xc9a888, robe: look.robe, trim: look.trim, hair: 0x141416, dark: 0x2a2420,
    under: look.under ?? 0xd8cdb4, straw: 0xb59a5e, scarf: look.scarf ?? 0xd8cdb4,
  };
  const colors = REGIONS.map((r) => new THREE.Color(pal[r]));
  const m = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPal = { value: colors };
    sh.vertexShader = 'attribute float region;\nvarying float vRegion;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRegion = region;');
    sh.fragmentShader = 'uniform vec3 uPal[8];\nvarying float vRegion;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( uPal[ int( vRegion + 0.5 ) ], opacity );');
  };
  m.customProgramCacheKey = () => 'fighter-palette';
  m.userData.palette = colors;
  return m;
}

const bn = (name) => name.replace(/[.\s]/g, '');
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _q = new THREE.Quaternion();

// Attach a skinned body to a figure whose driver groups are already built (see createFigure).
export function attachFighterMesh(fig, look) {
  const inst = cloneSkinned(template);
  const material = paletteMaterial(look);
  const show = { Kasa: !!look.strawHat, Topknot: !!look.hat, Scarf: !!look.scarf, Ponytail: !!look.ponytail, Hachimaki: !!look.headband };
  inst.traverse((o) => {
    if (o.isMesh) { o.material = material; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.name in show) o.visible = show[o.name]; }
  });
  const bone = (n) => inst.getObjectByName(bn(n)) || inst.getObjectByName(n);
  const bones = {};
  for (const n of ['root', 'hips', 'spine', 'head', 'upperarm.R', 'forearm.R', 'hand.R', 'upperarm.L', 'forearm.L', 'hand.L',
    'thigh.R', 'shin.R', 'foot.R', 'thigh.L', 'shin.L', 'foot.L']) bones[n] = bone(n);

  // Bind: drivers in the mesh's rest pose (arms pitched down, everything else neutral).
  const saved = [fig.body, fig.torso, fig.armR, fig.armL, ...fig.legs].map((o) => [o, o.position.clone(), o.quaternion.clone()]);
  for (const [o] of saved) o.rotation.set(0, 0, 0);
  fig.body.position.y = 0;
  fig.armR.rotation.set(ARM_PITCH, 0, 0, 'YXZ'); fig.armL.rotation.set(ARM_PITCH, 0, 0, 'YXZ');
  fig.armR.position.z = 0.05;
  fig.root.add(inst);
  const rootInv = new THREE.Matrix4();
  const rel = (o) => new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
  fig.root.updateMatrixWorld(true);
  rootInv.copy(fig.root.matrixWorld).invert();

  const drivers = { hips: fig.body, spine: fig.torso, 'upperarm.R': fig.armR, 'upperarm.L': fig.armL, 'thigh.R': fig.legs[0], 'thigh.L': fig.legs[1] };
  const order = [];
  inst.traverse((o) => { if (o.isBone) order.push(o); });
  const nameOf = new Map(Object.entries(bones).map(([k, v]) => [v, k]));
  const lateral = new THREE.Vector3(1, 0, 0);
  const rig = order.map((b) => {
    const n = nameOf.get(b);
    const B0 = rel(b);
    const d = drivers[n];
    const entry = { b, n, restPos: b.position.clone(), restQuat: b.quaternion.clone(), relNow: new THREE.Matrix4(), parent: null, K: null, axis: null };
    if (d) entry.K = new THREE.Matrix4().copy(rel(d)).invert().multiply(B0);
    // hinge axis (the body's lateral axis) expressed in this bone's own frame
    const q0 = new THREE.Quaternion(); B0.decompose(new THREE.Vector3(), q0, new THREE.Vector3());
    entry.axis = lateral.clone().applyQuaternion(q0.invert());
    return entry;
  });
  const byBone = new Map(rig.map((e) => [e.b, e]));
  for (const e of rig) e.parent = byBone.get(e.b.parent) || null;

  // Sword mount on the right hand bone, placed where the driver hand was at bind time.
  const handMount = new THREE.Group();
  const H0 = rel(bones['hand.R']), D0 = rel(fig.hand);
  handMount.matrix.copy(H0.invert().multiply(D0));
  handMount.matrix.decompose(handMount.position, handMount.quaternion, handMount.scale);
  bones['hand.R'].add(handMount);
  if (fig.sword.parent === fig.hand) handMount.add(fig.sword);
  fig.hand = handMount;

  for (const [o, p, q] of saved) { o.position.copy(p); o.quaternion.copy(q); }
  fig.mesh = { inst, rig, rootInv, material };
}

// Per frame, after the drivers are posed: bones follow drivers; elbows/knees/feet hinge locally.
export function updateFighterMesh(fig) {
  const M = fig.mesh;
  if (!M) return;
  fig.root.updateMatrixWorld(true);
  M.rootInv.copy(fig.root.matrixWorld).invert();
  const hinge = fig.hinge;
  for (const e of M.rig) {
    const parentRel = e.parent ? e.parent.relNow : null;
    const d = e.K && driverOf(fig, e.n);
    if (d) {
      e.relNow.multiplyMatrices(M.rootInv, d.matrixWorld).multiply(e.K);
      if (parentRel) _m.copy(parentRel).invert().multiply(e.relNow); else _m.copy(e.relNow);
      _m.decompose(e.b.position, e.b.quaternion, e.b.scale);
    } else {
      e.b.position.copy(e.restPos);
      e.b.quaternion.copy(e.restQuat);
      const a = hinge[e.n];
      if (a) e.b.quaternion.multiply(_q.setFromAxisAngle(e.axis, a));
      e.b.updateMatrix();
      if (parentRel) e.relNow.multiplyMatrices(parentRel, e.b.matrix); else e.relNow.copy(e.b.matrix);
    }
  }
}

function driverOf(fig, n) {
  switch (n) {
    case 'hips': return fig.body;
    case 'spine': return fig.torso;
    case 'upperarm.R': return fig.armR;
    case 'upperarm.L': return fig.armL;
    case 'thigh.R': return fig.legs[0];
    case 'thigh.L': return fig.legs[1];
  }
  return null;
}
