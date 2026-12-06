// Shrine menu (opens when you rest): the shrine's tablet text, your points, the combat arts to learn,
// and "Weiterziehen" to go on. Mouse, keyboard (Esc / F closes) and gamepad (via padMenu) work.
import { ART_INFO, artCost, canLearn } from '../campaign/save.js';

export function createShrineMenu(root, config) {
  let cb = null, save = null, shrine = null;
  function render() {
    const arts = Object.keys(ART_INFO).map((name) => {
      const A = ART_INFO[name], cost = artCost(config, name), have = save.arts[name], can = canLearn(config, save, name);
      const state = have ? 'gelernt' : `${cost} ${cost === 1 ? 'Punkt' : 'Punkte'}`;
      return `<button class="art${have ? ' have' : ''}" data-learn="${name}"${have || !can ? ' disabled' : ''}><b>${A.name}</b> <em>${state}</em><span>${A.text}</span><small>${A.keys}</small></button>`;
    }).join('');
    root.innerHTML = `<div class="card">
      <div class="kanji">道</div>
      <h2>${shrine.name}</h2>
      <p class="tablet">${shrine.text}</p>
      <p class="rested">Du rastest. Leben, Heilflaschen und Shuriken sind aufgefüllt, die Gegner sind zurückgekehrt. Gespeichert.</p>
      <h3>Kampfkünste <span class="pts">Punkte: <b>${save.points}</b></span></h3>
      <div class="arts">${arts}</div>
      <p class="hint">Punkte gibt es für besiegte Bosse und Mini-Bosse.</p>
      <button class="go" data-close>Weiterziehen</button>
    </div>`;
  }
  root.addEventListener('click', (e) => {
    const l = e.target.closest('[data-learn]');
    if (l && !l.disabled && cb) { cb.onLearn(l.dataset.learn); render(); return; }
    if (e.target.closest('[data-close]')) api.close();
  });
  addEventListener('keydown', (e) => {
    if (!api.isOpen) return;
    if (e.code === 'Escape' || e.code === 'KeyF') { e.preventDefault(); api.close(); }
  });
  const api = {
    isOpen: false,
    root,
    open(sh, sv, callbacks) {
      shrine = sh; save = sv; cb = callbacks;
      render();
      root.classList.remove('hidden');
      api.isOpen = true;
    },
    close() {
      if (!api.isOpen) return;
      api.isOpen = false;
      root.classList.add('hidden');
      const c = cb; cb = null;
      if (c && c.onClose) c.onClose();
    },
  };
  return api;
}
