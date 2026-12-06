// Deterministic seeded RNG (mulberry32). The simulation must never call Math.random.
export function createRng(seed = 1) {
  let s = seed >>> 0;
  return {
    get state() { return s; },
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(a, b) { return a + (b - a) * this.next(); },
    int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); },
    weighted(entries) {
      // entries: [[value, weight], ...]
      let total = 0;
      for (const e of entries) total += Math.max(0, e[1]);
      if (total <= 0) return null;
      let r = this.next() * total;
      for (const e of entries) { r -= Math.max(0, e[1]); if (r < 0) return e[0]; }
      return entries[entries.length - 1][0];
    },
  };
}
