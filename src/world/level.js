// Level layout as pure data + deterministic height functions. Shared by the simulation
// (collision, ground height, line of sight) and the renderer, so they can never disagree.
//
//   z  -160 ........ -72 ............ -33 ......... -12 ...... 9 .... 27
//      hillside path  | outer grounds  |  courtyard  |  dojo    | garden
//      stream+bridge  gate  tower,shrine  low wall     door        (phase 2)
import { config } from '../config.js';

// ---- deterministic value noise -------------------------------------------------
function hash(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// ---- layout ---------------------------------------------------------------------
export const LEVEL = {
  bounds: [-40, -160, 40, 28],
  compound: [-30.5, -72.5, 30.5, 28], // flattened to y = 0
  gateHalf: 3,
  outerWallZ: -72,
  innerWallZ: -33,
  streamZ: -110,
  streamHalf: 2.2,
  bridgeHalf: 1.6,
  spawn: { z: -152, yaw: 0 },
  tower: { x: -18, z: -55, half: 1.8, height: 4.2, ramp: { x: -18, half: 0.75, z0: -62.5, z1: -56.8 } },
  // Shrines: rest (F / Y) to heal, refill flasks and stars, reset the normal enemies and save. The
  // tablet text is shown in the shrine menu. x/z is where you stand; the shrine itself is 1.2 m north.
  shrines: [
    { id: 'hang', name: 'Schrein am Hang', x: -3.4, z: -146, text: 'Die Männer des Burgherrn Kagehara haben das Tal besetzt. Hinter ihren Wachen liegt das Dojo deines Meisters. Er hat nach dir geschickt. Geh leise, Schüler, und kämpfe nur, wenn du musst.' },
    { id: 'vorhof', name: 'Schrein im Vorhof', x: 20, z: -64, text: 'Kageharas Wachen kennen keinen Fremden. Der Meister hat dich gelehrt: Wer pariert, muss nicht fliehen. Wer die Haltung des Gegners bricht, beendet den Kampf mit einem Hieb.' },
    { id: 'innenhof', name: 'Schrein im Innenhof', x: -22, z: -24, text: 'Hinter der Tür wartet der Meister. Er wird dich nicht schonen: Wer an ihm nicht vorbeikommt, kommt an Kagehara nicht vorbei. Dies ist deine Prüfung.' },
  ],
  // Leaving the area: walk into the zone once its condition holds (trial = the master's trial passed).
  exits: [{ to: 'berg', x0: -1.6, z0: 25.2, x1: 1.6, z1: 27.2, needs: 'trial', label: 'Zum Bergpfad' }],
  grass: [
    // [x, z, radius] tall grass patches you can hide in when crouched
    [6, -92, 6], [-10, -126, 7], [10, -142, 6], [-20, -100, 5], [18, -118, 5], [-6, -84, 4.5],
    [-12, -62, 4.5], [8, -48, 5.5], [24, -40, 4], [-24, -40, 4.5], [14, -66, 3.5],
  ],
  rocks: [[-14, -88, 1.6], [15, -96, 1.3], [-25, -132, 2.2], [24, -145, 1.8], [3, -120, 1.0], [-30, -80, 2.0], [28, -104, 1.6]],
  trees: [], // filled below (pines along the hillside edges)
  enemies: [
    { kind: 'guard', x: -24, z: -55, yaw: Math.PI / 2, patrol: [[-24, -55], [-10, -55]] }, // walks under the watchtower
    { kind: 'guard', x: 20, z: -44, yaw: Math.PI, patrol: [[20, -44], [20, -60], [8, -60]] },
    { kind: 'guard', x: 0, z: -37, yaw: Math.PI, patrol: [[0, -37]] }, // watches the inner gate
    { kind: 'spear', x: 0, z: -22, yaw: Math.PI, patrol: [[0, -22]], rank: 'miniboss' }, // the courtyard guardian, before the dojo
    { kind: 'boss', x: 0, z: 3, yaw: Math.PI, patrol: [[0, 3]], dormant: true, rank: 'boss' }, // the master waits in the dojo: the trial
    { kind: 'archer', x: -18, z: -55, y: 4.2, yaw: 1.75, patrol: [[-18, -55]] }, // on the watchtower, watching the gate and the courtyard
    { kind: 'shield', x: 0, z: -14.4, yaw: Math.PI, patrol: [[0, -14.4]] }, // the last guard: before the dojo door
    { kind: 'guard', x: 1.2, z: -76, yaw: Math.PI, patrol: [[1.2, -76], [-1.2, -76]] }, // the gatekeeper, outside the outer gate
    { kind: 'dog', x: 14, z: -66, yaw: 0, patrol: [[14, -66], [14, -50], [6, -50]] }, // runs the east yard with the guards
  ],
};
for (let i = 0; i < 60; i++) {
  const z = -158 + i * 1.45;
  const side = i % 2 ? 1 : -1;
  const x = side * (27 + hash(i, 3) * 11);
  LEVEL.trees.push([x, z, 0.45]);
}

export const pathX = (z) => (z < -72 ? 7 * Math.sin((z + 72) * 0.045) : 0);
export const bridgeX = () => pathX(LEVEL.streamZ);

function terrainRaw(x, z) {
  let h = 3.2 * noise(x * 0.035 + 10, z * 0.035) + 1.2 * noise(x * 0.12, z * 0.12 + 5) - 2;
  h += Math.max(0, -72 - z) * 0.05; // the hill rises to the south
  // carve the path: flatter and slightly lower along it
  const dp = Math.abs(x - pathX(z));
  h -= (1 - smooth(1.5, 5, dp)) * 0.5;
  // stream channel
  const ds = Math.abs(z - LEVEL.streamZ);
  h -= (1 - smooth(0, 4.5, ds)) * 1.6;
  return h;
}

// Natural terrain height (no platforms). Flat 0 inside the compound, blended outside.
export function terrainHeight(x, z) {
  const [x0, z0, x1, z1] = LEVEL.compound;
  const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
  const d = Math.hypot(dx, dz);
  if (d <= 0) return 0;
  return terrainRaw(x, z) * smooth(0, 10, d);
}

// Raised walkable surfaces: watchtower top, its stairs, the bridge deck.
export function platforms() {
  const T = LEVEL.tower, r = T.ramp, bx = bridgeX();
  // the deck meets each bank at that bank's height, with an arch in between
  const yS = terrainHeight(bx, LEVEL.streamZ - 4.5) + 0.08, yN = terrainHeight(bx, LEVEL.streamZ + 4.5) + 0.08;
  return [
    { x0: T.x - T.half, z0: T.z - T.half, x1: T.x + T.half, z1: T.z + T.half, y0: T.height, y1: T.height, tag: 'tower' },
    { x0: r.x - r.half, z0: r.z0, x1: r.x + r.half, z1: r.z1, y0: 0, y1: T.height, tag: 'stairs' }, // rises along +z
    { x0: bx - LEVEL.bridgeHalf, z0: LEVEL.streamZ - 4.5, x1: bx + LEVEL.bridgeHalf, z1: LEVEL.streamZ + 4.5, y0: yS, y1: yN, arch: 0.6, tag: 'bridge' },
  ];
}

// Ground height under (x, z) for a body currently at height y: a platform only counts if you
// are already (nearly) at its level, so you can walk underneath the watchtower.
export function groundAt(x, z, y = 0, plats = null) {
  let g = terrainHeight(x, z);
  for (const p of plats || platforms()) {
    if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
    let py = p.y0 + (p.y1 - p.y0) * ((z - p.z0) / (p.z1 - p.z0));
    if (p.arch) py += p.arch * Math.sin(Math.PI * (z - p.z0) / (p.z1 - p.z0));
    if (y >= py - 0.6 && py > g) g = py;
  }
  return g;
}

// ---- world collision data for a mode ----------------------------------------------
// boxes: axis-aligned blockers {x0,z0,x1,z1,tag}; circles: {x,z,r}.
export function buildWorld(mode = 'duel') {
  if (mode === 'berg') return buildBergWorld();
  const A = config.arena;
  const [rx0, rz0, rx1, rz1] = A.room;
  const [gx0, , gx1, gz1] = A.garden;
  const t = 0.3;
  const boxes = [];
  const circles = A.pillars.map(([x, z]) => ({ x, z, r: A.pillarRadius }));
  const box = (x0, z0, x1, z1, tag = 'wall') => boxes.push({ x0, z0, x1, z1, tag });
  const level = mode === 'level';
  // dojo shell
  box(rx0 - t, rz0 - t, rx0, rz1 + t, 'dojo'); // west
  box(rx1, rz0 - t, rx1 + t, rz1 + t, 'dojo'); // east
  box(rx0, rz1, rx1, rz1 + t, 'backWall'); // breaks in phase 2
  if (level) {
    box(rx0, rz0 - t, -1.3, rz0, 'dojo'); box(1.3, rz0 - t, rx1, rz0, 'dojo'); // front wall with door
    box(-1.3, rz0 - t, 1.3, rz0, 'door'); // only solid once the boss fight starts
  } else {
    box(rx0, rz0 - t, rx1, rz0, 'dojo'); // closed front wall
  }
  // solid buildings flanking the dojo, and the garden walls
  box(rx1 + t, rz0 - t, gx1 + 0.5, A.garden[1], 'flank');
  box(gx0 - 0.5, rz0 - t, rx0 - t, A.garden[1], 'flank');
  box(gx0 - 0.5, A.garden[1], gx0, gz1 + 0.5, 'garden');
  box(gx1, A.garden[1], gx1 + 0.5, gz1 + 0.5, 'garden');
  box(gx0 - 0.5, gz1, gx1 + 0.5, gz1 + 0.5, 'garden');
  const rocks = A.gardenRocks.map(([x, z, r]) => ({ x, z, r, tag: 'gardenRock' }));
  circles.push(...rocks);

  let bounds = [gx0 - 0.5, rz0 - t, gx1 + 0.5, gz1 + 0.5];
  if (level) {
    const L = LEVEL;
    bounds = L.bounds.slice();
    const W = 30, g = L.gateHalf;
    // flanking blocks reach the compound side walls
    box(gx1 + 0.5, rz0 - t, W, gz1 + 0.5, 'flank'); box(-W, rz0 - t, gx0 - 0.5, gz1 + 0.5, 'flank');
    // compound walls
    box(-W - 0.5, L.outerWallZ - 0.5, -g, L.outerWallZ, 'outer'); box(g, L.outerWallZ - 0.5, W + 0.5, L.outerWallZ, 'outer');
    box(-W - 0.5, L.outerWallZ, -W, rz0, 'outer'); box(W, L.outerWallZ, W + 0.5, rz0, 'outer');
    box(-W, L.innerWallZ - 0.3, -g, L.innerWallZ, 'inner'); box(g, L.innerWallZ - 0.3, W, L.innerWallZ, 'inner');
    // stream, except under the bridge
    const bx = bridgeX();
    box(L.bounds[0], L.streamZ - L.streamHalf, bx - L.bridgeHalf, L.streamZ + L.streamHalf, 'stream');
    box(bx + L.bridgeHalf, L.streamZ - L.streamHalf, L.bounds[2], L.streamZ + L.streamHalf, 'stream');
    // watchtower legs + the shrine
    const T = L.tower;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) circles.push({ x: T.x + sx * (T.half - 0.2), z: T.z + sz * (T.half - 0.2), r: 0.22 });
    for (const s of L.shrines) circles.push({ x: s.x, z: s.z + 1.2, r: 0.9 });
    for (const [x, z, r] of L.rocks) circles.push({ x, z, r });
    for (const [x, z, r] of L.trees) circles.push({ x, z, r });
  }
  return { mode, bounds, boxes, circles, pits: [], plats: level ? platforms() : [], grass: level ? LEVEL.grass : [], wallBroken: false, doorSealed: false };
}

// ---- the mountain path (milestone 6) ---------------------------------------------------------
// A path heading north (+z) from the gate behind the dojo up to the mountain temple. It is a chain of
// sections, each walkable across [xa, xb]; beside a section is either cliff (a wall) or abyss
// (nothing: walk off and you fall). Bridges are sections with abyss on both sides. Ground is y = 0.
//   start path · bridge · rock ledge (abyss east) · narrow ledge · pass shrine · bandit camp ·
//   long bridge · temple steps · temple courtyard (the Oni)
export const BERG = {
  bounds: [-14, -3, 14, 186],
  spawn: { x: 0, z: 0.5, yaw: 0 },
  // [z0, z1, xa, xb, left, right, kind]
  sections: [
    [-3, 40, -4, 4, 'cliff', 'cliff', 'path'],
    [40, 56, -1.1, 1.1, 'abyss', 'abyss', 'bridge'],
    [56, 82, -6, 6, 'cliff', 'abyss', 'ledge'],
    [82, 98, -2, 2.5, 'cliff', 'abyss', 'ledge'],
    [98, 110, -5, 5, 'cliff', 'cliff', 'path'],
    [110, 134, -8, 8, 'cliff', 'cliff', 'camp'],
    [134, 150, -1.1, 1.1, 'abyss', 'abyss', 'bridge'],
    [150, 160, -3, 3, 'cliff', 'cliff', 'steps'],
    [160, 186, -11, 11, 'cliff', 'cliff', 'temple'],
  ],
  shrines: [
    { id: 'berg', name: 'Schrein am Bergpfad', x: 2.4, z: 8, text: 'Der Pfad führt hinauf zum Bergtempel. Dort hat sich ein Oni eingenistet, den Kagehara mit Reis und Sake gefügig hält. Räuber lauern an den Hängen, und auf den Felsbändern sind Schatten unterwegs, die keine Geräusche machen. Achte auf das Zeichen 危: einen Stoß fängst du mit einem Schritt nach vorn ab, einen Fegeschlag überspringst du.' },
    { id: 'pass', name: 'Schrein am Pass', x: 3.2, z: 101, text: 'Hinter dem Pass lagern die Bergräuber. Ihr Anführer Gonzō führt eine Naginata: lange Reichweite, weite Schwünge. Halte dich nah an ihm, und wenn er tief ausholt, spring.' },
    { id: 'tempel', name: 'Schrein vor dem Tempel', x: 2.2, z: 153, text: 'Im Tempelhof wartet der Oni mit seinem Kanabō. Jeder Schlag lässt sich parieren, doch er kostet viel Haltung. Wenn er wütend wird, schlägt er auf den Boden: Die Schockwelle überspringst du.' },
  ],
  exits: [{ to: 'dojo', x0: -2, z0: -3, x1: 2, z1: -1.6, needs: null, label: 'Zurück zum Dojo' }],
  rocks: [[-3.0, 16, 0.9], [3.0, 24, 1.0], [-3.2, 33, 0.8], [-4.6, 64, 1.1], [3.4, 72, 0.9], [-4.2, 106, 0.8], [-6.4, 116, 1.0], [6.6, 128, 1.1]],
  // the temple courtyard: crossing into it wakes the Oni and closes the gate behind you
  bossRoom: [-11, 161.5, 11, 186],
  gateZ: 160,
  enemies: [
    { kind: 'bandit', x: -1.5, z: 30, yaw: Math.PI, patrol: [[-1.5, 30], [1.8, 36]] },
    { kind: 'bandit', x: 2.4, z: 37.5, yaw: Math.PI, patrol: [[2.4, 37.5]] }, // at the bridgehead
    { kind: 'shinobi', x: -3.5, z: 68, yaw: Math.PI, patrol: [[-3.5, 68], [-3.5, 76]] },
    { kind: 'bandit', x: 2, z: 63, yaw: Math.PI, patrol: [[2, 63], [-1, 60]] },
    { kind: 'shinobi', x: 0.2, z: 95, yaw: Math.PI, patrol: [[0.2, 95], [0.2, 86]] },
    { kind: 'leader', x: 0, z: 125, yaw: Math.PI, patrol: [[0, 125]], rank: 'miniboss' },
    { kind: 'bandit', x: -5, z: 118, yaw: Math.PI / 2, patrol: [[-5, 118], [-5, 128]] },
    { kind: 'oni', x: 0, z: 178, yaw: Math.PI, dormant: true, rank: 'boss' },
  ],
};
// Is (x, z) over the abyss? (bridges and paths are not; the walls keep you off the cliffs)
export function overAbyss(x, z) {
  for (const s of BERG.sections) {
    if (z < s[0] || z >= s[1]) continue;
    if (x < s[2]) return s[4] === 'abyss';
    if (x > s[3]) return s[5] === 'abyss';
    return false;
  }
  return false;
}
// Ground under a body in the mountain area: 0 on the path, far below over the abyss (and once you
// have dropped below the ledge you keep falling).
export function bergGround(x, z, y = 0) {
  if (y < -0.6 || overAbyss(x, z)) return -60;
  return 0;
}
function buildBergWorld() {
  const B = BERG, boxes = [], circles = [], pits = [];
  const [X0, , X1] = B.bounds;
  for (const [z0, z1, xa, xb, l, r] of B.sections) {
    (l === 'cliff' ? boxes : pits).push({ x0: X0 - 1, z0, x1: xa, z1, tag: l });
    (r === 'cliff' ? boxes : pits).push({ x0: xb, z0, x1: X1 + 1, z1, tag: r });
  }
  // the temple gate: open until the fight with the Oni starts
  boxes.push({ x0: -3, z0: B.gateZ - 0.3, x1: 3, z1: B.gateZ + 0.3, tag: 'door' });
  for (const [x, z, r] of B.rocks) circles.push({ x, z, r });
  for (const s of B.shrines) circles.push({ x: s.x, z: s.z + 1.2, r: 0.9 });
  return { mode: 'berg', bounds: B.bounds.slice(), boxes, circles, pits, plats: [], grass: [], wallBroken: false, doorSealed: false };
}
// Ground height at (x, z) for any world (projectiles and bodies). y: the body's current height.
export function worldGround(world, x, z, y = 0) {
  if (world.mode === 'level') return groundAt(x, z, y, world.plats);
  if (world.mode === 'berg') return bergGround(x, z, y);
  return 0;
}

// Shrines and exits of the area a sim mode plays in (none in the practice duels).
export function areaOf(mode) { return mode === 'level' ? LEVEL : mode === 'berg' ? BERG : null; }

export function inGrass(world, x, z) {
  for (const [gx, gz, r] of world.grass) if ((x - gx) ** 2 + (z - gz) ** 2 < r * r) return true;
  return false;
}
