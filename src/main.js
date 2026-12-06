// Boot: wires the deterministic simulation (core/, combat/, ai/) to rendering, audio and devices.
import * as THREE from 'three';
import { config, configMeta } from './config.js';
import { createSim, stepSim, forceBossString, hashSim } from './core/sim.js';
import { makeInput } from './core/inputFrame.js';
import { alert } from './stealth/perception.js';
import { createLoop } from './core/loop.js';
import { createDevices } from './core/devices.js';
import { buildDojo } from './world/dojo.js';
import { createScreenFx } from './fx/screen.js';
import { createFigure, posePlayer, poseBoss, bladeWorld } from './fx/characters.js';
import { createTrail } from './fx/trail.js';
import { createSparks } from './fx/sparks.js';
import { createCameraRig } from './fx/camera.js';
import { createHud } from './fx/hud.js';
import { initAudio, sfx, music } from './fx/audio.js';
import { createTweakPanel, loadOverrides } from './ui/tweak.js';
import { lerp, wrapAngle } from './core/math.js';

// Test/automation API: the headless harness drives the pure simulation through this.
window.__dojo = { config, createSim, stepSim, forceBossString, hashSim, makeInput, alert };

const params = new URLSearchParams(location.search);
if (!params.has('defaults')) loadOverrides();

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(config.camera.fov, 1, 0.1, 200);
const dojo = buildDojo(scene);
const screenFx = createScreenFx(scene, document.getElementById('screenfx'));

const playerFig = createFigure({ robe: 0x5d6b70, trim: 0x2c2a26, scarf: 0xd8cdb4 });
const opponentFigs = {
  boss: createFigure({ robe: 0x6a2a24, trim: 0xd8b25a, skin: 0xb8957a, scale: 1.1, hat: true }),
  trainee: createFigure({ robe: 0x3f5a8c, trim: 0xe6e0d0, skin: 0xc9a888, scale: 1.0 }),
};
let bossFig = opponentFigs.boss;
scene.add(playerFig.root, opponentFigs.boss.root, opponentFigs.trainee.root);
const playerTrail = createTrail(scene, 0xcfe3ff);
const bossTrail = createTrail(scene, 0xff7a5a);
const sparks = createSparks(scene);
const rig = createCameraRig(camera);
const hud = createHud(document.getElementById('hud'));
const devices = createDevices(canvas);

let savedOpponent = 'trainee', savedEasy = false;
try { savedOpponent = localStorage.getItem('dojo-opponent') || 'trainee'; savedEasy = localStorage.getItem('dojo-easy') === '1'; } catch { /* ignore */ }
const state = { opponent: params.get('opponent') || savedOpponent, easy: params.has('easy') || savedEasy, time: 0, sim: null, paused: true, showFrames: params.has('frames'), tweakOpen: false, started: false, counts: {} };
window.__dojo.renderer = renderer;
window.__dojo.game = state;

function newGame(opponent = state.opponent) {
  state.opponent = config[opponent] ? opponent : 'boss';
  try { localStorage.setItem('dojo-opponent', state.opponent); } catch { /* ignore */ }
  state.sim = createSim({ seed: (Date.now() & 0xffff) | 1, opponent: state.opponent, difficulty: state.easy ? 'easy' : 'normal' });
  dojo.reset();
  music.stop();
  for (const [k, f] of Object.entries(opponentFigs)) f.root.visible = k === state.opponent;
  bossFig = opponentFigs[state.opponent];
  rig.yaw = 0;
  hud.showBanner((state.opponent === 'trainee' ? 'Training' : 'Duel') + (state.easy ? ' · Easy' : ''), 1400);
  const ez = document.getElementById('easy');
  if (ez) ez.checked = state.easy;
  document.querySelectorAll('[data-opp]').forEach((b) => b.classList.toggle('sel', b.dataset.opp === state.opponent));
}
newGame();

// ---- events -> fx/audio ----------------------------------------------------
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
function handleEvent(e) {
  state.counts[e.type] = (state.counts[e.type] || 0) + 1;
  if (e.shake) rig.addShake(e.shake);
  switch (e.type) {
    case 'perfectDeflect': sfx.perfect(); sparks.burst('perfect', e.at); screenFx.flash(0.35, '#fff6e0'); break;
    case 'block': case 'bossBlock': sfx.block(); sparks.burst('block', e.at); break;
    case 'bossDeflect': sfx.perfect(); sparks.burst('perfect', e.at); break;
    case 'playerHit': sfx.hit(); sparks.burst('hit', e.at); screenFx.hurt(0.7); break;
    case 'bossHit': sfx.hit(); sparks.burst('hit', e.at); break;
    case 'grabbed': sfx.grab(); sparks.burst('hit', e.at); screenFx.hurt(1); hud.showBanner('Grabbed — dodge the 危 grab', 1300, 'red'); break;
    case 'swing': sfx.swing(e.combo === 2); break;
    case 'bossMove':
      if (e.perilous) { sfx.perilous(); hud.perilous(Math.max(0.6, e.startup / 60)); screenFx.perilous(); }
      else setTimeout(() => sfx.swing(e.move === 'overhead' || e.move === 'slashC'), Math.max(0, (state.sim.boss.cfg.moves[e.move].startup - 6) * 16.7));
      break;
    case 'postureBreak': sfx.postureBreak(); sparks.burst('perfect', e.at); screenFx.shockwave(e.at, e.who === 'boss' ? 0xffc070 : 0xff5040); if (e.who === 'player') hud.showBanner('Posture broken', 900, 'red'); break;
    case 'deathblow': sfx.deathblow(); sparks.burst('death', e.at); hud.showBanner('Deathblow', 1600, 'red big'); screenFx.flash(0.6, '#ff2a10'); screenFx.shockwave(e.at, 0xff3020); break;
    case 'mikiri': sfx.mikiri(); sparks.burst('dust', e.at); hud.showBanner('Mikiri counter', 900); break;
    case 'jumpKick': sfx.kick(); sparks.burst('dust', e.at); break;
    case 'sweepDodged': sparks.burst('dust', { ...e.at, y: 0.1 }); break;
    case 'dodge': sfx.step(); break;
    case 'land': sfx.step(); break;
    case 'lockon': sfx.lock(); break;
    case 'phase': hud.showBanner('He rises again', 2600, 'red big'); break;
    case 'wallBreak': setTimeout(() => { dojo.breakWall(state.sim.boss.pos); sfx.wallBreak(); rig.addShake(0.5); screenFx.flash(0.4, '#dfe6ff'); music.start(); }, 900); break;
    case 'bossDefeated': music.stop(); hud.showBanner('Victory · press R to duel again', 6000, 'big'); break;
    case 'playerDied': music.stop(); sfx.death(); hud.showBanner('死 · press R / Back to retry', 6000, 'red big'); break;
  }
}

// ---- loop ------------------------------------------------------------------
const loop = createLoop({
  step() {
    if (devices.meta.restart) { devices.meta.restart = false; newGame(); }
    if (devices.meta.pause) { devices.meta.pause = false; setPaused(!state.paused); }
    if (state.paused) return;
    const input = devices.sample(rig.yaw);
    const events = stepSim(state.sim, input);
    for (const e of events) handleEvent(e);
  },
  render(alpha, dt) {
    const sim = state.sim, p = sim.player, b = sim.boss;
    const a = sim.hitstop > 0 ? 1 : alpha;
    const lerpBody = (fig, body) => {
      fig.root.position.set(lerp(body.prev.x, body.pos.x, a), lerp(body.prev.y, body.pos.y, a), lerp(body.prev.z, body.pos.z, a));
      fig.root.rotation.y = body.prev.yaw + wrapAngle(body.yaw - body.prev.yaw) * a;
    };
    lerpBody(playerFig, p);
    lerpBody(bossFig, b);
    const pp = posePlayer(playerFig, p);
    const bp = poseBoss(bossFig, b);
    bossFig.bladeMat.emissive.setRGB(bp.glow * 0.9, bp.glow * 0.75, bp.glow * 0.5);
    state.time += dt;
    bladeWorld(playerFig, tmpA, tmpB); playerTrail.push(tmpA, tmpB, pp.trail);
    if (pp.trail) cutScreen(tmpB);
    bladeWorld(bossFig, tmpA, tmpB); bossTrail.push(tmpA, tmpB, bp.trail);
    if (bp.trail) cutScreen(tmpB);
    sparks.update(dt);
    dojo.update(dt, state.time);
    screenFx.update(dt, p.stats.vitality / p.stats.maxVitality);

    const look = state.paused ? { yaw: 0, pitch: 0 } : devices.look(dt);
    if (camera.fov !== config.camera.fov) { camera.fov = config.camera.fov; camera.updateProjectionMatrix(); }
    rig.update(dt, look, playerFig.root.position, bossFig.root.position, p.lockOn, sim.wallBroken);
    renderer.render(scene, camera);
    hud.update(sim, project, state.showFrames);
  },
});

function cutScreen(tip) {
  const at = dojo.cutScreens(tip);
  if (at) { sfx.paper(); sparks.burst('paper', at); }
}

const proj = new THREE.Vector3();
function project(x, y, z) {
  proj.set(x, y, z).project(camera);
  return { x: (proj.x * 0.5 + 0.5) * innerWidth, y: (-proj.y * 0.5 + 0.5) * innerHeight, visible: proj.z < 1 && proj.z > -1 };
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---- overlay / pause / pointer lock ----------------------------------------
const overlay = document.getElementById('overlay');
const tweakRoot = document.getElementById('tweak');
createTweakPanel(tweakRoot, () => { configMeta.version++; });
function toggleTweak() {
  state.tweakOpen = !state.tweakOpen;
  tweakRoot.classList.toggle('open', state.tweakOpen);
  if (state.tweakOpen) document.exitPointerLock?.(); else if (!state.paused) requestLock();
}
document.getElementById('tweak-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleTweak(); });

function setPaused(p) {
  state.paused = p;
  overlay.classList.toggle('hidden', !p);
  if (!p) { initAudio(); sfx.ambience(); }
}
function requestLock() {
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* headless */ }
}
overlay.addEventListener('click', (e) => {
  const opp = e.target.closest && e.target.closest('[data-opp]');
  if (e.target.closest && e.target.closest('.easy')) return; // the checkbox handles itself
  if (opp) newGame(opp.dataset.opp);
  state.started = true; requestLock(); setPaused(false);
});
canvas.addEventListener('click', () => { if (!state.paused && document.pointerLockElement !== canvas && !state.tweakOpen) requestLock(); });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && !state.tweakOpen && !devices.meta.usingPad && state.started) setPaused(true);
});
addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  // Layout-independent: Tab and F2 match physical keys; backquote kept as an alternative.
  if (e.code === 'Tab' || e.code === 'F2' || e.code === 'Backquote') { e.preventDefault(); toggleTweak(); }
  if (e.code === 'F3' || e.code === 'KeyT') { e.preventDefault(); state.showFrames = !state.showFrames; }
  if (e.code === 'KeyH') document.getElementById('help').classList.toggle('hidden');
  if (e.code === 'KeyP') setPaused(!state.paused);
  if (state.paused && e.code === 'KeyE') { const ez = document.getElementById('easy'); ez.checked = !ez.checked; ez.dispatchEvent(new Event('change')); }
  if (state.paused && (e.code === 'Digit1' || e.code === 'Digit2')) newGame(e.code === 'Digit1' ? 'trainee' : 'boss');
});
document.getElementById('easy').addEventListener('change', (e) => {
  state.easy = e.target.checked;
  try { localStorage.setItem('dojo-easy', state.easy ? '1' : '0'); } catch { /* ignore */ }
  newGame();
});

addEventListener('gamepadconnected', () => { devices.meta.usingPad = true; });

if (params.has('autostart')) setPaused(false);
loop.start();
