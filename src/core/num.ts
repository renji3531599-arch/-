/**
 * ============================================================
 *  Big — 対数表現の超巨大数値エンジン
 *  value = 10^l
 *  これにより 10^308 の壁を越えて "桁の崩壊" まで表現できる。
 * ============================================================
 */

/** 日本語の巨大数単位（4桁刻み） */
const JP_UNITS = [
  '', '万', '億', '兆', '京', '垓', '秭', '穣', '溝', '澗', '正', '載',
  '極', '恒河沙', '阿僧祇', '那由他', '不可思議', '無量大数',
];

const GLITCH_CHARS = '█▓▒░⣿⡿⢿⣷⣯⣟⡷⢾⣻ᛯᛰᚠᚢᚦᚨᚱᚲᛃᛇᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟΞΔΨΩ∑∏∂√∞≡≋⌁⌘⎔';
const GLYPH = '0123456789ABCDEF';

export class Big {
  /** log10(value). -Infinity = 0 */
  l: number;

  constructor(l = -Infinity) {
    this.l = l;
  }

  static zero(): Big {
    return new Big(-Infinity);
  }
  static one(): Big {
    return new Big(0);
  }
  static from(n: number): Big {
    if (!isFinite(n) || n <= 0) return new Big(-Infinity);
    return new Big(Math.log10(n));
  }
  static fromLog(l: number): Big {
    return new Big(l);
  }

  clone(): Big {
    return new Big(this.l);
  }
  get isZero(): boolean {
    return this.l === -Infinity || this.l < -300;
  }
  get log(): number {
    return this.l;
  }

  add(o: Big): Big {
    if (o.l === -Infinity) return new Big(this.l);
    if (this.l === -Infinity) return new Big(o.l);
    const hi = Math.max(this.l, o.l);
    const lo = Math.min(this.l, o.l);
    if (hi - lo > 16) return new Big(hi);
    return new Big(hi + Math.log10(1 + Math.pow(10, lo - hi)));
  }

  addNum(n: number): Big {
    return this.add(Big.from(n));
  }

  sub(o: Big): Big {
    if (this.l === -Infinity) return Big.zero();
    if (o.l === -Infinity) return new Big(this.l);
    if (o.l >= this.l) return Big.zero();
    if (this.l - o.l > 16) return new Big(this.l);
    return new Big(this.l + Math.log10(1 - Math.pow(10, o.l - this.l)));
  }

  mul(o: Big): Big {
    if (this.l === -Infinity || o.l === -Infinity) return Big.zero();
    return new Big(this.l + o.l);
  }
  mulNum(n: number): Big {
    return this.mul(Big.from(n));
  }
  div(o: Big): Big {
    if (o.l === -Infinity) return Big.zero();
    if (this.l === -Infinity) return Big.zero();
    return new Big(this.l - o.l);
  }
  divNum(n: number): Big {
    return this.div(Big.from(n));
  }
  pow(p: number): Big {
    if (this.l === -Infinity) return Big.zero();
    return new Big(this.l * p);
  }

  min(o: Big): Big {
    return this.l <= o.l ? this : o;
  }
  max(o: Big): Big {
    return this.l >= o.l ? this : o;
  }

  lt(o: Big): boolean {
    return this.l < o.l;
  }
  lte(o: Big): boolean {
    return this.l <= o.l;
  }
  gt(o: Big): boolean {
    return this.l > o.l;
  }
  gte(o: Big): boolean {
    return this.l >= o.l;
  }

  /** 実数化（1e308でクランプ） */
  val(): number {
    if (this.l === -Infinity) return 0;
    if (this.l > 308) return Number.MAX_VALUE;
    return Math.pow(10, this.l);
  }
  /** 上限つき整数 */
  intVal(cap = 1e15): number {
    const v = this.val();
    return Math.min(cap, Math.round(v));
  }
  floorInt(): number {
    const v = this.val();
    return v < 1e15 ? Math.floor(v) : 1e15;
  }

  /** 0..1 の正規化（対数スケール） */
  norm(fromL: number, toL: number): number {
    if (this.l === -Infinity) return 0;
    return clamp01((this.l - fromL) / (toL - fromL));
  }
}

export function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/* ------------------------------------------------------------------ */
/*  フォーマット                                                        */
/* ------------------------------------------------------------------ */

const nfInt = new Intl.NumberFormat('en-US');

/** 3桁区切りの整数 */
export function comma(n: number): string {
  if (n < 1e15) return nfInt.format(Math.round(n));
  return n.toExponential(2);
}

export interface FmtOpts {
  glitch?: boolean;
  precise?: boolean;
}

/**
 * メインの数値フォーマット。
 * 1 〜 9999 → そのまま / 万・億・兆…無量大数 → 指数表記 → 崩壊
 */
export function fmt(b: Big | number, opts: FmtOpts = {}): string {
  const l = typeof b === 'number' ? (b <= 0 ? -Infinity : Math.log10(b)) : b.l;
  if (l === -Infinity || !isFinite(l)) return '0';

  if (l < 4) {
    const v = Math.pow(10, l);
    if (v < 10) return trimNum(v, 1);
    return comma(Math.floor(v + 1e-9));
  }

  if (l < 4 * (JP_UNITS.length - 1) + 4) {
    const k = Math.min(JP_UNITS.length - 1, Math.floor(l / 4));
    const mant = Math.pow(10, l - k * 4);
    const unit = JP_UNITS[k];
    if (!unit) return comma(Math.floor(Math.pow(10, l)));
    if (mant >= 1000) return '999' + unit;
    const s = mant >= 100 ? Math.floor(mant).toString() : mant >= 10 ? mant.toFixed(1) : mant.toFixed(2);
    return stripZeros(s) + unit;
  }

  const mant = Math.pow(10, l - Math.floor(l));
  const e = Math.floor(l);
  if (opts.precise) return `${mant.toFixed(2)}e${comma(e)}`;
  if (l < 320) return `${mant.toFixed(2)}e${comma(e)}`;

  if (l < 360) {
    return `10^${fmt(new Big(Math.log10(e)), opts)}`;
  }

  if (opts.glitch !== false) return glitchText(l, mant);
  return '∞';
}

function glitchText(l: number, mant: number): string {
  const seed = Math.floor(l * 1.7) + Math.floor(performance.now() / 90);
  let r = seed;
  const rnd = () => {
    r = (r * 1103515245 + 12345) & 0x7fffffff;
    return r / 0x7fffffff;
  };
  let out = '';
  const len = 5 + Math.floor(rnd() * 5);
  for (let i = 0; i < len; i++) {
    out += GLITCH_CHARS[Math.floor(rnd() * GLITCH_CHARS.length)];
  }
  if (rnd() > 0.55) out += GLYPH[Math.floor(mant) % 16];
  if (rnd() > 0.75) out += '∞';
  return out;
}

function stripZeros(s: string): string {
  return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s;
}
function trimNum(v: number, d: number): string {
  return stripZeros(v.toFixed(d));
}

/** 桁数（10の何乗か） */
export function digitLabel(b: Big): string {
  const l = b.l;
  if (!isFinite(l) || l < 0) return '0桁';
  const d = Math.floor(l) + 1;
  return `${comma(d)}桁`;
}

/** コンパクト表記 */
export function fmtNum(n: number): string {
  return fmt(Big.from(n));
}

/** 経過時間 mm:ss */
export function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
