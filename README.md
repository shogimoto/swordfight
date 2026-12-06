# Dojo — Sekiro-inspired sword combat prototype

Source is modular; the build output is **one self-contained `dist/index.html`** (Three.js, CSS, audio synthesis all inlined, no network requests).

```bash
npm install
npm run dev          # Vite dev server with hot reload
npm run build        # -> dist/index.html (single file)
npm test             # Node replay tests + headless Playwright harness on the built file
```

## Module layout (who owns what)

| Folder | Contents | Notes for other threads |
| --- | --- | --- |
| `src/config.js` | **Every tunable value** (frames @ 60 Hz, m/s, degrees) | Add new values here, never hard-code timings |
| `src/core/` | `sim.js` deterministic 60 Hz step, `loop.js` fixed-timestep loop, `inputFrame.js`, `inputBuffer.js`, `devices.js` (KBM + gamepad), `rng.js`, `math.js` | Sim never touches DOM/Three/wall-clock/`Math.random` |
| `src/combat/` | `difficulty.js` Easy-mode preset, `stats.js` posture/vitality, `player.js` player state machine, `hits.js` hit detection + resolution (deflect, mikiri, jump-kick, deathblow) | Guards (Milestone 3) should reuse `stats.js` + the `hits.js` pattern |
| `src/ai/` | `boss.js` boss state machine, attack strings, weighted choice, turtle/spam meters, phase switch (`config.boss2`), grab/throw | Opponents are data: `config.boss`, `config.boss2`, `config.trainee` |
| `src/world/` | `collision.js` (pure: walkable rectangles from `config.arena`, pillars, rocks, camera ray), `dojo.js` (dojo interior, breakable back wall, veranda + garden) | Outdoor level (M3) adds regions to `config.arena`; keep collision data pure |
| `src/fx/` | `characters.js` primitive fighters + procedural poses, `trail.js`, `sparks.js`, `screen.js` (flash, vignette, shockwave), `camera.js`, `hud.js`, `audio.js` (Web Audio synth, ambience, phase-2 drums) | Render-only; reads sim state + events |
| `src/stealth/` | Empty (Milestone 3) | |
| `src/ui/` | `tweak.js` live config panel | |
| `tests/` | `scenarios.js` replay scenarios (self-contained), `run-node.mjs`, `run-browser.mjs` | Add a scenario for every new timing rule |

### Simulation contract
- `stepSim(sim, input)` advances exactly one 1/60 s frame and returns the events emitted (`perfectDeflect`, `block`, `playerHit`, `mikiri`, `deathblow`, …). Rendering/audio react to events only.
- All combat timers count **active frames** (frames not frozen by hit-stop).
- An input frame (`core/inputFrame.js`) contains everything the sim needs, including the camera yaw, so a replay is just an array of input frames.
- `window.__dojo` exposes `{ config, createSim, stepSim, forceBossString, hashSim, makeInput }` in the built page for the headless harness.

## In-game debug
- Tab / F2 / `` ` `` (or the ⚙ button): live tweak panel for every number in `config.js` (saved in the browser, "Copy JSON" exports your changes). Add `?defaults` to the URL to ignore saved tweaks.
- `T` / F3: frame-data overlay (boss move phase, your guard frame and perfect window).
