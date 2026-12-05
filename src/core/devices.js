// Keyboard + mouse (pointer lock) and Gamepad API -> one InputFrame per simulation step.
// Presses are latched between steps so a tap shorter than one sim frame is never lost.
import { config } from '../config.js';
import { makeInput } from './inputFrame.js';

const KEYMAP = {
  attack: ['KeyJ'],
  deflect: ['KeyK'],
  dodge: ['ShiftLeft', 'ShiftRight', 'KeyL'],
  jump: ['Space'],
  lockon: ['KeyQ', 'KeyF'],
  crouch: ['ControlLeft', 'KeyC'],
};
// Standard gamepad mapping (Xbox names / PlayStation names)
const PAD = { jump: 0 /* A / Cross */, dodge: 1 /* B / Circle */, deflect: 4 /* LB / L1 */, attack: 5 /* RB / R1 */, crouch: 10 /* L3 */, lockon: 11 /* R3 */, restart: 8, pause: 9 };

export function createDevices(canvas) {
  const keys = new Set();
  const latch = { attack: false, deflect: false, dodge: false, jump: false, lockon: false };
  const mouse = { left: false, right: false, dx: 0, dy: 0 };
  let padPrev = [];
  let padCrouch = false;
  const meta = { restart: false, pause: false, usingPad: false };

  function actionForKey(code) {
    for (const [a, list] of Object.entries(KEYMAP)) if (list.includes(code)) return a;
    return null;
  }
  addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (['Space', 'ControlLeft', 'Tab', 'F2'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    const a = actionForKey(e.code);
    if (a && a in latch) latch[a] = true;
    if (e.code === 'KeyR') meta.restart = true;
    meta.usingPad = false;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); mouse.left = mouse.right = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('mousedown', (e) => {
    if (document.pointerLockElement !== canvas) return;
    if (e.button === 0) { mouse.left = true; latch.attack = true; }
    if (e.button === 2) { mouse.right = true; latch.deflect = true; }
    if (e.button === 1) { latch.lockon = true; e.preventDefault(); }
    meta.usingPad = false;
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.left = false;
    if (e.button === 2) mouse.right = false;
  });
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return;
    mouse.dx += e.movementX; mouse.dy += e.movementY;
  });

  const dz = (v) => {
    const d = config.input.padDeadzone;
    return Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d);
  };

  function readPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  return {
    meta,
    // Called once per simulation step.
    sample(camYaw) {
      const inp = makeInput({ camYaw });
      let mx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      let my = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      let deflect = mouse.right || KEYMAP.deflect.some((k) => keys.has(k));
      let crouch = KEYMAP.crouch.some((k) => keys.has(k));
      Object.assign(inp.pressed, latch);
      for (const k in latch) latch[k] = false;

      const pad = readPad();
      if (pad) {
        const b = pad.buttons.map((x) => x.pressed);
        const edge = (i) => b[i] && !padPrev[i];
        const lx = dz(pad.axes[0] || 0), ly = dz(pad.axes[1] || 0);
        if (lx || ly || b.some(Boolean)) meta.usingPad = true;
        mx += lx; my -= ly;
        for (const a of ['attack', 'deflect', 'dodge', 'jump', 'lockon']) if (edge(PAD[a])) inp.pressed[a] = true;
        if (b[PAD.deflect]) deflect = true;
        if (edge(PAD.crouch)) padCrouch = !padCrouch;
        if (edge(PAD.restart)) meta.restart = true;
        if (edge(PAD.pause)) meta.pause = true;
        padPrev = b;
      }
      inp.moveX = Math.max(-1, Math.min(1, mx));
      inp.moveY = Math.max(-1, Math.min(1, my));
      inp.held.deflect = deflect;
      inp.held.crouch = crouch || padCrouch;
      return inp;
    },
    // Called once per render frame for camera look.
    look(dt) {
      let yaw = -mouse.dx * config.input.mouseSensitivity;
      let pitch = mouse.dy * config.input.mouseSensitivity;
      mouse.dx = mouse.dy = 0;
      const pad = readPad();
      if (pad) {
        yaw -= dz(pad.axes[2] || 0) * config.input.padLookSpeed * dt;
        pitch += dz(pad.axes[3] || 0) * config.input.padLookSpeed * dt * 0.6;
      }
      return { yaw, pitch };
    },
  };
}
