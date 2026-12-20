// ---------------------------------------------------------------
// util — math, easing, rng, formatting, tiny pools
// ---------------------------------------------------------------
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const inv = (a: number, b: number, v: number) => (b === a ? 0 : (v - a) / (b - a));
/** frame-rate independent exponential smoothing */
export const damp = (cur: number, target: number, lambda: number, dt: number) =>
  lerp(cur, target, 1 - Math.exp(-lambda * dt));
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const randInt = (a: number, b: number) => Math.floor(rand(a, b + 1));
export const pick = <T>(arr: readonly T[]): T => arr[(Math.random() * arr.length) | 0];
export const chance = (p: number) => Math.random() < p;

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t: number) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
export const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/** deterministic PRNG (mulberry32) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- number formatting ----------------
const SUP = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
const sup = (n: number) => String(n).split('').map((d) => SUP[+d] ?? d).join('');

/** compact integer with grouping */
export function fmtInt(n: number): string {
  const x = Math.max(0, Math.round(n));
  if (x < 1e6) return x.toLocaleString('en-US');
  if (x < 1e9) return trim3(x / 1e6) + 'M';
  if (x < 1e12) return trim3(x / 1e9) + 'B';
  if (x < 1e15) return trim3(x / 1e12) + 'T';
  return fmtSci(x);
}
function trim3(v: number): string {
  if (v >= 100) return String(Math.round(v));
  if (v >= 10) return v.toFixed(1).replace(/\.0$/, '');
  return v.toFixed(2).replace(/\.?0+$/, '');
}
/** a×10ⁿ with unicode superscripts — the "桁超越" moment */
export function fmtSci(n: number): string {
  if (!isFinite(n) || n <= 0) return '0';
  const e = Math.floor(Math.log10(n));
  const m = n / Math.pow(10, e);
  return `${trim3(m)}×10${sup(e)}`;
}
/** unified power/HP display */
export function fmtBig(n: number): string {
  if (n < 1e6) return Math.round(n).toLocaleString('en-US');
  if (n < 1e9) return trim3(n / 1e6) + 'M';
  if (n < 1e12) return trim3(n / 1e9) + 'B';
  if (n < 1e15) return trim3(n / 1e12) + 'T';
  return fmtSci(n);
}
/** signed delta for popups */
export function fmtDelta(n: number): string {
  const s = fmtBig(Math.abs(n));
  return (n >= 0 ? '+' : '−') + s;
}

/** magnitude tier 0..9 for color ramping */
export function magTier(n: number): number {
  if (n < 1e3) return 0;
  if (n < 1e6) return 1;
  if (n < 1e9) return 2;
  if (n < 1e12) return 3;
  if (n < 1e15) return 4;
  if (n < 1e18) return 5;
  if (n < 1e24) return 6;
  if (n < 1e30) return 7;
  return 8;
}
export const MAG_COLORS = ['#eef4ff', '#aef4ff', '#7ef7d0', '#ffe27a', '#ffb62e', '#ff7a5c', '#ff4d8f', '#c86bff', '#ffffff'];

// ---------------- generic pool ----------------
export class Pool<T> {
  private items: T[] = [];
  constructor(private factory: () => T, pre = 0) {
    for (let i = 0; i < pre; i++) this.items.push(factory());
  }
  get(): T {
    return this.items.pop() ?? this.factory();
  }
  put(x: T): void {
    this.items.push(x);
  }
  get size(): number {
    return this.items.length;
  }
}
