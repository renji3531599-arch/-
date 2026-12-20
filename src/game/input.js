import { clamp } from '../core/rng.js';

export class Input {
  constructor() {
    this.targetX = 0;
    this.rawX = 0;
    this.active = false;
    this.enabled = false;
    this.keys = { left: false, right: false };
    this.pointerId = null;
    this.onFirstTouch = null;
    this._bind();
  }

  _bind() {
    const ignore = (e) => {
      const t = e.target;
      if (!t || !t.closest) return false;
      return !!t.closest('button, a, input, .interactive, .sheet, .overlay');
    };
    this._down = (e) => {
      if (!this.enabled) return;
      if (ignore(e)) return;
      this.active = true;
      this.pointerId = e.pointerId;
      this._setFromClientX(e.clientX);
      if (this.onFirstTouch) this.onFirstTouch();
      if (e.cancelable) e.preventDefault();
    };
    this._move = (e) => {
      if (!this.enabled || !this.active) return;
      if (this.pointerId !== null && e.pointerId !== this.pointerId) return;
      this._setFromClientX(e.clientX);
      if (e.cancelable) e.preventDefault();
    };
    this._up = (e) => {
      if (e.pointerId === this.pointerId) { this.active = false; this.pointerId = null; }
    };
    this._key = (e) => {
      if (!this.enabled) return;
      const down = e.type === 'keydown';
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { this.keys.left = down; e.preventDefault(); }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') { this.keys.right = down; e.preventDefault(); }
      if (e.code === 'Escape') { if (this.onEscape) this.onEscape(); }
    };
    window.addEventListener('pointerdown', this._down, { passive: false });
    window.addEventListener('pointermove', this._move, { passive: false });
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
    window.addEventListener('keydown', this._key);
    window.addEventListener('keyup', this._key);
    window.addEventListener('blur', () => { this.keys.left = this.keys.right = false; this.active = false; });
    document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  }

  _setFromClientX(clientX) {
    const w = window.innerWidth || 1;
    const nx = clamp((clientX / w - 0.5) * 2, -1, 1);
    this.rawX = nx;
    this.targetX = nx * 4.4;
  }

  update(dt) {
    if (!this.enabled) return;
    const k = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (k !== 0) this.targetX = clamp(this.targetX + k * 6.2 * dt, -4.4, 4.4);
  }

  reset() { this.targetX = 0; this.rawX = 0; this.active = false; }
}
