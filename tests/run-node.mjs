// Fast loop: runs the replay scenarios directly against src/ in Node.
import { config } from '../src/config.js';
import { createSim, stepSim, forceBossString, hashSim } from '../src/core/sim.js';
import { makeInput } from '../src/core/inputFrame.js';
import { scenarios } from './scenarios.js';
import { alert } from '../src/stealth/perception.js';

const api = { config, createSim, stepSim, forceBossString, hashSim, makeInput, alert };
let failed = 0;
for (const t of scenarios(api)) {
  try { t.fn(); console.log('  ok   ' + t.name); }
  catch (e) { failed++; console.log('  FAIL ' + t.name + '\n       ' + e.message); }
}
// Every value in the tweak panel has a plain-language tooltip.
{
  const { describeConfig } = await import('../src/ui/configHelp.js');
  const missing = [];
  const walk = (o, p) => {
    for (const [k, v] of Object.entries(o)) {
      const q = [...p, k];
      if (typeof v === 'number') { if (!describeConfig(q, config).tip) missing.push(q.join('.')); }
      else if (Array.isArray(v) && v.every((x) => typeof x === 'number')) v.forEach((_, i) => { if (!describeConfig([...q, i], config).tip) missing.push(q.join('.') + '.' + i); });
      else if (v && typeof v === 'object') walk(v, q);
    }
  };
  walk({ ...config, arena: {} }, []);
  if (missing.length) { failed++; console.log('  FAIL every config value has a tooltip\n       missing: ' + missing.join(', ')); }
  else console.log('  ok   every config value has a tooltip');
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
