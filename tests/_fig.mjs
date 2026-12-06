import { chromium } from 'playwright';
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1000, height: 640 } });
const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
const mode = process.argv[2] || 'trainee';
await pg.goto(`file:///home/user/swordfight/dist/index.html?mode=${mode}&autostart&defaults`);
await pg.waitForTimeout(2500);
const shots = JSON.parse(process.argv[3] || '[["side",1.5708]]');
for (const [n, off, key] of shots) {
  if (key) await pg.keyboard.down(key);
  await pg.evaluate((o) => { const d = window.__dojo; d.rig.yaw = d.game.sim.player.yaw + o; }, off);
  await pg.waitForTimeout(key ? 700 : 500);
  await pg.screenshot({ path: `/tmp/shots/f-${n}.png` });
  if (key) await pg.keyboard.up(key);
}
console.log(errs.slice(0, 5).join('\n'));
await b.close();
