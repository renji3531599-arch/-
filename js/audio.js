// 音声モジュール
//  - irodori-tts の音声（audio/manifest.json の url）があればそれを再生
//  - なければテキスト表示のみ（別の TTS には置き換えない：規定通り）
//  - 環境音・UI音は WebAudio で合成（これは「しゃべり」ではないので置き換えにあらず）

class Voice {
  constructor() {
    this.manifest = null;
    this.hasAudio = false;
    this.ctx = null;
    this.ambient = null;
    this.muted = false;
  }

  async init() {
    try {
      const res = await fetch("./audio/manifest.json", { cache: "no-store" });
      if (!res.ok) throw new Error("no manifest");
      this.manifest = await res.json();
      const lines = this.manifest.lines || {};
      const anyUrl = Object.values(lines).some((l) => l && l.url);
      this.hasAudio = !!this.manifest.ready && anyUrl;
    } catch (e) {
      this.manifest = { lines: {} };
      this.hasAudio = false;
    }
    return this;
  }

  stripTags(t = "") {
    return t
      .replace(/\[[^\]]*\]/g, "")     // 話し方・音のタグ
      .replace(/<\/?[a-zA-Z]+>/g, "")  // 範囲タグ
      .replace(/　/g, " ")
      .trim();
  }

  plain(id) {
    const l = this.manifest?.lines?.[id];
    return l ? this.stripTags(l.text) : "";
  }

  estimate(text) {
    const n = text.length;
    return Math.max(1400, n * 150 + 600);
  }

  // 1台詞を再生（または表示）し、終わったら resolve
  speak(id) {
    return new Promise((resolve) => {
      const text = this.plain(id);
      if (this.hasAudio) {
        const url = this.manifest.lines[id]?.url;
        if (url) {
          const a = new Audio(url);
          a.addEventListener("ended", () => resolve(), { once: true });
          a.addEventListener("error", () => setTimeout(resolve, 400), { once: true });
          const p = a.play();
          if (p && p.catch) p.catch(() => setTimeout(resolve, this.estimate(text)));
          return;
        }
      }
      // 音声なし：テキスト表示のみ、推定時間で待つ
      setTimeout(resolve, this.estimate(text));
    });
  }

  // ---- WebAudio（しゃべり以外の音）----
  _ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }

  startAmbient() {
    if (this.muted) return;
    try {
      const ctx = this._ensure();
      if (this.ambient) return;
      const master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 220;
      lp.connect(master);

      const o1 = ctx.createOscillator();
      o1.type = "sine";
      o1.frequency.value = 55;
      const o2 = ctx.createOscillator();
      o2.type = "sine";
      o2.frequency.value = 58.2;
      o1.connect(lp);
      o2.connect(lp);

      // 呼吸のようにゆれるゲイン
      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.value = 0.07;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.018;
      lfo.connect(lfoGain);
      lfoGain.connect(master.gain);

      o1.start(); o2.start(); lfo.start();
      master.gain.setValueAtTime(0.0, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 4);
      this.ambient = { master, o1, o2, lfo };
    } catch (e) {}
  }

  blip() {
    if (this.muted) return;
    try {
      const ctx = this._ensure();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.value = 660;
      g.gain.value = 0.0001;
      o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime;
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.start(t); o.stop(t + 0.14);
    } catch (e) {}
  }

  chord() {
    if (this.muted) return;
    try {
      const ctx = this._ensure();
      [330, 415, 494].forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = f;
        g.gain.value = 0.0001;
        o.connect(g); g.connect(ctx.destination);
        const t = ctx.currentTime + i * 0.04;
        g.gain.exponentialRampToValueAtTime(0.04, t + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
        o.start(t); o.stop(t + 1.7);
      });
    } catch (e) {}
  }

  glitch() {
    if (this.muted) return;
    try {
      const ctx = this._ensure();
      const dur = 0.5;
      const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1200;
      const g = ctx.createGain();
      g.gain.value = 0.12;
      src.connect(bp); bp.connect(g); g.connect(ctx.destination);
      src.start();
    } catch (e) {}
  }

  setMuted(m) {
    this.muted = m;
    if (m && this.ambient) {
      try {
        this.ambient.master.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.4);
      } catch (e) {}
    } else if (!m && this.ambient) {
      try {
        this.ambient.master.gain.linearRampToValueAtTime(0.05, this.ctx.currentTime + 0.8);
      } catch (e) {}
    }
  }
}

export const voice = new Voice();
