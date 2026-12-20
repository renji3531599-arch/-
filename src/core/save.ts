// ---------------------------------------------------------------
// save — persistence, settings, offline earnings
// ---------------------------------------------------------------
export interface Settings {
  bgm: number; // 0..1
  se: number; // 0..1
  hapt: boolean;
  quality: 0 | 1; // 0 low, 1 high
}
export interface Stats {
  runs: number;
  clears: number;
  fails: number;
  bestChain: number;
  maxPower: number;
  totalShards: number;
  gates: number;
  prestiges: number;
}
export interface SaveData {
  v: number;
  shards: number;
  prisms: number;
  stage: number; // current depth
  best: number; // deepest ever
  upgrades: number[]; // 8 entries
  achv: number; // bitmask
  stats: Stats;
  settings: Settings;
  tut: number; // tutorial stage 0..3
  last: number; // last seen ms
  pending: number; // offline shards waiting
  birth: number;
}

export const SAVE_KEY = 'massrush.save.v1';
export const UPGRADE_COUNT = 8;

export function defaultSave(): SaveData {
  return {
    v: 1,
    shards: 0,
    prisms: 0,
    stage: 1,
    best: 1,
    upgrades: new Array(UPGRADE_COUNT).fill(0),
    achv: 0,
    stats: { runs: 0, clears: 0, fails: 0, bestChain: 0, maxPower: 0, totalShards: 0, gates: 0, prestiges: 0 },
    settings: { bgm: 0.8, se: 0.9, hapt: true, quality: 1 },
    tut: 0,
    last: Date.now(),
    pending: 0,
    birth: Date.now(),
  };
}

let cache: SaveData | null = null;

export function loadSave(): SaveData {
  if (cache) return cache;
  let d: SaveData | null = null;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) d = JSON.parse(raw) as SaveData;
  } catch {
    /* corrupted / unavailable storage — start fresh */
  }
  if (!d || typeof d !== 'object' || d.v !== 1) d = defaultSave();
  // repair missing fields (forward migrations)
  const def = defaultSave();
  d.upgrades = Array.isArray(d.upgrades) ? d.upgrades.slice(0, UPGRADE_COUNT) : def.upgrades;
  while (d.upgrades.length < UPGRADE_COUNT) d.upgrades.push(0);
  d.stats = { ...def.stats, ...(d.stats || {}) };
  d.settings = { ...def.settings, ...(d.settings || {}) };
  d.achv = d.achv | 0;
  d.pending = d.pending || 0;
  d.tut = d.tut || 0;
  d.last = d.last || Date.now();
  cache = d;
  return d;
}

export function saveNow(): void {
  if (!cache) return;
  cache.last = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(cache));
  } catch {
    /* storage full / private mode — keep playing in memory */
  }
}

export function resetSave(): SaveData {
  cache = defaultSave();
  saveNow();
  return cache;
}

/** call when the app becomes visible again — compute away-time earnings */
export function accrueOffline(ratePerHour: number, capHours = 8): number {
  const d = loadSave();
  const now = Date.now();
  const awayH = Math.min(capHours, Math.max(0, (now - d.last) / 3_600_000));
  if (awayH < 0.05) return 0; // under 3 minutes: nothing
  const gain = Math.floor(ratePerHour * awayH);
  if (gain > 0) {
    d.pending += gain;
    d.stats.totalShards += gain;
  }
  d.last = now;
  saveNow();
  return gain;
}

export function consumePending(): number {
  const d = loadSave();
  const p = d.pending;
  d.pending = 0;
  saveNow();
  return p;
}
