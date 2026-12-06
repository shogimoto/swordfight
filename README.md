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
| `src/combat/` | `arrows.js` archer shooting + arrows (walls stop them; block, deflect, dodge), `targets.js` (focus / lock-on / deathblow / stealth-kill targets), `difficulty.js` Easy-mode preset, `stats.js` posture/vitality, `player.js` player state machine, `hits.js` hit detection + resolution (deflect, mikiri, jump-kick, deathblow) | Guards (Milestone 3) should reuse `stats.js` + the `hits.js` pattern |
| `src/ai/` | `nav.js` grid A* pathfinding (around walls, stream, buildings; deterministic), `boss.js` duel state machine shared by every enemy (boss, guards, shield-bearer, archer, spear fighter, warden, trainee), attack strings, weighted choice, turtle/spam meters, phase switch (`config.boss2`), grab/throw | Opponents are data: `config.boss`, `config.boss2`, `config.trainee`, `config.guard`, `config.archer` (bow), `config.shield`, `config.spear`, `config.brute` (unused in the level for now) |
| `src/world/` | `level.js` (pure: layout, noise terrain, platforms, collision data per mode), `collision.js` (pure: walls, obstacles, camera ray, line of sight), `dojo.js` (dojo, breakable back wall, garden), `outdoor.js` (terrain, stream + bridge, walls, watchtower, shrine, grass, pines, leaves) | Keep sim-side data in `level.js`; renderers read it |
| `src/fx/` | `characters.js` driver skeleton + procedural poses (sheathe, sneak, swings), `fighterMesh.js` skinned Blender body that copies the driver skeleton each frame (per-character colour palette), `mergeStatic.js` static-geometry batching, `trail.js`, `sparks.js`, `screen.js` (flash, vignette, shockwave), `camera.js`, `hud.js`, `audio.js` (Web Audio synth: effects, ambience, music and effects buses), `music.js` (procedural score in the in scale: title, explore, tension, boss, boss phase 2, crossfaded) | Render-only; reads sim state + events |
| `src/stealth/` | `perception.js`: vision cones, grass hiding, hearing, awareness meter, alert/shout, lose track, patrol/investigate/search | Tunables in `config.stealth` |
| `src/ui/` | `tweak.js` live config panel, `configHelp.js` tooltips, `padMenu.js` gamepad menus, `intro.js` title card + camera flyover (`?nointro` skips it) | |
| `tools/blender/` | `make_fighter.py`: headless Blender (bpy) script that builds the shared fighter mesh + rig; `npm run fighter` regenerates and quantizes `src/assets/fighter.glb` | Needs Python with `pip install bpy==5.2.5` (set `BLENDER_PY`) |
| `tests/` | `scenarios.js` replay scenarios (self-contained), `run-node.mjs`, `run-browser.mjs` | Add a scenario for every new timing rule |

### Modes
`createSim({ mode: 'duel', opponent: 'boss' | 'trainee' | 'spear' })` is the dojo arena from Milestones 1–2. `createSim({ mode: 'level', spawnAt: null | 'shrine' })` is the whole slice: hillside path, stream and bridge, compound with three guards and a watchtower, shrine checkpoint, a shield-bearer at the outer gate, an archer on the watchtower, the spear fighter guarding the courtyard, then the dojo boss (the door seals when you walk in).

### Simulation contract
- `stepSim(sim, input)` advances exactly one 1/60 s frame and returns the events emitted (`perfectDeflect`, `block`, `playerHit`, `mikiri`, `deathblow`, …). Rendering/audio react to events only.
- All combat timers count **active frames** (frames not frozen by hit-stop).
- An input frame (`core/inputFrame.js`) contains everything the sim needs, including the camera yaw, so a replay is just an array of input frames.
- `window.__dojo` exposes `{ config, createSim, stepSim, forceBossString, hashSim, makeInput }` in the built page for the headless harness.

## In-game debug
- Tab / F2 / `` ` `` (or the ⚙ button): live tweak panel for every number in `config.js` (saved in the browser, "Copy JSON" exports your changes). Add `?defaults` to the URL to ignore saved tweaks.
- `T` / F3: frame-data overlay (boss move phase, your guard frame and perfect window).
