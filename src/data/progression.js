import { UPGRADES, CONSTELLATION, ACHIEVEMENTS, DEPTHS, GATE_TYPES } from './config.js';

export function upgradeDef(id) { return UPGRADES.find((u) => u.id === id); }
export function constDef(id) { return CONSTELLATION.find((c) => c.id === id); }

export function upgradeCost(u, level) {
  return Math.round(u.base * Math.pow(u.growth, level));
}
export function constCost(c, rank) {
  return Math.round(c.base * Math.pow(c.growth, rank));
}

export function derived(save) {
  const u = save.upgrades;
  const c = save.constellation;
  const startLog = Math.log10(12) + u.start * Math.log10(1.4) + c.origin * 1;
  const gateBonus = (1 + u.gate * 0.07) * (1 + c.grace * 0.08);
  const dustMult = (1 + u.dust * 0.18) * (1 + c.vessel * 0.3);
  const luck = Math.min(0.45, u.luck * 0.015);
  const curseReduce = Math.min(0.3, u.luck * 0.01);
  const speedScale = 1 - Math.min(0.15, u.focus * 0.01);
  const shields = Math.floor(u.ward / 4) + c.ward;
  return { startLog, gateBonus, dustMult, luck, curseReduce, speedScale, shields };
}

export function maxUnlockedDepth(save) {
  let max = 1;
  for (const d of DEPTHS) {
    if (save.stats.bestLog >= d.unlockLog) max = Math.max(max, d.id);
  }
  max = Math.max(max, Math.min(DEPTHS.length, save.constellation.key + 1));
  return max;
}

export function depthUnlocked(save, id) {
  return id <= maxUnlockedDepth(save);
}

export function rewardForRun({ peakLog, gates, fever, zenith, depthId, runDust, grade }) {
  const depth = DEPTHS.find((d) => d.id === depthId) || DEPTHS[0];
  const log = Math.max(0, peakLog);
  const base = 14 + Math.pow(log, 2.25) * 2.4;
  const gradeMult = { S: 1.35, A: 1.15, B: 1, C: 0.82 }[grade] || 1;
  const total = (base + runDust) * depth.reward * gradeMult;
  return Math.max(1, Math.round(total));
}

export function crownGain(save) {
  if (save.stats.bestLog < 17) return 0;
  const byPeak = Math.floor((save.stats.bestLog - 17) / 2.5);
  const byDepth = (save.stats.bestDepth - 1) * 2;
  return Math.max(1, byPeak + byDepth);
}

export function canPrestige(save) {
  return save.stats.bestLog >= 17;
}

export function doPrestige(save) {
  if (!canPrestige(save)) return 0;
  const gain = crownGain(save);
  save.crowns += gain;
  save.stardust = 0;
  for (const k of Object.keys(save.upgrades)) save.upgrades[k] = 0;
  save.stats.prestige += 1;
  return gain;
}

export function checkAchievements(save) {
  const got = [];
  const s = save.stats;
  for (const a of ACHIEVEMENTS) {
    if (save.achievements[a.id]) continue;
    let done = false;
    try { done = a.check(s); } catch (e) { done = false; }
    if (done) {
      save.achievements[a.id] = Date.now();
      save.stardust += a.reward;
      save.stats.totalDust += a.reward;
      got.push(a);
    }
  }
  return got;
}

export function dailyAmount(save) {
  const log = Math.max(0, save.stats.bestLog);
  return Math.round(120 + log * 55 + Math.max(0, save.stats.runs) * 6);
}

export function dailyReady(save) {
  return Date.now() - save.dailyAt >= 20 * 3600 * 1000;
}

export function claimDaily(save) {
  if (!dailyReady(save)) return 0;
  const amt = dailyAmount(save);
  save.dailyAt = Date.now();
  save.stardust += amt;
  save.stats.totalDust += amt;
  return amt;
}

export function offlineGain(save) {
  const elapsed = Date.now() - (save.lastSeen || Date.now());
  const hours = Math.min(8, elapsed / 3600000);
  if (hours < 0.33 || save.stats.runs < 1) return 0;
  const rate = Math.pow(Math.max(1, save.stats.bestLog), 1.45) * 1.5;
  return Math.max(1, Math.round(rate * hours));
}

export function gateStyleLabel(type) {
  return GATE_TYPES[type] || GATE_TYPES.mul;
}
