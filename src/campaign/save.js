// Campaign save in localStorage. Versioned: migrate() lifts any older save to the current shape, so a
// new build never breaks an old save (unknown fields are kept, missing ones get defaults).
//   area / shrine : where "Fortsetzen" and death take you (the shrine you last rested at)
//   defeated      : enemy keys of beaten bosses and mini-bosses ('dojo:3' = Shirane Aoi)
//   points        : unspent points; arts: which combat arts are learned
export const SAVE_KEY = 'dojo-save';
export const SAVE_VERSION = 1;

export function newSave() {
  return { version: SAVE_VERSION, area: 'dojo', shrine: null, defeated: [], points: 0, arts: { whirl: false, cleave: false }, trialDone: false, savedAt: 0 };
}

export function migrate(s) {
  if (!s || typeof s !== 'object') return null;
  const out = { ...newSave(), ...s };
  out.arts = { ...newSave().arts, ...(s.arts || {}) };
  out.defeated = Array.isArray(s.defeated) ? s.defeated.slice() : [];
  // version 0 (none written yet) -> 1: nothing to convert; future versions add steps here
  out.version = SAVE_VERSION;
  return out;
}

export function loadSave(storage = globalThis.localStorage) {
  try { return migrate(JSON.parse(storage.getItem(SAVE_KEY) || 'null')); } catch { return null; }
}
export function writeSave(save, storage = globalThis.localStorage) {
  save.savedAt = Date.now();
  try { storage.setItem(SAVE_KEY, JSON.stringify(save)); return true; } catch { return false; }
}
export function clearSave(storage = globalThis.localStorage) { try { storage.removeItem(SAVE_KEY); } catch { /* ignore */ } }

// Points and arts (pure, so the tests can use them).
export const ART_INFO = {
  whirl: { name: 'Wirbelschnitt', keys: 'Blocken + Werfen', text: 'Eine volle Drehung mit flacher Klinge: trifft alle Gegner rundherum.' },
  cleave: { name: 'Doppelhieb', keys: 'Blocken + Angriff', text: 'Zwei schwere Hiebe von oben, die auch durch die Deckung viel Haltung kosten.' },
};
export function artCost(config, name) { return name === 'whirl' ? config.progress.whirlCost : config.progress.cleaveCost; }
export function canLearn(config, save, name) { return !save.arts[name] && save.points >= artCost(config, name); }
export function learn(config, save, name) {
  if (!canLearn(config, save, name)) return false;
  save.points -= artCost(config, name);
  save.arts[name] = true;
  return true;
}
// A boss or mini-boss beaten: remember it (once) and award its points. Returns the points gained.
export function recordDefeat(config, save, key, rank) {
  if (!key || save.defeated.includes(key)) return 0;
  save.defeated.push(key);
  const pts = rank === 'boss' ? config.progress.bossPoints : rank === 'miniboss' ? config.progress.minibossPoints : 0;
  save.points += pts;
  if (rank === 'boss' && key === 'dojo:4') save.trialDone = true;
  return pts;
}
