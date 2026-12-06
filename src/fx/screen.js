// Screen-space and world-space feedback: flash on deflect, red vignette when hurt / low health,
// perilous edge pulse, posture-break shockwave ring.
import * as THREE from 'three';
import { config } from '../config.js';

export function createScreenFx(scene, root) {
  const flashEl = root.querySelector('.flash');
  const vigEl = root.querySelector('.vignette');
  const perilEl = root.querySelector('.peril');
  let flash = 0, hurt = 0, peril = 0, pulseT = -1, pulseI = 0;
  const rings = [];
  const ringGeo = new THREE.RingGeometry(0.85, 1, 48);
  return {
    flash(amount, color) { flash = Math.max(flash, amount); flashEl.style.background = color; },
    hurt(amount) { hurt = Math.max(hurt, amount); },
    // Red edge that throbs a few times (config.fx.hitVignette) when you are hit.
    hitPulse(scale = 1) { pulseT = 0; pulseI = Math.min(1, config.fx.hitVignette.intensity * scale); },
    perilous() { peril = 1; },
    shockwave(at, color) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(at.x, 0.05, at.z);
      scene.add(m);
      rings.push({ m, t: 0 });
    },
    update(dt, vitalityRatio) {
      flash = Math.max(0, flash - dt * 4);
      hurt = Math.max(0, hurt - dt * 2);
      peril = Math.max(0, peril - dt * 1.6);
      flashEl.style.opacity = flash.toFixed(3);
      const low = vitalityRatio < 0.3 ? (0.3 - vitalityRatio) * 1.6 * (0.75 + 0.25 * Math.sin(performance.now() / 180)) : 0;
      let pulse = 0;
      if (pulseT >= 0) {
        const H = config.fx.hitVignette;
        pulseT += Math.min(dt, 1 / 30);
        const k = pulseT / Math.max(0.05, H.duration);
        if (k >= 1) pulseT = -1;
        else pulse = pulseI * (1 - k) * (0.55 + 0.45 * Math.cos(k * Math.PI * 2 * Math.max(1, H.pulses)));
      }
      vigEl.style.opacity = Math.min(1, Math.max(hurt, pulse) + low).toFixed(3);
      perilEl.style.opacity = (peril * (0.6 + 0.4 * Math.sin(performance.now() / 60))).toFixed(3);
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.t += dt;
        const s = 0.5 + r.t * 9;
        r.m.scale.setScalar(s);
        r.m.material.opacity = Math.max(0, 0.9 - r.t * 2.2);
        if (r.t > 0.45) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); }
      }
    },
  };
}
