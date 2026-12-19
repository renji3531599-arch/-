/**
 * ============================================================
 *  Game — ゲート増殖ランナーのシミュレーション（DOM非依存）
 * ============================================================
 */
import { Big, fmt } from '../core/num.ts';
import { RNG, clamp, damp, lerp } from '../core/rng.ts';
import type { Progress } from '../meta/progress.ts';

export const ROAD_HALF = 5.2;
export const LANE = 2.6;

export type OpKind = 'mul' | 'add' | 'sub' | 'div' | 'pow';
export type Tone = 'good' | 'great' | 'bad' | 'insane' | 'flat';

export interface Op {
  kind: OpKind;
  value: number;
  tone: Tone;
  golden: boolean;
}

export interface Gate {
  z: number;
  side: -1 | 1;
  op: Op;
  glow: number;
  hitT: number;
}

export interface GatePair {
  id: number;
  z: number;
  gates: [Gate, Gate]; // [left, right]
  resolved: boolean;
  chosen: -1 | 1 | 0;
  mega: boolean;
  flash: number;
  passX: number;
}

export interface Hazard {
  z: number;
  x: number;
  w: number;
  hit: boolean;
  hitT: number;
}

export interface CoinDrop {
  z: number;
  x: number;
  ws: number; // world-seed for float anim
  taken: boolean;
  t: number;
}

export interface Boss {
  z: number;
  hp: Big;
  power: Big;
  hit: boolean;
  crack: number;
  dead: boolean;
  t: number;
}

export interface Agent {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  tx: number;
  tz: number;
  phase: number;
  scale: number;
  tier: number;
  live: boolean;
  spawn: number;
  dying: number;
  tilt: number;
}

export interface FloatText {
  text: string;
  sub: string;
  color: string;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  size: number;
  vy: number;
  crit: boolean;
}

export interface GameEvents {
  onGate?(pair: GatePair, chosen: Gate, result: Big, delta: Big, crit: boolean, golden: boolean): void;
  onMega?(pair: GatePair): void;
  onHazard?(h: Hazard, lost: Big): void;
  onCoin?(c: CoinDrop): void;
  onBossHit?(b: Boss): void;
  onBossBreak?(b: Boss, reward: Big): void;
  onStageClear?(stage: number): void;
  onStageStart?(stage: number): void;
  onMilestone?(label: string, log: number): void;
  onOverdrive?(): void;
  onDeath?(): void;
  onCombo?(combo: number): void;
  onText?(t: FloatText): void;
}

const GOOD_POOL: { w: number; make: (rng: RNG, stage: number) => Op }[] = [
  { w: 6.0, make: () => ({ kind: 'mul', value: 2, tone: 'good', golden: false }) },
  { w: 4.0, make: () => ({ kind: 'mul', value: 3, tone: 'great', golden: false }) },
  { w: 2.3, make: () => ({ kind: 'mul', value: 4, tone: 'great', golden: false }) },
  { w: 1.4, make: () => ({ kind: 'mul', value: 5, tone: 'insane', golden: false }) },
  { w: 3.2, make: () => ({ kind: 'add', value: 0.5, tone: 'flat', golden: false }) },
  { w: 2.0, make: (r) => ({ kind: 'add', value: 0.9 + r.next() * 0.4, tone: 'good', golden: false }) },
  { w: 0.55, make: () => ({ kind: 'pow', value: 1.4, tone: 'insane', golden: false }) },
];

const BAD_POOL: { w: number; make: (rng: RNG) => Op }[] = [
  { w: 6.0, make: () => ({ kind: 'mul', value: 0.5, tone: 'bad', golden: false }) },
  { w: 3.2, make: () => ({ kind: 'mul', value: 1 / 3, tone: 'bad', golden: false }) },
  { w: 2.2, make: () => ({ kind: 'sub', value: 0.45, tone: 'bad', golden: false }) },
  { w: 1.1, make: () => ({ kind: 'mul', value: 0.2, tone: 'bad', golden: false }) },
];

export const MAX_AGENTS_BY_TIER = [480, 560, 640, 720, 820];

export class Game {
  rng: RNG;
  progress: Progress;
  events: GameEvents = {};

  stage = 1;
  count = Big.zero();
  displayLog = 0;
  peak = Big.zero();
  startOfStage = Big.zero();

  playerX = 0;
  playerVX = 0;
  playerZ = 0;
  targetX = 0;
  speed = 15.5;
  time = 0;
  stageTime = 0;

  gates: GatePair[] = [];
  hazards: Hazard[] = [];
  coins: CoinDrop[] = [];
  boss: Boss | null = null;

  agents: Agent[] = [];
  agentOrder: number[] = [];
  maxAgents = 540;

  heat = 0; // 0..1
  overdrive = 0; // 残り秒
  combo = 0;
  bestCombo = 0;
  score = 0;
  runCoins = 0;
  gatesPassed = 0;
  totalMultLog = 0;
  reviveUsed = false;

  state: 'running' | 'clear' | 'dead' | 'bossfight' = 'running';
  freeze = 0;
  slowmo = 0;
  shake = 0;
  flash = 0;
  zoom = 0;
  chromatic = 0;
  deathT = 0;
  clearT = 0;
  bossEngage = 0;
  milestoneLog = 0;
  spawnQueue = 0;
  killQueue = 0;
  lastGateZ = 0;
  nextMilestone = 3;
  tutorialT = 6;

  constructor(progress: Progress, seed?: number, startStage = 1) {
    this.progress = progress;
    this.rng = new RNG(seed ?? (Date.now() ^ (Math.random() * 1e9)) | 0);
    this.maxAgents = MAX_AGENTS_BY_TIER[progress.tier] ?? 540;
    this.count = Big.from(progress.startCount());
    this.displayLog = this.count.l;
    this.peak = this.count.clone();
    this.startOfStage = this.count.clone();
    this.speed = (15.5 + Math.min(4, (startStage - 1) * 0.12)) * progress.speedMult();
    this.beginStage(startStage, startStage <= 1);
  }

  /* ------------------------------------------------------------ */
  /*  ステージ生成                                                  */
  /* ------------------------------------------------------------ */

  beginStage(stage: number, first = false) {
    this.stage = stage;
    this.speed = (15.5 + Math.min(4.5, (stage - 1) * 0.1)) * this.progress.speedMult();
    this.startOfStage = this.count.clone();
    this.stageTime = 0;
    this.state = 'running';
    this.gates.length = 0;
    this.hazards.length = 0;
    this.coins.length = 0;
    this.boss = null;
    this.combo = 0;
    this.spawnQueue = 0;
    this.killQueue = 0;

    const rng = this.rng;
    const nPairs = 5 + Math.min(6, Math.floor(stage / 2));
    const spacing = first ? 16 : Math.max(11.5, 16 - stage * 0.12);
    let z = this.playerZ + (first ? 30 : 32);

    for (let i = 0; i < nPairs; i++) {
      const mega = !first && i > 0 && i % 5 === 4;
      this.gates.push(this.makePair(z, i, mega));
      z += spacing;
      // コイン
      if (rng.chance(0.55)) {
        this.coins.push({ z: z - spacing * 0.5, x: rng.range(-ROAD_HALF + 1, ROAD_HALF - 1), ws: rng.next() * 100, taken: false, t: 0 });
      }
      // 障害物
      if (!first && i > 0 && rng.chance(0.35 + Math.min(0.2, stage * 0.01))) {
        const side = rng.sign();
        this.hazards.push({ z: z - spacing * 0.55, x: side * LANE, w: 2.1, hit: false, hitT: 0 });
      }
    }
    this.lastGateZ = z - spacing;
    const bossZ = z + 20;
    // ボスHP: このステージのゲートで得られる中程度の伸び × 係数
    let parLog = 0;
    for (const p of this.gates) {
      const a = this.gainLog(p.gates[0].op);
      const b = this.gainLog(p.gates[1].op);
      parLog += (Math.max(a, b) * 0.72 + Math.min(a, b) * 0.28);
    }
    const hpLog = this.count.l + parLog * 0.86;
    this.boss = {
      z: bossZ,
      hp: Big.fromLog(hpLog),
      power: this.count.clone(),
      hit: false,
      crack: 0,
      dead: false,
      t: 0,
    };
    this.nextMilestone = Math.max(this.nextMilestone, Math.floor(this.count.l / 3) * 3 + 3);
    if (this.agents.length < this.visualTarget()) {
      const need = this.visualTarget() - this.agents.length;
      for (let i = 0; i < need; i++) {
        const a = this.makeAgent(false);
        a.spawn = 1;
        a.x = this.rng.range(-2, 2);
        a.z = this.rng.range(-2, 2);
        this.agents.push(a);
      }
      this.reassignSlots();
    }
    this.events.onStageStart?.(stage);
  }

  private gainLog(op: Op): number {
    switch (op.kind) {
      case 'mul':
        return Math.log10(op.value);
      case 'add':
        return Math.log10(1 + op.value * 0.8);
      case 'pow':
        return Math.min(10, Math.max(0.05, this.count.l * (op.value - 1)));
      case 'sub':
        return Math.log10(1 - op.value);
      case 'div':
        return -Math.log10(op.value);
    }
    return 0;
  }

  private pickGood(avoid: string | null): Op {
    const rng = this.rng;
    for (let tries = 0; tries < 8; tries++) {
      const weights = GOOD_POOL.map((g) => g.w * (1 + (this.progress.luck - 1) * 0.25));
      const item = rng.weighted(GOOD_POOL, weights);
      const op = item.make(rng, this.stage);
      const key = op.kind + op.value.toFixed(2);
      if (key !== avoid) {
        if (rng.chance(0.09 + this.progress.luckBonus())) op.golden = true;
        if (op.golden) op.tone = 'insane';
        return op;
      }
    }
    return { kind: 'mul', value: 2, tone: 'good', golden: false };
  }

  private pickBad(avoid: string | null): Op {
    const rng = this.rng;
    for (let tries = 0; tries < 8; tries++) {
      const item = rng.weighted(BAD_POOL, BAD_POOL.map((b) => b.w));
      const op = item.make(rng);
      const key = op.kind + op.value.toFixed(2);
      if (key !== avoid) return op;
    }
    return { kind: 'mul', value: 0.5, tone: 'bad', golden: false };
  }

  private makePair(z: number, i: number, mega: boolean): GatePair {
    const rng = this.rng;
    const stage = this.stage;
    const riskChance = clamp(0.3 + stage * 0.018, 0.3, 0.62);
    const roll = rng.next();
    let left: Op;
    let right: Op;

    if (mega) {
      left = rng.chance(0.5)
        ? { kind: 'mul', value: 8 + Math.floor(stage / 6) * 2, tone: 'insane', golden: true }
        : { kind: 'pow', value: 1.5, tone: 'insane', golden: true };
      right = rng.chance(0.5)
        ? { kind: 'mul', value: 0.5, tone: 'bad', golden: false }
        : { kind: 'sub', value: 0.55, tone: 'bad', golden: false };
      if (rng.chance(0.5)) [left, right] = [right, left];
      return this.pushPair(z, left, right, true);
    }

    if (roll < riskChance) {
      // ハイリスク・ハイリターン
      const g = this.pickGood(null);
      const b = this.pickBad(null);
      left = g;
      right = b;
      if (rng.chance(0.5)) [left, right] = [right, left];
    } else if (roll < riskChance + 0.14 && stage > 3) {
      // 両方マイナス（マシな方を選べ）
      left = this.pickBad(null);
      right = this.pickBad(left.kind + left.value.toFixed(2));
      if (rng.chance(0.5)) [left, right] = [right, left];
    } else {
      // 安全：両方プラス
      left = this.pickGood(null);
      right = this.pickGood(left.kind + left.value.toFixed(2));
      if (rng.chance(0.5)) [left, right] = [right, left];
    }
    void i;
    return this.pushPair(z, left, right, false);
  }

  private pushPair(z: number, left: Op, right: Op, mega: boolean): GatePair {
    const pair: GatePair = {
      id: this.gates.length + 1,
      z,
      gates: [
        { z, side: -1, op: left, glow: 0, hitT: 0 },
        { z, side: 1, op: right, glow: 0, hitT: 0 },
      ],
      resolved: false,
      chosen: 0,
      mega,
      flash: 0,
      passX: 0,
    };
    return pair;
  }

  /* ------------------------------------------------------------ */
  /*  更新                                                          */
  /* ------------------------------------------------------------ */

  update(dt: number, steer: number) {
    if (this.freeze > 0) {
      this.freeze -= dt;
      dt *= 0.12;
    }
    if (this.slowmo > 0) {
      this.slowmo -= dt;
      dt *= 0.35;
    }
    this.time += dt;
    this.stageTime += dt;
    this.tutorialT -= dt;

    this.shake = Math.max(0, this.shake - dt * 34);
    this.flash = Math.max(0, this.flash - dt * 3.4);
    this.zoom = damp(this.zoom, 0, 7, dt);
    this.chromatic = Math.max(0, this.chromatic - dt * 2.6);

    if (this.state === 'dead') {
      this.deathT += dt;
      this.updateAgents(dt);
      return;
    }
    if (this.state === 'clear') {
      this.clearT += dt;
      this.updateAgents(dt);
      if (this.clearT > 1.75) {
        this.beginStage(this.stage + 1);
      }
      return;
    }

    /* ---- 操作 ---- */
    const accel = 46 * (this.overdrive > 0 ? 1.35 : 1);
    this.playerVX += (this.targetX - this.playerX) * accel * dt;
    this.playerVX = clamp(this.playerVX, -26, 26);
    this.playerVX *= Math.pow(0.0016, dt);
    this.playerX += this.playerVX * dt;
    if (this.playerX < -ROAD_HALF + 1.5) {
      this.playerX = -ROAD_HALF + 1.5;
      this.playerVX *= -0.2;
    }
    if (this.playerX > ROAD_HALF - 1.5) {
      this.playerX = ROAD_HALF - 1.5;
      this.playerVX *= -0.2;
    }
    void steer;

    /* ---- 前進 ---- */
    const odSpeed = this.overdrive > 0 ? 1.22 : 1;
    const spd = this.speed * odSpeed;
    this.playerZ += spd * dt;

    /* ---- フィーバー ---- */
    if (this.overdrive > 0) {
      this.overdrive -= dt;
      this.heat = Math.max(0, this.overdrive / 7);
      if (this.overdrive <= 0) this.heat = 0;
    } else {
      this.heat = Math.max(0, this.heat - dt * 0.035);
    }

    /* ---- ゲート判定 ---- */
    for (const p of this.gates) {
      if (p.resolved) continue;
      if (this.playerZ >= p.z) {
        p.resolved = true;
        const side: -1 | 1 = this.playerX < 0 ? -1 : 1;
        p.chosen = side;
        p.passX = this.playerX;
        const gate = side === -1 ? p.gates[0] : p.gates[1];
        this.resolveGate(p, gate);
      }
    }

    /* ---- 障害物 ---- */
    for (const h of this.hazards) {
      if (h.hit) continue;
      if (this.playerZ >= h.z) {
        h.hit = true;
        if (Math.abs(this.playerX - h.x) < h.w * 0.5 + 0.42) {
          h.hitT = 0.5;
          const lostR = 0.3;
          const before = this.count;
          this.count = this.count.mulNum(1 - lostR);
          if (this.count.l < 0.3) this.count = Big.zero();
          const lost = before.sub(this.count);
          this.combo = 0;
          this.heat = Math.max(0, this.heat - 0.32);
          this.shake = 20;
          this.flash = 0.55;
          this.chromatic = 1;
          this.freeze = 0.06;
          this.killQueue += Math.min(140, Math.round(atomicCount(this.count) * 0.1 + 12));
          this.events.onHazard?.(h, lost);
          this.pushText('−30%', '障害物！', '#ff3b6b', this.playerX, 1.6, 2.4, true);
          if (this.count.isZero) this.die();
        }
      }
    }

    /* ---- コイン ---- */
    const magnet = this.progress.magnetRange();
    for (const c of this.coins) {
      if (c.taken) continue;
      c.t += dt;
      if (this.playerZ >= c.z) {
        const dx = Math.abs(this.playerX - c.x);
        if (dx < 0.8 + magnet) {
          c.taken = true;
          const gain = this.coinValue(1.0);
          this.runCoins += gain;
          this.score += 5;
          this.events.onCoin?.(c);
          this.pushText('+' + Math.floor(gain) + 'c', '', '#ffd76b', c.x, 1.2, 1.3, false);
        }
      }
    }

    /* ---- ボス ---- */
    if (this.boss && !this.boss.dead) {
      const b = this.boss;
      b.t += dt;
      b.power = this.count.clone();
      if (this.playerZ > b.z - 26) {
        this.bossEngage = clamp((this.playerZ - (b.z - 26)) / 26, 0, 1);
      }
      if (!b.hit && this.playerZ >= b.z) {
        b.hit = true;
        this.resolveBoss(b);
      }
    }

    this.updateAgents(dt);

    // 数値の追従
    if (this.count.isZero) {
      this.displayLog = 0;
    } else {
      const targetLog = this.count.l;
      this.displayLog = Math.max(0, damp(this.displayLog, targetLog, 9, dt));
    }
    if (this.count.gt(this.peak)) this.peak = this.count.clone();
  }

  private resolveGate(p: GatePair, gate: Gate) {
    const op = gate.op;
    const before = this.count.clone();
    const critChance = this.progress.critChance();
    const crit = op.kind !== 'div' && op.kind !== 'sub' && this.rng.chance(critChance);
    const od = this.overdrive > 0 ? 2 : 1;
    const gm = this.progress.gateMult() * od * (crit ? 2.5 : 1) * (op.golden ? 2 : 1);
    let after = before.clone();

    switch (op.kind) {
      case 'mul':
        after = before.mulNum(op.value * gm);
        break;
      case 'add':
        after = before.add(before.mulNum(op.value * gm));
        break;
      case 'sub':
        after = before.mulNum(1 - op.value);
        break;
      case 'div':
        after = before.divNum(op.value);
        break;
      case 'pow': {
        const p = op.value + (crit ? 0.12 : 0) + (this.overdrive > 0 ? 0.1 : 0);
        const capped = Math.min(before.l * p, before.l + 10);
        after = Big.fromLog(Math.max(capped, before.l + 0.05));
        break;
      }
    }

    // ピンチ補正
    if (before.l < 2.2 && (op.kind === 'mul' || op.kind === 'add')) {
      after = after.mulNum(1 + this.progress.comebackBonus());
    }
    if (after.l < 0.25) after = Big.zero();

    const delta = after.div(before.max(Big.from(1)));
    this.count = after;
    this.gatesPassed++;
    this.lastGateZ = p.z;
    gate.hitT = 0.7;
    p.flash = 0.55;

    const positive = after.gte(before);
    if (positive) {
      this.combo++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.heat = Math.min(1, this.heat + 0.155 + Math.min(0.08, this.combo * 0.004));
      if (this.heat >= 1 && this.overdrive <= 0) this.startOverdrive();
      this.score += Math.round(10 + delta.l * 8);
      this.runCoins += this.coinValue(1 + delta.l * 0.6);
      this.events.onCombo?.(this.combo);
    } else {
      this.combo = 0;
      this.heat = Math.max(0, this.heat - 0.3);
      this.runCoins += this.coinValue(0.25);
    }

    // 演出値
    const g = Math.max(0, delta.l);
    const intensity = clamp(g / 1.6, 0, 1);
    this.shake = Math.max(this.shake, 3 + intensity * 14 + (crit ? 8 : 0));
    this.flash = Math.max(this.flash, 0.18 + intensity * 0.45 + (crit ? 0.25 : 0));
    this.zoom = Math.max(this.zoom, 0.012 + intensity * 0.035 + (crit ? 0.03 : 0));
    this.chromatic = Math.max(this.chromatic, intensity * 0.8 + (crit ? 0.6 : 0));
    this.freeze = Math.max(this.freeze, positive ? (crit ? 0.075 : 0.028) : 0.05);

    // 群衆の増減
    const targetN = this.visualTarget();
    const diff = targetN - this.agents.length;
    if (diff > 0) this.spawnQueue += Math.min(diff, 260);
    else if (diff < 0) this.killQueue += Math.min(-diff, 200);
    if (!positive) this.killQueue += 14;

    this.events.onGate?.(p, gate, after, delta, crit, op.golden);
    this.pushText(
      this.floatLabel(op),
      crit ? 'CRITICAL! ×2.5' : op.golden ? 'GOLDEN! ×2' : this.combo >= 3 ? `${this.combo} COMBO` : '',
      positive ? (crit ? '#fff36b' : op.golden ? '#ffd76b' : '#59ffc8') : '#ff5d7a',
      this.playerX,
      1.5,
      2.2,
      crit || op.golden,
    );

    this.checkMilestones();

    // ボス手前の大判
    if (this.boss && p.z > this.boss.z - 30 && this.rng.chance(0.4)) this.slowmo = 0.12;
    if (this.count.isZero) this.die();
  }

  private startOverdrive() {
    this.overdrive = 7;
    this.heat = 1;
    this.flash = 0.9;
    this.shake = 26;
    this.zoom = 0.05;
    this.chromatic = 1;
    this.events.onOverdrive?.();
    this.pushText('OVERDRIVE!!', 'ゲート効果 ×2', '#ff7bf0', 0, 2.6, 3.2, true);
  }

  private resolveBoss(b: Boss) {
    const pass = this.count.gte(b.hp);
    if (pass) {
      b.dead = true;
      b.crack = 1;
      const spent = b.hp.mulNum(0.25);
      this.count = this.count.sub(spent).max(Big.from(1));
      const reward = this.coinValue(6 + this.stage * 1.6);
      this.runCoins += reward;
      this.score += 100 * this.stage;
      this.shake = 46;
      this.flash = 1;
      this.slowmo = 0.9;
      this.freeze = 0.14;
      this.chromatic = 1.6;
      this.zoom = 0.09;
      this.state = 'clear';
      this.clearT = 0;
      this.events.onBossBreak?.(b, Big.from(reward));
      this.events.onStageClear?.(this.stage);
      this.pushText('STAGE CLEAR', 'WALL BREAK!!', '#7dfcff', 0, 2.4, 3.0, true);
      this.spawnQueue += 120;
    } else {
      b.crack = 0.35;
      this.shake = 34;
      this.flash = 0.8;
      this.chromatic = 1.4;
      this.slowmo = 0.6;
      this.count = Big.zero();
      this.killQueue += 260;
      this.events.onBossHit?.(b);
      this.pushText('WALL BLOCK', 'パワー不足…', '#ff4d6d', 0, 2.2, 2.8, true);
      this.die();
    }
  }

  private checkMilestones() {
    const l = this.count.l;
    if (l >= this.nextMilestone) {
      const m = this.nextMilestone;
      const step = m < 72 ? 4 : 24;
      this.nextMilestone = Math.floor(l / step) * step + step;
      if (m >= 3) {
        const label = milestoneLabel(m);
        this.events.onMilestone?.(label, m);
        this.pushText(label, 'MILESTONE', '#ffe066', 0, 2.4, 2.6, true);
        this.flash = Math.max(this.flash, 0.55);
        this.shake = Math.max(this.shake, 12);
      }
    }
  }

  die() {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.deathT = 0;
    this.combo = 0;
    this.heat = 0;
    this.shake = 30;
    this.events.onDeath?.();
  }

  revive() {
    if (this.reviveUsed) return;
    this.reviveUsed = true;
    this.state = 'running';
    this.deathT = 0;
    const base = this.boss ? this.boss.hp.mulNum(1.9) : Big.fromLog(Math.max(Math.log10(30), this.peak.l - 1.5));
    this.count = base;
    this.playerZ = Math.max(6, this.playerZ - 24);
    this.beginStage(this.stage);
    this.state = 'running';
    this.displayLog = this.count.l;
    this.spawnQueue = this.visualTarget();
    this.heat = 0.45;
    this.overdrive = 3.2;
    this.combo = 0;
    this.flash = 0.9;
    this.shake = 22;
    this.chromatic = 1;
    this.killQueue = 0;
    this.agents.length = 0;
    for (let i = 0; i < this.visualTarget(); i++) {
      const a = this.makeAgent(false);
      a.spawn = 1;
      this.agents.push(a);
    }
    this.reassignSlots();
    this.regenFormation();
  }

  /* ------------------------------------------------------------ */
  /*  群衆                                                          */
  /* ------------------------------------------------------------ */

  visualTarget(): number {
    const l = Math.max(0, this.displayLog);
    const n = 10 + Math.min(this.maxAgents - 10, l * 34);
    return Math.round(Math.min(this.maxAgents, n));
  }

  private regenFormation() {
    const n = this.agents.length;
    for (let i = 0; i < n; i++) {
      const a = this.agents[i];
      this.slotFor(i, n, a);
      a.x = a.tx + this.rng.range(-0.3, 0.3);
      a.z = a.tz + this.rng.range(-0.3, 0.3);
    }
  }

  private slotFor(i: number, n: number, a: Agent) {
    // 整列した群衆（横一列の軍隊）。インデックス基準なので増員時に既存が動かない。
    const cols = Math.max(8, Math.min(30, Math.ceil(Math.sqrt(Math.max(1, n) * 1.8))));
    const rows = Math.max(1, Math.ceil(n / cols));
    const spacingX = 8.4 / cols;
    const spacingZ = Math.min(0.62, 9 / rows);
    const r = Math.floor(i / cols);
    const c = i % cols;
    const h1 = hash1(i * 1.37);
    const h2 = hash1(i * 2.71 + 11.3);
    const h3 = hash1(i * 5.13 + 3.7);
    a.tx = (c - (cols - 1) / 2) * spacingX + (h1 - 0.5) * spacingX * 0.32;
    a.tz = 5.0 - r * spacingZ + (h2 - 0.5) * spacingZ * 0.3;
    a.phase = h3;
  }

  private updateAgents(dt: number) {
    // spawn
    if (this.spawnQueue > 0 && this.state !== 'dead') {
      const can = Math.min(28, this.spawnQueue, this.maxAgents - this.agents.length);
      for (let i = 0; i < can; i++) {
        const a = this.makeAgent(true);
        this.agents.push(a);
      }
      this.spawnQueue -= can;
      if (can > 0) this.reassignSlots();
    }
    if (this.killQueue > 0) {
      const can = Math.min(40, this.killQueue, this.agents.length);
      let killed = 0;
      for (let i = this.agents.length - 1; i >= 0 && killed < can; i--) {
        const a = this.agents[i];
        if (a.live && a.spawn > 0.5) {
          a.live = false;
          a.dying = 0.4;
          killed++;
        }
      }
      this.killQueue -= can;
      if (killed > 0) this.reassignSlots();
    }

    const t = this.time;
    const od = this.overdrive > 0;
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (!a.live && a.dying <= 0) {
        this.agents.splice(i, 1);
        continue;
      }
      a.spawn = Math.min(1, a.spawn + dt * 4.2);
      if (!a.live) {
        a.dying -= dt;
        a.y += dt * 2.2;
        a.scale *= Math.pow(0.02, dt);
        continue;
      }
      const k = 62;
      const d = 13;
      const sw = Math.sin(t * 2.2 + a.phase) * 0.09;
      const px = a.tx + Math.cos(t * 1.6 + a.phase) * 0.06;
      const pz = a.tz + Math.sin(t * 1.7 + a.phase * 1.3) * 0.07;
      a.vx += (px - a.x) * k * dt;
      a.vz += (pz - a.z) * k * dt;
      a.vx -= a.vx * d * dt;
      a.vz -= a.vz * d * dt;
      a.x += a.vx * dt;
      a.z += a.vz * dt;
      a.tilt = clamp(-this.playerVX * 0.02 + a.vx * 0.12, -0.5, 0.5);
      a.y = Math.abs(Math.sin(t * 9 + a.phase)) * (od ? 0.2 : 0.13) * a.spawn + sw * 0.2;
      a.scale = (0.92 + a.phase * 0.14) * a.spawn;

      // オーバードライブ中は火花
      void i;
    }
  }

  private reassignSlots() {
    const n = this.agents.length;
    for (let i = 0; i < n; i++) this.slotFor(i, n, this.agents[i]);
  }

  private makeAgent(fromGate: boolean): Agent {
    const n = this.agents.length + 1;
    const a: Agent = {
      x: fromGate ? this.rng.range(-2.2, 2.2) + this.playerX : this.rng.range(-1, 1),
      z: fromGate ? this.rng.range(1.5, 7) : this.rng.range(-1, 1),
      y: 0,
      vx: 0,
      vz: 0,
      tx: 0,
      tz: 0,
      phase: this.rng.next(),
      scale: 0.2,
      tier: this.progress.tier,
      live: true,
      spawn: 0,
      dying: 0,
      tilt: 0,
    };
    void n;
    return a;
  }

  /* ------------------------------------------------------------ */
  /*  ヘルパ                                                        */
  /* ------------------------------------------------------------ */

  /** ゲートに表示するラベル（カウントに応じて動的に変わる） */
  gateLabel(op: Op): string {
    switch (op.kind) {
      case 'mul':
        if (op.value >= 1) return '×' + trimVal(op.value);
        return '÷' + trimVal(1 / op.value);
      case 'add': {
        const add = Big.fromLog(this.count.l + Math.log10(op.value));
        return '+' + shortNum(add.val());
      }
      case 'sub':
        return '−' + Math.round(op.value * 100) + '%';
      case 'div':
        return '÷' + Math.round(op.value);
      case 'pow': {
        const gl = Math.min(10, Math.max(0.05, this.count.l * (op.value - 1)));
        return '×' + fmt(Big.fromLog(gl));
      }
    }
  }

  /** フロートテキスト用の短いラベル */
  floatLabel(op: Op): string {
    switch (op.kind) {
      case 'mul':
        return op.value >= 1 ? '×' + trimVal(op.value) : '÷' + trimVal(1 / op.value);
      case 'add':
        return '+' + shortNum(Big.fromLog(this.count.l + Math.log10(op.value)).val());
      case 'sub':
        return '−' + Math.round(op.value * 100) + '%';
      case 'div':
        return '÷' + Math.round(op.value);
      case 'pow': {
        const gl = Math.min(10, Math.max(0.05, this.count.l * (op.value - 1)));
        return '×' + shortNum(Big.fromLog(gl).val());
      }
    }
  }

  coinValue(mult: number): number {
    return Math.max(1, Math.round((2 + this.stage * 1.8) * this.progress.wealthMult() * mult));
  }

  pushText(text: string, sub: string, color: string, x: number, y: number, z: number, crit: boolean) {
    this.events.onText?.({
      text,
      sub,
      color,
      x,
      y,
      z,
      life: 1.15,
      maxLife: 1.15,
      size: crit ? 1.0 : 0.7,
      vy: crit ? 2.2 : 1.6,
      crit,
    });
  }

  get overdriveActive() {
    return this.overdrive > 0;
  }
  get countNumber() {
    return atomicCount(this.count);
  }
}

/* ------------------------------------------------------------------ */

export function atomicCount(b: Big): number {
  const v = b.val();
  return v > 1e15 ? 1e15 : v;
}

function trimVal(v: number): string {
  if (v >= 10) return Math.round(v).toString();
  if (v >= 3) return v.toFixed(v % 1 === 0 ? 0 : 1);
  return v.toFixed(1);
}

export function shortNum(v: number): string {
  if (!isFinite(v)) return '∞';
  if (v < 1e4) return Math.round(v).toLocaleString('en-US');
  return fmt(Big.from(v), { precise: true }).replace('.00', '');
}

export function milestoneLabel(log: number): string {
  if (log >= 68) return '無量大数';
  const units = ['', '千', '万', '億', '兆', '京', '垓', '秭', '穣', '溝', '澗', '正', '載', '極'];
  const k = Math.floor(log / 4);
  if (k < units.length && units[k] && log % 4 === 0) return '1' + units[k];
  const names: Record<number, string> = {
    3: '1,000',
    6: '100万',
    9: '10億',
    12: '1兆',
    15: '1,000兆',
    18: '100京',
    21: '10垓',
    24: '100秭',
    27: '1穣',
    30: '1,000穣',
    33: '100溝',
    36: '10澗',
    39: '1正',
    42: '1,000正',
    45: '100載',
    48: '10極',
    51: '1恒河沙',
    54: '1,000恒河沙',
    57: '100阿僧祇',
    60: '10那由他',
    63: '1不可思議',
    66: '1,000不可思議',
  };
  return names[log] ?? '1' + '0'.repeat(log);
}

export { lerp };

/** 決定論的ハッシュ 0..1 */
export function hash1(x: number): number {
  const s = Math.sin(x * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}
