// DOM HUD: vitality/posture bars, perilous kanji, deathblow marker, banners, frame-data overlay.
import { config } from '../config.js';
import { focusEnemy, lockedTarget, deathblowTarget, stealthTarget } from '../combat/targets.js';
import { isHidden } from '../stealth/perception.js';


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
  <div id="enemy-marks"></div>
  <div id="hidden">◐ versteckt</div>
  <div id="prompt"></div>
  <div id="tools">
    <div class="flasks" title="Heilflaschen (R / Steuerkreuz hoch): ein Schrein füllt sie auf"><svg viewBox="0 0 20 24"><path d="M7 1h6v4l1 1v2c3 1 5 4 5 7 0 5-4 8-9 8s-9-3-9-8c0-3 2-6 5-7V6l1-1z"/></svg><b>0</b></div>
    <div class="stars" title="Shuriken (E / X): steckengebliebene wieder aufheben, ein Schrein füllt auf"><svg viewBox="-10 -10 20 20"><path d="M0-9 2-2 9 0 2 2 0 9-2 2-9 0-2-2Z"/><circle r="1.6" fill="#111"/></svg><b>0</b></div>
    <div class="art" data-art="whirl" title="Wirbelschnitt: Blocken halten + Werfen"><i></i><span>Wirbelschnitt</span><small>Block + E</small></div>
    <div class="art" data-art="cleave" title="Doppelhieb: Blocken halten + Angriff"><i></i><span>Doppelhieb</span><small>Block + J</small></div>
  </div>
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
  let bannerUntil = 0, kanjiUntil = 0, kanjiId = 0;
  const marksRoot = $('#enemy-marks'), hiddenEl = $('#hidden');
  const starsEl = $('#tools .stars b'), starsBox = $('#tools .stars');
  const flaskEl = $('#tools .flasks b'), flaskBox = $('#tools .flasks'), promptEl = $('#prompt');
  let promptTxt = '';
  const artEls = [...root.querySelectorAll('#tools .art')].map((e) => ({ name: e.dataset.art, el: e, ring: e.querySelector('i'), keys: e.querySelector('small') }));
  let lastPad = null;
  const marks = [];
  const alertUntil = {};
  function markFor(i) {
    while (marks.length <= i) {
      const m = document.createElement('div');
      m.className = 'emark';
      m.innerHTML = '<div class="aw"><span></span></div><div class="mb"><div class="mv"></div><div class="mp"></div></div>';
      marksRoot.appendChild(m);
      marks.push({ el: m, aw: m.querySelector('.aw'), awTxt: m.querySelector('.aw span'), mb: m.querySelector('.mb'), mv: m.querySelector('.mv'), mp: m.querySelector('.mp') });
    }
    return marks[i];
  }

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
    flagAlert(id) { alertUntil[id] = performance.now() + 1800; },
    flagLost(id) { alertUntil[id] = 0; },
    perilous(sec, id = 0) { kanjiId = id; kanjiUntil = performance.now() + sec * 1000; el.kanji.classList.remove('pop'); void el.kanji.offsetWidth; el.kanji.classList.add('pop'); },
    update(sim, project, showFrames) {
      const p = sim.player, now = performance.now();
      // Top bar: the duel opponent, or (in the level) a boss/warden that is fighting you.
      const f = focusEnemy(sim);
      const campaign = sim.mode === 'level' || sim.mode === 'berg';
      const b = !campaign ? sim.boss : f && ['boss', 'brute', 'spear', 'leader', 'oni'].includes(f.kind) && f.awareness === 'alerted' ? f : null;
      root.classList.toggle('no-boss', !b);
      this.updateMarks(sim, project, b, now);
      el.plVit.style.transform = `scaleX(${(p.stats.vitality / p.stats.maxVitality).toFixed(3)})`;
      postureStyle(el.plPost, el.plPostBar, p.stats.posture / p.stats.maxPosture);
      hiddenEl.style.display = (sim.mode === "level" || sim.mode === "berg") && isHidden(sim) ? 'block' : 'none';
      this.updateTools(sim);
      const kb = sim.enemies[kanjiId] || sim.boss;
      const head = kb ? project(kb.pos.x, (kb.kind === 'oni' ? 4.2 : 2.55) + kb.pos.y, kb.pos.z) : { visible: false };
      const showK = now < kanjiUntil && head.visible;
      el.kanji.style.display = showK ? 'block' : 'none';
      if (showK) el.kanji.style.transform = `translate(${head.x}px, ${head.y}px) translate(-50%, -100%)`;
      const victim = deathblowTarget(sim) || stealthTarget(sim, false) || (p.state === 'air' && p.vy < 0 ? stealthTarget(sim, true) : null);
      const vc = victim && project(victim.pos.x, victim.pos.y + 1.35, victim.pos.z);
      el.marker.style.display = vc && vc.visible ? 'block' : 'none';
      if (vc && vc.visible) el.marker.style.transform = `translate(${vc.x}px, ${vc.y}px) translate(-50%, -50%)`;
      const lt = lockedTarget(sim);
      const lc = lt && project(lt.pos.x, lt.pos.y + 1.35, lt.pos.z);
      el.lockdot.style.display = lc && lc.visible && !(vc && vc.visible) ? 'block' : 'none';
      if (lc) el.lockdot.style.transform = `translate(${lc.x}px, ${lc.y}px) translate(-50%, -50%)`;
      if (bannerUntil && now > bannerUntil) { el.banner.className = ''; bannerUntil = 0; }
      this.updateFrames(sim, showFrames, b || f || sim.boss);
      if (!b) return;
      el.bossVit.style.transform = `scaleX(${(b.stats.vitality / b.stats.maxVitality).toFixed(3)})`;
      el.plVit.style.transform = `scaleX(${(p.stats.vitality / p.stats.maxVitality).toFixed(3)})`;
      postureStyle(el.bossPost, el.bossPostBar, b.stats.posture / b.stats.maxPosture);
      if (el.name.textContent !== b.cfg.name) el.name.textContent = b.cfg.name;
      el.pips.forEach((pip, i) => { pip.style.display = i < b.cfg.deathblowsToKill ? '' : 'none'; pip.classList.toggle('used', i < b.deathblows); });

    },
    // Shuriken count and the two combat arts (cooldown shown as a filling ring).
    updateTools(sim, usingPad = this.usingPad) {
      const p = sim.player;
      if (starsEl.textContent !== String(p.ammo)) starsEl.textContent = p.ammo;
      starsBox.classList.toggle('empty', p.ammo <= 0);
      if (flaskEl.textContent !== String(p.flasks)) flaskEl.textContent = p.flasks;
      flaskBox.classList.toggle('empty', p.flasks <= 0);
      const near = sim.nearShrine;
      const txt = near ? (near.danger ? 'Feinde in der Nähe · kein Rasten' : `${usingPad ? 'Y' : 'F'} · Rasten`) : '';
      if (txt !== promptTxt) { promptTxt = txt; promptEl.textContent = txt; promptEl.classList.toggle('show', !!txt); promptEl.classList.toggle('danger', !!(near && near.danger)); }
      if (lastPad !== !!usingPad) {
        lastPad = !!usingPad;
        for (const a of artEls) a.keys.textContent = a.name === 'whirl' ? (usingPad ? 'LB + X' : 'Block + E') : (usingPad ? 'LB + RB' : 'Block + J');
      }
      for (const a of artEls) {
        const locked = !!(p.arts && !p.arts[a.name]);
        a.el.style.display = locked ? 'none' : '';
        if (locked) continue;
        const cd = config.player.arts[a.name].cooldown, left = Math.max(0, p.artReadyAt[a.name] - sim.activeFrame);
        const k = cd > 0 ? 1 - left / cd : 1;
        a.ring.style.background = `conic-gradient(#e8c27a ${(k * 360).toFixed(1)}deg, rgba(255,255,255,.12) 0)`;
        a.el.classList.toggle('ready', left <= 0);
        a.el.classList.toggle('using', p.state === 'art' && p.artName === a.name);
      }
    },
    updateMarks(sim, project, topBarEnemy, now) {
      const p = sim.player;
      let n = 0;
      for (const e of sim.enemies) {
        if (e.state === 'dead' || e === topBarEnemy || (sim.mode !== 'level' && sim.mode !== 'berg')) continue;
        const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
        if (d > 32) continue;
        const sc = project(e.pos.x, e.pos.y + (e.air || 0) + (e.kind === 'dog' ? 1.25 : 2.35 * (e.kind === 'brute' ? 1.25 : e.kind === 'oni' ? 1.75 : 1)), e.pos.z);
        if (!sc.visible) continue;
        const m = markFor(n++);
        m.el.style.display = 'block';
        m.el.style.transform = `translate(${sc.x}px, ${sc.y}px) translate(-50%, -100%)`;
        const alerted = e.awareness === 'alerted';
        const flash = (alertUntil[e.id] || 0) > now;
        if (alerted && flash) { m.aw.className = 'aw alert'; m.awTxt.textContent = '!'; m.aw.style.setProperty('--fill', 1); }
        else if (!alerted && e.meter > 0.02 && e.state !== 'dormant') { m.aw.className = 'aw sus'; m.awTxt.textContent = '?'; m.aw.style.setProperty('--fill', Math.min(1, e.meter).toFixed(2)); }
        else m.aw.className = 'aw off';
        const showBars = alerted && !flash && e.state !== 'dormant';
        m.mb.style.display = showBars ? 'block' : 'none';
        if (showBars) {
          m.mv.style.transform = `scaleX(${(e.stats.vitality / e.stats.maxVitality).toFixed(3)})`;
          m.mp.style.transform = `scaleX(${Math.min(1, e.stats.posture / e.stats.maxPosture).toFixed(3)})`;
        }
      }
      for (let i = n; i < marks.length; i++) marks[i].el.style.display = 'none';
    },
    updateFrames(sim, showFrames, b) {
      const p = sim.player;
      el.frames.style.display = showFrames && b ? 'block' : 'none';
      if (showFrames && b) {
        const m = b.moveName ? b.cfg.moves[b.moveName] : null;
        let phase = '';
        if (m) phase = b.t < m.startup ? `startup ${b.t}/${m.startup}` : b.t < m.startup + m.active ? `ACTIVE ${b.t - m.startup + 1}/${m.active}` : `recovery ${b.t - m.startup - m.active}/${m.recovery}`;
        el.frames.textContent =
          `frame ${sim.frame}  active ${sim.activeFrame}  hitstop ${sim.hitstop}  ${Math.round(window.__dojo?.fps || 0)} fps\n` +
          `PLAYER ${p.state} t=${p.t}${p.state === 'guard' ? `  guardT=${p.guardT} perfect<${p.perfectWindowNow}${p.guardT < p.perfectWindowNow ? '  ◆PERFECT' : ''}` : ''}\n` +
          `  vit ${p.stats.vitality.toFixed(0)}  posture ${p.stats.posture.toFixed(1)}/${p.stats.maxPosture}\n` +
          `BOSS ${b.state}${b.moveName ? ' ' + b.moveName + ' ' + phase : ''}  t=${b.t}\n` +
          `  vit ${b.stats.vitality.toFixed(0)}  posture ${b.stats.posture.toFixed(1)}/${b.stats.maxPosture}  phase ${b.phase}\n` +
          `  turtle ${b.turtle.toFixed(2)}  blockStreak ${b.blockStreak}  spam ${b.attackPresses.length}\n` +
          `  awareness ${b.awareness}  meter ${b.meter.toFixed(2)}  unseen ${b.unseen}`;
      }
    },
  };
}
