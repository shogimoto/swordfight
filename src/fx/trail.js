// Sword trail ribbon: last N blade (base, tip) samples as a fading triangle strip.
import * as THREE from 'three';

export function createTrail(scene, color = 0xffffff, samples = 14) {
  const pos = new Float32Array(samples * 2 * 3);
  const alpha = new Float32Array(samples * 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('a', new THREE.BufferAttribute(alpha, 1));
  const idx = [];
  for (let i = 0; i < samples - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color(color) } },
    vertexShader: 'attribute float a; varying float va; void main(){ va=a; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 color; varying float va; void main(){ gl_FragColor=vec4(color*va, va); }',
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const hist = [];
  return {
    dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); },
    push(base, tip, on) {
      if (on) hist.unshift({ b: base.clone(), t: tip.clone(), life: 1 });
      for (const h of hist) h.life -= on ? 0.07 : 0.2;
      while (hist.length > samples || (hist.length && hist[hist.length - 1].life <= 0)) hist.pop();
      for (let i = 0; i < samples; i++) {
        const h = hist[Math.min(i, hist.length - 1)];
        const o = i * 6;
        if (!h) { alpha[i * 2] = alpha[i * 2 + 1] = 0; continue; }
        pos[o] = h.b.x; pos[o + 1] = h.b.y; pos[o + 2] = h.b.z;
        pos[o + 3] = h.t.x; pos[o + 4] = h.t.y; pos[o + 5] = h.t.z;
        const a = i < hist.length ? Math.max(0, h.life) * (1 - i / samples) * 0.55 : 0;
        alpha[i * 2] = a * 0.15; alpha[i * 2 + 1] = a;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.a.needsUpdate = true;
    },
  };
}
