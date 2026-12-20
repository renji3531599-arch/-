const KEY = 'seiretsu.save.v1';
const VERSION = 1;

export function createDefault() {
  return {
    v: VERSION,
    stardust: 0,
    crowns: 0,
    upgrades: { gate: 0, dust: 0, start: 0, luck: 0, focus: 0, ward: 0 },
    constellation: { grace: 0, vessel: 0, origin: 0, ward: 0, key: 0 },
    stats: {
      runs: 0,
      bestLog: 0,
      bestDepth: 1,
      totalDust: 0,
      maxFever: 0,
      gatesTotal: 0,
      bestDistance: 0,
      prestige: 0,
    },
    achievements: {},
    currentDepth: 1,
    depthUnlocked: 1,
    lastSeen: Date.now(),
    dailyAt: 0,
    settings: {
      music: 0.72,
      sfx: 0.85,
      haptics: true,
      shake: true,
      quality: 'auto',
      reduceMotion: false,
    },
    seenTutorial: false,
  };
}

function num(v, d) {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

function sanitize(raw) {
  const base = createDefault();
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base, ...raw };
  s.v = VERSION;
  s.stardust = Math.max(0, num(raw.stardust, 0));
  s.crowns = Math.max(0, Math.floor(num(raw.crowns, 0)));
  s.upgrades = { ...base.upgrades };
  if (raw.upgrades) for (const k of Object.keys(base.upgrades)) s.upgrades[k] = Math.max(0, Math.floor(num(raw.upgrades[k], 0)));
  s.constellation = { ...base.constellation };
  if (raw.constellation) for (const k of Object.keys(base.constellation)) s.constellation[k] = Math.max(0, Math.floor(num(raw.constellation[k], 0)));
  s.stats = { ...base.stats };
  if (raw.stats) {
    for (const k of Object.keys(base.stats)) {
      if (k === 'bestLog') s.stats.bestLog = typeof raw.stats.bestLog === 'number' && isFinite(raw.stats.bestLog) ? raw.stats.bestLog : 0;
      else s.stats[k] = Math.max(0, num(raw.stats[k], base.stats[k]));
    }
  }
  s.achievements = raw.achievements && typeof raw.achievements === 'object' ? { ...raw.achievements } : {};
  s.settings = { ...base.settings, ...(raw.settings || {}) };
  s.settings.music = Math.min(1, Math.max(0, num(s.settings.music, 0.72)));
  s.settings.sfx = Math.min(1, Math.max(0, num(s.settings.sfx, 0.85)));
  s.settings.haptics = !!s.settings.haptics;
  s.settings.shake = !!s.settings.shake;
  s.settings.reduceMotion = !!s.settings.reduceMotion;
  s.currentDepth = Math.min(5, Math.max(1, Math.floor(num(raw.currentDepth, 1))));
  s.depthUnlocked = Math.min(5, Math.max(1, Math.floor(num(raw.depthUnlocked, 1))));
  s.lastSeen = num(raw.lastSeen, Date.now());
  s.dailyAt = num(raw.dailyAt, 0);
  s.seenTutorial = !!raw.seenTutorial;
  return s;
}

export function loadSave() {
  try {
    const txt = localStorage.getItem(KEY);
    if (!txt) return createDefault();
    return sanitize(JSON.parse(txt));
  } catch (e) {
    console.warn('[save] load failed', e);
    return createDefault();
  }
}

let writeTimer = 0;
let pending = null;

export function writeSave(save, immediate = false) {
  pending = save;
  save.lastSeen = Date.now();
  if (immediate) {
    clearTimeout(writeTimer);
    writeTimer = 0;
    flush();
    return;
  }
  if (writeTimer) return;
  writeTimer = setTimeout(() => { writeTimer = 0; flush(); }, 400);
}

function flush() {
  if (!pending) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(pending));
  } catch (e) {
    console.warn('[save] write failed', e);
  }
  pending = null;
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch (e) {}
  pending = null;
}

export function exportSave(save) {
  try { return btoa(unescape(encodeURIComponent(JSON.stringify(save)))); } catch (e) { return ''; }
}

export function importSave(text) {
  try {
    const raw = JSON.parse(decodeURIComponent(escape(atob(text.trim()))));
    return sanitize(raw);
  } catch (e) { return null; }
}
