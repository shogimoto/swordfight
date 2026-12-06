// Plain-language help for every value in config.js, shown as tooltips in the tweak panel.
// Lookup order: exact path -> pattern with * for any key/index -> leaf name in its section.
// "Frames" are simulation frames at 60 per second (6 frames = 0.1 s).

const EXACT = {
  'input.bufferFrames': 'How long an attack/dodge/jump press is remembered while you are busy. Higher = more forgiving mashing, lower = only exact presses count.',
  'input.deflectBufferFrames': 'Same, for deflect. Kept short so an early press does not fire a late, mistimed deflect.',
  'input.mouseSensitivity': 'Mouse look speed.',
  'input.padLookSpeed': 'Right-stick camera speed (radians per second at full tilt).',
  'input.padDeadzone': 'Stick drift you ignore. Raise if the character creeps on its own.',

  'combat.hitstop.perfectDeflect': 'Freeze frames on a perfect deflect. Higher = weightier, punchier clang; too high feels sticky.',
  'combat.hitstop.block': 'Freeze frames on a plain block.',
  'combat.hitstop.hitPlayer': 'Freeze frames when you get hit.',
  'combat.hitstop.hitBoss': 'Freeze frames when your blade lands on him.',
  'combat.hitstop.postureBreak': 'Freeze frames when someone\'s posture breaks.',
  'combat.hitstop.deathblow': 'Freeze frames at the start of a deathblow.',
  'combat.hitstop.mikiri': 'Freeze frames on a mikiri counter.',
  'combat.hitstop.jumpKick': 'Freeze frames when you kick his head after hopping a sweep.',
  'combat.perfectDeflectSelfPosture': 'Share of the attack\'s posture damage YOU still take on a perfect deflect (0.2 = 20%). Raise to make long strings drain you even when perfect.',
  'combat.blockSelfPosture': 'Share of posture damage you take on a plain (late) block. Higher = turtling breaks your guard sooner.',
  'combat.hitSelfPosture': 'Share of posture damage you take when hit cleanly (on top of health damage).',
  'combat.guardArc': 'Degrees in front of you that your guard covers. Smaller = attacks from the side get through.',

  'player.radius': 'Your body size for collisions and being hit.',
  'player.maxVitality': 'Your health.',
  'player.maxPosture': 'Your posture bar size. Higher = more blocks before your guard breaks.',
  'player.moveSpeed': 'Run speed when not locked on (m/s).',
  'player.lockedMoveSpeed': 'Move speed while locked on.',
  'player.guardMoveSpeed': 'Walk speed while holding guard.',
  'player.crouchSpeed': 'Move speed while crouching.',
  'player.turnRate': 'How fast you turn to face your movement (degrees/s).',
  'player.deflect.perfectWindow': 'THE key value: frames at the start of a guard press that count as a perfect deflect. Higher = easier, lower = stricter timing.',
  'player.deflect.spamWindow': 'Pressing deflect again within this many frames of the last press counts as spam.',
  'player.deflect.spamPenalty': 'Frames knocked off your perfect window per spammed press (stacks). 0 = mashing is free.',
  'player.deflect.minWindow': 'The perfect window never shrinks below this, however much you spam.',
  'player.deflect.penaltyDecay': 'Frames without pressing deflect before the spam penalty is forgiven.',
  'player.deflect.cancelAttackFrom': 'How many frames into your attack\'s recovery you can cancel into a deflect. 0 = immediately after the blade passes.',
  'player.blockstun': 'Frames you are locked after a plain block (you can still re-press deflect).',
  'player.perfectDeflectStun': 'Frames you are locked after a perfect deflect (re-press deflect allowed).',
  'player.hitstun': 'Frames you are helpless after getting hit. Higher = combos punish harder.',
  'player.guardBreakStun': 'Frames you are helpless when your posture breaks.',
  'player.recoilStun': 'Frames you stagger when he deflects your attack.',
  'player.dodge.frames': 'Length of a dodge step.',
  'player.dodge.speed': 'Dodge speed (distance covered).',
  'player.dodge.invulnFrom': 'First frame of the dodge where normal attacks pass through you.',
  'player.dodge.invulnTo': 'Last invulnerable frame of the dodge. Widen invulnFrom..invulnTo for a more forgiving dodge.',
  'player.dodge.forwardDot': 'How directly at him a step must aim to count as "forward" for mikiri (1 = dead straight, 0.6 ≈ within 53°).',
  'player.mikiri.window': 'First N frames of a forward step that turn a perilous thrust into a mikiri counter. Higher = easier mikiri.',
  'player.mikiri.postureDmg': 'Posture damage a mikiri deals to him.',
  'player.mikiri.frames': 'How long your mikiri animation lasts.',
  'player.jump.velocity': 'Jump strength (height).',
  'player.jump.gravity': 'Fall speed. Higher = snappier, shorter jumps.',
  'player.jump.airControl': 'How much you can steer in the air (fraction of run speed).',
  'player.jump.landingLag': 'Frames stuck after landing.',
  'player.jumpKick.window': 'After hopping a sweep, frames during which a second jump press kicks his head.',
  'player.jumpKick.range': 'How close you must be to land the head kick.',
  'player.jumpKick.postureDmg': 'Posture damage of the head kick.',
  'player.jumpKick.bounce': 'How high the kick bounces you back up.',
  'player.deathblow.range': 'How close you must be to the red marker to deathblow.',
  'player.deathblow.frames': 'Length of the deathblow animation.',

  'boss.radius': 'His body size for collisions and being hit.',
  'boss.maxVitality': 'His health. Bring it to 0 and he also opens up for a deathblow.',
  'boss.maxPosture': 'His posture bar size. Higher = more deflects needed to break him.',
  'boss.walkSpeed': 'Approach speed at mid range.',
  'boss.runSpeed': 'Approach speed when far away.',
  'boss.strafeSpeed': 'Circling speed.',
  'boss.turnRate': 'How fast he turns to face you when not attacking (degrees/s).',
  'boss.blockPostureMult': 'Share of your attack\'s posture damage he takes when he blocks it. Higher = attacking his guard pays off.',
  'boss.deflectAfterBlocks': 'After this many of your hits in a row are blocked, he deflects the next one and counters.',
  'boss.spamPunish.windowFrames': 'Look-back window for counting your attack presses.',
  'boss.spamPunish.presses': 'This many attack presses inside the window = instant deflect + counter. Higher = more tolerant of mashing.',
  'boss.hitstun': 'Frames he flinches when your hit lands outside his attacks.',
  'boss.brokenFrames': 'How long the deathblow opening stays open after his posture breaks.',
  'boss.brokenRecoverPosture': 'If you miss the opening, his posture recovers to this fraction (0.5 = half full).',
  'boss.staggerFrames': 'Frames he reels after a mikiri or head kick.',
  'boss.deathblowsToKill': 'Deathblows needed to win.',
  'boss.ai.thinkEvery': 'Frames between his decisions. Lower = more reactive.',
  'boss.ai.closeRange': 'Distance he considers "close" (he stops approaching inside it).',
  'boss.ai.midRange': 'Beyond this distance he runs at you instead of attacking.',
  'boss.ai.attackChance': 'Chance per decision to start an attack. THE aggression dial: lower = more breathing room.',
  'boss.ai.strafeFrames.0': 'Shortest time he circles before reconsidering.',
  'boss.ai.strafeFrames.1': 'Longest time he circles before reconsidering.',
  'boss.ai.afterStringRest.0': 'Shortest pause after finishing a string (your window to attack).',
  'boss.ai.afterStringRest.1': 'Longest pause after finishing a string.',
  'boss.ai.turtleWindow': 'Frames of history used to judge whether you are turtling.',
  'boss.ai.turtleRatio': 'Share of that time spent guarding near him that counts as turtling.',
  'boss.ai.turtlePerilousMult': 'How much likelier perilous attacks get when you turtle.',
  'boss.ai.afterHitRetaliate': 'Chance he answers immediately after you hit him.',

  'difficulty.easy.perfectWindowBonus': 'Easy mode: extra perfect-deflect frames added to perfectWindow.',
  'difficulty.easy.spamPenaltyMult': 'Easy mode: deflect-spam penalty is multiplied by this (0.5 = half as harsh).',
  'difficulty.easy.bossStartupMult': 'Easy mode: enemy wind-ups are this much longer (1.3 = 30% slower to read).',
  'difficulty.easy.bossDamageMult': 'Easy mode: health damage you take is multiplied by this.',
  'difficulty.easy.playerPostureTakenMult': 'Easy mode: posture you take from blocks, deflects and hits is multiplied by this.',
  'difficulty.easy.bossPostureTakenMult': 'Easy mode: posture he takes from your deflects, counters and hits is multiplied by this.',
  'difficulty.easy.attackChanceMult': 'Easy mode: his attack chance is multiplied by this (lower = more breathing room).',
  'boss.patrolSpeed': 'Walking speed on his rounds while unaware.',
  'stealth.sightRange': 'How far an unaware enemy can see you (metres).',
  'stealth.sightAngle': 'Width of his vision cone in degrees. Outside it he cannot see you (until alerted).',
  'stealth.alertedSightRange': 'How far he keeps track of you once alerted.',
  'stealth.closeSense': 'Inside this distance he senses you from any side.',
  'stealth.fillPerSecond': 'How fast his awareness meter fills when he sees you up close. Lower = more forgiving stealth.',
  'stealth.drainPerSecond': 'How fast the meter drains when he loses sight of you.',
  'stealth.suspiciousAt': 'Meter level where he turns suspicious (yellow ?) and investigates.',
  'stealth.crouchMult': 'Meter fill multiplier while you crouch.',
  'stealth.crouchRangeMult': 'Sight range multiplier while you crouch.',
  'stealth.grassStandingMult': 'Meter fill multiplier when you stand in tall grass.',
  'stealth.grassHideRange': 'Crouched in tall grass, you are invisible beyond this distance.',
  'stealth.hearRange': 'Running (not crouched) inside this range is heard, even through walls.',
  'stealth.hearPerSecond': 'Meter fill per second from hearing you run nearby.',
  'stealth.shoutRadius': 'When one enemy is alerted, others this close join in.',
  'stealth.loseTrackFrames': 'Frames out of sight before an alerted enemy loses you and starts searching.',
  'stealth.searchFrames': 'Frames he searches your last known spot before going back to his rounds.',
  'stealth.killRange': 'Reach of a stealth deathblow from behind (or on an unaware enemy).',
  'stealth.behindAngle': 'A suspicious enemy can be stealth-killed only from outside this frontal angle.',
  'stealth.plungeRange': 'Horizontal reach of a plunging deathblow from above.',
  'stealth.plungeHeight': 'How far above him you must be for a plunging deathblow.',
  'stealth.checkpointRadius': 'How close you must walk to the shrine to rest there (checkpoint + full heal).',
  'camera.distance': 'Camera distance behind you (free camera).',
  'camera.height': 'Camera height (free camera).',
  'camera.lockDistance': 'Camera distance while locked on.',
  'camera.lockHeight': 'Camera height while locked on.',
  'camera.fov': 'Field of view in degrees. Higher = wider view, more distortion.',
  'camera.shoulder': 'How far right of you the camera sits so you don\'t block your view of him.',
  'camera.lockOnRange': 'Max distance at which lock-on grabs him.',
  'camera.followLerp': 'How tightly the camera follows. Higher = stiffer, lower = floatier.',
};

const PATTERNS = {
  'combat.shake.*': 'Camera shake strength for this event. 0 = none.',
  '*.postureRegen.delay': 'Frames after taking posture damage before posture starts draining back down.',
  '*.postureRegen.perSecond': 'Posture recovered per second at full health.',
  '*.postureRegen.lowVitalityMult': 'Recovery multiplier at 0 health (rises to 1 at full health). Lower = wounded fighters recover posture much slower.',
  '*.postureRegen.guardMult': 'Recovery multiplier while guarding.',
  'player.attacks.*.startup': 'Frames before your blade can hit. Lower = faster, harder to react to.',
  'player.attacks.*.active': 'Frames the blade can connect.',
  'player.attacks.*.recovery': 'Frames after the swing before you can act freely (deflect can cancel earlier).',
  'player.attacks.*.chainFrom': 'Frame from which the next attack in the string can start. Lower = faster combo.',
  'player.attacks.*.range': 'Reach in metres.',
  'player.attacks.*.arc': 'Width of the swing in degrees.',
  'player.attacks.*.damage': 'Health damage when it lands cleanly.',
  'player.attacks.*.postureDmg': 'Posture damage when it lands (he takes blockPostureMult of this when blocking).',
  'player.attacks.*.lunge': 'How far you step forward while swinging (m/s).',
  '*.moves.*.startup': 'Wind-up frames before the hit: the telegraph. Higher = easier to read and deflect.',
  '*.moves.*.active': 'Frames the blade can connect.',
  '*.moves.*.recovery': 'Frames after the swing when the string ends. This is your punish window.',
  '*.moves.*.link': 'Frames after the hit before the next move in the string starts. Lower = tighter, faster strings.',
  '*.moves.*.range': 'Reach in metres.',
  '*.moves.*.arc': 'Width of the swing in degrees.',
  '*.moves.*.damage': 'Health damage to you on a clean hit.',
  '*.moves.*.postureDmg': 'Posture damage to you when you block it (you take a share of it on a perfect deflect or a clean hit).',
  '*.moves.*.deflectPosture': 'Posture damage HE takes when you perfect-deflect this move.',
  '*.moves.*.lunge': 'How far he travels forward during the attack (m/s). High = long gap-closer.',
  '*.moves.*.track': 'How well he turns to follow you during the wind-up (deg/s). Lower = easier to sidestep.',
  '*.moves.*.hold.0': 'Delayed attack: frame where he freezes with the blade raised.',
  '*.moves.*.hold.1': 'Delayed attack: frame where he resumes the swing. Longer hold = nastier delay.',
  '*.moves.*.throwFrames': 'Grab: how long you are held and thrown (you cannot act).',
  '*.moves.*.clearHeight': 'How high your feet must be to jump over the sweep.',
  '*.strings.*.weight': 'How often he picks this string, relative to the others (0 = never).',
  '*.strings.*.range.0': 'Closest distance at which he will use this string.',
  '*.strings.*.range.1': 'Farthest distance at which he will use this string.',
  '*.strings.*.branch.*.1': 'Mix-up weight: after the opening moves, how likely this follow-up is relative to the other options.',
};

function match(pattern, path) {
  const p = pattern.split('.');
  if (p.length !== path.length) return false;
  return p.every((k, i) => k === '*' || k === String(path[i]));
}

export function describeConfig(path, config) {
  let key = path.join('.');
  if (key.startsWith('trainee.')) key = 'boss.' + key.slice(8); // same meaning
  if (key.startsWith('boss2.')) key = 'boss.' + key.slice(6); // phase 2
  for (const k of ['guard.', 'brute.']) if (key.startsWith(k)) key = 'boss.' + key.slice(k.length);
  let tip = EXACT[key];
  if (!tip) for (const [pat, t] of Object.entries(PATTERNS)) if (match(pat, key.split('.'))) { tip = t; break; }
  // nicer labels for mix-up weights: "branch → slashC"
  let label = null;
  if (path.length >= 5 && path[path.length - 3] === 'branch' && path[path.length - 1] === 1) {
    const s = path.slice(0, -1).reduce((a, k) => a[k], config);
    label = `${path[path.length - 4]} mix-up → ${s[0]}`;
  }
  return { tip: tip || '', label };
}

export const CONFIG_HELP = { EXACT, PATTERNS };
