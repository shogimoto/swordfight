// Live tweak panel generated from config.js. Edits mutate the live config immediately.
import { config } from '../config.js';

const DEFAULTS = JSON.parse(JSON.stringify(config));
const STORE = 'dojo-config-overrides';

function walk(obj, path, out) {
  for (const [k, v] of Object.entries(obj)) {
    const p = [...path, k];
    if (typeof v === 'number') out.push(p);
    else if (typeof v === 'string') continue;
    else if (Array.isArray(v) && v.every((x) => typeof x === 'number')) v.forEach((_, i) => out.push([...p, i]));
    else if (v && typeof v === 'object') walk(v, p, out);
  }
  return out;
}
const get = (o, p) => p.reduce((a, k) => a[k], o);
const set = (o, p, v) => { const last = p[p.length - 1]; get(o, p.slice(0, -1))[last] = v; };

function diff(cur, def) {
  if (typeof cur !== 'object' || cur === null) return cur !== def ? cur : undefined;
  const out = Array.isArray(cur) ? null : {};
  if (Array.isArray(cur)) return JSON.stringify(cur) !== JSON.stringify(def) ? cur : undefined;
  for (const k of Object.keys(cur)) { const d = diff(cur[k], def ? def[k] : undefined); if (d !== undefined) out[k] = d; }
  return Object.keys(out).length ? out : undefined;
}

export function loadOverrides() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved) for (const p of walk(DEFAULTS, [], [])) { try { const v = get(saved, p); if (typeof v === 'number') set(config, p, v); } catch { /* path not present */ } }
  } catch { /* storage unavailable */ }
}

export function createTweakPanel(root, onChange) {
  const groups = {};
  const paths = walk(config, [], []).filter((p) => p[0] !== 'arena');
  let html = '<div class="tw-head"><b>Config</b> <button data-a="copy">Copy JSON (changes)</button> <button data-a="reset">Reset all</button> <span class="tw-note">saved in this browser · Tab / F2 to close</span></div><div class="tw-body">';
  for (const p of paths) {
    const g = p.slice(0, Math.min(p.length - 1, 3)).join('.');
    (groups[g] ||= []).push(p);
  }
  for (const [g, list] of Object.entries(groups)) {
    html += `<details${/deflect|hitstop|^player$|^boss$/.test(g) ? ' open' : ''}><summary>${g}</summary>`;
    for (const p of list) {
      const id = p.join('.');
      const label = p.slice(Math.min(p.length - 1, 3)).join('.');
      html += `<label title="${id}"><span>${label}</span><input type="number" step="any" data-p="${id}" value="${get(config, p)}"></label>`;
    }
    html += '</details>';
  }
  root.innerHTML = html + '</div>';
  root.addEventListener('input', (e) => {
    const inp = e.target;
    if (!inp.dataset.p) return;
    const v = parseFloat(inp.value);
    if (!Number.isFinite(v)) return;
    const p = inp.dataset.p.split('.').map((k) => (/^\d+$/.test(k) ? +k : k));
    set(config, p, v);
    inp.classList.toggle('changed', v !== get(DEFAULTS, p));
    try { localStorage.setItem(STORE, JSON.stringify(diff(config, DEFAULTS) || {})); } catch { /* ignore */ }
    onChange && onChange();
  });
  root.addEventListener('click', async (e) => {
    const a = e.target.dataset && e.target.dataset.a;
    if (a === 'copy') {
      const txt = JSON.stringify(diff(config, DEFAULTS) || {}, null, 2);
      try { await navigator.clipboard.writeText(txt); e.target.textContent = 'Copied!'; } catch { prompt('Copy these values:', txt); }
      setTimeout(() => (e.target.textContent = 'Copy JSON (changes)'), 1500);
    }
    if (a === 'reset') {
      for (const p of paths) set(config, p, get(DEFAULTS, p));
      try { localStorage.removeItem(STORE); } catch { /* ignore */ }
      root.querySelectorAll('input[data-p]').forEach((inp) => { inp.value = get(config, inp.dataset.p.split('.').map((k) => (/^\d+$/.test(k) ? +k : k))); inp.classList.remove('changed'); });
    }
  });
  // mark already-changed values (from localStorage)
  root.querySelectorAll('input[data-p]').forEach((inp) => {
    const p = inp.dataset.p.split('.').map((k) => (/^\d+$/.test(k) ? +k : k));
    inp.classList.toggle('changed', get(config, p) !== get(DEFAULTS, p));
  });
}
