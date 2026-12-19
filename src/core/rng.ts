/** 軽量な決定論的乱数（xorshift128） */
export class RNG {
  private a = 123456789;
  private b = 362436069;
  private c = 521288629;
  private d = 88675123;

  constructor(seed = Date.now()) {
    this.seed(seed);
  }

  seed(s: number) {
    this.a = (s ^ 0x9e3779b9) >>> 0 || 123456789;
    this.b = (s * 1103515245 + 12345) >>> 0 || 362436069;
    this.c = (s * 214013 + 2531011) >>> 0 || 521288629;
    this.d = (s * 16807 + 11) >>> 0 || 88675123;
  }

  next(): number {
    const t = this.a ^ (this.a << 11);
    this.a = this.b;
    this.b = this.c;
    this.c = this.d;
    this.d = (this.d ^ (this.d >>> 19)) ^ (t ^ (t >>> 8));
    return (this.d >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }
  pick<T>(arr: T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }
  /** 重み付き抽選 */
  weighted<T>(items: T[], weights: number[]): T {
    let total = 0;
    for (let i = 0; i < weights.length; i++) total += weights[i];
    let r = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }
}

export const rand = Math.random;
export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
export function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}
export function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}
export function easeOutQuint(t: number) {
  return 1 - Math.pow(1 - t, 5);
}
export function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function easeOutBack(t: number) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
export function easeOutElastic(t: number) {
  const c4 = (2 * Math.PI) / 3;
  return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
}
/** フレームレート非依存の指数補間 */
export function damp(current: number, target: number, lambda: number, dt: number) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}
