// ============================================================================
//  DOJO — tunable values. Every timing value is in SIMULATION FRAMES (60 Hz).
//  1 frame = 16.7 ms.  6 frames = 100 ms.  30 frames = 0.5 s.  60 frames = 1 s.
//  Speeds are metres per second, angles are degrees.
//
//  In the running game press Tab or F2 (or `) to open the tweak panel, or click the Tweak button: changes
//  apply instantly and "Copy JSON" gives you the edited values to paste back here.
// ============================================================================

// Bumped by the tweak panel so derived values (Easy mode) are rebuilt.
export const configMeta = { version: 0 };

export const config = {
  input: {
    bufferFrames: 8, // how long an attack/dodge/jump press is remembered while you are busy
    deflectBufferFrames: 5, // same, for deflect (kept short so a buffered deflect isn't mistimed)
    mouseSensitivity: 0.0025,
    padLookSpeed: 3.2, // rad/s at full stick
    padDeadzone: 0.18,
    padLookCurve: 1.6,  // response curve for the camera stick: 1 = linear, higher = finer aim near the centre
    padPitchScale: 0.6, // vertical camera speed relative to horizontal
    padInvertY: false,
    padTriggerThreshold: 0.35, // how far RT/LT must be pulled to count as a press
    padRumble: true,    // controller vibration on hits, deflects and deathblows (where the browser supports it)
  },

  combat: {
    hitstop: {
      perfectDeflect: 7,
      block: 3,
      hitPlayer: 6,
      hitBoss: 4,
      postureBreak: 14,
      deathblow: 16,
      mikiri: 12,
      jumpKick: 8,
    },
    // Perfect deflect: attacker takes the move's deflectPosture, defender takes this fraction of postureDmg.
    perfectDeflectSelfPosture: 0.2,
    // Plain block (outside the perfect window): defender takes this fraction of postureDmg.
    blockSelfPosture: 1.0,
    // Clean hit on the player: posture damage as a fraction of postureDmg (plus vitality damage).
    hitSelfPosture: 0.5,
    guardArc: 140, // you can only guard attacks coming from within this frontal arc
    shake: { perfectDeflect: 0.08, block: 0.04, hit: 0.18, postureBreak: 0.25, deathblow: 0.35 },
  },

  player: {
    radius: 0.4,
    maxVitality: 100,
    maxPosture: 100,
    moveSpeed: 5.0,
    lockedMoveSpeed: 3.8,
    guardMoveSpeed: 1.6,
    crouchSpeed: 2.0,
    turnRate: 720, // deg/s
    postureRegen: {
      delay: 45, // frames after taking posture damage before regen starts
      perSecond: 14, // at full vitality
      lowVitalityMult: 0.25, // regen multiplier at 0 vitality (lerps to 1.0 at full)
      guardMult: 1.75, // regen multiplier while holding guard
    },
    deflect: {
      perfectWindow: 10, // frames at the start of a guard press that count as a PERFECT deflect
      spamWindow: 24, // re-pressing within this many frames of the last press...
      spamPenalty: 3, // ...shrinks the next perfect window by this many frames (stacks)
      minWindow: 3,
      penaltyDecay: 40, // frames without pressing to fully forgive spam
      cancelAttackFrom: 0, // deflect can cancel your own attack recovery from this recovery frame
    },
    blockstun: 12,
    perfectDeflectStun: 6,
    hitstun: 24,
    guardBreakStun: 75,
    recoilStun: 34, // when the boss deflects your attack
    dodge: {
      frames: 22,
      speed: 8.5,
      invulnFrom: 2,
      invulnTo: 11,
      forwardDot: 0.6, // how directly at the boss a step must be to count as "forward" (mikiri)
    },
    mikiri: {
      window: 14, // a forward step's first N frames convert a perilous thrust into a mikiri counter
      postureDmg: 55,
      frames: 30, // length of the counter animation (you are invulnerable); she staggers for staggerFrames
      attackFrom: 14, // from this frame of the counter an attack press (also one made earlier in it) strikes at once
    },
    jump: {
      velocity: 7.2,
      gravity: 22,
      airControl: 0.6,
      landingLag: 5,
    },
    jumpKick: {
      window: 34, // frames after hopping a sweep during which pressing jump again kicks the boss
      range: 3.6,
      postureDmg: 40,
      bounce: 5.5,
    },
    attacks: [
      // startup/active/recovery in frames. chainFrom: first frame (counted from attack start) where the next hit can start.
      { startup: 7, active: 4, recovery: 15, chainFrom: 13, range: 2.3, arc: 110, damage: 7, postureDmg: 7, lunge: 2.4 },
      { startup: 8, active: 4, recovery: 15, chainFrom: 14, range: 2.3, arc: 110, damage: 7, postureDmg: 7, lunge: 2.4 },
      { startup: 11, active: 5, recovery: 24, chainFrom: 99, range: 2.5, arc: 120, damage: 11, postureDmg: 11, lunge: 3.2 },
    ],
    deathblow: { range: 3.0, frames: 72 },
    // Combat arts: hold deflect and press attack (overhead) or throw (whirlwind). Each has its own cooldown.
    // strikes: frame `at` from the start, `active` frames long; each enemy is hit at most once per strike.
    arts: {
      whirl: { // spinning slash all around you: clears space, hits everyone close
        frames: 52, cooldown: 300, lunge: 1.2,
        strikes: [{ at: 14, active: 12, range: 2.8, arc: 360, damage: 14, postureDmg: 16 }],
        blockPostureMult: 0.6, // fraction of postureDmg a guarding enemy takes
      },
      cleave: { // two-hit overhead: slow, but crushes guards
        frames: 66, cooldown: 360, lunge: 2.6,
        strikes: [
          { at: 18, active: 4, range: 2.6, arc: 70, damage: 10, postureDmg: 30 },
          { at: 40, active: 5, range: 2.7, arc: 70, damage: 14, postureDmg: 42 },
        ],
        blockPostureMult: 1.0,
      },
    },
  },

  // Healing flasks: R / D-pad up. Refilled when you rest at a shrine.
  flask: {
    charges: 3,       // flasks you carry
    heal: 45,         // health restored by one flask
    frames: 46,       // drinking animation (you walk slowly and can't guard meanwhile)
    healAt: 26,       // frame of the animation at which the health comes back (a hit before it wastes the flask)
    moveMult: 0.35,   // walking speed while drinking, as a fraction of normal
  },

  // Campaign progress: points from bosses and mini-bosses, spent at a shrine on combat arts.
  progress: {
    bossPoints: 2,
    minibossPoints: 1,
    whirlCost: 1,
    cleaveCost: 2,
    restRadius: 2.4,   // how close to a shrine you must be to rest (F / Y)
    restSafeRange: 14, // you can't rest while an alerted enemy is this close
    fallDeathY: -5,    // falling into the abyss on the mountain path: dead once your feet are this far below the path
  },

  // Shuriken: throw with E / X (Square). Limited stars; pick stuck ones up again, the shrine refills them.
  shuriken: {
    ammo: 12,         // stars you carry (and the refill amount)
    startup: 6,       // frames from the press until the star leaves your hand
    frames: 20,       // whole throw animation
    cooldown: 16,     // frames after a throw before the next one
    speed: 34,        // m/s
    life: 50,         // frames before a miss drops out of the air
    aimRange: 24,     // auto-aim reaches enemies this far away ...
    aimCone: 50,      // ... within this many degrees of where you face / the camera looks
    damage: 4,
    postureDmg: 9,
    blockedPosture: 4, // posture an enemy takes when he blocks a star
    flinchFrames: 18, // a clean hit on a non-attacking enemy makes him flinch (stops a bow draw)
    hitRadius: 0.35,
    pickupRadius: 1.1, // walk over a stuck star to pick it up
    stuckFrames: 1200, // how long stuck stars stay
  },

  boss: {
    name: 'Kuroba Sōen · Meister der Mondlichthalle',
    radius: 0.5,
    maxVitality: 220,
    maxPosture: 140,
    walkSpeed: 2.6,
    runSpeed: 5.4,
    strafeSpeed: 1.9,
    turnRate: 300, // deg/s when not attacking
    postureRegen: { delay: 50, perSecond: 11, lowVitalityMult: 0.2, guardMult: 1.0 },
    blockPostureMult: 0.55, // posture the boss takes when he blocks your hit (fraction of your postureDmg)
    deflectAfterBlocks: 4, // after this many consecutive blocked hits he deflects the next one and counters
    spamPunish: { windowFrames: 90, presses: 6 }, // this many attack presses inside the window -> instant deflect + counter
    hitstun: 16,
    armorWhileAttacking: true, // your hits damage him mid-string but don't interrupt
    brokenFrames: 200, // deathblow window after posture break
    brokenRecoverPosture: 0.5,
    staggerFrames: 46, // after mikiri / jump-kick
    deathblowsToKill: 2,
    ai: {
      thinkEvery: 10,
      closeRange: 2.8,
      midRange: 6.0,
      attackChance: 0.38, // per think when a string is available
      strafeFrames: [40, 90],
      afterStringRest: [18, 46],
      turtleWindow: 150, // look-back frames for turtling
      turtleRatio: 0.65, // fraction of that window spent guarding near him counts as turtling
      turtlePerilousMult: 3.0,
      afterHitRetaliate: 0.6, // chance to answer immediately after hitstun
      backOff: 0.6, // while circling closer than closeRange - 0.8 he steps back at this fraction of walkSpeed
    },
    // Individual moves. lunge = m/s forward during startup+active. track = deg/s turning toward you during startup.
    moves: {
      slashA:   { startup: 20, active: 5, recovery: 22, link: 6,  range: 2.7, arc: 120, damage: 14, postureDmg: 18, deflectPosture: 12, lunge: 2.0, track: 260 },
      slashB:   { startup: 14, active: 5, recovery: 24, link: 6,  range: 2.7, arc: 120, damage: 14, postureDmg: 18, deflectPosture: 12, lunge: 2.4, track: 220 },
      slashC:   { startup: 24, active: 6, recovery: 34, link: 8,  range: 3.0, arc: 130, damage: 20, postureDmg: 26, deflectPosture: 18, lunge: 3.0, track: 180 },
      lunge:    { startup: 26, active: 6, recovery: 26, link: 6,  range: 3.0, arc: 90,  damage: 18, postureDmg: 22, deflectPosture: 14, lunge: 9.0, track: 200 },
      rising:   { startup: 12, active: 5, recovery: 28, link: 6,  range: 2.6, arc: 110, damage: 14, postureDmg: 20, deflectPosture: 14, lunge: 1.5, track: 240 },
      overhead: { startup: 34, active: 6, recovery: 30, link: 8,  range: 2.9, arc: 70,  damage: 24, postureDmg: 34, deflectPosture: 22, lunge: 2.2, track: 150 },
      quick:    { startup: 9,  active: 4, recovery: 26, link: 6,  range: 2.6, arc: 120, damage: 12, postureDmg: 16, deflectPosture: 10, lunge: 2.5, track: 300 },
      thrust:   { startup: 34, active: 7, recovery: 40, link: 10, range: 3.6, arc: 50,  damage: 30, postureDmg: 30, deflectPosture: 18, lunge: 7.5, track: 160, perilous: 'thrust' },
      sweep:    { startup: 30, active: 7, recovery: 40, link: 10, range: 3.3, arc: 200, damage: 28, postureDmg: 0,  deflectPosture: 0,  lunge: 2.0, track: 120, perilous: 'sweep', clearHeight: 0.45 },
    },
    // Attack strings. branchAfter: index of the move after which the AI may pick a mix-up.
    strings: {
      flurry:   { moves: ['slashA', 'slashB'], branch: [['slashC', 3], ['thrust', 1.2], ['stop', 1]], range: [0, 3.6], weight: 3 },
      lungeCut: { moves: ['lunge', 'slashB'], branch: [['sweep', 1.2], ['stop', 2]], range: [3.6, 8.5], weight: 2.5 },
      cleave:   { moves: ['overhead', 'rising'], branch: [['thrust', 1], ['slashA', 1], ['stop', 1.5]], range: [0, 3.4], weight: 2 },
      thrust:   { moves: ['thrust'], range: [2.5, 7.0], weight: 1, perilous: true },
      sweep:    { moves: ['sweep'], range: [0, 3.2], weight: 1, perilous: true },
      counter:  { moves: ['quick', 'slashB'], range: [0, 99], weight: 0 }, // used after he deflects you
    },
  },

  difficulty: {
    // Easy mode (tick it in the menu). Applied on top of all the values above.
    easy: {
      perfectWindowBonus: 6, // extra perfect-deflect frames
      spamPenaltyMult: 0.5, // deflect-spam penalty scaled by this
      bossStartupMult: 1.3, // enemy wind-ups this much longer (easier to read)
      bossDamageMult: 0.6, // health damage you take
      playerPostureTakenMult: 0.6, // posture you take from blocks, deflects and hits
      bossPostureTakenMult: 1.3, // posture he takes from your deflects, counters and hits
      attackChanceMult: 0.75, // he attacks less often
      vitalityRegenDelay: 300, // frames without taking damage before your health starts refilling (300 = 5 s)
      vitalityRegenPerSecond: 8, // health refilled per second once it starts
    },
  },

  arena: {
    // Rectangles are [xMin, zMin, xMax, zMax] in metres. The boss's back wall is the room's zMax edge.
    room: [-9, -12, 9, 9],
    veranda: [-9, 8, 9, 12.5], // reachable once the back wall breaks (phase 2)
    garden: [-17, 11.5, 17, 27],
    ceiling: 4.6,
    pillars: [[-5, -7], [5, -7], [-5, 0], [5, 0], [-5, 6.5], [5, 6.5]],
    pillarRadius: 0.32,
    gardenRocks: [[-9, 18, 1.3], [10, 20, 1.6], [4, 24, 1.0], [-3, 22.5, 0.7]],
  },

  audio: {
    musicVolume: 0.7, // 0..1, also on the menu slider
    sfxVolume: 0.9,   // 0..1, also on the menu slider
    crossfadeSeconds: 2.0, // music fades between explore / tension / boss over this long
  },
  intro: {
    enabled: 1,       // 1 = title card + camera flight over the level before the menu (skip with any key/button)
    seconds: 22,      // length of the flight
  },
  // Presentation only (seconds, not frames): never changes timing or the simulation.
  fx: {
    hitVignette: { intensity: 0.9, duration: 0.5, pulses: 2 }, // red screen edge when you are hit
    enemyFlash: { intensity: 0.85, duration: 0.15 },          // enemy flashes white when your hit lands
    blood: { amount: 26, speed: 5.5, spread: 0.45, gravity: 14, size: 0.035, life: 0.9, deathblowMult: 2.5, splatSeconds: 8 },
  },
  render: {
    maxPixelRatio: 2,   // cap on device pixel ratio (sharpness vs. GPU cost)
    minPixelRatio: 1,   // adaptive resolution never drops below this
    adaptive: true,     // lower the resolution when the frame rate drops under ~55 fps, raise it again when there's headroom
    shadowDistance: 42, // half-size (m) of the moon's shadow box: shadows reach this far around its centre
    shadowMapSize: 4096, // shadow map resolution (power of two): sharpness vs. GPU memory/cost
    shadowForward: 0.5, // shift the shadow box this fraction of its half-size ahead along the camera view
  },
  camera: {
    distance: 4.2,
    height: 1.7,
    lockDistance: 5.0,
    lockHeight: 2.0,
    fov: 60,
    shoulder: 0.85, // metres the camera sits to the right of the player
    lockOnRange: 18,
    followLerp: 10,
  },
};

// ----------------------------------------------------------------------------
//  Training partner: a slower, gentler swordsman for learning the system.
//  Starts from the boss values above and overrides these. Strings are replaced
//  outright (few mix-ups). Pick him on the start screen.
// ----------------------------------------------------------------------------
const traineeOverrides = {
  name: 'Hayato · älterer Schüler (Trainingspartner)',
  maxVitality: 140,
  maxPosture: 90,
  walkSpeed: 2.0,
  runSpeed: 4.0,
  strafeSpeed: 1.4,
  turnRate: 200,
  postureRegen: { delay: 70, perSecond: 7 },
  deflectAfterBlocks: 8,
  spamPunish: { windowFrames: 90, presses: 12 },
  armorWhileAttacking: false, // your hits interrupt him
  brokenFrames: 300,
  deathblowsToKill: 1,
  ai: {
    attackChance: 0.2,
    afterStringRest: [55, 95],
    afterHitRetaliate: 0.15,
    turtlePerilousMult: 1.5,
  },
  moves: {
    slashA:   { startup: 32, active: 6, recovery: 34, damage: 9,  postureDmg: 12, deflectPosture: 16, lunge: 1.6, track: 160 },
    slashB:   { startup: 28, active: 6, recovery: 34, damage: 9,  postureDmg: 12, deflectPosture: 16, lunge: 1.6, track: 140 },
    slashC:   { startup: 38, active: 6, recovery: 40, damage: 12, postureDmg: 16, deflectPosture: 20, lunge: 2.0, track: 120 },
    quick:    { startup: 20, active: 5, recovery: 34, damage: 8,  postureDmg: 10, deflectPosture: 14, lunge: 1.8, track: 160 },
    thrust:   { startup: 52, active: 8, recovery: 50, damage: 16, postureDmg: 18, deflectPosture: 20, lunge: 6.0, track: 100 },
    sweep:    { startup: 48, active: 8, recovery: 50, damage: 14, lunge: 1.5, track: 80 },
  },
};
const traineeStrings = {
  single:  { moves: ['slashA'], range: [0, 3.4], weight: 2 },
  flurry:  { moves: ['slashA', 'slashB'], branch: [['slashC', 1], ['stop', 3]], range: [0, 3.6], weight: 2 },
  thrust:  { moves: ['thrust'], range: [2.5, 7.0], weight: 1, perilous: true },
  sweep:   { moves: ['sweep'], range: [0, 3.2], weight: 1, perilous: true },
  counter: { moves: ['quick'], range: [0, 99], weight: 0 },
};

function deepMerge(base, over) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  for (const [k, v] of Object.entries(over)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' ? deepMerge(base[k], v) : v;
  }
  return out;
}
config.trainee = { ...deepMerge(JSON.parse(JSON.stringify(config.boss)), traineeOverrides), strings: traineeStrings };

// ----------------------------------------------------------------------------
//  Boss phase 2 (after the first deathblow): built from phase 1 at load time,
//  then shown as "boss2" in the tweak panel. Faster, adds a delayed slash and a grab.
// ----------------------------------------------------------------------------
const PHASE2_STARTUP_MULT = 0.85; // phase-1 wind-ups x this
const PHASE2_LINK_MULT = 0.8; // gaps inside strings x this
const PHASE2_SPEED_MULT = 1.15; // walk/run/strafe x this
function buildPhase2(b) {
  const c = JSON.parse(JSON.stringify(b));
  c.name = 'Kuroba Sōen · Unbound';
  for (const m of Object.values(c.moves)) {
    m.startup = Math.round(m.startup * PHASE2_STARTUP_MULT);
    m.link = Math.round(m.link * PHASE2_LINK_MULT);
  }
  for (const k of ['walkSpeed', 'runSpeed', 'strafeSpeed']) c[k] = +(c[k] * PHASE2_SPEED_MULT).toFixed(2);
  c.ai.attackChance = 0.5;
  c.ai.afterStringRest = [12, 34];
  c.maxPosture = 150;
  // hold: frames of the wind-up where he freezes with the blade raised (the delay you must wait out)
  c.moves.delayed = { startup: 48, hold: [12, 40], active: 6, recovery: 30, link: 8, range: 2.9, arc: 120, damage: 20, postureDmg: 24, deflectPosture: 18, lunge: 2.6, track: 220 };
  // grab: perilous, ignores guard and deflect. Dodge it (or hop it). throwFrames = how long you are held.
  c.moves.grab = { startup: 30, active: 6, recovery: 44, link: 10, range: 2.4, arc: 80, damage: 32, postureDmg: 0, deflectPosture: 0, lunge: 4.0, track: 220, perilous: 'grab', clearHeight: 0.6, throwFrames: 76 };
  c.strings.flurry.branch = [['slashC', 2.5], ['delayed', 2], ['thrust', 1.2], ['stop', 0.8]];
  c.strings.lungeCut.branch = [['sweep', 1.2], ['delayed', 1.2], ['stop', 1.5]];
  c.strings.feint = { moves: ['slashB', 'delayed'], branch: [['grab', 1], ['slashA', 1], ['stop', 2]], range: [0, 3.4], weight: 2 };
  c.strings.grab = { moves: ['grab'], range: [0, 3.0], weight: 1.2, perilous: true };
  c.strings.delayedCut = { moves: ['delayed'], branch: [['slashB', 1], ['stop', 1.5]], range: [0, 3.2], weight: 1 };
  return c;
}
config.boss2 = buildPhase2(config.boss);

// ----------------------------------------------------------------------------
//  Milestone 3 enemies. Same duel AI as the boss, different numbers.
// ----------------------------------------------------------------------------
const guardOverrides = {
  name: 'Wache',
  maxVitality: 60,
  maxPosture: 55,
  walkSpeed: 2.2,
  runSpeed: 4.8,
  strafeSpeed: 1.6,
  postureRegen: { delay: 60, perSecond: 8 },
  deflectAfterBlocks: 3,
  armorWhileAttacking: false,
  brokenFrames: 160,
  deathblowsToKill: 1,
  patrolSpeed: 1.2, // walking his rounds while unaware
  ai: { attackChance: 0.3, afterStringRest: [30, 70], afterHitRetaliate: 0.3 },
  moves: {
    slashA: { startup: 24, damage: 10, postureDmg: 14, deflectPosture: 16 },
    slashB: { startup: 20, damage: 10, postureDmg: 14, deflectPosture: 16 },
    thrust: { startup: 40, damage: 18, deflectPosture: 18 },
  },
};
const guardStrings = {
  single: { moves: ['slashA'], range: [0, 3.2], weight: 2 },
  double: { moves: ['slashA', 'slashB'], range: [0, 3.4], weight: 2 },
  thrust: { moves: ['thrust'], range: [2.4, 6.5], weight: 0.6, perilous: true },
  counter: { moves: ['quick'], range: [0, 99], weight: 0 },
};
config.guard = { ...deepMerge(JSON.parse(JSON.stringify(config.boss)), guardOverrides), strings: guardStrings };

// The tougher courtyard enemy: heavy, slow, two deathblows. A stealth deathblow takes one.
const bruteOverrides = {
  name: 'Ōkuma · Hofwächter',
  radius: 0.65,
  maxVitality: 160,
  maxPosture: 120,
  walkSpeed: 1.9,
  runSpeed: 4.0,
  strafeSpeed: 1.2,
  turnRate: 220,
  postureRegen: { delay: 60, perSecond: 9 },
  deflectAfterBlocks: 5,
  deathblowsToKill: 2,
  patrolSpeed: 1.0,
  ai: { attackChance: 0.32, afterStringRest: [30, 60] },
  moves: {
    overhead: { startup: 38, damage: 30, postureDmg: 42, deflectPosture: 24, range: 3.3, lunge: 2.6 },
    slashC: { startup: 30, damage: 24, postureDmg: 34, deflectPosture: 20, range: 3.4 },
    sweep: { startup: 32, damage: 30, range: 3.6 },
    thrust: { startup: 38, damage: 30, range: 3.9 },
  },
};
const bruteStrings = {
  smash: { moves: ['overhead'], branch: [['slashC', 1.5], ['sweep', 1], ['stop', 1.5]], range: [0, 3.6], weight: 3 },
  thrust: { moves: ['thrust'], range: [2.6, 7.0], weight: 1, perilous: true },
  sweep: { moves: ['sweep'], range: [0, 3.4], weight: 1, perilous: true },
  counter: { moves: ['slashC'], range: [0, 99], weight: 0 },
};
config.brute = { ...deepMerge(JSON.parse(JSON.stringify(config.boss)), bruteOverrides), strings: bruteStrings };

// The spear fighter: guards the courtyard in the level, and is her own duel (mode 4). Long reach,
// many thrusts (the mikiri test), wide low sweeps to jump. She keeps her distance: closeRange is
// large, so she backs off while circling when you crowd her. Two deathblows.
const spearOverrides = {
  name: 'Shirane Aoi · Speer des Innenhofs',
  radius: 0.48,
  maxVitality: 170,
  maxPosture: 110,
  walkSpeed: 2.5,
  runSpeed: 5.2,
  strafeSpeed: 2.2,
  turnRate: 320,
  postureRegen: { delay: 50, perSecond: 10 },
  deflectAfterBlocks: 3,
  deathblowsToKill: 2,
  patrolSpeed: 1.1,
  staggerFrames: 54, // a mikiri on the long shaft costs her more
  ai: { closeRange: 3.5, midRange: 7.0, attackChance: 0.42, strafeFrames: [30, 70], afterStringRest: [16, 40], afterHitRetaliate: 0.5, backOff: 1.4 },
  moves: {
    // quick pokes from range; deflectable
    jab:    { startup: 15, active: 4, recovery: 20, link: 5, range: 3.7, arc: 36,  damage: 11, postureDmg: 15, deflectPosture: 12, lunge: 1.8, track: 280 },
    jab2:   { startup: 11, active: 4, recovery: 22, link: 5, range: 3.7, arc: 36,  damage: 11, postureDmg: 15, deflectPosture: 12, lunge: 2.2, track: 240 },
    // shaft swing across the body (close range, wide)
    swing:  { startup: 20, active: 6, recovery: 28, link: 7, range: 3.3, arc: 170, damage: 15, postureDmg: 22, deflectPosture: 16, lunge: 1.4, track: 200 },
    // overhead slam with the full length of the spear
    slam:   { startup: 30, active: 6, recovery: 32, link: 8, range: 3.9, arc: 50,  damage: 22, postureDmg: 32, deflectPosture: 22, lunge: 2.4, track: 150 },
    // perilous: the long lunging thrust (mikiri counter) and the low reaping sweep (jump)
    thrust: { startup: 32, active: 7, recovery: 42, link: 10, range: 4.3, arc: 40,  damage: 28, postureDmg: 30, deflectPosture: 18, lunge: 7.0, track: 150, perilous: 'thrust' },
    sweep:  { startup: 28, active: 8, recovery: 40, link: 10, range: 3.9, arc: 260, damage: 26, postureDmg: 0,  deflectPosture: 0,  lunge: 1.2, track: 110, perilous: 'sweep', clearHeight: 0.45 },
  },
};
const spearStrings = {
  pokes:   { moves: ['jab', 'jab2'], branch: [['thrust', 1.4], ['jab', 1.2], ['stop', 1]], range: [1.5, 4.3], weight: 3 },
  flurry:  { moves: ['jab', 'jab2', 'jab'], branch: [['jab2', 1], ['sweep', 0.8], ['stop', 1.5]], range: [2.0, 4.3], weight: 2 },
  reap:    { moves: ['swing'], branch: [['sweep', 1.2], ['jab2', 1], ['stop', 1]], range: [0, 3.5], weight: 2 },
  slam:    { moves: ['slam', 'jab2'], branch: [['thrust', 1], ['stop', 1.5]], range: [1.5, 4.3], weight: 1.5 },
  thrust:  { moves: ['thrust'], range: [3.0, 8.0], weight: 1.2, perilous: true },
  sweep:   { moves: ['sweep'], range: [0, 3.9], weight: 1, perilous: true },
  counter: { moves: ['jab2', 'swing'], range: [0, 99], weight: 0 },
};
config.spear = { ...deepMerge(JSON.parse(JSON.stringify(config.boss)), spearOverrides), moves: spearOverrides.moves, strings: spearStrings }; // her own move list only

// The archer on the watchtower: shoots from range, fights weakly with a short blade if you reach
// him. Arrows fly straight at where you were when he let go: step aside, put a wall between you,
// or deflect them (a well-timed deflect knocks the arrow away). One deathblow.
const archerOverrides = {
  name: 'Bogenschütze auf dem Wachturm',
  maxVitality: 50,
  maxPosture: 45,
  walkSpeed: 1.8,
  runSpeed: 3.0,
  strafeSpeed: 1.2,
  deflectAfterBlocks: 3,
  armorWhileAttacking: false,
  brokenFrames: 160,
  deathblowsToKill: 1,
  patrolSpeed: 0.8,
  sightRange: 26, // a lookout: sees farther than the guards while unaware...
  alertedSightRange: 32, // ...and while alerted
  leash: 1.2, // metres he strays from his post (he never leaves the tower top)
  ai: { attackChance: 0.3, afterStringRest: [30, 60] },
  moves: {
    slashA: { startup: 22, damage: 8, postureDmg: 12, deflectPosture: 16, range: 2.4 },
    slashB: { startup: 20, damage: 8, postureDmg: 12, deflectPosture: 16, range: 2.4 },
  },
  bow: {
    minRange: 3.2, // closer than this he draws his blade instead
    range: 32, // farthest shot
    drawFrames: 54, // aiming / drawing: the telegraph (glint at the end). He tracks you while drawing
    trackDegPerSec: 200, // how quickly his aim follows you while drawing
    releaseLock: 10, // last frames of the draw where the aim is fixed (you can step out of the line)
    reloadFrames: 70, // after a shot before the next draw
    firstShotDelay: 20, // frames after spotting you before the first draw
    arrowSpeed: 30, // m/s
    arrowLife: 90, // frames before a missed arrow disappears
    damage: 14,
    postureDmg: 14, // to you when you block it (a share, like a sword hit)
    deflectSelfPosture: 0.1, // share of postureDmg you still take on a perfect deflect
    hitRadius: 0.45, // how close an arrow must pass to hit you
  },
};
const archerStrings = {
  single: { moves: ['slashA'], range: [0, 2.8], weight: 2 },
  double: { moves: ['slashA', 'slashB'], range: [0, 2.8], weight: 1 },
  counter: { moves: ['slashA'], range: [0, 99], weight: 0 },
};
config.archer = { ...deepMerge(JSON.parse(JSON.stringify(config.guard)), archerOverrides), moves: { slashA: { ...config.guard.moves.slashA, ...archerOverrides.moves.slashA }, slashB: { ...config.guard.moves.slashB, ...archerOverrides.moves.slashB } }, strings: archerStrings };

// The shield-bearer: a tall wooden shield blocks every hit from the front, even while he attacks,
// but each block still costs him posture, and he turns slowly. Flank him (dodge round his shield
// side), break his posture, or catch him from behind. Answers a run of blocked hits with a bash.
const shieldOverrides = {
  name: 'Schildträger',
  radius: 0.55,
  maxVitality: 80,
  maxPosture: 90,
  walkSpeed: 1.9,
  runSpeed: 3.8,
  strafeSpeed: 1.1,
  turnRate: 105, // deg/s: slow, so you can get round his shield
  postureRegen: { delay: 70, perSecond: 7 },
  deflectAfterBlocks: 99, // he never deflects; the shield does the work
  armorWhileAttacking: false,
  brokenFrames: 170,
  deathblowsToKill: 1,
  patrolSpeed: 1.0,
  leash: 3.5, // he holds the dojo door: never strays farther than this from it
  ai: { closeRange: 2.2, midRange: 5.0, attackChance: 0.32, afterStringRest: [26, 56] },
  moves: {
    jab:  { startup: 18, active: 4, recovery: 22, link: 6, range: 2.5, arc: 40,  damage: 12, postureDmg: 16, deflectPosture: 18, lunge: 1.6, track: 130 },
    jab2: { startup: 14, active: 4, recovery: 24, link: 6, range: 2.5, arc: 40,  damage: 12, postureDmg: 16, deflectPosture: 18, lunge: 1.8, track: 120 },
    bash: { startup: 16, active: 5, recovery: 26, link: 7, range: 1.9, arc: 100, damage: 6,  postureDmg: 34, deflectPosture: 14, lunge: 3.5, track: 140 },
    chop: { startup: 28, active: 6, recovery: 30, link: 8, range: 2.4, arc: 90,  damage: 18, postureDmg: 26, deflectPosture: 26, lunge: 2.0, track: 110 },
  },
  shield: {
    frontArc: 150, // degrees in front of him that the shield covers
    postureMult: 0.9, // share of your hit's posture damage he takes when the shield stops it
    bashAfterBlocks: 5, // after this many blocked hits in a row he shoves you with the shield (you recoil)
    bashPushPosture: 18, // posture that shove costs you
  },
};
const shieldStrings = {
  poke:    { moves: ['jab'], branch: [['jab2', 1], ['bash', 0.8], ['stop', 1.5]], range: [0, 2.8], weight: 3 },
  chop:    { moves: ['chop'], branch: [['jab2', 1], ['stop', 1.5]], range: [0, 2.8], weight: 1.5 },
  bash:    { moves: ['bash', 'jab2'], range: [0, 2.2], weight: 1.2 },
  counter: { moves: ['bash', 'jab2'], range: [0, 99], weight: 0 },
};
config.shield = { ...deepMerge(JSON.parse(JSON.stringify(config.guard)), shieldOverrides), moves: shieldOverrides.moves, strings: shieldStrings };

// The guard dog: fast, low, fragile. Its bark alarms the whole yard; its bites come too fast and low
// to deflect comfortably (half the perfect window, and a deflect barely rattles it), but every bite
// commits it: dodge aside and cut it down while it recovers, or throw a star at it.
const dogOverrides = {
  name: 'Wachhund',
  radius: 0.38,
  maxVitality: 36,
  maxPosture: 40,
  walkSpeed: 2.4,
  runSpeed: 7.6,
  strafeSpeed: 3.2,
  turnRate: 480,
  postureRegen: { delay: 40, perSecond: 14 },
  deflectAfterBlocks: 99,
  armorWhileAttacking: false,
  hitstun: 14,
  brokenFrames: 150,
  staggerFrames: 50,
  deathblowsToKill: 1,
  patrolSpeed: 1.5,
  neverBlocks: 1, // 1 = it can't guard: every hit that reaches it lands
  barkRadius: 26, // when it notices you, every enemy this close is alerted by the bark
  sightRange: 20,
  alertedSightRange: 26,
  ai: { closeRange: 2.0, midRange: 6.5, attackChance: 0.5, strafeFrames: [18, 40], afterStringRest: [34, 60], afterHitRetaliate: 0.15, backOff: 1.1 },
  moves: {
    // deflectWindowMult: share of your perfect-deflect window that still works against it
    bite: { startup: 12, active: 4, recovery: 24, link: 4, range: 1.9, arc: 60, damage: 9,  postureDmg: 22, deflectPosture: 5, lunge: 3.0,  track: 420, deflectWindowMult: 0.5 },
    snap: { startup: 8,  active: 4, recovery: 26, link: 4, range: 1.9, arc: 60, damage: 8,  postureDmg: 20, deflectPosture: 5, lunge: 3.5,  track: 400, deflectWindowMult: 0.5 },
    leap: { startup: 20, active: 6, recovery: 48, link: 8, range: 2.2, arc: 70, damage: 16, postureDmg: 32, deflectPosture: 6, lunge: 10.5, track: 240, deflectWindowMult: 0.5 },
  },
};
const dogStrings = {
  nip:     { moves: ['bite'], branch: [['snap', 1.5], ['stop', 1]], range: [0, 2.6], weight: 3 },
  worry:   { moves: ['snap', 'bite', 'snap'], range: [0, 2.4], weight: 1.5 },
  pounce:  { moves: ['leap'], branch: [['snap', 1], ['stop', 1.2]], range: [3.0, 7.5], weight: 2.2 },
  counter: { moves: ['snap'], range: [0, 99], weight: 0 },
};
config.dog = { ...deepMerge(JSON.parse(JSON.stringify(config.guard)), dogOverrides), moves: dogOverrides.moves, strings: dogStrings };

// ----------------------------------------------------------------------------
//  Milestone 6: the mountain path.
// ----------------------------------------------------------------------------
// Mountain bandit: a plain swordsman in a straw hat, a bit rougher than the dojo guards.
const banditOverrides = {
  name: 'Bergräuber',
  maxVitality: 70,
  maxPosture: 60,
  ai: { attackChance: 0.34, afterStringRest: [26, 60], afterHitRetaliate: 0.35 },
  moves: {
    slashA: { startup: 22, damage: 12, postureDmg: 16, deflectPosture: 16 },
    slashB: { startup: 18, damage: 12, postureDmg: 16, deflectPosture: 16 },
    overhead: { startup: 32, damage: 18, postureDmg: 26, deflectPosture: 20 },
    sweep: { startup: 34, damage: 18 },
  },
};
const banditStrings = {
  single: { moves: ['slashA'], range: [0, 3.2], weight: 2 },
  double: { moves: ['slashA', 'slashB'], branch: [['overhead', 1], ['stop', 2]], range: [0, 3.4], weight: 2 },
  sweep: { moves: ['sweep'], range: [0, 3.2], weight: 0.6, perilous: true },
  counter: { moves: ['quick'], range: [0, 99], weight: 0 },
};
config.bandit = { ...deepMerge(JSON.parse(JSON.stringify(config.guard)), banditOverrides), strings: banditStrings };

// Shinobi: fast and light, never stands still. Throws stars from range (deflect them), leaps in with
// a cut from above, and feints: the wind-up breaks off and a quick cut follows. Deflect the real one.
const shinobiOverrides = {
  name: 'Shinobi',
  radius: 0.4,
  maxVitality: 55,
  maxPosture: 50,
  walkSpeed: 2.8,
  runSpeed: 6.4,
  strafeSpeed: 3.0,
  turnRate: 420,
  postureRegen: { delay: 40, perSecond: 12 },
  deflectAfterBlocks: 2,
  hitstun: 18,
  sightRange: 18,
  ai: { closeRange: 2.4, midRange: 7.0, attackChance: 0.45, strafeFrames: [16, 36], afterStringRest: [16, 40], afterHitRetaliate: 0.5, backOff: 1.3 },
  moves: {
    slashA: { startup: 16, active: 4, recovery: 20, link: 5, range: 2.5, arc: 110, damage: 10, postureDmg: 14, deflectPosture: 14, lunge: 2.6, track: 300 },
    slashB: { startup: 12, active: 4, recovery: 22, link: 5, range: 2.5, arc: 110, damage: 10, postureDmg: 14, deflectPosture: 14, lunge: 2.6, track: 280 },
    quick: { startup: 10, active: 4, recovery: 24, link: 5, range: 2.6, arc: 120, damage: 10, postureDmg: 14, deflectPosture: 16, lunge: 3.0, track: 320 },
    // feint: a wind-up that never lands; the next move of the string follows at once
    feint: { startup: 18, active: 0, recovery: 0, link: 0, range: 2.6, arc: 0, damage: 0, postureDmg: 0, deflectPosture: 0, lunge: 1.5, track: 300, feint: 1 },
    // leaping cut: hop = how high the leap carries it (metres)
    leapCut: { startup: 26, active: 5, recovery: 30, link: 6, range: 2.6, arc: 90, damage: 14, postureDmg: 20, deflectPosture: 20, lunge: 8.5, track: 260, hop: 1.6 },
    thrust: { startup: 30, active: 6, recovery: 38, link: 8, range: 3.4, arc: 45, damage: 20, postureDmg: 24, deflectPosture: 18, lunge: 7.5, track: 200, perilous: 'thrust' },
  },
  bow: {
    mobile: 1, // 1 = moves in to fight between throws (the archer stays put)
    star: 1, // 1 = throws shuriken instead of shooting arrows (looks only)
    cooldown: 150, // frames after a throw before it throws again
    minRange: 4.0,
    range: 14,
    drawFrames: 26,
    trackDegPerSec: 260,
    releaseLock: 6,
    reloadFrames: 18,
    firstShotDelay: 30,
    arrowSpeed: 24,
    arrowLife: 60,
    damage: 7,
    postureDmg: 10,
    deflectSelfPosture: 0.1,
    hitRadius: 0.4,
  },
};
const shinobiStrings = {
  cuts: { moves: ['slashA', 'slashB'], branch: [['quick', 1], ['stop', 1.5]], range: [0, 3.2], weight: 2 },
  feint: { moves: ['feint', 'quick'], branch: [['slashB', 1], ['stop', 1.5]], range: [0, 3.2], weight: 1.6 },
  leap: { moves: ['leapCut'], branch: [['slashB', 1], ['stop', 1]], range: [3.0, 7.5], weight: 2 },
  thrust: { moves: ['thrust'], range: [2.4, 6.0], weight: 0.8, perilous: true },
  counter: { moves: ['quick'], range: [0, 99], weight: 0 },
};
config.shinobi = { ...deepMerge(JSON.parse(JSON.stringify(config.guard)), shinobiOverrides), moves: shinobiOverrides.moves, strings: shinobiStrings };

// Gonzō, leader of the mountain bandits (mini-boss): a naginata. Wide swings that keep you out, low
// reaping sweeps (jump), a long thrust (step in: mikiri). Slower and heavier than Shirane Aoi.
const leaderOverrides = {
  name: 'Gonzō · Anführer der Bergräuber',
  radius: 0.55,
  maxVitality: 200,
  maxPosture: 130,
  walkSpeed: 2.1,
  runSpeed: 4.6,
  strafeSpeed: 1.6,
  turnRate: 260,
  postureRegen: { delay: 55, perSecond: 9 },
  deflectAfterBlocks: 4,
  deathblowsToKill: 2,
  staggerFrames: 50,
  ai: { closeRange: 3.2, midRange: 7.0, attackChance: 0.4, strafeFrames: [30, 70], afterStringRest: [20, 46], afterHitRetaliate: 0.45, backOff: 1.0 },
  moves: {
    jab:    { startup: 18, active: 4, recovery: 22, link: 6, range: 3.8, arc: 36,  damage: 14, postureDmg: 18, deflectPosture: 14, lunge: 1.6, track: 240 },
    jab2:   { startup: 14, active: 4, recovery: 24, link: 6, range: 3.8, arc: 36,  damage: 14, postureDmg: 18, deflectPosture: 14, lunge: 2.0, track: 220 },
    swing:  { startup: 24, active: 7, recovery: 30, link: 8, range: 3.9, arc: 200, damage: 20, postureDmg: 28, deflectPosture: 20, lunge: 1.2, track: 180 },
    swing2: { startup: 16, active: 7, recovery: 34, link: 8, range: 3.9, arc: 200, damage: 20, postureDmg: 28, deflectPosture: 20, lunge: 1.4, track: 170 },
    slam:   { startup: 34, active: 6, recovery: 36, link: 8, range: 4.1, arc: 50,  damage: 26, postureDmg: 38, deflectPosture: 26, lunge: 2.2, track: 140 },
    thrust: { startup: 34, active: 7, recovery: 44, link: 10, range: 4.4, arc: 40, damage: 30, postureDmg: 32, deflectPosture: 18, lunge: 7.0, track: 150, perilous: 'thrust' },
    sweep:  { startup: 30, active: 8, recovery: 42, link: 10, range: 4.2, arc: 280, damage: 28, postureDmg: 0, deflectPosture: 0, lunge: 1.0, track: 110, perilous: 'sweep', clearHeight: 0.45 },
  },
};
const leaderStrings = {
  mow:     { moves: ['swing', 'swing2'], branch: [['sweep', 1.3], ['slam', 1], ['stop', 1.2]], range: [0, 4.2], weight: 3 },
  pokes:   { moves: ['jab', 'jab2'], branch: [['thrust', 1.2], ['swing', 1], ['stop', 1]], range: [1.5, 4.4], weight: 2 },
  slam:    { moves: ['slam'], branch: [['swing2', 1], ['stop', 1.5]], range: [1.5, 4.4], weight: 1.5 },
  thrust:  { moves: ['thrust'], range: [3.0, 8.0], weight: 1.2, perilous: true },
  sweep:   { moves: ['sweep'], range: [0, 4.2], weight: 1, perilous: true },
  counter: { moves: ['jab2', 'swing2'], range: [0, 99], weight: 0 },
};
config.leader = { ...deepMerge(JSON.parse(JSON.stringify(config.spear)), leaderOverrides), moves: leaderOverrides.moves, strings: leaderStrings };

// The Oni with the kanabō (boss of the mountain). Huge and slow; it never guards and your hits do not
// stagger it, but every blow it swings can be deflected: each one costs you a lot of posture, so
// deflect cleanly instead of blocking. Phase 2 (oni2) adds ground slams whose shockwave you jump.
const oniOverrides = {
  name: 'Oni vom Bergtempel',
  radius: 0.95,
  maxVitality: 300,
  maxPosture: 180,
  walkSpeed: 1.7,
  runSpeed: 3.8,
  strafeSpeed: 1.0,
  turnRate: 150,
  postureRegen: { delay: 50, perSecond: 12 },
  deflectAfterBlocks: 99,
  neverBlocks: 1,
  noFlinch: 1, // 1 = your hits never make it flinch (only posture breaks, mikiri and kicks stagger it)
  armorWhileAttacking: true,
  brokenFrames: 220,
  staggerFrames: 46,
  deathblowsToKill: 2,
  ai: { closeRange: 3.4, midRange: 7.5, attackChance: 0.4, strafeFrames: [30, 70], afterStringRest: [26, 56], afterHitRetaliate: 0.4, backOff: 0.3 },
  moves: {
    smash:  { startup: 36, active: 7, recovery: 40, link: 10, range: 4.2, arc: 70,  damage: 30, postureDmg: 55, deflectPosture: 30, lunge: 2.0, track: 140 },
    swipe:  { startup: 30, active: 7, recovery: 36, link: 10, range: 4.4, arc: 150, damage: 24, postureDmg: 46, deflectPosture: 26, lunge: 1.6, track: 160 },
    back:   { startup: 20, active: 7, recovery: 38, link: 10, range: 4.4, arc: 150, damage: 24, postureDmg: 46, deflectPosture: 26, lunge: 1.4, track: 150 },
    ram:    { startup: 34, active: 8, recovery: 46, link: 10, range: 4.6, arc: 50,  damage: 34, postureDmg: 40, deflectPosture: 20, lunge: 8.0, track: 150, perilous: 'thrust' },
    reap:   { startup: 32, active: 8, recovery: 44, link: 10, range: 4.4, arc: 220, damage: 30, postureDmg: 0,  deflectPosture: 0,  lunge: 1.2, track: 110, perilous: 'sweep', clearHeight: 0.45 },
  },
};
const oniStrings = {
  smash:   { moves: ['smash'], branch: [['swipe', 1.4], ['reap', 0.8], ['stop', 1.2]], range: [0, 4.6], weight: 3 },
  swipes:  { moves: ['swipe', 'back'], branch: [['smash', 1], ['stop', 1.5]], range: [0, 4.6], weight: 2.5 },
  ram:     { moves: ['ram'], range: [3.4, 9.0], weight: 1.4, perilous: true },
  reap:    { moves: ['reap'], range: [0, 4.4], weight: 1, perilous: true },
  counter: { moves: ['back'], range: [0, 99], weight: 0 },
};
config.oni = { ...deepMerge(JSON.parse(JSON.stringify(config.boss)), oniOverrides), moves: oniOverrides.moves, strings: oniStrings };

// Oni phase 2 (after the first deathblow): angrier, faster, and it slams the ground.
// slam: no direct hit (range 0); its shockwave (wave) runs along the ground: jump over it.
function buildOni2(o) {
  const c = JSON.parse(JSON.stringify(o));
  c.name = 'Oni vom Bergtempel · rasend';
  for (const m of Object.values(c.moves)) m.startup = Math.round(m.startup * 0.88);
  c.walkSpeed = 2.0; c.runSpeed = 4.4;
  c.ai.attackChance = 0.5;
  c.ai.afterStringRest = [18, 42];
  c.moves.slam = { startup: 40, active: 4, recovery: 46, link: 12, range: 0, arc: 0, damage: 0, postureDmg: 0, deflectPosture: 0, lunge: 0.6, track: 160, perilous: 'wave',
    wave: { speed: 9, maxRadius: 16, width: 0.9, clearHeight: 0.4, damage: 26, postureDmg: 30, offset: 2.2 } };
  c.moves.stomp = { ...c.moves.slam, startup: 24 };
  c.strings.slam = { moves: ['slam'], branch: [['stomp', 1.2], ['smash', 0.8], ['stop', 1]], range: [0, 9.0], weight: 2.2, perilous: true };
  c.strings.smash.branch = [['swipe', 1.2], ['slam', 1], ['reap', 0.8], ['stop', 0.8]];
  return c;
}
config.oni2 = buildOni2(config.oni);

// ----------------------------------------------------------------------------
//  Stealth (Milestone 3). Enemies fill an awareness meter while they can see you:
//  0 = unaware, suspicious at `suspiciousAt`, alerted at 1.
// ----------------------------------------------------------------------------
config.stealth = {
  sightRange: 16, // metres an unaware enemy can see
  sightAngle: 110, // full width of the vision cone in degrees
  alertedSightRange: 22,
  closeSense: 1.6, // he notices you inside this radius from any side
  fillPerSecond: 1.3, // meter fill per second at point-blank (falls off with distance)
  drainPerSecond: 0.25, // meter drain per second when he can't see you
  suspiciousAt: 0.3,
  crouchMult: 0.55, // fill multiplier while crouching
  crouchRangeMult: 0.7, // sight range multiplier while crouching
  grassStandingMult: 0.5, // fill multiplier when standing in tall grass
  grassHideRange: 2.2, // crouched in tall grass you are invisible beyond this distance
  hearRange: 4.5, // running (not crouched) inside this range is heard through walls
  hearPerSecond: 0.5,
  shoutRadius: 12, // an alerted enemy alerts others this close
  loseTrackFrames: 300, // alerted enemy gives up after not seeing you this long...
  searchFrames: 420, // ...then searches around your last position this long before going home
  killRange: 1.9, // stealth deathblow reach from behind / beside
  behindAngle: 100, // you are "behind" a suspicious enemy if outside this frontal angle
  plungeRange: 2.2, // horizontal reach of a deathblow from above
  plungeHeight: 1.2, // you must be at least this high above him
};
