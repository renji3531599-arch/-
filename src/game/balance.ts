// ---------------------------------------------------------------
// balance — every number that shapes the economy lives here
// ---------------------------------------------------------------
import { clamp } from '../core/util';

export interface UpgradeDef {
  name: string;
  desc: string;
  base: number;
  grow: number;
  max: number;
  icon: string; // svg path markup
}

// prettier-ignore
export const UPGRADES: UpgradeDef[] = [
  { name: '初速起動',   desc: 'スタート時の力を増幅する',         base: 20,  grow: 1.62, max: 12, icon: 'M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z' },
  { name: 'ゲート最適化', desc: '良い選択肢の出現と倍率を強化',     base: 35,  grow: 1.66, max: 12, icon: 'M4 4h7v16H4zM13 4h7v16h-7zM8.5 12h7' },
  { name: '残骸濃縮',   desc: '獲得する残骸を増やす',           base: 30,  grow: 1.6,  max: 12, icon: 'M12 2 3 8.5 12 22l9-13.5L12 2ZM12 6.5 16.5 12 12 18 7.5 12 12 6.5Z' },
  { name: '磁界展開',   desc: '残骸を引き寄せる範囲を広げる',      base: 25,  grow: 1.58, max: 10, icon: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 1-5 5M12 11a1.5 1.5 0 1 0 1.5 1.5' },
  { name: '連鎖維持',   desc: '連鎖が切れるまでの猶予と効果を延長',  base: 45,  grow: 1.68, max: 10, icon: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71' },
  { name: '衝撃吸収',   desc: '障害物で失う力を軽減',            base: 40,  grow: 1.64, max: 10, icon: 'M12 2 4 5.5v6c0 5 3.4 8.9 8 10.5 4.6-1.6 8-5.5 8-10.5v-6L12 2Z' },
  { name: '超加速',     desc: '速度と行動数を増やし蓄積を早める',    base: 60,  grow: 1.7,  max: 10, icon: 'M3 12h9M6 7h9M6 17h9M15 5l6 7-6 7' },
  { name: '破砕特化',   desc: '壁への与ダメージを増幅',           base: 50,  grow: 1.66, max: 10, icon: 'm14 4 6 6-8 8-6-6 8-8ZM4 20l4-1M9 21l1-4M3 15l4 1' },
];

export const upgradeCost = (i: number, lv: number): number =>
  Math.floor(UPGRADES[i].base * Math.pow(UPGRADES[i].grow, lv));

// ---- individual effects ----
export const startPower = (lv: number) => 10 + 16 * lv;
export const luckTier = (lv: number) => ({
  x4: 0.012 + 0.0075 * lv, // elite gate chance (max ~10%)
  x3: 0.09 + 0.021 * lv, //   triple chance  (max ~34%)
  badFloor: clamp(0.55 + 0.025 * lv, 0.55, 0.78), // worst negative mult gets kinder
});
export const shardMult = (lv: number) => 1 + 0.13 * lv;
export const magnetRadius = (lv: number) => 2.3 + 0.62 * lv;
export const chainWindow = (lv: number) => 2.3 + 0.3 * lv;
export const chainPer = (lv: number) => 0.022 + 0.0022 * lv; // bonus per chain step
export const chainCap = (lv: number) => 0.9 + 0.1 * lv; //     max bonus (×1.9 … ×2.9)
export const dmgTaken = (lv: number) => clamp(0.18 - 0.011 * lv, 0.06, 0.18);
export const rowCount = (stage: number, rushLv: number) =>
  Math.min(34, 12 + Math.floor(stage * 1.2) + Math.floor(rushLv / 2));
export const runSpeed = (stage: number, rushLv: number) => 14.5 * (1 + 0.03 * (stage - 1)) * (1 + 0.05 * rushLv);
export const wallBreak = (lv: number) => 1 + 0.11 * lv;

// ---- wall / stage ----
export function wallHP(stage: number): number {
  const boss = stage % 5 === 0 ? 1.42 : 1;
  return Math.floor(5400 * Math.pow(2.05, stage - 1) * boss);
}
export const isBossStage = (stage: number) => stage % 5 === 0;

export function shardReward(dealt: number, leftover: number, stage: number, mult: number): number {
  const clear = 16 * Math.pow(1.14, stage - 1);
  const conv = Math.sqrt(Math.max(0, leftover)) * 2.1;
  const dmg = Math.sqrt(Math.max(0, dealt)) * 0.9;
  return Math.max(1, Math.floor((clear + conv + dmg) * mult * (1 + 0.2 * Math.min(stage, 40))));
}
export function failReward(power: number, stage: number, mult: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(1, power)) * 0.5 * mult * (1 + 0.15 * Math.min(stage, 40))));
}

// ---- prestige ----
export const prismGain = (best: number) => {
  if (best < PRESTIGE_AT) return 0;
  const p = Math.max(0, best - 9);
  return Math.max(1, Math.floor(Math.pow(p / 6, 1.15)));
};
export const prismPowerMult = (p: number) => 1 + 0.15 * p;
export const PRESTIGE_AT = 10; // earliest stage that offers 昇華

// ---- achievements ----
export interface AchvDef {
  name: string;
  note: string;
  test: (s: import('../core/save').SaveData) => boolean;
}
export const ACHV_BONUS = 0.03;
// prettier-ignore
export const ACHIEVEMENTS: AchvDef[] = [
  { name: '最初の突破',   note: '深度1の壁を破る',           test: (s) => s.stats.clears >= 1 },
  { name: '深戦者',      note: '深度10に到達',             test: (s) => s.best >= 10 },
  { name: '深淵へ',      note: '深度25に到達',             test: (s) => s.best >= 25 },
  { name: '限界超越',     note: '深度50に到達',             test: (s) => s.best >= 50 },
  { name: '連鎖見習い',   note: '連鎖10を記録',             test: (s) => s.stats.bestChain >= 10 },
  { name: '連鎖の支配者',  note: '連鎖30を記録',             test: (s) => s.stats.bestChain >= 30 },
  { name: '百万の力',     note: '力1,000,000に到達',         test: (s) => s.stats.maxPower >= 1e6 },
  { name: '十億の力',     note: '力10⁹に到達',             test: (s) => s.stats.maxPower >= 1e9 },
  { name: '兆の力',      note: '力10¹²に到達',             test: (s) => s.stats.maxPower >= 1e12 },
  { name: '強化の手',     note: 'すべての強化をLv5に',        test: (s) => s.upgrades.every((u) => u >= 5) },
  { name: '初回昇華',     note: '昇華を1回実行',             test: (s) => s.stats.prestiges >= 1 },
  { name: '反復昇華',     note: '昇華を5回実行',             test: (s) => s.stats.prestiges >= 5 },
  { name: '残骸収集家',   note: '残骸を10万総獲得',           test: (s) => s.stats.totalShards >= 100_000 },
  { name: '全強化完了',   note: 'すべての強化を最大に',        test: (s) => s.upgrades.every((u, i) => u >= UPGRADES[i].max) },
];
export const achvCount = (mask: number) => {
  let c = 0;
  for (let i = 0; i < ACHIEVEMENTS.length; i++) if (mask & (1 << i)) c++;
  return c;
};
export const achvMult = (mask: number) => 1 + ACHV_BONUS * achvCount(mask);

// ---- offline ----
export const offlineRate = (best: number, prisms: number) =>
  Math.floor(4 * Math.pow(1.34, Math.max(0, best - 1)) * prismPowerMult(prisms));
