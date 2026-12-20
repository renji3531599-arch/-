/**
 * Log-space number utility.
 * Every value is stored as log10(value). Zero / negative collapse to -Infinity.
 * This lets the procession grow far past Number.MAX_VALUE while staying exact
 * enough for display (3 significant digits) and comparisons.
 */
export const ZERO = -Infinity;

export const fromNumber = (n) => (n > 0 ? Math.log10(n) : -Infinity);
export const toNumber = (l) => (Number.isFinite(l) ? Math.pow(10, l) : l > 0 ? Infinity : 0);
export const mul = (a, b) => (a === -Infinity || b === -Infinity ? -Infinity : a + b);
export const pow = (a, p) => (a === -Infinity ? -Infinity : a * p);
export const div = (a, b) => (a === -Infinity || b === -Infinity ? -Infinity : a - b);
export const gt = (a, b) => a > b;
export const gte = (a, b) => a >= b;
export const lt = (a, b) => a < b;

/** log10(a + b) without leaving log space. */
export function add(a, b) {
  if (a === -Infinity) return b;
  if (b === -Infinity) return a;
  const hi = a > b ? a : b;
  const lo = a > b ? b : a;
  const d = lo - hi;
  if (d < -15) return hi;
  return hi + Math.log10(1 + Math.pow(10, d));
}

export function sub(a, b) {
  if (b === -Infinity) return a;
  if (a === -Infinity) return -Infinity;
  if (b >= a) return -Infinity;
  const d = b - a;
  if (d < -15) return a;
  return a + Math.log10(1 - Math.pow(10, d));
}

export function clampLog(l, minLog, maxLog) {
  return Math.min(maxLog, Math.max(minLog, l));
}
