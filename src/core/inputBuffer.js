// Input buffering lives in the simulation: presses are timestamped in "active" sim frames
// (frames that are not frozen by hit-stop) and consumed by the state machines when they can act.
import { config } from '../config.js';

export const ACTIONS = ['attack', 'deflect', 'dodge', 'jump', 'lockon', 'throw', 'heal'];

export function createInputBuffer() {
  return { pressedAt: { attack: -1e9, deflect: -1e9, dodge: -1e9, jump: -1e9, lockon: -1e9, throw: -1e9, heal: -1e9 } };
}

export function recordPresses(buf, input, frame) {
  for (const a of ACTIONS) if (input.pressed[a]) buf.pressedAt[a] = frame;
}

function windowFor(action) {
  return action === 'deflect' ? config.input.deflectBufferFrames : config.input.bufferFrames;
}

export function peek(buf, action, frame) {
  return frame - buf.pressedAt[action] <= windowFor(action);
}

export function consume(buf, action, frame) {
  if (!peek(buf, action, frame)) return false;
  buf.pressedAt[action] = -1e9;
  return true;
}

export function clearBuffer(buf, action) { buf.pressedAt[action] = -1e9; }
