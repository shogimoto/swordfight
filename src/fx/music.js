// Procedural score (Web Audio, no samples). Original material in a Japanese idiom: the in scale
// (miyako-bushi: D Eb G A Bb), a breathy shakuhachi-like flute, plucked koto-like strings, taiko-like
// drums and a low drone. Five moods, each its own layer, crossfaded by setMood():
//   title   – lone flute over a drone (intro / menu)
//   explore – sparse koto patterns, distant flute, night calm
//   tension – drone, heartbeat drum, tremolo koto (a guard has spotted you)
//   boss    – driving taiko, koto ostinato, flute melody
//   boss2   – faster and higher, extra drums (phase 2)
// A look-ahead scheduler (every 60 ms, 0.25 s ahead) places notes on the audio clock, so tempo stays
// steady even when frames stutter. Only moods that are audible are scheduled.
import { config } from '../config.js';
import { audioGraph } from './audio.js';

const SCALE = [0, 1, 5, 7, 8]; // in scale, semitones above the root
const ROOT = 62; // D4 (MIDI)
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const deg = (d, oct = 0) => ROOT + 12 * (oct + Math.floor(d / 5)) + SCALE[((d % 5) + 5) % 5];

const MOODS = {
  title: { bpm: 54 },
  explore: { bpm: 66 },
  tension: { bpm: 92 },
  boss: { bpm: 118 },
  boss2: { bpm: 132 },
};

export function createMusic() {
  let A = null;           // { ctx, bus, verb, noise }
  const layers = {};      // mood -> { gain, target, beat, nextTime, phrase }
  let mood = 'none', timer = 0;

  audioGraph((g) => {
    A = g;
    for (const name of Object.keys(MOODS)) {
      const gain = A.ctx.createGain(); gain.gain.value = 0; gain.connect(A.bus); gain.connect(A.verb);
      layers[name] = { gain, target: 0, beat: 0, nextTime: 0, phrase: [], level: 0 };
    }
    timer = setInterval(schedule, 60);
    apply();
  });

  // ---- instruments -----------------------------------------------------------------------
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function flute(dest, t, midi, dur, vol = 0.22) {
    const { ctx } = A;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(hz(midi) * 0.985, t);
    o.frequency.exponentialRampToValueAtTime(hz(midi), t + 0.12); // bends up into the note
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2;
    const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(hz(midi) * 0.012, t + dur * 0.6);
    vib.connect(vg); vg.connect(o.frequency);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = hz(midi) * 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.18);
    g.gain.setValueAtTime(vol, t + Math.max(0.2, dur - 0.35)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g); g.connect(dest);
    // breath: band-passed noise riding the note
    const n = ctx.createBufferSource(); n.buffer = A.noise; n.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hz(midi) * 2; bp.Q.value = 2.5;
    const ng = ctx.createGain(); env(ng, t, 0.08, vol * 0.35, dur * 0.7);
    n.connect(bp); bp.connect(ng); ng.connect(dest);
    o.start(t); vib.start(t); n.start(t, Math.random() * 0.5);
    o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05); n.stop(t + dur + 0.05);
  }
  function koto(dest, t, midi, vol = 0.2, decay = 1.6) {
    const { ctx } = A;
    const f = hz(midi);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(f * 8, t); lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + decay * 0.6);
    const g = ctx.createGain(); env(g, t, 0.004, vol, decay);
    lp.connect(g); g.connect(dest);
    for (const [mult, type, amp] of [[1, 'sawtooth', 0.6], [2.005, 'triangle', 0.3], [3.01, 'sine', 0.12]]) {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f * mult * 1.012, t); o.frequency.exponentialRampToValueAtTime(f * mult, t + 0.05); // pluck settles
      const og = ctx.createGain(); og.gain.value = amp;
      o.connect(og); og.connect(lp); o.start(t); o.stop(t + decay + 0.1);
    }
  }
  function taiko(dest, t, vol = 0.6, low = true) {
    const { ctx } = A;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(low ? 95 : 170, t); o.frequency.exponentialRampToValueAtTime(low ? 48 : 90, t + 0.35);
    const g = ctx.createGain(); env(g, t, 0.003, vol, low ? 0.6 : 0.25);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.8);
    const n = ctx.createBufferSource(); n.buffer = A.noise;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = low ? 400 : 1200;
    const ng = ctx.createGain(); env(ng, t, 0.002, vol * 0.5, 0.09);
    n.connect(lp); lp.connect(ng); ng.connect(dest); n.start(t, Math.random() * 0.5); n.stop(t + 0.15);
  }
  function rim(dest, t, vol = 0.18) { // kane / wood click
    const { ctx } = A;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 1900;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 6;
    const g = ctx.createGain(); env(g, t, 0.001, vol, 0.06);
    o.connect(bp); bp.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.1);
  }
  function drone(dest, t, midi, dur, vol = 0.07) {
    const { ctx } = A;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.4);
    lp.connect(g); g.connect(dest);
    for (const det of [-6, 5, 1200]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(midi); o.detune.value = det;
      const og = ctx.createGain(); og.gain.value = det === 1200 ? 0.25 : 0.5;
      o.connect(og); og.connect(lp); o.start(t); o.stop(t + dur + 0.5);
    }
  }

  // ---- composition: each mood writes one beat at a time ---------------------------------
  const rnd = (a) => a[Math.floor(Math.random() * a.length)];
  function phrase(len, lo, hi) { // a stepwise melodic line in the scale, ending low
    const out = []; let d = lo + Math.floor(Math.random() * (hi - lo));
    for (let i = 0; i < len; i++) { out.push(d); d = Math.max(lo, Math.min(hi, d + rnd([-2, -1, -1, 1, 1, 2, 0]))); }
    out[out.length - 1] = lo + Math.floor((hi - lo) / 3);
    return out;
  }
  const writers = {
    title(L, t, b, spb) {
      if (b % 16 === 0) drone(L.gain, t, deg(0, -2), spb * 16, 0.05);
      if (b % 8 === 0 && Math.random() < 0.8) { const p = phrase(3, 3, 9); p.forEach((d, i) => flute(L.gain, t + i * spb * 1.5, deg(d), spb * (i === 2 ? 3 : 1.6), 0.18)); }
      if (b % 4 === 2 && Math.random() < 0.4) koto(L.gain, t, deg(rnd([0, 2, 3]), -1), 0.1, 2.4);
    },
    explore(L, t, b, spb) {
      const bar = Math.floor(b / 4);
      const pat = [[0, 2, 4, 3], [0, 3, 2, 1], [1, 3, 5, 4], [0, 2, 3, 2]][bar % 4];
      if (Math.random() < 0.75) koto(L.gain, t, deg(pat[b % 4], -1), 0.14, 1.8);
      if (b % 2 === 1 && Math.random() < 0.3) koto(L.gain, t + spb / 2, deg(pat[(b + 1) % 4] + 5, -1), 0.07, 1.2);
      if (b % 32 === 8 && Math.random() < 0.7) { const p = phrase(4, 4, 10); p.forEach((d, i) => flute(L.gain, t + i * spb * 1.25, deg(d), spb * 1.4, 0.12)); }
      if (b % 16 === 0) drone(L.gain, t, deg(0, -2), spb * 16, 0.035);
    },
    tension(L, t, b, spb) {
      if (b % 8 === 0) drone(L.gain, t, deg(b % 16 ? 1 : 0, -2), spb * 8, 0.08);
      if (b % 2 === 0) { taiko(L.gain, t, 0.35); taiko(L.gain, t + spb * 0.28, 0.2); } // heartbeat
      for (let k = 0; k < 4; k++) if (Math.random() < 0.55) koto(L.gain, t + k * spb / 4, deg(rnd([0, 1, 0, 5])), 0.06, 0.35);
      if (b % 4 === 3) rim(L.gain, t + spb / 2, 0.08);
    },
    boss(L, t, b, spb, hard = false) {
      const drums = hard ? [1, 0, 0.6, 1, 0, 0.7, 1, 0.5] : [1, 0, 0.5, 0, 1, 0, 0.6, 0.4];
      const v = drums[b % 8];
      if (v) taiko(L.gain, t, 0.55 * v);
      if (hard) { taiko(L.gain, t + spb / 2, 0.22, false); if (b % 2) rim(L.gain, t + spb * 0.75, 0.1); }
      else if (b % 2 === 1) taiko(L.gain, t + spb / 2, 0.18, false);
      // koto ostinato: root - root - b2 - 5 (darker in phase 2)
      const ost = hard ? [0, 1, 0, 3, 0, 1, 4, 3] : [0, 0, 1, 3, 0, 0, 2, 1];
      koto(L.gain, t, deg(ost[b % 8], -1), 0.16, 0.5);
      koto(L.gain, t + spb / 2, deg(ost[(b + 3) % 8], -1), 0.09, 0.35);
      if (b % 16 === 0) drone(L.gain, t, deg(0, -2), spb * 16, hard ? 0.08 : 0.06);
      // flute melody every 8 beats
      if (b % 8 === 0) { L.phrase = phrase(6, hard ? 6 : 4, hard ? 12 : 10); }
      const i = b % 8;
      if (L.phrase && i < 6) flute(L.gain, t, deg(L.phrase[i]), spb * (i === 5 ? 2.5 : 0.95), hard ? 0.15 : 0.13);
    },
    boss2(L, t, b, spb) { writers.boss(L, t, b, spb, true); },
  };

  function schedule() {
    if (!A) return;
    const now = A.ctx.currentTime, ahead = now + 0.25;
    for (const [name, L] of Object.entries(layers)) {
      const audible = L.target > 0 || L.gain.gain.value > 0.002;
      if (!audible) { L.nextTime = 0; continue; }
      const spb = 60 / MOODS[name].bpm;
      if (L.nextTime < now) { L.nextTime = now + 0.05; L.beat = 0; } // (re)start on the next tick
      while (L.nextTime < ahead) {
        writers[name](L, L.nextTime, L.beat, spb);
        L.beat++; L.nextTime += spb;
      }
    }
  }

  function apply() {
    if (!A) return;
    const now = A.ctx.currentTime, tc = Math.max(0.05, config.audio.crossfadeSeconds) / 3;
    for (const [name, L] of Object.entries(layers)) {
      L.target = name === mood ? 1 : 0;
      L.gain.gain.cancelScheduledValues(now);
      L.gain.gain.setTargetAtTime(L.target, now, tc);
    }
  }

  return {
    get mood() { return mood; },
    // 'title' | 'explore' | 'tension' | 'boss' | 'boss2' | 'none'
    setMood(m) { if (m === mood) return; mood = m; apply(); },
    dispose() { clearInterval(timer); },
  };
}
