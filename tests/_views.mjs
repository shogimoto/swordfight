import { chromium } from 'playwright';
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1000, height: 600 } });
await pg.goto('file:///home/user/swordfight/dist/index.html?mode=level&autostart&defaults');
await pg.waitForTimeout(2000);
const views = JSON.parse(process.argv[2]);
for (const [name, x, z, yaw] of views) {
  await pg.evaluate(([x, z, yaw]) => { const d = window.__dojo, p = d.game.sim.player; p.pos.x = p.prev.x = x; p.pos.z = p.prev.z = z; p.yaw = p.prev.yaw = yaw; d.rig.yaw = yaw; for (const e of d.game.sim.enemies) e.perceptive = false; }, [x, z, yaw]);
  await pg.waitForTimeout(900);
  await pg.screenshot({ path: `/tmp/shots/v-${name}.png` });
}
await b.close();
