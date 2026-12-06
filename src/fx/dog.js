// The guard dog: a small rig of primitives (no skinned mesh). Same view interface as a fighter figure
// (root, mesh.material for the hit flash, bladeMat, sword + tip/base for the trail) so main.js can
// treat it like any other enemy view. +Z is forward, the root sits at its feet.
import * as THREE from 'three';
import { config } from '../config.js';

const DOG_ANIM_LOW = { bite: 0.95, snap: 1, leap: 0.7 }; // how low each bite lands (your guard height)
export function dogAttackLow(b) { return b.state === 'attack' && b.moveName ? DOG_ANIM_LOW[b.moveName] ?? 1 : null; }

export function createDogFigure() {
  const fur = new THREE.MeshStandardMaterial({ color: 0x4a3526, roughness: 0.9 });
  const pale = new THREE.MeshStandardMaterial({ color: 0xb59a78, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.7 });
  const eye = new THREE.MeshStandardMaterial({ color: 0x1a0c06, emissive: 0x000000, roughness: 0.3 });
  const tooth = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.4 });
  const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };

  const root = new THREE.Group();
  const body = new THREE.Group(); // pivot over the hips/shoulders centre
  body.position.y = 0.52;
  root.add(body);
  const trunk = add(body, new THREE.CapsuleGeometry(0.16, 0.5, 4, 10), fur, 0, 0, 0);
  trunk.rotation.x = Math.PI / 2;
  const chest = add(body, new THREE.SphereGeometry(0.19, 10, 8), fur, 0, 0.02, 0.24);
  chest.scale.set(1, 1.05, 1);
  add(body, new THREE.SphereGeometry(0.12, 8, 6), pale, 0, -0.06, 0.32).scale.set(1, 1.1, 0.8); // pale chest patch

  // neck + head
  const neck = new THREE.Group();
  neck.position.set(0, 0.1, 0.36);
  body.add(neck);
  add(neck, new THREE.CylinderGeometry(0.08, 0.11, 0.24, 8), fur, 0, 0.08, 0.04).rotation.x = 0.6;
  const head = new THREE.Group();
  head.position.set(0, 0.2, 0.12);
  neck.add(head);
  add(head, new THREE.BoxGeometry(0.2, 0.17, 0.2), fur, 0, 0, 0);
  add(head, new THREE.BoxGeometry(0.11, 0.08, 0.15), fur, 0, -0.03, 0.16); // muzzle (upper)
  add(head, new THREE.BoxGeometry(0.05, 0.04, 0.03), dark, 0, -0.005, 0.24); // nose
  for (const s of [-1, 1]) {
    const ear = add(head, new THREE.ConeGeometry(0.045, 0.11, 4), fur, s * 0.065, 0.13, -0.03);
    ear.rotation.z = -s * 0.25;
    add(head, new THREE.SphereGeometry(0.018, 6, 4), eye, s * 0.055, 0.03, 0.1);
  }
  const jaw = new THREE.Group(); // lower jaw hinges open for a bite
  jaw.position.set(0, -0.07, 0.07);
  head.add(jaw);
  add(jaw, new THREE.BoxGeometry(0.09, 0.035, 0.15), pale, 0, -0.01, 0.08);
  for (const s of [-1, 1]) add(jaw, new THREE.ConeGeometry(0.008, 0.03, 4), tooth, s * 0.03, 0.02, 0.14);
  for (const s of [-1, 1]) add(head, new THREE.ConeGeometry(0.008, 0.03, 4), tooth, s * 0.03, -0.075, 0.21).rotation.x = Math.PI;
  // trail anchor in the mouth (bites leave no trail, but the interface wants one)
  const sword = new THREE.Group();
  sword.position.set(0, -0.05, 0.2);
  head.add(sword);

  // legs: a thigh and a shin each, so they fold for a crouch / leap
  const legs = [];
  for (const [x, z, front] of [[-0.1, 0.24, true], [0.1, 0.24, true], [-0.1, -0.26, false], [0.1, -0.26, false]]) {
    const hip = new THREE.Group();
    hip.position.set(x, -0.04, z);
    body.add(hip);
    add(hip, new THREE.CylinderGeometry(0.05, 0.04, 0.26, 6), front ? fur : fur, 0, -0.13, 0);
    const knee = new THREE.Group();
    knee.position.y = -0.26;
    hip.add(knee);
    add(knee, new THREE.CylinderGeometry(0.035, 0.03, 0.24, 6), fur, 0, -0.12, 0);
    add(knee, new THREE.BoxGeometry(0.06, 0.035, 0.09), dark, 0, -0.24, 0.02); // paw
    legs.push({ hip, knee, front });
  }
  const tail = new THREE.Group();
  tail.position.set(0, 0.06, -0.4);
  body.add(tail);
  add(tail, new THREE.CylinderGeometry(0.025, 0.045, 0.32, 6), fur, 0, 0.15, 0);

  return {
    dog: true, root, body, neck, head, jaw, legs, tail, sword,
    tipLocal: new THREE.Vector3(0, 0, 0.05), baseLocal: new THREE.Vector3(0, 0, 0),
    mesh: { material: fur }, flashMats: [fur, pale], bladeMat: eye,
    walkPhase: 0, wag: 0, dead: 0,
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOut = (k) => 1 - (1 - k) * (1 - k);

// Pose from the enemy's sim state. Returns { trail, glow } like poseBoss.
export function poseDog(fig, b, dt = 1 / 60) {
  const moving = b.state === 'approach' || b.state === 'strafe' || b.walking > 0;
  const speed = b.walking > 0 ? b.walking : b.state === 'approach' ? b.cfg.runSpeed : b.state === 'strafe' ? b.cfg.strafeSpeed : 0;
  const run = speed > 3.5;
  if (moving) fig.walkPhase += dt * (run ? 15 : 8);
  fig.wag += dt * (b.awareness === 'alerted' ? 6 : 12);
  const ph = fig.walkPhase;
  let bodyY = 0.52, bodyPitch = 0, roll = 0, neckPitch = 0, headPitch = 0, jaw = 0.05, tailUp = b.awareness === 'alerted' ? 0.2 : 0.9;
  const legRot = [0, 0, 0, 0], kneeRot = [0, 0, 0, 0];
  let glow = 0;

  if (moving && !['attack', 'dead', 'deathblown', 'broken', 'hitstun', 'stagger'].includes(b.state)) {
    const amp = run ? 0.75 : 0.4;
    // gallop: front pair together, hind pair together, out of phase; trot: diagonal pairs
    const off = run ? [0, 0.4, Math.PI, Math.PI + 0.4] : [0, Math.PI, Math.PI, 0];
    for (let i = 0; i < 4; i++) { legRot[i] = Math.sin(ph + off[i]) * amp; kneeRot[i] = Math.max(0, -Math.cos(ph + off[i])) * (fig.legs[i].front ? -0.6 : 0.7); }
    bodyY += Math.abs(Math.sin(ph)) * (run ? 0.06 : 0.02);
    bodyPitch = run ? Math.sin(ph) * 0.08 : 0;
  }
  if (b.awareness === 'alerted' && !moving && b.state !== 'attack') { neckPitch = 0.35; bodyY -= 0.04; jaw = 0.12 + Math.abs(Math.sin(fig.wag * 2)) * 0.05; } // low growling stance

  switch (b.state) {
    case 'attack': {
      const m = b.cfg.moves[b.moveName];
      if (!m) break;
      const t = b.t, s = m.startup, a = m.active;
      if (b.moveName === 'leap') {
        if (t < s) { const k = easeOut(t / s); bodyY -= 0.16 * k; bodyPitch = -0.2 * k; for (let i = 2; i < 4; i++) { legRot[i] = -0.6 * k; kneeRot[i] = 1.2 * k; } neckPitch = 0.3 * k; glow = k; }
        else if (t < s + a) {
          const k = (t - s + 1) / a;
          bodyY += Math.sin(k * Math.PI) * 0.55; bodyPitch = 0.25 - 0.5 * k;
          for (let i = 0; i < 2; i++) { legRot[i] = -1.1; kneeRot[i] = -0.3; }
          for (let i = 2; i < 4; i++) { legRot[i] = 0.9; kneeRot[i] = 0.2; }
          neckPitch = -0.2; jaw = 0.55;
        } else { const k = clamp((t - s - a) / 12, 0, 1); bodyY -= 0.12 * (1 - k); neckPitch = 0.3 * (1 - k); jaw = 0.1; }
      } else {
        if (t < s) { const k = easeOut(t / s); bodyY -= 0.1 * k; bodyPitch = -0.12 * k; neckPitch = 0.5 * k; headPitch = -0.3 * k; jaw = 0.15 + 0.35 * k; glow = k * 0.6; }
        else if (t < s + a) { neckPitch = -0.35; headPitch = 0.15; bodyPitch = 0.12; jaw = (t - s) < a / 2 ? 0.6 : 0.0; legRot[0] = legRot[1] = -0.35; }
        else { const k = clamp((t - s - a) / Math.max(1, m.recovery), 0, 1); neckPitch = -0.35 * (1 - k); jaw = 0.0; }
      }
      break;
    }
    case 'hitstun': case 'stagger': {
      const k = clamp(b.t / Math.max(1, b.stun), 0, 1);
      roll = Math.sin(k * Math.PI) * (b.state === 'stagger' ? 0.45 : 0.25); bodyY -= 0.08 * (1 - k); neckPitch = -0.4 * (1 - k); jaw = 0.4 * (1 - k);
      tailUp = -0.2;
      break;
    }
    case 'broken': bodyY = 0.3; neckPitch = 0.6; tailUp = -0.6; for (let i = 0; i < 4; i++) { legRot[i] = i < 2 ? -1.1 : 1.0; kneeRot[i] = i < 2 ? 0.5 : -0.4; } break;
    case 'deathblown': case 'dead': {
      fig.dead = Math.min(1, fig.dead + dt * 3);
      const k = easeOut(fig.dead);
      roll = 1.45 * k; bodyY = 0.52 - 0.32 * k; neckPitch = 0.4 * k; tailUp = -0.4; jaw = 0.2;
      for (let i = 0; i < 4; i++) { legRot[i] = (i < 2 ? -0.4 : 0.4) * k; kneeRot[i] = 0.2 * k; }
      break;
    }
  }
  if (b.state !== 'dead' && b.state !== 'deathblown') fig.dead = 0;

  fig.body.position.y = bodyY;
  fig.body.rotation.set(bodyPitch, 0, roll, 'YXZ');
  fig.neck.rotation.x = neckPitch;
  fig.head.rotation.x = headPitch - neckPitch * 0.5;
  fig.jaw.rotation.x = jaw;
  fig.tail.rotation.set(-tailUp, Math.sin(fig.wag) * (b.awareness === 'alerted' ? 0.15 : 0.5), 0);
  for (let i = 0; i < 4; i++) { fig.legs[i].hip.rotation.x = legRot[i]; fig.legs[i].knee.rotation.x = kneeRot[i]; }
  fig.bladeMat.emissive.setRGB(glow * 0.8, glow * 0.1, 0); // eyes flare red as it commits to a bite
  return { trail: false, glow: 0 };
}

