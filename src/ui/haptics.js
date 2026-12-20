let enabled = true;
let supported = false;
try { supported = typeof navigator !== 'undefined' && 'vibrate' in navigator; } catch (e) {}

export function setHaptics(on) { enabled = !!on; }
export function hasHaptics() { return supported; }

const patterns = {
  tap: [7],
  gate: [10, 18, 9],
  gateBig: [18, 26, 12, 30, 18],
  star: [6, 24, 6],
  curse: [34],
  fever: [16, 30, 16, 30, 44],
  shield: [8, 30, 16],
  zenith: [24, 40, 24, 40, 60],
  collapse: [70],
  warn: [12, 40, 12],
};

export function haptic(name) {
  if (!enabled || !supported) return;
  const p = patterns[name] || patterns.tap;
  try { navigator.vibrate(p); } catch (e) {}
}
