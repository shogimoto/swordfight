// Title card + intro flyover. Shown on load (not with ?autostart or ?nointro, or when
// config.intro.enabled is 0):
//   1. Title card "道場 Dojo" over a slow drift above the hillside. The first key, click or pad
//      button also unlocks Web Audio (browsers only allow sound after a gesture) — onStart().
//   2. The camera flies along the level (hillside → bridge → gate → courtyard → dojo door) over
//      config.intro.seconds, with a few lines of text. Any key, click or pad button skips it.
//   3. onDone() hands over to the mode menu.
// While active the render loop takes the camera from pose() instead of the follow rig.
import * as THREE from 'three';
import { config } from '../config.js';
import { LEVEL, bridgeX, terrainHeight } from '../world/level.js';

const LINES = [
  // [start, end] as fractions of the flight, then the text
  [0.04, 0.27, 'Burgherr Kagehara hat das Tal besetzt. Ein Pfad im Mondlicht führt hinauf zum alten Dojo.'],
  [0.32, 0.55, 'Seine Wachen halten das Tor. Geh ungesehen, oder kämpfe dich durch.'],
  [0.60, 0.83, 'Drinnen wartet dein Meister mit einer letzten Prüfung. Lies seine Klinge. Pariere. Triff.'],
];

export function createIntro({ root, onStart, onDone }) {
  const bx = bridgeX();
  const y = (x, z, h) => Math.max(0, terrainHeight(x, z)) + h;
  // camera positions and look targets, sampled with Catmull-Rom splines
  const posPts = [
    [16, 13, -170], [bx + 10, 7, -126], [bx + 7, 4.2, -112], [-4, 7, -88],
    [-24, 10, -66], [-14, 9, -42], [6, 5, -26], [0, 3.1, -17],
  ].map(([x, h, z]) => new THREE.Vector3(x, y(x, z, h), z));
  const lookPts = [
    [0, 1, -146], [bx, 0.5, -110], [bx, 1, -104], [0, 3, -72],
    [-4, 3, -50], [0, 2, -30], [0, 3, -12], [0, 2.6, -8],
  ].map(([x, h, z]) => new THREE.Vector3(x, y(x, z, h), z));
  const posCurve = new THREE.CatmullRomCurve3(posPts, false, 'centripetal');
  const lookCurve = new THREE.CatmullRomCurve3(lookPts, false, 'centripetal');

  root.innerHTML = `
    <div class="bars"></div>
    <div class="title"><h1>道場</h1><h2>Dojo</h2><p class="press">beliebige Taste · Klick · oder ein Gamepad-Knopf</p></div>
    <div class="line"></div>
    <p class="skip">beliebige Taste / Knopf: überspringen</p>
    <div class="fade"></div>`;
  const titleEl = root.querySelector('.title'), lineEl = root.querySelector('.line'), skipEl = root.querySelector('.skip'), fadeEl = root.querySelector('.fade');

  const s = { phase: 'title', t: 0, active: true, padPrev: null, lineIdx: -1 };
  const tmpP = new THREE.Vector3(), tmpL = new THREE.Vector3();
  root.classList.remove('hidden');

  function gesture() {
    if (s.phase === 'title') { s.phase = 'flight'; s.t = 0; titleEl.classList.add('gone'); skipEl.classList.add('on'); onStart && onStart(); }
    else if (s.phase === 'flight') finish();
  }
  function finish() {
    if (s.phase === 'out' || s.phase === 'done') return;
    s.phase = 'out'; s.t = 0;
    fadeEl.classList.add('on');
    lineEl.classList.remove('on');
  }
  const onKey = (e) => {
    if (!s.active || e.repeat) return;
    if (['Tab', 'F2', 'F3', 'F5', 'F11', 'F12'].includes(e.code) || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); e.stopImmediatePropagation(); gesture();
  };
  const onPointer = (e) => { if (!s.active) return; e.preventDefault(); gesture(); };
  addEventListener('keydown', onKey, true);
  root.addEventListener('pointerdown', onPointer);

  function pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }
    if (!pad) { s.padPrev = null; return; }
    const b = pad.buttons.map((x) => !!x && x.pressed);
    const last = s.padPrev;
    s.padPrev = b;
    if (last && b.some((v, i) => v && !last[i])) gesture(); // ignore buttons already held on the first poll
  }

  return {
    get active() { return s.active; },
    get phase() { return s.phase; },
    seek(f) { if (s.phase === 'flight') s.t = f * Math.max(3, config.intro.seconds); }, // tests / screenshots
    skip() { if (s.phase === 'title') gesture(); finish(); },
    update(dt) {
      if (!s.active) return;
      pollPad();
      s.t += Math.min(dt, 0.1);
      if (s.phase === 'flight') {
        const f = s.t / Math.max(3, config.intro.seconds);
        let idx = -1;
        for (let i = 0; i < LINES.length; i++) if (f >= LINES[i][0] && f < LINES[i][1]) idx = i;
        if (idx !== s.lineIdx) {
          s.lineIdx = idx;
          if (idx >= 0) { lineEl.textContent = LINES[idx][2]; lineEl.classList.add('on'); } else lineEl.classList.remove('on');
        }
        if (f >= 1) finish();
      } else if (s.phase === 'out' && s.t > 0.9) {
        s.phase = 'done'; s.active = false;
        removeEventListener('keydown', onKey, true);
        root.classList.add('hidden');
        onDone && onDone();
      }
    },
    // camera pose for this frame
    pose(camera, time) {
      let u;
      if (s.phase === 'title') u = 0.012 * (1 - Math.cos(time * 0.15)); // slow drift near the start
      else {
        const f = s.phase === 'flight' ? Math.min(1, s.t / Math.max(3, config.intro.seconds)) : 1;
        u = f * f * (3 - 2 * f); // ease in and out
        if (s.phase === 'out') u = 1;
      }
      posCurve.getPointAt(Math.min(1, u), tmpP);
      lookCurve.getPointAt(Math.min(1, u + 0.01), tmpL);
      camera.position.copy(tmpP);
      camera.lookAt(tmpL);
    },
  };
}
