import { AudioCore } from './engine.js';
import { Music } from './music.js';
import { Sfx } from './sfx.js';
import { clamp } from '../core/rng.js';

export class AudioEngine {
  constructor(settings) {
    this.settings = settings || { music: 0.72, sfx: 0.85 };
    this.core = null;
    this.music = null;
    this.sfx = null;
    this.ready = false;
    this.intensity = 0.12;
    this._pending = [];
  }

  async init() {
    if (this.ready) return true;
    const core = new AudioCore();
    const ctx = core.init();
    if (!ctx) return false;
    try { await ctx.resume(); } catch (e) {}
    core.setMusicVolume(this.settings.music);
    core.setSfxVolume(this.settings.sfx);
    this.core = core;
    this.music = new Music(core);
    this.sfx = new Sfx(core);
    this.music.setMode('home');
    this.music.start();
    this.ready = true;
    this.music.loadBed('/audio/procession.mp3');
    return true;
  }

  setVolumes({ music, sfx }) {
    if (music !== undefined) { this.settings.music = clamp(music, 0, 1); this.core && this.core.setMusicVolume(this.settings.music); }
    if (sfx !== undefined) { this.settings.sfx = clamp(sfx, 0, 1); this.core && this.core.setSfxVolume(this.settings.sfx); }
  }

  startRun(depth) {
    if (!this.ready) return;
    this.music.setMode('run');
    this.music.setFever(false);
    this.setIntensity(0.2);
  }
  enterHome() {
    if (!this.ready) return;
    this.music.setMode('home');
    this.music.setFever(false);
    this.setIntensity(0.12);
  }
  enterResults() {
    if (!this.ready) return;
    this.music.setMode('results');
    this.music.setFever(false);
    this.setIntensity(0.14);
  }
  setIntensity(v) {
    this.intensity = clamp(v, 0, 1);
    if (this.ready) this.music.setIntensity(this.intensity);
  }
  setFever(on) { if (this.ready) this.music.setFever(on); }
  setPaused(on) { if (this.ready) this.music.setPaused(on); }
  suspend() { if (this.core) this.core.suspend(); }
  resume() { if (this.core) this.core.resume(); }

  tick() { if (this.ready) this.sfx.tick(); }
  ui() { if (this.ready) this.sfx.ui(); }
  gate(combo, op, fever) { if (this.ready) this.sfx.gate(combo, op, fever); }
  star() { if (this.ready) this.sfx.star(); }
  miss() { if (this.ready) this.sfx.miss(); }
  curse() { if (this.ready) this.sfx.curse(); }
  shield() { if (this.ready) this.sfx.shield(); }
  shieldBreak() { if (this.ready) this.sfx.shieldBreak(); }
  fever() { if (this.ready) this.sfx.fever(); }
  feverEnd() { if (this.ready) this.sfx.feverEnd(); }
  milestone(log) { if (this.ready) this.sfx.milestone(log); }
  shimmer() { if (this.ready) this.sfx.shimmer(); }
  zenithApproach() { if (this.ready) this.sfx.zenithApproach(); }
  zenithCharge() { if (this.ready) this.sfx.zenithCharge(); }
  zenith() { if (this.ready) this.sfx.zenith(); }
  collapse() { if (this.ready) this.sfx.collapse(); }
  coin() { if (this.ready) this.sfx.coin(); }
  upgrade() { if (this.ready) this.sfx.upgrade(); }
}
