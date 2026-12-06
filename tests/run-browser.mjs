// Headless harness against the BUILT single file (dist/index.html):
//  1. file size report (+ 2 MB budget check)
//  2. no external requests, no console errors
//  3. replay scenarios run inside the page against the shipped bundle (window.__dojo)
//  4. device path smoke test (real key events -> sim) and a screenshot of the arena
import { chromium } from 'playwright';
import { statSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { scenarios } from './scenarios.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const file = resolve(root, 'dist/index.html');
const outDir = resolve(root, 'test-results');
mkdirSync(outDir, { recursive: true });

let failed = 0;
const ok = (name) => console.log('  ok   ' + name);
const fail = (name, msg) => { failed++; console.log('  FAIL ' + name + '\n       ' + msg); };

const size = statSync(file).size;
console.log(`dist/index.html: ${(size / 1024).toFixed(1)} KiB`);
size < 2 * 1024 * 1024 ? ok('file size under 2 MB') : fail('file size under 2 MB', `${size} bytes`);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
const external = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url()); });

await page.goto(pathToFileURL(file).href + '?defaults&mode=boss&nointro');
await page.waitForFunction(() => window.__dojo && window.__dojo.game, null, { timeout: 15000 });

// --- replay scenarios inside the page ---------------------------------------
const results = await page.evaluate((src) => {
  // eslint-disable-next-line no-eval
  const define = (0, eval)('(' + src + ')');
  return define(window.__dojo).map((t) => {
    try { t.fn(); return { name: t.name, ok: true }; } catch (e) { return { name: t.name, ok: false, msg: String(e.message || e) }; }
  });
}, scenarios.toString());
for (const r of results) (r.ok ? ok('[replay] ' + r.name) : fail('[replay] ' + r.name, r.msg));

// --- live game smoke: real keyboard events through the device layer ----------
await page.click('#overlay');
await page.waitForTimeout(400);
const f0 = await page.evaluate(() => window.__dojo.game.sim.frame);
await page.keyboard.down('KeyW');
await page.waitForTimeout(500);
await page.keyboard.up('KeyW');
// J = attack. The boss may be hitting us, so keep tapping until a swing goes out.
let sawAttack = false;
for (let i = 0; i < 20 && !sawAttack; i++) {
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(120);
  sawAttack = await page.evaluate(() => (window.__dojo.game.counts.swing || 0) > 0);
}
const f1 = await page.evaluate(() => window.__dojo.game.sim.frame);
f1 > f0 + 20 ? ok('live loop advances the simulation') : fail('live loop advances the simulation', `${f0} -> ${f1}`);
sawAttack ? ok('keyboard J starts an attack through the device layer') : fail('keyboard attack', 'player never entered attack');
await page.keyboard.press('KeyQ');
await page.waitForTimeout(1500);
const lock = await page.evaluate(() => window.__dojo.game.sim.player.lockOn);
lock ? ok('Q locks on') : fail('Q locks on', 'lockOn false');
// --- gamepad through the device layer (fake Gamepad API object) ---------------
await page.evaluate(() => {
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  window.__fakePad = pad;
  navigator.getGamepads = () => [pad];
});
const swings0 = await page.evaluate(() => window.__dojo.game.counts.swing || 0);
let padSwing = false;
for (let i = 0; i < 12 && !padSwing; i++) {
  await page.evaluate(() => { window.__fakePad.buttons[7].value = 0.6; }); // RT half pulled
  await page.waitForTimeout(80);
  await page.evaluate(() => { window.__fakePad.buttons[7].value = 0; });
  await page.waitForTimeout(150);
  padSwing = await page.evaluate((n) => (window.__dojo.game.counts.swing || 0) > n, swings0);
}
padSwing ? ok('gamepad: half-pulled RT attacks') : fail('gamepad trigger attack', 'no swing');
// The duel boss may be hitting us (stun stops movement), so try a few times.
let padMoved = false;
for (let i = 0; i < 6 && !padMoved; i++) {
  const pp0 = await page.evaluate(() => ({ ...window.__dojo.game.sim.player.pos }));
  await page.evaluate(() => { window.__fakePad.axes[0] = 0.3; window.__fakePad.axes[1] = -0.3; }); // gentle diagonal
  await page.waitForTimeout(400);
  const pp1 = await page.evaluate(() => ({ ...window.__dojo.game.sim.player.pos }));
  padMoved = Math.hypot(pp1.x - pp0.x, pp1.z - pp0.z) > 0.2;
}
await page.evaluate(() => { window.__fakePad.axes[0] = 0; window.__fakePad.axes[1] = 0; });
padMoved ? ok('gamepad: gentle diagonal stick walks (radial deadzone)') : fail('gamepad stick', 'did not move');
await page.evaluate(() => { navigator.getGamepads = () => []; });

await page.keyboard.press('Tab');
const tweakOpen = await page.evaluate(() => document.getElementById('tweak').classList.contains('open'));
tweakOpen ? ok('Tab opens the tweak panel') : fail('Tab opens the tweak panel', 'panel closed');
await page.keyboard.press('F2');
await page.keyboard.press('KeyT');
await page.waitForTimeout(300);
await page.screenshot({ path: resolve(outDir, 'arena.png') });
ok('screenshot -> test-results/arena.png');

// renderer is drawing the scene
const info = await page.evaluate(() => ({ calls: window.__dojo.renderer.info.render.calls, tris: window.__dojo.renderer.info.render.triangles }));
info.calls > 20 && info.tris > 1000 ? ok(`renderer draws (${info.calls} calls, ${info.tris} tris)`) : fail('renderer draws', JSON.stringify(info));

// --- full level loads and renders ----------------------------------------------
await page.goto(pathToFileURL(file).href + '?defaults&mode=level&autostart');
await page.waitForFunction(() => window.__dojo && window.__dojo.game && window.__dojo.game.sim.mode === 'level', null, { timeout: 15000 });
await page.waitForTimeout(1200);
const lv = await page.evaluate(() => ({ enemies: window.__dojo.game.sim.enemies.length, frame: window.__dojo.game.sim.frame }));
lv.enemies >= 4 && lv.frame > 20 ? ok(`level mode runs (${lv.enemies} enemies)`) : fail('level mode runs', JSON.stringify(lv));
await page.screenshot({ path: resolve(outDir, 'level.png') });

// --- the 危 perilous warning as the player sees it: font ready before the first warning, and the
// warning element really draws the glyph (not an empty/fallback box) when a perilous move starts ---
await page.goto(pathToFileURL(file).href + '?defaults&mode=boss&autostart');
await page.waitForFunction(() => window.__dojo && window.__dojo.game && window.__dojo.game.sim && window.__dojo.game.sim.frame > 5, null, { timeout: 15000 });
const earlyFont = await page.evaluate(() => document.fonts.check('700 84px "Dojo Glyphs"', '危'));
earlyFont ? ok('glyph font is loaded before the first perilous warning') : fail('glyph font preload', 'not loaded at startup');
await page.evaluate(() => { const d = window.__dojo; d.forceBossString(d.game.sim, 'thrust'); }); // perilous thrust
const kanjiShot = await page.evaluate(() => new Promise((done) => {
  const k = document.getElementById('kanji');
  const t0 = performance.now();
  const tick = () => {
    const cs = getComputedStyle(k);
    if (cs.display !== 'block') { if (performance.now() - t0 < 5000) requestAnimationFrame(tick); else done({ shown: false }); return; }
    const c = document.createElement('canvas').getContext('2d');
    c.font = `${cs.fontWeight} 84px ${cs.fontFamily}`; const withFont = c.measureText(k.textContent).width;
    c.font = `${cs.fontWeight} 84px monospace`; const fallback = c.measureText(k.textContent).width;
    // freeze a copy of the warning exactly as drawn this frame, for the screenshot below
    const copy = k.cloneNode(true); copy.id = 'kanji-copy'; copy.style.cssText = k.style.cssText + ';position:fixed;font:' + cs.font + ';color:' + cs.color + ';text-shadow:' + cs.textShadow + ';display:block;z-index:9';
    document.body.appendChild(copy);
    done({ shown: true, text: k.textContent, ready: document.fonts.check(`${cs.fontWeight} 84px ${cs.fontFamily}`, k.textContent), withFont, fallback });
  };
  tick();
}));
await page.screenshot({ path: resolve(outDir, 'kanji.png') });
kanjiShot.shown && kanjiShot.ready && kanjiShot.withFont !== kanjiShot.fallback ? ok(`perilous warning shows ${kanjiShot.text} with the inlined font (test-results/kanji.png)`) : fail('perilous kanji', JSON.stringify(kanjiShot));

// --- inlined glyph font (kanji like 死 / 危 must not depend on system fonts) ----------
const glyphFont = await page.evaluate(async () => {
  await document.fonts.load('bold 40px "Dojo Glyphs"', '死危剣心道場◆');
  const faces = [...document.fonts].filter((f) => f.family.replace(/"/g, '') === 'Dojo Glyphs');
  // measure 死 with the glyph font vs. a font that surely lacks it: different widths = real glyph
  const c = document.createElement('canvas').getContext('2d');
  c.font = 'bold 40px "Dojo Glyphs", monospace'; const a = c.measureText('死危').width;
  c.font = 'bold 40px monospace'; const b = c.measureText('死危').width;
  return { faces: faces.map((f) => f.status), a, b };
});
glyphFont.faces.includes('loaded') && glyphFont.a !== glyphFont.b ? ok('inlined glyph font loads and draws 死 / 危') : fail('glyph font', JSON.stringify(glyphFont));

// --- moon shadows reach across the courtyard, and the box follows the view and the tweak values -----
const sh = await page.evaluate(async () => {
  const D = window.__dojo, frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await frame();
  const s0 = D.shadow(), p = D.playerFig.root.position, v = D.camera.getWorldDirection(new D.camera.position.constructor());
  const ahead = ((s0.centre.x - p.x) * v.x + (s0.centre.z - p.z) * v.z) / Math.hypot(v.x, v.z);
  const keep = D.config.render.shadowDistance;
  D.config.render.shadowDistance = 30; await frame();
  const s1 = D.shadow();
  D.config.render.shadowDistance = keep; await frame();
  return { half: s0.half, map: s0.mapSize, ahead, live: s1.half, back: D.shadow().half };
});
sh.half >= 40 && sh.map >= 4096 && sh.ahead > 10 && sh.live === 30 && sh.back === sh.half
  ? ok(`moon shadow box ±${sh.half} m at ${sh.map}², ${sh.ahead.toFixed(0)} m ahead of the player, tweakable live`)
  : fail('shadow distance', JSON.stringify(sh));

// --- gamepad drives the menus (fresh page, start overlay showing) ------------------
await page.goto(pathToFileURL(file).href + '?defaults&nointro');
await page.waitForFunction(() => window.__dojo && window.__dojo.game && window.__dojo.game.sim, null, { timeout: 15000 });
await page.evaluate(() => {
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  window.__fakePad = pad; navigator.getGamepads = () => [pad];
});
const press = async (i) => {
  await page.evaluate((i) => { window.__fakePad.buttons[i].pressed = true; window.__fakePad.buttons[i].value = 1; }, i);
  // headless software-GL frames are slow: hold until at least two frames have rendered
  const t0 = await page.evaluate(() => window.__dojo.game.time);
  await page.waitForFunction((t0) => window.__dojo.game.time > t0 + 0.04, t0, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(60);
  await page.evaluate((i) => { window.__fakePad.buttons[i].pressed = false; window.__fakePad.buttons[i].value = 0; }, i);
  await page.waitForTimeout(250);
};
await press(15); // D-pad right: focus the first item
await press(15); // ... then the next mode to the right
await press(15);
const focusedOpp = await page.evaluate(() => document.querySelector('.pad-focus')?.dataset.opp || document.querySelector('.pad-focus')?.textContent);
await press(0); // A
await page.waitForTimeout(200);
const menuRes = await page.evaluate(() => ({ paused: window.__dojo.game.paused, mode: window.__dojo.game.mode }));
!menuRes.paused && menuRes.mode === ({ new: 'level', continue: 'level' }[focusedOpp] || focusedOpp) ? ok(`gamepad: D-pad + A pick a mode in the menu (${menuRes.mode})`) : fail('gamepad menu pick', JSON.stringify({ focusedOpp, ...menuRes }));
const jumpedFromMenuA = await page.evaluate(() => window.__dojo.game.sim.player.state === 'air');
!jumpedFromMenuA ? ok('gamepad: the menu A press does not leak into the game') : fail('menu A leak', 'player jumped');
await press(9); // Start pauses
await page.waitForTimeout(100);
const pausedByStart = await page.evaluate(() => window.__dojo.game.paused);
await press(1); // B continues
await page.waitForTimeout(100);
const resumedByB = await page.evaluate(() => !window.__dojo.game.paused);
pausedByStart && resumedByB ? ok('gamepad: Start pauses, B continues') : fail('gamepad pause', JSON.stringify({ pausedByStart, resumedByB }));
await press(3); // Y opens the tweak panel
const before = await page.evaluate(() => document.querySelector('#tweak details[open] input')?.value);
await press(13); await press(13); await press(13); // down onto a value
const focusTag = await page.evaluate(() => document.querySelector('#tweak .pad-focus')?.tagName);
await press(15); // right: increase it
const tw = await page.evaluate(() => { const el = document.querySelector('#tweak .pad-focus'); return { open: window.__dojo.game.tweakOpen, tag: el?.tagName, value: el?.value }; });
await press(1); // B closes
const twClosed = await page.evaluate(() => !window.__dojo.game.tweakOpen);
tw.open && tw.tag === 'INPUT' && twClosed ? ok(`gamepad: Y opens the tweak panel, D-pad edits a value (${tw.value}), B closes`) : fail('gamepad tweak', JSON.stringify({ before, focusTag, ...tw, twClosed }));
await page.evaluate(() => { navigator.getGamepads = () => []; });

// --- hit feedback: a clean hit flashes the enemy white and sprays blood (visual only) -------
await page.goto(pathToFileURL(file).href + '?defaults&mode=trainee&autostart');
await page.waitForFunction(() => window.__dojo && window.__dojo.game && window.__dojo.game.sim && window.__dojo.game.sim.frame > 5, null, { timeout: 15000 });
await page.evaluate(() => {
  const d = window.__dojo; d.game.sim.bossAI = false;
  const p = d.game.sim.player, t = d.game.sim.enemies[0];
  p.pos.x = p.prev.x = t.pos.x; p.pos.z = p.prev.z = t.pos.z - 1.6; p.yaw = 0;
  window.__maxE = 0;
  const tick = () => { const v = d.enemyViews()[0]; if (v && v.fig.mesh) window.__maxE = Math.max(window.__maxE, v.fig.mesh.material.emissive.r); requestAnimationFrame(tick); };
  tick();
});
for (let i = 0; i < 20 && !(await page.evaluate(() => window.__dojo.game.counts.bossHit > 0)); i++) { await page.keyboard.press('KeyJ'); await page.waitForTimeout(150); }
await page.waitForTimeout(300);
const fb = await page.evaluate(() => ({ hits: window.__dojo.game.counts.bossHit || 0, flash: window.__maxE }));
fb.hits > 0 && fb.flash > 0.3 ? ok(`hit feedback: enemy flashes white on a clean hit (peak ${fb.flash.toFixed(2)})`) : fail('hit flash', JSON.stringify(fb));

// --- intro: title card, any key starts the flight (and the music), any key skips to the menu ---
await page.goto(pathToFileURL(file).href + '?defaults&mode=level');
await page.waitForFunction(() => window.__dojo && window.__dojo.intro && window.__dojo.game.time > 0.2, null, { timeout: 15000 });
const i0 = await page.evaluate(() => ({ intro: !document.getElementById('intro').classList.contains('hidden'), menu: !document.getElementById('overlay').classList.contains('hidden'), phase: window.__dojo.intro.phase, mood: window.__dojo.music.mood }));
await page.keyboard.press('Space');
const camZ0 = await page.evaluate(() => window.__dojo.camera.position.z);
const tI = await page.evaluate(() => window.__dojo.game.time);
await page.waitForFunction((t) => window.__dojo.game.time > t + 1.5, tI, { timeout: 20000 }).catch(() => {});
const i1 = await page.evaluate((z0) => ({ phase: window.__dojo.intro.phase, moved: window.__dojo.camera.position.z - z0, audio: !!window.__dojo.music && window.__dojo.music.mood }), camZ0);
await page.keyboard.press('Space');
await page.waitForFunction(() => !window.__dojo.intro.active, null, { timeout: 10000 }).catch(() => {});
const i2 = await page.evaluate(() => ({ active: window.__dojo.intro.active, menu: !document.getElementById('overlay').classList.contains('hidden'), paused: window.__dojo.game.paused }));
i0.intro && !i0.menu && i0.phase === 'title' && i0.mood === 'title' && i1.phase === 'flight' && i1.moved > 0.5 && !i2.active && i2.menu && i2.paused
  ? ok(`intro: title card, key starts the camera flight (moved ${i1.moved.toFixed(1)} m), key skips to the menu`)
  : fail('intro', JSON.stringify({ i0, i1, i2 }));

// --- menu volume sliders write config.audio (through the tweak panel, so it is saved) ---------
const vol = await page.evaluate(() => {
  const el = document.getElementById('vol-music');
  el.value = '0.3'; el.dispatchEvent(new Event('input', { bubbles: true }));
  const tw = document.querySelector('#tweak input[data-p="audio.musicVolume"]');
  return { tweak: tw && tw.value, label: el.nextElementSibling.textContent };
});
// the gamepad nudges a focused slider with right
await page.evaluate(() => {
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  window.__fakePad = pad; navigator.getGamepads = () => [pad];
});
await press(13); // first press focuses an item
for (let i = 0; i < 6 && (await page.evaluate(() => document.querySelector('.pad-focus')?.id)) !== 'vol-music'; i++) await press(13);
await press(15);
const volPad = await page.evaluate(() => ({ focus: document.querySelector('.pad-focus')?.id, tweak: document.querySelector('#tweak input[data-p="audio.musicVolume"]').value }));
await page.evaluate(() => { navigator.getGamepads = () => []; });
vol.tweak === '0.3' && vol.label === '30%' && volPad.focus === 'vol-music' && +volPad.tweak > 0.3
  ? ok('menu: volume sliders set config.audio (mouse and gamepad left / right)')
  : fail('volume sliders', JSON.stringify({ vol, volPad }));
await page.evaluate(() => localStorage.clear());

// --- music follows the game: explore -> tension (alerted) -> boss -> boss2 -> silence on death ----
await page.goto(pathToFileURL(file).href + '?defaults&mode=level&autostart');
await page.waitForFunction(() => window.__dojo && window.__dojo.game.sim && window.__dojo.game.sim.frame > 5, null, { timeout: 15000 });
const moodAfter = async (fn) => {
  await page.evaluate(fn);
  const t = await page.evaluate(() => window.__dojo.game.time);
  await page.waitForFunction((t) => window.__dojo.game.time > t + 0.05, t, { timeout: 5000 }).catch(() => {});
  return page.evaluate(() => window.__dojo.music.mood);
};
const moods = [];
moods.push(await moodAfter(() => {}));
moods.push(await moodAfter(() => { const e = window.__dojo.game.sim.enemies[0]; e.awareness = 'alerted'; }));
moods.push(await moodAfter(() => { const s = window.__dojo.game.sim; s.enemies[0].awareness = 'unaware'; s.world.doorSealed = true; }));
moods.push(await moodAfter(() => { window.__dojo.game.sim.boss.phase = 2; }));
moods.push(await moodAfter(() => { window.__dojo.game.sim.player.state = 'dead'; }));
moods.join() === 'explore,tension,boss,boss2,none' ? ok(`music moods follow the game (${moods.join(' → ')})`) : fail('music moods', moods.join());

// --- the spear fighter: her own duel mode, with a spear (not a sword) in hand -----------------
await page.goto(pathToFileURL(file).href + '?defaults&mode=spear&autostart');
await page.waitForFunction(() => window.__dojo && window.__dojo.game.sim && window.__dojo.game.sim.frame > 5 && window.__dojo.enemyViews()[0], null, { timeout: 15000 });
const sp = await page.evaluate(() => { const v = window.__dojo.enemyViews()[0]; return { kind: window.__dojo.game.sim.boss.kind, spear: !!v.fig.spear, tip: v.fig.tipLocal.z, btn: !!document.querySelector('[data-opp="spear"]') }; });
sp.kind === 'spear' && sp.spear && sp.tip > 2 && sp.btn ? ok('spear fighter: duel mode 4 with a long spear') : fail('spear mode', JSON.stringify(sp));

// --- guard height follows the incoming weapon: low for her spear, high for the master's overhead --
const guardLow = async (mode, str, wait) => {
  await page.goto(pathToFileURL(file).href + `?defaults&mode=${mode}&autostart`);
  await page.waitForFunction(() => window.__dojo && window.__dojo.game.sim && window.__dojo.game.sim.frame > 5 && window.__dojo.enemyViews()[0]?.fig.mesh, null, { timeout: 15000 });
  await page.evaluate((s) => { const d = window.__dojo, sim = d.game.sim; sim.bossAI = false; sim.player.pos.z = sim.player.prev.z = -1.5; sim.boss.pos.z = sim.boss.prev.z = 1.5; d.forceBossString(sim, s, 'stop'); }, str);
  await page.waitForFunction((w) => window.__dojo.game.sim.boss.t >= w || window.__dojo.game.sim.boss.state !== 'attack', wait, { timeout: 10000 }).catch(() => {});
  return page.evaluate(() => window.__dojo.threat.low);
};
const lowSpear = await guardLow('spear', 'pokes', 2), lowSword = await guardLow('boss', 'cleave', 28);
await guardLow('spear', 'pokes', 13);
const side = await page.evaluate(() => window.__dojo.threat.side); // her jab ends at your right
lowSpear > 0.6 && lowSword < 0.3 && side > 0.3 ? ok(`guard height follows the attack from its first frames (spear jab ${lowSpear.toFixed(2)}, overhead ${lowSword.toFixed(2)}), low guard turns to the side it comes at (${side.toFixed(2)})`) : fail('guard height', JSON.stringify({ lowSpear, lowSword, side }));

// --- camera: on the watchtower it stays under the roof and keeps you in view ---------------------
await page.goto(pathToFileURL(file).href + '?defaults&mode=level&autostart');
await page.waitForFunction(() => window.__dojo && window.__dojo.game.sim && window.__dojo.game.sim.frame > 5, null, { timeout: 15000 });
await page.evaluate(() => {
  const d = window.__dojo, s = d.game.sim, P = s.player;
  for (const e of s.enemies) { e.perceptive = false; if (e.kind !== 'archer') e.state = 'dead'; }
  P.pos = { x: -17.5, y: 4.2, z: -54.2 }; P.prev = { ...P.pos, yaw: 2.6 }; P.yaw = 2.6; P.groundY = 4.2; d.rig.yaw = 2.6; d.rig.pitch = 0.35;
});
const tc = await page.evaluate(() => window.__dojo.game.time);
await page.waitForFunction((t) => window.__dojo.game.time > t + 1.2, tc, { timeout: 20000 }).catch(() => {});
const cam = await page.evaluate(() => { const c = window.__dojo.camera.position, P = window.__dojo.game.sim.player.pos; return { y: c.y, d: Math.hypot(c.x - P.x, c.z - P.z), py: P.y }; });
cam.py > 4 && cam.y < 6.7 && cam.y > 4.6 && cam.d > 0.5 ? ok(`camera on the watchtower stays under its roof (y ${cam.y.toFixed(2)}, ${cam.d.toFixed(1)} m behind you)`) : fail('tower camera', JSON.stringify(cam));

// --- camera keeps off walls: back to the outer wall, wall at your right shoulder, a corner ---------
{
  const inWall = [];
  for (const [x, z, yaw] of [[10, -73.0, Math.PI], [10, -72.9, -Math.PI / 2], [29.6, -71.5, -2.3]]) {
    await page.evaluate(([x, z, yaw]) => { const d = window.__dojo, P = d.game.sim.player; P.pos = { x, y: 0, z }; P.prev = { ...P.pos, yaw }; P.yaw = yaw; P.state = 'free'; d.rig.yaw = yaw; d.rig.pitch = 0.3; }, [x, z, yaw]);
    const t0 = await page.evaluate(() => window.__dojo.game.time);
    await page.waitForFunction((t) => window.__dojo.game.time > t + 1.0, t0, { timeout: 20000 }).catch(() => {});
    inWall.push(await page.evaluate(() => {
      const w = window.__dojo.game.sim.world, c = window.__dojo.camera.position, pad = 0.2;
      return w.boxes.some((b) => b.tag !== 'stream' && c.x > b.x0 - pad && c.x < b.x1 + pad && c.z > b.z0 - pad && c.z < b.z1 + pad);
    }));
  }
  !inWall.some(Boolean) ? ok('camera keeps off walls (back to a wall, wall at the shoulder, corner)') : fail('camera in wall', JSON.stringify(inWall));
}

// --- fallen enemies lie still (no walk cycle on a corpse) ------------------------------------------
{
  await page.evaluate(() => { const s = window.__dojo.game.sim; for (const e of s.enemies) { e.state = 'dead'; e.t = 0; e.walking = 3; } });
  const legs = () => page.evaluate(() => window.__dojo.enemyViews().map((v) => v.fig.legs.map((l) => (l.rotation || l.hip.rotation).x.toFixed(4)).join()).join('|'));
  await page.waitForTimeout(300);
  const l0 = await legs(); await page.waitForTimeout(600); const l1 = await legs();
  l0 === l1 ? ok('fallen enemies lie still (legs do not move)') : fail('corpse legs', l0 + ' vs ' + l1);
}

// --- campaign: beat a mini-boss, rest, learn a combat art, close, continue, change area ----------
{
  await page.goto(pathToFileURL(file).href + '?defaults&mode=level&autostart&nointro');
  await page.waitForFunction(() => window.__dojo && window.__dojo.game && window.__dojo.game.sim, null, { timeout: 15000 });
  await page.evaluate(() => { localStorage.removeItem('dojo-save'); });
  await page.goto(pathToFileURL(file).href + '?defaults&mode=level&autostart&nointro');
  await page.waitForFunction(() => window.__dojo && window.__dojo.game && window.__dojo.game.sim, null, { timeout: 15000 });
  const tick = (n = 3) => page.waitForFunction((t0) => window.__dojo.game.sim.frame > t0, 0).then(() => page.evaluate((n) => new Promise((r) => { const f0 = window.__dojo.game.sim.frame; const w = () => (window.__dojo.game.sim.frame >= f0 + n ? r() : requestAnimationFrame(w)); w(); }), n));
  // Shirane Aoi falls (her last deathblow ends)
  await page.evaluate(() => { const s = window.__dojo.game.sim; for (const e of s.enemies) e.perceptive = false; const sp = s.enemies.find((e) => e.kind === 'spear'); sp.deathblows = sp.cfg.deathblowsToKill - 1; sp.state = 'deathblown'; sp.t = 0; sp.stun = 1; });
  await tick(4);
  const afterKill = await page.evaluate(() => JSON.parse(localStorage.getItem('dojo-save') || 'null'));
  // rest at the courtyard shrine (F), learn the Whirlwind in the shrine menu
  await page.evaluate(() => { const p = window.__dojo.game.sim.player; p.pos.x = p.prev.x = 20; p.pos.z = p.prev.z = -64.6; });
  await page.waitForFunction(() => window.__dojo.game.sim.player.state === 'free', null, { timeout: 5000 }).catch(() => {}); // landed
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__dojo.shrineMenu.isOpen, null, { timeout: 5000 }).catch(() => {});
  const menuOpen = await page.evaluate(() => window.__dojo.shrineMenu.isOpen);
  await page.screenshot({ path: 'test-results/shrine-menu.png' });
  await page.click('#shrine [data-learn="whirl"]').catch(() => {});
  const learned = await page.evaluate(() => ({ save: JSON.parse(localStorage.getItem('dojo-save') || 'null'), arts: window.__dojo.game.sim.player.arts }));
  await page.click('#shrine [data-close]').catch(() => {});
  // "close the game": a fresh page load, then Fortsetzen in the main menu
  await page.goto(pathToFileURL(file).href + '?defaults&nointro');
  await page.waitForFunction(() => window.__dojo && window.__dojo.game && window.__dojo.game.sim, null, { timeout: 15000 });
  const contBtn = await page.evaluate(() => { const b = document.getElementById('btn-continue'); return { disabled: b.disabled, text: b.textContent }; });
  await page.click('#btn-continue');
  await page.waitForTimeout(300);
  const resumed = await page.evaluate(() => { const s = window.__dojo.game.sim, p = s.player; return { mode: s.mode, x: p.pos.x, z: p.pos.z, whirl: p.arts && p.arts.whirl, spear: s.enemies.find((e) => e.kind === 'spear').state, paused: window.__dojo.game.paused }; });
  const good = afterKill && afterKill.points === 1 && afterKill.defeated.includes('dojo:3') && menuOpen
    && learned.save.arts.whirl && learned.save.points === 0 && learned.save.shrine === 'vorhof' && learned.arts.whirl
    && !contBtn.disabled && /Vorhof/.test(contBtn.text) && resumed.mode === 'level' && Math.hypot(resumed.x - 20, resumed.z + 65.2) < 1.5 && resumed.whirl && resumed.spear === 'dead' && !resumed.paused;
  good ? ok('campaign: beat Shirane Aoi (+1), rest at a shrine, learn the Whirlwind, reload, Fortsetzen at that shrine') : fail('campaign save / continue', JSON.stringify({ afterKill, menuOpen, learned, contBtn, resumed }));
  // the gate behind the garden: loading screen, the mountain path, and back
  await page.evaluate(() => { const s = window.__dojo.game.sim; s.trialDone = true; s.world.wallBroken = true; const p = s.player; p.pos.x = p.prev.x = 0; p.pos.z = p.prev.z = 25.8; });
  await page.waitForFunction(() => window.__dojo.game.sim.mode === 'berg', null, { timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => !window.__dojo.game.menu, null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/berg.png' });
  const berg = await page.evaluate(() => ({ mode: window.__dojo.game.sim.mode, bg: window.__dojo.scene.background.getHexString() }));
  await page.evaluate(() => { const p = window.__dojo.game.sim.player; p.pos.x = p.prev.x = 0; p.pos.z = p.prev.z = -2.2; });
  await page.waitForFunction(() => window.__dojo.game.sim.mode === 'level', null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(900);
  const back = await page.evaluate(() => { const p = window.__dojo.game.sim.player; return { mode: window.__dojo.game.sim.mode, z: p.pos.z }; });
  berg.mode === 'berg' && back.mode === 'level' && back.z > 20 ? ok('area change: the garden gate loads the mountain path, its gate leads back') : fail('area change', JSON.stringify({ berg, back }));
}


// --- the mountain path: the temple gate closes on the Oni, its slam's shockwave is drawn ------------
{
  await page.goto(pathToFileURL(file).href + '?defaults&mode=berg&autostart&nointro&nosave');
  await page.waitForFunction(() => window.__dojo && window.__dojo.game && window.__dojo.game.sim && window.__dojo.game.sim.mode === 'berg' && window.__dojo.game.sim.frame > 5, null, { timeout: 15000 });
  await page.evaluate(() => { const s = window.__dojo.game.sim; for (const e of s.enemies) if (e.kind !== 'oni') { e.state = 'dead'; e.perceptive = false; } const p = s.player; p.pos.x = p.prev.x = 0; p.pos.z = p.prev.z = 162.5; });
  await page.waitForFunction(() => window.__dojo.game.sim.world.doorSealed, null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { const s = window.__dojo.game.sim, O = s.boss; s.bossAI = false; O.cfgName = 'oni2'; O.phase = 2; O.state = 'idle'; O.pos.x = O.prev.x = 0; O.pos.z = O.prev.z = 170; const p = s.player; p.pos.z = p.prev.z = 164; p.stats.vitality = 999; window.__dojo.forceBossString(s, 'slam', 'stop'); });
  await page.waitForFunction(() => (window.__dojo.game.sim.waves || []).some((w) => w.r > 1.5), null, { timeout: 5000 }).catch(() => {});
  await page.screenshot({ path: 'test-results/oni-shockwave.png' });
  const r = await page.evaluate(() => { const s = window.__dojo.game.sim; return { sealed: s.world.doorSealed, waves: s.waves.length, boss: document.getElementById('hud').classList.contains('no-boss') ? null : 'bar', calls: window.__dojo.renderer.info.render.calls }; });
  r.sealed && r.waves > 0 && r.boss ? ok(`mountain path: the temple gate closes, the Oni's shockwave runs (${r.calls} draw calls)`) : fail('mountain path boss', JSON.stringify(r));
}

// --- errors & network --------------------------------------------------------
external.length === 0 ? ok('no external requests') : fail('no external requests', external.join(', '));
const realErrors = errors.filter((e) => !/pointer ?lock/i.test(e));
realErrors.length === 0 ? ok('no console errors') : fail('no console errors', realErrors.join('\n       '));

await browser.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
