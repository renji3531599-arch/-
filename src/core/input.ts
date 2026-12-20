// ---------------------------------------------------------------
// input — one-finger steering, taps, keyboard fallback
// ---------------------------------------------------------------
import { clamp } from './util';

export type InputCallbacks = {
  onTap: () => void;
  onSteer: (targetX: number) => void;
};

export class Input {
  enabled = false;
  /** world-x the player is aiming for */
  targetX = 0;
  halfWidth = 6;
  private down = false;
  private downT = 0;
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private moved = 0;
  private keys = new Set<string>();
  private cb: InputCallbacks;
  private px2world = 0.02;

  constructor(cb: InputCallbacks) {
    this.cb = cb;
    const opts = { passive: false } as AddEventListenerOptions;
    window.addEventListener('pointerdown', this.onDown, opts);
    window.addEventListener('pointermove', this.onMove, opts);
    window.addEventListener('pointerup', this.onUp, opts);
    window.addEventListener('pointercancel', this.onUp, opts);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    // stop iOS pinch-zoom / double-tap zoom / callouts
    window.addEventListener('gesturestart', (e) => e.preventDefault());
    window.addEventListener('dblclick', (e) => e.preventDefault());
    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setTrack(halfWidth: number, screenWidthPx: number): void {
    this.halfWidth = halfWidth;
    this.px2world = (halfWidth * 2) / clamp(screenWidthPx * 0.62, 220, 700);
  }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    this.down = true;
    this.downT = performance.now();
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.lastX = e.clientX;
    this.moved = 0;
  };

  private onMove = (e: PointerEvent) => {
    if (!this.enabled || !this.down) return;
    e.preventDefault();
    const dx = e.clientX - this.lastX;
    this.lastX = e.clientX;
    this.moved += Math.abs(dx) + Math.abs(e.movementY ?? 0);
    // camera faces +z: world +x renders screen-left, so drag delta is negated
    this.targetX = clamp(this.targetX - dx * this.px2world, -this.halfWidth, this.halfWidth);
    this.cb.onSteer(this.targetX);
  };

  private onUp = (e: PointerEvent) => {
    if (!this.down) return;
    this.down = false;
    if (!this.enabled) return;
    const dt = performance.now() - this.downT;
    const dist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (dt < 260 && dist < 14 && this.moved < 20) this.cb.onTap();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'a', 'd', 'A', 'D'].includes(e.key)) e.preventDefault();
    this.keys.add(e.key.toLowerCase());
    if ((e.key === ' ' || e.key === 'ArrowUp') && this.enabled) this.cb.onTap();
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());

  /** advance keyboard steering (called each frame while running) */
  update(dt: number): void {
    if (!this.enabled) return;
    let dir = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) dir -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) dir += 1;
    if (dir !== 0) {
      this.targetX = clamp(this.targetX + dir * dt * 14, -this.halfWidth, this.halfWidth);
      this.cb.onSteer(this.targetX);
    }
  }

  /** programmatic steering reset (new run) */
  reset(): void {
    this.targetX = 0;
    this.down = false;
    this.keys.clear();
  }
}
