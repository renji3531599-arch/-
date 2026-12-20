// ---------------------------------------------------------------
// audio — WebAudio engine: sample playback + reactive music director
// ---------------------------------------------------------------
import { SFX, THEME } from '../generated/assets';
import { clamp } from './util';

type BusName = 'sfx' | 'ui' | 'music';
export interface PlayOpts {
  rate?: number;
  gain?: number;
  pan?: number;
  bus?: BusName;
  delay?: number;
}

const A4 = 440;
const NOTE = (semi: number) => A4 * Math.pow(2, semi / 12); //0 = A4
// scale degrees in semitones from A (natural minor)
const CHORDS = [
  { root: -12, triad: [0, 3, 7] }, // Am  (A2)
  { root: -16, triad: [0, 4, 7] }, // F   (F2)
  { root: -9, triad: [0, 4, 7] }, // C   (C3)
  { root: -14, triad: [0, 4, 7] }, // G   (G2)
];

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private comp!: DynamicsCompressorNode;
  private busSfx!: GainNode;
  private busUi!: GainNode;
  private busMusic!: GainNode;
  private duck!: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private decoded = 0;
  private total = 0;
  private failed: string[] = [];
  private started = false;
  private hidden = false;

  // music state
  private mode: 'off' | 'menu' | 'run' = 'off';
  private intensity = 0;
  private intensityTarget = 0;
  private step = 0; // 16th note counter
  private nextNoteTime = 0;
  private timer: number | null = null;
  private bpm = 126;
  private themeBuf: AudioBuffer | null = null;
  private themeSrc: AudioBufferSourceNode | null = null;
  private themeGain: GainNode | null = null;
  private wallRiserAt = -1;

  readonly manifest = SFX;

  // ---------- lifecycle ----------
  async init(): Promise<void> {
    if (this.ctx) return;
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 22;
    this.comp.ratio.value = 5;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.18;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);

    this.busSfx = ctx.createGain();
    this.busUi = ctx.createGain();
    this.busMusic = ctx.createGain();
    this.duck = ctx.createGain(); // music layers pump through this
    this.busSfx.connect(this.master);
    this.busUi.connect(this.master);
    this.duck.connect(this.busMusic);
    this.busMusic.connect(this.master);
    this.busSfx.gain.value = 0.9;
    this.busUi.gain.value = 0.9;
    this.busMusic.gain.value = 0.8;
    this.duck.gain.value = 1;
  }

  /** decode all embedded samples (call before boot completes) */
  async loadSamples(onProgress?: (done: number, total: number) => void): Promise<void> {
    await this.init();
    const entries = Object.entries(SFX);
    this.total = entries.length;
    const ctx = this.ctx!;
    await Promise.all(
      entries.map(async ([key, uri]) => {
        try {
          const buf = await (await fetch(uri)).arrayBuffer();
          const audio = await ctx.decodeAudioData(buf);
          this.buffers.set(key, audio);
        } catch {
          this.failed.push(key);
        }
        this.decoded++;
        onProgress?.(this.decoded, this.total);
      })
    );
    try {
      const buf = await (await fetch(THEME)).arrayBuffer();
      this.themeBuf = await ctx.decodeAudioData(buf);
    } catch {
      this.failed.push('theme');
    }
  }

  get loadRatio(): number {
    return this.total ? this.decoded / this.total : 0;
  }
  get missing(): readonly string[] {
    return this.failed;
  }

  /** must be called from a user gesture */
  async unlock(): Promise<void> {
    await this.init();
    if (this.ctx!.state !== 'running') {
      try {
        await this.ctx!.resume();
      } catch {
        /* ignore */
      }
    }
    if (!this.started) {
      this.started = true;
      document.addEventListener('visibilitychange', () => {
        this.hidden = document.hidden;
        if (document.hidden) this.ctx?.suspend();
        else {
          this.ctx?.resume();
          if (this.mode !== 'off') this.startScheduler();
        }
      });
    }
    if (this.mode === 'run' && this.timer == null) this.startScheduler();
  }

  setVolumes(se: number, bgm: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.busSfx.gain.setTargetAtTime(0.95 * se, t, 0.05);
    this.busUi.gain.setTargetAtTime(0.9 * se, t, 0.05);
    this.busMusic.gain.setTargetAtTime(0.85 * bgm, t, 0.08);
  }

  // ---------- sample playback ----------
  play(name: string, o: PlayOpts = {}): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    const rate = o.rate ?? 1;
    const gain = o.gain ?? 1;
    const bus = o.bus ?? 'sfx';
    const when = ctx.currentTime + (o.delay ?? 0);
    const dest = bus === 'music' ? this.busMusic : bus === 'ui' ? this.busUi : this.busSfx;
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const g = ctx.createGain();
      g.gain.value = gain;
      let node: AudioNode = src;
      if (o.pan !== undefined && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = clamp(o.pan, -1, 1);
        src.connect(p);
        node = p;
      }
      node.connect(g);
      g.connect(dest);
      src.start(when);
      // big hits duck the music a touch — keeps the mix glued
      if (gain >= 0.75 && bus === 'sfx') this.duckMusic(0.55, 0.12);
    } else {
      this.synth(name, { rate: o.rate ?? 1, gain: o.gain ?? 1, when, dest });
    }
  }

  private duckMusic(to: number, hold: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.duck.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(to, t + 0.02);
    g.linearRampToValueAtTime(1, t + 0.02 + hold);
  }

  /** procedural safety net — never a silent gap, even if a sample is missing */
  private synth(name: string, o: { rate: number; gain: number; when: number; dest: AudioNode }): void {
    const ctx = this.ctx!;
    const { rate, gain, when, dest } = o;
    const mk = (type: OscillatorType, f0: number, f1: number, dur: number, vol: number) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, when);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), when + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(vol * gain, when + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(when);
      osc.stop(when + dur + 0.05);
    };
    const noise = (dur: number, vol: number, hp = 800) => {
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const s = ctx.createBufferSource();
      s.buffer = b;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = hp;
      const g = ctx.createGain();
      g.gain.value = vol * gain;
      s.connect(f);
      f.connect(g);
      g.connect(dest);
      s.start(when);
    };
    if (name.includes('whoosh') || name.includes('swipe') || name.includes('swish') || name.includes('zip')) {
      noise(0.25, 0.5, 500);
      mk('sine', 300 * rate, 900 * rate, 0.2, 0.12);
    } else if (name.includes('boom') || name.includes('slam') || name.includes('drum') || name.includes('impact') || name.includes('808') || name.includes('drop')) {
      mk('sine', 160 * rate, 42, 0.5, 0.9);
      noise(0.12, 0.3, 300);
    } else if (name.includes('coin') || name.includes('ding') || name.includes('money')) {
      mk('square', 988 * rate, 988, 0.07, 0.16);
      mk('square', 1319 * rate, 1319, 0.16, 0.14);
    } else if (name.includes('riser')) {
      noise(1.2, 0.28, 400);
      mk('sawtooth', 200, 1400 * rate, 1.1, 0.1);
    } else if (name.includes('faller') || name.includes('down')) {
      mk('sawtooth', 700, 140, 0.5, 0.16);
      noise(0.4, 0.16, 300);
    } else if (name.includes('sting') || name.includes('celebration') || name.includes('popper')) {
      [0, 4, 7, 12].forEach((s, i) => mk('triangle', NOTE(12 + s) * rate, NOTE(12 + s), 0.4, 0.14 / (1 + i * 0.3)));
    } else if (name.includes('click') || name.includes('latch') || name.includes('hover') || name.includes('tap') || name.includes('blip')) {
      mk('square', 1200 * rate, 900, 0.045, 0.1);
    } else if (name.includes('attention') || name.includes('warning')) {
      mk('square', 740, 740, 0.09, 0.14);
      mk('square', 590, 590, 0.12, 0.14);
    } else if (name.includes('failure') || name.includes('deny')) {
      mk('sawtooth', 300, 120, 0.4, 0.16);
    } else {
      mk('sine', 660 * rate, 440, 0.12, 0.2);
    }
  }

  // ---------- music director ----------
  setMode(m: 'off' | 'menu' | 'run'): void {
    if (!this.ctx) return;
    if (m === this.mode) return;
    const prev = this.mode;
    this.mode = m;
    const t = this.ctx.currentTime;
    if (m === 'run') {
      this.stopTheme(t);
      this.step = 0;
      this.intensity = 0;
      this.intensityTarget = 0.25;
      this.nextNoteTime = t + 0.08;
      this.startScheduler();
    } else if (m === 'menu') {
      this.stopScheduler();
      this.playTheme(t);
      this.intensityTarget = 0;
    } else {
      this.stopScheduler();
      this.stopTheme(t);
    }
    if (prev === 'menu' && m === 'run') this.duckMusic(0.3, 0.4);
  }

  setIntensity(v: number): void {
    this.intensityTarget = clamp(v, 0, 1);
  }

  private startScheduler(): void {
    if (this.timer != null || !this.ctx) return;
    const loop = () => {
      if (this.hidden || this.mode !== 'run' || !this.ctx) {
        this.timer = null;
        return;
      }
      const ctx = this.ctx;
      const spb = 60 / this.bpm;
      const s16 = spb / 4;
      while (this.nextNoteTime < ctx.currentTime + 0.12) {
        this.intensity += (this.intensityTarget - this.intensity) * 0.14;
        this.scheduleStep(this.step, this.nextNoteTime);
        this.step++;
        this.nextNoteTime += s16;
      }
      this.timer = window.setTimeout(loop, 30);
    };
    this.timer = window.setTimeout(loop, 0);
  }

  private stopScheduler(): void {
    if (this.timer != null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** trigger a wall-approach riser exactly once per run segment */
  armWallRiser(): void {
    if (this.mode !== 'run') return;
    this.play('riser-2s-strong', { gain: 0.85, delay: 0.05 });
    this.setIntensity(Math.max(this.intensityTarget, 0.9));
  }

  // one16th-note event
  private scheduleStep(step: number, t: number): void {
    const I = this.intensity;
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = CHORDS[bar];
    const duckHit = (g: number) => this.pump(t, g);

    // ---- drums ----
    if (I > 0.12 && (s === 0 || s === 4 || s === 8 || s === 12)) {
      this.kick(t, 1);
      duckHit(0.5);
    }
    if (I > 0.34 && (s === 4 || s === 12)) this.clap(t, 0.8);
    if (I > 0.2) {
      if (s % 4 === 2) this.hat(t, s === 14 ? 0.5 : 0.34, s === 14);
      if (I > 0.55 && s % 2 === 1) this.hat(t, 0.16, false);
    }
    if (I > 0.62 && s % 8 === 6) this.shaker(t, 0.3);

    // ---- bass (offbeat drive) ----
    if (I > 0.08 && (s === 2 || s === 6 || s === 10 || s === 14 || s === 0)) {
      const semi = chord.root + (s === 0 ? 0 : s % 8 === 6 ? 12 : 0);
      this.bassNote(t, NOTE(semi), s === 0 ? 0.22 : 0.14, s === 0 ? 0.5 : 0.34);
    }

    // ---- pad (chord bed) ----
    if (s === 0) this.padChord(t, chord, 60 / this.bpm);

    // ---- arp ----
    if (I > 0.5 && s % 2 === 0) {
      const deg = chord.triad[(step / 2) % 3 | 0] + ((step >> 3) % 2 === 1 ? 12 : 0);
      this.pluck(t, NOTE(12 + deg + (bar === 3 ? -2 : 0)), 0.1, I > 0.75 ? 0.2 : 0.13);
    }

    // ---- lead stabs (high intensity) ----
    if (I > 0.78 && (s === 6 || s === 14)) {
      chord.triad.forEach((d) => this.supersaw(t, NOTE(24 + d), 0.16, 0.075));
    }
  }

  private pump(t: number, amount: number): void {
    const g = this.duck.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(1, t);
    g.linearRampToValueAtTime(amount, t + 0.015);
    g.linearRampToValueAtTime(1, t + 0.17);
  }

  // ---- voices ----
  private kick(t: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(g);
    g.connect(this.duck);
    osc.start(t);
    osc.stop(t + 0.35);
    // click
    const n = ctx.createBufferSource();
    const len = Math.floor(ctx.sampleRate * 0.02);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    n.buffer = b;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1500;
    const ng = ctx.createGain();
    ng.gain.value = 0.25 * vol;
    n.connect(hp);
    hp.connect(ng);
    ng.connect(this.duck);
    n.start(t);
  }

  private clap(t: number, vol: number): void {
    const ctx = this.ctx!;
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.011;
      const len = Math.floor(ctx.sampleRate * (i === 2 ? 0.16 : 0.03));
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 1.6);
      const s = ctx.createBufferSource();
      s.buffer = b;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1750;
      f.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.value = vol * (i === 2 ? 0.5 : 0.35);
      s.connect(f);
      f.connect(g);
      g.connect(this.busMusic);
      s.start(tt);
    }
  }

  private hat(t: number, vol: number, open: boolean): void {
    const ctx = this.ctx!;
    const dur = open ? 0.22 : 0.045;
    const len = Math.floor(ctx.sampleRate * dur);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const s = ctx.createBufferSource();
    s.buffer = b;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7800;
    const g = ctx.createGain();
    g.gain.value = vol * 0.5;
    s.connect(f);
    f.connect(g);
    g.connect(this.busMusic);
    s.start(t);
  }

  private shaker(t: number, vol: number): void {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * 0.07);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const s = ctx.createBufferSource();
    s.buffer = b;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 6200;
    const g = ctx.createGain();
    g.gain.value = vol * 0.4;
    s.connect(f);
    f.connect(g);
    g.connect(this.busMusic);
    s.start(t);
  }

  private bassNote(t: number, freq: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(520, t);
    f.frequency.exponentialRampToValueAtTime(240, t + dur);
    f.Q.value = 4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    osc.connect(f);
    f.connect(g);
    g.connect(this.duck);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    // sub reinforcement
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = freq / 2;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0, t);
    sg.gain.linearRampToValueAtTime(vol * 0.7, t + 0.012);
    sg.gain.linearRampToValueAtTime(0.0001, t + dur);
    sub.connect(sg);
    sg.connect(this.duck);
    sub.start(t);
    sub.stop(t + dur + 0.05);
  }

  private padChord(t: number, chord: (typeof CHORDS)[number], barDur: number): void {
    const ctx = this.ctx!;
    const i = this.intensity;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 650 + i * 2100;
    f.Q.value = 0.6;
    const g = ctx.createGain();
    const vol = 0.05 + i * 0.05;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.35);
    g.gain.setValueAtTime(vol, t + barDur * 0.75);
    g.gain.linearRampToValueAtTime(0.0001, t + barDur + 0.25);
    f.connect(g);
    g.connect(this.duck);
    for (const d of chord.triad) {
      for (const det of [-6, 6]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = NOTE(chord.root + 24 + d);
        osc.detune.value = det;
        osc.connect(f);
        osc.start(t);
        osc.stop(t + barDur + 0.35);
      }
    }
  }

  private pluck(t: number, freq: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3600, t);
    f.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.14);
    osc.connect(f);
    f.connect(g);
    g.connect(this.duck);
    osc.start(t);
    osc.stop(t + dur + 0.2);
    // space: send a copy into a feedback delay
    const dl = ctx.createDelay(0.6);
    dl.delayTime.value = (60 / this.bpm) * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const dg = ctx.createGain();
    dg.gain.value = vol * 0.5;
    g.connect(dl);
    dl.connect(fb);
    fb.connect(dl);
    dl.connect(dg);
    dg.connect(this.duck);
  }

  private supersaw(t: number, freq: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2600;
    f.connect(g);
    g.connect(this.duck);
    for (const det of [-12, 0, 11]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.detune.value = det;
      osc.connect(f);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  }

  // ---------- menu theme (recorded track) ----------
  private playTheme(t: number): void {
    if (!this.ctx || !this.themeBuf || this.themeSrc) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.themeBuf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.72, t + 1.2);
    src.connect(g);
    g.connect(this.busMusic);
    src.start(t);
    this.themeSrc = src;
    this.themeGain = g;
  }

  private stopTheme(t: number): void {
    if (!this.themeSrc || !this.themeGain || !this.ctx) return;
    const src = this.themeSrc;
    const g = this.themeGain;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0.0001, t + 0.5);
    src.stop(t + 0.6);
    this.themeSrc = null;
    this.themeGain = null;
  }

  /** short musical flourish built from the same voices (stage intro etc.) */
  flourish(rootSemi = 0, up = true): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const seq = up ? [0, 4, 7, 12] : [12, 7, 4, 0];
    seq.forEach((s, i) => this.pluck(t + i * 0.07, NOTE(12 + rootSemi + s), 0.1, 0.22));
  }
}

export const audio = new AudioEngine();
