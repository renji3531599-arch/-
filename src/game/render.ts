/**
 * ============================================================
 *  Renderer — 疑似3Dのネオン・トラック描画
 * ============================================================
 */
import { Game, ROAD_HALF } from './game.ts';
import { FX } from './fx.ts';
import { getGlow, getUnit, getShadow, getCoin, getHazardTex } from './sprites.ts';
import { TIERS } from '../meta/progress.ts';
import { Big, fmt } from '../core/num.ts';
import { clamp, lerp } from '../core/rng.ts';

interface Projected {
  sx: number;
  sy: number;
  s: number;
  dz: number;
}

const C = {
  cyan: '#5ffbf1',
  mint: '#59ffc8',
  gold: '#ffd76b',
  pink: '#ff59d6',
  red: '#ff3b6b',
  violet: '#a78bff',
  white: '#ffffff',
};

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  W = 0;
  H = 0;
  dpr = 1;
  cx = 0;
  cxOff = 0;
  focal = 800;
  horizon = 200;
  eyeH = 6;
  camDist = 13;
  quality = 1;

  private camX = 0;
  private camZ = 0;
  private bg: HTMLCanvasElement | null = null;
  private night: HTMLCanvasElement | null = null;
  private vignette: HTMLCanvasElement | null = null;
  private glitchBuf: HTMLCanvasElement | null = null;
  private stars: { x: number; y: number; r: number; p: number }[] = [];
  private t = 0;

  fx = new FX();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.quality >= 1 ? 2 : 1.25);
    this.W = w;
    this.H = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.cx = w / 2;
    this.focal = h * 1.02;
    this.horizon = h * 0.315;
    this.eyeH = 6.2;
    this.camDist = 14;
    this.buildBackground();
    this.glitchBuf = null;
  }

  /* ---------------------------------------------------------- */
  /*  背景（静的レイヤをキャッシュ）                              */
  /* ---------------------------------------------------------- */

  private buildBackground() {
    const W = Math.round(this.W);
    const H = Math.round(this.H);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    const hz = this.horizon;

    // 空
    const sky = g.createLinearGradient(0, 0, 0, hz + 40);
    sky.addColorStop(0, '#05010f');
    sky.addColorStop(0.35, '#160536');
    sky.addColorStop(0.62, '#3b0a5e');
    sky.addColorStop(0.82, '#7a1370');
    sky.addColorStop(0.95, '#d92d7a');
    sky.addColorStop(1, '#ff7a4d');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, hz + 42);

    // 星
    this.stars.length = 0;
    const nStars = Math.round((W * hz) / 5200);
    for (let i = 0; i < nStars; i++) {
      const x = Math.random() * W;
      const y = Math.random() * hz * 0.9;
      const r = Math.random() * 1.7 + 0.5;
      const p = Math.random() * 6.28;
      this.stars.push({ x, y, r, p });
      g.globalAlpha = 0.4 + Math.random() * 0.6;
      g.fillStyle = Math.random() > 0.8 ? '#9be7ff' : '#ffffff';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    // 都市のシルエット（2層）
    const drawCity = (baseY: number, hgt: number, color: string, alpha: number, seedShift: number) => {
      g.globalAlpha = alpha;
      g.fillStyle = color;
      let x = -40 + seedShift;
      let seed = 1234 + seedShift;
      const rnd = () => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
      while (x < W + 40) {
        const bw = 18 + rnd() * 56;
        const bh = hgt * (0.25 + rnd() * 0.85);
        g.fillRect(x, baseY - bh, bw, bh + 2);
        // 窓の灯り
        if (rnd() > 0.45) {
          g.globalAlpha = alpha * 0.6;
          g.fillStyle = rnd() > 0.5 ? 'rgba(255,214,120,0.55)' : 'rgba(120,240,255,0.5)';
          for (let wy = baseY - bh + 8; wy < baseY - 6; wy += 10) {
            for (let wx = x + 5; wx < x + bw - 5; wx += 8) {
              if (rnd() > 0.55) g.fillRect(wx, wy, 2.5, 3.5);
            }
          }
          g.globalAlpha = alpha;
          g.fillStyle = color;
        }
        x += bw + 3 + rnd() * 8;
      }
      g.globalAlpha = 1;
    };
    drawCity(hz + 6, hz * 0.55, '#1a0630', 0.9, 0);
    drawCity(hz + 8, hz * 0.32, '#0d0320', 0.95, 60);

    // 地平線の光
    const hg = g.createLinearGradient(0, hz - 60, 0, hz + 8);
    hg.addColorStop(0, 'rgba(255,90,200,0)');
    hg.addColorStop(1, 'rgba(255,140,220,0.5)');
    g.fillStyle = hg;
    g.fillRect(0, hz - 60, W, 68);

    // 地面（トラック外）
    const ground = g.createLinearGradient(0, hz, 0, H);
    ground.addColorStop(0, '#1b0733');
    ground.addColorStop(0.5, '#0c0320');
    ground.addColorStop(1, '#05010e');
    g.fillStyle = ground;
    g.fillRect(0, hz, W, H - hz);

    this.bg = c;

    // ビネット
    const v = document.createElement('canvas');
    v.width = W;
    v.height = H;
    const vg = v.getContext('2d')!;
    const grd = vg.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.32, W / 2, H * 0.55, Math.max(W, H) * 0.78);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(0.65, 'rgba(0,0,0,0.25)');
    grd.addColorStop(1, 'rgba(2,0,10,0.85)');
    vg.fillStyle = grd;
    vg.fillRect(0, 0, W, H);
    this.vignette = v;
  }

  /* ---------------------------------------------------------- */
  /*  投影                                                        */
  /* ---------------------------------------------------------- */

  private project = (x: number, y: number, z: number): Projected | null => {
    const dz = z - this.camZ;
    if (dz < 0.4) return null;
    const s = this.focal / dz;
    return {
      sx: this.cx + (x - this.camX) * s,
      sy: this.horizon + (this.eyeH - y) * s,
      s,
      dz,
    };
  };

  /* ---------------------------------------------------------- */
  /*  メイン                                                       */
  /* ---------------------------------------------------------- */

  draw(game: Game, dt: number) {
    const ctx = this.ctx;
    this.t += dt;
    const W = this.W;
    const H = this.H;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // カメラ
    const targetCamX = game.playerX * 0.7;
    this.camX = lerp(this.camX, targetCamX, 1 - Math.exp(-8 * dt));
    this.camZ = game.playerZ - this.camDist;

    // 画面シェイク
    const sh = game.shake;
    const shakeX = sh > 0 ? (Math.random() - 0.5) * sh : 0;
    const shakeY = sh > 0 ? (Math.random() - 0.5) * sh : 0;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    const zm = 1 + game.zoom + (game.overdriveActive ? 0.012 : 0);
    ctx.scale(zm, zm);
    ctx.translate(-W / 2 + shakeX, -H / 2 + shakeY);

    /* 背景 */
    if (this.bg) {
      ctx.drawImage(this.bg, 0, 0, W, H);
    } else {
      ctx.fillStyle = '#07020f';
      ctx.fillRect(0, 0, W, H);
    }
    this.drawSky(ctx, dt);

    /* トラック */
    this.drawRoad(ctx, game);

    /* 地面のアイテム */
    this.drawCoins(ctx, game);
    this.drawHazards(ctx, game);

    /* ゲート＋ボス壁（奥から手前の順で描く） */
    this.drawGates(ctx, game);

    /* 群衆 */
    this.drawCrowd(ctx, game);

    /* アンビエント（速度感） */
    this.drawAmbient(ctx, game);

    /* パーティクル */
    this.fx.draw(ctx, this.project);

    /* フロートテキスト */
    this.fx.drawTexts(ctx, this.project, W);

    ctx.restore();

    /* ポストエフェクト */
    this.drawPost(ctx, game);
  }

  /* ---------------------------------------------------------- */
  /*  空                                                          */
  /* ---------------------------------------------------------- */

  private drawSky(ctx: CanvasRenderingContext2D, dt: number) {
    const W = this.W;
    const hz = this.horizon;
    const t = this.t;
    const od = 0;

    // 太陽
    const sx = W / 2 - this.camX * 6;
    const sy = hz - 26;
    const r = Math.min(W, this.H) * 0.145;
    const pulse = 1 + Math.sin(t * 1.4) * 0.02;
    ctx.globalCompositeOperation = 'lighter';
    const sg = ctx.createRadialGradient(sx, sy, r * 0.25, sx, sy, r * 1.75);
    sg.addColorStop(0, 'rgba(255,190,120,0.32)');
    sg.addColorStop(0.35, 'rgba(255,80,170,0.14)');
    sg.addColorStop(1, 'rgba(255,40,150,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.75 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // 太陽本体（横縞のレトロサン）
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.clip();
    const sunG = ctx.createLinearGradient(0, sy - r, 0, sy + r);
    sunG.addColorStop(0, '#fff3b0');
    sunG.addColorStop(0.45, '#ffb257');
    sunG.addColorStop(0.8, '#ff4d8d');
    sunG.addColorStop(1, '#a4178a');
    ctx.fillStyle = sunG;
    ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 7; i++) {
      const y = sy - r * 0.12 + i * r * 0.155;
      ctx.fillStyle = 'rgba(26,4,44,0.92)';
      ctx.fillRect(sx - r, y, r * 2, 2 + i * 1.7);
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';

    // オーロラ
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const amp = hz * (0.1 + k * 0.03);
      const y0 = hz * (0.28 + k * 0.08);
      ctx.beginPath();
      ctx.moveTo(0, y0);
      for (let x = 0; x <= W; x += 42) {
        const y = y0 + Math.sin(x * 0.0035 + t * (0.25 + k * 0.1) + k) * amp + Math.sin(x * 0.011 - t * 0.4) * amp * 0.3;
        ctx.lineTo(x, y);
      }
      const col = k === 0 ? '80,255,220' : k === 1 ? '255,80,220' : '120,160,255';
      const g2 = ctx.createLinearGradient(0, y0 - amp, 0, y0 + amp * 1.4);
      g2.addColorStop(0, `rgba(${col},0)`);
      g2.addColorStop(0.42, `rgba(${col},0.13)`);
      g2.addColorStop(0.55, `rgba(${col},0.20)`);
      g2.addColorStop(1, `rgba(${col},0)`);
      ctx.strokeStyle = g2;
      ctx.lineWidth = amp * 0.5;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';

    if (od) void od;
  }

  /* ---------------------------------------------------------- */
  /*  道路                                                        */
  /* ---------------------------------------------------------- */

  private drawRoad(ctx: CanvasRenderingContext2D, game: Game) {
    const nearZ = this.camZ + 1.2;
    const farZ = this.camZ + 128;
    const step = 2;

    // トラック外の地面グロー
    const nL = this.project(-ROAD_HALF, 0, nearZ);
    const nR = this.project(ROAD_HALF, 0, nearZ);
    const fL = this.project(-ROAD_HALF, 0, farZ);
    const fR = this.project(ROAD_HALF, 0, farZ);
    if (!nL || !nR || !fL || !fR) return;

    // 路面
    const roadG = ctx.createLinearGradient(0, this.horizon, 0, this.H);
    roadG.addColorStop(0, '#3a1470');
    roadG.addColorStop(0.18, '#241046');
    roadG.addColorStop(0.55, '#180a33');
    roadG.addColorStop(1, '#0d0524');
    ctx.fillStyle = roadG;
    ctx.beginPath();
    ctx.moveTo(nL.sx, nL.sy);
    ctx.lineTo(fL.sx, fL.sy);
    ctx.lineTo(fR.sx, fR.sy);
    ctx.lineTo(nR.sx, nR.sy);
    ctx.closePath();
    ctx.fill();

    // 距離で明滅するストライプ（速度感）
    const bands = Math.floor((farZ - nearZ) / step);
    for (let i = bands; i >= 0; i--) {
      const z0 = nearZ + i * step;
      const z1 = z0 + step;
      const idx = Math.floor(z0 / step);
      const a = this.project(-ROAD_HALF, 0, z0);
      const b = this.project(ROAD_HALF, 0, z0);
      const c = this.project(ROAD_HALF, 0, z1);
      const d = this.project(-ROAD_HALF, 0, z1);
      if (!a || !b || !c || !d) continue;
      const fade = clamp(1 - (z0 - this.camZ) / 120, 0, 1);
      if (idx % 2 === 0) {
        ctx.fillStyle = `rgba(140,100,255,${0.07 * fade})`;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.lineTo(c.sx, c.sy);
        ctx.lineTo(d.sx, d.sy);
        ctx.closePath();
        ctx.fill();
      }
      // 横グリッド線
      if (idx % 2 === 0) {
        ctx.strokeStyle = `rgba(130,240,255,${0.26 * fade})`;
        ctx.lineWidth = Math.max(0.5, 2 * (this.focal / (z0 - this.camZ)) * 0.05);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
    }

    // 路面の端を暗く（奥行き）
    const shade = ctx.createLinearGradient(nL.sx, 0, nR.sx, 0);
    shade.addColorStop(0, 'rgba(2,0,12,0.6)');
    shade.addColorStop(0.22, 'rgba(2,0,12,0)');
    shade.addColorStop(0.78, 'rgba(2,0,12,0)');
    shade.addColorStop(1, 'rgba(2,0,12,0.6)');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(nL.sx, nL.sy);
    ctx.lineTo(fL.sx, fL.sy);
    ctx.lineTo(fR.sx, fR.sy);
    ctx.lineTo(nR.sx, nR.sy);
    ctx.closePath();
    ctx.fill();

    // レーン縦線
    ctx.globalCompositeOperation = 'lighter';
    for (const lx of [-ROAD_HALF / 2, ROAD_HALF / 2]) {
      const p0 = this.project(lx, 0, nearZ);
      const p1 = this.project(lx, 0, farZ);
      if (!p0 || !p1) continue;
      ctx.strokeStyle = 'rgba(120,200,255,0.13)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
    }

    // センターの破線（流れる）
    const dashOffset = game.playerZ % 8;
    for (let z = nearZ - dashOffset; z < farZ; z += 8) {
      const zc = Math.round(z / 8) * 8 + dashOffset;
      if (zc < nearZ) continue;
      const p0 = this.project(0, 0, zc);
      const p1 = this.project(0, 0, zc + 3.4);
      if (!p0 || !p1) continue;
      const fade = clamp(1 - (zc - this.camZ) / 90, 0, 1);
      ctx.strokeStyle = `rgba(255,255,255,${0.28 * fade})`;
      ctx.lineWidth = Math.max(1, 0.14 * p0.s);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
    }

    // エッジネオン（左右）
    for (const side of [-1, 1]) {
      const x = side * ROAD_HALF;
      const p0 = this.project(x, 0, nearZ);
      const p1 = this.project(x, 0, farZ);
      if (!p0 || !p1) continue;
      const grd = ctx.createLinearGradient(0, p1.sy, 0, p0.sy);
      const fever = game.overdriveActive;
      const c1 = fever ? '255,120,240' : '80,255,235';
      grd.addColorStop(0, `rgba(${c1},0.1)`);
      grd.addColorStop(0.2, `rgba(${c1},1)`);
      grd.addColorStop(1, `rgba(${c1},1)`);
      ctx.strokeStyle = grd;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 20;
      ctx.stroke();
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 46;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // 低いバリア
      const bt = this.project(x, 0.45, farZ);
      if (bt) {
        const bg2 = ctx.createLinearGradient(0, p1.sy, 0, p0.sy);
        bg2.addColorStop(0, `rgba(${c1},0.02)`);
        bg2.addColorStop(1, `rgba(${c1},0.13)`);
        ctx.fillStyle = bg2;
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.lineTo(bt.sx, bt.sy);
        ctx.lineTo(p0.sx, p0.sy - (p0.sy - bt.sy));
        ctx.closePath();
        ctx.fill();
      }
    }

    // サイドの光の柱（近距離は巨大化するので描かない）
    const pillarNear = this.camZ + 17;
    for (let z = Math.ceil(pillarNear / 9) * 9; z < farZ; z += 9) {
      if (z < pillarNear) continue;
      const fade = clamp(1 - (z - this.camZ) / 95, 0, 1);
      for (const side of [-1, 1]) {
        const x = side * (ROAD_HALF + 1.1);
        const b = this.project(x, 0, z);
        const top = this.project(x, 2.2, z);
        if (!b || !top) continue;
        const h = b.sy - top.sy;
        const col = game.overdriveActive ? '255,90,220' : '110,220,255';
        const g2 = ctx.createLinearGradient(0, b.sy, 0, top.sy);
        g2.addColorStop(0, `rgba(${col},${0.5 * fade})`);
        g2.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g2;
        const w = clamp(0.09 * b.s, 1.2, 14);
        ctx.fillRect(b.sx - w / 2, top.sy, w, h);
        ctx.fillStyle = `rgba(${col},${0.85 * fade})`;
        ctx.beginPath();
        ctx.arc(b.sx, b.sy, Math.max(1, 0.07 * b.s), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------------------------------------------------------- */
  /*  ゲート                                                      */
  /* ---------------------------------------------------------- */

  private gatePalette(op: { kind: string; tone: string; value: number; golden: boolean }) {
    if (op.golden) return { a: '#fff3b0', b: '#ff9f1a', glow: '#ffd76b', text: '#2b1400' };
    if (op.kind === 'div' || op.tone === 'bad')
      return { a: '#ff7b9c', b: '#8a0b2e', glow: '#ff3b6b', text: '#ffffff' };
    if (op.kind === 'pow') return { a: '#e0b3ff', b: '#5b0b9e', glow: '#c77dff', text: '#ffffff' };
    if (op.kind === 'add') return { a: '#9fd8ff', b: '#0b3f8a', glow: '#5fb8ff', text: '#ffffff' };
    if (op.tone === 'insane') return { a: '#ffd76b', b: '#a83b00', glow: '#ffae42', text: '#2b1400' };
    if (op.tone === 'great') return { a: '#7dffe8', b: '#066b6b', glow: '#59ffc8', text: '#003b32' };
    return { a: '#8ff9ff', b: '#0a5a7a', glow: '#5ffbf1', text: '#003b46' };
  }

  private drawGates(ctx: CanvasRenderingContext2D, game: Game) {
    const list = game.gates;
    const boss = game.boss;
    let bossDrawn = !boss || boss.dead;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      // ボス壁はゲートより奥なら先に描く（手前のゲートが壁を隠す）
      if (!bossDrawn && boss && boss.z > p.z) {
        this.drawBoss(ctx, game);
        bossDrawn = true;
      }
      if (p.resolved) continue; // 通過したゲートは即座に消す（カメラに張り付くのを防ぐ）
      const dz0 = p.z - this.camZ;
      if (dz0 < 3) continue;
      if (dz0 > 140) continue;

      const near = clamp(1 - (dz0 - 8) / 70, 0, 1);
      const fadeIn = clamp((140 - dz0) / 30, 0, 1);

      for (const gate of p.gates) {
        const x0 = gate.side === -1 ? -ROAD_HALF : 0;
        const x1 = gate.side === -1 ? 0 : ROAD_HALF;
        const y1 = p.mega ? 5.6 : 4.6;
        const z = p.z;
        const a = this.project(x0, 0, z);
        const b = this.project(x1, 0, z);
        const c = this.project(x1, y1, z);
        const d = this.project(x0, y1, z);
        if (!a || !b || !c || !d) continue;

        const pal = this.gatePalette(gate.op);
        const alpha = fadeIn;
        const pulse = 0.5 + 0.5 * Math.sin(this.t * 4 + p.id);

        // 外側グロー
        const gw = Math.abs(b.sx - a.sx) * 1.1;
        if (gw < this.W * 1.1) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha * (0.10 + near * 0.14);
          const midX = (a.sx + b.sx) / 2;
          const midY = (a.sy + c.sy) / 2;
          const gh = Math.abs(a.sy - c.sy) * 1.18;
          const gl = getGlow(pal.glow);
          ctx.drawImage(gl, midX - gw / 2, midY - gh / 2, gw, gh);
          ctx.globalCompositeOperation = 'source-over';
        }

        // パネル（不透明）
        ctx.globalAlpha = alpha;
        const grd = ctx.createLinearGradient(0, d.sy, 0, a.sy);
        grd.addColorStop(0, pal.a);
        grd.addColorStop(0.16, pal.b);
        grd.addColorStop(0.84, pal.b);
        grd.addColorStop(1, '#07030f');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.lineTo(c.sx, c.sy);
        ctx.lineTo(d.sx, d.sy);
        ctx.closePath();
        ctx.fill();

        // 上面（立体感）
        const depth = p.mega ? 2.0 : 1.4;
        const ta = this.project(x0, y1, z + depth);
        const tb = this.project(x1, y1, z + depth);
        if (ta && tb) {
          ctx.globalAlpha = alpha * 0.95;
          const tg = ctx.createLinearGradient(0, c.sy, 0, ta.sy);
          tg.addColorStop(0, '#ffffff');
          tg.addColorStop(0.25, pal.a);
          tg.addColorStop(1, pal.b);
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.moveTo(d.sx, d.sy);
          ctx.lineTo(c.sx, c.sy);
          ctx.lineTo(tb.sx, tb.sy);
          ctx.lineTo(ta.sx, ta.sy);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.65)';
          ctx.lineWidth = Math.max(1, 0.02 * a.s);
          ctx.stroke();
        }

        // 上下のフレーム
        ctx.strokeStyle = pal.a;
        ctx.lineWidth = Math.max(1.5, 0.06 * a.s);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = Math.max(1, 0.018 * a.s);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.moveTo(d.sx, d.sy);
        ctx.lineTo(c.sx, c.sy);
        ctx.stroke();

        // 中央の暗い帯（ラベル用）
        const bandTop = lerp(d.sy, a.sy, 0.30);
        const bandBot = lerp(d.sy, a.sy, 0.74);
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillStyle = 'rgba(4,2,14,0.9)';
        ctx.beginPath();
        ctx.moveTo(lerp(d.sx, a.sx, 0.30), bandTop);
        ctx.lineTo(lerp(c.sx, b.sx, 0.30), bandTop);
        ctx.lineTo(lerp(c.sx, b.sx, 0.74), bandBot);
        ctx.lineTo(lerp(d.sx, a.sx, 0.74), bandBot);
        ctx.closePath();
        ctx.fill();

        // 路面反射
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.16;
        const rg = ctx.createLinearGradient(0, a.sy, 0, a.sy + (a.sy - d.sy) * 0.5);
        rg.addColorStop(0, pal.a);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.lineTo(b.sx, b.sy + (a.sy - d.sy) * 0.5);
        ctx.lineTo(a.sx, a.sy + (a.sy - d.sy) * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';

        // 斜めハイライト
        ctx.globalAlpha = alpha * (0.10 + pulse * 0.1);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.lineTo(b.sx, bandTop);
        ctx.lineTo(a.sx, bandTop - (a.sy - c.sy) * 0.2);
        ctx.closePath();
        ctx.fill();

        // ラベル（幅に合わせて自動縮小）
        if (alpha > 0.05) {
          const label = game.gateLabel(gate.op);
          ctx.globalAlpha = alpha;
          const maxW = Math.abs(b.sx - a.sx) * 0.82;
          let size = Math.min(0.82 * a.s, (bandBot - bandTop) * 0.82);
          ctx.font = `900 ${Math.max(8, size)}px "M PLUS Rounded 1c", "DejaVu Sans", system-ui, sans-serif`;
          const w = ctx.measureText(label).width;
          if (w > maxW && w > 0) {
            size *= maxW / w;
            ctx.font = `900 ${Math.max(8, size)}px "M PLUS Rounded 1c", "DejaVu Sans", system-ui, sans-serif`;
          }
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const halfW = Math.min(maxW, this.W - 24) * 0.5;
          const tx = clamp((a.sx + b.sx) / 2, halfW + 12, this.W - halfW - 12);
          const ty = (bandTop + bandBot) / 2;
          if (ty < 4 || ty > this.H) {
            ctx.globalAlpha = 1;
            continue;
          }
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(2, size * 0.16);
          ctx.strokeStyle = 'rgba(0,0,0,0.65)';
          ctx.strokeText(label, tx, ty);
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = pal.glow;
          ctx.shadowBlur = size * 0.5;
          ctx.fillText(label, tx, ty);
          ctx.shadowBlur = 0;

          // 補助ラベル（種別）
          const sub = gate.op.kind === 'mul' && gate.op.value < 1 ? 'DANGER' : gate.op.golden ? 'GOLDEN' : p.mega ? 'MEGA' : '';
          if (sub && size > 14) {
            ctx.font = `800 ${Math.max(7, size * 0.3)}px "M PLUS Rounded 1c", "DejaVu Sans", sans-serif`;
            ctx.fillStyle = gate.op.golden ? '#fff3b0' : sub === 'DANGER' ? '#ffc2cd' : '#e8fbff';
            ctx.fillText(sub, tx, bandTop + (bandBot - bandTop) * 0.16);
          }
        }
        ctx.globalAlpha = 1;
      }

      // 中央の区切り
      const a = this.project(0, 0, p.z);
      const b = this.project(0, 5.0, p.z);
      if (a && b) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = Math.max(1, 0.035 * a.s);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    // 次のゲートへの照準
    const next = list.find((p) => !p.resolved);
    if (next) {
      const targetX = game.playerX < 0 ? -ROAD_HALF / 2 : ROAD_HALF / 2;
      const p0 = this.project(game.playerX, 0.02, game.playerZ + 1.2);
      const p1 = this.project(targetX, 0.02, next.z - 0.6);
      if (p0 && p1) {
        ctx.globalCompositeOperation = 'lighter';
        const g2 = ctx.createLinearGradient(p0.sx, p0.sy, p1.sx, p1.sy);
        g2.addColorStop(0, 'rgba(120,255,230,0.32)');
        g2.addColorStop(1, 'rgba(120,255,230,0)');
        ctx.strokeStyle = g2;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    if (!bossDrawn) this.drawBoss(ctx, game);
  }

  /* ---------------------------------------------------------- */
  /*  ボス壁                                                      */
  /* ---------------------------------------------------------- */

  private drawBoss(ctx: CanvasRenderingContext2D, game: Game) {
    const b = game.boss;
    if (!b || b.dead) return;
    const dz = b.z - this.camZ;
    if (dz < 3 || dz > 95) return;

    const PAD = 0.9;
    const x0 = -ROAD_HALF - PAD;
    const x1 = ROAD_HALF + PAD;
    const y1 = 8.6;
    const a = this.project(x0, 0, b.z);
    const bb = this.project(x1, 0, b.z);
    const c = this.project(x1, y1, b.z);
    const d = this.project(x0, y1, b.z);
    if (!a || !bb || !c || !d) return;

    const near = clamp(1 - (dz - 10) / 60, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 3.4);
    const alpha = clamp((95 - dz) / 30, 0, 1);
    const enough = game.count.gte(b.hp);
    const accent = enough ? '125,255,176' : '255,59,107';

    ctx.globalAlpha = alpha;

    // 接地影（浮いて見えないように）
    const shX = (a.sx + bb.sx) / 2;
    const shW = Math.abs(bb.sx - a.sx) * 1.5;
    const shH = Math.max(10, Math.abs(a.sy - d.sy) * 0.1);
    const sh = ctx.createRadialGradient(shX, a.sy + shH * 0.3, 0, shX, a.sy + shH * 0.3, shW / 2);
    sh.addColorStop(0, 'rgba(0,0,0,0.75)');
    sh.addColorStop(0.55, 'rgba(0,0,0,0.35)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(shX, a.sy + shH * 0.3, shW / 2, shH, 0, 0, Math.PI * 2);
    ctx.fill();

    // 背面オーラ
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * (0.25 + near * 0.35 + pulse * 0.1);
    const gl = getGlow(enough ? 'rgba(90,255,180,0.9)' : 'rgba(255,50,110,0.9)');
    const mw = Math.abs(bb.sx - a.sx) * 1.35;
    const mh = Math.abs(a.sy - c.sy) * 1.3;
    ctx.drawImage(gl, (a.sx + bb.sx) / 2 - mw / 2, (a.sy + c.sy) / 2 - mh / 2, mw, mh);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;

    // 壁本体
    const grd = ctx.createLinearGradient(0, d.sy, 0, a.sy);
    grd.addColorStop(0, '#3a1240');
    grd.addColorStop(0.3, '#200a2a');
    grd.addColorStop(1, '#0a0314');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(bb.sx, bb.sy);
    ctx.lineTo(c.sx, c.sy);
    ctx.lineTo(d.sx, d.sy);
    ctx.closePath();
    ctx.fill();

    // レンガ + shimmer
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(bb.sx, bb.sy);
    ctx.lineTo(c.sx, c.sy);
    ctx.lineTo(d.sx, d.sy);
    ctx.closePath();
    ctx.clip();
    const rows = 8;
    const rowH = (a.sy - d.sy) / rows;
    for (let r = 0; r < rows; r++) {
      const yy = d.sy + rowH * (r + 1);
      ctx.strokeStyle = 'rgba(255,90,150,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.sx, yy);
      ctx.lineTo(bb.sx, yy);
      ctx.stroke();
      const cols = r % 2 === 0 ? 7 : 6;
      for (let cix = 1; cix < cols; cix++) {
        const xx = a.sx + ((bb.sx - a.sx) * cix) / cols + (r % 2 === 0 ? 0 : (bb.sx - a.sx) / (cols * 2));
        ctx.beginPath();
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx, yy - rowH);
        ctx.stroke();
      }
    }
    // 走査線
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const yy = d.sy + (((this.t * 0.16 + i * 0.33) % 1) * (a.sy - d.sy));
      const hh = Math.max(2, rowH * 0.25);
      const g3 = ctx.createLinearGradient(a.sx, yy, bb.sx, yy);
      g3.addColorStop(0, `rgba(${accent},0)`);
      g3.addColorStop(0.5, `rgba(${accent},0.22)`);
      g3.addColorStop(1, `rgba(${accent},0)`);
      ctx.fillStyle = g3;
      ctx.fillRect(a.sx, yy, bb.sx - a.sx, hh);
    }
    ctx.globalCompositeOperation = 'source-over';

    // ひび
    if (b.crack > 0) {
      ctx.strokeStyle = `rgba(255,220,120,${0.5 + b.crack * 0.5})`;
      ctx.lineWidth = 2 + b.crack * 3;
      for (let i = 0; i < 8; i++) {
        const sx = a.sx + ((bb.sx - a.sx) * (i + 0.5)) / 8;
        let yy = d.sy;
        ctx.beginPath();
        ctx.moveTo(sx, yy);
        for (let s2 = 0; s2 < 5; s2++) {
          yy += (a.sy - d.sy) / 5;
          ctx.lineTo(sx + Math.sin(i * 2.3 + s2 * 1.7) * 26 * b.crack, yy);
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    // フレーム
    ctx.strokeStyle = `rgba(${accent},${0.75 + pulse * 0.25})`;
    ctx.lineWidth = Math.max(2, 0.05 * a.s);
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(bb.sx, bb.sy);
    ctx.lineTo(c.sx, c.sy);
    ctx.lineTo(d.sx, d.sy);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1, 0.015 * a.s);
    ctx.stroke();

    // 上部の城壁
    const merlons = 9;
    ctx.fillStyle = '#2a0d33';
    for (let i = 0; i < merlons; i++) {
      const t0 = i / merlons;
      const t1 = (i + 0.55) / merlons;
      const p0 = this.project(lerp(x0, x1, t0), y1, b.z);
      const p1 = this.project(lerp(x0, x1, t1), y1, b.z);
      const p2 = this.project(lerp(x0, x1, t1), y1 + 0.6, b.z);
      const p3 = this.project(lerp(x0, x1, t0), y1 + 0.6, b.z);
      if (!p0 || !p1 || !p2 || !p3) continue;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.lineTo(p3.sx, p3.sy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(${accent},0.5)`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // 上面（明るいアクセント）
      const q2 = this.project(lerp(x0, x1, t1), y1 + 0.6, b.z);
      const q3 = this.project(lerp(x0, x1, t0), y1 + 0.6, b.z);
      if (q2 && q3) {
        ctx.fillStyle = `rgba(${accent},0.85)`;
        ctx.beginPath();
        ctx.moveTo(q3.sx, q3.sy);
        ctx.lineTo(q2.sx, q2.sy);
        ctx.lineTo(q2.sx, q2.sy + Math.max(2, Math.abs(q2.sy - p2.sy) * 0.35));
        ctx.lineTo(q3.sx, q3.sy + Math.max(2, Math.abs(q3.sy - p3.sy) * 0.35));
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // ==== HP表示（画面に対して読みやすいサイズ） ====
    if (dz < 52) {
      const midX = (a.sx + bb.sx) / 2;
      const topY = Math.min(d.sy - 14, this.H - 10);
      const w = Math.min(this.W * 0.8, Math.abs(bb.sx - a.sx) * 1.05);
      const h = clamp(Math.abs(a.sy - c.sy) * 0.26, 78, 128);
      const bx = midX - w / 2;
      const by = clamp(topY - h, 116, this.H * 0.46);
      ctx.globalAlpha = 1;
      // パネル
      ctx.fillStyle = 'rgba(6,2,16,0.86)';
      ctx.strokeStyle = `rgba(${accent},0.85)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, w, h, 14);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      // 必要パワー
      ctx.font = `800 ${h * 0.2}px "M PLUS Rounded 1c", "DejaVu Sans", sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.fillText(enough ? 'BREAK OK — 突破可能' : 'WALL POWER — 必要パワー', midX, by + h * 0.3);
      // 数値
      const label = fmt(b.hp);
      let fs = h * 0.46;
      ctx.font = `900 ${fs}px "Orbitron", "M PLUS Rounded 1c", "DejaVu Sans", sans-serif`;
      const tw = ctx.measureText(label).width;
      if (tw > w * 0.86) {
        fs *= (w * 0.86) / tw;
        ctx.font = `900 ${fs}px "Orbitron", "M PLUS Rounded 1c", "DejaVu Sans", sans-serif`;
      }
      ctx.fillStyle = enough ? '#c9ffdd' : '#ffd0dc';
      ctx.shadowColor = `rgb(${accent})`;
      ctx.shadowBlur = 16;
      ctx.fillText(label, midX, by + h * 0.68);
      ctx.shadowBlur = 0;
      // 比較バー
      const barY = by + h * 0.8;
      const barW = w * 0.82;
      const barX = midX - barW / 2;
      const barH = h * 0.1;
      const ratio = clamp(game.count.log / Math.max(0.001, b.hp.log), 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, barH / 2);
      ctx.fill();
      ctx.fillStyle = `rgb(${accent})`;
      ctx.beginPath();
      ctx.roundRect(barX, barY, Math.max(barH, barW * ratio), barH, barH / 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = `800 ${h * 0.13}px "DejaVu Sans", "M PLUS Rounded 1c", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(`POWER ${fmt(game.count)}`, barX, barY - h * 0.05);
    }
  }

  /* ---------------------------------------------------------- */
  /*  アイテム                                                    */
  /* ---------------------------------------------------------- */

  private drawCoins(ctx: CanvasRenderingContext2D, game: Game) {
    const coin = getCoin();
    for (const c of game.coins) {
      if (c.taken) continue;
      const dz = c.z - this.camZ;
      if (dz < 2.6 || dz > 90) continue;
      const y = 0.85 + Math.sin(c.t * 3 + c.ws) * 0.16;
      const p = this.project(c.x, y, c.z);
      if (!p) continue;
      const spin = Math.abs(Math.cos(c.t * 3.4 + c.ws));
      const w = 0.85 * p.s * (0.25 + spin * 0.75);
      const h = 0.85 * p.s;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gl = getGlow('rgba(255,210,90,0.8)');
      ctx.globalAlpha = 0.5;
      ctx.drawImage(gl, p.sx - w * 1.4, p.sy - h * 1.4, w * 2.8, h * 2.8);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(coin, p.sx - w / 2, p.sy - h / 2, w, h);
      ctx.restore();
    }
  }

  private drawHazards(ctx: CanvasRenderingContext2D, game: Game) {
    const tex = getHazardTex();
    for (const h of game.hazards) {
      const dz = h.z - this.camZ;
      if (dz < 0.6 || dz > 90) continue;
      const y0 = 0;
      const y1 = 1.05;
      const x0 = h.x - h.w / 2;
      const x1 = h.x + h.w / 2;
      const a = this.project(x0, y0, h.z);
      const b = this.project(x1, y0, h.z);
      const c = this.project(x1, y1, h.z);
      const d = this.project(x0, y1, h.z);
      if (!a || !b || !c || !d) continue;
      const alpha = h.hit ? 0.25 : 1;
      ctx.globalAlpha = alpha;
      // 本体
      const grd = ctx.createLinearGradient(0, d.sy, 0, a.sy);
      grd.addColorStop(0, '#ff4d6d');
      grd.addColorStop(0.5, '#5a0a1e');
      grd.addColorStop(1, '#24030c');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.lineTo(c.sx, c.sy);
      ctx.lineTo(d.sx, d.sy);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = alpha * 0.5;
      const pat = ctx.createPattern(tex, 'repeat');
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fill();
      } else {
        ctx.fillStyle = '#ff2d55';
        ctx.fill();
      }
      ctx.restore();
      // トゲ
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffd0d8';
      const spikes = 4;
      for (let i = 0; i < spikes; i++) {
        const t0 = i / spikes;
        const t1 = (i + 0.5) / spikes;
        const sx0 = lerp(d.sx, c.sx, t0);
        const sx1 = lerp(d.sx, c.sx, t1);
        const sy0 = lerp(d.sy, c.sy, t0);
        const sy1 = lerp(d.sy, c.sy, t1);
        const hspike = (a.sy - d.sy) * 0.16;
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.lineTo((sx0 + sx1) / 2, (sy0 + sy1) / 2 - hspike);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  /* ---------------------------------------------------------- */
  /*  群衆                                                        */
  /* ---------------------------------------------------------- */

  private drawCrowd(ctx: CanvasRenderingContext2D, game: Game) {
    const agents = game.agents;
    const n = agents.length;
    if (n === 0) return;

    // 深度でソート（奥から）
    const order = game.agentOrder;
    order.length = 0;
    for (let i = 0; i < n; i++) order.push(i);
    order.sort((ia, ib) => agents[ib].z - agents[ia].z);
    // 低品質時は手前の群衆だけ描く（描画コール数を抑える）
    const cap = this.quality < 0.55 ? 320 : this.quality < 0.8 ? 520 : 9999;
    if (order.length > cap) order.splice(0, order.length - cap);

    const tier = game.progress.tier;
    const sprite = getUnit(tier);
    const shadow = getShadow();
    const od = game.overdriveActive;
    const baseZ = game.playerZ;
    const baseX = game.playerX;
    const spreadX = clamp((ROAD_HALF + 1.6 - Math.abs(baseX)) / 9.2, 0.28, 1);

    // 群衆の下のオーラ
    const center = this.project(baseX + 0.5, 0, baseZ + 0.5);
    if (center) {
      const rad = Math.min(this.W, this.H) * (0.14 + Math.min(0.12, n / 4200));
      ctx.globalCompositeOperation = 'lighter';
      const auraCol = od ? 'rgba(255,90,230,0.55)' : `rgba(90,230,255,0.22)`;
      const gl = getGlow(auraCol);
      ctx.globalAlpha = 0.3 + Math.sin(this.t * 3) * 0.05;
      ctx.drawImage(gl, center.sx - rad, center.sy - rad * 0.55, rad * 2, rad * 1.1);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // 影を先にまとめて描く
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < n; i++) {
      const a = agents[i];
      if (!a.live) continue;
      const p = this.project(clamp(baseX + a.x * spreadX, -ROAD_HALF + 0.4, ROAD_HALF - 0.4), 0.03, baseZ + a.z);
      if (!p) continue;
      const w = 0.62 * p.s * a.scale;
      ctx.drawImage(shadow, p.sx - w, p.sy - w * 0.42, w * 2, w * 0.84);
    }
    ctx.globalAlpha = 1;

    // 本体
    for (let k = 0; k < order.length; k++) {
      const a = agents[order[k]];
      const p = this.project(clamp(baseX + a.x * spreadX, -ROAD_HALF + 0.4, ROAD_HALF - 0.4), a.y, baseZ + a.z);
      if (!p) continue;
      const h = 0.95 * p.s * a.scale;
      if (h < 1.5) continue;
      const w = h * 0.86;
      ctx.save();
      ctx.translate(p.sx, p.sy);
      ctx.rotate(a.tilt * 0.18);
      const depthK = clamp((p.dz - 9) / 16, 0, 1);
      const alive = a.live ? 1 : Math.max(0, a.dying / 0.4);
      ctx.globalAlpha = alive * (0.68 + 0.32 * (1 - depthK));
      const foot = h * 0.16;
      ctx.drawImage(sprite, -w / 2, -h + foot, w, h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    void tier;
    void TIERS;
  }

  /** 環境の光の粒子（奥から手前へ流れる） */
  private drawAmbient(ctx: CanvasRenderingContext2D, game: Game) {
    const n = game.overdriveActive ? 26 : 14;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const seed = i * 137.5;
      const speed = 26;
      const z = this.camZ + 8 + ((seed * 3.7 - (game.playerZ * speed * 0.06) % 120) + 120) % 120;
      const x = ((Math.sin(seed) * 0.5 + 0.5) * 2 - 1) * (ROAD_HALF + 2.2);
      const p0 = this.project(x, 0.25 + (i % 5) * 0.28, z);
      const p1 = this.project(x, 0.25 + (i % 5) * 0.28, z + 5);
      if (!p0 || !p1) continue;
      const fade = clamp(1 - (z - this.camZ) / 110, 0, 1) * clamp((z - this.camZ) / 12, 0, 1);
      const col = game.overdriveActive ? '255,150,240' : i % 3 === 0 ? '255,220,140' : '120,240,255';
      ctx.strokeStyle = `rgba(${col},${0.4 * fade})`;
      ctx.lineWidth = Math.max(1, p0.s * 0.012);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------------------------------------------------------- */
  /*  ポスト                                                      */
  /* ---------------------------------------------------------- */

  private drawPost(ctx: CanvasRenderingContext2D, game: Game) {
    const W = this.W;
    const H = this.H;

    // オーバードライブ中の色被せ
    if (game.overdriveActive) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.18 + Math.sin(this.t * 12) * 0.04;
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, 'rgba(255,0,190,0.9)');
      g.addColorStop(0.5, 'rgba(0,255,255,0.7)');
      g.addColorStop(1, 'rgba(255,220,0,0.9)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // スピードライン
    if (game.overdriveActive || game.combo > 3) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const cxp = W / 2;
      const cyp = H * 0.55;
      const p = game.overdriveActive ? 1 : Math.min(1, game.combo / 10) * 0.4;
      ctx.strokeStyle = `rgba(255,255,255,${0.06 * p})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + this.t * 0.4;
        const r0 = Math.min(W, H) * (0.42 + (i % 3) * 0.06);
        const r1 = r0 + 80 + (i % 5) * 40;
        ctx.beginPath();
        ctx.moveTo(cxp + Math.cos(a) * r0, cyp + Math.sin(a) * r0 * 0.72);
        ctx.lineTo(cxp + Math.cos(a) * r1, cyp + Math.sin(a) * r1 * 0.72);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ビネット
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, W, H);

    // フラッシュ
    if (game.flash > 0.01) {
      // 画面全体を白飛びさせず、中心から放射状に光らせる
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fg = ctx.createRadialGradient(this.W * 0.5, this.H * 0.42, 0, this.W * 0.5, this.H * 0.42, Math.max(this.W, this.H) * 0.78);
      fg.addColorStop(0, `rgba(255,255,255,${Math.min(0.62, game.flash * 0.8)})`);
      fg.addColorStop(1, `rgba(255,240,255,${Math.min(0.3, game.flash * 0.34)})`);
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // グリッチ
    if (game.chromatic > 0.55) {
      if (!this.glitchBuf) {
        this.glitchBuf = document.createElement('canvas');
        this.glitchBuf.width = this.canvas.width;
        this.glitchBuf.height = this.canvas.height;
      }
      const buf = this.glitchBuf;
      const bc = buf.getContext('2d')!;
      bc.setTransform(1, 0, 0, 1, 0, 0);
      bc.clearRect(0, 0, buf.width, buf.height);
      bc.drawImage(this.canvas, 0, 0);
      const k = game.chromatic;
      const slices = 4 + Math.floor(k * 8);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < slices; i++) {
        const sy = Math.random() * buf.height;
        const h = 4 + Math.random() * 26 * k;
        const dx = (Math.random() - 0.5) * 40 * k;
        ctx.globalAlpha = 0.55 * Math.min(1, k);
        ctx.drawImage(buf, 0, sy, buf.width, h, dx, sy, buf.width, h);
      }
      ctx.restore();
    }
  }

  /* ---------------------------------------------------------- */
  /*  エフェクト発生（ゲームイベントから呼ぶ）                     */
  /* ---------------------------------------------------------- */

  gateFX(game: Game, x: number, z: number, good: boolean, power: number, color: string) {
    const fx = this.fx;
    fx.burst(x, 1.4, z, color, Math.round(26 * power), 1.2 + power * 0.5);
    fx.shards(x, 1.4, z, ['#ffffff', color, '#ffd76b'], Math.round(8 * power), 0.8 + power * 0.3);
    fx.ring(x, z, color, power);
    fx.burst(x, 0.2, z, good ? '#7dffb0' : '#ff6b8a', 14, 1.1);
  }

  crowdPuff(x: number, z: number, color: string, n = 6) {
    this.fx.burst(x, 0.5, z, color, n, 0.7);
  }

  landImpact(x: number, z: number) {
    const fx = this.fx;
    fx.ring(x, z, '#ffffff', 1.4);
    fx.shards(x, 0.1, z, ['#ff9f45', '#ffd76b', '#ff4d6d'], 16, 1.6);
    fx.burst(x, 0.3, z, '#ffd76b', 24, 1.6);
  }
}
