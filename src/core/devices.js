// Keyboard + mouse (pointer lock) and Gamepad API -> one InputFrame per simulation step.
// Presses are latched between steps so a tap shorter than one sim frame is never lost.
import { config } from '../config.js';
import { makeInput } from './inputFrame.js';

const KEYMAP = {
  attack: ['KeyJ'],
  deflect: ['KeyK'],
  dodge: ['ShiftLeft', 'ShiftRight', 'KeyL'],
  jump: ['Space'],
  lockon: ['KeyQ'],
  crouch: ['ControlLeft', 'KeyC'],
  throw: ['KeyE'],
  heal: ['KeyR'], // R restarts instead once you are dead
  interact: ['KeyF'], // rest at a shrine
};
// Standard gamepad mapping (Xbox names / PlayStation names)
const PAD = { jump: 0 /* A / Cross */, dodge: 1 /* B / Circle */, deflect: 4 /* LB / L1 */, attack: 5 /* RB / R1 */, crouch: 10 /* L3 */, lockon: 11 /* R3 */, restart: 8, pause: 9, throw: 2 /* X / Square */, heal: 12 /* D-pad up */, interact: 3 /* Y / Triangle (near a shrine; else the tweak panel) */ };
// Triggers double the shoulder buttons (LT/L2 = deflect, RT/R2 = attack) for players who prefer them.
const TRIGGER = { deflect: 6, attack: 7 };

export function createDevices(canvas) {
  const keys = new Set();
  const latch = { attack: false, deflect: false, dodge: false, jump: false, lockon: false, throw: false, heal: false, interact: false };
  const mouse = { left: false, right: false, dx: 0, dy: 0 };
  let padPrev = [];
  let padCrouch = false;
  const meta = { restart: false, pause: false, usingPad: false, menuCapture: false, dead: false };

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
    if (e.code === 'KeyR' && meta.dead) { meta.restart = true; latch.heal = false; }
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

  // Radial deadzone: the whole stick vector is rescaled, so diagonals and slow walks stay smooth
  // (a per-axis deadzone snaps gentle diagonals onto the axes). Optional response curve for look.
  const stick = (x, y, curve = 1) => {
    const d = config.input.padDeadzone, m = Math.hypot(x, y);
    if (m < d) return [0, 0];
    const k = Math.pow(Math.min(1, (m - d) / (1 - d)), curve) / m;
    return [x * k, y * k];
  };
  const btn = (pad, i) => !!pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > config.input.padTriggerThreshold);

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
      if (pad && meta.menuCapture) padPrev = pad.buttons.map((x) => x.pressed); // a menu has the pad
      else if (pad) {
        const b = pad.buttons.map((x, i) => (i === TRIGGER.deflect || i === TRIGGER.attack ? btn(pad, i) : x.pressed));
        const edge = (i) => b[i] && !padPrev[i];
        const [lx, ly] = stick(pad.axes[0] || 0, pad.axes[1] || 0);
        if (lx || ly || b.some(Boolean)) meta.usingPad = true;
        mx += lx; my -= ly;
        for (const a of ['attack', 'deflect', 'dodge', 'jump', 'lockon', 'throw', 'heal', 'interact']) if (edge(PAD[a]) || (a in TRIGGER && edge(TRIGGER[a]))) inp.pressed[a] = true;
        if (b[PAD.deflect] || b[TRIGGER.deflect]) deflect = true;
        if (edge(PAD.crouch)) padCrouch = !padCrouch;
        if (edge(PAD.restart)) meta.restart = true;
        if (meta.dead && edge(PAD.jump)) meta.restart = true; // A / Cross retries after death
        // Start (pause / resume) is handled by ui/padMenu.js, which also runs while paused
        padPrev = b;
      }
      inp.moveX = Math.max(-1, Math.min(1, mx));
      inp.moveY = Math.max(-1, Math.min(1, my));
      inp.held.deflect = deflect;
      inp.held.crouch = crouch || padCrouch;
      return inp;
    },
    // Forget pad buttons already held (e.g. the A that picked a menu item) so they don't fire in-game.
    syncPad() { const pad = readPad(); padPrev = pad ? pad.buttons.map((x) => x.pressed) : []; },
    // Called once per render frame for camera look.
    look(dt) {
      let yaw = -mouse.dx * config.input.mouseSensitivity;
      let pitch = mouse.dy * config.input.mouseSensitivity;
      mouse.dx = mouse.dy = 0;
      const pad = meta.menuCapture ? null : readPad();
      if (pad) {
        const I = config.input;
        const [rx, ry] = stick(pad.axes[2] || 0, pad.axes[3] || 0, I.padLookCurve);
        yaw -= rx * I.padLookSpeed * dt;
        pitch += ry * I.padLookSpeed * dt * I.padPitchScale * (I.padInvertY ? -1 : 1);
      }
      return { yaw, pitch };
    },
    // Short vibration (strength 0..1). Only when the last input came from a controller.
    rumble(strength, ms) {
      if (!config.input.padRumble || !meta.usingPad) return;
      const pad = readPad();
      const act = pad && (pad.vibrationActuator || (pad.hapticActuators && pad.hapticActuators[0]));
      if (!act) return;
      try {
        if (act.playEffect) act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: Math.min(1, strength * 1.3) });
        else if (act.pulse) act.pulse(strength, ms);
      } catch { /* unsupported */ }
    },
  };
}
