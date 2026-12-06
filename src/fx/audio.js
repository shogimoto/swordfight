// Web Audio synthesised sound. No samples: every sound is built from oscillators + noise.
let ctx = null, master = null, verb = null;

function noiseBuffer(sec = 1) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
let noise = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  // small hall reverb from a generated impulse
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 1.6;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  verb.buffer = ir;
  const vg = ctx.createGain(); vg.gain.value = 0.25;
  verb.connect(vg); vg.connect(master);
  noise = noiseBuffer(1);
}

function out(g) { g.connect(master); g.connect(verb); }

function partials(freqs, decay, gain, when = 0) {
  const t0 = ctx.currentTime + when;
  for (const [f, amp, dk] of freqs) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain * amp, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay * (dk || 1));
    o.connect(g); out(g);
    o.start(t0); o.stop(t0 + decay * (dk || 1) + 0.05);
  }
}

function burst({ dur = 0.1, gain = 0.5, type = 'bandpass', freq = 2000, q = 1, sweepTo = null, when = 0 }) {
  const t0 = ctx.currentTime + when;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); out(g);
  s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.02);
}

function tone(f0, f1, dur, gain, type = 'sine', when = 0) {
  const t0 = ctx.currentTime + when;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); out(g); o.start(t0); o.stop(t0 + dur + 0.02);
}

export const sfx = {
  // Bright, long, ringing — the sound you want to hear.
  perfect() {
    if (!ctx) return;
    partials([[1480, 1, 1], [2380, 0.7, 0.8], [3710, 0.5, 0.6], [5230, 0.35, 0.45], [7020, 0.2, 0.3]], 1.1, 0.28);
    burst({ dur: 0.05, gain: 0.8, type: 'highpass', freq: 3000 });
  },
  // Duller, shorter, lower.
  block() {
    if (!ctx) return;
    partials([[620, 1, 1], [1150, 0.6, 0.7], [1730, 0.3, 0.5]], 0.28, 0.25);
    burst({ dur: 0.08, gain: 0.6, type: 'bandpass', freq: 900, q: 0.8 });
  },
  swing(heavy = false) {
    if (!ctx) return;
    burst({ dur: heavy ? 0.22 : 0.14, gain: heavy ? 0.35 : 0.22, type: 'bandpass', freq: 500, q: 1.5, sweepTo: 2400 });
  },
  hit() {
    if (!ctx) return;
    burst({ dur: 0.18, gain: 0.9, type: 'lowpass', freq: 900 });
    tone(140, 60, 0.18, 0.5, 'triangle');
  },
  perilous() {
    if (!ctx) return;
    tone(98, 92, 1.0, 0.35, 'sine');
    tone(196, 190, 0.8, 0.2, 'triangle');
    partials([[880, 0.6, 1], [1320, 0.4, 0.8]], 0.5, 0.12);
  },
  postureBreak() {
    if (!ctx) return;
    burst({ dur: 0.35, gain: 0.9, type: 'lowpass', freq: 400 });
    partials([[330, 1, 1], [495, 0.6, 1], [742, 0.4, 0.8]], 1.2, 0.2);
  },
  deathblow() {
    if (!ctx) return;
    tone(90, 40, 0.6, 0.9, 'sine');
    burst({ dur: 0.4, gain: 0.8, type: 'lowpass', freq: 600, when: 0.0 });
    burst({ dur: 0.25, gain: 0.6, type: 'bandpass', freq: 1200, when: 0.25 });
  },
  mikiri() {
    if (!ctx) return;
    tone(160, 70, 0.3, 0.8, 'triangle');
    partials([[990, 0.7, 1], [1560, 0.5, 0.8]], 0.6, 0.18);
  },
  kick() { if (!ctx) return; tone(180, 60, 0.15, 0.8, 'triangle'); burst({ dur: 0.1, gain: 0.5, type: 'lowpass', freq: 800 }); },
  step() { if (!ctx) return; burst({ dur: 0.12, gain: 0.25, type: 'bandpass', freq: 300, q: 0.7 }); },
  lock() { if (!ctx) return; tone(1200, 1500, 0.06, 0.08, 'sine'); },
  death() { if (!ctx) return; tone(220, 55, 1.6, 0.4, 'sawtooth'); },
  suspicious() { if (!ctx) return; tone(660, 880, 0.18, 0.12, 'sine'); },
  alerted() { if (!ctx) return; tone(520, 1040, 0.08, 0.25, 'square'); tone(1040, 1040, 0.25, 0.12, 'triangle', 0.08); burst({ dur: 0.1, gain: 0.3, type: 'highpass', freq: 2000 }); },
  checkpoint() { if (!ctx) return; partials([[523, 1, 1], [784, 0.7, 1], [1046, 0.5, 0.8]], 2.2, 0.12); partials([[659, 0.8, 1]], 1.8, 0.1, 0.25); },
  grab() { if (!ctx) return; burst({ dur: 0.3, gain: 0.8, type: 'lowpass', freq: 500 }); tone(120, 50, 0.5, 0.7, 'triangle', 0.55); burst({ dur: 0.3, gain: 0.7, type: 'lowpass', freq: 700, when: 0.6 }); },
  paper() { if (!ctx) return; burst({ dur: 0.25, gain: 0.5, type: 'highpass', freq: 2500, q: 0.5 }); burst({ dur: 0.15, gain: 0.3, type: 'bandpass', freq: 1200, when: 0.05 }); },
  wallBreak() {
    if (!ctx) return;
    tone(70, 30, 1.2, 1.0, 'sine');
    burst({ dur: 0.9, gain: 1.0, type: 'lowpass', freq: 900 });
    for (let i = 0; i < 8; i++) burst({ dur: 0.12, gain: 0.5, type: 'bandpass', freq: 600 + Math.random() * 1500, when: 0.1 + i * 0.09 + Math.random() * 0.05 });
  },
  // Quiet night ambience: filtered wind + cricket chirps. Starts once.
  ambience() {
    if (!ctx || ambient) return;
    ambient = true;
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const g = ctx.createGain(); g.gain.value = 0.05;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lg = ctx.createGain(); lg.gain.value = 0.03;
    lfo.connect(lg); lg.connect(g.gain); lfo.start();
    s.connect(f); f.connect(g); g.connect(master); s.start();
    const chirp = () => {
      if (!ctx) return;
      const t0 = ctx.currentTime;
      for (let i = 0; i < 3; i++) partials([[4200 + Math.random() * 300, 1, 1]], 0.04, 0.015, i * 0.07);
      setTimeout(chirp, 900 + Math.random() * 2600);
      return t0;
    };
    setTimeout(chirp, 1500);
  },
};

// Phase-2 taiko pulse: low drum hits on a loose 8-beat pattern.
let ambient = false;
let drumTimer = 0;
export const music = {
  start() {
    if (!ctx || drumTimer) return;
    const pattern = [1, 0, 0.5, 0, 1, 0, 0.6, 0.4];
    let i = 0;
    drumTimer = setInterval(() => {
      const v = pattern[i++ % pattern.length];
      if (!v) return;
      tone(85, 48, 0.5, 0.5 * v, 'sine');
      burst({ dur: 0.08, gain: 0.25 * v, type: 'lowpass', freq: 300 });
    }, 300);
  },
  stop() { if (drumTimer) { clearInterval(drumTimer); drumTimer = 0; } },
};
