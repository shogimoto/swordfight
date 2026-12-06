// Placeholder fighters built from primitives, posed procedurally from simulation state.
// Animation is a pure function of (state, frame counters) so it never drifts from the sim.
import * as THREE from 'three';
import { config } from '../config.js';
import { lerp, clamp } from '../core/math.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { whenFighterReady, attachFighterMesh, updateFighterMesh } from './fighterMesh.js';

// Sword-arm key poses: yaw (+ = toward the fighter's left), pitch (- = up), reach (m along forward), lean.
const POSES = {
  // Relaxed idle: arm hangs at the right side, wrist turns the blade forward and down (tip low, off to the side).
  // Sword in its scabbard: right arm hangs loose at the side.
  sheathed:{ yaw: -0.12, pitch: 1.4, reach: 0.0, lean: 0.0, twist: 0.0, crouch: 0, lPitch: 1.2, lYaw: 0.05 }, // left hand rests on the saya
  // Hand on the hilt at the left hip (the moment of sheathing / drawing).
  hilt:    { yaw: 1.15, pitch: 1.0, reach: 0.12, lean: 0.05, twist: 0.25, crouch: 0, wrist: -0.6, wristYaw: 0.4 },
  rest:    { yaw: -0.3, pitch: 1.2, reach: 0.0, lean: 0.0, twist: 0.0, crouch: 0, wrist: -0.85, wristYaw: 0.15 },
  // Neutral arm used as a base by one-off state poses (hit reactions, dodge, kicks); no wrist turn.
  neutral: { yaw: -0.45, pitch: -0.55, reach: 0.0, lean: 0.0, twist: 0.0, crouch: 0 },
  guard:   { yaw: 0.55, pitch: -0.95, reach: 0.05, lean: 0.05, twist: 0.25, crouch: 0.05 },
  // Low guard: blade angled forward and down across the body, to meet a spear point or a low cut.
  // The player's guard blends toward it by the height of the incoming weapon (see posePlayer).
  guardLow:{ yaw: 0.1, pitch: 0.5, reach: 0.18, lean: 0.18, twist: 0.05, crouch: 0.3, wrist: 0.2 },        // straight ahead
  guardLowL:{ yaw: 0.75, pitch: 0.5, reach: 0.15, lean: 0.18, twist: 0.35, crouch: 0.3, wrist: 0.2 },      // your left side
  guardLowR:{ yaw: -0.65, pitch: 0.55, reach: 0.12, lean: 0.16, twist: -0.35, crouch: 0.32, wrist: 0.25 }, // your right side
  slashR:  { wind: { yaw: -2.0, pitch: -0.7, reach: -0.1, lean: -0.05, twist: -0.6 }, end: { yaw: 1.5, pitch: -0.05, reach: 0.15, lean: 0.18, twist: 0.6 } },
  slashL:  { wind: { yaw: 1.7, pitch: -0.9, reach: -0.1, lean: -0.05, twist: 0.6 }, end: { yaw: -1.6, pitch: 0.1, reach: 0.15, lean: 0.18, twist: -0.55 } },
  overhead:{ wind: { yaw: -0.15, pitch: -2.5, reach: -0.2, lean: -0.15, twist: 0.0 }, end: { yaw: 0.05, pitch: 0.75, reach: 0.25, lean: 0.35, twist: 0.0 } },
  rising:  { wind: { yaw: -1.2, pitch: 0.9, reach: 0.0, lean: 0.1, twist: -0.4 }, end: { yaw: 0.9, pitch: -1.6, reach: 0.1, lean: -0.05, twist: 0.4 } },
  thrust:  { wind: { yaw: -0.05, pitch: -0.1, reach: -0.55, lean: -0.15, twist: -0.5 }, end: { yaw: 0.0, pitch: 0.0, reach: 0.65, lean: 0.4, twist: 0.1 } },
  sweep:   { wind: { yaw: -2.2, pitch: 0.75, reach: 0.0, lean: 0.25, twist: -0.7, crouch: 0.35 }, end: { yaw: 2.0, pitch: 0.75, reach: 0.15, lean: 0.3, twist: 0.7, crouch: 0.35 } },
  grab:    { wind: { yaw: -0.6, pitch: -0.3, reach: -0.2, lean: 0.1, twist: -0.5, crouch: 0.15 }, end: { yaw: 0.3, pitch: -0.1, reach: 0.5, lean: 0.45, twist: 0.3, crouch: 0.1 } },
  stab:    { wind: { yaw: 0.0, pitch: -1.2, reach: 0.0, lean: 0.0, twist: 0 }, end: { yaw: 0.0, pitch: 0.95, reach: 0.4, lean: 0.45, twist: 0 } },
};

// Spear fighter (look.weapon = 'spear'): the shaft runs along the hand's forward axis, so the arm's
// yaw/pitch aim the spear. Her own stances and swings; the sim's move names pick them.
const SPEAR = {
  // combat stance (kamae): spear low and level at the hip, point toward you
  rest:   { yaw: 0.3, pitch: 0.28, reach: 0.0, lean: 0.06, twist: 0.45, crouch: 0.14 },
  guard:  { yaw: 0.75, pitch: -0.45, reach: 0.05, lean: 0.02, twist: 0.35, crouch: 0.1, wristYaw: -0.9 },
  // out of combat: spear upright at her side, butt near the ground
  calm:   { yaw: -0.4, pitch: 1.15, reach: 0.0, lean: 0.0, twist: 0.0, crouch: 0, wrist: -2.68, wristYaw: 0 },
  jab:    { wind: { yaw: 0.35, pitch: 0.3, reach: -0.3, lean: -0.05, twist: 0.6, crouch: 0.16 }, end: { yaw: 0.05, pitch: 0.32, reach: 0.5, lean: 0.35, twist: 0.05, crouch: 0.16 } },
  thrust: { wind: { yaw: 0.45, pitch: 0.2, reach: -0.5, lean: -0.2, twist: 0.9, crouch: 0.3 }, end: { yaw: 0.0, pitch: 0.06, reach: 0.75, lean: 0.55, twist: -0.1, crouch: 0.22 } },
  swing:  { wind: { yaw: -1.9, pitch: 0.2, reach: -0.05, lean: 0.0, twist: -0.75, crouch: 0.1 }, end: { yaw: 1.7, pitch: 0.15, reach: 0.1, lean: 0.15, twist: 0.75, crouch: 0.1 } },
  sweep:  { wind: { yaw: -2.2, pitch: 0.75, reach: 0.0, lean: 0.25, twist: -0.85, crouch: 0.45 }, end: { yaw: 2.2, pitch: 0.75, reach: 0.15, lean: 0.3, twist: 0.85, crouch: 0.45 } },
  slam:   { wind: { yaw: 0.0, pitch: -1.7, reach: -0.25, lean: -0.2, twist: 0.1 }, end: { yaw: 0.0, pitch: 0.55, reach: 0.25, lean: 0.4, twist: 0.0, crouch: 0.15 } },
};
const SPEAR_ANIM = { jab: 'jab', jab2: 'jab', thrust: 'thrust', swing: 'swing', swing2: 'swing', sweep: 'sweep', slam: 'slam' };
// Where each swing ends up, for the player's guard: 0 = high (overhead, head height), 1 = low (legs).
const ATTACK_LOW = {
  spear: { jab: 1, thrust: 0.9, swing: 0.8, sweep: 1, slam: 0 },
  sword: { slashR: 0.25, slashL: 0.25, overhead: 0, rising: 0.5, thrust: 0.6, sweep: 1, grab: 0.4, stab: 0.6 },
};
// How low the attack an enemy has just started will land (known from its first frame, so the
// guard can drop before a quick low jab arrives). null when it is not attacking.
export function attackLow(fig, b) {
  if (b.state !== 'attack' || !b.moveName) return null;
  if (fig.spear) return ATTACK_LOW.spear[SPEAR_ANIM[b.moveName]] ?? 0.5;
  return ATTACK_LOW.sword[BOSS_ANIM[b.moveName] || 'slashR'] ?? 0.25;
}

const BOSS_ANIM = { jab: 'thrust', jab2: 'thrust', bash: 'thrust', chop: 'overhead', slashA: 'slashR', slashB: 'slashL', slashC: 'overhead', lunge: 'slashR', rising: 'rising', overhead: 'overhead', quick: 'slashL', thrust: 'thrust', sweep: 'sweep', delayed: 'overhead', grab: 'grab', feint: 'overhead', leapCut: 'overhead', smash: 'overhead', swipe: 'slashR', back: 'slashL', ram: 'thrust', reap: 'sweep', slam: 'overhead', stomp: 'overhead' };
const PLAYER_ANIM = ['slashR', 'slashL', 'overhead'];

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.0, ...extra });
}

export function createFigure(look) {
  const { scale = 1 } = look;
  // Invisible driver skeleton, posed procedurally from sim state (see applyPose). The skinned body
  // from fighter.glb copies it every frame (fighterMesh.js); the sword and saya hang off it directly.
  const root = new THREE.Group();
  const body = new THREE.Group(); // lean/crouch, pivots at the feet
  root.add(body);
  const torso = new THREE.Group();
  torso.position.y = 0.92;
  body.add(torso);
  // Right (sword) arm: pivot at the right shoulder (-X is the figure's right when facing +Z); at zero
  // rotation it points straight forward (+Z).
  const armR = new THREE.Group();
  armR.position.set(-0.27, 0.5, 0.05);
  torso.add(armR);
  const hand = new THREE.Group();
  hand.position.z = 0.48;
  armR.add(hand);
  const armL = new THREE.Group();
  armL.position.set(0.27, 0.5, 0.05);
  torso.add(armL);
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(0.11 * sx, 0.82, 0);
    body.add(leg);
    legs.push(leg);
  }

  // Sword: grip + guard share one mesh, the blade has its own material (telegraph glint).
  const spear = look.weapon === 'spear' || look.weapon === 'naginata'; // polearms share the spear's stances
  const kanabo = look.weapon === 'kanabo';
  const sword = new THREE.Group();
  hand.add(sword);
  sword.add((spear ? swordParts.shaft : kanabo ? swordParts.club : swordParts.hilt).clone());
  // the "blade" carries the telegraph glint: the spear head, the naginata's curved blade, the club's iron studs
  const bladeMat = new THREE.MeshStandardMaterial({ color: kanabo ? 0x5a5a60 : 0xd8dde6, metalness: 0.9, roughness: 0.25, emissive: 0x000000 });
  const blade = new THREE.Mesh(look.weapon === 'naginata' ? swordParts.naginataGeo : spear ? swordParts.yariGeo : kanabo ? swordParts.studGeo : swordParts.bladeGeo, bladeMat);
  sword.add(blade);
  if (look.horns) { // the Oni: two horns on the brow
    for (const sx of [-1, 1]) {
      const h = new THREE.Mesh(swordParts.hornGeo, swordParts.hornMat);
      h.position.set(0.06 * sx, 0.74, 0.06); h.rotation.set(-0.35, 0, -0.35 * sx);
      torso.add(h);
    }
  }

  // Scabbard (saya) through the sash at the left hip, mouth forward, tip angled back and down.
  // The sword is re-parented into it while sheathed; its blade sits inside the saya.
  const sheath = new THREE.Group();
  sheath.position.set(0.19, 0.0, 0.16);
  sheath.rotation.set(0.38, Math.PI + 0.12, 0, 'YXZ');
  torso.add(sheath);
  if (!spear && !kanabo) sheath.add(swordParts.saya.clone()); // polearms and the club have no scabbard
  const bow = look.weapon === 'bow' ? makeBow(armL) : null; // the archer: bow in the left hand
  const shield = look.shield ? makeShield(armL) : null; // the shield-bearer: tate on the left forearm

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.scale.setScalar(scale);

  const tipLocal = new THREE.Vector3(0, 0, spear ? 2.38 : kanabo ? 1.45 : 1.1);
  const baseLocal = new THREE.Vector3(0, 0, spear ? 1.85 : kanabo ? 0.5 : 0.2);
  const fig = { spear, kanabo, bow, shield, bowDraw: 0, meleeT: 0, root, body, torso, armR, armL, hand, sword, blade, bladeMat, legs, tipLocal, baseLocal, walkPhase: 0, sheath, sheathed: false, sheathT: 0, hinge: {}, mesh: null };
  whenFighterReady(() => attachFighterMesh(fig, look));
  return fig;
}

// Yumi-like bow held in the left hand: an arc (limbs up and down, bulging toward the target), a
// string whose middle follows fig.bowDraw, and an arrow on the string while aiming.
export const ARROW_LEN = 0.85;
const arrowGeo = (() => {
  const shaft = new THREE.CylinderGeometry(0.006, 0.006, ARROW_LEN, 4); shaft.rotateX(Math.PI / 2); shaft.translate(0, 0, ARROW_LEN / 2);
  const head = new THREE.ConeGeometry(0.014, 0.07, 4); head.rotateX(Math.PI / 2); head.translate(0, 0, ARROW_LEN + 0.03);
  const f1 = new THREE.BoxGeometry(0.002, 0.03, 0.12); f1.translate(0, 0.012, 0.08);
  const f2 = new THREE.BoxGeometry(0.03, 0.002, 0.12); f2.translate(0.012, 0, 0.08);
  return mergeGeos([shaft, head, f1, f2], [0x8a6a44, 0x9aa0a8, 0xe8e2d4, 0xe8e2d4]);
})();
const arrowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
export function makeArrowMesh() { const m = new THREE.Mesh(arrowGeo, arrowMat); m.castShadow = true; return m; } // points along +Z
// Shuriken: a flat four-pointed steel star (lies in the XZ plane, spins about Y).
let shurikenGeo = null;
const shurikenMat = new THREE.MeshStandardMaterial({ color: 0xb8c0cc, metalness: 0.85, roughness: 0.3, emissive: 0x20242c });
export function makeShurikenMesh() {
  if (!shurikenGeo) {
    const s = new THREE.Shape(), R = 0.13, r = 0.035;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, rr = i % 2 ? r : R;
      i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    s.holes.push(new THREE.Path().absarc(0, 0, 0.012, 0, Math.PI * 2, true));
    shurikenGeo = new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false });
    shurikenGeo.rotateX(Math.PI / 2); shurikenGeo.translate(0, 0.004, 0);
  }
  const m = new THREE.Mesh(shurikenGeo, shurikenMat); m.castShadow = true; return m;
}
function makeBow(armL) {
  const R = 0.78, arc = Math.PI * 0.72;
  const g = new THREE.TorusGeometry(R, 0.013, 5, 18, arc);
  g.rotateZ(-arc / 2); g.rotateY(-Math.PI / 2); g.translate(0, 0, -R); // grip at the origin, limbs up/down, belly toward +Z
  const bow = new THREE.Group();
  bow.position.z = 0.5; // in the left hand
  armL.add(bow);
  bow.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.5 })));
  const tipY = R * Math.sin(arc / 2), tipZ = R * Math.cos(arc / 2) - R;
  const pos = new Float32Array([0, tipY, tipZ, 0, 0, tipZ, 0, -tipY, tipZ]);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const string = new THREE.Line(sg, new THREE.LineBasicMaterial({ color: 0xd8d0bc }));
  bow.add(string);
  const nocked = makeArrowMesh(); nocked.material = arrowMat.clone(); nocked.visible = false; bow.add(nocked); // own material: the release glint
  bow.userData = { string, pos, tipZ, nocked };
  return bow;
}
function updateBow(fig) {
  const u = fig.bow.userData, k = fig.bowDraw;
  const z = u.tipZ - 0.5 * k; // the string's middle drawn back toward the archer
  u.pos[5] = z; u.string.geometry.attributes.position.needsUpdate = true;
  u.nocked.visible = k > 0.02;
  u.nocked.position.set(0.02, 0, z);
}

// Tall wooden hand shield (tate) on the left forearm: planks, dark battens, a red crest.
const shieldParts = (() => {
  const board = new THREE.BoxGeometry(0.6, 1.05, 0.05);
  const b1 = new THREE.BoxGeometry(0.64, 0.06, 0.03); b1.translate(0, 0.33, 0.035);
  const b2 = new THREE.BoxGeometry(0.64, 0.06, 0.03); b2.translate(0, -0.33, 0.035);
  const crest = new THREE.CylinderGeometry(0.13, 0.13, 0.012, 14); crest.rotateX(Math.PI / 2); crest.translate(0, 0.05, 0.03);
  return new THREE.Mesh(mergeGeos([board, b1, b2, crest], [0x6e5238, 0x2a2018, 0x2a2018, 0x9a2a20]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
})();
function makeShield(armL) {
  const g = new THREE.Group();
  g.position.set(0.02, -0.05, 0.62); // held by its grip, the board just beyond the fist (the hand stays behind it)
  g.add(shieldParts.clone());
  armL.add(g);
  return g;
}

// Shared sword / saya geometry (merged per material: one draw call each).
const swordParts = (() => {
  const grip = new THREE.CylinderGeometry(0.022, 0.022, 0.26, 6); grip.rotateX(Math.PI / 2); grip.translate(0, 0, 0.02);
  const guard = new THREE.CylinderGeometry(0.055, 0.055, 0.015, 10); guard.rotateX(Math.PI / 2); guard.translate(0, 0, 0.15);
  const hilt = new THREE.Mesh(mergeGeos([grip, guard], [0x1a1410, 0x6b5a3a]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 }));
  const bladeGeo = new THREE.BoxGeometry(0.012, 0.045, 0.95); bladeGeo.translate(0, 0, 0.64);
  const s1 = new THREE.BoxGeometry(0.036, 0.062, 1.0); s1.translate(0, 0, 0.64);
  const s2 = new THREE.BoxGeometry(0.04, 0.066, 0.04); s2.translate(0, 0, 1.15);
  const saya = new THREE.Mesh(mergeGeos([s1, s2], [0x17110d, 0x6b5a3a]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }));
  // spear: dark lacquered shaft with a butt cap and a collar, straight su-yari head (the "blade")
  const sh = new THREE.CylinderGeometry(0.018, 0.022, 2.8, 7); sh.rotateX(Math.PI / 2); sh.translate(0, 0, 0.6);
  const cap = new THREE.CylinderGeometry(0.024, 0.024, 0.07, 7); cap.rotateX(Math.PI / 2); cap.translate(0, 0, -0.8);
  const col = new THREE.CylinderGeometry(0.026, 0.022, 0.1, 8); col.rotateX(Math.PI / 2); col.translate(0, 0, 1.98);
  const shaft = new THREE.Mesh(mergeGeos([sh, cap, col], [0x2a1a14, 0x6b5a3a, 0x6b5a3a]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }));
  const yariGeo = new THREE.ConeGeometry(0.032, 0.36, 4); yariGeo.rotateX(Math.PI / 2); yariGeo.scale(1, 0.45, 1); yariGeo.translate(0, 0, 2.2);
  // naginata: a long curved blade on the same shaft
  const nag = new THREE.BoxGeometry(0.012, 0.05, 0.62); nag.translate(0, 0, 0.31);
  const np = nag.attributes.position;
  for (let i = 0; i < np.count; i++) { const z = np.getZ(i); np.setY(i, np.getY(i) + 0.22 * (z / 0.62) ** 2); } // curve up toward the tip
  nag.translate(0, 0, 1.98);
  const naginataGeo = nag;
  // kanabō: a long iron-bound club, thin at the grip and thick toward the end, with studs
  const cg = new THREE.CylinderGeometry(0.11, 0.045, 1.55, 8); cg.rotateX(Math.PI / 2); cg.translate(0, 0, 0.62);
  const club = new THREE.Mesh(mergeGeos([cg], [0x2a1c14]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2 }));
  const studs = [];
  for (let i = 0; i < 5; i++) for (let k = 0; k < 6; k++) {
    const z = 0.75 + i * 0.16, a = k / 6 * Math.PI * 2 + i * 0.5, rr = 0.06 + 0.05 * ((z + 0.15) / 1.55);
    const st = new THREE.ConeGeometry(0.025, 0.06, 4); st.rotateZ(-Math.PI / 2); st.rotateY(0); st.translate(rr + 0.02, 0, 0);
    st.rotateZ(a); st.translate(0, 0, z); studs.push(st);
  }
  const studGeo = mergeGeometries(studs);
  const hornGeo = new THREE.ConeGeometry(0.035, 0.2, 6); hornGeo.translate(0, 0.1, 0);
  const hornMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.5 });
  return { hilt, bladeGeo, saya, shaft, yariGeo, naginataGeo, club, studGeo, hornGeo, hornMat };
})();

function mergeGeos(geos, colors) {
  const parts = geos.map((g, i) => {
    const ng = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(colors[i]);
    const col = new Float32Array(ng.attributes.position.count * 3);
    for (let k = 0; k < col.length; k += 3) { col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b; }
    ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
    ng.deleteAttribute('uv');
    return ng;
  });
  return mergeGeometries(parts);
}

function mix(a, b, k) {
  const o = { lPitch: b.lPitch ?? a.lPitch, lYaw: b.lYaw ?? a.lYaw };
  if (a.lPitch != null || b.lPitch != null) { a = { lBlend: a.lPitch != null ? 1 : 0, ...a }; b = { lBlend: b.lPitch != null ? 1 : 0, ...b }; }
  for (const key of ['yaw', 'pitch', 'reach', 'lean', 'twist', 'crouch', 'wrist', 'wristYaw', 'lBlend']) o[key] = lerp(a[key] ?? 0, b[key] ?? 0, k);
  return o;
}
const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const easeIn = (k) => k * k;

// Pose for an attack given frame counters.
function swingPose(anim, t, startup, active, recovery, hold = null, set = POSES) {
  const P = set[anim], REST = set.rest;
  if (hold && t < startup) {
    // delayed attack: rise quickly, freeze with the blade raised, then strike
    if (t < hold[0]) return mix(REST, P.wind, easeOut(t / hold[0]));
    if (t < hold[1]) { const q = Math.sin((t - hold[0]) * 0.25) * 0.04; return { ...P.wind, pitch: P.wind.pitch - 0.15 + q, lean: -0.25 }; }
    return mix({ ...P.wind, pitch: P.wind.pitch - 0.15, lean: -0.25 }, P.wind, (t - hold[1]) / (startup - hold[1]));
  }
  if (t < startup) return mix(REST, P.wind, easeOut(clamp(t / startup, 0, 1)));
  if (t < startup + active) return mix(P.wind, P.end, easeIn(clamp((t - startup + 1) / active, 0, 1)));
  return mix(P.end, REST, easeOut(clamp((t - startup - active) / recovery, 0, 1)));
}

function applyPose(fig, pose, extra = {}) {
  fig.armR.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ');
  fig.armR.position.z = 0.05 + pose.reach;
  fig.sword.rotation.set(pose.wrist || 0, pose.wristYaw || 0, 0, 'YXZ');
  // Left arm loosely follows the sword arm (two-handed grip feel) unless the pose places it.
  const lb = pose.lBlend ?? (pose.lPitch != null ? 1 : 0);
  fig.armL.rotation.set(lerp(pose.pitch * 0.7 + 0.3, pose.lPitch ?? 0, lb), lerp(pose.yaw * 0.5 - 0.6, pose.lYaw ?? 0, lb), 0, 'YXZ');
  fig.torso.rotation.set(pose.lean * 0.8, pose.twist, extra.roll || 0, 'YXZ');
  const cr = (pose.crouch || 0) + (extra.crouch || 0);
  const h = fig.hinge;
  // Elbows bend a little more when the arm is drawn back; the hand counter-rotates so the sword
  // keeps the exact orientation the pose asks for.
  const hang = clamp((pose.pitch - 0.7) / 0.6, 0, 1); // arms hanging at the side stay nearly straight
  h['forearm.R'] = -((0.3 + Math.max(0, -(pose.reach || 0)) * 0.9) * (1 - hang * 0.8));
  h['hand.R'] = -h['forearm.R'];
  h['forearm.L'] = -lerp(0.55, 0.3, lb);
  h['hand.L'] = 0.3;
  if (extra.sneak) {
    fig.body.position.y = -extra.sneak.drop;
    fig.body.rotation.x = pose.lean * 0.25 + (extra.bodyPitch || 0);
    fig.body.rotation.y = 0;
    for (let i = 0; i < 2; i++) fig.legs[i].rotation.x = extra.sneak.thigh[i];
    for (let i = 0; i < 2; i++) h[i ? 'shin.L' : 'shin.R'] = extra.sneak.knee[i];
  } else {
    fig.body.position.y = -cr * 0.42;
    fig.body.rotation.x = pose.lean * 0.25 + (extra.bodyPitch || 0);
    fig.body.rotation.y = extra.spin || 0; // the whirlwind art turns the whole body once round
    for (let i = 0; i < 2; i++) {
      fig.legs[i].rotation.x = (extra.legs ? extra.legs[i] : 0) - cr * (i ? 0.9 : 0.5);
      // knees take up the crouch so the feet stay near the floor; a little flex while striding
      h[i ? 'shin.L' : 'shin.R'] = cr * (i ? 1.5 : 1.0) + Math.max(0, extra.legs ? extra.legs[i] : 0) * 0.6;
    }
  }
  for (let i = 0; i < 2; i++) {
    const n = i ? 'L' : 'R';
    h['foot.' + n] = -(fig.legs[i].rotation.x + h['shin.' + n] + fig.body.rotation.x) * 0.8;
  }
  updateFighterMesh(fig);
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
// guardLow: 0 = the incoming weapon is high (or none), 1 = it comes in low (spear thrust at hip
// height); the guard pose eases toward that height so the blade meets the attack.
// guardSide: -1 = the weapon comes at your left, +1 = at your right (low guard turns to meet it).
// where the left arm would be without a throw (same formula as applyPose)
const LREST = (pose) => ({ lPitch: pose.lPitch ?? pose.pitch * 0.7 + 0.3, lYaw: pose.lYaw ?? pose.yaw * 0.5 - 0.6 });
export function posePlayer(fig, p, { calm = false, dt = 1 / 60, guardLow = 0, guardSide = 0 } = {}) {
  const k = Math.min(1, dt * 30); // ~1/30 s to settle
  fig.guardLow = (fig.guardLow || 0) + (guardLow - (fig.guardLow || 0)) * k;
  fig.guardSide = (fig.guardSide || 0) + (guardSide - (fig.guardSide || 0)) * k;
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
      const sd = fig.guardSide;
      const low = sd >= 0 ? mix(POSES.guardLow, POSES.guardLowR, sd) : mix(POSES.guardLow, POSES.guardLowL, -sd);
      const g = mix(POSES.guard, low, fig.guardLow);
      pose = g;
      // blade knocked back (up and toward you) by the impact, settling over the stun
      if (p.state !== 'guard') pose = mix(g, { ...g, pitch: g.pitch - 0.35, reach: -0.1, lean: g.lean - 0.2 }, 1 - p.t / Math.max(1, p.stun));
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
    case 'hitstun': {
      // Hit: a flinch that must never read as a guard. The sword arm is flung out low to your
      // right, the body twists away and rocks back, knees give; then it eases back to rest.
      const k = clamp(p.t / Math.max(1, p.stun), 0, 1);
      const flinch = { yaw: -1.0, pitch: 1.1, reach: -0.15, lean: -0.6, twist: -0.7, crouch: 0.25, wrist: 0.35, wristYaw: 0.2, lPitch: -0.2, lYaw: 0.9 };
      pose = k < 0.15 ? mix(POSES.rest, flinch, easeOut(k / 0.15)) : mix(flinch, POSES.rest, easeIn((k - 0.15) / 0.85));
      extra.roll = 0.18 * (1 - k);
      extra.legs = [-0.35 * (1 - k), 0.25 * (1 - k)];
      break;
    }
    case 'recoil': // your own swing bounced off a guard: the blade is knocked up and back
      pose = { ...POSES.neutral, lean: -0.35, pitch: -1.2, yaw: 0.8 };
      break;
    case 'guardbroken':
      pose = { ...POSES.neutral, lean: 0.5, crouch: 0.35, pitch: 0.9, yaw: 0.2 };
      break;
    case 'art': {
      const art = c.arts[p.artName];
      if (!art) break;
      if (p.artName === 'whirl') {
        // low crouch with the blade drawn back to the left, then one full turn with the blade level
        const s = art.strikes[0], t = p.t;
        const wind = { yaw: 2.0, pitch: 0.35, reach: -0.05, lean: 0.3, twist: 0.8, crouch: 0.4 };
        const flat = { yaw: -1.3, pitch: 0.15, reach: 0.25, lean: 0.25, twist: -0.4, crouch: 0.35 };
        if (t < s.at) pose = mix(POSES.rest, wind, easeOut(t / s.at));
        else if (t < s.at + s.active) { const k = (t - s.at + 1) / s.active; pose = mix(wind, flat, easeOut(Math.min(1, k * 2))); extra.spin = -Math.PI * 2 * easeInOut(k); }
        else pose = mix(flat, POSES.rest, easeOut(clamp((t - s.at - s.active) / (art.frames - s.at - s.active), 0, 1)));
        trail = t >= s.at - 1 && t < s.at + s.active + 2;
        extra.legs = [0.5, -0.5];
      } else {
        // two overhead cuts: the second rises straight out of the first
        const [s1, s2] = art.strikes, t = p.t, O = POSES.overhead;
        const heavyWind = { ...O.wind, pitch: O.wind.pitch - 0.2, lean: -0.25 };
        const low = { ...O.end, crouch: 0.3, lean: 0.45 };
        if (t < s1.at) pose = mix(POSES.rest, heavyWind, easeOut(t / s1.at));
        else if (t < s1.at + s1.active) pose = mix(heavyWind, low, easeIn((t - s1.at + 1) / s1.active));
        else if (t < s2.at) pose = mix(low, heavyWind, easeOut(clamp((t - s1.at - s1.active) / (s2.at - s1.at - s1.active), 0, 1)));
        else if (t < s2.at + s2.active) pose = mix(heavyWind, { ...low, crouch: 0.4, lean: 0.55 }, easeIn((t - s2.at + 1) / s2.active));
        else pose = mix({ ...low, crouch: 0.4, lean: 0.55 }, POSES.rest, easeOut(clamp((t - s2.at - s2.active) / (art.frames - s2.at - s2.active), 0, 1)));
        trail = (t >= s1.at - 1 && t < s1.at + s1.active + 2) || (t >= s2.at - 1 && t < s2.at + s2.active + 2);
        extra.legs = [0.6, -0.35];
      }
      break;
    }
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
  pose = sheathe(fig, calm && p.state === 'free' && p.throwT < 0, dt, pose);
  if (p.throwT >= 0) {
    // shuriken: the free left hand cocks back by the ear, then flicks forward
    const S = config.shuriken, t = p.throwT;
    const r = LREST(pose), cock = { lPitch: -2.2, lYaw: 0.7 }, fling = { lPitch: -0.25, lYaw: -0.35 };
    let from, to, k;
    if (t < S.startup) { from = r; to = cock; k = easeOut(t / S.startup); }
    else if (t < S.startup + 3) { from = cock; to = fling; k = (t - S.startup + 1) / 3; }
    else { from = fling; to = r; k = easeOut(clamp((t - S.startup - 3) / (S.frames - S.startup - 3), 0, 1)); }
    pose = { ...pose, lPitch: lerp(from.lPitch, to.lPitch, k), lYaw: lerp(from.lYaw, to.lYaw, k), lBlend: 1 };
  }
  if (p.crouch) {
    // Sneaking: hips dropped low, back hunched forward, one knee nearly on the ground; short shuffling steps.
    pose = { ...pose, lean: Math.max(pose.lean ?? 0, 0.5), crouch: 0 };
    const sw = walk ? Math.sin(fig.walkPhase) * 0.3 * p.moveAmount : 0;
    extra.sneak = { drop: 0.3, thigh: [-1.0 + sw, 0.05 - sw], knee: [1.5 - sw * 0.5, 1.6 + sw * 0.5] };
    extra.bodyPitch = (extra.bodyPitch || 0) + 0.08;
  }
  applyPose(fig, pose, extra);
  return { trail, glow: 0 };
}

const LEGS_STILL = new Set(['yielded', 'dead', 'deathblown', 'broken', 'stagger', 'hitstun', 'throw', 'block', 'aim', 'dormant']);
export function poseBoss(fig, b, dt = 1 / 60) {
  // only a living, standing enemy walks (corpses and the reeling keep their legs still)
  const walk = (b.state === 'approach' || b.state === 'strafe' || b.walking > 0) && !LEGS_STILL.has(b.state);
  if (walk) fig.walkPhase += b.state === 'approach' ? 0.2 : b.walking > 0 && b.walking < 1.6 ? 0.11 : 0.14;
  const legs = walk ? [Math.sin(fig.walkPhase) * 0.6, -Math.sin(fig.walkPhase) * 0.6] : [0, 0];
  let pose = POSES.rest, extra = { legs }, trail = false, glow = 0;
  switch (b.state) {
    case 'attack': {
      const m = b.cfg.moves[b.moveName];
      pose = fig.spear ? swingPose(SPEAR_ANIM[b.moveName] || 'jab', b.t, m.startup, m.active, m.recovery, m.hold, SPEAR)
        : swingPose(BOSS_ANIM[b.moveName] || 'slashR', b.t, m.startup, m.active, m.recovery, m.hold);
      trail = b.t >= m.startup - 1 && b.t < m.startup + m.active + 3;
      // telegraph: blade glints during the last part of startup
      if (b.t < m.startup) glow = clamp((b.t - (m.startup - 10)) / 10, 0, 1);
      break;
    }
    case 'block':
      pose = fig.spear ? SPEAR.guard : POSES.guard;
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
    case 'yielded': // the master after the trial: kneeling, blade lowered
      pose = { ...POSES.neutral, lean: 0.6, crouch: 0.75, pitch: 1.35, yaw: 0.2, wrist: -0.6 };
      extra.legs = [1.2, 0.2];
      break;
    case 'rest':
      pose = fig.spear ? mix(SPEAR.rest, SPEAR.guard, 0.2) : mix(POSES.rest, POSES.guard, 0.3);
      break;
    case 'dead':
      pose = { ...POSES.neutral, lean: 1.2, crouch: 0.9, pitch: 1.2 };
      extra.bodyPitch = 0.6;
      break;
  }
  if (fig.shield) {
    // Shield-bearer: the left arm holds the shield square in front while he fights, raises it to
    // block, shoves it forward in the bash, swings wide when he reels, and lowers it on patrol.
    const calm = b.state === 'patrol' || b.state === 'dormant';
    let L;
    if (calm) L = { lPitch: 1.05, lYaw: 0.15 };
    else if (b.state === 'block') L = { lPitch: -0.3, lYaw: -0.55 };
    else if (b.state === 'hitstun' || b.state === 'stagger' || b.state === 'broken' || b.state === 'deathblown' || b.state === 'dead') L = { lPitch: 0.55, lYaw: 0.95 };
    else if (b.state === 'attack' && b.moveName === 'bash') L = { lPitch: -0.15, lYaw: -0.35 };
    else L = { lPitch: -0.12, lYaw: -0.5 };
    if (b.state === 'attack' && b.moveName === 'bash') pose = { ...pose, lean: (pose.lean || 0) + 0.25 };
    pose = { ...pose, ...L, lBlend: 1 };
  }
  if (fig.bow) {
    // The archer: sword only while fighting up close; otherwise it stays in the saya and the
    // right hand draws the bow. aim: left arm points at you (bow), right hand pulls to the cheek.
    if (b.state === 'attack' || b.state === 'block') fig.meleeT = 2;
    fig.meleeT = Math.max(0, fig.meleeT - dt);
    const melee = fig.meleeT > 0 || b.state === 'attack';
    setSheathed(fig, !melee);
    let draw = 0;
    if (b.state === 'aim') {
      const D = b.cfg.bow.drawFrames;
      draw = clamp((b.t - 8) / Math.max(1, D - 18), 0, 1);
      const ap = -(b.aimPitch || 0); // + = aiming down
      pose = { yaw: 1.25, pitch: -0.25 + ap * 0.8, reach: -0.15 - 0.15 * draw, lean: -0.05, twist: -0.75, crouch: 0.08, lPitch: ap - 0.05, lYaw: 0.8 };
      extra.legs = [0.25, -0.25];
    } else if (!melee && (b.state === 'idle' || b.state === 'approach' || b.state === 'strafe' || b.state === 'rest')) {
      pose = { yaw: 0.6, pitch: 0.9, reach: 0, lean: 0, twist: -0.3, crouch: 0.04, lPitch: 0.2, lYaw: 0.5 }; // bow ready, low
    } else if (!melee && (b.state === 'patrol' || b.state === 'dormant' || b.state === 'investigate' || b.state === 'search')) {
      pose = { ...POSES.sheathed, lPitch: 1.1, lYaw: 0.1 }; // bow hangs at his side
    }
    fig.bowDraw += (draw - fig.bowDraw) * Math.min(1, dt * (draw > fig.bowDraw ? 12 : 30));
    updateBow(fig);
    applyPose(fig, pose, extra);
    return { trail, glow: b.state === 'aim' ? clamp((b.t - (b.cfg.bow.drawFrames - 14)) / 10, 0, 1) : glow };
  }
  if (b.state === 'aim' && !fig.bow) {
    // a shinobi winds up a throw: left hand back past the ear, then whips forward on release
    const k = clamp(b.t / Math.max(1, b.cfg.bow.drawFrames), 0, 1);
    pose = { ...mix(POSES.guard, POSES.rest, 0.4), lPitch: -1.6 + k * 0.4, lYaw: 0.9 - k * 0.5, lBlend: 1, twist: 0.4 * k };
    applyPose(fig, pose, { legs: [0.3, -0.3] });
    return { trail: false, glow: clamp((b.t - (b.cfg.bow.drawFrames - 10)) / 8, 0, 1) };
  }
  if (fig.spear) {
    // no scabbard: unaware she carries the spear upright; in a fight, idle and walking use her stance
    const calm = b.state === 'dormant' || b.state === 'patrol';
    if (calm) pose = { ...SPEAR.calm, crouch: pose.crouch ?? 0 };
    else if (pose === POSES.rest) pose = SPEAR.rest;
    else if (b.state === 'investigate' || b.state === 'search') pose = mix(SPEAR.calm, SPEAR.rest, 0.6);
    applyPose(fig, pose, extra);
    return { trail, glow };
  }
  if (fig.kanabo) { // the Oni carries its club; sitting it rests the club across its knees
    applyPose(fig, pose, extra);
    return { trail, glow };
  }
  // Unaware sentries and the meditating master keep their blades sheathed (dormant starts sheathed).
  if (b.state === 'dormant' && !fig.sheathed) { setSheathed(fig, true); fig.sheathT = 99; }
  if (b.state === 'dormant' || b.state === 'patrol') pose = sheathe(fig, true, dt, b.state === 'dormant' ? pose : POSES.rest);
  else sheathe(fig, false, dt, pose);
  if (fig.shield && (b.state === 'dormant' || b.state === 'patrol')) pose = { ...pose, lPitch: 1.05, lYaw: 0.15, lBlend: 1 }; // shield lowered at his side
  applyPose(fig, pose, extra);
  return { trail, glow };
}

export function bladeWorld(fig, outBase, outTip) {
  fig.sword.updateWorldMatrix(true, false);
  outBase.copy(fig.baseLocal).applyMatrix4(fig.sword.matrixWorld);
  outTip.copy(fig.tipLocal).applyMatrix4(fig.sword.matrixWorld);
}
