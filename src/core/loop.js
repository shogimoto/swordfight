// Fixed-timestep loop: the simulation always advances in exact 1/60 s steps; rendering runs at
// whatever rate the display gives us and interpolates between the last two sim states.
export const STEP = 1 / 60;

export function createLoop({ step, render, maxStepsPerFrame = 6 }) {
  let acc = 0, last = 0, running = false, raf = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.25, (now - last) / 1000) : STEP;
    last = now;
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < maxStepsPerFrame) { step(); acc -= STEP; n++; }
    if (n === maxStepsPerFrame) acc = 0; // spiral-of-death guard
    render(acc / STEP, dt);
  }
  return {
    start() { if (!running) { running = true; last = 0; raf = requestAnimationFrame(frame); } },
    stop() { running = false; cancelAnimationFrame(raf); },
  };
}
