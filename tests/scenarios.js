// Deterministic replay scenarios. This function must stay SELF-CONTAINED (no imports, no outer
// variables): the browser harness serialises it with toString() and runs it against the
// shipped build's window.__dojo API, and the Node runner runs it against src/ directly.
export function scenarios(api) {
  const { config, createSim, stepSim, makeInput, forceBossString } = api;
  const W = config.player.deflect.perfectWindow;

  function assert(cond, msg) { if (!cond) throw new Error(msg); }
  function near(a, b, eps = 0.01) { return Math.abs(a - b) <= eps; }
  const idle = () => makeInput();
  const press = (a, extra = {}) => makeInput({ ...extra, pressed: { [a]: true }, held: a === 'deflect' ? { deflect: true } : {} });
  const holdDeflect = () => makeInput({ held: { deflect: true } });

  // Duel setup: AI off, fighters facing each other `gap` metres apart along Z.
  function duel(gap = 2.2) {
    const sim = createSim({ bossAI: false, player: [0, -gap / 2], boss: [0, gap / 2] });
    sim.player.yaw = 0;
    sim.boss.yaw = Math.PI;
    return sim;
  }
  function step(sim, input) {
    return stepSim(sim, input).map((e) => ({ ...e, frame: sim.frame }));
  }
  function run(sim, n, fn) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(...step(sim, fn ? fn(i, sim) : idle()));
    return out;
  }
  const has = (events, type) => events.some((e) => e.type === type);

  // Frame index (0-based step count after the string starts) on which the boss's first hit connects.
  function hitFrame(stringName, gap = 2.2, branch = 'stop', setup = null) {
    const sim = duel(gap);
    if (setup) setup(sim);
    forceBossString(sim, stringName, branch);
    for (let i = 0; i < 300; i++) {
      const ev = step(sim, idle());
      if (has(ev, 'playerHit') || has(ev, 'grabbed')) return i;
    }
    throw new Error('boss never connected with ' + stringName);
  }

  // Press deflect `k` frames before hit frame H and keep holding.
  function deflectAt(stringName, k, { tap = false, gap = 2.2 } = {}) {
    const H = hitFrame(stringName, gap);
    const sim = duel(gap);
    forceBossString(sim, stringName, 'stop');
    const ev = run(sim, H + 1, (i) => (i === H - k ? press('deflect') : i > H - k && !tap ? holdDeflect() : idle()));
    return { sim, ev, H };
  }

  const list = [];
  const test = (name, fn) => list.push({ name, fn });

  test('perfect deflect: every frame inside the window is perfect, the next one is a block', () => {
    for (let k = 0; k < W + 3; k++) {
      const { sim, ev } = deflectAt('flurry', k);
      const m = config.boss.moves.slashA;
      if (k < W) {
        assert(has(ev, 'perfectDeflect'), `k=${k}: expected perfect deflect`);
        assert(near(sim.boss.stats.posture, m.deflectPosture), `k=${k}: boss posture ${sim.boss.stats.posture} != ${m.deflectPosture}`);
        assert(near(sim.player.stats.posture, m.postureDmg * config.combat.perfectDeflectSelfPosture), `k=${k}: player posture`);
      } else {
        assert(has(ev, 'block') && !has(ev, 'perfectDeflect'), `k=${k}: expected plain block`);
        assert(near(sim.boss.stats.posture, 0), `k=${k}: boss posture should be untouched on a block`);
        assert(near(sim.player.stats.posture, m.postureDmg * config.combat.blockSelfPosture), `k=${k}: block chip`);
      }
      assert(sim.player.stats.vitality === config.player.maxVitality, `k=${k}: guarded hit must not cost vitality`);
    }
  });

  test('tapping deflect (1-frame press) still gives the whole perfect window', () => {
    const { ev } = deflectAt('flurry', W - 1, { tap: true });
    assert(has(ev, 'perfectDeflect'), 'tap at the edge of the window should be perfect');
    const late = deflectAt('flurry', W + 4, { tap: true });
    assert(has(late.ev, 'playerHit'), 'a tap released long before the hit should not guard');
  });

  test('no guard: clean hit costs vitality and causes hitstun', () => {
    const H = hitFrame('flurry');
    const sim = duel();
    forceBossString(sim, 'flurry', 'stop');
    run(sim, H + 1);
    assert(sim.player.stats.vitality === config.player.maxVitality - config.boss.moves.slashA.damage, 'vitality');
    assert(sim.player.state === 'hitstun', 'state ' + sim.player.state);
  });

  test('deflect spam shrinks the perfect window', () => {
    const H = hitFrame('flurry');
    const k = W - 1, lead = 30;
    const sim = duel();
    // press once 12 frames before the "real" press, then press again at the old window edge
    const ev = run(sim, lead + H + 1, (i) => {
      if (i === lead) forceBossString(sim, 'flurry', 'stop');
      if (i === lead + H - k - 12 || i === lead + H - k) return press('deflect');
      return i > lead + H - k ? holdDeflect() : idle();
    });
    const expectW = Math.max(config.player.deflect.minWindow, W - config.player.deflect.spamPenalty);
    assert(sim.player.perfectWindowNow === expectW, 'window ' + sim.player.perfectWindowNow);
    assert(has(ev, 'block') && !has(ev, 'perfectDeflect'), 'spammed press at the old window edge should only block: ' + ev.map((e) => e.type));
  });

  test('hit-stop freezes both fighters for the configured frames', () => {
    const { sim, H } = deflectAt('flurry', 2);
    const bt = sim.boss.t, af = sim.activeFrame;
    const n = config.combat.hitstop.perfectDeflect;
    run(sim, n, () => holdDeflect());
    assert(sim.boss.t === bt && sim.activeFrame === af, `frozen during hit-stop (boss.t ${bt}->${sim.boss.t})`);
    run(sim, 1, () => holdDeflect());
    assert(sim.boss.t === bt + 1, 'resumes after hit-stop');
    assert(H > 0);
  });

  test('perilous thrust: guard-held block fails, perfect deflect works', () => {
    const late = deflectAt('thrust', W + 10, { gap: 3.4 });
    assert(has(late.ev, 'playerHit'), 'thrust must go through a plain block');
    const ok = deflectAt('thrust', 2, { gap: 3.4 });
    assert(has(ok.ev, 'perfectDeflect'), 'thrust can be perfect-deflected');
  });

  test('mikiri: forward step into the thrust counters it; back step does not', () => {
    const gap = 3.4;
    const H = hitFrame('thrust', gap);
    for (const lead of [1, 3, 6]) {
      const sim = duel(gap);
      forceBossString(sim, 'thrust', 'stop');
      const ev = run(sim, H + 2, (i) => (i === H - lead ? press('dodge', { moveY: 1 }) : idle()));
      assert(has(ev, 'mikiri'), `lead ${lead}: expected mikiri`);
      assert(near(sim.boss.stats.posture, config.player.mikiri.postureDmg), 'mikiri posture damage');
      assert(sim.boss.state === 'stagger', 'boss staggered: ' + sim.boss.state);
    }
    const sim = duel(gap);
    forceBossString(sim, 'thrust', 'stop');
    const ev = run(sim, H + 2, (i) => (i === H - 3 ? press('dodge', { moveY: -1 }) : idle()));
    assert(!has(ev, 'mikiri'), 'back step must not mikiri');
  });

  test('mikiri punish: an attack pressed during the counter lands while the enemy still staggers', () => {
    for (const opp of ['boss', 'spear']) {
      const gap = opp === 'spear' ? 4.2 : 3.4;
      const mk = () => { const s = createSim({ bossAI: false, player: [0, -gap / 2], boss: [0, gap / 2], opponent: opp }); s.player.yaw = 0; s.boss.yaw = Math.PI; return s; };
      const probe = mk();
      forceBossString(probe, 'thrust', 'stop');
      let H = -1;
      for (let i = 0; i < 200 && H < 0; i++) if (has(step(probe, idle()), 'playerHit')) H = i;
      const sim = mk();
      forceBossString(sim, 'thrust', 'stop');
      let M = -1;
      const ev = run(sim, H + 90, (i, s) => {
        if (i === H - 3) return press('dodge', { moveY: 1 });
        if (s.player.state === 'mikiri' && M < 0) M = i;
        return M >= 0 && i === M + 3 ? press('attack') : idle(); // mashed early in the counter
      });
      assert(has(ev, 'mikiri'), opp + ': mikiri');
      const hit = ev.find((e) => e.type === 'bossHit');
      const stag = ev.filter((e) => e.type === 'mikiri')[0];
      assert(hit && hit.frame - stag.frame < config[opp].staggerFrames, `${opp}: punish should land inside the stagger (${hit ? hit.frame - stag.frame : 'no hit'} vs ${config[opp].staggerFrames})`);
    }
  });

  test('perilous sweep: jump clears it, a second jump kicks; guarding gets you hit', () => {
    const gap = 2.4;
    const H = hitFrame('sweep', gap);
    const sim = duel(gap);
    forceBossString(sim, 'sweep', 'stop');
    const ev = run(sim, H + 12, (i) => (i === H - 6 ? press('jump') : i === H + 8 ? press('jump') : idle()));
    assert(has(ev, 'sweepDodged') && !has(ev, 'playerHit'), 'jump should clear the sweep');
    assert(has(ev, 'jumpKick'), 'second jump should kick');
    assert(near(sim.boss.stats.posture, config.player.jumpKick.postureDmg), 'kick posture');
    const g = deflectAt('sweep', 3, { gap });
    assert(has(g.ev, 'playerHit'), 'sweep is unblockable');
  });

  test('posture break -> deathblow -> phase 2 -> second deathblow kills', () => {
    const sim = duel();
    for (let round = 1; round <= 2; round++) {
      const H = hitFrame('flurry', 2.2, 'stop', (s) => { s.boss.cfgName = sim.boss.cfgName; });
      sim.boss.stats.posture = sim.boss.stats.maxPosture - 1;
      sim.player.pos = { x: 0, y: 0, z: -1.1 }; sim.boss.pos = { x: 0, y: 0, z: 1.1 };
      sim.player.yaw = 0; sim.boss.yaw = Math.PI; sim.player.state = 'free';
      forceBossString(sim, 'flurry', 'stop');
      const ev = run(sim, H + 1, (i) => (i === H - 2 ? press('deflect') : idle()));
      assert(has(ev, 'postureBreak') && sim.boss.state === 'broken', `round ${round}: posture should break (${sim.boss.state})`);
      const ev2 = run(sim, 30, (i) => (i === 20 ? press('attack') : idle()));
      assert(has(ev2, 'deathblow'), `round ${round}: deathblow`);
      const ev3 = run(sim, config.player.deathblow.frames + 30);
      assert(sim.boss.deathblows === round, 'deathblow count');
      if (round === 1) { assert(has(ev3, 'phase') && sim.boss.phase === 2, 'phase 2'); run(sim, 120); }
      else assert(has(ev3, 'bossDefeated') && sim.boss.state === 'dead', 'boss dead');
    }
  });

  test('vitality at zero also opens a deathblow', () => {
    const sim = duel();
    sim.boss.stats.vitality = 1;
    sim.boss.state = 'stagger'; sim.boss.stun = 60;
    const ev = run(sim, 30, (i) => (i === 0 ? press('attack') : idle()));
    assert(has(ev, 'bossHit') && sim.boss.state === 'broken', 'state ' + sim.boss.state);
  });

  test('input buffer: attack pressed during a dodge fires when the dodge ends, if within the buffer', () => {
    const D = config.player.dodge.frames, B = config.input.bufferFrames;
    for (const [early, expect] of [[B - 2, true], [B + 4, false]]) {
      const sim = duel(6);
      const ev = run(sim, D + 4, (i) => (i === 0 ? press('dodge', { moveX: 1 }) : i === D - early ? press('attack') : idle()));
      const swing = ev.find((e) => e.type === 'swing');
      if (expect) assert(swing && swing.frame === D + 1, `buffered attack should start the frame the dodge ends (got ${swing && swing.frame})`);
      else assert(!swing, 'stale press must be dropped');
    }
  });

  test('input buffer: attack chain links inside the chain window', () => {
    const sim = duel(6);
    const a0 = config.player.attacks[0];
    const ev = run(sim, 40, (i) => (i === 0 || i === a0.chainFrom - 3 ? press('attack') : idle()));
    const swings = ev.filter((e) => e.type === 'swing');
    assert(swings.length === 2 && swings[1].combo === 1, 'second press should chain into hit 2');
  });

  test('boss punishes attack spam with a deflect + counter', () => {
    const sim = duel(2.0);
    const ev = run(sim, 240, (i) => (i % 5 === 0 ? press('attack') : idle()));
    assert(has(ev, 'bossBlock'), 'boss should block');
    assert(has(ev, 'bossDeflect'), 'boss should deflect spam');
    assert(ev.some((e) => e.type === 'bossMove' && e.move === 'quick'), 'counter string should start');
  });

  test('posture regenerates faster at high vitality', () => {
    const a = createSim({ bossAI: false, player: [0, -10], boss: [0, 10] });
    const b = createSim({ bossAI: false, player: [0, -10], boss: [0, 10] });
    a.player.stats.posture = b.player.stats.posture = 60;
    b.player.stats.vitality = 20;
    run(a, 180); run(b, 180);
    assert(a.player.stats.posture < b.player.stats.posture - 5, `high vit ${a.player.stats.posture} vs low ${b.player.stats.posture}`);
  });

  test('determinism: same seed + same inputs = identical state', () => {
    function replay() {
      const sim = createSim({ seed: 99 });
      let s = 7;
      const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
      const hashes = [];
      for (let i = 0; i < 3000; i++) {
        const r = rnd();
        const inp = makeInput({ moveX: rnd() * 2 - 1, moveY: rnd() * 2 - 1, camYaw: 0.3 });
        if (r < 0.04) inp.pressed.attack = true;
        else if (r < 0.08) { inp.pressed.deflect = true; inp.held.deflect = true; }
        else if (r < 0.1) inp.pressed.dodge = true;
        else if (r < 0.11) inp.pressed.jump = true;
        if (i === 5) inp.pressed.lockon = true;
        sim.player.stats.vitality = 100; // keep the fight going
        stepSim(sim, inp);
        if (i % 500 === 0) hashes.push(api.hashSim(sim));
      }
      hashes.push(api.hashSim(sim));
      return hashes.join('|');
    }
    const h1 = replay(), h2 = replay();
    assert(h1 === h2, 'replays diverged');
  });

  test('boss AI: uses several strings and perilous attacks; turtling raises perilous rate', () => {
    function fight(guard) {
      const sim = createSim({ seed: 5, player: [0, -2], boss: [0, 2] });
      const moves = {};
      let perilous = 0, nan = false;
      for (let i = 0; i < 6000; i++) {
        sim.player.stats.vitality = 100; sim.player.stats.posture = 0;
        const inp = makeInput({ held: { deflect: guard }, pressed: { lockon: i === 1, deflect: guard && i % 60 === 0 } });
        for (const e of stepSim(sim, inp)) if (e.type === 'bossMove') { moves[e.move] = (moves[e.move] || 0) + 1; if (e.perilous) perilous++; }
        if (!Number.isFinite(sim.boss.pos.x + sim.player.pos.x)) nan = true;
      }
      return { moves, perilous, nan, total: Object.values(moves).reduce((a, b) => a + b, 0) };
    }
    const open = fight(false), turtle = fight(true);
    assert(!open.nan && !turtle.nan, 'NaN in positions');
    assert(Object.keys(open.moves).length >= 5, 'variety: ' + JSON.stringify(open.moves));
    assert(open.perilous > 0, 'should use perilous attacks');
    assert(turtle.perilous / turtle.total > open.perilous / open.total, `turtle ${turtle.perilous}/${turtle.total} vs open ${open.perilous}/${open.total}`);
  });

  test('training partner: slower than the boss, deflectable, one deathblow wins, AI runs', () => {
    const T = config.trainee, B = config.boss;
    assert(T.moves.slashA.startup > B.moves.slashA.startup && T.moves.thrust.startup > B.moves.thrust.startup, 'startups should be longer');
    const sim = createSim({ bossAI: false, player: [0, -1.1], boss: [0, 1.1], opponent: 'trainee' });
    sim.boss.yaw = Math.PI;
    forceBossString(sim, 'single', 'stop');
    let H = -1;
    const probe = createSim({ bossAI: false, player: [0, -1.1], boss: [0, 1.1], opponent: 'trainee' });
    probe.boss.yaw = Math.PI;
    forceBossString(probe, 'single', 'stop');
    for (let i = 0; i < 200 && H < 0; i++) if (has(step(probe, idle()), 'playerHit')) H = i;
    assert(H > 0, 'trainee never connected');
    sim.boss.stats.posture = sim.boss.stats.maxPosture - 1;
    const ev = run(sim, H + 1, (i) => (i === H - 3 ? press('deflect') : idle()));
    assert(has(ev, 'perfectDeflect') && sim.boss.state === 'broken', 'deflect should break his posture');
    const db = run(sim, 40, (i) => (i === 25 ? press('attack') : idle()));
    assert(has(db, 'deathblow'), 'deathblow should start: ' + sim.player.state + '/' + sim.boss.state);
    const end = run(sim, config.player.deathblow.frames + 40);
    assert(has(end, 'bossDefeated'), 'one deathblow should finish the training partner');
    const live = createSim({ seed: 3, opponent: 'trainee' });
    const moves = new Set();
    for (let i = 0; i < 4000; i++) {
      live.player.stats.vitality = 100;
      for (const e of stepSim(live, makeInput())) if (e.type === 'bossMove') moves.add(e.move);
    }
    assert(moves.size >= 3, 'trainee should attack with several moves: ' + [...moves]);
  });

  const phase2 = (s) => { s.boss.cfgName = 'boss2'; };

  test('phase 2: faster strings; the delayed slash beats an early deflect', () => {
    assert(config.boss2.moves.slashA.startup < config.boss.moves.slashA.startup, 'phase 2 should be faster');
    const Hn = hitFrame('flurry', 2.2, 'stop', phase2); // when a normal phase-2 slash would land
    const H = hitFrame('delayedCut', 2.2, 'stop', phase2);
    assert(H > Hn + 15, `delayed hit (${H}) should land well after a normal slash (${Hn})`);
    for (const [k, expect] of [[Hn, 'playerHit'], [H - 3, 'perfectDeflect']]) {
      const sim = duel(); phase2(sim);
      forceBossString(sim, 'delayedCut', 'stop');
      const ev = run(sim, H + 1, (i) => (i === k ? press('deflect') : idle()));
      assert(has(ev, expect), `deflect at ${k}: expected ${expect}, got ${ev.map((e) => e.type)}`);
    }
  });

  test('phase 2 grab: guard and deflect do nothing, a dodge or a hop escapes', () => {
    const H = hitFrame('grab', 2.0, 'stop', phase2);
    const tries = [
      ['hold guard', (i) => (i === H - 30 ? press('deflect') : i > H - 30 ? holdDeflect() : idle()), true],
      ['perfect deflect', (i) => (i === H - 2 ? press('deflect') : idle()), true],
      ['side dodge', (i) => (i === H - 4 ? press('dodge', { moveX: 1 }) : idle()), false],
      ['jump', (i) => (i === H - 10 ? press('jump') : idle()), false],
    ];
    for (const [name, fn, grabbed] of tries) {
      const sim = duel(2.0); phase2(sim);
      forceBossString(sim, 'grab', 'stop');
      const ev = run(sim, H + 8, fn);
      assert(has(ev, 'grabbed') === grabbed, `${name}: grabbed should be ${grabbed}`);
      if (grabbed) assert(sim.player.state === 'grabbed' && sim.player.stats.vitality < config.player.maxVitality, name + ': grab state + damage');
    }
  });

  test('phase 2 opens the back wall; before that the dojo walls hold', () => {
    const sim = createSim({ bossAI: false, player: [0, 8.95], boss: [0, -3] });
    run(sim, 2);
    assert(sim.player.pos.z <= config.arena.room[3] - config.player.radius + 1e-6, 'wall should stop you: z=' + sim.player.pos.z);
    sim.boss.stats.posture = sim.boss.stats.maxPosture;
    sim.boss.state = 'broken'; sim.boss.t = 0;
    sim.player.pos = { x: 0, y: 0, z: -1.5 }; sim.player.yaw = Math.PI;
    const ev = run(sim, 2 + config.player.deathblow.frames + 30, (i) => (i === 0 ? press('attack') : idle()));
    assert(has(ev, 'wallBreak') && sim.wallBroken && sim.boss.cfgName === 'boss2', 'wall should break at phase 2');
    sim.player.pos = { x: 0, y: 0, z: 16 };
    run(sim, 2);
    assert(sim.player.pos.z > 15, 'garden should be walkable after the wall breaks');
  });

  test('easy mode: wider perfect window, slower wind-ups, softer posture; normal untouched', () => {
    const E = config.difficulty.easy;
    const mk = (difficulty) => { const s = createSim({ bossAI: false, player: [0, -1.1], boss: [0, 1.1], difficulty }); s.boss.yaw = Math.PI; return s; };
    const normal = mk('normal'), easy = mk('easy');
    const m = config.boss.moves.slashA;
    assert(easy.boss.cfg.moves.slashA.startup === Math.round(m.startup * E.bossStartupMult), 'easy startup');
    assert(normal.boss.cfg.moves.slashA.startup === m.startup && config.boss.moves.slashA.startup === m.startup, 'normal must stay untouched');
    let H = -1;
    const probe = mk('easy');
    forceBossString(probe, 'flurry', 'stop');
    for (let i = 0; i < 200 && H < 0; i++) if (has(step(probe, idle()), 'playerHit')) H = i;
    const k = W + 3; // a block on normal, still perfect on easy
    forceBossString(easy, 'flurry', 'stop');
    const ev = run(easy, H + 1, (i) => (i === H - k ? press('deflect') : i > H - k ? holdDeflect() : idle()));
    assert(easy.player.perfectWindowNow === W + E.perfectWindowBonus, 'easy window ' + easy.player.perfectWindowNow);
    assert(has(ev, 'perfectDeflect'), 'late-ish deflect should be perfect on easy: ' + ev.map((e) => e.type));
    assert(near(easy.boss.stats.posture, m.deflectPosture * E.bossPostureTakenMult), 'boss posture taken x' + E.bossPostureTakenMult);
    assert(near(easy.player.stats.posture, m.postureDmg * config.combat.perfectDeflectSelfPosture * E.playerPostureTakenMult), 'player posture softened');
  });

  // ---------------- Milestone 3: level, stealth ----------------
  const level = (opts = {}) => createSim({ mode: 'level', seed: 11, ...opts });
  const crouch = (extra = {}) => makeInput({ ...extra, held: { crouch: true } });
  const evOf = (ev, type, id) => ev.filter((e) => e.type === type && (id === undefined || e.id === id));
  const place = (body, x, z, y = 0) => { body.pos = { x, y, z }; body.prev = { ...body.pos, yaw: body.yaw }; };

  test('stealth: a guard spots you in the open; crouched in tall grass you stay hidden', () => {
    let sim = level({ bossAI: false });
    place(sim.player, 0, -45);
    let ev = run(sim, 300);
    assert(evOf(ev, 'alerted', 2).length === 1, 'guard 2 should spot you standing in the open');
    assert(evOf(ev, 'suspicious', 2).length === 1, 'he goes suspicious before alerted');
    sim = level({ bossAI: false });
    place(sim.player, 8, -46);
    ev = run(sim, 400, () => crouch());
    assert(!ev.some((e) => e.type === 'suspicious' || e.type === 'alerted'), 'crouched in grass: nobody notices: ' + ev.map((e) => e.type));
    sim = level({ bossAI: false });
    place(sim.player, 8, -46);
    ev = run(sim, 400);
    assert(ev.some((e) => e.type === 'suspicious'), 'standing in grass he still gets suspicious');
  });

  test('stealth deathblow from behind kills a guard outright', () => {
    const sim = level({ bossAI: false });
    place(sim.player, 0, -35.6); sim.player.yaw = Math.PI;
    const ev = run(sim, 80, (i) => (i === 2 ? crouch({ pressed: { attack: true } }) : crouch()));
    assert(evOf(ev, 'stealthKill', 2).length === 1, 'stealth kill: ' + ev.map((e) => e.type));
    assert(sim.enemies[2].state === 'dead' && evOf(ev, 'enemyKilled', 2).length === 1, 'guard dead');
  });

  test('stealth: an alerted enemy cannot be stealth-killed (normal swing instead)', () => {
    const sim = level({ bossAI: false });
    place(sim.player, 0, -35.6); sim.player.yaw = Math.PI;
    api.alert(sim, sim.enemies[2], false);
    const ev = run(sim, 30, (i) => (i === 2 ? press('attack') : idle()));
    assert(!has(ev, 'stealthKill') && has(ev, 'swing'), 'should just swing');
  });

  test('plunging deathblow: step off the watchtower onto a guard below', () => {
    const sim = level({ bossAI: false });
    const g = sim.enemies[0];
    place(g, -14.9, -55); g.yaw = Math.PI / 2; g.patrol = [[-14.9, -55]]; g.wait = 1e9;
    place(sim.player, -16.5, -55, 4.2); sim.player.yaw = Math.PI / 2;
    sim.player.groundY = 4.2;
    const fwd = { camYaw: Math.PI / 2, moveY: 1 };
    let fell = false;
    const ev = run(sim, 90, (i, s) => {
      if (s.player.state === 'air') fell = true;
      return i < 25 ? makeInput({ ...fwd, pressed: { attack: i > 6 } }) : idle();
    });
    assert(fell, 'should walk off the platform and fall');
    const k = evOf(ev, 'stealthKill', 0);
    assert(k.length === 1 && k[0].aerial, 'aerial stealth kill: ' + ev.map((e) => e.type));
  });

  test('courtyard guardian is the spear fighter: a stealth kill takes one of her two deathblows, then she fights', () => {
    const sim = level({ bossAI: false });
    place(sim.player, 0, -20.6); sim.player.yaw = Math.PI;
    const ev = run(sim, 150, (i) => (i === 1 ? crouch({ pressed: { attack: true } }) : idle()));
    const b = sim.enemies[3];
    assert(b.kind === 'spear', 'courtyard guardian: ' + b.kind);
    assert(evOf(ev, 'stealthKill', 3).length === 1, 'stealth kill on the spear fighter');
    assert(b.deathblows === 1 && b.state !== 'dead' && b.awareness === 'alerted', `spear: ${b.deathblows} ${b.state} ${b.awareness}`);
  });

  test('lose track: an alerted guard who cannot see you searches, then returns to his rounds', () => {
    const sim = level({ bossAI: false });
    place(sim.player, 0, -36); // seen
    api.alert(sim, sim.enemies[2], false);
    place(sim.player, 0, -140); // gone
    const ev = run(sim, 1800);
    assert(evOf(ev, 'lostTrack', 2).length === 1, 'should lose track');
    assert(sim.enemies[2].awareness === 'unaware' && sim.enemies[2].state === 'patrol', 'back to patrol: ' + sim.enemies[2].awareness);
  });

  test('dojo: walking in seals the door and wakes the boss', () => {
    const sim = level({ bossAI: false });
    sim.enemies[3].perceptive = false; // keep the courtyard guardian out of this test
    place(sim.player, 0, -13.5);
    const ev = run(sim, 60, () => makeInput({ moveY: 1 }));
    assert(has(ev, 'bossStart') && sim.world.doorSealed && sim.boss.awareness === 'alerted', 'boss fight should start');
    place(sim.player, 0, -11.5);
    run(sim, 60, () => makeInput({ moveY: -1 }));
    assert(sim.player.pos.z > config.arena.room[1], 'sealed door holds: z=' + sim.player.pos.z);
  });

  test('shrine: F next to it asks to rest (not with an enemy on you); the sim respawns you there', () => {
    const sim = level({ bossAI: false });
    for (const e of sim.enemies) e.perceptive = false;
    place(sim.player, 20, -64.5);
    const ev = run(sim, 3, (i) => (i === 1 ? makeInput({ pressed: { interact: true } }) : idle()));
    assert(sim.nearShrine && sim.nearShrine.id === 'vorhof' && evOf(ev, 'rest').length === 1, 'rest: ' + ev.map((e) => e.type));
    const g = sim.enemies.find((e) => e.kind === 'guard');
    api.alert(sim, g, false); place(g, 22, -60);
    const ev2 = run(sim, 3, (i) => (i === 1 ? makeInput({ pressed: { interact: true } }) : idle()));
    assert(has(ev2, 'restBlocked') && !has(ev2, 'rest'), 'no rest in a fight: ' + ev2.map((e) => e.type));
    const again = createSim({ mode: 'level', spawnAt: 'vorhof' });
    assert(Math.hypot(again.player.pos.x - 20, again.player.pos.z + 64) < 3, 'respawn at the shrine');
  });

  test('campaign: flasks heal and run out; locked arts stay locked; beaten mini-bosses stay gone', () => {
    const sim = duel(6);
    sim.player.stats.vitality = 30;
    const F = config.flask;
    const ev = run(sim, F.frames + 2, (i) => (i === 0 ? makeInput({ pressed: { heal: true } }) : idle()));
    assert(has(ev, 'drink') && has(ev, 'healed') && sim.player.stats.vitality === 30 + F.heal && sim.player.flasks === F.charges - 1, 'one flask: ' + sim.player.stats.vitality);
    sim.player.flasks = 0;
    const ev2 = run(sim, 5, (i) => (i === 0 ? makeInput({ pressed: { heal: true } }) : idle()));
    assert(has(ev2, 'flaskEmpty') && !has(ev2, 'drink'), 'empty');
    const camp = createSim({ mode: 'level', progress: { defeated: ['dojo:3'], arts: { whirl: true } } });
    const spear = camp.enemies.find((e) => e.kind === 'spear');
    assert(spear.state === 'dead' && spear.key === 'dojo:3', 'the beaten spear stays gone');
    assert(camp.player.arts.whirl && !camp.player.arts.cleave, 'arts from the save');
    const d = createSim({ bossAI: false, player: [0, -1.1], boss: [0, 1.1] }); d.player.arts = { whirl: false, cleave: false };
    const ev3 = run(d, 30, (i) => (i === 0 ? makeInput({ held: { deflect: true }, pressed: { attack: true } }) : i < 3 ? holdDeflect() : idle()));
    assert(has(ev3, 'artLocked') && !has(ev3, 'art') && has(ev3, 'swing'), 'locked cleave = a normal swing: ' + ev3.map((e) => e.type));
  });

  test('campaign: the master\'s trial ends with him yielding, the way to the mountain path opens', () => {
    const sim = level({ bossAI: false });
    const M = sim.boss;
    assert(M.rank === 'boss', 'master is the boss');
    M.deathblows = M.cfg.deathblowsToKill - 1;
    api.alert(sim, M, false); M.state = 'broken'; M.t = 0;
    place(sim.player, M.pos.x, M.pos.z - 1.6); sim.player.yaw = 0;
    const ev = run(sim, 200, (i) => (i === 0 ? press('attack') : idle()));
    assert(has(ev, 'trialPassed') && M.state === 'yielded' && sim.trialDone && !has(ev, 'bossDefeated'), 'trial: ' + [...new Set(ev.map((e) => e.type))] + ' ' + M.state);
    assert(ev.find((e) => e.type === 'deathblow').trial, 'the last blow is marked as the trial');
    sim.world.wallBroken = true;
    place(sim.player, 0, 25.6);
    const ev2 = run(sim, 3);
    assert(evOf(ev2, 'areaExit').length === 1 && ev2.find((e) => e.type === 'areaExit').to === 'berg', 'exit: ' + ev2.map((e) => e.type));
    const loaded = createSim({ mode: 'level', progress: { defeated: ['dojo:4'] } });
    assert(loaded.boss.state === 'yielded' && loaded.trialDone && loaded.world.wallBroken, 'after loading: the master kneels and the garden is open');
    const berg = createSim({ mode: 'berg' });
    assert(berg.enemies.length === 8 && berg.boss && berg.boss.kind === 'oni' && berg.player.pos.z > 0, 'the mountain path loads');
    const ev3 = run(berg, 120, () => makeInput({ moveY: -1, camYaw: 0 }));
    assert(has(ev3, 'areaExit') && ev3.find((e) => e.type === 'areaExit').to === 'dojo', 'back to the dojo: ' + [...new Set(ev3.map((e) => e.type))]);
  });

  // ---- the watchtower archer -------------------------------------------------------------------
  function archerSim(px, pz) {
    const sim = level();
    const A = sim.enemies.find((e) => e.kind === 'archer');
    for (const e of sim.enemies) if (e !== A) { e.perceptive = false; e.state = 'dead'; }
    place(sim.player, px, pz);
    sim.player.yaw = Math.atan2(A.pos.x - px, A.pos.z - pz); // facing the tower
    api.alert(sim, A, false);
    return { sim, A };
  }
  function arrowHitFrame(px, pz) {
    const { sim } = archerSim(px, pz);
    for (let i = 0; i < 400; i++) {
      sim.player.stats.vitality = 100;
      const ev = step(sim, idle());
      if (ev.some((e) => e.type === 'playerHit' && e.arrow)) return i;
    }
    return -1;
  }

  test('archer: on the tower top, spots you from afar, draws (telegraph) and shoots you', () => {
    const { sim, A } = archerSim(-6, -40);
    assert(A.pos.y > 4, 'archer stands on the tower: y=' + A.pos.y.toFixed(2));
    const ev = run(sim, 300, () => { sim.player.stats.vitality = 100; return idle(); });
    assert(has(ev, 'arrowDraw') && has(ev, 'arrowFire'), 'should draw and fire: ' + [...new Set(ev.map((e) => e.type))]);
    assert(ev.some((e) => e.type === 'playerHit' && e.arrow), 'an unguarded, standing player gets hit');
    assert(Math.hypot(A.pos.x + 18, A.pos.z + 55) <= config.archer.leash + 0.01 && A.pos.y > 4, 'he stays at his post');
    // an unaware archer sees farther than a guard
    const far = level({ bossAI: false });
    const B = far.enemies.find((e) => e.kind === 'archer');
    for (const e of far.enemies) if (e !== B) e.perceptive = false;
    place(far.player, -2, -48); // ~18 m away, in front of him: beyond a guard's sight
    const ev2 = run(far, 240);
    assert(evOf(ev2, 'alerted', B.id).length === 1, 'the lookout should spot you at 18 m');
  });

  test('archer: walls stop him shooting, and stop arrows', () => {
    const { sim } = archerSim(-14, -78); // outside the compound, the outer wall in between
    const ev = run(sim, 300);
    assert(!has(ev, 'arrowFire'), 'no shot through the outer wall');
    sim.arrows.push({ id: 99, from: 5, x: -14, y: 1.5, z: -68, vx: 0, vy: 0, vz: -30, t: 0, ox: -14, oz: -68 });
    const ev2 = run(sim, 30);
    assert(has(ev2, 'arrowStuck') && !has(ev2, 'playerHit'), 'the wall stops the arrow: ' + ev2.map((e) => e.type));
  });

  test('archer: block costs posture, a perfect deflect knocks the arrow away, a dodge lets it pass', () => {
    const px = -6, pz = -40;
    const H = arrowHitFrame(px, pz);
    assert(H > 0, 'arrow should land');
    const variant = (fn) => { const { sim } = archerSim(px, pz); const ev = run(sim, H + 3, (i) => fn(i)); return { sim, ev }; };
    const perfect = variant((i) => (i === H - 2 ? press('deflect') : idle()));
    assert(has(perfect.ev, 'arrowDeflect') && !has(perfect.ev, 'playerHit'), 'perfect deflect: ' + perfect.ev.map((e) => e.type));
    const block = variant((i) => (i === H - 40 ? press('deflect') : i > H - 40 ? holdDeflect() : idle()));
    assert(has(block.ev, 'arrowBlock') && block.sim.player.stats.posture > 0 && block.sim.player.stats.vitality === config.player.maxVitality, 'block: ' + block.ev.map((e) => e.type));
    const dodge = variant((i) => (i === H - 5 ? press('dodge', { moveX: 1 }) : idle()));
    assert(!dodge.ev.some((e) => e.type === 'playerHit'), 'dodge: the arrow should miss');
  });

  test('archer: climb the tower and kill him from behind', () => {
    const sim = level({ bossAI: false });
    const A = sim.enemies.find((e) => e.kind === 'archer');
    for (const e of sim.enemies) if (e !== A) e.perceptive = false;
    place(sim.player, A.pos.x - 1.3, A.pos.z, 4.2); sim.player.yaw = A.yaw; sim.player.groundY = 4.2;
    const ev = run(sim, 80, (i) => (i === 2 ? crouch({ pressed: { attack: true } }) : crouch()));
    assert(evOf(ev, 'stealthKill', A.id).length === 1, 'stealth kill on the archer: ' + ev.map((e) => e.type));
    assert(A.state === 'dead', 'archer dead: ' + A.state);
  });

  // ---- the shield-bearer -----------------------------------------------------------------------
  function shieldSim(angleDeg, dist = 1.7) {
    const sim = level({ bossAI: false });
    const S = sim.enemies.find((e) => e.kind === 'shield');
    for (const e of sim.enemies) if (e !== S) { e.perceptive = false; e.state = 'dead'; }
    place(S, 0, -76); S.yaw = Math.PI; S.home = { x: 0, z: -76 };
    const a = S.yaw + angleDeg * Math.PI / 180; // where the player stands, seen from him
    place(sim.player, Math.sin(a) * dist, -76 + Math.cos(a) * dist);
    sim.player.yaw = Math.atan2(-Math.sin(a), -Math.cos(a)); // facing him
    api.alert(sim, S, false);
    run(sim, 40); // settle onto the slope
    S.state = 'idle'; S.t = 0; S.yaw = S.prev.yaw = Math.PI; S.blockStreak = 0;
    return { sim, S };
  }
  const swings = (sim, n, every = 30) => run(sim, n * every, (i) => (i % every === 0 ? press('attack') : idle()));

  // ---- shuriken ---------------------------------------------------------------------------------
  const throwIn = (extra = {}) => makeInput({ ...extra, pressed: { throw: true } });
  test('shuriken: a facing enemy blocks it, a turned one is hit and flinches; stars run out', () => {
    const sim = duel(6);
    const ev = run(sim, 40, (i) => (i === 0 ? throwIn() : idle()));
    assert(has(ev, 'shurikenThrow') && has(ev, 'shurikenBlocked') && !has(ev, 'shurikenHit'), 'facing: blocked: ' + ev.map((e) => e.type));
    assert(sim.player.ammo === config.shuriken.ammo - 1, 'one star used: ' + sim.player.ammo);
    const t = duel(6); t.boss.yaw = 0; // looking away
    const v0 = t.boss.stats.vitality;
    const ev2 = run(t, 40, (i) => (i === 0 ? throwIn() : idle()));
    assert(has(ev2, 'shurikenHit') && t.boss.stats.vitality === v0 - config.shuriken.damage, 'hit: ' + ev2.map((e) => e.type));
    assert(ev2.some((e) => e.type === 'shurikenHit') && t.boss.stats.posture > 0, 'posture chip');
    const e = duel(6); e.player.ammo = 0;
    const ev3 = run(e, 30, (i) => (i === 0 ? throwIn() : idle()));
    assert(!has(ev3, 'shurikenThrow') && has(ev3, 'shurikenEmpty'), 'empty: no throw');
    // cooldown: a second press right away does nothing
    const c = duel(6);
    const ev4 = run(c, 10, (i) => (i < 8 ? throwIn() : idle()));
    assert(ev4.filter((x) => x.type === 'shurikenThrow').length === 1, 'one throw per cooldown');
  });

  test('shuriken: a hit breaks the archer\'s draw', () => {
    const { sim, A } = archerSim(-6, -40);
    let drawAt = -1;
    const ev = run(sim, 260, (i, s) => {
      s.player.stats.vitality = 100;
      if (drawAt < 0 && A.state === 'aim') drawAt = i;
      return drawAt >= 0 && i === drawAt + 2 ? throwIn({ camYaw: s.player.yaw }) : idle();
    });
    assert(drawAt >= 0, 'he should draw');
    assert(evOf(ev, 'shurikenHit', A.id).some((e) => e.interrupt), 'the star lands mid-draw: ' + [...new Set(ev.map((e) => e.type))]);
    const fired = ev.filter((e) => e.type === 'arrowFire' && e.frame < (ev.find((x) => x.type === 'shurikenHit') || {}).frame + 5);
    assert(!fired.length, 'no arrow from that draw');
  });

  test('shuriken: from the side it gets past the shield and staggers him; from the front it clinks off', () => {
    const front = shieldSim(0, 5);
    const ev = run(front.sim, 30, (i) => (i === 0 ? throwIn({ camYaw: front.sim.player.yaw }) : idle()));
    assert(ev.some((e) => e.type === 'shurikenBlocked' && e.shield), 'front: shield: ' + ev.map((e) => e.type));
    const side = shieldSim(100, 5);
    const ev2 = run(side.sim, 30, (i) => (i === 0 ? throwIn({ camYaw: side.sim.player.yaw }) : idle()));
    assert(has(ev2, 'shurikenHit') && side.S.state === 'stagger', 'side: hit + stagger: ' + ev2.map((e) => e.type) + ' ' + side.S.state);
  });

  test('shuriken: a missed star sticks and can be picked up again', () => {
    const sim = level({ bossAI: false });
    for (const e of sim.enemies) e.perceptive = false;
    const p = sim.player, z0 = p.pos.z;
    const ev = run(sim, 80, (i) => (i === 0 ? throwIn({ camYaw: 0 }) : idle()));
    assert(has(ev, 'shurikenStuck') && p.ammo === config.shuriken.ammo - 1, 'stuck: ' + ev.map((e) => e.type));
    const st = sim.shuriken.find((s) => s.done);
    place(p, st.x, st.z - 0.5); p.yaw = 0;
    const ev2 = run(sim, 10);
    assert(has(ev2, 'shurikenPickup') && p.ammo === config.shuriken.ammo && !sim.shuriken.length, 'picked up: ' + p.ammo + ' z0 ' + z0);
  });


  // ---- the guard dog -----------------------------------------------------------------------------
  function dogDuel(gap = 1.8) {
    const sim = createSim({ bossAI: false, opponent: 'dog', player: [0, -gap / 2], boss: [0, gap / 2] });
    sim.player.yaw = 0; sim.boss.yaw = Math.PI;
    return sim;
  }
  function dogHitFrame(name, gap) {
    const sim = dogDuel(gap);
    forceBossString(sim, name, 'stop');
    for (let i = 0; i < 200; i++) if (has(step(sim, idle()), 'playerHit')) return i;
    throw new Error('dog never bit');
  }
  test('dog: its bites only allow half the perfect-deflect window', () => {
    const H = dogHitFrame('nip', 1.8);
    const tryAt = (k) => { const sim = dogDuel(1.8); forceBossString(sim, 'nip', 'stop'); return run(sim, H + 1, (i) => (i === H - k ? press('deflect') : i > H - k ? holdDeflect() : idle())); };
    const half = Math.floor(W * config.dog.moves.bite.deflectWindowMult);
    assert(has(tryAt(1), 'perfectDeflect'), 'a tight deflect still works');
    const late = tryAt(half + 1);
    assert(!has(late, 'perfectDeflect') && has(late, 'block'), `k=${half + 1} would be perfect against a sword, only a block against the dog: ` + late.map((e) => e.type));
    // and a perfect deflect barely shakes it
    const sim = dogDuel(1.8); forceBossString(sim, 'nip', 'stop');
    run(sim, H + 1, (i) => (i === H - 1 ? press('deflect') : i > H - 1 ? holdDeflect() : idle()));
    assert(sim.boss.stats.posture <= config.dog.moves.bite.deflectPosture + 0.01, 'deflect posture on the dog: ' + sim.boss.stats.posture);
  });

  test('dog: dodge its pounce, then cut it down while it recovers (it cannot guard)', () => {
    const gap = 5;
    const H = dogHitFrame('pounce', gap);
    const sim = dogDuel(gap); forceBossString(sim, 'pounce', 'stop');
    const ev = run(sim, H + 8, (i) => (i === H - 4 ? press('dodge', { moveX: 1 }) : idle()));
    assert(!has(ev, 'playerHit'), 'the dodge avoids the pounce: ' + ev.map((e) => e.type));
    assert(sim.boss.state === 'attack', 'still committed to the pounce: ' + sim.boss.state);
    sim.player.yaw = Math.atan2(sim.boss.pos.x - sim.player.pos.x, sim.boss.pos.z - sim.player.pos.z);
    const ev2 = run(sim, 40, (i) => (i % 12 === 0 ? press('attack') : idle()));
    assert(evOf(ev2, 'bossHit').length >= 2 && !has(ev2, 'bossBlock'), 'clean hits on the recovering dog: ' + ev2.map((e) => e.type));
  });

  test('dog: its bark alerts the whole yard, far beyond a guard\'s shout', () => {
    const sim = level({ bossAI: false });
    const D = sim.enemies.find((e) => e.kind === 'dog');
    assert(D, 'there is a dog in the level');
    place(D, 14, -60); D.yaw = 0; D.state = 'idle';
    place(sim.player, 14, -52); sim.player.yaw = Math.PI;
    const ev = run(sim, 120);
    assert(evOf(ev, 'bark', D.id).length === 1, 'it barks once: ' + [...new Set(ev.map((e) => e.type))]);
    const far = sim.enemies.filter((e) => e !== D && e.state !== 'dormant' && Math.hypot(e.pos.x - D.pos.x, e.pos.z - D.pos.z) > config.stealth.shoutRadius && Math.hypot(e.pos.x - D.pos.x, e.pos.z - D.pos.z) < config.dog.barkRadius);
    assert(far.length && far.every((e) => e.awareness === 'alerted'), 'enemies beyond shout range but within bark range are alerted: ' + far.map((e) => e.kind + ':' + e.awareness));
  });

  // ---- combat arts -----------------------------------------------------------------------------
  const blockAnd = (btn) => makeInput({ held: { deflect: true }, pressed: { [btn]: true } });
  test('combat art: the cleave lands two strikes through his guard, is never deflected, then cools down', () => {
    const sim = duel(2.2);
    sim.boss.blockStreak = config.boss.deflectAfterBlocks; // he would deflect a normal swing now
    const art = config.player.arts.cleave;
    const ev = run(sim, art.frames + 20, (i) => (i === 0 ? blockAnd('attack') : i < 3 ? holdDeflect() : idle()));
    assert(has(ev, 'art'), 'art starts: ' + ev.map((e) => e.type));
    assert(evOf(ev, 'bossBlock').length === 2 && !has(ev, 'bossDeflect'), 'two blocked strikes, no deflect: ' + ev.map((e) => e.type));
    const expect = (art.strikes[0].postureDmg + art.strikes[1].postureDmg) * Math.max(art.blockPostureMult, config.boss.blockPostureMult);
    assert(sim.boss.stats.posture > expect * 0.9, `heavy posture through the guard: ${sim.boss.stats.posture.toFixed(1)} vs ${expect}`);
    const ev2 = run(sim, 5, (i) => (i === 0 ? blockAnd('attack') : i < 3 ? holdDeflect() : idle()));
    assert(has(ev2, 'artNotReady') && !has(ev2, 'art') && has(ev2, 'swing'), 'cooling down (a normal swing instead): ' + ev2.map((e) => e.type) + ' ' + sim.player.state);
  });

  test('combat art: the whirlwind hits enemies all around you', () => {
    const sim = duel(2.2);
    sim.boss.yaw = 0; // not guarding
    const art = config.player.arts.whirl;
    // stand with your back to him: the spin still reaches
    sim.player.yaw = Math.PI;
    const v0 = sim.boss.stats.vitality;
    const ev = run(sim, art.frames + 2, (i) => (i === 0 ? blockAnd('throw') : i < 3 ? holdDeflect() : idle()));
    assert(has(ev, 'art') && evOf(ev, 'bossHit').length === 1 && sim.boss.stats.vitality === v0 - art.strikes[0].damage, 'one clean hit: ' + ev.map((e) => e.type));
    assert(!has(ev, 'shurikenThrow'), 'block + throw is the art, not a throw');
  });

  test('shield-bearer: the shield stops every frontal hit, even mid-attack, but posture builds', () => {
    const { sim, S } = shieldSim(0);
    const ev = swings(sim, 3);
    assert(evOf(ev, 'shieldBlock', S.id).length === 3 && !evOf(ev, 'bossHit', S.id).length, 'frontal hits blocked: ' + ev.map((e) => e.type));
    assert(S.stats.posture > 0 && S.stats.vitality === S.stats.maxVitality, `posture ${S.stats.posture}, vitality ${S.stats.vitality}`);
    const mid = shieldSim(0);
    mid.sim.boss = mid.S; forceBossString(mid.sim, 'chop', 'stop');
    const ev2 = run(mid.sim, 12, (i) => (i === 0 ? press('attack') : idle()));
    assert(evOf(ev2, 'shieldBlock', mid.S.id).length === 1 && mid.S.state === 'attack', 'blocked while he attacks: ' + ev2.map((e) => e.type) + ' / ' + mid.S.state);
  });

  test('shield-bearer: a run of blocked hits earns a shield shove', () => {
    const { sim, S } = shieldSim(0);
    const ev = swings(sim, config.shield.shield.bashAfterBlocks + 1, 26);
    assert(evOf(ev, 'shieldBash', S.id).length === 1, 'shove after ' + config.shield.shield.bashAfterBlocks + ' blocks: ' + ev.map((e) => e.type));
  });

  test('shield-bearer: without flanking, steady hits on the shield still break his guard', () => {
    const { sim, S } = shieldSim(0);
    let broke = -1;
    run(sim, 26 * 24, (i) => {
      sim.player.stats.vitality = 100; sim.player.stats.posture = 0;
      if (broke < 0 && S.state === 'broken') broke = i;
      return i % 26 === 0 && S.state !== 'broken' ? press('attack') : idle();
    });
    assert(broke > 0, 'his posture should break from frontal pressure (posture ' + S.stats.posture.toFixed(1) + ')');
    const d = shieldSim(0); d.sim.boss = d.S; forceBossString(d.sim, 'poke', 'stop');
    let H = -1; const probe = shieldSim(0); probe.sim.boss = probe.S; forceBossString(probe.sim, 'poke', 'stop');
    for (let i = 0; i < 120 && H < 0; i++) if (has(step(probe.sim, idle()), 'playerHit')) H = i;
    const ev = run(d.sim, H + 1, (i) => (i === H - 2 ? press('deflect') : idle()));
    assert(has(ev, 'perfectDeflect') && near(d.S.stats.posture, config.shield.moves.jab.deflectPosture), 'deflecting his jab costs him ' + config.shield.moves.jab.deflectPosture);
  });

  test('shield-bearer: flank him (or come from behind) and the hit lands; break his posture for a deathblow', () => {
    for (const ang of [100, 180]) {
      const { sim, S } = shieldSim(ang);
      const ev = run(sim, 20, (i) => (i === 0 ? press('attack') : idle()));
      assert(evOf(ev, 'bossHit', S.id).length === 1 && !has(ev, 'shieldBlock'), `at ${ang} deg the hit should land: ` + ev.map((e) => e.type));
    }
    const { sim, S } = shieldSim(0);
    S.stats.posture = S.stats.maxPosture - 1;
    const ev = run(sim, 20, (i) => (i === 0 ? press('attack') : idle()));
    assert(has(ev, 'postureBreak') && S.state === 'broken', 'shield posture should break: ' + ev.map((e) => e.type));
    const db = run(sim, 40, (i) => (i === 20 ? press('attack') : idle()));
    assert(has(db, 'deathblow'), 'deathblow on the broken shield-bearer');
    run(sim, config.player.deathblow.frames + 30);
    assert(S.state === 'dead', 'one deathblow kills him: ' + S.state);
  });

  test('watchtower: climb the stairs to the top, walk off the edge and land', () => {
    const sim = level({ bossAI: false });
    for (const e of sim.enemies) { e.perceptive = false; if (e.kind === 'archer') e.state = 'dead'; } // empty tower
    place(sim.player, -18, -63);
    run(sim, 92, () => makeInput({ moveY: 1 }));
    assert(sim.player.pos.y > 4.0, 'should be on top: y=' + sim.player.pos.y.toFixed(2));
    let air = false;
    run(sim, 120, (i, s) => { if (s.player.state === 'air') air = true; return makeInput({ moveY: 1 }); });
    assert(air && sim.player.pos.y < 0.2, 'should fall and land: y=' + sim.player.pos.y.toFixed(2));
  });

  test('bridge: walking the path crosses the stream on the deck', () => {
    const sim = level({ bossAI: false });
    for (const e of sim.enemies) e.perceptive = false;
    const bx = -6.5;
    place(sim.player, bx, -118);
    run(sim, 3);
    let minY = Infinity;
    run(sim, 200, (i, s) => { minY = Math.min(minY, s.player.pos.y); return makeInput({ moveY: 1, moveX: (s.player.pos.x - bx) * 0.5 }); });
    assert(sim.player.pos.z > -104, 'should get across: z=' + sim.player.pos.z.toFixed(1));
    assert(minY > -1.0, 'should stay on the deck, not drop into the channel: minY=' + minY.toFixed(2));
  });

  test('pathfinding: an alerted guard goes round the inner wall through the gate', () => {
    const sim = level({ bossAI: true });
    for (const e of sim.enemies) e.perceptive = false;
    const g = sim.enemies[0];
    place(g, -24, -40); g.yaw = 0;
    place(sim.player, -20, -26); // courtyard side of the inner wall; straight line is blocked
    api.alert(sim, g, false);
    let best = Infinity, viaGate = false;
    run(sim, 900, (i, s) => {
      best = Math.min(best, Math.hypot(g.pos.x - s.player.pos.x, g.pos.z - s.player.pos.z));
      if (Math.abs(g.pos.z + 33) < 1 && Math.abs(g.pos.x) < 3.2) viaGate = true;
      return idle();
    });
    assert(viaGate, 'should pass through the inner gate');
    assert(best < 3, 'should reach you: closest ' + best.toFixed(1));
  });

  test('easy mode: health refills after a calm spell; normal mode does not', () => {
    const E = config.difficulty.easy;
    const easy = createSim({ difficulty: 'easy', bossAI: false });
    easy.player.stats.vitality = 40;
    run(easy, E.vitalityRegenDelay - 2);
    assert(easy.player.stats.vitality === 40, 'no refill before the delay: ' + easy.player.stats.vitality);
    run(easy, 62);
    assert(easy.player.stats.vitality > 40 + E.vitalityRegenPerSecond * 0.9, 'refills after the delay: ' + easy.player.stats.vitality.toFixed(1));
    const before = easy.player.stats.vitality;
    easy.player.stats.vitality -= 10; // took a hit: the timer starts over
    run(easy, 60);
    assert(easy.player.stats.vitality === before - 10, 'a hit restarts the delay');
    const normal = createSim({ bossAI: false });
    normal.player.stats.vitality = 40;
    run(normal, E.vitalityRegenDelay + 120);
    assert(normal.player.stats.vitality === 40, 'normal mode never refills');
  });


  // ---- the spear fighter (duel mode 'spear', courtyard guardian in the level) ----------------
  function spearDuel(gap) {
    const sim = createSim({ bossAI: false, player: [0, -gap / 2], boss: [0, gap / 2], opponent: 'spear' });
    sim.player.yaw = 0; sim.boss.yaw = Math.PI;
    return sim;
  }
  function spearHit(name, gap, branch = 'stop') {
    const sim = spearDuel(gap);
    forceBossString(sim, name, branch);
    for (let i = 0; i < 300; i++) if (has(step(sim, idle()), 'playerHit')) return i;
    throw new Error('spear never connected with ' + name);
  }

  test('spear: her jab reaches from where the sword master cannot', () => {
    const gap = 3.7;
    spearHit('pokes', gap); // connects
    const sim = duel(gap);
    forceBossString(sim, 'flurry', 'stop'); // the sword master's opening slash, same distance
    const ev = run(sim, 30);
    assert(!has(ev, 'playerHit'), 'the sword should not reach that far within its wind-up');
    assert(config.spear.moves.jab.range > config.boss.moves.slashA.range + 0.8, 'spear range should be clearly longer');
  });

  test('spear: a flurry of three jabs, each one deflectable', () => {
    const gap = 3.2;
    const sim = spearDuel(gap);
    forceBossString(sim, 'flurry', 'stop');
    const ev = run(sim, 160, (i) => (i === 0 ? press('deflect') : holdDeflect()));
    const guarded = ev.filter((e) => e.type === 'block' || e.type === 'perfectDeflect').length;
    assert(guarded === 3 && !has(ev, 'playerHit'), `three guarded jabs, got ${guarded}: ${ev.map((e) => e.type)}`);
    const moves = ev.filter((e) => e.type === 'bossMove').map((e) => e.move);
    assert(moves.join() === 'jab,jab2,jab', 'flurry moves: ' + moves);
  });

  test('spear: mikiri her long thrust from range; deflect also works', () => {
    const gap = 4.2;
    const H = spearHit('thrust', gap);
    for (const lead of [1, 4]) {
      const sim = spearDuel(gap);
      forceBossString(sim, 'thrust', 'stop');
      const ev = run(sim, H + 2, (i) => (i === H - lead ? press('dodge', { moveY: 1 }) : idle()));
      assert(has(ev, 'mikiri') && sim.boss.state === 'stagger', `lead ${lead}: expected mikiri, got ${ev.map((e) => e.type)} / ${sim.boss.state}`);
    }
    const sim = spearDuel(gap);
    forceBossString(sim, 'thrust', 'stop');
    const ev = run(sim, H + 1, (i) => (i === H - 2 ? press('deflect') : idle()));
    assert(has(ev, 'perfectDeflect'), 'thrust can be perfect-deflected');
  });

  test('spear: jump her low sweep; guarding gets you hit', () => {
    const gap = 3.0;
    const H = spearHit('sweep', gap);
    const sim = spearDuel(gap);
    forceBossString(sim, 'sweep', 'stop');
    const ev = run(sim, H + 4, (i) => (i === H - 6 ? press('jump') : idle()));
    assert(has(ev, 'sweepDodged') && !has(ev, 'playerHit'), 'jump should clear the sweep: ' + ev.map((e) => e.type));
    const g = spearDuel(gap);
    forceBossString(g, 'sweep', 'stop');
    const gev = run(g, H + 1, (i) => (i >= H - 3 ? holdDeflect() : idle()));
    assert(has(gev, 'playerHit'), 'sweep is unblockable');
  });

  test('spear duel: posture break and two deathblows win it', () => {
    const sim = spearDuel(2.6);
    for (let round = 1; round <= 2; round++) {
      sim.player.pos = { x: 0, y: 0, z: -1.3 }; sim.boss.pos = { x: 0, y: 0, z: 1.3 };
      sim.player.yaw = 0; sim.boss.yaw = Math.PI; sim.player.state = 'free';
      sim.boss.stats.posture = sim.boss.stats.maxPosture - 1;
      const probe = spearDuel(2.6);
      forceBossString(probe, 'pokes', 'stop');
      let H = -1;
      for (let i = 0; i < 200 && H < 0; i++) if (has(step(probe, idle()), 'playerHit')) H = i;
      forceBossString(sim, 'pokes', 'stop');
      const ev = run(sim, H + 1, (i) => (i === H - 2 ? press('deflect') : idle()));
      assert(has(ev, 'postureBreak') && sim.boss.state === 'broken', `round ${round}: posture should break (${sim.boss.state})`);
      const db = run(sim, 40, (i) => (i === 20 ? press('attack') : idle()));
      assert(has(db, 'deathblow'), `round ${round}: deathblow should start`);
      const end = run(sim, config.player.deathblow.frames + 120);
      if (round === 1) assert(has(end, 'phase') && sim.boss.state !== 'dead', 'one deathblow is not enough');
      else assert(has(end, 'bossDefeated') && sim.boss.state === 'dead', 'second deathblow should win the duel');
    }
  });

  test('spear AI: keeps her distance and mixes jabs, thrusts and sweeps', () => {
    const live = createSim({ seed: 7, opponent: 'spear' });
    const moves = new Set();
    let near = 0, frames = 0;
    for (let i = 0; i < 5000; i++) {
      live.player.stats.vitality = 100;
      for (const e of stepSim(live, makeInput())) if (e.type === 'bossMove') moves.add(e.move);
      const b = live.boss, p = live.player;
      if (b.state === 'strafe' || b.state === 'approach' || b.state === 'idle') { frames++; if (Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) < 2.4) near++; }
    }
    for (const m of ['jab', 'thrust', 'sweep']) assert(moves.has(m), `should use ${m}: ${[...moves]}`);
    assert(near / frames < 0.25, `she should rarely stand close outside attacks (${(near / frames).toFixed(2)})`);
  });

  test('level determinism: same seed + inputs = identical state', () => {
    function replay() {
      const sim = createSim({ mode: 'level', seed: 4 });
      let s = 9;
      const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
      for (let i = 0; i < 2500; i++) {
        const r = rnd();
        const inp = makeInput({ moveX: rnd() * 2 - 1, moveY: rnd() * 1.4 - 0.2, camYaw: 0.1, held: { crouch: r > 0.7 } });
        if (r < 0.03) inp.pressed.attack = true; else if (r < 0.05) { inp.pressed.deflect = true; inp.held.deflect = true; } else if (r < 0.06) inp.pressed.jump = true;
        sim.player.stats.vitality = 100;
        stepSim(sim, inp);
      }
      return api.hashSim(sim);
    }
    assert(replay() === replay(), 'replays diverged');
  });


  // ---------------- Milestone 6: the mountain path ----------------
  // A mountain sim with one enemy of `kind` alerted at (ex, ez) facing you; everyone else gone.
  function bergDuel(kind, px, pz, ex, ez, opts = {}) {
    const sim = createSim({ mode: 'berg', seed: 5, bossAI: false, ...opts });
    const e = sim.enemies.find((q) => q.kind === kind);
    for (const q of sim.enemies) if (q !== e) { q.state = 'dead'; q.t = 1e6; q.perceptive = false; }
    place(e, ex, ez); e.yaw = Math.PI; e.state = 'idle'; e.awareness = 'alerted'; e.meter = 1; e.perceptive = false;
    place(sim.player, px, pz); sim.player.yaw = 0;
    return { sim, e };
  }
  const forceOn = (sim, e, str, branch = 'stop') => { const b = sim.boss; sim.boss = e; forceBossString(sim, str, branch); sim.boss = b; };

  test('mountain: walk off the ledge into the abyss and you die; the bridge holds; enemies never step off', () => {
    let sim = createSim({ mode: 'berg', bossAI: false });
    for (const q of sim.enemies) { q.state = 'dead'; q.perceptive = false; }
    place(sim.player, 2.5, 39);
    const ev = run(sim, 150, () => makeInput({ moveY: 1, camYaw: 0 }));
    assert(has(ev, 'playerDied') && ev.find((e) => e.type === 'playerDied').fell && sim.player.state === 'dead', 'fell into the chasm: ' + [...new Set(ev.map((e) => e.type))]);
    sim = createSim({ mode: 'berg', bossAI: false });
    for (const q of sim.enemies) { q.state = 'dead'; q.perceptive = false; }
    place(sim.player, 0, 39);
    const ev2 = run(sim, 240, () => makeInput({ moveY: 1, camYaw: 0 }));
    assert(!has(ev2, 'playerDied') && sim.player.pos.z > 56 && sim.player.pos.y === 0, 'crossed the bridge: z=' + sim.player.pos.z.toFixed(1));
    const { sim: s3, e } = bergDuel('bandit', 0, 44, 0.6, 48);
    for (let i = 0; i < 60; i++) { e.pos.x += 0.08; step(s3, idle()); }
    assert(e.pos.x <= 1.1 - e.cfg.radius + 1e-6 && e.state !== 'dead', 'the bandit stays on the bridge: x=' + e.pos.x.toFixed(2));
  });

  test('shinobi: a feint breaks off before it lands, the quick cut follows; deflect the real one', () => {
    const { sim, e } = bergDuel('shinobi', 0, 66, 0, 68.2);
    forceOn(sim, e, 'feint');
    const F = e.cfg.moves.feint, Q = e.cfg.moves.quick;
    const ev = run(sim, F.startup + Q.startup + 2);
    assert(has(ev, 'feint'), 'feint event');
    const hit = ev.find((x) => x.type === 'playerHit');
    assert(hit && hit.frame >= F.startup + Q.startup, 'the hit comes from the follow-up, not the wind-up: ' + (hit && hit.frame));
    // deflecting at the feint's would-be hit is too early for the real cut
    const { sim: s2, e: e2 } = bergDuel('shinobi', 0, 66, 0, 68.2);
    forceOn(s2, e2, 'feint');
    const H = F.startup + Q.startup;
    const ev2 = run(s2, H + 2, (i) => (i === H - 3 ? press('deflect') : i > H - 3 ? holdDeflect() : idle()));
    assert(has(ev2, 'perfectDeflect') && !has(ev2, 'playerHit'), 'deflect the follow-up: ' + ev2.map((x) => x.type));
  });

  test('shinobi: throws a star from range (deflectable), then closes in; its leap carries it up', () => {
    const { sim, e } = bergDuel('shinobi', 0, 62, 0, 72, { bossAI: true });
    let ev = [], fired = null;
    for (let i = 0; i < 200 && !fired; i++) { const out = step(sim, idle()); ev.push(...out); fired = out.find((x) => x.type === 'arrowFire'); }
    assert(fired && sim.arrows.some((a) => a.star), 'a star is thrown');
    const z0 = e.pos.z;
    run(sim, 60);
    assert(e.pos.z < z0 - 1, 'it closes in after the throw: ' + z0.toFixed(1) + ' -> ' + e.pos.z.toFixed(1));
    const { sim: s2, e: e2 } = bergDuel('shinobi', 0, 66, 0, 71);
    forceOn(s2, e2, 'leap');
    let top = 0;
    for (let i = 0; i < 30; i++) { step(s2, idle()); top = Math.max(top, e2.air || 0); }
    assert(top > e2.cfg.moves.leapCut.hop * 0.9, 'leap height ' + top.toFixed(2));
  });

  test('Gonzō: a mini-boss with a naginata; two deathblows, points like Shirane Aoi', () => {
    const { sim, e } = bergDuel('leader', 0, 120, 0, 121.6);
    assert(e.rank === 'miniboss' && e.cfg.deathblowsToKill === 2, 'rank');
    let ev = [];
    for (let k = 0; k < 2; k++) {
      e.state = 'broken'; e.t = 0;
      ev.push(...run(sim, 160, (i) => (i === 0 ? press('attack') : idle())));
    }
    const k = ev.find((x) => x.type === 'enemyKilled');
    assert(k && k.key === 'berg:5' && k.rank === 'miniboss' && !has(ev, 'bossDefeated'), 'killed: ' + [...new Set(ev.map((x) => x.type))]);
  });

  test('Oni: hits never make it flinch; every blow can be deflected but costs much posture', () => {
    const { sim, e } = bergDuel('oni', 0, 170, 0, 172.6);
    e.state = 'attack'; e.moveName = null; e.state = 'idle';
    run(sim, 2, (i) => (i === 0 ? press('attack') : idle()));
    run(sim, 20);
    assert(e.state === 'idle' || e.state === 'strafe' || e.state === 'approach', 'no flinch: ' + e.state);
    assert(e.stats.vitality < e.cfg.maxVitality, 'the hit landed (it never guards)');
    const { sim: s2, e: e2 } = bergDuel('oni', 0, 170, 0, 172.6);
    forceOn(s2, e2, 'smash');
    const ev = run(s2, 60, (i) => (i === 0 ? press('deflect') : holdDeflect()));
    assert(has(ev, 'block'), 'a late guard blocks: ' + [...new Set(ev.map((x) => x.type))]);
    assert(s2.player.stats.posture >= e2.cfg.moves.smash.postureDmg * config.combat.blockSelfPosture - 1, 'a block costs lots of posture: ' + s2.player.stats.posture.toFixed(1));
  });

  test('Oni phase 2: the ground slam sends a shockwave; on the ground it hits, a jump clears it', () => {
    const { sim, e } = bergDuel('oni', 0, 166, 0, 172);
    e.cfgName = 'oni2'; e.phase = 2;
    forceOn(sim, e, 'slam');
    const ev = run(sim, 120, (i) => (i === 0 ? press('deflect') : holdDeflect()));
    assert(has(ev, 'slam') && ev.some((x) => x.type === 'playerHit' && x.perilous === 'wave'), 'guard does not stop the wave: ' + [...new Set(ev.map((x) => x.type))]);
    // jump as the ring arrives
    const { sim: s2, e: e2 } = bergDuel('oni', 0, 166, 0, 172);
    e2.cfgName = 'oni2'; e2.phase = 2;
    forceOn(s2, e2, 'slam');
    const W = e2.cfg.moves.slam.wave, d = 6 - W.offset;
    const arrive = e2.cfg.moves.slam.startup + Math.round((d / W.speed) * 60);
    const ev2 = run(s2, 140, (i) => (i === arrive - 10 ? press('jump') : idle()));
    assert(has(ev2, 'waveCleared') && !has(ev2, 'playerHit'), 'jumped the wave: ' + [...new Set(ev2.map((x) => x.type))]);
  });

  test('Oni: entering the courtyard closes the gate and wakes it; beaten, it stays gone', () => {
    const sim = createSim({ mode: 'berg', bossAI: false });
    for (const q of sim.enemies) if (q.kind !== 'oni') { q.state = 'dead'; q.perceptive = false; }
    place(sim.player, 0, 158);
    const ev = run(sim, 90, () => makeInput({ moveY: 1, camYaw: 0 }));
    assert(has(ev, 'bossStart') && sim.world.doorSealed && sim.boss.awareness === 'alerted', 'boss start');
    const O = sim.boss;
    O.deathblows = O.cfg.deathblowsToKill - 1; O.state = 'broken'; O.t = 0;
    place(sim.player, O.pos.x, O.pos.z - 2.2); sim.player.yaw = 0;
    const ev2 = run(sim, 200, (i) => (i === 0 ? press('attack') : idle()));
    const k = ev2.find((x) => x.type === 'enemyKilled');
    assert(k && k.rank === 'boss' && k.key === 'berg:7' && O.state === 'dead' && !has(ev2, 'trialPassed'), 'oni killed: ' + [...new Set(ev2.map((x) => x.type))]);
    const again = createSim({ mode: 'berg', progress: { defeated: ['berg:7', 'berg:5'] } });
    assert(again.boss.state === 'dead' && again.enemies[5].state === 'dead', 'beaten stay gone');
    const sh = createSim({ mode: 'berg', spawnAt: 'tempel' });
    assert(Math.hypot(sh.player.pos.x - 2.2, sh.player.pos.z - 151.8) < 0.1, 'respawn at the temple shrine');
  });

  test('mountain: replays stay deterministic with shinobi stars and shockwaves', () => {
    const replay = () => {
      const { sim, e } = bergDuel('oni', 0, 166, 0, 172, { bossAI: true });
      e.cfgName = 'oni2'; e.phase = 2;
      for (let i = 0; i < 600; i++) stepSim(sim, makeInput({ moveX: Math.sin(i / 40), pressed: { jump: i % 97 === 0, deflect: i % 31 === 0 } }));
      return api.hashSim(sim);
    };
    assert(replay() === replay(), 'replays diverged');
  });

  return list;
}
