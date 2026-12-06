// Gamepad control for the menus (start/pause overlay and the tweak panel). Runs every render frame,
// also while paused. D-pad or left stick moves a visible focus (spatial: the nearest item in that
// direction), A / Cross activates, B / Circle goes back, Start pauses/resumes, Y / Triangle opens
// and closes the tweak panel. In the tweak panel, and on the menu's volume sliders, D-pad
// left/right changes the focused value.
// While a menu has the pad, devices.meta.menuCapture keeps the same presses out of the game.

const BTN = { a: 0, b: 1, x: 2, y: 3, back: 8, start: 9, up: 12, down: 13, left: 14, right: 15 };
const REPEAT_DELAY = 0.35, REPEAT_EVERY = 0.11;

// shrine: { isOpen(), root, close() } for the shrine menu; canInteract(): Y rests at a shrine instead
// of opening the tweak panel.
export function createPadMenu({ devices, overlay, tweakRoot, isPaused, isTweakOpen, toggleTweak, resume, pause, shrine = null, canInteract = () => false }) {
  let prev = [];
  let focused = null;
  const held = { dir: null, t: 0, next: 0 };

  const visible = (el) => el && el.offsetParent !== null && el.getClientRects().length > 0;
  function items(scope) {
    const sel = scope === 'tweak' ? 'summary, input, button' : scope === 'shrine' ? 'button' : '[data-opp], .easy, .vol input, #resume';
    const root = scope === 'tweak' ? tweakRoot : scope === 'shrine' ? shrine.root : overlay;
    return [...root.querySelectorAll(sel)].filter((el) => visible(el) && !el.disabled && !(el.tagName === 'INPUT' && el.closest('details') && !el.closest('details').open));
  }
  function setFocus(el) {
    if (focused) focused.classList.remove('pad-focus');
    focused = el;
    if (!el) return;
    el.classList.add('pad-focus');
    if (el.tagName === 'INPUT') el.focus({ preventScroll: true }); else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    el.scrollIntoView({ block: 'nearest' });
    el.dispatchEvent(new Event('focusin', { bubbles: true })); // tweak panel shows the value's help text
  }
  function move(scope, dx, dy) {
    const list = items(scope);
    if (!list.length) return;
    if (!focused || !list.includes(focused)) { setFocus(list[0]); return; }
    const r = focused.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of list) {
      if (el === focused) continue;
      const q = el.getBoundingClientRect(), x = q.left + q.width / 2 - cx, y = q.top + q.height / 2 - cy;
      const along = x * dx + y * dy, across = Math.abs(x * dy - y * dx);
      if (along <= 4) continue;
      const score = along + across * 2.5;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) setFocus(best);
  }
  function nudge(input, dir) {
    if (input.type === 'range') { // menu volume sliders
      const st = parseFloat(input.step) || 0.05, lo = parseFloat(input.min) || 0, hi = parseFloat(input.max) || 1;
      input.value = String(Math.min(hi, Math.max(lo, +(parseFloat(input.value) + dir * st).toFixed(4))));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const v = parseFloat(input.value) || 0;
    const step = Number.isInteger(v) && Math.abs(v) >= 1 ? 1 : v === 0 ? 0.05 : Math.pow(10, Math.floor(Math.log10(Math.abs(v))) - 1);
    input.value = String(+(v + dir * step).toFixed(6));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function activate(scope) {
    if (!focused) { if (scope === 'overlay') resume(); return; }
    if (scope === 'shrine') { focused.click(); setFocus(null); return; } // the menu re-renders
    if (scope === 'tweak') {
      if (focused.tagName === 'SUMMARY') focused.parentElement.open = !focused.parentElement.open;
      else if (focused.tagName === 'BUTTON') focused.click();
      return;
    }
    if (focused.type === 'range') return; // sliders change with left / right
    if (focused.classList.contains('easy')) { const ez = focused.querySelector('input'); ez.checked = !ez.checked; ez.dispatchEvent(new Event('change')); return; }
    focused.click(); // mode buttons and Continue go through the overlay's click handler
  }

  return {
    update(dt) {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      let pad = null;
      for (const p of pads) if (p && p.connected) { pad = p; break; }
      const scope = isTweakOpen() ? 'tweak' : shrine && shrine.isOpen ? 'shrine' : isPaused() ? 'overlay' : null;
      devices.meta.menuCapture = !!scope && (scope === 'overlay' || devices.meta.usingPad);
      if (!pad) { prev = []; return; }
      const b = pad.buttons.map((x) => !!x && x.pressed);
      const last = prev;
      const edge = (i) => b[i] && !last[i];
      prev = b;
      if (edge(BTN.y) && scope !== 'shrine' && (scope || devices.meta.usingPad) && !(scope === null && canInteract())) { toggleTweak(); setFocus(null); return; }
      if (!scope) { if (focused) setFocus(null); if (edge(BTN.start)) pause(); return; }
      devices.meta.usingPad = devices.meta.usingPad || b.some(Boolean);
      if (edge(BTN.start) && scope === 'overlay') { resume(); setFocus(null); return; }
      if (edge(BTN.b)) { if (scope === 'tweak') { toggleTweak(); setFocus(null); } else if (scope === 'shrine') { shrine.close(); setFocus(null); } else resume(); return; }
      if (edge(BTN.a)) { activate(scope); return; }
      // directions (D-pad or left stick) with hold-to-repeat
      const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
      const dir = b[BTN.up] || ay < -0.6 ? 'up' : b[BTN.down] || ay > 0.6 ? 'down' : b[BTN.left] || ax < -0.6 ? 'left' : b[BTN.right] || ax > 0.6 ? 'right' : null;
      if (dir !== held.dir) { held.dir = dir; held.t = 0; held.next = REPEAT_DELAY; if (dir) step(scope, dir); return; }
      if (!dir) return;
      held.t += dt;
      if (held.t >= held.next) { held.next += REPEAT_EVERY; step(scope, dir); }
    },
    clear() { setFocus(null); },
  };

  function step(scope, dir) {
    if (focused && focused.tagName === 'INPUT' && (scope === 'tweak' || focused.type === 'range') && (dir === 'left' || dir === 'right')) { nudge(focused, dir === 'right' ? 1 : -1); return; }
    move(scope, dir === 'left' ? -1 : dir === 'right' ? 1 : 0, dir === 'up' ? -1 : dir === 'down' ? 1 : 0);
  }
}
