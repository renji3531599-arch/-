import * as THREE from 'three';
import { RUN, DEPTHS, GATE_TYPES } from '../data/config.js';
import { derived as calcDerived, rewardForRun } from '../data/progression.js';
import { makeGateLabel, makeGateLabelText, clearGateLabels } from './gateVisual.js';
import { formatNum, formatMult, formatLog, formatLogText } from '../core/format.js';
import { mulberry32, clamp, lerp, damp, easeInOutCubic, smoothstep } from '../core/rng.js';
import { haptic } from '../ui/haptics.js';

const MILESTONES = [
  { log: 4, name: '万', label: '一万' },
  { log: 8, name: '億', label: '一億' },
  { log: 12, name: '兆', label: '一兆' },
  { log: 16, name: '京', label: '一京' },
  { log: 20, name: '垓', label: '一垓' },
  { log: 24, name: '秭', label: '一秭' },
  { log: 28, name: '穣', label: '一穣' },
  { log: 32, name: '溝', label: '一溝' },
  { log: 36, name: '澗', label: '一澗' },
  { log: 40, name: '正', label: '一正' },
  { log: 44, name: '載', label: '一載' },
  { log: 48, name: '極', label: '一極' },
  { log: 52, name: '恒河沙', label: '恒河沙' },
  { log: 56, name: '阿僧祇', label: '阿僧祇' },
];

export class Run {
  constructor(app) {
    this.app = app;
    this.world = app.world;
    this.factory = app.gateFactory;
    this.fx = app.fx;
    this.zenith = app.zenith;
    this.input = app.input;
    this.ui = app.ui;
    this.audio = app.audio;
    this.state = 'idle';
    this.paused = false;
    this.t = 0;
    this.rowCursor = 0;
    this.rows = [];
    this.visual = { swarmX: 0, progress: 0, fever: 0, speedSense: 0, lean: 0, speed: 14 };
    this.swarmX = 0;
    this.swarmV = 0;
    this.feverTime = 0;
    this.feverCount = 0;
    this.feverJustEnded = 0;
    this.shieldPulse = 0;
    this._lastUi = 0;
    this._hintTimer = 0;
    this._cameraFov = 0;
    this._milestoneIndex = 0;
    this._damageFlash = 0;
  }

  get depth() { return DEPTHS.find((d) => d.id === this.depthId) || DEPTHS[0]; }

  start(depthId, save, opts = {}) {
    this.save = save;
    this.derived = calcDerived(save);
    this.depthId = depthId;
    this.depthDef = DEPTHS.find((d) => d.id === depthId) || DEPTHS[0];
    this.practice = !!opts.practice;
    this.rng = mulberry32((Date.now() ^ (Math.random() * 0xffffff)) >>> 0);

    this.state = 'running';
    this.paused = false;
    this.t = 0;
    this.rowCursor = 0;
    this.rows.length = 0;
    this.factory.reset();
    this.zenith.hide();
    clearGateLabels();

    this.crowdLog = this.derived.startLog;
    this.startLog = this.crowdLog;
    this.peakLog = this.crowdLog;
    this.runDust = 0;
    this.gatesPassed = 0;
    this.judged = 0;
    this.feverTime = 0;
    this.feverCount = 0;
    this.resonance = 0;
    this.resonanceNeed = RUN.resonanceNeed;
    this.shields = this.derived.shields;
    this.shieldUsed = 0;
    this.missStreak = 0;
    this.consecutive = 0;
    this.speed = RUN.speedStart * this.derived.speedScale * this.depthDef.speed;
    this.progress = 0;
    this.distance = 0;
    this.swarmX = 0;
    this.swarmV = 0;
    this.input.reset();
    this.input.enabled = true;
    this._milestoneIndex = 0;
    this._lastGateMult = 1;
    this._lastUi = 0;
    this._hintTimer = opts.showHint ? 7.5 : 0;
    this._hintMoved = false;
    this._finaleT = 0;
    this._zenithT = 0;
    this._fovPunch = 0;
    this._damageFlash = 0;

    // initial rows
    let z = -46;
    for (let i = 0; i < 3 && i < RUN.rows; i++) {
      this.spawnRow(i, z);
      z -= RUN.spacing;
    }
    this.rowCursor = Math.min(3, RUN.rows);

    this.world.setDepth(this.depthDef);
    this.world.setMode('run');
    this.world.fovPunch = 0;
    this.app.backdrop.setMode('run');
    this.app.swarm.setDepth(this.depthDef);
    this.zenith.setDepth(this.depthDef);
    this.app.causeway.setDepth(this.depthDef);
    this.app.swarm.setLog(this.crowdLog);
    this.app.swarm.setX(0);
    this.ui.enterRun(this);
    this.audio.startRun(this.depthDef);
    this.audio.setIntensity(0.12);
    this._emit('start');
  }

  spawnRow(index, z) {
    const [opL, opR] = this.makePair(index);
    const vL = this.factory.acquire();
    const vR = this.factory.acquire();
    vL.configure(opL);
    vR.configure(opR);
    vL.setTransform(-RUN.laneX, 0, z);
    vR.setTransform(RUN.laneX, 0, z);
    vL.setReveal(0);
    vR.setReveal(0);
    this.rows.push({ index, z, ops: [opL, opR], visuals: [vL, vR], judged: false, removed: false, enterT: 0 });
  }

  rowProgress(index) { return clamp(index / RUN.rows, 0, 1); }

  makePair(index) {
    const rng = this.rng;
    const prog = this.rowProgress(index);
    const fixed = this.tutorialPair(index);
    if (fixed) return fixed;

    const lucky = this.derived.luck;
    const curseP = clamp(0.075 + prog * 0.09 + (this.depthDef.curse - 0.62) * 0.13 - this.derived.curseReduce, 0.015, 0.34);
    const blessing = index > 0 && index % 9 === 4;
    const make = () => this.makeOp(index, prog, lucky, blessing);
    let a = make();
    let b = make();
    if (a.type === 'curse' && b.type === 'curse') b = this.makeOp(index, prog, lucky, true, true);
    if (a.type === 'star' && b.type === 'star') b = this.makeOp(index, prog, lucky, true, true);
    if (blessing) {
      if (a.type === 'curse') a = this.makeOp(index, prog, lucky, true, true);
      if (b.type === 'curse') b = this.makeOp(index, prog, lucky, true, true);
    }
    if (a.type === 'curse' && b.type === 'curse') b = this.makeOp(index, prog, lucky, true, true);
    // hidden gate only in mist domains and never on curses
    if (this.depthDef.fog2 && index > 8 && rng() < 0.28) {
      const g = rng() < 0.5 ? a : b;
      if (g.type !== 'curse') g.hidden = true;
    }
    return [a, b];
  }

  tutorialPair(index) {
    if (this.save && this.save.seenTutorial) return null;
    const mk = (type, value, extra = {}) => this.buildOp(type, value, extra);
    if (index === 0) return [mk('mul', 2), mk('pct', 1.5)];
    if (index === 1) return [mk('star', 14), mk('mul', 2.5)];
    if (index === 2) return [mk('mul', 3), mk('shield', 1, { shield: 1, gain: 1.3 })];
    if (index === 3) return [mk('resonance', 1.5), mk('mul', 4)];
    if (index === 4) return [mk('fever', 1.8), mk('mul', 3.5)];
    return null;
  }

  makeOp(index, prog, lucky, blessing = false, forcePositive = false) {
    const rng = this.rng;
    const roll = rng();
    const curseP = forcePositive ? 0 : clamp(0.06 + prog * 0.08 + (this.depthDef.curse - 0.62) * 0.1 - this.derived.curseReduce, 0.01, 0.3);
    let type;
    if (roll < curseP) type = 'curse';
    else {
      const r = (roll - curseP) / (1 - curseP);
      if (blessing) {
        type = r < 0.55 ? 'mul' : r < 0.72 ? 'pct' : r < 0.86 ? 'resonance' : r < 0.94 ? 'fever' : 'shield';
      } else if (r < 0.5) type = 'mul';
      else if (r < 0.66) type = 'pct';
      else if (r < 0.765) type = 'star';
      else if (r < 0.85) type = 'resonance';
      else if (r < 0.915) type = 'fever';
      else if (r < 0.965) type = 'shield';
      else type = 'mul';
    }
    const rare = rng() < (0.055 + lucky) && (type === 'mul' || type === 'fever');
    const scale = this.derived.gateBonus * (1 + (this.depthId - 1) * 0.075);
    let value = 1;
    let extra = {};
    if (type === 'mul') {
      let base = 1.85 + rng() * 2.1 + prog * 1.9;
      if (rare) base *= 1.55;
      value = this.roundGate(base * scale);
    } else if (type === 'pct') {
      value = 1.22 + rng() * 0.52;
      value = this.roundGate(value * (1 + (scale - 1) * 0.75));
    } else if (type === 'resonance') {
      value = this.roundGate(1.55 * scale);
    } else if (type === 'fever') {
      value = this.roundGate((rare ? 2.3 : 1.8) * scale);
    } else if (type === 'shield') {
      value = 1;
      extra.shield = 1;
      extra.gain = this.roundGate(1.14 * scale);
    } else if (type === 'star') {
      extra.star = Math.round((7 + index * 2.3) * this.depthDef.reward * (0.8 + this.derived.luck * 2));
    } else if (type === 'curse') {
      value = 0.34 + rng() * 0.24;
      extra.comp = Math.round((8 + index * 3.1) * this.depthDef.reward);
    }
    return this.buildOp(type, value, extra, rare);
  }

  roundGate(v) {
    if (v < 3) return Math.round(v * 100) / 100;
    if (v < 6) return Math.round(v * 20) / 20;
    return Math.round(v * 10) / 10;
  }

  buildOp(type, value, extra = {}, rare = false) {
    const style = GATE_TYPES[type];
    let main = '';
    let sub = style.label;
    if (type === 'mul') main = `×${formatMult(value)}`;
    else if (type === 'pct') main = `+${Math.round((value - 1) * 100)}%`;
    else if (type === 'resonance') main = `×${formatMult(value)}`;
    else if (type === 'fever') main = `×${formatMult(value)}`;
    else if (type === 'shield') main = `+${extra.shield || 1}`;
    else if (type === 'star') main = `+${formatNum(extra.star || 10)}`;
    else if (type === 'curse') main = `×${formatMult(value)}`;
    if (rare) sub = `${style.label} ・ 稀`;
    if (type === 'star') sub = '星屑';
    if (type === 'shield') sub = '星環';
    if (type === 'curse') sub = `深淵 +${formatNum(extra.comp || 0)}`;
    const texture = makeGateLabel(main, sub, style.color);
    return {
      type, value, main, sub, color: style.color, deep: style.deep,
      texture, rare, hidden: false,
      star: extra.star || 0, comp: extra.comp || 0,
      shield: extra.shield || 0, gain: extra.gain || value,
      seed: Math.random(),
    };
  }

  update(dt) {
    if (this.state === 'idle' || this.paused) return;
    this.t += dt;
    const t = this.t;
    this.input.update(dt);

    // spring swarm
    const target = this.state === 'zenith' || this.state === 'finale' ? 0 : this.input.targetX;
    const k = 145, damping = 19.5;
    const acc = (target - this.swarmX) * k - this.swarmV * damping;
    this.swarmV += acc * dt;
    this.swarmX += this.swarmV * dt;
    this.swarmX = clamp(this.swarmX, -4.55, 4.55);
    if (Math.abs(this.swarmX) > 4.4) this.swarmV *= 0.4;

    if (this.state === 'running' || this.state === 'zenith' || this.state === 'finale' || this.state === 'collapse') {
      this.updateRows(dt, t);
      this.updateFever(dt);
    }

    if (this.state === 'running') {
      const prog = clamp(this.judged / RUN.rows, 0, 1);
      this.progress = prog;
      const speedBase = lerp(RUN.speedStart, RUN.speedEnd, Math.pow(prog, 1.28));
      let sp = speedBase * this.derived.speedScale * this.depthDef.speed;
      if (this.rowCursor <= 3) sp *= 0.82;
      if (this.feverTime > 0) sp *= 0.93;
      this.speed = damp(this.speed, sp, 3, dt);
      this.distance = this.judged * RUN.distancePerRow;

      this.spawnAhead();

      if (this.rowCursor >= RUN.rows && this.rows.length === 0) {
        this.beginZenith();
      }
    }

    if (this.state === 'zenith') this.updateZenith(dt);
    if (this.state === 'finale') {
      this._finaleT += dt;
      this.speed = damp(this.speed, 2, 2, dt);
      if (this._finaleT > 2.4 && !this._ending) this.finish('zenith');
    }
    if (this.state === 'collapse') {
      this._finaleT += dt;
      this.speed = damp(this.speed, 0, 2.5, dt);
      if (this._finaleT > 1.9 && !this._ending) this.finish('collapse');
    }

    if (this._hintTimer > 0) {
      if (!this._hintMoved && Math.abs(this.input.targetX) > 0.55) this._hintMoved = true;
      const cap = this._hintMoved ? 1.1 : 7.5;
      this._hintTimer = Math.min(this._hintTimer - dt, cap);
      this._hintTimer = Math.max(0, this._hintTimer);
    }
    this._fovPunch = Math.max(0, this._fovPunch - dt * 1.6);
    this._damageFlash = Math.max(0, this._damageFlash - dt * 1.4);

    // periodic UI snapshot
    if (t - this._lastUi > 0.05) {
      this._lastUi = t;
      this.ui.syncRun(this.getHud());
    }
    this.visual.swarmX = this.swarmX;
    this.visual.progress = this.progress;
    this.visual.fever = this.feverTime > 0 ? 1 : 0;
    this.visual.speed = this.speed;
    this.visual.lean = clamp(this.swarmV * 0.045, -0.55, 0.55);
    this.visual.speedSense = clamp((this.speed - 14) / 20, 0, 1);
    this.visual.fovPunch = this._fovPunch;
  }

  updateRows(dt, t) {
    const live = [];
    for (const row of this.rows) {
      if (!row.judged) {
        row.z += this.speed * dt;
      } else {
        row.z += this.speed * dt * 0.6;
        row.enterT += dt;
        if (row.enterT > 1.35) {
          for (const v of row.visuals) this.factory.release(v);
          continue;
        }
      }
      const reveal = smoothstep(-101, -76, row.z) * (row.z > -18 ? clamp((1.5 - row.z) / 19.5, 0, 1) : 1);
      for (let s = 0; s < 2; s++) {
        const v = row.visuals[s];
        const side = s === 0 ? -1 : 1;
        const sway = Math.sin(t * 0.7 + row.index * 1.7 + s * 2.2) * 0.09;
        v.setTransform(side * RUN.laneX, 0, row.z, sway);
        v.setReveal(reveal);
        v.update(dt, t);
        const op = row.ops[s];
        if (op.hidden && row.z > -28) {
          op.hidden = false;
          v.label.material.opacity = reveal;
          if (!row.revealed) {
            row.revealed = true;
            this.audio.shimmer();
            this.fx.spawn(new THREE.Vector3(side * RUN.laneX, 4.2, row.z), op.color, { count: 10, speed: 2.2, spread: 1.2, up: 0.4, size: 2, ttl: 0.8, gravity: 0 });
          }
        }
      }
      if (!row.judged && row.z >= 0) {
        this.judgeRow(row);
      }
      live.push(row);
    }
    this.rows = live;
  }

  spawnAhead() {
    while (this.rowCursor < RUN.rows) {
      const last = this.rows[this.rows.length - 1];
      if (!last || last.z < -105 + RUN.spacing) break;
      this.spawnRow(this.rowCursor, last.z - RUN.spacing);
      this.rowCursor++;
    }
  }

  judgeRow(row) {
    row.judged = true;
    const x = this.swarmX;
    const left = Math.abs(x - -RUN.laneX) <= RUN.captureHalf;
    const right = Math.abs(x - RUN.laneX) <= RUN.captureHalf;
    if (!left && !right) {
      this.onMiss(row, x);
      return;
    }
    const side = left && right ? (Math.abs(x + RUN.laneX) < Math.abs(x - RUN.laneX) ? 0 : 1) : left ? 0 : 1;
    const other = 1 - side;
    const op = row.ops[side];
    const v = row.visuals[side];
    const ov = row.visuals[other];
    v.pass();
    ov.shatter();
    this.applyOp(op, row, side);
    this.judged++;
    this.gatesPassed++;

    const gx = (side === 0 ? -1 : 1) * RUN.laneX;
    const pos = new THREE.Vector3(gx, 3.2, 0.3);
    this.fx.burst(pos, op.color, op.type === 'mul' ? 1.2 + Math.min(1.5, Math.log10(1 + this.gatesPassed) * 0.2) : 0.9);
    this.fx.ring(new THREE.Vector3(gx, 3.2, 0.2), op.color, op.rare ? 6.4 : 4.2, 0.8, side * 0.2);
    this.fx.spawn(new THREE.Vector3((other === 0 ? -1 : 1) * RUN.laneX, 3.2, 0.2), row.ops[other].color, {
      count: 16, speed: 5.5, spread: 1.4, up: 2.2, size: 2, ttl: 0.9, gravity: -3,
    });

    this.consecutive++;
    this.world.shake(op.type === 'mul' ? 0.17 : 0.1);
    this.world.addFlash(op.type === 'mul' ? 0.09 : 0.05);
    this._fovPunch = Math.min(3.5, this._fovPunch + (op.rare ? 2.4 : 0.8));
    this.audio.gate(this.gatesPassed, op, this.feverTime > 0);
    haptic(op.rare ? 'gateBig' : 'gate');
    this.ui.onGate(op, this.getHud(), side);
  }

  applyOp(op, row, side) {
    const fever = this.feverTime > 0 ? RUN.feverGain : 1;
    const type = op.type;
    if (type === 'mul' || type === 'pct' || type === 'resonance' || type === 'fever' || type === 'shield') {
      const eff = type === 'shield' ? op.gain : op.value;
      const applied = eff * fever;
      const before = this.crowdLog;
      this.crowdLog += Math.log10(applied);
      this._lastGateMult = applied;
      if (this.crowdLog > this.peakLog) this.peakLog = this.crowdLog;
      this.milestones(before, this.crowdLog);
    } else if (type === 'star') {
      const val = Math.round(op.star * (fever > 1 ? 1.5 : 1));
      this.runDust += val;
      this._lastGateMult = 1;
      this.ui.floatGain(`+${formatNum(val)} 星屑`, 'star');
      this.audio.star();
      haptic('star');
    } else if (type === 'curse') {
      const before = this.crowdLog;
      const factor = op.value;
      this.crowdLog += Math.log10(factor);
      this.runDust += op.comp;
      this._lastGateMult = factor;
      this.missStreak = 0;
      this.resonance = Math.max(0, this.resonance - 1);
      this.world.shake(0.32);
      this.world.addFlash(0.02);
      this._damageFlash = 1;
      this.audio.curse();
      haptic('curse');
      this.ui.floatGain(`深淵 +${formatNum(op.comp)}`, 'curse');
      this.ui.warn('深淵に触れた');
      if (this.crowdLog < this.peakLog) { /* peak stays */ }
      this.milestones(before, this.crowdLog);
      if (this.crowdLog < 0) this.tryShield();
    }

    if (type === 'star') this.resonance = Math.min(this.resonanceNeed, this.resonance + 0);
    if (type === 'mul' || type === 'pct') this.resonance = Math.min(this.resonanceNeed, this.resonance + 1);
    if (type === 'resonance') this.resonance = Math.min(this.resonanceNeed, this.resonance + 2);
    if (type === 'fever') {
      this.triggerFever(true);
      this.resonance = 0;
    }
    if (type === 'shield') {
      this.shields++;
      this.audio.shield();
      haptic('shield');
      this.ui.floatGain('星環 +1', 'shield');
    }
    if (this.resonance >= this.resonanceNeed && this.feverTime <= 0 && type !== 'fever') {
      this.triggerFever(false);
    }

    if (this.crowdLog > this.peakLog) this.peakLog = this.crowdLog;
    this.ui.syncRun(this.getHud());
  }

  milestones(before, after) {
    while (this._milestoneIndex < MILESTONES.length && after >= MILESTONES[this._milestoneIndex].log) {
      const m = MILESTONES[this._milestoneIndex];
      this._milestoneIndex++;
      if (before < m.log) {
        const bonus = Math.round(6 + m.log * 1.8);
        this.runDust += bonus;
        this.world.addFlash(0.16);
        this.world.shake(0.28);
        this.audio.milestone(m.log);
        haptic('gateBig');
        this.ui.announce('群衆、' + m.label + 'を超える', m.name, true);
        this.fx.ring(new THREE.Vector3(0, 2.2, 0), '#ffe6b8', 11, 1.1, 0);
        this.ui.punchNumber();
      }
    }
  }

  triggerFever(fromGate) {
    if (this.feverTime > 0) {
      this.feverTime = Math.max(this.feverTime, RUN.feverLength * 0.7);
      return;
    }
    this.feverTime = RUN.feverLength;
    this.feverCount++;
    this.resonance = 0;
    this.audio.fever();
    haptic('fever');
    this.world.addFlash(0.22);
    this.world.shake(0.34);
    this.ui.fever(true);
    this.ui.announce(fromGate ? '星門の加護' : '星脈満ちる', '星狂', true);
    this.fx.ring(new THREE.Vector3(0, 1.6, 0), '#ffe6b8', 13, 1.2, 0);
    this.fx.spawn(new THREE.Vector3(0, 2.5, 0), '#ffd79a', { count: 40, speed: 9, spread: 1.5, up: 3, size: 2.6, ttl: 1.4, gravity: -1 });
  }

  updateFever(dt) {
    if (this.feverTime > 0) {
      this.feverTime -= dt;
      if (this.feverTime <= 0) {
        this.feverTime = 0;
        this.feverJustEnded = 1;
        this.ui.fever(false);
        this.audio.feverEnd();
      }
    }
    this.feverJustEnded = Math.max(0, this.feverJustEnded - dt * 0.8);
  }

  onMiss(row, x) {
    this.judged++;
    this.gatesPassed += 0;
    this.consecutive = 0;
    this._lastGateMult = 1;
    this.missStreak++;
    this.resonance = Math.max(0, this.resonance - 2);
    this.ui.miss(this.getHud());
    this.audio.miss();
    haptic('warn');
    this.world.shake(0.08);
    this.fx.spawn(new THREE.Vector3(x, 2.6, -1), '#8ff', { count: 8, speed: 2, spread: 0.4, up: 0.4, size: 1.6, ttl: 0.6, gravity: 0 });
    if (this.missStreak >= 3) {
      this.missStreak = 0;
      this.crowdLog += Math.log10(0.5);
      this.world.shake(0.3);
      this._damageFlash = 1;
      this.ui.warn('空振り三度、群衆が散る');
      this.audio.curse();
      if (this.crowdLog < 0) this.tryShield();
    }
  }

  tryShield() {
    if (this.shields > 0) {
      this.shields--;
      this.shieldUsed++;
      this.crowdLog = Math.max(Math.log10(2), this.crowdLog + 1.3);
      this.world.addFlash(0.3);
      this.world.shake(0.4);
      this.audio.shieldBreak();
      haptic('shield');
      this.ui.announce('星環が砕けた', '守護', false);
      this.ui.fever(this.feverTime > 0);
      return;
    }
    this.collapse();
  }

  collapse() {
    if (this.state !== 'running' && this.state !== 'zenith') return;
    this.state = 'collapse';
    this._finaleT = 0;
    this.peakLog = Math.max(this.peakLog, this.crowdLog);
    this.input.enabled = false;
    this.audio.collapse();
    haptic('collapse');
    this.world.shake(0.6);
    this.world.addFlash(0.08);
    this.ui.collapse();
    this.fx.spawn(new THREE.Vector3(this.swarmX, 2.2, 0), '#ff6f88', { count: 50, speed: 6, spread: 2.2, up: 2.4, size: 2.6, ttl: 1.8, gravity: -3.5 });
    this.fx.ring(new THREE.Vector3(this.swarmX, 2, 0), '#ff6f88', 8, 1.2, 0);
    this.zenith.hide();
  }

  beginZenith() {
    if (this.state !== 'running') return;
    this.state = 'zenith';
    this._zenithT = 0;
    this.progress = 1;
    this.input.enabled = false;
    this.zenith.show(-175);
    this.zenith.setIntensity(0.9);
    this.zenith.targetOpen = 1;
    this.audio.zenithApproach();
    this.ui.announce('天頂門、開く', '天頂', true);
    this.ui.syncRun(this.getHud());
  }

  updateZenith(dt) {
    this._zenithT += dt;
    const T = 6.2;
    const t = clamp(this._zenithT / T, 0, 1);
    const e = Math.pow(t, 1.8);
    const z = lerp(-175, 8, e);
    this.zenith.group.position.z = z;
    this.zenith.group.scale.setScalar(lerp(0.55, 1.05, e));
    this.zenith.rotation = 0;
    this.zenith.setIntensity(0.9 + e * 0.7);
    this.world.addFlash(e * 0.01);
    this.world.shake(e * 0.03);
    if (t > 0.62 && !this._zenithCharge) {
      this._zenithCharge = true;
      this.audio.zenithCharge();
    }
    if (t > 0.86) this.world.shake(0.04);
    if (t >= 1) {
      this._zenithCharge = false;
      this.finale();
    }
    this.ui.syncRun(this.getHud());
  }

  finale() {
    if (this.state === 'finale') return;
    this.state = 'finale';
    this._finaleT = 0;
    const mult = 120 + this.depthId * 30;
    this.crowdLog += Math.log10(mult);
    if (this.crowdLog > this.peakLog) this.peakLog = this.crowdLog;
    this._lastGateMult = mult;
    this.world.addFlash(0.85);
    this.world.shake(0.75);
    this.audio.zenith();
    haptic('zenith');
    this.fx.ring(new THREE.Vector3(0, 7, 0), '#fff2d0', 26, 1.6, 0);
    this.fx.ring(new THREE.Vector3(0, 7, 0), '#ffcf8a', 18, 1.1, 0);
    this.fx.ring(new THREE.Vector3(0, 7, 0), '#8fe6ff', 32, 2.1, 0);
    this.fx.spawn(new THREE.Vector3(0, 6, 0), '#ffe6b8', { count: 90, speed: 18, spread: 3, up: 2, size: 3.2, ttl: 2.2, gravity: -1.2 });
    this.fx.spawn(new THREE.Vector3(0, 4, 0), '#ffffff', { count: 40, speed: 12, spread: 2, up: 1, size: 2, ttl: 1.4, gravity: 0 });
    this.ui.finale();
    this.ui.syncRun(this.getHud());
    this.zenith.targetOpen = 1.4;
    this.milestones(this.crowdLog - 3, this.crowdLog);
  }

  grade() {
    const log = this.peakLog;
    const base = 16 + this.depthId * 2;
    if (this.state === 'collapse' || this._ending === 'collapse') return 'D';
    if (log >= base + 9) return 'S';
    if (log >= base + 5) return 'A';
    if (log >= base) return 'B';
    return 'C';
  }

  finish(reason) {
    if (this._ending) return;
    this._ending = reason;
    this.input.enabled = false;
    const grade = this.grade();
    const reward = rewardForRun({
      peakLog: this.peakLog, gates: this.gatesPassed, fever: this.feverCount,
      zenith: reason === 'zenith', depthId: this.depthId, runDust: this.runDust, grade,
    });
    const result = {
      reason,
      depthId: this.depthId,
      peakLog: this.peakLog,
      startLog: this.startLog,
      crowdLog: this.crowdLog,
      distance: Math.round(this.judged * RUN.distancePerRow),
      gates: this.gatesPassed,
      fever: this.feverCount,
      runDust: this.runDust,
      reward,
      grade,
      shields: this.shields,
      shieldUsed: this.shieldUsed,
    };
    this.state = 'ended';
    this.rows.length = 0;
    this.factory.reset();
    this.zenith.targetOpen = 0;
    this.app.onRunEnd(result);
  }

  retreat() {
    if (this.state !== 'running' && this.state !== 'zenith') return;
    this.peakLog = Math.max(this.peakLog, this.crowdLog);
    this.finish('retreat');
  }

  pause(on) {
    this.paused = !!on;
    this.input.enabled = !on && (this.state === 'running' || this.state === 'zenith');
    if (on) this.input.reset();
  }

  getHud() {
    return {
      crowdLog: this.crowdLog,
      peakLog: this.peakLog,
      progress: this.progress,
      distance: Math.round(this.judged * RUN.distancePerRow),
      resonance: this.resonance,
      resonanceNeed: this.resonanceNeed,
      fever: this.feverTime > 0,
      feverTime: this.feverTime,
      shields: this.shields,
      runDust: this.runDust,
      mult: this._lastGateMult,
      speed: this.speed,
      state: this.state,
      depthId: this.depthId,
      hint: this._hintTimer > 0,
    };
  }

  getVisualState() {
    return this.visual;
  }

  _emit(name, payload) {
    if (this.app && this.app.onRunEvent) this.app.onRunEvent(name, payload);
  }
}
