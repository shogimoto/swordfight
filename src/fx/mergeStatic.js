// Performance: bake static meshes that share a material into one mesh (one draw call per material
// instead of one per box). Only plain meshes with stock materials are merged; anything animated,
// toggled or shader-driven is left alone (mark extra exclusions with userData.dynamic = true).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const stockCompile = THREE.Material.prototype.onBeforeCompile;

export function mergeStatic(parent, { candidates = null, exclude = new Set(), cell = 60 } = {}) {
  parent.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert();
  const groups = new Map();
  const list = [];
  const visit = (o) => {
    if (exclude.has(o) || o.userData.dynamic) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && o.material.onBeforeCompile === stockCompile && o.visible) list.push(o);
    for (const c of o.children) visit(c);
  };
  for (const o of candidates || parent.children) visit(o);
  // merge per material *and* per spatial cell, so frustum culling still skips what is off screen
  const wp = new THREE.Vector3();
  for (const m of list) {
    m.getWorldPosition(wp);
    const key = `${m.material.uuid}|${m.castShadow}|${m.receiveShadow}|${Math.floor(wp.x / cell)},${Math.floor(wp.z / cell)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  let removed = 0, added = 0;
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      return g;
    });
    const withColor = geos.filter((g) => g.attributes.color).length;
    if (withColor && withColor !== geos.length) continue; // mixed attribute sets: leave as is
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, meshes[0].material);
    mesh.castShadow = meshes[0].castShadow; mesh.receiveShadow = meshes[0].receiveShadow;
    mesh.name = 'merged:' + (meshes[0].material.name || meshes[0].material.type);
    parent.add(mesh);
    for (const m of meshes) { m.parent.remove(m); m.geometry.dispose(); removed++; }
    added++;
  }
  return { removed, added };
}
