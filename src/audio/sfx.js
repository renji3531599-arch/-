import { GATE_TYPES } from '../data/config.js';

const PENTA = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];

export class Sfx {
  constructor(core) {
    this.core = core;
    this.ctx = core.ctx;
    this.lastGate = 0;
  }

  _now() { return this.core.ctx.currentTime; }

  _gain(v, pan = 0, bus = null) {
    const ctx = this.core.ctx;
    const g = ctx.createGain();
    g.gain.value = v;
    let node = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      node = p;
    }
    node.connect(bus || this.core.sfxBus);
    return { g, out: node };
  }

  _noise(t, dur, freq, q, gain, pan, type = 'bandpass', sweepTo = null) {
    const core = this.core, ctx = core.ctx;
    const n = core.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    n.connect(f); f.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(core.sfxBus); } else g.connect(core.sfxBus);
    this.core.send(g, 0.16, 0);
    n.start(t); n.stop(t + dur + 0.02);
  }

  _tone(t, type, f0, f1, dur, gain, pan = 0, verb = 0, delay = 0) {
    const core = this.core, ctx = core.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(core.sfxBus); } else g.connect(core.sfxBus);
    this.core.send(g, verb, delay);
    o.start(t); o.stop(t + dur + 0.03);
    return o;
  }

  _bell(t, freq, dur = 1.2, gain = 0.15, pan = 0, verb = 0.5, delay = 0.18, ratio = 2.01, index = 2.2) {
    const core = this.core, ctx = core.ctx;
    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.value = freq;
    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.value = freq * ratio;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(freq * index, t);
    mg.gain.exponentialRampToValueAtTime(freq * 0.05, t + dur * 0.9);
    mod.connect(mg); mg.connect(carrier.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    carrier.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(core.sfxBus); } else g.connect(core.sfxBus);
    this.core.send(g, verb, delay);
    carrier.start(t); mod.start(t);
    carrier.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
  }

  _sub(t, f0, f1, dur, gain) {
    this._tone(t, 'sine', f0, f1, dur, gain, 0, 0.06, 0);
  }

  tick() {
    if (!this.ctx) return;
    const t = this._now();
    this._tone(t, 'sine', 2100, 1700, 0.055, 0.05, 0, 0.05, 0);
    this._noise(t, 0.03, 4800, 1.5, 0.018, 0, 'highpass');
  }

  ui() {
    if (!this.ctx) return;
    const t = this._now();
    this._tone(t, 'sine', 880, 1320, 0.12, 0.05, 0, 0.3, 0.1);
    this._tone(t, 'sine', 1760, 2640, 0.16, 0.02, 0, 0.4, 0.1);
  }

  gate(combo, op, fever) {
    if (!this.ctx) return;
    const t = this._now();
    const color = op.color || GATE_TYPES.mul.color;
    const pan = op.side === 0 ? -0.38 : 0.38;
    this._noise(t, 0.32, 320, 0.7, 0.05, pan, 'bandpass', 2600);
    this._sub(t, 150, 48, 0.22, 0.22);
    const idx = Math.min(PENTA.length - 1, (combo - 1) % 7 + Math.floor(Math.min(combo - 1, 20) / 7) * 3);
    const f = PENTA[Math.max(0, idx)] * 2;
    this._bell(t, f, 1.0 + (op.rare ? 0.7 : 0), op.rare ? 0.16 : 0.12, pan, 0.55, 0.22);
    if (op.rare) {
      this._bell(t + 0.03, f * 1.5, 1.6, 0.07, -pan, 0.6, 0.3);
      this._noise(t, 0.5, 6000, 0.8, 0.03, 0, 'highpass');
    }
    if (fever) {
      this._bell(t + 0.02, f * 2, 0.9, 0.05, -pan, 0.6, 0.25);
      this._tone(t, 'sawtooth', 55, 55, 0.25, 0.04, 0, 0.2, 0);
    }
    if (op.type === 'pct') {
      this._tone(t, 'triangle', 880, 1174, 0.25, 0.03, pan, 0.3, 0.1);
    }
    this.lastGate = t;
  }

  star() {
    if (!this.ctx) return;
    const t = this._now();
    const base = PENTA[9];
    [1, 1.25, 1.5, 2].forEach((m, i) => {
      this._bell(t + i * 0.055, base * m, 0.7, 0.055, (i - 1.5) * 0.2, 0.45, 0.2);
    });
    this._noise(t, 0.3, 7000, 0.8, 0.02, 0, 'highpass');
  }

  miss() {
    if (!this.ctx) return;
    const t = this._now();
    this._noise(t, 0.4, 800, 0.6, 0.045, 0, 'bandpass', 220);
    this._tone(t, 'sine', 220, 140, 0.3, 0.03, 0, 0.2, 0);
  }

  curse() {
    if (!this.ctx) return;
    const t = this._now();
    this._sub(t, 90, 32, 0.8, 0.32);
    this._tone(t, 'sawtooth', 73.42, 55, 0.7, 0.09, -0.2, 0.25, 0);
    this._tone(t, 'sawtooth', 77.78, 58.27, 0.7, 0.075, 0.2, 0.25, 0);
    this._noise(t, 0.5, 900, 0.8, 0.06, 0, 'lowpass', 120);
  }

  shield() {
    if (!this.ctx) return;
    const t = this._now();
    [523.25, 783.99, 1046.5].forEach((f, i) => this._bell(t + i * 0.04, f, 1.4, 0.06, (i - 1) * 0.3, 0.6, 0.2));
    this._noise(t, 0.5, 3000, 0.7, 0.02, 0, 'bandpass', 8000);
  }

  shieldBreak() {
    if (!this.ctx) return;
    const t = this._now();
    this._noise(t, 0.8, 9000, 0.5, 0.1, 0, 'highpass', 1200);
    this._sub(t, 120, 40, 0.9, 0.28);
    [1568, 1318.5, 1046.5].forEach((f, i) => this._bell(t + i * 0.05, f, 1.4, 0.05, 0, 0.7, 0.2));
  }

  fever() {
    if (!this.ctx) return;
    const t = this._now();
    this._noise(t - 0.05, 0.55, 200, 0.9, 0.09, 0, 'bandpass', 5200);
    [220, 329.63, 440, 659.25, 880].forEach((f, i) => this._bell(t + 0.06 + i * 0.025, f, 2.2, 0.07, (i - 2) * 0.15, 0.65, 0.25));
    this._sub(t, 110, 55, 0.9, 0.25);
    this._noise(t, 0.8, 9000, 0.7, 0.04, 0, 'highpass');
  }

  feverEnd() {
    if (!this.ctx) return;
    const t = this._now();
    this._noise(t, 0.5, 6000, 0.6, 0.035, 0, 'highpass', 700);
    this._bell(t, 440, 1.2, 0.05, 0, 0.6, 0.2);
  }

  milestone(log) {
    if (!this.ctx) return;
    const t = this._now();
    const base = 220 * Math.pow(2, Math.min(6, Math.floor(log / 8)) / 3);
    this._sub(t, 90, 40, 1.4, 0.3);
    [1, 1.5, 2, 2.52, 3].forEach((m, i) => {
      this._bell(t + i * 0.03, base * m, 2.8, 0.09 - i * 0.012, (i - 2) * 0.2, 0.75, 0.35);
    });
    this._noise(t, 1.2, 1200, 0.6, 0.035, 0, 'bandpass', 8000);
  }

  shimmer() {
    if (!this.ctx) return;
    const t = this._now();
    this._bell(t, 2093, 0.8, 0.035, 0.2, 0.5, 0.2);
    this._bell(t + 0.03, 2637, 0.9, 0.028, -0.2, 0.5, 0.2);
  }

  zenithApproach() {
    if (!this.ctx) return;
    const t = this._now();
    this._sub(t, 45, 55, 6.2, 0.16);
    const ctx = this.core.ctx;
    const n = this.core.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = 1.6;
    f.frequency.setValueAtTime(180, t);
    f.frequency.exponentialRampToValueAtTime(4800, t + 6.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 4.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 6.4);
    n.connect(f); f.connect(g); g.connect(this.core.sfxBus);
    this.core.send(g, 0.3, 0);
    n.start(t); n.stop(t + 6.5);
    for (let i = 0; i < 8; i++) {
      const tt = t + 0.6 + i * 0.7;
      this._bell(tt, PENTA[[0, 2, 4, 2, 5, 4, 7, 5][i]], 1.4, 0.03, (i % 2 ? 0.25 : -0.25), 0.7, 0.3);
    }
  }

  zenithCharge() {
    if (!this.ctx) return;
    const t = this._now();
    this._tone(t, 'sawtooth', 110, 440, 1.4, 0.035, 0, 0.4, 0.2);
    this._noise(t, 1.4, 400, 0.8, 0.04, 0, 'bandpass', 4000);
  }

  zenith() {
    if (!this.ctx) return;
    const t = this._now();
    this._sub(t, 100, 30, 3.4, 0.4);
    const chord = [110, 220, 277.18, 329.63, 440, 554.37, 659.25, 880];
    chord.forEach((f, i) => {
      this._bell(t + i * 0.035, f, 4.2, 0.075, (i / chord.length - 0.5) * 0.6, 0.8, 0.4, 2.01, 1.4);
    });
    this._noise(t - 0.1, 1.6, 400, 0.8, 0.08, 0, 'bandpass', 9000);
    this._noise(t, 4.2, 7000, 0.6, 0.03, 0, 'highpass');
    // shimmer tail
    for (let i = 0; i < 5; i++) {
      this._bell(t + 0.6 + i * 0.16, 1568 * Math.pow(2, i / 7), 2.4, 0.03, (i - 2) * 0.2, 0.7, 0.3);
    }
  }

  collapse() {
    if (!this.ctx) return;
    const t = this._now();
    this._sub(t, 140, 24, 2.0, 0.34);
    this._tone(t, 'sawtooth', 440, 55, 1.6, 0.07, 0, 0.4, 0.15);
    this._noise(t, 1.8, 5000, 0.6, 0.05, 0, 'lowpass', 200);
    this._bell(t, 220, 2.4, 0.06, 0, 0.8, 0.3);
  }

  coin() {
    if (!this.ctx) return;
    const t = this._now();
    this._bell(t, 1046.5, 0.55, 0.05, 0, 0.3, 0.1);
    this._bell(t + 0.05, 1568, 0.7, 0.04, 0, 0.35, 0.1);
  }

  upgrade() {
    if (!this.ctx) return;
    const t = this._now();
    [440, 554.37, 659.25, 880].forEach((f, i) => this._bell(t + i * 0.06, f, 1.4, 0.055, (i - 1.5) * 0.2, 0.5, 0.2));
    this._noise(t, 0.6, 3000, 0.6, 0.03, 0, 'bandpass', 9000);
  }
}
