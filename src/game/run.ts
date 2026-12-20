// ---------------------------------------------------------------
// run — the stage state machine: rows, collisions, combo, finale
// ---------------------------------------------------------------
import * as THREE from 'three';
import type { Stage } from '../render/stage';
import type { Swarm } from '../render/swarm';
import type { Track } from '../render/track';
import type { Particles } from '../render/particles';
import type { FX } from '../render/fx';
import { GateRow, Hazard, Pickup, type GateEffect, type HazardKind } from '../render/props';
import { Wall } from '../render/wall';
import { audio } from '../core/audio';
import { HAP } from '../core/haptics';
import { clamp, rand, chance, fmtBig } from '../core/util';
import * as B from './balance';
import type { SaveData } from '../core/save';

export type RunPhase = 'idle' | 'intro' | 'running' | 'impact' | 'done';

export interface ClearResult {
  stage: number;
  dealt: number;
  leftover: number;
  shards: number;
  chainMax: number;
  gates: number;
}
export interface FailResult {
  stage: number;
  power: number;
  shards: number;
  chainMax: number;
  gates: number;
}

export interface RunCallbacks {
  onPower(p: number, delta: number): void;
  onChain(chain: number, fever: boolean): void;
  onShards(v: number, gain: number): void;
  onProgress(p: number): void;
  onStageIntro(stage: number, boss: boolean): void;
  onDash(cd: number, ready: boolean): void;
  onFirstGate(): void;
}

interface Row {
  z: number;
  kind: 'gate' | 'hazard' | 'pickups';
  gate?: GateRow;
  hazard?: Hazard;
}

export class Run {
  phase: RunPhase = 'idle';
  stage = 1;
  power = 10;
  chain = 0;
  chainMax = 0;
  shards = 0;
  gatesPassed = 0;
  boss = false;

  private cb: RunCallbacks;
  private stage3: Stage;
  private swarm: Swarm;
  private track: Track;
  private particles: Particles;
  private fx: FX;
  private save: SaveData;
  private onCleared: (r: ClearResult) => void;
  private onFailed: (r: FailResult) => void;

  private rows: Row[] = [];
  private wallZ = 0;
  private wall: Wall | null = null;
  private gatePool: GateRow[] = [];
  private hazardPool: Hazard[] = [];
  private pickupPool: Pickup[] = [];
  private activePickups: Pickup[] = [];

  px = 0;
  pz = 0;
  private prevPz = 0;
  private lean = 0;
  private speed = 14;
  private dashT = 0;
  private dashCd = 0;
  private iframe = 0;
  private chainT = 0;
  private fever = false;
  private elapsed = 0;
  private introT = 0;
  private finishT = 0;
  private finishKind: 'clear' | 'fail' = 'clear';
  private pendingDelta = 0;
  private wallArmed = false;
  private firstGateDone = false;
  private clearResult: ClearResult | null = null;
  private failResult: FailResult | null = null;
  private lastDashReady = true;

  constructor(deps: {
    stage: Stage; swarm: Swarm; track: Track; particles: Particles; fx: FX;
    cb: RunCallbacks; save: SaveData;
    onCleared: (r: ClearResult) => void; onFailed: (r: FailResult) => void;
  }) {
    this.stage3 = deps.stage;
    this.swarm = deps.swarm;
    this.track = deps.track;
    this.particles = deps.particles;
    this.fx = deps.fx;
    this.cb = deps.cb;
    this.save = deps.save;
    this.onCleared = deps.onCleared;
    this.onFailed = deps.onFailed;
    for (let i = 0; i < 16; i++) {
      const g = new GateRow();
      g.group.visible = false;
      deps.stage.scene.add(g.group);
      this.gatePool.push(g);
    }
    for (let i = 0; i < 8; i++) {
      const h = new Hazard();
      h.group.visible = false;
      deps.stage.scene.add(h.group);
      this.hazardPool.push(h);
    }
    for (let i = 0; i < 72; i++) {
      const p = new Pickup();
      p.group.visible = false;
      deps.stage.scene.add(p.group);
      this.pickupPool.push(p);
    }
  }

  // ---------- lifecycle ----------
  start(stage: number): void {
    const s = this.save;
    this.stage = stage;
    this.boss = B.isBossStage(stage);
    this.power = Math.round(B.startPower(s.upgrades[0]) * B.prismPowerMult(s.prisms) * B.achvMult(s.achv));
    this.chain = 0;
    this.chainMax = 0;
    this.shards = 0;
    this.gatesPassed = 0;
    this.px = 0;
    this.pz = 0;
    this.prevPz = 0;
    this.lean = 0;
    this.dashT = 0;
    this.dashCd = 0;
    this.iframe = 0;
    this.chainT = 0;
    this.fever = false;
    this.elapsed = 0;
    this.introT = 0;
    this.finishT = 0;
    this.wallArmed = false;
    this.firstGateDone = false;
    this.pendingDelta = 0;
    this.clearResult = null;
    this.failResult = null;
    this.lastDashReady = true;
    this.fx.setFever(false);
    this.generate();
    this.phase = 'intro';
    this.cb.onPower(this.power, 0);
    this.cb.onChain(0, false);
    this.cb.onShards(0, 0);
    this.cb.onProgress(0);
    this.cb.onStageIntro(stage, this.boss);
    audio.setIntensity(0.12);
    audio.setMode('run');
    audio.flourish(0, true);
    this.swarm.setPower(this.power, s.prisms);
  }

  /** build the row layout for this stage */
  private generate(): void {
    for (const r of this.rows) {
      if (r.gate) r.gate.group.visible = false;
      if (r.hazard) r.hazard.group.visible = false;
    }
    for (const p of this.activePickups) p.group.visible = false;
    this.activePickups = [];
    if (this.wall) {
      this.wall.group.visible = false;
      this.stage3.scene.remove(this.wall.group);
      this.wall.dispose();
      this.wall = null;
    }
    this.rows = [];

    const s = this.save;
    const rows = B.rowCount(this.stage, s.upgrades[6]);
    const spacing = () => rand(11.5, 14.5);
    let z = 26;
    let lastWasHazard = false;
    const hazardChance = this.stage < 3 ? 0 : Math.min(0.3, 0.14 + this.stage * 0.006);
    const tut = s.tut === 0;

    for (let i = 0; i < rows; i++) {
      z += spacing();
      const isLast = i === rows - 1;
      let kind: Row['kind'] = 'gate';
      if (!tut && !isLast) {
        const roll = Math.random();
        if (roll < hazardChance && !lastWasHazard && i > 1) kind = 'hazard';
        else if (roll < hazardChance + 0.2) kind = 'pickups';
      }
      lastWasHazard = kind === 'hazard';

      if (kind === 'gate') {
        const g = this.gatePool.find((x) => !x.group.visible) ?? this.gatePool[0];
        const [eL, eR] = this.rollGates();
        g.reset(z, eL, eR);
        this.rows.push({ z, kind, gate: g });
      } else if (kind === 'hazard') {
        const h = this.hazardPool.find((x) => !x.group.visible) ?? this.hazardPool[0];
        h.reset(z, this.rollHazard(), this.stage);
        this.rows.push({ z, kind, hazard: h });
      } else {
        this.spawnPickupArc(z);
        this.rows.push({ z, kind });
      }
    }
    this.wallZ = z + 46;
    this.wall = new Wall(this.wallZ, B.wallHP(this.stage), this.boss);
    this.stage3.scene.add(this.wall.group);
  }

  private rollHazard(): HazardKind {
    const st = this.stage;
    const r = Math.random();
    if (st >= 10 && r < 0.3) return 'sweeper';
    if (st >= 5 && r < 0.62) return 'rotor';
    return 'blocker';
  }

  private spawnPickupArc(z: number): void {
    const n = 3 + Math.floor(Math.random() * 3);
    const x0 = rand(-4.2, 4.2);
    const x1 = clamp(x0 + rand(-3, 3), -4.6, 4.6);
    const arc = chance(0.4);
    const value = Math.max(1, Math.round((1 + this.stage * 0.35) * B.shardMult(this.save.upgrades[2])));
    for (let k = 0; k < n; k++) {
      const p = this.pickupPool.find((x) => !x.used);
      if (!p) return;
      const t = n === 1 ? 0.5 : k / (n - 1);
      const x = x0 + (x1 - x0) * t;
      const y = arc ? 1.1 + Math.sin(t * Math.PI) * 1.5 : 1.15;
      p.reset(x, z + (t - 0.5) * 2.2, y, value);
      this.activePickups.push(p);
    }
  }

  private rollGates(): [GateEffect, GateEffect] {
    const luck = B.luckTier(this.save.upgrades[1]);
    const st = this.stage;
    const makeGood = (): GateEffect => {
      const r = Math.random();
      let mul: number;
      let elite = false;
      if (r < luck.x4) { mul = 4; elite = true; }
      else if (r < luck.x4 + luck.x3) mul = 3;
      else if (r < luck.x4 + luck.x3 + 0.42) mul = 2;
      else mul = 1.5;
      return { label: fmtMul(mul), mul, positive: true, elite };
    };
    const makeBad = (): GateEffect => {
      const opts = [0.5, 0.6, 0.7];
      let mul = opts[Math.floor(Math.random() * opts.length)];
      mul = Math.max(mul, luck.badFloor);
      return { label: fmtMul(mul), mul, positive: false, elite: false };
    };
    const bothGood = st >= 7 && chance(0.14);
    const bothBad = st >= 10 && chance(0.09);
    const g1 = makeGood();
    const g2 = makeGood();
    const b1 = makeBad();
    const b2 = makeBad();
    let l: GateEffect, r: GateEffect;
    if (bothGood) {
      const first = chance(0.5);
      l = first ? g1 : g2;
      r = first ? g2 : g1;
    } else if (bothBad) {
      const firstLesser = chance(0.5);
      const hi = b1.mul >= b2.mul ? b1 : b2;
      const lo = hi === b1 ? b2 : b1;
      l = firstLesser ? hi : lo;
      r = firstLesser ? lo : hi;
    } else if (chance(0.5)) {
      l = g1; r = b1;
    } else {
      l = b1; r = g1;
    }
    return [l, r];
  }

  // ---------- per-frame ----------
  update(rawDt: number, inputTargetX: number, tapQueued: boolean): void {
    const dt = rawDt * this.fx.timeScale;
    this.elapsed += rawDt;
    this.fx.update(rawDt, this.elapsed);

    if (this.phase === 'idle' || this.phase === 'done') {
      this.swarm.group.position.set(0, 1.05, 0);
      this.swarm.update(this.elapsed, rawDt, 0, 0);
      this.stage3.updateSky(this.elapsed, 0);
      this.track.update(this.elapsed, rawDt, this.intensity());
      this.particles.update(dt);
      if (this.wall) this.wall.update(dt, this.elapsed);
      return;
    }

    if (this.phase === 'intro') {
      this.introT += rawDt;
      if (this.introT > 1.35) this.phase = 'running';
      this.swarm.group.position.set(0, 1.05, 0);
      this.swarm.update(this.elapsed, rawDt, 0, 0);
      this.stage3.updateSky(this.elapsed, 0.3);
      this.track.update(this.elapsed, rawDt, this.intensity());
      this.particles.update(dt);
      if (this.wall) this.wall.update(dt, this.elapsed);
      for (const r of this.rows) r.gate?.update(rawDt, this.elapsed);
      this.fx.follow(0, 0, 0, rawDt, { dash: 0, fever: false, powerLift: 0 });
      return;
    }

    if (this.phase === 'impact') {
      this.finishT += rawDt;
      this.particles.update(dt);
      if (this.wall) this.wall.update(dt, this.elapsed);
      this.stage3.updateSky(this.elapsed, 0.5);
      this.track.update(this.elapsed, rawDt, 0.9);
      this.swarm.group.position.set(this.px, 1.05, this.pz);
      this.swarm.update(this.elapsed, dt, this.lean, 0.8);
      this.fx.follow(this.px, this.pz, this.lean, rawDt, { dash: 0, fever: this.fever, powerLift: this.powerLift() });
      if (this.finishT > (this.finishKind === 'clear' ? 1.7 : 1.35)) {
        if (this.finishKind === 'clear' && this.clearResult) {
          this.phase = 'done';
          this.cb.onProgress(1);
          const r = this.clearResult;
          this.clearResult = null;
          this.onCleared(r);
        } else if (this.finishKind === 'fail' && this.failResult) {
          this.phase = 'done';
          const r = this.failResult;
          this.failResult = null;
          this.onFailed(r);
        }
      }
      return;
    }

    // ---- running ----
    this.updateGameplay(dt, rawDt, inputTargetX, tapQueued);
    this.particles.update(dt);
    this.stage3.updateSky(this.elapsed, this.speedNorm());
    this.track.update(this.elapsed, rawDt, this.intensity());
    for (const r of this.rows) r.gate?.update(rawDt, this.elapsed);
    for (const r of this.rows) r.hazard?.update(this.elapsed);
    if (this.wall) this.wall.update(dt, this.elapsed);
    this.fx.follow(this.px, this.pz, this.lean, rawDt, {
      dash: this.dashT > 0 ? this.dashT / 0.45 : 0,
      fever: this.fever,
      powerLift: this.powerLift(),
    });
    const ready = this.dashCd <= 0;
    if (ready !== this.lastDashReady) {
      this.lastDashReady = ready;
      this.cb.onDash(this.dashCd, ready);
    } else if (!ready) {
      this.cb.onDash(this.dashCd, false);
    }
  }

  private updateGameplay(dt: number, rawDt: number, inputTargetX: number, tapQueued: boolean): void {
    const s = this.save;
    // forward motion
    let spd = B.runSpeed(this.stage, s.upgrades[6]);
    if (this.dashT > 0) {
      this.dashT -= rawDt;
      spd *= 2.9;
      if (this.iframe < 0.2) this.iframe = 0.2;
    }
    if (this.dashCd > 0) this.dashCd = Math.max(0, this.dashCd - rawDt);
    this.speed = spd;
    this.prevPz = this.pz;
    this.pz += spd * dt;

    // dash trigger (tap anywhere once unlocked)
    if (tapQueued && this.dashCd <= 0) {
      this.dashCd = 5;
      this.dashT = 0.45;
      HAP.big();
      audio.play('swipe-fast-firm', { gain: 0.9, rate: 1.1 });
      audio.play('digital-power-up', { gain: 0.5, rate: 1.15 });
      audio.play('zip-out-medium', { gain: 0.4, rate: 1.2 });
      this.fx.addTrauma(0.22);
      this.fx.ring(this.px, 1.1, this.pz + 1.5, 0x41f5ff, 1, 7, 0.45);
      this.particles.burst(this.px, 1.1, this.pz, 26, { color: 0x9be9ff, speed: 9, size: 1.6, life: 0.5, drag: 3.5, sprite: 3 });
    }

    // lateral spring toward input
    const prevX = this.px;
    this.px += (inputTargetX - this.px) * (1 - Math.exp(-11 * dt));
    const vx = (this.px - prevX) / Math.max(dt, 1e-4);
    this.lean += (clamp(vx / 9, -1, 1) - this.lean) * (1 - Math.exp(-9 * dt));

    if (this.iframe > 0) this.iframe -= rawDt;

    // chain timer
    if (this.chain > 0) {
      this.chainT -= rawDt;
      if (this.chainT <= 0) this.setChain(0);
    }

    this.swarm.group.position.set(this.px, 1.05 + Math.sin(this.elapsed * 5) * 0.05, this.pz);
    this.swarm.update(this.elapsed, rawDt, this.lean, this.speedNorm());

    // ---- crossings (prevPz → pz) ----
    const crossed = (z: number) => this.prevPz < z && this.pz >= z;
    for (const row of this.rows) {
      if (row.kind === 'gate' && row.gate && !row.gate.used && crossed(row.z)) {
        row.gate.used = true;
        const side = this.px < 0 ? row.gate.left : row.gate.right;
        side.cross();
        this.applyGate(side.eff, side === row.gate.left ? -1 : 1);
      } else if (row.kind === 'hazard' && row.hazard && !row.hazard.used && crossed(row.z)) {
        if (row.hazard.hits(this.px, this.elapsed, 0.6)) {
          if (this.dashT > 0) {
            row.hazard.used = true;
            row.hazard.group.visible = false;
            const gain = Math.max(2, Math.round(3 + this.stage * 0.6));
            this.addShards(gain);
            this.fx.popup(`+${gain}`, 'gold', rand(-40, 40));
            this.fx.addTrauma(0.3);
            this.fx.ring(this.px, 1.4, row.z, 0xffd23f, 1, 8, 0.5);
            this.particles.burst(this.px, 1.5, row.z, 30, { color: 0xffd23f, speed: 10, size: 1.8, life: 0.6 });
            audio.play('boom-hit-soft', { gain: 0.85, rate: 1.1 });
            HAP.smash();
          } else if (this.iframe <= 0) {
            this.takeDamage();
          }
        }
      }
      if (row.hazard && !row.hazard.used && this.pz > row.z + 2) row.hazard.used = true;
    }

    // ---- pickups ----
    const magR = B.magnetRadius(s.upgrades[3]);
    for (let i = 0; i < this.activePickups.length; i++) {
      const p = this.activePickups[i];
      if (!p.used) {
        this.activePickups.splice(i, 1);
        i--;
        continue;
      }
      if (!p.collecting) {
        const dx = p.group.position.x - this.px;
        const dz = p.group.position.z - this.pz;
        const d = Math.hypot(dx, dz);
        if (d < magR || Math.abs(dz) < 1.4) p.beginCollect(new THREE.Vector3(this.px, 1.2, this.pz));
      }
      if (p.update(dt, this.elapsed)) {
        const v = p.value;
        this.addShards(v);
        this.particles.burst(p.group.position.x, 1.2, p.group.position.z, 8, {
          color: 0x7df3ff, speed: 4.5, size: 1.3, life: 0.45, drag: 4, sprite: 1,
        });
        audio.play(v <= 3 ? 'pop-medium-out' : 'money-coin-drop', {
          gain: 0.5, rate: rand(0.94, 1.18),
          pan: clamp(-p.group.position.x / 8, -0.7, 0.7),
        });
        HAP.tick();
        this.activePickups.splice(i, 1);
        i--;
      }
    }

    // ---- wall approach & impact ----
    if (this.wall && !this.wallArmed && this.pz > this.wallZ - 52) {
      this.wallArmed = true;
      audio.armWallRiser();
      audio.play('notification-attention-clear', { gain: 0.45, delay: 0.1 });
      audio.setIntensity(1);
      this.fx.addTrauma(0.12);
    }
    if (this.wall && !this.wall.broken && crossed(this.wallZ - 1.2)) {
      this.hitWall();
      return;
    }

    audio.setIntensity(this.intensity());
    this.cb.onProgress(clamp(this.pz / this.wallZ, 0, 1));
    if (this.pendingDelta !== 0) {
      this.cb.onPower(this.power, this.pendingDelta);
      this.pendingDelta = 0;
    }
  }

  // ---------- events ----------
  private applyGate(eff: GateEffect, side: -1 | 1): void {
    const s = this.save;
    this.gatesPassed++;
    const pan = -side * 0.35;
    if (eff.positive) {
      const per = B.chainPer(s.upgrades[4]);
      const capB = B.chainCap(s.upgrades[4]);
      const bonus = 1 + Math.min(capB, this.chain * per) + (this.fever ? 0.15 : 0);
      const applied = 1 + (eff.mul - 1) * bonus;
      const before = this.power;
      this.power *= applied;
      this.pendingDelta += this.power - before;
      this.setChain(this.chain + 1);
      this.chainMax = Math.max(this.chainMax, this.chain);

      const chainN = this.chain;
      audio.play('whoosh-fast-medium', { gain: 0.7, rate: 0.94 + Math.min(chainN, 20) * 0.03, pan });
      audio.play('tone-ding-high', { gain: 0.38, rate: 1 + Math.min(chainN, 20) * 0.05, pan, delay: 0.03 });
      if (eff.elite) {
        audio.play('sting-bright-short', { gain: 0.75, pan });
        audio.play('bass-808-short', { gain: 0.6 });
        HAP.big();
      } else if (applied < 1.6) {
        audio.play('swish-soft', { gain: 0.45, rate: 1 + Math.min(chainN, 20) * 0.03, pan, delay: 0.02 });
        HAP.gate();
      } else if (applied >= 2.6) {
        audio.play('boom-hit-soft', { gain: 0.55, rate: 1.15 });
        HAP.big();
      } else {
        HAP.gate();
      }
      if (chainN > 0 && chainN % 5 === 0) {
        audio.play('shimmer-short-sparkle', { gain: 0.5, rate: 1 + Math.min(chainN, 30) * 0.02 });
      }

      const label = applied >= 10 ? fmtBig(applied) : `×${applied.toFixed(applied >= 3 ? 2 : 1)}`;
      const cls = applied >= 3 ? 'crit' : applied >= 2 ? 'gold' : 'cyan';
      this.fx.popup(label, cls, -side * 52);
      const col = eff.elite ? 0xffd23f : 0x41f5ff;
      const gx = side * 3.3;
      this.particles.burst(gx, 1.7, this.rows.find((r) => r.gate && r.gate.used)?.z ?? this.pz, 22, {
        color: col, color2: 0xffffff, speed: 8, size: 1.7, life: 0.55, drag: 3.2, sprite: 1,
      });
      this.fx.ring(gx, 1.4, this.pz + 1, col, 0.8, 7, 0.5);
      this.fx.addTrauma(Math.min(0.4, 0.12 + applied * 0.03));
      if (applied >= 4) this.fx.flash('rgba(255,240,190,0.85)');
      if (!this.firstGateDone) {
        this.firstGateDone = true;
        this.cb.onFirstGate();
      }
    } else {
      const before = this.power;
      this.power = Math.max(1, this.power * eff.mul);
      this.pendingDelta += this.power - before;
      this.setChain(0);
      this.fx.popup(eff.label, 'red', -side * 52);
      audio.play('faller-1s-strong', { gain: 0.75, rate: rand(0.95, 1.08), pan });
      audio.play('whoosh-medium-hard', { gain: 0.5, rate: 0.8, pan, delay: 0.05 });
      HAP.hit();
      const gx = side * 3.3;
      this.particles.burst(gx, 1.7, this.pz + 1, 16, { color: 0xff4d6a, speed: 6, size: 1.5, life: 0.5, sprite: 2 });
      this.fx.addTrauma(0.18);
      this.swarm.setFlash(0.7);
      window.setTimeout(() => this.swarm.setFlash(0), 240);
    }
    this.cb.onPower(this.power, 0);
  }

  private setChain(v: number): void {
    this.chain = v;
    const fever = v >= 20;
    if (fever !== this.fever) {
      this.fever = fever;
      this.fx.setFever(fever);
      if (fever) {
        this.fx.popup('FEVER!', 'crit', 0);
        audio.setIntensity(1);
        audio.play('bass-sub-drop-medium', { gain: 0.9 });
        audio.play('riser-1s-strong', { gain: 0.5, rate: 1.25 });
        HAP.big();
        this.fx.addTrauma(0.3);
        this.fx.ring(this.px, 1.2, this.pz + 3, 0xffd23f, 1, 12, 0.7);
        this.particles.burst(this.px, 1.3, this.pz + 2, 40, { color: 0xffd23f, color2: 0xffffff, speed: 12, size: 2, life: 0.8, sprite: 1 });
      } else {
        HAP.tick();
      }
    }
    this.cb.onChain(v, fever);
  }

  private takeDamage(): void {
    const loss = B.dmgTaken(this.save.upgrades[5]);
    const before = this.power;
    this.power = Math.max(1, this.power * (1 - loss));
    this.pendingDelta += this.power - before;
    this.iframe = 0.95;
    if (this.chain > 0) this.setChain(0);
    this.fx.dmg();
    this.fx.addTrauma(0.55);
    this.fx.popup(`−${Math.round(loss * 100)}%`, 'red', rand(-30, 30));
    this.swarm.setFlash(1);
    window.setTimeout(() => this.swarm.setFlash(0), 320);
    audio.play('impact-deep-hard', { gain: 1, rate: rand(0.92, 1.04) });
    audio.play('bass-808-short', { gain: 0.7 });
    HAP.hit();
    this.particles.burst(this.px, 1.2, this.pz + 0.5, 26, {
      color: 0xff4d6a, color2: 0xff9a3d, speed: 8, size: 1.8, life: 0.55, drag: 3, sprite: 2,
    });
    this.fx.ring(this.px, 1.2, this.pz, 0xff4d6a, 1, 6, 0.4);
    this.cb.onPower(this.power, 0);
  }

  private addShards(v: number): void {
    this.shards += v;
    this.cb.onShards(this.shards, v);
  }

  private powerLift(): number {
    return clamp(Math.log10(Math.max(10, this.power)) / 18, 0, 1);
  }
  private speedNorm(): number {
    return clamp((this.speed - 12) / 26, 0, 1);
  }
  private intensity(): number {
    const prog = this.wallArmed ? 0.92 : clamp((this.pz / Math.max(1, this.wallZ)) * 0.7, 0, 0.75);
    const chainI = clamp(this.chain / 24, 0, 1) * 0.3;
    return clamp(prog + chainI + (this.fever ? 0.2 : 0), 0, 1);
  }

  // ---------- wall finale ----------
  private hitWall(): void {
    if (!this.wall || this.phase !== 'running') return;
    this.phase = 'impact';
    this.finishT = 0;
    const s = this.save;
    const brk = B.wallBreak(s.upgrades[7]);
    const hpBefore = this.wall.hp;
    const dealtCapped = Math.min(this.power, hpBefore / brk);
    const dealt = dealtCapped * brk;
    const leftover = Math.max(0, this.power - dealtCapped);

    const hits = this.wall.damage(dealt);
    this.fx.addTrauma(0.9);
    HAP.smash();
    audio.play('cinematic-slam-big', { gain: 1 });
    audio.play('boom-hit-strong', { gain: 0.95, rate: 0.96 });
    audio.play('bass-sub-drop-short', { gain: 0.9 });
    this.fx.flash('rgba(255,240,200,1)');
    this.fx.ring(this.px, 1.6, this.wallZ - 1, 0xffd23f, 1.5, 16, 0.7);
    this.particles.burst(this.px, 1.6, this.wallZ - 0.5, 60, {
      color: 0xffd23f, color2: 0xff4d6a, speed: 13, size: 2.4, life: 0.8, drag: 2.4, grav: -4,
    });
    for (const p of hits.positions) {
      this.particles.burst(p.x, p.y, p.z, 8, { color: 0xff9a3d, speed: 6, size: 1.6, life: 0.6, sprite: 2 });
    }
    if (hits.destroyed > 0) audio.play('impact-medium-firm', { gain: 0.7, rate: rand(0.95, 1.08) });

    if (dealt >= hpBefore - 1e-9) {
      // ---- BREAK ----
      this.finishKind = 'clear';
      this.wall.breakWall();
      this.fx.hitstop(0.16, 0.05);
      this.pz = this.wallZ + 6;
      this.swarm.group.position.z = this.pz;
      this.finishT = -0.3;
      window.setTimeout(() => {
        audio.play('cinematic-drum-big', { gain: 1 });
        audio.play('money-coins-pour', { gain: 0.8, delay: 0.25 });
        audio.play('sting-tech-long', { gain: 0.75, bus: 'ui' });
        audio.flourish(0, true);
        HAP.smash();
        this.fx.flash('rgba(255,255,255,1)');
        this.fx.addTrauma(0.7);
        this.particles.burst(this.px, 1.5, this.pz + 4, 90, {
          color: 0xffffff, color2: 0x41f5ff, speed: 16, size: 2.6, life: 1.1, drag: 2, sprite: 3,
        });
        this.fx.ring(this.px, 1.5, this.pz + 3, 0x41f5ff, 2, 26, 1.1);
        this.fx.ring(this.px, 1.5, this.pz + 3, 0xffffff, 1, 18, 0.8);
      }, 160);
      const gain = B.shardReward(hpBefore, leftover, this.stage, this.econMult());
      this.clearResult = {
        stage: this.stage,
        dealt: hpBefore,
        leftover,
        shards: gain,
        chainMax: this.chainMax,
        gates: this.gatesPassed,
      };
      this.addShards(gain);
      this.fx.popup(`+${fmtBig(gain)} 残骸`, 'gold', 0);
      audio.setIntensity(1);
    } else {
      // ---- FAILED ----
      this.finishKind = 'fail';
      this.fx.hitstop(0.2, 0.08);
      this.power = Math.max(1, this.power * 0.1);
      this.pendingDelta = 0;
      this.setChain(0);
      audio.play('notification-failure-fall', { gain: 1 });
      audio.play('digital-power-down', { gain: 0.8 });
      audio.setIntensity(0.1);
      this.fx.popup('壁が残った…', 'red', 0);
      HAP.hit();
      const gain = B.failReward(this.power, this.stage, this.econMult());
      this.failResult = {
        stage: this.stage,
        power: this.power,
        shards: gain,
        chainMax: this.chainMax,
        gates: this.gatesPassed,
      };
      this.addShards(gain);
    }
    this.cb.onPower(this.power, 0);
  }

  private econMult(): number {
    const s = this.save;
    return B.shardMult(s.upgrades[2]) * B.prismPowerMult(s.prisms) * B.achvMult(s.achv);
  }

  /** return to the clean idle stage shown behind the hub */
  toIdle(): void {
    for (const r of this.rows) {
      if (r.gate) r.gate.group.visible = false;
      if (r.hazard) r.hazard.group.visible = false;
    }
    for (const p of this.activePickups) p.group.visible = false;
    this.activePickups = [];
    if (this.wall) this.wall.group.visible = false;
    this.rows = [];
    this.chain = 0;
    this.phase = 'idle';
    this.fx.setFever(false);
    this.cb.onChain(0, false);
    audio.setMode('menu');
  }
}

function fmtMul(m: number): string {
  return `×${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}`;
}
