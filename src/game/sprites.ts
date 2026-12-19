/**
 * ============================================================
 *  Sprites — キャラクター/光/コインのオフスクリーンキャッシュ
 *  毎フレームの生成コストをゼロにして 60fps を守る
 * ============================================================
 */
import { TIERS } from '../meta/progress.ts';

function make(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hex2rgb(h: string): [number, number, number] {
  const s = h.replace('#', '');
  const v = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
/** 2色ミックス */
export function mix(a: string, b: string, t: number): string {
  const A = hex2rgb(a);
  const B = hex2rgb(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(A[2] + (B[2] - A[2]) * t)})`;
}

const glowCache = new Map<string, HTMLCanvasElement>();
export function getGlow(color: string): HTMLCanvasElement {
  let c = glowCache.get(color);
  if (c) return c;
  const size = 128;
  c = make(size, size);
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, color);
  grd.addColorStop(0.22, color);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 1;
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  glowCache.set(color, c);
  return c;
}

const unitCache: HTMLCanvasElement[] = [];
const UNIT_SIZE = 160;

/** かわいい群衆キャラ（ティア別） */
export function getUnit(tier: number, k = 1): HTMLCanvasElement {
  const key = tier * 16 + k;
  if (unitCache[key]) return unitCache[key];
  const c = make(UNIT_SIZE * k, UNIT_SIZE * k);
  const g = c.getContext('2d')!;
  g.scale(k, k);
  const t = TIERS[Math.min(TIERS.length - 1, tier)];
  const cx = UNIT_SIZE / 2;
  const bottom = UNIT_SIZE - 26;

  // 体
  const h = 78;
  const w = 66;
  const grd = g.createLinearGradient(cx - w / 2, bottom - h, cx + w / 2, bottom);
  grd.addColorStop(0, mix(t.color, '#ffffff', 0.55));
  grd.addColorStop(0.16, t.glow);
  grd.addColorStop(0.5, t.color);
  grd.addColorStop(1, t.dark);
  g.fillStyle = grd;

  g.beginPath();
  // しずく型ボディ
  const topY = bottom - h;
  g.moveTo(cx - w / 2, bottom - 8);
  g.quadraticCurveTo(cx - w / 2 - 5, bottom - h * 0.55, cx - w * 0.3, topY + 12);
  g.quadraticCurveTo(cx, topY - 12, cx + w * 0.3, topY + 12);
  g.quadraticCurveTo(cx + w / 2 + 5, bottom - h * 0.55, cx + w / 2, bottom - 8);
  g.quadraticCurveTo(cx + w / 2 - 4, bottom + 8, cx, bottom + 8);
  g.quadraticCurveTo(cx - w / 2 + 4, bottom + 8, cx - w / 2, bottom - 8);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(8,2,20,0.72)';
  g.lineWidth = 5;
  g.stroke();

  // ハイライト
  g.globalAlpha = 0.34;
  const hg = g.createRadialGradient(cx - 14, topY + 22, 2, cx - 14, topY + 22, 26);
  hg.addColorStop(0, '#ffffff');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hg;
  g.beginPath();
  g.ellipse(cx - 14, topY + 24, 18, 14, -0.4, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;

  // 目
  const eyeY = topY + 40;
  for (const sx of [-1, 1]) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(cx + sx * 14, eyeY, 8.6, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = t.eye;
    g.beginPath();
    g.ellipse(cx + sx * 14 + sx * 1.5, eyeY + 2, 5.6, 7, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.arc(cx + sx * 14 + sx * 1.5 - 1.6, eyeY - 1.6, 2.1, 0, Math.PI * 2);
    g.fill();
  }

  // 口
  g.strokeStyle = t.eye;
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(cx, eyeY + 15, 5.5, 0.25 * Math.PI, 0.75 * Math.PI);
  g.stroke();

  // ティア別アクセサリ
  if (tier === 1) {
    // クリスタルの角
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx + sx * 18, topY + 8);
      g.lineTo(cx + sx * 26, topY - 18);
      g.lineTo(cx + sx * 32, topY + 6);
      g.closePath();
      g.fill();
    }
  } else if (tier === 2) {
    // 炎
    g.globalAlpha = 0.9;
    const fg = g.createRadialGradient(cx, topY - 6, 2, cx, topY - 6, 30);
    fg.addColorStop(0, '#fff8c0');
    fg.addColorStop(0.5, '#ffb347');
    fg.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = fg;
    g.beginPath();
    g.ellipse(cx, topY - 4, 24, 30, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  } else if (tier === 3) {
    // バイザー
    g.fillStyle = 'rgba(10,0,20,0.75)';
    g.beginPath();
    g.roundRect(cx - 34, eyeY - 16, 68, 24, 10);
    g.fill();
    g.strokeStyle = t.glow;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = t.glow;
    g.fillRect(cx - 26, eyeY - 5, 52, 4);
  } else if (tier === 4) {
    // 王冠 + 後光
    g.globalAlpha = 0.35;
    const hg2 = g.createRadialGradient(cx, topY + 10, 4, cx, topY + 10, 70);
    hg2.addColorStop(0, '#fff7b0');
    hg2.addColorStop(1, 'rgba(255,220,80,0)');
    g.fillStyle = hg2;
    g.fillRect(0, 0, UNIT_SIZE, UNIT_SIZE);
    g.globalAlpha = 1;
    g.fillStyle = '#ffe066';
    g.beginPath();
    g.moveTo(cx - 26, topY + 6);
    g.lineTo(cx - 26, topY - 16);
    g.lineTo(cx - 12, topY - 2);
    g.lineTo(cx, topY - 22);
    g.lineTo(cx + 12, topY - 2);
    g.lineTo(cx + 26, topY - 16);
    g.lineTo(cx + 26, topY + 6);
    g.closePath();
    g.fill();
  }

  unitCache[key] = c;
  return c;
}

let shadowC: HTMLCanvasElement | null = null;
export function getShadow(): HTMLCanvasElement {
  if (shadowC) return shadowC;
  const c = make(96, 48);
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(48, 24, 2, 48, 24, 46);
  grd.addColorStop(0, 'rgba(0,0,0,0.5)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0.22)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.ellipse(48, 24, 46, 22, 0, 0, Math.PI * 2);
  g.fill();
  shadowC = c;
  return c;
}

let coinC: HTMLCanvasElement | null = null;
export function getCoin(): HTMLCanvasElement {
  if (coinC) return coinC;
  const s = 128;
  const c = make(s, s);
  const g = c.getContext('2d')!;
  const cx = s / 2;
  // 外周グロー
  const gl = g.createRadialGradient(cx, cx, 10, cx, cx, 60);
  gl.addColorStop(0, 'rgba(255,230,120,0.55)');
  gl.addColorStop(1, 'rgba(255,190,40,0)');
  g.fillStyle = gl;
  g.fillRect(0, 0, s, s);
  // 本体
  const grd2 = g.createLinearGradient(0, 20, s, s);
  grd2.addColorStop(0, '#fff6c4');
  grd2.addColorStop(0.45, '#ffd24a');
  grd2.addColorStop(1, '#e08a12');
  g.fillStyle = grd2;
  g.beginPath();
  g.arc(cx, cx, 40, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cx, 33, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#8a5200';
  g.font = 'bold 46px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('¥', cx, cx + 2);
  coinC = c;
  return c;
}

/** ゲートの光の柱用グラデーション */
let beamC: HTMLCanvasElement | null = null;
export function getBeam(): HTMLCanvasElement {
  if (beamC) return beamC;
  const c = make(8, 128);
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 128, 0, 0);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.28)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 8, 128);
  beamC = c;
  return c;
}

/** 星形（紙吹雪） */
export function drawStar(g: CanvasRenderingContext2D, x: number, y: number, r: number, spikes = 5, inset = 0.45) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  g.beginPath();
  g.moveTo(x, y - r);
  for (let i = 0; i < spikes; i++) {
    g.lineTo(x + Math.cos(rot) * r, y + Math.sin(rot) * r);
    rot += step;
    g.lineTo(x + Math.cos(rot) * r * inset, y + Math.sin(rot) * r * inset);
    rot += step;
  }
  g.closePath();
}

const patternCache = new Map<string, HTMLCanvasElement>();
/** 危険地帯のストライプ */
export function getHazardTex(): HTMLCanvasElement {
  const key = 'hazard';
  const cached = patternCache.get(key);
  if (cached) return cached;
  const c = make(64, 64);
  const g = c.getContext('2d')!;
  g.fillStyle = '#1a0713';
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#ff2d55';
  g.lineWidth = 12;
  for (let i = -64; i < 128; i += 26) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 64, 64);
    g.stroke();
  }
  patternCache.set(key, c);
  return c;
}
