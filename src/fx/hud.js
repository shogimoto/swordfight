// DOM HUD: vitality/posture bars, perilous kanji, deathblow marker, banners, frame-data overlay.
import { config } from '../config.js';


export function createHud(root) {
  root.innerHTML = `
  <div id="boss-hud">
    <div class="name"></div>
    <div class="pips"><span class="pip"></span><span class="pip"></span></div>
    <div class="bar vit"><div class="fill"></div></div>
  </div>
  <div class="posture boss"><div class="pfill"></div></div>
  <div id="player-hud">
    <div class="bar vit pvit"><div class="fill"></div></div>
  </div>
  <div class="posture player"><div class="pfill"></div></div>
  <div id="kanji">危</div>
  <div id="marker"><div class="ring"></div><div class="dot"></div></div>
  <div id="lockdot"></div>
  <div id="banner"></div>
  <pre id="frames"></pre>
  `;
  const $ = (s) => root.querySelector(s);
  const el = {
    bossVit: $('#boss-hud .vit .fill'), pips: [...root.querySelectorAll('.pip')],
    bossPost: $('.posture.boss .pfill'), bossPostBar: $('.posture.boss'),
    plVit: $('#player-hud .vit .fill'), plPost: $('.posture.player .pfill'), plPostBar: $('.posture.player'),
    name: $('#boss-hud .name'),
    kanji: $('#kanji'), marker: $('#marker'), lockdot: $('#lockdot'), banner: $('#banner'), frames: $('#frames'),
  };
  let bannerUntil = 0, kanjiUntil = 0;

  function postureStyle(fill, bar, ratio) {
    ratio = Math.min(1, Math.max(0, ratio));
    fill.style.transform = `scaleX(${ratio.toFixed(3)})`;
    const hue = 45 - 45 * ratio;
    fill.style.background = `linear-gradient(90deg, hsl(${hue},95%,45%), hsl(${hue},100%,62%), hsl(${hue},95%,45%))`;
    bar.style.opacity = ratio > 0.01 ? 1 : 0.25;
  }

  return {
    showBanner(text, ms = 1800, cls = '') {
      el.banner.textContent = text;
      el.banner.className = 'show ' + cls;
      bannerUntil = performance.now() + ms;
    },
    perilous(sec) { kanjiUntil = performance.now() + sec * 1000; el.kanji.classList.remove('pop'); void el.kanji.offsetWidth; el.kanji.classList.add('pop'); },
    update(sim, project, showFrames) {
      const p = sim.player, b = sim.boss, now = performance.now();
      el.bossVit.style.transform = `scaleX(${(b.stats.vitality / b.stats.maxVitality).toFixed(3)})`;
      el.plVit.style.transform = `scaleX(${(p.stats.vitality / p.stats.maxVitality).toFixed(3)})`;
      postureStyle(el.bossPost, el.bossPostBar, b.stats.posture / b.stats.maxPosture);
      postureStyle(el.plPost, el.plPostBar, p.stats.posture / p.stats.maxPosture);
      if (el.name.textContent !== b.cfg.name) el.name.textContent = b.cfg.name;
      el.pips.forEach((pip, i) => { pip.style.display = i < b.cfg.deathblowsToKill ? '' : 'none'; pip.classList.toggle('used', i < b.deathblows); });

      const head = project(b.pos.x, 2.55 + b.pos.y, b.pos.z);
      const chest = project(b.pos.x, 1.35, b.pos.z);
      const showK = now < kanjiUntil && head.visible;
      el.kanji.style.display = showK ? 'block' : 'none';
      if (showK) el.kanji.style.transform = `translate(${head.x}px, ${head.y}px) translate(-50%, -100%)`;
      const broken = b.state === 'broken' && chest.visible;
      el.marker.style.display = broken ? 'block' : 'none';
      if (broken) el.marker.style.transform = `translate(${chest.x}px, ${chest.y}px) translate(-50%, -50%)`;
      el.lockdot.style.display = p.lockOn && !broken && chest.visible ? 'block' : 'none';
      if (p.lockOn) el.lockdot.style.transform = `translate(${chest.x}px, ${chest.y}px) translate(-50%, -50%)`;

      if (bannerUntil && now > bannerUntil) { el.banner.className = ''; bannerUntil = 0; }

      el.frames.style.display = showFrames ? 'block' : 'none';
      if (showFrames) {
        const m = b.moveName ? b.cfg.moves[b.moveName] : null;
        let phase = '';
        if (m) phase = b.t < m.startup ? `startup ${b.t}/${m.startup}` : b.t < m.startup + m.active ? `ACTIVE ${b.t - m.startup + 1}/${m.active}` : `recovery ${b.t - m.startup - m.active}/${m.recovery}`;
        el.frames.textContent =
          `frame ${sim.frame}  active ${sim.activeFrame}  hitstop ${sim.hitstop}\n` +
          `PLAYER ${p.state} t=${p.t}${p.state === 'guard' ? `  guardT=${p.guardT} perfect<${p.perfectWindowNow}${p.guardT < p.perfectWindowNow ? '  ◆PERFECT' : ''}` : ''}\n` +
          `  vit ${p.stats.vitality.toFixed(0)}  posture ${p.stats.posture.toFixed(1)}/${p.stats.maxPosture}\n` +
          `BOSS ${b.state}${b.moveName ? ' ' + b.moveName + ' ' + phase : ''}  t=${b.t}\n` +
          `  vit ${b.stats.vitality.toFixed(0)}  posture ${b.stats.posture.toFixed(1)}/${b.stats.maxPosture}  phase ${b.phase}\n` +
          `  turtle ${b.turtle.toFixed(2)}  blockStreak ${b.blockStreak}  spam ${b.attackPresses.length}`;
      }
    },
  };
}
