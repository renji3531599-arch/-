/**
 * ============================================================
 *  Progress — 永続データ / 強化 / 進化 / 転生
 * ============================================================
 */
import { Big, fmt } from '../core/num.ts';

export interface TierDef {
  name: string;
  color: string;
  dark: string;
  glow: string;
  eye: string;
  desc: string;
}

export const TIERS: TierDef[] = [
  { name: 'スライム', color: '#5ffbf1', dark: '#0b5f6b', glow: '#7dfcff', eye: '#04232b', desc: 'ぷるぷるの初期兵' },
  { name: 'クリスタル', color: '#b18cff', dark: '#4a2a8c', glow: '#d8b9ff', eye: '#1b0b3a', desc: '硬質な輝きを持つ精鋭' },
  { name: 'フレイム', color: '#ff9f45', dark: '#8a2f0b', glow: '#ffd08a', eye: '#2b0a02', desc: '燃え盛る突撃体' },
  { name: 'サイバー', color: '#ff59d6', dark: '#7a0b56', glow: '#ff9de9', eye: '#2b001e', desc: '電脳ネオンの機械兵' },
  { name: 'ゴッド', color: '#ffe066', dark: '#8a6a00', glow: '#fff7b0', eye: '#2b1f00', desc: '神域に至った究極体' },
];

export interface UpgradeDef {
  id: string;
  name: string;
  desc: (lv: number) => string;
  icon: string;
  max: number;
  base: number;
  growth: number;
  unlock: number;
  accent: string;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'start',
    name: '初期兵力',
    desc: (lv) => `開始時の人数 +${8 * (lv + 1)}`,
    icon: 'users',
    max: 60,
    base: 20,
    growth: 1.42,
    unlock: 0,
    accent: '#7dfcff',
  },
  {
    id: 'power',
    name: '増幅装置',
    desc: (lv) => `全ゲート効果 +${(8 * (lv + 1)).toFixed(0)}%`,
    icon: 'bolt',
    max: 80,
    base: 32,
    growth: 1.46,
    unlock: 0,
    accent: '#ffd76b',
  },
  {
    id: 'wealth',
    name: '回収ドローン',
    desc: (lv) => `コイン獲得 +${(12 * (lv + 1)).toFixed(0)}%`,
    icon: 'coin',
    max: 60,
    base: 26,
    growth: 1.4,
    unlock: 1,
    accent: '#ffb347',
  },
  {
    id: 'crit',
    name: '会心チップ',
    desc: (lv) => `会心率 +${(2.5 * (lv + 1)).toFixed(1)}%（×2.5）`,
    icon: 'star',
    max: 32,
    base: 48,
    growth: 1.5,
    unlock: 2,
    accent: '#fff36b',
  },
  {
    id: 'luck',
    name: '幸運のダイス',
    desc: (lv) => `良ゲート出現率 と 金ゲート+${(1.2 * (lv + 1)).toFixed(1)}%`,
    icon: 'clover',
    max: 30,
    base: 56,
    growth: 1.5,
    unlock: 3,
    accent: '#6bff9e',
  },
  {
    id: 'magnet',
    name: '磁力コア',
    desc: (lv) => `コイン吸引範囲 +${(0.25 * (lv + 1)).toFixed(2)}`,
    icon: 'magnet',
    max: 16,
    base: 60,
    growth: 1.55,
    unlock: 3,
    accent: '#8ab4ff',
  },
  {
    id: 'speed',
    name: '加速装置',
    desc: (lv) => `周回速度 +${(2.4 * (lv + 1)).toFixed(1)}%`,
    icon: 'wind',
    max: 20,
    base: 64,
    growth: 1.52,
    unlock: 4,
    accent: '#7dfcff',
  },
  {
    id: 'comeback',
    name: '逆転の誓い',
    desc: (lv) => `人数3桁以下のとき +${(6 * (lv + 1)).toFixed(0)}%`,
    icon: 'heart',
    max: 24,
    base: 72,
    growth: 1.54,
    unlock: 5,
    accent: '#ff7b9c',
  },
];

interface SaveData {
  v: number;
  coins: number;
  totalCoins: number;
  bestStage: number;
  bestCountLog: number;
  stage: number;
  upgrades: Record<string, number>;
  unitLevel: number;
  stardust: number;
  rebirths: number;
  muted: boolean;
  plays: number;
  totalGates: number;
  peakStage: number;
  tutorial: boolean;
  lastRunStage: number;
}

const KEY = 'inflation-rush-save-v1';

const DEFAULTS: SaveData = {
  v: 1,
  coins: 0,
  totalCoins: 0,
  bestStage: 0,
  bestCountLog: 0,
  stage: 1,
  upgrades: {},
  unitLevel: 1,
  stardust: 0,
  rebirths: 0,
  muted: false,
  plays: 0,
  totalGates: 0,
  peakStage: 0,
  tutorial: false,
  lastRunStage: 1,
};

export class Progress {
  data: SaveData;
  private listeners: (() => void)[] = [];

  constructor() {
    this.data = this.load();
  }

  private load(): SaveData {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return { ...DEFAULTS, upgrades: {} };
      const d = JSON.parse(raw) as Partial<SaveData>;
      return { ...DEFAULTS, ...d, upgrades: { ...(d.upgrades || {}) } };
    } catch {
      return { ...DEFAULTS, upgrades: {} };
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* ignore */
    }
  }

  onChange(fn: () => void) {
    this.listeners.push(fn);
  }
  private emit() {
    for (const l of this.listeners) l();
  }

  /* ---------------- 基本 ---------------- */

  get coins() {
    return this.data.coins;
  }
  get bestStage() {
    return this.data.bestStage;
  }
  get stage() {
    return this.data.stage;
  }
  get stardust() {
    return this.data.stardust;
  }
  get unitLevel() {
    return this.data.unitLevel;
  }
  get tier(): number {
    return Math.min(TIERS.length - 1, Math.floor((this.data.unitLevel - 1) / 12));
  }
  get muted() {
    return this.data.muted;
  }
  setMuted(m: boolean) {
    this.data.muted = m;
    this.save();
  }

  addCoins(n: number) {
    if (!isFinite(n) || n <= 0) return;
    this.data.coins += n;
    this.data.totalCoins += n;
    this.save();
  }

  spendCoins(n: number): boolean {
    if (this.data.coins < n) return false;
    this.data.coins -= n;
    this.save();
    return true;
  }

  /* ---------------- アップグレード ---------------- */

  level(id: string): number {
    return this.data.upgrades[id] || 0;
  }

  cost(id: string): number {
    const def = UPGRADES.find((u) => u.id === id)!;
    const lv = this.level(id);
    return Math.round(def.base * Math.pow(def.growth, lv));
  }

  canBuy(id: string): boolean {
    const def = UPGRADES.find((u) => u.id === id)!;
    if (this.level(id) >= def.max) return false;
    if (this.bestStage < def.unlock && this.data.peakStage < def.unlock) return false;
    return this.coins >= this.cost(id);
  }

  buy(id: string): boolean {
    if (!this.canBuy(id)) return false;
    const c = this.cost(id);
    if (!this.spendCoins(c)) return false;
    this.data.upgrades[id] = this.level(id) + 1;
    this.save();
    this.emit();
    return true;
  }

  /* ---------------- 効果 ---------------- */

  startCount(): number {
    return 10 + 8 * this.level('start');
  }
  powerMult(): number {
    return 1 + 0.08 * this.level('power');
  }
  wealthMult(): number {
    return 1 + 0.12 * this.level('wealth');
  }
  critChance(): number {
    return Math.min(0.85, 0.025 * this.level('crit'));
  }
  luckBonus(): number {
    return 0.012 * this.level('luck');
  }
  get luck(): number {
    return 1 + 0.05 * this.level('luck');
  }
  magnetRange(): number {
    return 0.25 * this.level('magnet');
  }
  speedMult(): number {
    return 1 + 0.024 * this.level('speed');
  }
  comebackBonus(): number {
    return 0.06 * this.level('comeback');
  }
  unitMult(): number {
    return 1 + 0.05 * (this.data.unitLevel - 1);
  }
  stardustMult(): number {
    return 1 + 0.03 * this.data.stardust;
  }
  globalMult(): number {
    return this.powerMult() * this.unitMult() * this.stardustMult();
  }
  /** ゲートに乗る倍率 */
  gateMult(): number {
    return this.globalMult();
  }

  /* ---------------- 進化 ---------------- */

  unitCost(): number {
    return Math.round(55 * Math.pow(1.26, this.data.unitLevel - 1));
  }
  unitMaxed(): boolean {
    return this.data.unitLevel >= 61;
  }
  buyUnit(): boolean {
    if (this.unitMaxed()) return false;
    const c = this.unitCost();
    if (!this.spendCoins(c)) return false;
    this.data.unitLevel++;
    this.save();
    this.emit();
    return true;
  }
  /** 次のティアまで */
  unitToNextTier(): number {
    const next = (this.tier + 1) * 12 + 1;
    return Math.max(0, next - this.data.unitLevel);
  }

  /* ---------------- 転生 ---------------- */

  stardustGain(): number {
    const s = this.data.bestStage;
    if (s < 12) return 0;
    return Math.max(1, Math.floor(Math.pow(s - 9, 1.45) * 2.2));
  }
  canRebirth(): boolean {
    return this.stardustGain() > 0;
  }
  rebirth(): number {
    const gain = this.stardustGain();
    if (gain <= 0) return 0;
    this.data.stardust += gain;
    this.data.rebirths++;
    this.data.coins = 0;
    this.data.upgrades = {};
    this.data.bestStage = 0;
    this.data.stage = 1;
    this.save();
    this.emit();
    return gain;
  }

  /* ---------------- 記録 ---------------- */

  recordRun(stage: number, peak: Big, coins: number, gates: number) {
    this.data.plays++;
    this.data.totalGates += gates;
    this.data.lastRunStage = stage;
    this.data.bestStage = Math.max(this.data.bestStage, stage);
    this.data.peakStage = Math.max(this.data.peakStage, stage);
    this.data.stage = Math.max(this.data.stage, stage);
    this.data.bestCountLog = Math.max(this.data.bestCountLog, peak.l);
    this.data.coins += 0;
    void coins;
    this.save();
    this.emit();
  }

  bestCount(): Big {
    return Big.fromLog(this.data.bestCountLog);
  }

  bestCountLabel(): string {
    return fmt(this.bestCount());
  }

  /** ラン開始ステージ（到達済みの半分から） */
  startStage(): number {
    if (this.data.bestStage <= 2) return 1;
    return Math.max(1, Math.floor(this.data.bestStage * 0.55));
  }

  /** デバッグ/リセット */
  hardReset() {
    this.data = { ...DEFAULTS, upgrades: {} };
    this.save();
    this.emit();
  }
}

export const progress = new Progress();
