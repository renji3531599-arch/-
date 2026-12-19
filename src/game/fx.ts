/**
 * ============================================================
 *  FX — パーティクル / リング / フロートテキスト
 *  全てプール管理。GCスパイクを起こさない。
 * ============================================================
 */
import { getGlow, drawStar } from './sprites.ts';

export type ProjFn = (x: number, y: number, z: number) => { sx: number; sy: number; s: number; dz: number } | null;

type PType = 'spark' | 'shard' | 'confetti' | 'ring' | 'streak';

interface P {
  active: boolean;
  type: PType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
  grav: number;
  drag: number;
  add: boolean;
  seed: number;
}

interface Txt {
  active: boolean;
  text: string;
  sub: string;
  color: string;
  x: number;
  y: number;
  z: number;
  life: number;
  max: number;
  size: number;
  vy: number;
  crit: boolean;
  shake: number;
}

const MAX_P = 1100;
const MAX_T = 40;

export class FX {
  private pool: P[] = [];
  private pIdx = 0;
  private texts: Txt[] = [];
  private tIdx = 0;

  constructor() {
    for (let i = 0; i < MAX_P; i++) {
      this.pool.push({
        active: false, type: 'spark', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        life: 0, max: 1, size: 1, color: '#fff', rot: 0, vr: 0, grav: 0, drag: 1, add: true, seed: 0,
      });
    }
    for (let i = 0; i < MAX_T; i++) {
      this.texts.push({
        active: false, text: '', sub: '', color: '#fff', x: 0, y: 0, z: 0,
        life: 0, max: 1, size: 1, vy: 0, crit: false, shake: 0,
      });
    }
  }

  private next(): P {
    for (let i = 0; i < MAX_P; i++) {
      this.pIdx = (this.pIdx + 1) % MAX_P;
      if (!this.pool[this.pIdx].active) return this.pool[this.pIdx];
    }
    const p = this.pool[this.pIdx];
    return p;
  }

  clear() {
    for (const p of this.pool) p.active = false;
    for (const t of this.texts) t.active = false;
  }

  spawn(o: Partial<P>): P {
    const p = this.next();
    p.active = true;
    p.type = o.type ?? 'spark';
    p.x = o.x ?? 0;
    p.y = o.y ?? 0;
    p.z = o.z ?? 0;
    p.vx = o.vx ?? 0;
    p.vy = o.vy ?? 0;
    p.vz = o.vz ?? 0;
    p.max = o.max ?? 0.7;
    p.life = p.max;
    p.size = o.size ?? 1;
    p.color = o.color ?? '#fff';
    p.rot = o.rot ?? 0;
    p.vr = o.vr ?? 0;
    p.grav = o.grav ?? 0;
    p.drag = o.drag ?? 0.6;
    p.add = o.add ?? true;
    p.seed = Math.random() * 100;
    return p;
  }

  burst(x: number, y: number, z: number, color: string, n: number, power = 1, opts: Partial<P> = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random() * 1.6) * power;
      this.spawn({
        type: 'spark',
        x, y, z,
        vx: Math.cos(a) * sp * 1.4,
        vy: Math.sin(a) * sp * 0.7 + 1.4 * power,
        vz: (Math.random() * 2 - 1) * sp,
        color,
        size: (0.06 + Math.random() * 0.12) * power,
        max: 0.4 + Math.random() * 0.55,
        grav: 5.5,
        drag: 1.4,
        add: true,
        ...opts,
      });
    }
  }

  shards(x: number, y: number, z: number, colors: string[], n: number, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (1.5 + Math.random() * 4) * power;
      this.spawn({
        type: 'shard',
        x, y, z,
        vx: Math.cos(a) * sp,
        vy: 2 + Math.random() * 4,
        vz: Math.sin(a) * sp * 0.8,
        color: colors[(Math.random() * colors.length) | 0],
        size: 0.12 + Math.random() * 0.22,
        max: 0.7 + Math.random() * 0.7,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 14,
        grav: 13,
        drag: 0.5,
        add: false,
      });
    }
  }

  ring(x: number, z: number, color: string, power = 1, y = 0.05) {
    this.spawn({
      type: 'ring',
      x, y, z,
      color,
      size: 0.4,
      vx: 0,
      vy: 0,
      vz: 0,
      max: 0.55,
      grav: 0,
      drag: 0,
      add: true,
    });
    void power;
  }

  streak(x: number, y: number, z: number, color: string) {
    this.spawn({
      type: 'streak',
      x, y, z,
      vx: 0,
      vy: 6 + Math.random() * 10,
      vz: 4 + Math.random() * 10,
      color,
      size: 0.03 + Math.random() * 0.05,
      max: 0.3 + Math.random() * 0.25,
      grav: 0,
      drag: 0.2,
      add: true,
    });
  }

  text(t: { text: string; sub: string; color: string; x: number; y: number; z: number; life: number; maxLife: number; size: number; crit: boolean; vy: number }) {
    const tx = this.texts[this.tIdx];
    this.tIdx = (this.tIdx + 1) % MAX_T;
    tx.active = true;
    tx.text = t.text;
    tx.sub = t.sub;
    tx.color = t.color;
    tx.x = t.x;
    tx.y = t.y;
    tx.z = t.z;
    tx.max = t.maxLife;
    tx.life = t.life;
    tx.size = t.size;
    tx.vy = t.vy;
    tx.crit = t.crit;
    tx.shake = t.crit ? 1 : 0;
  }

  update(dt: number) {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy -= p.grav * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vz *= d;
      p.vy *= p.type === 'shard' ? d : 1;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.vr * dt;
      if (p.y < 0) {
        if (p.type === 'shard') {
          p.y = 0;
          p.vy *= -0.35;
          p.vx *= 0.6;
          p.vz *= 0.6;
          p.vr *= 0.5;
        } else {
          p.y = 0;
          p.vy *= -0.2;
        }
      }
    }
    for (const t of this.texts) {
      if (!t.active) continue;
      t.life -= dt;
      t.y += t.vy * dt;
      t.vy *= Math.exp(-2.4 * dt);
      if (t.life <= 0) t.active = false;
    }
  }

  draw(ctx: CanvasRenderingContext2D, project: ProjFn) {
    // 加算パス
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.pool) {
      if (!p.active || !p.add) continue;
      const r = project(p.x, p.y, p.z);
      if (!r) continue;
      const k = p.life / p.max;
      if (p.type === 'ring') {
        const rr = (1 - k) * 5.6 * r.s * 0.6 + 6;
        ctx.globalAlpha = Math.max(0, k * 0.8);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, 3 * k * (r.s / 24));
        ctx.beginPath();
        ctx.ellipse(r.sx, r.sy, rr, rr * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      const rad = Math.max(1.2, p.size * r.s * (0.6 + k * 0.7));
      ctx.globalAlpha = Math.min(1, k * 1.4);
      const gl = getGlow(p.color);
      ctx.drawImage(gl, r.sx - rad * 1.9, r.sy - rad * 1.9, rad * 3.8, rad * 3.8);
      ctx.globalAlpha = Math.min(1, k);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r.sx, r.sy, rad * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // 通常パス（破片・紙吹雪）
    for (const p of this.pool) {
      if (!p.active || p.add) continue;
      const r = project(p.x, p.y, p.z);
      if (!r) continue;
      const k = p.life / p.max;
      const sz = p.size * r.s;
      if (sz < 0.4) continue;
      ctx.save();
      ctx.translate(r.sx, r.sy);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.fillStyle = p.color;
      if (p.type === 'confetti') {
        ctx.fillRect(-sz * 0.5, -sz * 0.28, sz, sz * 0.56);
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -sz * 0.7);
        ctx.lineTo(sz * 0.55, sz * 0.45);
        ctx.lineTo(-sz * 0.5, sz * 0.3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawTexts(ctx: CanvasRenderingContext2D, project: ProjFn, W: number) {
    for (const t of this.texts) {
      if (!t.active) continue;
      const r = project(t.x, t.y, t.z);
      if (!r) continue;
      const k = t.life / t.max;
      const pop = t.life > t.max - 0.14 ? 1 + (t.max - t.life) * 3.4 : 1;
      const fade = Math.min(1, k * 3.2);
      const base = Math.min(W * 0.14, r.s * 0.55) * t.size;
      const size = Math.max(10, base * pop);
      const shake = t.shake * (1 - k) * 6;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(r.sx + (Math.random() - 0.5) * shake, r.sy + (Math.random() - 0.5) * shake);
      ctx.font = `900 ${size}px "M PLUS Rounded 1c", "Hiragino Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, size * 0.16);
      ctx.strokeStyle = 'rgba(4,2,20,0.85)';
      ctx.strokeText(t.text, 0, 0);
      const grad = ctx.createLinearGradient(0, -size * 0.6, 0, size * 0.6);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.55, t.color);
      grad.addColorStop(1, t.color);
      ctx.fillStyle = grad;
      ctx.shadowColor = t.color;
      ctx.shadowBlur = t.crit ? 22 : 10;
      ctx.fillText(t.text, 0, 0);
      ctx.shadowBlur = 0;
      if (t.sub) {
        ctx.font = `700 ${Math.max(9, size * 0.3)}px "M PLUS Rounded 1c", system-ui, sans-serif`;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 3;
        ctx.strokeText(t.sub, 0, size * 0.62);
        ctx.fillText(t.sub, 0, size * 0.62);
      }
      ctx.restore();
    }
  }
}
