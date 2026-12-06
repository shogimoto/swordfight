// Short in-engine cutscene: letterbox bars, subtitles one line at a time, a slow camera move around
// a point. Any key, click or A / B skips the line; the last line ends it.
export function createCutscene(root) {
  let lines = [], i = 0, t = 0, onDone = null, focus = null, around = 0;
  root.innerHTML = '<div class="bar top"></div><div class="bar bottom"></div><div class="sub"><b></b><span></span></div><div class="skip">Weiter: beliebige Taste / A</div>';
  const who = root.querySelector('.sub b'), text = root.querySelector('.sub span');
  function show() {
    const L = lines[i];
    who.textContent = L.who ? L.who + ':' : '';
    text.textContent = L.text;
    root.querySelector('.sub').classList.remove('in'); void root.offsetWidth; root.querySelector('.sub').classList.add('in');
  }
  function next() {
    if (!api.active) return;
    i++; t = 0;
    if (i >= lines.length) { api.active = false; root.classList.add('hidden'); const d = onDone; onDone = null; if (d) d(); return; }
    show();
  }
  let skipLock = 0;
  const skip = () => { if (api.active && performance.now() > skipLock) { skipLock = performance.now() + 250; next(); } };
  addEventListener('keydown', (e) => { if (api.active) { e.preventDefault(); skip(); } });
  root.addEventListener('click', skip);
  let padPrev = false;
  const api = {
    active: false,
    play(list, { center, startAngle = 0, done } = {}) {
      lines = list; i = 0; t = 0; onDone = done; focus = center; around = startAngle;
      api.active = true; skipLock = performance.now() + 400;
      root.classList.remove('hidden');
      show();
    },
    update(dt) {
      if (!api.active) return;
      t += dt; around += dt * 0.12;
      if (t > lines[i].sec) next();
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      let pressed = false;
      for (const p of pads) if (p && p.connected) pressed = !!(p.buttons[0]?.pressed || p.buttons[1]?.pressed);
      if (pressed && !padPrev) skip();
      padPrev = pressed;
    },
    pose(camera) {
      if (!focus) return;
      const r = 5.4;
      camera.position.set(focus.x + Math.sin(around) * r, focus.y + 1.9, focus.z + Math.cos(around) * r);
      camera.lookAt(focus.x, focus.y + 1.1, focus.z);
    },
  };
  return api;
}
