/**
 * ============================================================
 *  AudioEngine — 全音をその場で合成する WebAudio エンジン
 *  ・BGM: 16ステップシーケンサ（4トラック / テンポ・レイヤー可変）
 *  ・SFX: ゲート通過、コイン、クリティカル、爆発、ファンファーレ…
 * ============================================================
 */

export type TrackName = 'menu' | 'run' | 'fever' | 'result';

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** 16分のどこで鳴らすか（1=鳴る） */
const P: Record<string, string> = {
  kick: '1000100010001000',
  kickBusy: '1000100010011000',
  snare: '0000100000001000',
  clap: '0000100000001000',
  hat: '0010001000100010',
  hat16: '1010101010101010',
  bass: '1000100010001000',
  bass8: '1010101010101010',
};

interface TrackDef {
  bpm: number;
  chords: number[][]; // 各小節のコード（MIDI）
  roots: number[];
  kick: string;
  snare: string;
  hat: string;
  bass: string;
  arp: number[]; // 16ステップの音程オフセット（-1 = 休符）
  pad: boolean;
}

const CH = {
  Am: [57, 60, 64],
  F: [53, 57, 60],
  C: [48, 55, 60, 64],
  G: [55, 59, 62],
  Em: [52, 55, 59],
  Dm: [50, 53, 57],
};

const TRACKS: Record<TrackName, TrackDef> = {
  menu: {
    bpm: 96,
    chords: [CH.Am, CH.F, CH.C, CH.G],
    roots: [45, 41, 48, 43],
    kick: P.kick,
    snare: '0000000000001000',
    hat: P.hat,
    bass: '1000000010000000',
    arp: [0, -1, 7, -1, 12, -1, 7, -1, 3, -1, 10, -1, 7, -1, 12, -1],
    pad: true,
  },
  run: {
    bpm: 132,
    chords: [CH.Am, CH.F, CH.C, CH.G],
    roots: [45, 41, 48, 43],
    kick: P.kick,
    snare: P.snare,
    hat: P.hat16,
    bass: P.bass8,
    arp: [12, 7, 12, 15, 19, 15, 12, 7, 12, 7, 12, 15, 19, 22, 19, 15],
    pad: true,
  },
  fever: {
    bpm: 150,
    chords: [CH.Am, CH.G, CH.F, CH.Em],
    roots: [45, 43, 41, 40],
    kick: P.kickBusy,
    snare: P.snare,
    hat: P.hat16,
    bass: P.bass8,
    arp: [12, 15, 19, 24, 19, 15, 12, 15, 19, 22, 24, 27, 24, 19, 15, 12],
    pad: true,
  },
  result: {
    bpm: 100,
    chords: [CH.F, CH.G, CH.C, CH.Am],
    roots: [41, 43, 48, 45],
    kick: '1000000010000000',
    snare: '0000000000001000',
    hat: P.hat,
    bass: '1000000010000000',
    arp: [0, 4, 7, 12, 7, 4, 0, 7, 0, 4, 7, 12, 16, 12, 7, 4],
    pad: true,
  },
};

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private revSend!: GainNode;
  private analyser!: AnalyserNode;
  private data!: Uint8Array<ArrayBuffer>;

  private muted = false;
  private volume = 0.85;

  private track: TrackName = 'menu';
  private intensity = 0;
  private targetIntensity = 0;
  private step = 0;
  private bar = 0;
  private nextTime = 0;
  private timer: number | null = null;
  private seqOn = false;
  private lastBar = -1;
  private freqBuf = new Float32Array(1024);

  // 同時発音数制限
  private voices = 0;
  private lastSfxTime = 0;
  private sfxThisFrame = 0;

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC: typeof AudioContext =
      (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    // マスター（コンプで潰して音圧を稼ぐ）
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 22;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(comp);

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.75;
    this.master.connect(this.analyser);
    this.data = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.5;
    this.musicBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.85;
    this.sfxBus.connect(this.master);

    // リバーブ（ノイズからIRを生成）
    const conv = ctx.createConvolver();
    conv.buffer = this.makeIR(1.7, 2.6);
    this.revSend = ctx.createGain();
    this.revSend.gain.value = 0.24;
    this.revSend.connect(conv);
    const revOut = ctx.createGain();
    revOut.gain.value = 0.55;
    conv.connect(revOut);
    revOut.connect(this.master);

    // シーケンサ起動
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  private makeIR(dur: number, decay: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (1 - t * 0.3);
      }
    }
    return buf;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.08);
    }
  }
  get isMuted() {
    return this.muted;
  }
  setVolume(v: number) {
    this.volume = v;
    if (this.master && this.ctx && !this.muted) {
      this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.08);
    }
  }

  /* ----------------------- 音楽 ----------------------- */

  playTrack(t: TrackName) {
    if (this.track === t) return;
    this.track = t;
    this.step = 0;
    this.bar = 0;
    this.lastBar = -1;
    if (this.ctx) this.nextTime = Math.max(this.nextTime, this.ctx.currentTime + 0.06);
  }

  get currentTrack(): TrackName {
    return this.track;
  }

  setIntensity(v: number) {
    this.targetIntensity = Math.max(0, Math.min(1, v));
  }

  private tick() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.intensity += (this.targetIntensity - this.intensity) * 0.06;
    const def = TRACKS[this.track];
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.06;
    const stepDur = 60 / (def.bpm + this.intensity * 14) / 4;
    let guard = 0;
    while (this.nextTime < ctx.currentTime + 0.14 && guard++ < 64) {
      this.scheduleStep(def, this.step, this.nextTime);
      this.nextTime += stepDur;
      this.step++;
      if (this.step >= 16) {
        this.step = 0;
        this.bar++;
      }
    }
  }

  private scheduleStep(def: TrackDef, s: number, t: number) {
    const ctx = this.ctx!;
    const chord = def.chords[this.bar % def.chords.length];
    const root = def.roots[this.bar % def.roots.length];
    const inten = this.intensity;
    const isFever = this.track === 'fever';

    if (def.kick[s] === '1') this.kick(t, s === 0 ? 1 : 0.8);
    if (def.snare[s] === '1') this.snare(t, 0.5 + inten * 0.2);
    if (def.hat[s] === '1') this.hat(t, (s % 4 === 2 ? 0.13 : 0.07) * (0.6 + inten * 0.6), s % 8 === 6);
    if (def.bass[s] === '1') this.bass(t, NOTE(root + (s % 8 === 6 ? 12 : 0)), 60 / def.bpm / 2.4, 0.5 + inten * 0.15);

    // アルペジオ（インテンシティで重ねる）
    const a = def.arp[s];
    if (a >= 0) {
      const oct = isFever ? 0 : s >= 8 ? 0 : 0;
      this.lead(t, NOTE(chord[0] + a + oct), 60 / def.bpm / 4.6, 0.1 + inten * 0.14);
      if (inten > 0.55 && s % 4 === 0) {
        this.lead(t, NOTE(chord[1] + a + 12), 60 / def.bpm / 6, 0.06 * inten);
      }
    }

    // パッド（小節頭）
    if (def.pad && s === 0) {
      this.pad(t, chord, (60 / def.bpm) * 4 * 0.95, isFever ? 0.13 : 0.1);
    }
    // ライザー（fever以外の盛り上げ）
    if (inten > 0.8 && !isFever && this.bar % 4 === 3 && s === 0) {
      this.riser(t, 60 / def.bpm);
    }
    // フィル（4小節目の最後）
    if (this.bar % 4 === 3 && s >= 12 && def.snare !== P.snare) {
      this.snare(t + (s - 12) * 0.02, 0.16 + (s - 12) * 0.05);
    }
    void ctx;
  }

  /* ----------------------- 楽器 ----------------------- */

  private env(g: GainNode, t: number, a: number, d: number, peak: number) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private kick(t: number, vel = 1) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    this.env(g, t, 0.002, 0.26, 0.9 * vel);
    o.connect(g).connect(this.musicBus);
    o.start(t);
    o.stop(t + 0.32);
    // クリック
    const n = this.noiseSource(t, 0.03);
    const ng = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2200;
    ng.gain.setValueAtTime(0.18 * vel, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    n.connect(f).connect(ng).connect(this.musicBus);
  }

  private snare(t: number, vel = 0.6) {
    const ctx = this.ctx!;
    const n = this.noiseSource(t, 0.22);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * 0.55, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    n.connect(f).connect(g);
    g.connect(this.musicBus);
    g.connect(this.revSend);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.1);
    const og = ctx.createGain();
    og.gain.setValueAtTime(vel * 0.28, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(og).connect(this.musicBus);
    o.start(t);
    o.stop(t + 0.16);
  }

  private hat(t: number, vel = 0.1, open = false) {
    const ctx = this.ctx!;
    const n = this.noiseSource(t, open ? 0.16 : 0.06);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 8200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (open ? 0.15 : 0.05));
    n.connect(f).connect(g).connect(this.musicBus);
  }

  private bass(t: number, freq: number, dur: number, vel = 0.6) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 6;
    f.frequency.setValueAtTime(420, t);
    f.frequency.linearRampToValueAtTime(1100, t + dur * 0.4);
    f.frequency.exponentialRampToValueAtTime(320, t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.006, dur, vel * 0.32);
    o.connect(f).connect(g).connect(this.musicBus);
    o.start(t);
    o.stop(t + dur + 0.05);
    // サブ
    const so = ctx.createOscillator();
    so.type = 'sine';
    so.frequency.value = freq / 2;
    const sg = ctx.createGain();
    this.env(sg, t, 0.008, dur * 0.9, vel * 0.26);
    so.connect(sg).connect(this.musicBus);
    so.start(t);
    so.stop(t + dur + 0.05);
  }

  private lead(t: number, freq: number, dur: number, vel: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = freq * 2.005;
    const g = ctx.createGain();
    this.env(g, t, 0.004, dur * 1.6, vel * 0.16);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4200, t);
    f.frequency.exponentialRampToValueAtTime(1400, t + dur);
    o.connect(f);
    o2.connect(f);
    f.connect(g);
    g.connect(this.musicBus);
    g.connect(this.revSend);
    o.start(t);
    o2.start(t);
    o.stop(t + dur * 1.7);
    o2.stop(t + dur * 1.7);
  }

  private pad(t: number, chord: number[], dur: number, vel: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.12);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    f.Q.value = 0.6;
    g.connect(f);
    f.connect(this.musicBus);
    f.connect(this.revSend);
    for (let i = 0; i < chord.length; i++) {
      for (let d = 0; d < 2; d++) {
        const o = ctx.createOscillator();
        o.type = d === 0 ? 'sawtooth' : 'triangle';
        o.frequency.value = NOTE(chord[i]) * (d === 0 ? 1.003 : 0.997);
        const og = ctx.createGain();
        og.gain.value = 1 / (chord.length * 2);
        o.connect(og).connect(g);
        o.start(t);
        o.stop(t + dur * 1.2);
      }
    }
  }

  private riser(t: number, dur: number) {
    const ctx = this.ctx!;
    const n = this.noiseSource(t, dur);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(500, t);
    f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + dur * 0.9);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    n.connect(f).connect(g).connect(this.musicBus);
  }

  private noiseSource(t: number, dur: number) {
    const ctx = this.ctx!;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.start(t);
    src.stop(t + dur + 0.02);
    return src;
  }

  /* ----------------------- SFX ----------------------- */

  private budget(): boolean {
    const now = this.ctx ? this.ctx.currentTime : 0;
    if (now - this.lastSfxTime > 0.016) {
      this.lastSfxTime = now;
      this.sfxThisFrame = 0;
    }
    if (this.sfxThisFrame++ > 7) return false;
    if (this.voices > 90) return false;
    return true;
  }

  private blip(
    freq: number,
    dur: number,
    type: OscillatorType = 'square',
    vol = 0.3,
    bend = 1,
    rev = 0.03,
  ) {
    const ctx = this.ctx;
    if (!ctx || !this.budget()) return;
    const t = ctx.currentTime + 0.001;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (bend !== 1) o.frequency.exponentialRampToValueAtTime(freq * bend, t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.002, dur, vol);
    o.connect(g).connect(this.sfxBus);
    if (rev > 0) {
      const r = ctx.createGain();
      r.gain.value = rev;
      g.connect(r).connect(this.revSend);
    }
    o.start(t);
    o.stop(t + dur + 0.04);
    this.voices++;
    o.onended = () => this.voices--;
  }

  /** ゲート通過：コンボで音程が上がる（ペンタトニック） */
  gate(combo: number, kind: 'mul' | 'add' | 'div' | 'crit' = 'mul') {
    if (!this.ctx) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
    const step = Math.min(scale.length - 1, combo % scale.length + Math.floor(combo / 8));
    const base = kind === 'crit' ? 76 : kind === 'div' ? 45 : 62;
    const f = NOTE(base + scale[step]);
    this.blip(f, 0.1, kind === 'crit' ? 'sawtooth' : 'square', kind === 'div' ? 0.16 : 0.26, 1.6, 0.06);
    if (kind === 'crit' || combo > 2) this.blip(f * 2, 0.16, 'triangle', 0.16, 1.2, 0.1);
    if (combo > 6) this.blip(f * 3, 0.12, 'sine', 0.08, 1.1, 0.14);
  }

  /** 群衆の歓声（ノイズバースト） */
  crowd(power = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.budget()) return;
    const t = ctx.currentTime + 0.005;
    const n = this.noiseSource(t, 0.32);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(2200, t + 0.22);
    f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * Math.min(2, power), t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    n.connect(f).connect(g).connect(this.sfxBus);
  }

  coin(pitch = 0) {
    if (!this.ctx) return;
    const base = 1180 * Math.pow(2, pitch / 12);
    this.blip(base, 0.07, 'sine', 0.16, 1.5, 0.05);
    setTimeout(() => this.blip(base * 1.5, 0.1, 'sine', 0.12, 1.2, 0.06), 45);
  }

  crit() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = NOTE(84);
    o2.type = 'sine';
    o2.frequency.value = NOTE(88);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.3, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g);
    o2.connect(g);
    g.connect(this.sfxBus);
    g.connect(this.revSend);
    o.start(t);
    o2.start(t);
    o.stop(t + 0.55);
    o2.stop(t + 0.55);
    this.crowd(1.2);
  }

  explode(power = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    const n = this.noiseSource(t, 0.7);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4200, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.42 * Math.min(2, power), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
    n.connect(f).connect(g);
    g.connect(this.sfxBus);
    g.connect(this.revSend);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.5);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.5, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(og).connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.65);
  }

  whoosh() {
    const ctx = this.ctx;
    if (!ctx || !this.budget()) return;
    const t = ctx.currentTime;
    const n = this.noiseSource(t, 0.25);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(3200, t + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    n.connect(f).connect(g).connect(this.sfxBus);
  }

  ui() {
    this.blip(880, 0.05, 'sine', 0.18, 0.8, 0.02);
    this.blip(1320, 0.06, 'sine', 0.1, 1, 0.02);
  }

  upgrade() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [0, 4, 7, 12].forEach((d, i) => {
      const o = this.ctx!.createOscillator();
      o.type = 'triangle';
      o.frequency.value = NOTE(72 + d);
      const g = this.ctx!.createGain();
      const st = t + i * 0.055;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.2, st + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.5);
      o.connect(g).connect(this.sfxBus);
      g.connect(this.revSend);
      o.start(st);
      o.stop(st + 0.55);
    });
  }

  levelUp() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const seq = [0, 4, 7, 12, 16, 19, 24];
    seq.forEach((d, i) => {
      const o = this.ctx!.createOscillator();
      o.type = 'square';
      o.frequency.value = NOTE(60 + d);
      const g = this.ctx!.createGain();
      const st = t + i * 0.06;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.14, st + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.34);
      o.connect(g).connect(this.sfxBus);
      g.connect(this.revSend);
      o.start(st);
      o.stop(st + 0.4);
    });
  }

  milestone() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const chords = [
      [60, 64, 67, 72],
      [65, 69, 72, 77],
      [67, 71, 74, 79],
    ];
    chords.forEach((ch, ci) => {
      ch.forEach((n, i) => {
        const o = this.ctx!.createOscillator();
        o.type = ci === 0 ? 'sawtooth' : 'triangle';
        o.frequency.value = NOTE(n);
        const g = this.ctx!.createGain();
        const st = t + ci * 0.11 + i * 0.012;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.linearRampToValueAtTime(0.11, st + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.9);
        o.connect(g);
        g.connect(this.sfxBus);
        g.connect(this.revSend);
        o.start(st);
        o.stop(st + 0.95);
      });
    });
    this.crowd(1.6);
  }

  feverStart() {
    if (!this.ctx) return;
    this.riser(this.ctx.currentTime, 0.5);
    this.blip(220, 0.4, 'sawtooth', 0.2, 4, 0.2);
    this.crowd(1.8);
  }

  gameOver() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [67, 64, 60, 55].forEach((n, i) => {
      const o = this.ctx!.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(NOTE(n), t + i * 0.14);
      o.frequency.exponentialRampToValueAtTime(NOTE(n - 1), t + i * 0.14 + 0.35);
      const g = this.ctx!.createGain();
      const st = t + i * 0.14;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.16, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.5);
      o.connect(g).connect(this.sfxBus);
      g.connect(this.revSend);
      o.start(st);
      o.stop(st + 0.55);
    });
  }

  /** 低音のエネルギー（0..1）— ビジュアル連動用 */
  getLevel(): number {
    if (!this.analyser || !this.ctx || this.ctx.state !== 'running') return 0;
    this.analyser.getByteFrequencyData(this.data);
    const n = Math.min(64, this.data.length);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.data[i];
    return Math.min(1, sum / n / 150);
  }
}

export const audio = new AudioEngine();
