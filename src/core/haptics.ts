// ---------------------------------------------------------------
// haptics — tactile echoes of the on-screen juice
// ---------------------------------------------------------------
import { loadSave } from './save';

export function haptic(pattern: number | number[]): void {
  try {
    if (!loadSave().settings.hapt) return;
    const nav = navigator as Navigator & { vibrate?: (p: number | number[]) => boolean };
    if (typeof nav.vibrate === 'function') nav.vibrate(pattern);
  } catch {
    /* unsupported platform — visual juice carries the feel */
  }
}

export const HAP = {
  tick: () => haptic(8),
  gate: () => haptic(12),
  big: () => haptic([0, 18, 30, 18]),
  hit: () => haptic([0, 30, 40, 60]),
  smash: () => haptic([0, 12, 40, 12, 80]),
  ui: () => haptic(6),
  buy: () => haptic([0, 10, 24, 10]),
};
