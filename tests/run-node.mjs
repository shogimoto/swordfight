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
// every non-ASCII character shown by the game must be in the inlined glyph font (no missing-glyph boxes)
{
  const { readFileSync, readdirSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const root = new URL('..', import.meta.url).pathname;
  const have = new Set(JSON.parse(readFileSync(join(root, 'src/assets/fonts/dojo-glyphs.json'), 'utf8')).glyphs);
  const files = [join(root, 'index.html')];
  const walkDir = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walkDir(p); else if (/\.(js|css|html)$/.test(n)) files.push(p); } };
  walkDir(join(root, 'src'));
  // Latin-1, Latin Extended-A and basic punctuation are in every system text font
  const COMMON = /[\u00A0-\u017F\u2013\u2014\u2018-\u201D\u2026]/u;
  const missing = new Set();
  for (const f of files) {
    // comments are not shown on screen
    const text = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '');
    for (const ch of text) if (ch.codePointAt(0) > 127 && !COMMON.test(ch) && !have.has(ch)) missing.add(ch + ' (' + f.replace(root, '') + ')');
  }
  if (missing.size) { failed++; console.log('  FAIL every on-screen glyph is in the inlined font\n       missing: ' + [...missing].join(', ')); }
  else console.log('  ok   every on-screen glyph is in the inlined font');
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
