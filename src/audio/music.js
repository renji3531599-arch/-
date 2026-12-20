import { clamp, damp } from '../core/rng.js';

const BPM = 92;
const SIXTEENTH = 60 / BPM / 4;
const SCALE = [220, 261.63, 293.66, 329.63, 392.0, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5];
const CHORDS = [
  [110, 261.63, 329.63, 493.88], // Am9
  [87.31, 220, 261.63, 329.63], // Fmaj7
  [130.81, 329.63, 392, 493.88], // Cmaj7
  [98, 246.94, 293.66, 329.63], // G6
];

export class Music {
  constructor(core) {
    this.core = core;
    this.ctx = core.ctx;
    this.intensity = 0.12;
    this.targetIntensity = 0.12;
    this.step = 0;
    this.nextTime = 0;
    this.running = false;
    this.paused = false;
    this.fever = false;
    this.mode = 'home';
    this.bed = null;
    this.bedGain = null;
    this.bedFilter = null;
    this.timer = 0;
    this._livePad = null;
    this._lastChord = -1;

    const ctx = this.ctx;
    this.padBus = ctx.createGain();
    this.padBus.gain.value = 1;
    this.padBus.connect(core.musicBus);
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 900;
    this.padFilter.Q.value = 0.5;
    this.padFilter.connect(this.padBus);

    this.arpBus = ctx.createGain();
    this.arpBus.gain.value = 0.9;
    this.arpBus.connect(core.musicBus);
    this.arpFilter = ctx.createBiquadFilter();
    this.arpFilter.type = 'lowpass';
    this.arpFilter.frequency.value = 2600;
    this.arpFilter.connect(this.arpBus);

    this.drumBus = ctx.createGain();
    this.drumBus.gain.value = 0.9;
    this.drumBus.connect(core.musicBus);

    this.shimmerBus = ctx.createGain();
    this.shimmerBus.gain.value = 0;
    this.shimmerBus.connect(core.musicBus);

    // air
    const airSrc = core.noiseSource();
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 1200;
    airFilter.Q.value = 0.5;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.008;
    airSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(core.musicBus);
    try { airSrc.start(); } catch (e) {}
    this.airGain = airGain;
  }

  async loadBed(url) {
    if (!this.ctx) return;
    try {
      const res = await fetch(url, { cache: 'force-cache' });
      if (!res.ok) throw new Error('bed ' + res.status);
      const arr = await res.arrayBuffer();
      const buf = await this.ctx.decodeAudioData(arr);
      this._makeBed(buf);
    } catch (e) {
      console.warn('[music] ambient bed unavailable', e);
    }
  }

  _makeBed(buf) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 900;
    filt.Q.value = 0.3;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filt);
    filt.connect(gain);
    gain.connect(this.core.musicBus);
    this.core.send(gain, 0.35, 0);
    src.start(0);
    gain.gain.setTargetAtTime(0.16, ctx.currentTime + 0.2, 1.5);
    this.bed = src;
    this.bedGain = gain;
    this.bedFilter = filt;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.nextTime = this.ctx.currentTime + 0.12;
    this.step = 0;
    this.timer = setInterval(() => this._schedule(), 25);
    this._schedule();
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
    this.timer = 0;
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'home') this.targetIntensity = 0.12;
    else if (mode === 'run') this.targetIntensity = 0.18;
    else this.targetIntensity = 0.16;
  }

  setIntensity(v) {
    this.targetIntensity = clamp(v, 0, 1);
  }

  setFever(on) {
    this.fever = on;
    if (on) this.targetIntensity = 1;
  }

  setPaused(on) {
    this.paused = on;
    if (!on) this.nextTime = Math.max(this.nextTime, this.ctx.currentTime + 0.05);
  }

  _schedule() {
    const ctx = this.ctx;
    if (!this.running || this.paused || ctx.state !== 'running') return;
    this.intensity = damp(this.intensity, this.targetIntensity, 1.6, 0.05);
    const horizon = ctx.currentTime + 0.16;
    let guard = 0;
    while (this.nextTime < horizon && guard++ < 32) {
      this._scheduleStep(this.step, this.nextTime);
      this.step++;
      this.nextTime += SIXTEENTH;
    }
    const cut = 700 + this.intensity * 1900;
    this.padFilter.frequency.setTargetAtTime(cut, ctx.currentTime, 0.6);
    this.arpFilter.frequency.setTargetAtTime(1600 + this.intensity * 3600, ctx.currentTime, 0.5);
    this.arpBus.gain.setTargetAtTime(0.45 + this.intensity * 0.6, ctx.currentTime, 0.4);
    this.drumBus.gain.setTargetAtTime(0.4 + this.intensity * 0.75, ctx.currentTime, 0.4);
    this.shimmerBus.gain.setTargetAtTime(this.intensity > 0.82 ? 0.5 : 0.0, ctx.currentTime, 0.8);
    if (this.bedGain) {
      this.bedGain.gain.setTargetAtTime(0.1 + this.intensity * 0.1 + (this.fever ? 0.04 : 0), ctx.currentTime, 1.2);
      this.bedFilter.frequency.setTargetAtTime(600 + this.intensity * 2600, ctx.currentTime, 1.2);
    }
    this.airGain.gain.setTargetAtTime(0.006 + this.intensity * 0.012, ctx.currentTime, 1);
  }

  _scheduleStep(step, time) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chordIndex = Math.floor(step / 32) % 4;
    const inten = this.intensity;

    if (step % 32 === 0) this._schedulePad(time, chordIndex);

    // bass
    if (chordIndex !== this._lastChord || step % 16 === 0) this._lastChord = chordIndex;
    const root = CHORDS[chordIndex][0] / 2;
    if (inten > 0.14) {
      if (s === 0 || s === 6 || s === 8) this._bass(time, root, 0.16, 0.55);
      if (inten > 0.5 && (s === 11 || s === 14)) this._bass(time, root, 0.1, 0.35);
      if (inten > 0.8 && s === 3) this._bass(time, root * 1.5, 0.07, 0.3);
    }

    // percussion
    if (inten > 0.26) {
      if (s === 0 || s === 6 || s === 8 || s === 14) this._kick(time, s === 0 ? 1 : 0.72);
      if (inten > 0.7 && (s === 3 || s === 11)) this._kick(time, 0.42);
    }
    if (inten > 0.32) {
      if (s % 2 === 0) this._hat(time, s % 4 === 2 ? 0.05 : 0.035);
      if (inten > 0.78 && s % 2 === 1) this._hat(time, 0.022);
    }
    if (inten > 0.55 && (s === 4 || s === 12)) this._clap(time, 0.5);
    if (inten > 0.68 && (s === 0 || s === 8)) this._taiko(time, 0.5);

    // arp
    if (inten > 0.42) {
      const pat = [0, -1, 2, 4, -1, 3, 5, 2, 0, 4, -1, 3, 5, 2, 4, -1];
      const degree = pat[s];
      if (degree >= 0) {
        const octave = inten > 0.85 && s % 8 > 4 ? 12 : 0;
        const note = SCALE[degree + 2] * 2 * Math.pow(2, octave / 12);
        this._pluck(time, note, 0.055 + inten * 0.035, s % 2 === 0 ? -0.3 : 0.3);
      }
      if (this.fever && s % 4 === 0) {
        this._pluck(time, SCALE[(s / 4 + 7) % 5 + 5] * 2, 0.035, 0.5);
      }
    }

    // bell motifs
    if (step % 16 === 0 && Math.random() < 0.16 + inten * 0.3) {
      const notes = [SCALE[5], SCALE[7], SCALE[8], SCALE[10]];
      const f = notes[Math.floor(Math.random() * notes.length)] * (Math.random() < 0.3 ? 0.5 : 1);
      this._bellAt(time + 0.02, f, 0.035 + inten * 0.03, 0.7);
    }

    if (this.fever && s === 0) {
      this._bellAt(time, SCALE[10], 0.03, 0.5);
    }
  }

  _schedulePad(time, chordIndex) {
    const ctx = this.ctx;
    const chord = CHORDS[chordIndex];
    const dur = SIXTEENTH * 32;
    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, time);
    gainNode.gain.exponentialRampToValueAtTime(0.055, time + 0.9);
    gainNode.gain.setValueAtTime(0.055, time + dur * 0.72);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, time + dur + 1.6);
    gainNode.connect(this.padFilter);
    this.core.send(gainNode, 0.5, 0);
    chord.forEach((f, i) => {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = i === 0 ? 'triangle' : 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det + (Math.random() - 0.5) * 3;
        const g = ctx.createGain();
        g.gain.value = i === 0 ? 0.9 : 0.45;
        const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (pan) pan.pan.value = (i - 1.5) * 0.22;
        o.connect(g);
        if (pan) { g.connect(pan); pan.connect(gainNode); } else g.connect(gainNode);
        o.start(time);
        o.stop(time + dur + 1.8);
      }
    });
  }

  _bass(time, freq, gainv, dur) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 2, time);
    o.frequency.exponentialRampToValueAtTime(freq, time + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(gainv, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(g);
    g.connect(this.drumBus);
    o.start(time);
    o.stop(time + dur + 0.02);

    const s = ctx.createOscillator();
    s.type = 'sawtooth';
    s.frequency.value = freq * 2;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 2;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, time);
    sg.gain.exponentialRampToValueAtTime(gainv * 0.22, time + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.0001, time + dur * 0.8);
    s.connect(f); f.connect(sg); sg.connect(this.drumBus);
    s.start(time); s.stop(time + dur);
  }

  _kick(time, amp) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, time);
    o.frequency.exponentialRampToValueAtTime(44, time + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp * 0.55, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);
    o.connect(g); g.connect(this.drumBus);
    o.start(time); o.stop(time + 0.3);

    const n = this.core.noiseSource();
    const nf = ctx.createBiquadFilter();
    nf.type = 'highpass'; nf.frequency.value = 1500;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(amp * 0.08, time);
    ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.03);
    n.connect(nf); nf.connect(ng); ng.connect(this.drumBus);
    n.start(time); n.stop(time + 0.05);
  }

  _hat(time, amp) {
    const ctx = this.ctx;
    const n = this.core.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
    n.connect(f); f.connect(g); g.connect(this.drumBus);
    n.start(time); n.stop(time + 0.07);
  }

  _clap(time, amp) {
    const ctx = this.ctx;
    for (let i = 0; i < 3; i++) {
      const n = this.core.noiseSource();
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 1.2;
      const g = ctx.createGain();
      const t0 = time + i * 0.012;
      g.gain.setValueAtTime(amp * 0.13 * (1 - i * 0.2), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
      n.connect(f); f.connect(g); g.connect(this.drumBus);
      this.core.send(g, 0.18, 0);
      n.start(t0); n.stop(t0 + 0.1);
    }
  }

  _taiko(time, amp) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, time);
    o.frequency.exponentialRampToValueAtTime(58, time + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp * 0.24, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.5);
    o.connect(g); g.connect(this.drumBus);
    this.core.send(g, 0.3, 0);
    o.start(time); o.stop(time + 0.52);
  }

  _pluck(time, freq, amp, pan) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(5200, time);
    f.frequency.exponentialRampToValueAtTime(1100, time + 0.2);
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(amp, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.connect(f); f.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(this.arpFilter); } else g.connect(this.arpFilter);
    this.core.send(g, 0.22, 0.28);
    o.start(time); o.stop(time + 0.36);
  }

  _bellAt(time, freq, amp, decay) {
    const ctx = this.ctx;
    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.value = freq;
    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.value = freq * 2.01;
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(freq * 1.6, time);
    modGain.gain.exponentialRampToValueAtTime(1, time + decay);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(amp, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + decay * 2.2);
    carrier.connect(g);
    g.connect(this.core.musicBus);
    this.core.send(g, 0.6, 0.35);
    carrier.start(time); mod.start(time);
    carrier.stop(time + decay * 2.4); mod.stop(time + decay * 2.4);
  }

  noteFreq(i) { return SCALE[Math.max(0, Math.min(SCALE.length - 1, i))]; }

  dispose() {
    this.stop();
    if (this.bed) { try { this.bed.stop(); } catch (e) {} }
  }
}
