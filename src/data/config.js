export const RUN = {
  rows: 64,
  spacing: 30,
  distancePerRow: 25,
  speedStart: 14.5,
  speedEnd: 27,
  speedRampPow: 1.35,
  gateWidth: 4.6,
  gateHeight: 6.4,
  laneX: 2.85,
  captureHalf: 2.52,
  spawnZ: -105,
  cameraZ: 12.6,
  cameraY: 4.25,
  startCrowd: 12,
  feverLength: 7.5,
  feverGain: 2,
  resonanceNeed: 5,
  zenithThresholds: [10, 12, 14, 16, 18],
};

export const DEPTHS = [
  {
    id: 1, name: '黎明の回廊', en: 'AURORA CAUSEWAY',
    desc: '星霊たちが最初に目覚める、黄金の回廊。',
    unlockLog: 0, reward: 1, curse: 0.62, speed: 1.0, rare: 1.0,
    tint: '#ffcf8a', accent: '#8fe6ff', glow: '#ffb45e',
    fog: '#0a0814', sky: '#050409', track: '#0b0912',
    nebula: ['#2a1b52', '#0b4148', '#4a2a1c'],
    star: '#ffe9c4',
  },
  {
    id: 2, name: '深碧の海溝', en: 'ABYSSAL TRENCH',
    desc: '星屑が澱む深海。星屑の門が多く現れる。',
    unlockLog: 15, reward: 1.8, curse: 0.82, speed: 1.05, rare: 1.15,
    tint: '#7fe6ff', accent: '#9d8cff', glow: '#4fd8ff',
    fog: '#03080f', sky: '#020509', track: '#040a12',
    nebula: ['#062a44', '#1a0b3f', '#053b3a'],
    star: '#d8f6ff',
  },
  {
    id: 3, name: '緋の天路', en: 'CRIMSON ASCENT',
    desc: '焦熱の風が吹く天路。加護は大きいが呪いも深い。',
    unlockLog: 23, reward: 3.2, curse: 1.05, speed: 1.1, rare: 1.3,
    tint: '#ff9a6a', accent: '#ffcf8a', glow: '#ff5c4a',
    fog: '#0d0509', sky: '#060204', track: '#120608',
    nebula: ['#3a0b1e', '#431a05', '#2a0a2a'],
    star: '#ffe0c0',
  },
  {
    id: 4, name: '白銀の星葬', en: 'SILVER EXEQUY',
    desc: '静寂に沈む白銀。霧の中、星門の貌は近づくまで判らぬ。',
    unlockLog: 31, reward: 5.6, curse: 1.3, speed: 1.15, rare: 1.5,
    tint: '#e7e3ff', accent: '#a7c0ff', glow: '#cfd6ff',
    fog: '#080a12', sky: '#04050a', track: '#0a0b13',
    nebula: ['#22253a', '#3a2a55', '#1a2a3a'],
    star: '#ffffff', fog2: true,
  },
  {
    id: 5, name: '終天の玉座', en: 'THRONE OF THE END',
    desc: '天頂のさらに彼方。桁の果てで、星冠が待つ。',
    unlockLog: 40, reward: 10, curse: 1.55, speed: 1.2, rare: 1.8,
    tint: '#ffd27a', accent: '#ff6f88', glow: '#ffb45e',
    fog: '#060307', sky: '#030204', track: '#0d0509',
    nebula: ['#2a0a12', '#1a0a2a', '#3a1a05'],
    star: '#ffe8c0',
  },
];

export const GATE_TYPES = {
  mul:      { color: '#ffc46b', deep: '#8a5a1c', label: '星門', kind: 'positive' },
  pct:      { color: '#7fe9ff', deep: '#1c6a7a', label: '加護', kind: 'positive' },
  star:     { color: '#dfe8ff', deep: '#4a5578', label: '星屑', kind: 'economy' },
  resonance:{ color: '#c09bff', deep: '#4a2a7a', label: '共鳴', kind: 'positive' },
  fever:    { color: '#ffa45e', deep: '#8a3a10', label: '星狂', kind: 'positive' },
  shield:   { color: '#78ffd8', deep: '#1c6a58', label: '星環', kind: 'defense' },
  curse:    { color: '#ff5f7e', deep: '#7a1226', label: '深淵', kind: 'negative' },
};

export const UPGRADES = [
  { id: 'gate', name: '星門の祝福', en: 'GATE GRACE', icon: '門', desc: 'すべての星門の加護が 7% 増す。', base: 90, growth: 1.42, max: 22, effect: '星門 +7%/Lv' },
  { id: 'dust', name: '星屑の器', en: 'VESSEL', icon: '器', desc: '帰還時に得る星屑が 18% 増す。', base: 120, growth: 1.46, max: 22, effect: '星屑 +18%/Lv' },
  { id: 'start', name: '導きの灯', en: 'LANTERN', icon: '灯', desc: '巡行開始時の群衆が 1.4 倍になる。', base: 150, growth: 1.5, max: 18, effect: '開始群衆 ×1.4/Lv' },
  { id: 'luck', name: '幸運の導', en: 'FORTUNE', icon: '幸', desc: '稀有な星門が現れやすく、深淵が減る。', base: 170, growth: 1.52, max: 16, effect: '幸運 +1.5%/Lv' },
  { id: 'focus', name: '時読みの瞳', en: 'FOCUS', icon: '刻', desc: '星門の流れが 1% 遅くなり、判断が容易に。', base: 130, growth: 1.48, max: 15, effect: '速度 -1%/Lv' },
  { id: 'ward', name: '守りの星環', en: 'WARD', icon: '環', desc: '4レベル毎に、巡行開始時の星環が +1。', base: 200, growth: 1.6, max: 16, effect: '星環 +1/4Lv' },
];

export const CONSTELLATION = [
  { id: 'grace', name: '天の加護', icon: '天', desc: 'すべての星門の加護 +8%/Rank', max: 5, base: 1, growth: 2 },
  { id: 'vessel', name: '星海の器', icon: '海', desc: '帰還の星屑 +30%/Rank', max: 5, base: 1, growth: 2 },
  { id: 'origin', name: '永劫の始まり', icon: '始', desc: '開始群衆 ×10/Rank', max: 5, base: 1, growth: 2 },
  { id: 'ward', name: '守護星座', icon: '守', desc: '開始時の星環 +1/Rank', max: 2, base: 2, growth: 3 },
  { id: 'key', name: '深淵の鍵', icon: '鍵', desc: '一段深い星域を開放する。', max: 3, base: 3, growth: 2 },
];

export const ACHIEVEMENTS = [
  { id: 'first', name: '最初の巡行', desc: '一度帰還する', icon: '初', reward: 200, check: (s) => s.runs >= 1 },
  { id: 'log6', name: '万を超え', desc: '群衆 10万 到達', icon: '万', reward: 600, check: (s) => s.bestLog >= 5 },
  { id: 'log12', name: '兆の彼方', desc: '群衆 1兆 到達', icon: '兆', reward: 2400, check: (s) => s.bestLog >= 12 },
  { id: 'log18', name: '京を踏み', desc: '群衆 100京 到達', icon: '京', reward: 9000, check: (s) => s.bestLog >= 18 },
  { id: 'log24', name: '秭の門', desc: '群衆 1秭 到達', icon: '秭', reward: 26000, check: (s) => s.bestLog >= 24 },
  { id: 'log30', name: '溝の海', desc: '群衆 1溝 到達', icon: '溝', reward: 72000, check: (s) => s.bestLog >= 30 },
  { id: 'log36', name: '澗を渡り', desc: '群衆 1澗 到達', icon: '澗', reward: 180000, check: (s) => s.bestLog >= 36 },
  { id: 'runs10', name: '常連の導き手', desc: '10回帰還する', icon: '十', reward: 1200, check: (s) => s.runs >= 10 },
  { id: 'dust100k', name: '星屑の蒐集', desc: '累計星屑 10万', icon: '屑', reward: 3000, check: (s) => s.totalDust >= 100000 },
  { id: 'fever5', name: '星狂の宴', desc: '一度の巡行で星狂を5回', icon: '狂', reward: 8000, check: (s) => s.maxFever >= 5 },
  { id: 'depth3', name: '緋を越え', desc: '第三星域に到達', icon: '参', reward: 16000, check: (s) => s.bestDepth >= 3 },
  { id: 'prestige', name: '輪廻の証', desc: '一度、輪廻する', icon: '輪', reward: 40000, check: (s) => s.prestige >= 1 },
];

export const GIFT = {
  cooldownHours: 20,
  offlineCapHours: 8,
  offlineMinMinutes: 20,
};

export const PALETTE = {
  gold: '#e8c088',
  goldBright: '#ffe6b8',
  ivory: '#f5efe3',
  cyan: '#8fe6ff',
  violet: '#c0a4ff',
  danger: '#ff6f88',
};

export function depthById(id) {
  return DEPTHS.find((d) => d.id === id) || DEPTHS[0];
}
