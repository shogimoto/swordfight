// Boot: wires the deterministic simulation (core/, combat/, ai/) to rendering, audio and devices.
import * as THREE from 'three';
import { config, configMeta } from './config.js';
import { createSim, stepSim, forceBossString, hashSim } from './core/sim.js';
import { makeInput } from './core/inputFrame.js';
import { alert } from './stealth/perception.js';
import { createLoop } from './core/loop.js';
import { createDevices } from './core/devices.js';
import { buildDojo } from './world/dojo.js';
import { buildOutdoor } from './world/outdoor.js';
import { lockedTarget } from './combat/targets.js';
import { createScreenFx } from './fx/screen.js';
import { createDogFigure, poseDog, dogAttackLow } from './fx/dog.js';
import { createFigure, posePlayer, poseBoss, bladeWorld, attackLow, makeArrowMesh, makeShurikenMesh } from './fx/characters.js';
import { whenFighterReady } from './fx/fighterMesh.js';
import { createPadMenu } from './ui/padMenu.js';
import { createTrail } from './fx/trail.js';
import { createSparks } from './fx/sparks.js';
import { createBlood } from './fx/blood.js';
import { createCameraRig } from './fx/camera.js';
import { createHud } from './fx/hud.js';
import { initAudio, sfx, applyVolumes } from './fx/audio.js';
import { createMusic } from './fx/music.js';
import { createIntro } from './ui/intro.js';
import { createTweakPanel, loadOverrides } from './ui/tweak.js';
import { lerp, wrapAngle } from './core/math.js';
import { loadSave, writeSave, newSave, recordDefeat, learn, ART_INFO } from './campaign/save.js';
import { createShrineMenu } from './ui/shrineMenu.js';
import { createCutscene } from './ui/cutscene.js';
import { buildMountain, makeAreaGate } from './world/mountain.js';
import { LEVEL, BERG } from './world/level.js';
import { occluderSet } from './fx/camera.js';

// Test/automation API: the headless harness drives the pure simulation through this.
window.__dojo = { config, createSim, stepSim, forceBossString, hashSim, makeInput, alert };

const params = new URLSearchParams(location.search);
if (!params.has('defaults')) loadOverrides();

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(devicePixelRatio, config.render.maxPixelRatio);
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(config.camera.fov, 1, 0.1, 400);
const dojo = buildDojo(scene);
const screenFx = createScreenFx(scene, document.getElementById('screenfx'));

const outdoor = buildOutdoor(scene);
// The gate at the back of the master's garden: the way to the mountain path, open after the trial.
const exitGate = makeAreaGate(scene, 0, 26.85, Math.PI);
let mountain = null; // the mountain path's scenery while you are there (src/world/mountain.js)
let area = 'dojo';
function setArea(next) {
  if (next === area) return;
  if (next === 'berg') {
    dojo.setVisible(false); outdoor.root.visible = false; exitGate.group.visible = false;
    mountain = buildMountain(scene); // switches the camera occluders to the mountain's set
  } else {
    if (mountain) { mountain.dispose(); mountain = null; }
    occluderSet('dojo');
    dojo.setVisible(true); outdoor.root.visible = true; exitGate.group.visible = true;
  }
  area = next;
  renderer.compile(scene, camera);
}
const playerFig = createFigure({ robe: 0x5d6b70, trim: 0x2c2a26, scarf: 0xd8cdb4 });
scene.add(playerFig.root);
const playerTrail = createTrail(scene, 0xcfe3ff);
const sparks = createSparks(scene);
const blood = createBlood(scene);
const slashDir = new THREE.Vector3(), lastTip = new THREE.Vector3(); // player blade-tip motion, for blood direction
const rig = createCameraRig(camera);
const hud = createHud(document.getElementById('hud'));
const devices = createDevices(canvas);
const music = createMusic();
window.__dojo.music = music;

// Enemy look by kind
const LOOKS = {
  boss: { robe: 0x6a2a24, trim: 0xd8b25a, skin: 0xb8957a, scale: 1.1, hat: true },
  trainee: { robe: 0x3f5a8c, trim: 0xe6e0d0, skin: 0xc9a888, scale: 1.0 },
  guard: { robe: 0x6b5a45, trim: 0x2b2b2b, skin: 0xc29f80, scale: 1.0, strawHat: true },
  brute: { robe: 0x2c2f36, trim: 0x8b2a1e, skin: 0xa88466, scale: 1.3, hat: true },
  shield: { robe: 0x4a3a2c, trim: 0x6b2a1e, skin: 0xb8957a, scale: 1.08, hat: true, shield: true },
  archer: { robe: 0x55603e, trim: 0x2b2b2b, skin: 0xc29f80, scale: 1.0, strawHat: true, weapon: 'bow' },
  bandit: { robe: 0x5a4632, trim: 0x3a2a1e, skin: 0xb08a6a, scale: 1.04, strawHat: true },
  shinobi: { robe: 0x1d2127, trim: 0x3a3f48, skin: 0xb8957a, under: 0x2a2e36, scarf: 0x1d2127, scale: 0.95, headband: true },
  leader: { robe: 0x4a2e24, trim: 0x9a7a3a, skin: 0xa88466, scale: 1.14, hat: true, weapon: 'naginata' },
  oni: { robe: 0x3b2a1a, trim: 0xc9a227, skin: 0xa8382a, under: 0x6a5a3a, scale: 1.9, weapon: 'kanabo', horns: true },
  spear: { robe: 0x2e4a48, trim: 0xb8342a, skin: 0xd2b090, under: 0xcfc6b2, scale: 0.97, ponytail: true, headband: true, weapon: 'spear' },
};
let enemyViews = []; // { fig, trail, e }

// Modes: level (full slice), boss (duel), trainee (duel), spear (duel)
let saved = { mode: 'level', easy: false };
try { saved = { mode: localStorage.getItem('dojo-mode') || 'level', easy: localStorage.getItem('dojo-easy') === '1' }; } catch { /* ignore */ }
const viewDirTmp = new THREE.Vector3();
const state = { save: params.has('nosave') ? null : loadSave(), menu: null, mode: params.get('mode') || params.get('opponent') || saved.mode, easy: params.has('easy') || saved.easy, checkpoint: null, time: 0, sim: null, paused: true, showFrames: params.has('frames'), tweakOpen: false, started: false, counts: {} };
window.__dojo.renderer = renderer;
window.__dojo.game = state;
window.__dojo.rig = rig;
window.__dojo.camera = camera;
window.__dojo.scene = scene;
window.__dojo.shadow = () => dojo.shadowInfo();
window.__dojo.playerFig = playerFig;
window.__dojo.devices = devices;
window.__dojo.enemyViews = () => enemyViews;

function buildEnemyViews(sim) {
  for (const v of enemyViews) { scene.remove(v.fig.root); v.trail.dispose(); }
  enemyViews = sim.enemies.map((e) => {
    const fig = e.kind === 'dog' ? createDogFigure() : createFigure(LOOKS[e.kind] || LOOKS.guard);
    scene.add(fig.root);
    return { fig, trail: createTrail(scene, e.kind === 'guard' || e.kind === 'bandit' ? 0xffb080 : 0xff7a5a), e };
  });
}

// Modes: the campaign ('level' = the dojo area, 'berg' = the mountain path; 'continue' / 'new' from the
// menu) and the practice duels (boss, trainee, spear, dog). The campaign reads and writes state.save.
const CAMPAIGN = new Set(['level', 'berg']);
const AREA_NAME = { level: 'dojo', berg: 'berg' };
function saveNow() { if (state.save && !params.has('nosave')) writeSave(state.save); refreshMenu(); }
function newGame(mode = state.mode, { spawnAt, quiet = false } = {}) {
  blood.clear();
  if (mode === 'new') { state.save = newSave(); saveNow(); mode = 'level'; }
  if (mode === 'continue') mode = state.save && state.save.shrine && state.save.area === 'berg' ? 'berg' : 'level';
  if (!['level', 'berg', 'boss', 'trainee', 'spear', 'dog'].includes(mode)) mode = 'level'; // dog: practice duel, ?mode=dog only
  const campaign = CAMPAIGN.has(mode);
  if (campaign && !state.save) state.save = newSave();
  state.mode = mode;
  try { localStorage.setItem('dojo-mode', campaign ? 'level' : mode); } catch { /* ignore */ }
  const difficulty = state.easy ? 'easy' : 'normal';
  const seed = (Date.now() & 0xffff) | 1;
  const sv = state.save;
  if (campaign && spawnAt === undefined) spawnAt = sv.shrine && sv.area === AREA_NAME[mode] ? sv.shrine : null;
  state.checkpoint = typeof spawnAt === 'string' ? spawnAt : null;
  state.sim = campaign
    ? createSim({ seed, mode, difficulty, spawnAt, progress: { defeated: sv.defeated, arts: sv.arts, trialDone: sv.trialDone } })
    : createSim({ seed, opponent: mode, difficulty });
  buildEnemyViews(state.sim);
  if (area !== 'dojo') setArea('dojo'); // reset the dojo's scenery while it is shown, then switch
  dojo.reset();
  if (state.sim.world.wallBroken) dojo.breakWall({ x: 0, z: 9 });
  setArea(mode === 'berg' ? 'berg' : 'dojo');
  dojo.setDoor(mode === 'level' ? 'open' : 'closed');
  outdoor.setShrineLit(sv && sv.shrine);
  if (mountain) mountain.setShrineLit(sv && sv.shrine);
  exitGate.setOpen(!!state.sim.trialDone);
  rig.yaw = state.sim.player.yaw;
  const shrineName = state.checkpoint && [...LEVEL.shrines, ...BERG.shrines].find((s) => s.id === state.checkpoint)?.name;
  const label = mode === 'berg' ? (shrineName || 'Der Bergpfad') : mode === 'level' ? (shrineName || 'Der Weg zum Dojo') : mode === 'trainee' ? 'Übung · Trainingspartner' : mode === 'spear' ? 'Übung · die Speerkämpferin' : mode === 'dog' ? 'Übung · der Wachhund' : 'Übung · der Meister';
  if (!quiet) hud.showBanner(label + (state.easy ? ' · Leicht' : ''), 1600);
  const ez = document.getElementById('easy');
  if (ez) ez.checked = state.easy;
  document.querySelectorAll('[data-opp]').forEach((b) => b.classList.toggle('sel', b.dataset.opp === state.mode));
}
newGame();
// Compile every shader up front (grass, water, fighters...) so nothing stutters the first time it
// comes into view; fighters attach once their glTF has loaded, so compile again then.
renderer.compile(scene, camera);
// Load the inlined glyph font now. Browsers only fetch a web font when text using it is first shown;
// the 危 warning is visible for well under a second, so it used to vanish while the font was still
// loading (font-display: block hides text meanwhile). Preloading makes it ready before any fight.
if (document.fonts) document.fonts.load('700 84px "Dojo Glyphs"', '危死剣心道場◆◐→≈').catch(() => {});
whenFighterReady(() => renderer.compile(scene, camera));

// ---- events -> fx/audio ----------------------------------------------------
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
function sprayKill(e) {
  const v = enemyViews[e.id];
  if (!v || e.who === 'player') return;
  const p = state.sim.player;
  // the finishing thrust goes forward through the body; blood exits out the far side, a little up
  tmpDir.set(Math.sin(p.yaw), 0.35, Math.cos(p.yaw));
  blood.spray(e.at, tmpDir, v.e.pos.y, config.fx.blood.deathblowMult);
  v.flashT = config.fx.enemyFlash.duration;
}
const tmpDir = new THREE.Vector3();
const threat = { low: 0, side: 0 };
// Arrows in flight / stuck (sim.arrows): a small pool of meshes, oriented along their velocity.
const arrowMeshes = [], arrowFwd = new THREE.Vector3(0, 0, 1), arrowDir = new THREE.Vector3();
const enemyStars = [];
function drawArrows(sim, alpha) {
  const list = (sim.arrows || []).filter((a) => !a.star);
  const stars = (sim.arrows || []).filter((a) => a.star); // a shinobi's thrown stars
  while (enemyStars.length < stars.length) { const m = makeShurikenMesh(); scene.add(m); enemyStars.push(m); }
  for (let i = 0; i < enemyStars.length; i++) {
    const m = enemyStars[i], a = stars[i];
    m.visible = !!a && a.done !== 'deflected' && a.done !== 'hit';
    if (!m.visible) continue;
    const back = a.done ? 0 : (1 - alpha) / 60;
    m.position.set(a.x - a.vx * back, a.y - a.vy * back, a.z - a.vz * back);
    if (a.done) m.rotation.set(0.35, a.id * 1.7, 0.2, 'YXZ'); else m.rotation.set(0.15, state.time * 40 + a.id, 0, 'XYZ');
  }
  while (arrowMeshes.length < list.length) { const m = makeArrowMesh(); scene.add(m); arrowMeshes.push(m); }
  for (let i = 0; i < arrowMeshes.length; i++) {
    const m = arrowMeshes[i], a = list[i];
    m.visible = !!a;
    if (!a) continue;
    const back = a.done ? 0 : (1 - alpha) / 60; // interpolate between fixed steps
    arrowDir.set(a.vx, a.vy, a.vz).normalize();
    m.position.set(a.x - a.vx * back, a.y - a.vy * back, a.z - a.vz * back).addScaledVector(arrowDir, -0.85 + (a.done ? 0.25 : 0)); // tip at the sim point
    m.quaternion.setFromUnitVectors(arrowFwd, arrowDir);
  }
}
// The Oni's shockwaves (sim.waves): a bright ring of snow and dust running along the ground.
const waveMeshes = [];
const waveGeo = new THREE.RingGeometry(0.82, 1, 48); waveGeo.rotateX(-Math.PI / 2);
function drawWaves(sim) {
  const list = sim.waves || [];
  while (waveMeshes.length < list.length) {
    const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = 2; scene.add(m); waveMeshes.push(m);
  }
  for (let i = 0; i < waveMeshes.length; i++) {
    const m = waveMeshes[i], w = list[i];
    m.visible = !!w;
    if (!w) continue;
    const r = Math.max(0.3, w.r);
    m.position.set(w.x, 0.06, w.z);
    m.scale.set(r + w.width / 2, 1 + w.clearHeight, r + w.width / 2);
    m.material.opacity = 0.85 * (1 - w.r / w.maxRadius);
  }
}
// Your shuriken (sim.shuriken): spinning flat in flight, tilted into whatever stopped them.
const starMeshes = [];
function drawShuriken(sim, alpha, time) {
  const list = sim.shuriken || [];
  while (starMeshes.length < list.length) { const m = makeShurikenMesh(); scene.add(m); starMeshes.push(m); }
  for (let i = 0; i < starMeshes.length; i++) {
    const m = starMeshes[i], s = list[i];
    m.visible = !!s;
    if (!s) continue;
    const back = s.done ? 0 : (1 - alpha) / 60;
    m.position.set(s.x - s.vx * back, s.y - s.vy * back, s.z - s.vz * back);
    if (s.done) m.rotation.set(s.done === 'wall' ? 1.2 : 0.35, s.id * 1.7, 0.2, 'YXZ');
    else m.rotation.set(0.15, time * 40 + s.id, 0, 'XYZ');
  }
} // 0..1: how low the incoming attack is (player guard pose)
window.__dojo.threat = threat;
function handleEvent(e) {
  const sim = state.sim;
  state.counts[e.type] = (state.counts[e.type] || 0) + 1;
  if (e.shake) rig.addShake(e.shake);
  switch (e.type) {
    case 'perfectDeflect': devices.rumble(0.35, 70); sfx.perfect(); sparks.burst('perfect', e.at); screenFx.flash(0.35, '#fff6e0'); break;
    case 'shieldBlock': sfx.enemyBlock(true); sparks.burst('block', e.at); break; // your hit lands on his shield
    case 'shieldBash': devices.rumble(0.6, 140); sfx.grab(); sparks.burst('dust', e.at); rig.addShake(0.25); break;
    case 'arrowDraw': sfx.bowDraw(); break;
    case 'arrowFire': sfx.bowRelease(); break;
    case 'arrowBlock': devices.rumble(0.2, 60); sfx.block(); sparks.burst('block', e.at); break;
    case 'arrowDeflect': devices.rumble(0.35, 70); sfx.perfect(); sparks.burst('perfect', e.at); screenFx.flash(0.25, '#fff6e0'); break;
    case 'arrowStuck': sfx.arrowThunk(); break;
    case 'block': devices.rumble(0.2, 60); sfx.block(); sparks.burst('block', e.at); break; // you block
    case 'bossBlock': sfx.enemyBlock(e.kind === 'spear' || e.kind === 'leader'); sparks.burst('block', e.at); break; // your hit is blocked
    case 'bossDeflect': sfx.enemyDeflect(e.kind === 'spear' || e.kind === 'leader'); sparks.burst('perfect', e.at); break; // he/she deflects YOU
    case 'playerHit': devices.rumble(0.8, 160); sfx.hit(); sparks.burst('hit', e.at); screenFx.hitPulse(e.perilous ? 1.2 : 1); break;
    case 'bossHit': {
      sfx.hit(); sparks.burst('hit', e.at);
      const v = enemyViews[e.id];
      if (v) { v.flashT = config.fx.enemyFlash.duration; blood.spray(e.at, slashDir, v.e.pos.y); }
      break;
    }
    case 'grabbed': devices.rumble(1, 300); sfx.grab(); sparks.burst('hit', e.at); screenFx.hurt(1); hud.showBanner('Gepackt · dem 危 Griff ausweichen', 1300, 'red'); break;
    case 'swing': if (e.art) sfx.artSwing(e.art); else sfx.swing(e.combo === 2); break;
    case 'art': devices.rumble(0.3, 90); hud.showBanner(ART_INFO[e.art].name, 700); break;
    case 'artNotReady': sfx.empty(); break;
    case 'shurikenThrow': sfx.shurikenThrow(); break;
    case 'shurikenHit': sfx.shurikenHit(); sparks.burst('hit', e.at); if (e.id != null) { const v = enemyViews[e.id]; if (v) v.flashT = config.fx.enemyFlash.duration * 0.6; } break;
    case 'shurikenBlocked': sfx.shurikenBlocked(); sparks.burst('block', e.at); break;
    case 'shurikenStuck': sfx.shurikenStuck(); break;
    case 'shurikenPickup': sfx.pickup(); break;
    case 'shurikenEmpty': sfx.empty(); hud.showBanner('Keine Shuriken mehr', 800); break;
    case 'bossMove':
      if (e.kind === 'dog') sfx.snarl(e.move === 'leap');
      if (e.perilous) { sfx.perilous(); hud.perilous(Math.max(0.6, e.startup / 60), e.id); screenFx.perilous(); }
      else if (e.kind !== 'dog' && !/feint/.test(e.move)) setTimeout(() => sfx.swing(e.move === 'overhead' || e.move === 'slashC' || e.kind === 'oni'), Math.max(0, (e.startup - 6) * 16.7));
      break;
    case 'postureBreak': devices.rumble(e.who === 'player' ? 0.9 : 0.5, 220); sfx.postureBreak(); sparks.burst('perfect', e.at); screenFx.shockwave(e.at, e.who === 'boss' ? 0xffc070 : 0xff5040); if (e.who === 'player') hud.showBanner('Haltung gebrochen', 900, 'red'); break;
    case 'deathblow': devices.rumble(0.9, 260); if (!e.trial) sprayKill(e); sfx.deathblow(); sparks.burst('death', e.at); screenFx.flash(0.6, '#ff2a10'); screenFx.shockwave(e.at, 0xff3020); if (!e.trial && !['guard', 'archer', 'shield', 'dog', 'bandit', 'shinobi'].includes(e.kind)) hud.showBanner('Todesstoß', 1600, 'red big'); break;
    case 'stealthKill': devices.rumble(0.7, 200); sprayKill(e); sfx.deathblow(); sparks.burst('death', e.at); screenFx.flash(0.45, '#ff2a10'); hud.showBanner(e.aerial ? 'Todesstoß von oben' : 'Todesstoß aus dem Hinterhalt', 1300, 'red'); break;
    case 'mikiri': sfx.mikiri(); sparks.burst('dust', e.at); hud.showBanner('Mikiri-Konter', 900); break;
    case 'jumpKick': sfx.kick(); sparks.burst('dust', e.at); break;
    case 'sweepDodged': sparks.burst('dust', { ...e.at, y: e.at.y - 1.2 }); break;
    case 'dodge': sfx.step(); break;
    case 'land': sfx.step(); break;
    case 'lockon': sfx.lock(); break;
    case 'suspicious': sfx.suspicious(); break;
    case 'alerted': sfx.alerted(); hud.flagAlert(e.id); break;
    case 'bark': sfx.bark(); break;
    case 'lostTrack': hud.flagLost(e.id); break;
    case 'rest': rest(e.id); break;
    case 'restBlocked': sfx.empty(); hud.showBanner('Kein Rasten, solange dich Feinde jagen', 1400, 'red'); break;
    case 'drink': sfx.drink(); break;
    case 'healed': sfx.pickup(); sparks.burst('dust', e.at); break;
    case 'flaskEmpty': sfx.empty(); hud.showBanner('Keine Heilflasche mehr · ein Schrein füllt sie auf', 1300); break;
    case 'artLocked': hud.showBanner(`${ART_INFO[e.art].name}: noch nicht gelernt (Schrein)`, 1200); break;
    case 'trialPassed': trialPassed(e); break;
    case 'areaExit': changeArea(e.to); break;
    case 'bossStart': if (state.mode === 'level') dojo.setDoor('closed'); sfx.wallBreak(); hud.showBanner(state.sim.boss.cfg.name, 2600, 'big'); break;
    case 'phase': hud.showBanner(e.kind === 'boss' ? 'Er erhebt sich erneut' : e.kind === 'oni' ? 'Der Oni rast' : 'Noch nicht besiegt', 2200, 'red big'); break;
    case 'slam': devices.rumble(0.7, 200); sfx.wallBreak(); sparks.burst('dust', e.at); rig.addShake(0.45); break;
    case 'waveCleared': sparks.burst('dust', { ...state.sim.player.pos, y: state.sim.player.pos.y + 0.2 }); break;
    case 'wallBreak': setTimeout(() => { dojo.breakWall(state.sim.boss.pos); sfx.wallBreak(); rig.addShake(0.5); screenFx.flash(0.4, '#dfe6ff'); }, 900); break;
    case 'enemyKilled': {
      const pts = CAMPAIGN.has(state.mode) && state.save ? recordDefeat(config, state.save, e.key, e.rank) : 0;
      if (pts) saveNow();
      if (e.kind === 'brute') hud.showBanner('Der Hofwächter fällt', 1800);
      const ptsTxt = pts ? ` · +${pts} ${pts === 1 ? 'Punkt' : 'Punkte'}` : '';
      if (e.kind === 'spear') hud.showBanner('Shirane Aoi ist besiegt' + ptsTxt, 2400, 'big');
      if (e.kind === 'leader') hud.showBanner('Gonzō ist besiegt' + ptsTxt, 2400, 'big');
      if (e.kind === 'oni') { hud.showBanner('Der Oni ist bezwungen' + ptsTxt, 3200, 'big'); setTimeout(() => hud.showBanner('Der Weg durch den Bambuswald folgt in Meilenstein 7', 3200), 3400); }
      break;
    }
    case 'bossDefeated': hud.showBanner('Sieg · R / A für eine neue Runde', 6000, 'big'); break;
    case 'playerDied': sfx.death(); hud.showBanner((e.fell ? 'Abgestürzt · ' : '') + (CAMPAIGN.has(state.mode) ? `死 · R / A: zurück ${state.save && state.save.shrine ? 'zum Schrein' : 'zum Anfang'}` : '死 · R / A: noch einmal'), 6000, 'red big'); break;
  }
}

// ---- campaign: shrines, the trial, area changes ---------------------------------
const shrineMenu = createShrineMenu(document.getElementById('shrine'), config);
const cutscene = createCutscene(document.getElementById('cutscene'));
const loadingEl = document.getElementById('loading'), hudEl = document.getElementById('hud');
window.__dojo.shrineMenu = shrineMenu; window.__dojo.cutscene = cutscene;
window.__dojo.save = () => state.save;
// Resting: save, rebuild the area around that shrine (refills, enemies back), then the shrine menu.
function rest(id) {
  const sh = [...LEVEL.shrines, ...BERG.shrines].find((s) => s.id === id);
  if (!sh || !state.save) return;
  state.save.shrine = id;
  state.save.area = AREA_NAME[state.mode] || 'dojo';
  saveNow();
  sfx.checkpoint();
  newGame(state.mode, { spawnAt: id, quiet: true });
  state.menu = 'shrine';
  document.exitPointerLock?.();
  shrineMenu.open(sh, state.save, {
    onLearn(name) { if (learn(config, state.save, name)) { state.sim.player.arts = { ...state.save.arts }; saveNow(); sfx.perfect(); } },
    onClose() { state.menu = null; devices.syncPad(); if (!devices.meta.usingPad) requestLock(); hud.showBanner(sh.name, 1400); },
  });
}
function trialPassed(e) {
  const pts = state.save ? recordDefeat(config, state.save, e.key, e.rank) : 0;
  state.save.trialDone = true;
  saveNow();
  exitGate.setOpen(true);
  state.sim.world.doorSealed = false; dojo.setDoor('open'); // the trial is over: the dojo opens again
  const m = state.sim.boss, pl = state.sim.player;
  state.menu = 'cutscene';
  setTimeout(() => cutscene.play([
    { who: 'Kuroba Sōen', text: 'Genug. Steck dein Schwert ein.', sec: 3.2 },
    { who: 'Kuroba Sōen', text: 'Du hast mich nicht mit Kraft bezwungen, sondern mit Geduld. Das ist alles, was ich dich lehren konnte.', sec: 5.5 },
    { who: 'Kuroba Sōen', text: 'Kagehara sammelt seine Krieger im Bergtempel. Wer das Tal befreien will, muss dort beginnen.', sec: 5.5 },
    { who: 'Kuroba Sōen', text: 'Nimm den Pfad hinter dem Garten. Ich halte das Dojo, bis du zurückkehrst.', sec: 5 },
    { who: '', text: 'Die Prüfung ist bestanden.' + (pts ? ` +${pts} Punkte für Kampfkünste: an einem Schrein einlösen.` : ''), sec: 4 },
  ], {
    // from the side of the line between you, slowly circling
    center: { x: (m.pos.x + pl.pos.x) / 2, y: m.pos.y, z: (m.pos.z + pl.pos.z) / 2 },
    startAngle: Math.atan2(m.pos.x - pl.pos.x, m.pos.z - pl.pos.z) + Math.PI * 0.42,
    done() { state.menu = null; devices.syncPad(); hud.showBanner('Der Weg zum Bergpfad ist offen', 2600, 'big'); },
  }), 1400);
}
function changeArea(to) {
  if (state.menu) return;
  state.menu = 'loading';
  loadingEl.querySelector('b').textContent = to === 'berg' ? 'Der Bergpfad' : 'Das Dojo';
  loadingEl.classList.remove('hidden');
  setTimeout(() => {
    newGame(to === 'berg' ? 'berg' : 'level', { spawnAt: to === 'berg' ? null : { x: 0, z: 23.6, yaw: Math.PI } });
    saveNow();
    setTimeout(() => { loadingEl.classList.add('hidden'); state.menu = null; devices.syncPad(); }, 450);
  }, 650);
}

function cutScreen(tip) {
  const at = dojo.cutScreens(tip);
  if (at) { sfx.paper(); sparks.burst('paper', at); }
}

// ---- loop ------------------------------------------------------------------
const loop = createLoop({
  step() {
    if (devices.meta.restart) { devices.meta.restart = false; if (!state.menu) newGame(CAMPAIGN.has(state.mode) ? 'continue' : state.mode); }
    if (devices.meta.pause) { devices.meta.pause = false; setPaused(!state.paused); }
    if (state.paused || state.menu) return;
    devices.meta.dead = state.sim.player.state === 'dead';
    const input = devices.sample(rig.yaw);
    const events = stepSim(state.sim, input);
    for (const e of events) handleEvent(e);
  },
  render(alpha, dt) {
    const sim = state.sim, p = sim.player;
    const a = sim.hitstop > 0 ? 1 : alpha;
    const lerpBody = (fig, body) => {
      fig.root.position.set(lerp(body.prev.x, body.pos.x, a), lerp(body.prev.y, body.pos.y, a), lerp(body.prev.z, body.pos.z, a));
      fig.root.rotation.y = body.prev.yaw + wrapAngle(body.yaw - body.prev.yaw) * a;
    };
    state.time += dt;
    lerpBody(playerFig, p);
    const calm = (sim.mode === 'level' || sim.mode === 'berg') && !sim.enemies.some((e) => e.awareness === 'alerted' && e.state !== 'dead' && e.state !== 'dormant');
    // the nearest attacking enemy's move sets how low your guard sits (known from its first frame)
    // and which side it comes at: where its weapon tip is, across your body (last frame's pose)
    let threatD = 7, threatV = null;
    for (const v of enemyViews) {
      const al = v.fig.dog ? dogAttackLow(v.e) : attackLow(v.fig, v.e);
      if (al === null) continue;
      const dd = Math.hypot(v.e.pos.x - p.pos.x, v.e.pos.z - p.pos.z);
      if (dd < threatD) { threatD = dd; threatV = v; threat.low = al; }
    }
    if (threatV) {
      bladeWorld(threatV.fig, tmpA, tmpB);
      const lx = (tmpB.x - p.pos.x) * -Math.cos(p.yaw) + (tmpB.z - p.pos.z) * Math.sin(p.yaw); // + = your right
      threat.side = Math.max(-1, Math.min(1, lx / 0.6));
    } else if (p.state !== 'guard' && p.state !== 'blockstun' && p.state !== 'deflectstun') { threat.low = 0; threat.side = 0; }
    const pp = posePlayer(playerFig, p, { calm: calm && !p.lockOn, dt, guardLow: threat.low, guardSide: threat.side });
    bladeWorld(playerFig, tmpA, tmpB); playerTrail.push(tmpA, tmpB, pp.trail);
    if (p.state === 'attack') slashDir.subVectors(tmpB, lastTip); // tip velocity this frame = slash direction
    lastTip.copy(tmpB);
    if (pp.trail) cutScreen(tmpB);
    for (const v of enemyViews) {
      const e = v.e;
      const near = Math.abs(e.pos.z - p.pos.z) < 70;
      v.fig.root.visible = e.state !== 'dead' || e.t < 240;
      if (!near) { v.fig.root.visible = false; continue; }
      lerpBody(v.fig, e);
      if (e.air) v.fig.root.position.y += e.air; // a shinobi's leap
      const bp = v.fig.dog ? poseDog(v.fig, e, dt) : poseBoss(v.fig, e, dt);
      if (!v.fig.dog) v.fig.bladeMat.emissive.setRGB(bp.glow * 0.9, bp.glow * 0.75, bp.glow * 0.5);
      if (v.fig.bow) v.fig.bow.userData.nocked.material.emissive.setRGB(bp.glow * 1.2, bp.glow, bp.glow * 0.6); // release glint
      if (v.fig.mesh) { // white hit flash (config.fx.enemyFlash)
        v.flashT = Math.max(0, (v.flashT || 0) - Math.min(dt, 1 / 30));
        const F = config.fx.enemyFlash, k = v.flashT > 0 ? F.intensity * (v.flashT / Math.max(0.01, F.duration)) : 0;
        for (const m of v.fig.flashMats || [v.fig.mesh.material]) m.emissive.setRGB(k, k, k);
      }
      bladeWorld(v.fig, tmpA, tmpB); v.trail.push(tmpA, tmpB, bp.trail);
      if (bp.trail) cutScreen(tmpB);
    }
    drawArrows(sim, a);
    drawShuriken(sim, a, state.time);
    sparks.update(dt);
    blood.update(dt);
    dojo.update(dt, state.time, playerFig.root.position, camera.getWorldDirection(viewDirTmp));
    if (area === 'dojo') outdoor.update(dt, state.time, playerFig.root.position);
    if (mountain) mountain.update(dt, state.time, playerFig.root.position, sim.world);
    drawWaves(sim, dt);
    screenFx.update(dt, p.stats.vitality / p.stats.maxVitality);

    const look = state.paused ? { yaw: 0, pitch: 0 } : devices.look(dt);
    if (camera.fov !== config.camera.fov) { camera.fov = config.camera.fov; camera.updateProjectionMatrix(); }
    const tg = lockedTarget(sim);
    const tv = tg && enemyViews[tg.id];
    if (intro && intro.active) { intro.update(dt); intro.pose(camera, state.time); }
    else if (cutscene.active) { cutscene.update(dt); cutscene.pose(camera); }
    else rig.update(dt, look, playerFig.root.position, tv ? tv.fig.root.position : null, !!tv, sim.world, Math.min(p.groundY ?? 0, playerFig.root.position.y));
    hudEl.style.visibility = cutscene.active ? 'hidden' : '';
    renderer.render(scene, camera);
    adaptResolution(dt);
    padMenu.update(dt);
    hud.usingPad = devices.meta.usingPad;
    hud.update(sim, project, state.showFrames);
    music.setMood(pickMood(sim));
  },
});

// Which music plays (src/fx/music.js crossfades between moods):
//   title card, intro and the start menu: 'title' · dead or the boss beaten: silence
//   boss fight (duel, or the dojo door has sealed): 'boss', 'boss2' from phase 2
//   training duel, or any guard alerted on the path: 'tension' · otherwise 'explore'
function pickMood(sim) {
  if ((intro && intro.active) || (!state.started && state.paused)) return 'title';
  const p = sim.player, b = sim.boss;
  if (p.state === 'dead') return 'none';
  if (sim.mode === 'berg') {
    if (b && b.state !== 'dead' && sim.world.doorSealed) return b.phase >= 2 ? 'boss2' : 'boss';
    return sim.enemies.some((e) => e.awareness === 'alerted' && e.state !== 'dead' && e.state !== 'dormant') ? 'tension' : 'explore';
  }
  if (b && b.state === 'dead') return 'none';
  if (b && b.state === 'yielded') return 'explore';
  if (b && (sim.mode !== 'level' ? sim.boss.kind === 'boss' : sim.world.doorSealed)) return b.phase >= 2 ? 'boss2' : 'boss';
  if (sim.mode !== 'level') return 'tension';
  return sim.enemies.some((e) => e.awareness === 'alerted' && e.state !== 'dead' && e.state !== 'dormant') ? 'tension' : 'explore';
}

const proj = new THREE.Vector3();
function project(x, y, z) {
  proj.set(x, y, z).project(camera);
  return { x: (proj.x * 0.5 + 0.5) * innerWidth, y: (-proj.y * 0.5 + 0.5) * innerHeight, visible: proj.z < 1 && proj.z > -1 };
}

// Adaptive resolution: frame time is smoothed; when it stays under ~50 fps the pixel ratio steps
// down by 0.25 (every 2 s). After 20 s at a steady ~60 fps it tries one step up again; if that step
// drops the rate again, it stays at the lower setting for the session.
const perf = { ema: 1 / 60, t: 0, fps: 60, good: 0, triedUp: false, locked: false };
function adaptResolution(dt) {
  if (!(dt > 0) || dt > 0.25) return;
  perf.ema += (dt - perf.ema) * 0.05;
  perf.fps = 1 / perf.ema;
  window.__dojo.fps = perf.fps;
  perf.t += dt;
  if (perf.t < 2) return;
  const R = config.render, maxR = Math.min(devicePixelRatio, R.maxPixelRatio);
  perf.good = perf.fps >= 57 ? perf.good + perf.t : 0;
  perf.t = 0;
  let next = pixelRatio;
  if (!R.adaptive) next = maxR;
  else if (perf.fps < 50 && pixelRatio > R.minPixelRatio) { next = Math.max(R.minPixelRatio, pixelRatio - 0.25); if (perf.triedUp) perf.locked = true; perf.triedUp = false; }
  else if (!perf.locked && perf.good >= 20 && pixelRatio < maxR) { next = Math.min(maxR, pixelRatio + 0.25); perf.triedUp = true; perf.good = 0; }
  next = Math.min(next, maxR);
  if (next !== pixelRatio) { pixelRatio = next; renderer.setPixelRatio(pixelRatio); resize(); }
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---- overlay / pause / pointer lock ----------------------------------------
// "Fortsetzen" shows where the save stands; it is greyed out until there is anything to continue.
function hasProgress() { const s = state.save; return !!(s && (s.shrine || s.defeated.length)); }
function refreshMenu() {
  const b = document.getElementById('btn-continue');
  if (!b) return;
  const s = state.save, sh = s && s.shrine && [...LEVEL.shrines, ...BERG.shrines].find((x) => x.id === s.shrine);
  b.disabled = !hasProgress();
  b.querySelector('span').textContent = hasProgress()
    ? `${sh ? sh.name : 'Der Weg zum Dojo'} · ${s.points} ${s.points === 1 ? 'Punkt' : 'Punkte'}${s.trialDone ? ' · Prüfung bestanden' : ''}${s.arts.whirl || s.arts.cleave ? ' · ' + Object.keys(s.arts).filter((k) => s.arts[k]).map((k) => ART_INFO[k].name).join(', ') : ''}`
    : 'Noch kein Spielstand: rasten an einem Schrein speichert.';
}
const overlay = document.getElementById('overlay');
const tweakRoot = document.getElementById('tweak');
createTweakPanel(tweakRoot, () => { configMeta.version++; applyVolumes(); syncVolumeSliders(); });
function toggleTweak() {
  state.tweakOpen = !state.tweakOpen;
  tweakRoot.classList.toggle('open', state.tweakOpen);
  if (state.tweakOpen) document.exitPointerLock?.(); else if (!state.paused) requestLock();
}
document.getElementById('tweak-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleTweak(); });

let padMenu = null; // gamepad menu control, created below
function setPaused(p) {
  state.paused = p;
  overlay.classList.toggle('hidden', !p);
  if (!p) { initAudio(); sfx.ambience(); devices.syncPad(); }
  else padMenu?.clear();
}
function requestLock() {
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* headless */ }
}
overlay.addEventListener('click', (e) => {
  const opp = e.target.closest && e.target.closest('[data-opp]');
  if (e.target.closest && e.target.closest('.easy, .vols')) return; // the checkbox and sliders handle themselves
  if (opp && opp.disabled) return;
  if (opp) newGame(opp.dataset.opp);
  state.started = true; requestLock(); setPaused(false);
});
canvas.addEventListener('click', () => { if (!state.paused && document.pointerLockElement !== canvas && !state.tweakOpen) requestLock(); });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && !state.tweakOpen && !devices.meta.usingPad && state.started) setPaused(true);
});
addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (intro && intro.active) return;
  // Layout-independent: Tab and F2 match physical keys; backquote kept as an alternative.
  if (e.code === 'Tab' || e.code === 'F2' || e.code === 'Backquote') { e.preventDefault(); toggleTweak(); }
  if (e.code === 'F3' || e.code === 'KeyT') { e.preventDefault(); state.showFrames = !state.showFrames; }
  if (e.code === 'KeyH') document.getElementById('help').classList.toggle('hidden');
  if (e.code === 'KeyP') setPaused(!state.paused);
  if (state.paused && e.code === 'KeyE') { const ez = document.getElementById('easy'); ez.checked = !ez.checked; ez.dispatchEvent(new Event('change')); }
  if (state.paused && ['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) newGame({ Digit1: hasProgress() ? 'continue' : 'new', Digit2: 'boss', Digit3: 'trainee', Digit4: 'spear' }[e.code]);
});
document.getElementById('easy').addEventListener('change', (e) => {
  state.easy = e.target.checked;
  try { localStorage.setItem('dojo-easy', state.easy ? '1' : '0'); } catch { /* ignore */ }
  newGame();
});

addEventListener('gamepadconnected', () => { devices.meta.usingPad = true; });

// gamepad control of the overlay and the tweak panel
padMenu = createPadMenu({
  devices, overlay, tweakRoot,
  isPaused: () => state.paused && !(intro && intro.active), isTweakOpen: () => state.tweakOpen,
  toggleTweak: () => { toggleTweak(); devices.syncPad(); },
  resume: () => { state.started = true; setPaused(false); },
  pause: () => setPaused(true),
  shrine: shrineMenu,
  canInteract: () => !!(state.sim && state.sim.nearShrine),
});
refreshMenu();

// Music / effects volume sliders in the menu. They edit config.audio through the tweak panel's own
// input (so the value is saved with the rest of the config and the two stay in step).
const volSliders = [...overlay.querySelectorAll('.vol input')];
function syncVolumeSliders() {
  for (const el of volSliders) {
    const v = config.audio[el.dataset.audio];
    if (document.activeElement !== el) el.value = v;
    el.nextElementSibling.textContent = Math.round(v * 100) + '%';
  }
}
for (const el of volSliders) {
  el.addEventListener('input', () => {
    const tw = tweakRoot.querySelector(`input[data-p="audio.${el.dataset.audio}"]`);
    if (tw) { tw.value = el.value; tw.dispatchEvent(new Event('input', { bubbles: true })); }
    else { config.audio[el.dataset.audio] = +el.value; applyVolumes(); }
    el.nextElementSibling.textContent = Math.round(el.value * 100) + '%';
  });
}
syncVolumeSliders();

// Title card + intro flyover (src/ui/intro.js); then the mode menu.
let intro = null;
if (!params.has('autostart') && !params.has('nointro') && config.intro.enabled) {
  overlay.classList.add('hidden');
  intro = createIntro({
    root: document.getElementById('intro'),
    onStart: () => { initAudio(); sfx.ambience(); },
    onDone: () => { if (state.paused) overlay.classList.remove('hidden'); devices.syncPad(); },
  });
  window.__dojo.intro = intro;
}

if (params.has('autostart')) setPaused(false);
loop.start();
