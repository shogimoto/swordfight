// Placeholder fighters built from primitives, posed procedurally from simulation state.
// Animation is a pure function of (state, frame counters) so it never drifts from the sim.
import * as THREE from 'three';
import { config } from '../config.js';
import { lerp, clamp } from '../core/math.js';

// Sword-arm key poses: yaw (+ = toward the fighter's left), pitch (- = up), reach (m along forward), lean.
const POSES = {
  // Relaxed idle: arm hangs at the right side, wrist turns the blade forward and down (tip low, off to the side).
  // Sword in its scabbard: right arm hangs loose at the side.
  sheathed:{ yaw: -0.12, pitch: 1.4, reach: 0.0, lean: 0.0, twist: 0.0, crouch: 0 },
  // Hand on the hilt at the left hip (the moment of sheathing / drawing).
  hilt:    { yaw: 1.15, pitch: 1.0, reach: 0.12, lean: 0.05, twist: 0.25, crouch: 0, wrist: -0.6, wristYaw: 0.4 },
  rest:    { yaw: -0.3, pitch: 1.2, reach: 0.0, lean: 0.0, twist: 0.0, crouch: 0, wrist: -0.85, wristYaw: 0.15 },
  // Neutral arm used as a base by one-off state poses (hit reactions, dodge, kicks); no wrist turn.
  neutral: { yaw: -0.45, pitch: -0.55, reach: 0.0, lean: 0.0, twist: 0.0, crouch: 0 },
  guard:   { yaw: 0.55, pitch: -0.95, reach: 0.05, lean: 0.05, twist: 0.25, crouch: 0.05 },
  slashR:  { wind: { yaw: -2.0, pitch: -0.7, reach: -0.1, lean: -0.05, twist: -0.6 }, end: { yaw: 1.5, pitch: -0.05, reach: 0.15, lean: 0.18, twist: 0.6 } },
  slashL:  { wind: { yaw: 1.7, pitch: -0.9, reach: -0.1, lean: -0.05, twist: 0.6 }, end: { yaw: -1.6, pitch: 0.1, reach: 0.15, lean: 0.18, twist: -0.55 } },
  overhead:{ wind: { yaw: -0.15, pitch: -2.5, reach: -0.2, lean: -0.15, twist: 0.0 }, end: { yaw: 0.05, pitch: 0.75, reach: 0.25, lean: 0.35, twist: 0.0 } },
  rising:  { wind: { yaw: -1.2, pitch: 0.9, reach: 0.0, lean: 0.1, twist: -0.4 }, end: { yaw: 0.9, pitch: -1.6, reach: 0.1, lean: -0.05, twist: 0.4 } },
  thrust:  { wind: { yaw: -0.05, pitch: -0.1, reach: -0.55, lean: -0.15, twist: -0.5 }, end: { yaw: 0.0, pitch: 0.0, reach: 0.65, lean: 0.4, twist: 0.1 } },
  sweep:   { wind: { yaw: -2.2, pitch: 0.75, reach: 0.0, lean: 0.25, twist: -0.7, crouch: 0.35 }, end: { yaw: 2.0, pitch: 0.75, reach: 0.15, lean: 0.3, twist: 0.7, crouch: 0.35 } },
  grab:    { wind: { yaw: -0.6, pitch: -0.3, reach: -0.2, lean: 0.1, twist: -0.5, crouch: 0.15 }, end: { yaw: 0.3, pitch: -0.1, reach: 0.5, lean: 0.45, twist: 0.3, crouch: 0.1 } },
  stab:    { wind: { yaw: 0.0, pitch: -1.2, reach: 0.0, lean: 0.0, twist: 0 }, end: { yaw: 0.0, pitch: 0.95, reach: 0.4, lean: 0.45, twist: 0 } },
};

const BOSS_ANIM = { slashA: 'slashR', slashB: 'slashL', slashC: 'overhead', lunge: 'slashR', rising: 'rising', overhead: 'overhead', quick: 'slashL', thrust: 'thrust', sweep: 'sweep', delayed: 'overhead', grab: 'grab' };
const PLAYER_ANIM = ['slashR', 'slashL', 'overhead'];

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.0, ...extra });
}

export function createFigure({ robe, trim, skin = 0xc9a888, scale = 1, hat = false, scarf = null, strawHat = false }) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // lean/crouch
  root.add(body);

  const hakama = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 0.82, 10), mat(robe));
  hakama.position.y = 0.48;
  body.add(hakama);

  const torso = new THREE.Group();
  torso.position.y = 0.92;
  body.add(torso);
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.2, 0.6, 10), mat(robe));
  chest.position.y = 0.28;
  torso.add(chest);
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.1, 10), mat(trim));
  sash.position.y = 0.02;
  torso.add(sash);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), mat(skin));
  head.position.y = 0.72;
  torso.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(0x121214));
  hair.position.y = 0.74;
  hair.rotation.x = -0.25;
  torso.add(hair);
  if (hat) {
    const knot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.16, 6), mat(0x121214));
    knot.position.set(0, 0.88, -0.05);
    knot.rotation.x = -0.6;
    torso.add(knot);
  }
  if (strawHat) {
    const sh = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.22, 14), mat(0xb59a5e));
    sh.position.y = 0.92;
    torso.add(sh);
  }
  if (scarf) {
    const s = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.06, 6, 12), mat(scarf));
    s.position.y = 0.56; s.rotation.x = Math.PI / 2;
    torso.add(s);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.5), mat(scarf));
    tail.position.set(0.05, 0.5, -0.32); tail.rotation.x = 0.7;
    torso.add(tail);
  }

  // Right (sword) arm: pivot at the right shoulder (-X is the figure's right when facing +Z).
  const armR = new THREE.Group();
  armR.position.set(-0.27, 0.5, 0.05);
  torso.add(armR);
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.5, 6), mat(robe));
  upper.rotation.x = Math.PI / 2; upper.position.z = 0.22;
  armR.add(upper);
  const hand = new THREE.Group();
  hand.position.z = 0.48;
  armR.add(hand);
  const sword = new THREE.Group();
  hand.add(sword);
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 6), mat(0x1a1410));
  hilt.rotation.x = Math.PI / 2; hilt.position.z = 0.02;
  sword.add(hilt);
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.015, 10), mat(0x6b5a3a, { metalness: 0.6, roughness: 0.4 }));
  tsuba.rotation.x = Math.PI / 2; tsuba.position.z = 0.15;
  sword.add(tsuba);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: 0.9, roughness: 0.25, emissive: 0x000000 });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.045, 0.95), bladeMat);
  blade.position.z = 0.64;
  sword.add(blade);

  // Scabbard (saya) through the sash at the left hip, mouth forward, tip angled back and down.
  // The sword is re-parented into it while sheathed; its blade sits inside the saya.
  const sheath = new THREE.Group();
  sheath.position.set(0.19, 0.0, 0.16);
  sheath.rotation.set(0.38, Math.PI + 0.12, 0, 'YXZ');
  torso.add(sheath);
  const saya = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.062, 1.0), mat(0x17110d, { roughness: 0.45 }));
  saya.position.z = 0.64;
  sheath.add(saya);
  const kojiri = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.066, 0.04), mat(0x6b5a3a, { metalness: 0.6, roughness: 0.4 }));
  kojiri.position.z = 1.15;
  sheath.add(kojiri);

  // Left arm (supports the grip loosely).
  const armL = new THREE.Group();
  armL.position.set(0.27, 0.5, 0.05);
  torso.add(armL);
  const upperL = upper.clone();
  armL.add(upperL);

  // Legs.
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(0.11 * sx, 0.82, 0);
    body.add(leg);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.8, 6), mat(robe));
    shin.position.y = -0.4;
    leg.add(shin);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.22), mat(0x2a2420));
    foot.position.set(0, -0.8, 0.05);
    leg.add(foot);
    legs.push(leg);
  }

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.scale.setScalar(scale);

  const tipLocal = new THREE.Vector3(0, 0, 1.1);
  const baseLocal = new THREE.Vector3(0, 0, 0.2);
  return { root, body, hakama, torso, armR, armL, hand, sword, blade, bladeMat, legs, tipLocal, baseLocal, walkPhase: 0, sheath, sheathed: false, sheathT: 0 };
}

function mix(a, b, k) {
  const o = {};
  for (const key of ['yaw', 'pitch', 'reach', 'lean', 'twist', 'crouch', 'wrist', 'wristYaw']) o[key] = lerp(a[key] ?? 0, b[key] ?? 0, k);
  return o;
}
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const easeIn = (k) => k * k;

// Pose for an attack given frame counters.
function swingPose(anim, t, startup, active, recovery, hold = null) {
  const P = POSES[anim];
  if (hold && t < startup) {
    // delayed attack: rise quickly, freeze with the blade raised, then strike
    if (t < hold[0]) return mix(POSES.rest, P.wind, easeOut(t / hold[0]));
    if (t < hold[1]) { const q = Math.sin((t - hold[0]) * 0.25) * 0.04; return { ...P.wind, pitch: P.wind.pitch - 0.15 + q, lean: -0.25 }; }
    return mix({ ...P.wind, pitch: P.wind.pitch - 0.15, lean: -0.25 }, P.wind, (t - hold[1]) / (startup - hold[1]));
  }
  if (t < startup) return mix(POSES.rest, P.wind, easeOut(clamp(t / startup, 0, 1)));
  if (t < startup + active) return mix(P.wind, P.end, easeIn(clamp((t - startup + 1) / active, 0, 1)));
  return mix(P.end, POSES.rest, easeOut(clamp((t - startup - active) / recovery, 0, 1)));
}

function applyPose(fig, pose, extra = {}) {
  fig.armR.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ');
  fig.armR.position.z = 0.05 + pose.reach;
  fig.sword.rotation.set(pose.wrist || 0, pose.wristYaw || 0, 0, 'YXZ');
  fig.armL.rotation.set(pose.pitch * 0.7 + 0.3, pose.yaw * 0.5 - 0.6, 0, 'YXZ');
  fig.torso.rotation.set(pose.lean * 0.8, pose.twist, extra.roll || 0, 'YXZ');
  const cr = (pose.crouch || 0) + (extra.crouch || 0);
  fig.body.position.y = -cr * 0.5;
  fig.body.rotation.x = pose.lean * 0.25 + (extra.bodyPitch || 0);
  fig.hakama.scale.set(1, 1, 1); fig.hakama.position.y = 0.48;
  if (extra.sneak) {
    fig.body.position.y = -0.22;
    fig.hakama.scale.set(1.1, 0.75, 1.2); fig.hakama.position.y = 0.58; // skirt bunches up instead of sinking into the ground
    for (let i = 0; i < 2; i++) fig.legs[i].rotation.x = extra.sneak[i];
    return;
  }
  for (let i = 0; i < 2; i++) fig.legs[i].rotation.x = (extra.legs ? extra.legs[i] : 0) - cr * (i ? 0.9 : 0.4);
}

// Sheathing is presentation only (the sim never waits for it): out of combat the figure slides the
// sword back into its saya; any combat action draws it instantly (an iai draw).
const SHEATHE_DELAY = 1.2, SHEATHE_TIME = 0.35; // seconds of calm before sheathing, length of the motion
function setSheathed(fig, on) {
  if (fig.sheathed === on) return;
  fig.sheathed = on;
  (on ? fig.sheath : fig.hand).add(fig.sword);
}
// calm: whether the figure is out of combat this frame. Returns the pose to use (or the given one).
function sheathe(fig, calm, dt, pose) {
  if (!calm) { fig.sheathT = 0; setSheathed(fig, false); return pose; }
  fig.sheathT += dt;
  const k = (fig.sheathT - SHEATHE_DELAY) / SHEATHE_TIME;
  if (k <= 0) { setSheathed(fig, false); return pose; }
  const body = { lean: pose.lean ?? 0, crouch: pose.crouch ?? 0 };
  if (k < 0.7) { setSheathed(fig, false); return { ...mix(pose, POSES.hilt, easeOut(k / 0.7)), ...body }; }
  setSheathed(fig, true);
  return { ...mix(POSES.hilt, POSES.sheathed, clamp((k - 0.7) / 0.6, 0, 1)), ...body };
}

// Returns { pose, trail: bool, glow: 0..1 }
export function posePlayer(fig, p, { calm = false, dt = 1 / 60 } = {}) {
  const c = config.player;
  const walk = p.moveAmount > 0.05 && (p.state === 'free' || p.state === 'guard');
  if (walk) fig.walkPhase += 0.22 * p.moveAmount;
  const legs = walk ? [Math.sin(fig.walkPhase) * 0.6 * p.moveAmount, -Math.sin(fig.walkPhase) * 0.6 * p.moveAmount] : [0, 0];
  let pose = POSES.rest, extra = { legs }, trail = false;
  switch (p.state) {
    case 'attack': {
      const a = c.attacks[Math.min(p.combo, c.attacks.length - 1)];
      pose = swingPose(PLAYER_ANIM[p.combo] || 'slashR', p.t, a.startup, a.active, a.recovery);
      trail = p.t >= a.startup - 1 && p.t < a.startup + a.active + 3;
      break;
    }
    case 'guard': case 'blockstun': case 'deflectstun': {
      pose = POSES.guard;
      if (p.state !== 'guard') pose = mix(POSES.guard, { ...POSES.guard, pitch: -1.3, reach: -0.1, lean: -0.15 }, 1 - p.t / Math.max(1, p.stun));
      break;
    }
    case 'dodge': {
      pose = { ...POSES.neutral, lean: 0.25, crouch: 0.15 };
      extra.legs = [0.5, -0.4];
      break;
    }
    case 'air': case 'kick': {
      pose = { ...POSES.neutral, crouch: 0.0, pitch: -0.9 };
      extra.legs = p.state === 'kick' ? [-1.2, 0.3] : [0.5, 0.7];
      break;
    }
    case 'hitstun': case 'recoil':
      pose = { ...POSES.neutral, lean: -0.35, pitch: -1.2, yaw: 0.8 };
      break;
    case 'guardbroken':
      pose = { ...POSES.neutral, lean: 0.5, crouch: 0.35, pitch: 0.9, yaw: 0.2 };
      break;
    case 'mikiri':
      pose = { ...POSES.neutral, lean: 0.35, crouch: 0.25, pitch: 0.3 };
      extra.legs = [0.8, -0.3];
      break;
    case 'deathblow': {
      const k = p.t / c.deathblow.frames;
      pose = k < 0.35 ? mix(POSES.rest, POSES.stab.wind, easeOut(k / 0.35)) : k < 0.5 ? mix(POSES.stab.wind, POSES.stab.end, easeIn((k - 0.35) / 0.15)) : POSES.stab.end;
      break;
    }
    case 'land':
      pose = { ...POSES.neutral, crouch: 0.2 };
      break;
    case 'grabbed': {
      const k = p.t / Math.max(1, p.stun);
      pose = k < 0.5 ? { ...POSES.neutral, lean: -0.6, pitch: -1.4, yaw: 1.0 } : { ...POSES.neutral, lean: 0.6, crouch: 0.5, pitch: 0.8 };
      extra.bodyPitch = k < 0.5 ? -0.3 : 0.4;
      extra.legs = [0.6, -0.6];
      break;
    }
    case 'dead':
      pose = { ...POSES.neutral, lean: 0.4, crouch: 0.6, pitch: 1.0 };
      extra.bodyPitch = 0.3;
      break;
  }
  pose = sheathe(fig, calm && p.state === 'free', dt, pose);
  if (p.crouch) {
    // Sneaking: hips dropped low, back hunched forward, one knee nearly on the ground; short shuffling steps.
    pose = { ...pose, lean: Math.max(pose.lean ?? 0, 0.5), crouch: 0 };
    const sw = walk ? Math.sin(fig.walkPhase) * 0.3 * p.moveAmount : 0;
    extra.legs = null;
    extra.sneak = [-0.62 + sw, 0.55 - sw];
    extra.bodyPitch = (extra.bodyPitch || 0) + 0.08;
  }
  applyPose(fig, pose, extra);
  return { trail, glow: 0 };
}

export function poseBoss(fig, b, dt = 1 / 60) {
  const walk = b.state === 'approach' || b.state === 'strafe' || b.walking > 0;
  if (walk) fig.walkPhase += b.state === 'approach' ? 0.2 : b.walking > 0 && b.walking < 1.6 ? 0.11 : 0.14;
  const legs = walk ? [Math.sin(fig.walkPhase) * 0.6, -Math.sin(fig.walkPhase) * 0.6] : [0, 0];
  let pose = POSES.rest, extra = { legs }, trail = false, glow = 0;
  switch (b.state) {
    case 'attack': {
      const m = b.cfg.moves[b.moveName];
      pose = swingPose(BOSS_ANIM[b.moveName] || 'slashR', b.t, m.startup, m.active, m.recovery, m.hold);
      trail = b.t >= m.startup - 1 && b.t < m.startup + m.active + 3;
      // telegraph: blade glints during the last part of startup
      if (b.t < m.startup) glow = clamp((b.t - (m.startup - 10)) / 10, 0, 1);
      break;
    }
    case 'block':
      pose = POSES.guard;
      break;
    case 'dormant': // kneeling in meditation
      pose = { ...POSES.neutral, crouch: 0.7, pitch: 0.9, yaw: -0.2, lean: 0.05 };
      extra.legs = [1.5, 1.5];
      break;
    case 'investigate':
    case 'search':
      pose = mix(POSES.rest, POSES.guard, 0.5);
      break;
    case 'throw': {
      const k = b.t / Math.max(1, b.stun);
      pose = k < 0.5 ? { ...POSES.grab.end, twist: 0.3 + k } : mix({ ...POSES.grab.end, twist: 0.8 }, POSES.rest, (k - 0.5) * 2);
      break;
    }
    case 'hitstun':
      pose = { ...POSES.neutral, lean: -0.3, pitch: -1.1, yaw: 0.8 };
      break;
    case 'stagger':
      pose = { ...POSES.neutral, lean: -0.45, pitch: -1.6, yaw: 1.2, crouch: 0.1 };
      break;
    case 'broken':
      pose = { ...POSES.neutral, lean: 0.55, crouch: 0.4, pitch: 1.0, yaw: 0.4 };
      extra.legs = [0.6, -0.2];
      break;
    case 'deathblown': {
      const k = b.t / Math.max(1, b.stun);
      pose = { ...POSES.neutral, lean: 0.55 + k * 0.4, crouch: 0.4 + k * 0.4, pitch: 1.2, yaw: 0.4 };
      extra.legs = [1.2, 0.2];
      break;
    }
    case 'rest':
      pose = mix(POSES.rest, POSES.guard, 0.3);
      break;
    case 'dead':
      pose = { ...POSES.neutral, lean: 1.2, crouch: 0.9, pitch: 1.2 };
      extra.bodyPitch = 0.6;
      break;
  }
  // Unaware sentries and the meditating master keep their blades sheathed (dormant starts sheathed).
  if (b.state === 'dormant' && !fig.sheathed) { setSheathed(fig, true); fig.sheathT = 99; }
  if (b.state === 'dormant' || b.state === 'patrol') pose = sheathe(fig, true, dt, b.state === 'dormant' ? pose : POSES.rest);
  else sheathe(fig, false, dt, pose);
  applyPose(fig, pose, extra);
  return { trail, glow };
}

export function bladeWorld(fig, outBase, outTip) {
  fig.sword.updateWorldMatrix(true, false);
  outBase.copy(fig.baseLocal).applyMatrix4(fig.sword.matrixWorld);
  outTip.copy(fig.tipLocal).applyMatrix4(fig.sword.matrixWorld);
}
