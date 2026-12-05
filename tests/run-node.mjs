// Fast loop: runs the replay scenarios directly against src/ in Node.
import { config } from '../src/config.js';
import { createSim, stepSim, forceBossString, hashSim } from '../src/core/sim.js';
import { makeInput } from '../src/core/inputFrame.js';
import { scenarios } from './scenarios.js';

const api = { config, createSim, stepSim, forceBossString, hashSim, makeInput };
let failed = 0;
for (const t of scenarios(api)) {
  try { t.fn(); console.log('  ok   ' + t.name); }
  catch (e) { failed++; console.log('  FAIL ' + t.name + '\n       ' + e.message); }
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
