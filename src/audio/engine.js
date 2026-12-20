/** Shared WebAudio graph: buses, reverb, space and helpers. */
export class AudioCore {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.master = null;
    this.music = null;
    this.sfx = null;
    this.verb = null;
    this.delay = null;
    this.noise = null;
    this.volume = 0.9;
    this.musicVol = 0.72;
    this.sfxVol = 0.85;
    this.muted = false;
    this._noiseCache = new Map();
  }

  init() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.22;
    limiter.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.value = this.volume;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 28;
    master.connect(hp);
    hp.connect(limiter);
    this.master = master;

    const music = ctx.createGain();
    music.gain.value = this.musicVol;
    music.connect(master);
    this.musicBus = music;

    const sfx = ctx.createGain();
    sfx.gain.value = this.sfxVol;
    sfx.connect(master);
    this.sfxBus = sfx;

    // reverb
    const verb = ctx.createConvolver();
    verb.buffer = this._makeImpulse(3.4, 2.6);
    const verbGain = ctx.createGain();
    verbGain.gain.value = 0.5;
    verb.connect(verbGain);
    verbGain.connect(master);
    this.verb = verb;

    // ping-pong-ish delay
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.326;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 3600;
    const dg = ctx.createGain();
    dg.gain.value = 0.42;
    delay.connect(dlp);
    dlp.connect(fb);
    fb.connect(delay);
    dlp.connect(dg);
    dg.connect(master);
    this.delay = delay;

    this.noise = this._makeNoise(2);
    this.ready = true;
    return ctx;
  }

  _makeImpulse(seconds, decay) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decay) * (1 - Math.exp(-i / 400));
        const diff = Math.random() * 2 - 1;
        d[i] = diff * env * 0.6;
      }
      // smooth a touch
      let prev = 0;
      for (let i = 0; i < len; i++) { prev = prev * 0.55 + d[i] * 0.45; d[i] = prev; }
    }
    return buf;
  }

  _makeNoise(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.15 + w * 0.85;
      d[i] = last;
    }
    return buf;
  }

  noiseSource(dur = 1) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = 0.7 + Math.random() * 0.6;
    return src;
  }

  send(node, amount = 0.3, delayAmount = 0) {
    if (amount > 0) {
      const g = this.ctx.createGain();
      g.gain.value = amount;
      node.connect(g);
      g.connect(this.verb);
    }
    if (delayAmount > 0) {
      const g = this.ctx.createGain();
      g.gain.value = delayAmount;
      node.connect(g);
      g.connect(this.delay);
    }
  }

  panner(pan) {
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      return p;
    }
    return this.ctx.createGain();
  }

  setMusicVolume(v) {
    this.musicVol = Math.max(0, Math.min(1, v));
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.15);
  }
  setSfxVolume(v) {
    this.sfxVol = Math.max(0, Math.min(1, v));
    if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.1);
  }

  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
}
