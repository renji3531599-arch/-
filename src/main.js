import * as THREE from 'three';
import { World } from './game/world.js';
import { Backdrop } from './game/backdrop.js';
import { Causeway } from './game/causeway.js';
import { Swarm } from './game/swarm.js';
import { GateFactory } from './game/gateVisual.js';
import { Fx } from './game/fx.js';
import { ZenithGate } from './game/zenith.js';
import { Input } from './game/input.js';
import { Run } from './game/run.js';
import { AudioEngine } from './audio/index.js';
import { UI } from './ui/ui.js';
import { loadSave, writeSave, resetSave } from './data/save.js';
import { DEPTHS, GATE_TYPES } from './data/config.js';
import { derived, checkAchievements, maxUnlockedDepth, doPrestige, crownGain, dailyReady, claimDaily, upgradeCost, constCost } from './data/progression.js';
import { UPGRADES, CONSTELLATION } from './data/config.js';
import { setHaptics, haptic } from './ui/haptics.js';
import { clamp, damp, mulberry32 } from './core/rng.js';
import { formatLogText, formatNum } from './core/format.js';

class App {
  constructor() {
    this.save = loadSave();
    this.loadedLastSeen = this.save.lastSeen || 0;
    this.state = 'boot';
    this.time = 0;
    this.hidden = false;
    this.installEvent = null;
    this._perf = { acc: 0, frames: 0, timer: 0, low: 0, high: 0 };
    this._last = performance.now();
    this._fps = 60;

    const canvas = document.getElementById('scene');
    this.world = new World(canvas);
    this.world.onResize = () => this.onResize();

    const depth = DEPTHS[this.save.currentDepth - 1] || DEPTHS[0];
    this.world.setDepth(depth);
    this.backdrop = new Backdrop(this.world);
    this.backdrop.setDepth(depth);
    this.causeway = new Causeway(this.world);
    this.causeway.setDepth(depth);
    this.swarm = new Swarm(this.world);
    this.swarm.setDepth(depth);
    this.gateFactory = new GateFactory(this.world);
    this.fx = new Fx(this.world);
    this.zenith = new ZenithGate(this.world);
    this.zenith.setDepth(depth);
    this.input = new Input();

    this.ui = new UI(this);
    this.audio = new AudioEngine(this.save.settings);
    this.run = new Run(this);

    this.applySettings(true);
    this.swarm.setLog(4.6);
    this.world.setMode('home');

    this._bindGlobal();
    this.ui.showBoot();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
    this._bootReady();
  }

  _bindGlobal() {
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.hidden;
      if (document.hidden) {
        this.saveNow();
        this.audio.suspend();
      } else {
        this.audio.resume();
        this._last = performance.now();
        if (this.state === 'run' && !this.run.paused) this.audio.setPaused(false);
      }
    });
    window.addEventListener('pagehide', () => { this.saveNow(); });
    window.addEventListener('beforeunload', () => { this.saveNow(); });
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.installEvent = e;
      if (this.ui.sheetOpen) this.ui.renderSheet(this.ui.sheetName);
    });
    window.addEventListener('appinstalled', () => {
      this.installEvent = null;
      this.ui.toast('ホーム画面に追加されました');
    });
    // pause when the app loses focus mid run
    window.addEventListener('blur', () => {
      if (this.state === 'run' && !this.run.paused && this.run.state === 'running') this.pause(true);
    });
  }

  async _bootReady() {
    const minTime = new Promise((r) => setTimeout(r, 1500));
    try {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2200))]);
    } catch (e) {}
    await minTime;
    this.ui.bootReady();
  }

  async begin() {
    if (this._begun) return;
    this._begun = true;
    this.audio.init().then((ok) => {
      if (ok) this.audio.enterHome();
    });
    this.ui.enterHome();
    this.state = 'home';
    this.audio.enterHome();
    this.swarm.setLog(Math.max(4.4, Math.min(6, (this.save.stats.bestLog || 0) * 0.35)));
    this.input.reset();
    this.input.enabled = false;
    this.ui.refreshHome();
    this.saveNow();
    this._checkOffline();
  }

  _checkOffline() {
    if (!this.save.stats.runs) return;
    const elapsed = Date.now() - this.loadedLastSeen;
    const hours = Math.min(8, elapsed / 3600000);
    if (hours < 0.75) return;
    const rate = Math.pow(Math.max(1, this.save.stats.bestLog), 1.45) * 1.5;
    const amount = Math.max(1, Math.round(rate * hours));
    this.save.stardust += amount;
    this.save.stats.totalDust += amount;
    this.saveNow();
    this.ui.refreshHome();
    setTimeout(() => {
      this.ui.showGift({
        kicker: '星の余滴',
        title: '巡行の余韻',
        sub: `離れていた ${hours < 1 ? Math.round(hours * 60) + '分' : hours.toFixed(1) + '時間'}、星霊たちが星屑を集めていました。`,
        amount,
      });
    }, 900);
  }

  launch(depth = null) {
    if (this.state === 'run') return;
    const depthId = depth || this.save.currentDepth;
    if (depthId > maxUnlockedDepth(this.save)) return;
    this.ui.closeSheet();
    this.ui.hideResults();
    this.ui.showPause(false);
    this.ui.hideGift();
    this.state = 'run';
    const d = DEPTHS[depthId - 1];
    this.save.currentDepth = depthId;
    this.world.setDepth(d);
    this.backdrop.setDepth(d);
    this.causeway.setDepth(d);
    this.swarm.setDepth(d);
    this.zenith.setDepth(d);
    this.audio.setPaused(false);
    this.run.start(depthId, this.save, { showHint: !this.save.seenTutorial });
    this.save.seenTutorial = true;
    this.save.stats.runs += 0; // runs counted at the end
    this.saveNow();
    haptic('tap');
  }

  pause(on) {
    if (this.state !== 'run') return;
    this.run.pause(on);
    this.ui.showPause(on);
    this.audio.ui();
    if (on) {
      this.audio.setPaused(true);
      this.audio.setIntensity(0.08);
      haptic('tap');
    } else {
      this.audio.setPaused(false);
      this.audio.setIntensity(0.3);
      this.ui.showPause(false);
    }
  }

  retreat() {
    if (this.state !== 'run') return;
    this.ui.showPause(false);
    this.audio.setPaused(false);
    this.run.retreat();
  }

  onRunEnd(result) {
    this.state = 'results';
    this.audio.enterResults();
    this.audio.setPaused(false);
    this.world.setMode('results');
    this.input.enabled = false;
    const beforeUnlock = maxUnlockedDepth(this.save);
    const d = derived(this.save);
    let reward = Math.round(result.reward * d.dustMult);
    const s = this.save.stats;
    s.runs += 1;
    s.bestLog = Math.max(s.bestLog || 0, result.peakLog);
    if (result.reason === 'zenith') s.bestDepth = Math.max(s.bestDepth, result.depthId);
    s.maxFever = Math.max(s.maxFever, result.fever);
    s.gatesTotal += result.gates;
    s.bestDistance = Math.max(s.bestDistance, result.distance);
    this.save.stardust += reward;
    s.totalDust += reward;

    const got = checkAchievements(this.save);
    const afterUnlock = maxUnlockedDepth(this.save);
    const unlock = afterUnlock > beforeUnlock ? DEPTHS[afterUnlock - 1] : null;
    if (unlock) {
      // reward the discovery
      const bonus = Math.round(300 * Math.pow(3, unlock.id - 1));
      this.save.stardust += bonus;
      reward += bonus;
    }
    this.saveNow(true);
    const info = { reward, crownGain: 0, unlock, achievements: got };
    setTimeout(() => {
      this.ui.showResults(result, info);
      this.ui.refreshHome();
      if (got.length) {
        got.forEach((a, i) => setTimeout(() => this.ui.toast(`星勲「${a.name}」 +${formatNum(a.reward)} 星屑`), 800 + i * 900));
      }
      if (unlock) {
        setTimeout(() => {
          this.audio.upgrade();
          haptic('gateBig');
          this.ui.toast(`新たな星域「${unlock.name}」が開かれました`);
        }, 700);
      }
      this.fx.rain(GATE_TYPES.mul.color, new THREE.Vector3(0, 12, 0));
    }, result.reason === 'zenith' ? 1500 : 900);
    this.world.addFlash(result.reason === 'zenith' ? 0.3 : 0.1);
  }

  again() {
    const depth = this.save.currentDepth;
    this.ui.hideResults();
    this.state = 'home';
    this.launch(depth);
  }

  toHome() {
    this.ui.hideResults();
    this.ui.closeSheet();
    this.state = 'home';
    this.world.setMode('home');
    this.audio.enterHome();
    this.swarm.setLog(Math.max(4.4, Math.min(6.2, (this.save.stats.bestLog || 0) * 0.32)));
    this.swarm.setX(0);
    this.input.enabled = false;
    this.input.reset();
    this.run.state = 'idle';
    this.run.paused = false;
    this.gateFactory.reset();
    this.zenith.hide();
    const d = DEPTHS[this.save.currentDepth - 1];
    this.world.setDepth(d);
    this.backdrop.setDepth(d);
    this.causeway.setDepth(d);
    this.swarm.setDepth(d);
    this.zenith.setDepth(d);
    this.ui.enterHome();
    this.audio.setIntensity(0.12);
    this.saveNow();
  }

  claimDaily() {
    if (!dailyReady(this.save)) {
      this.ui.toast('星巡りの贈りは、まだ巡ってきません');
      this.audio.tick();
      return;
    }
    const amt = claimDaily(this.save);
    this.saveNow(true);
    this.ui.refreshHome();
    this.audio.enterHome();
    this.ui.showGift({
      kicker: '星巡りの贈り',
      title: '流星の恵み',
      sub: '星の巡りが一周しました。星霊たちからの贈り物です。',
      amount: amt,
    });
    this.audio.upgrade();
    haptic('gate');
  }

  claimGift() {
    // gift overlay is informational; amounts already granted
    this.ui.hideGift();
    this.ui.refreshHome();
  }

  openSheet(name) {
    this.ui.openSheet(name);
    this.audio.ui();
  }

  buyUpgrade(id) {
    const def = UPGRADES.find((u) => u.id === id);
    if (!def) return;
    const lv = this.save.upgrades[id] || 0;
    if (lv >= def.max) return;
    const cost = upgradeCost(def, lv);
    if (this.save.stardust < cost) {
      this.audio.tick();
      this.ui.toast('星屑が足りません');
      return;
    }
    this.save.stardust -= cost;
    this.save.upgrades[id] = lv + 1;
    this.saveNow(true);
    this.audio.upgrade();
    haptic('gate');
    this.ui.renderSheet(this.ui.sheetName);
    this.ui.refreshHome();
  }

  buyConst(id) {
    const def = CONSTELLATION.find((c) => c.id === id);
    if (!def) return;
    const lv = this.save.constellation[id] || 0;
    if (lv >= def.max) return;
    const cost = constCost(def, lv);
    if (this.save.crowns < cost) {
      this.audio.tick();
      this.ui.toast('星冠が足りません');
      return;
    }
    this.save.crowns -= cost;
    this.save.constellation[id] = lv + 1;
    this.saveNow(true);
    this.audio.upgrade();
    haptic('gateBig');
    this.ui.renderSheet(this.ui.sheetName);
    this.ui.refreshHome();
  }

  selectDepth(id) {
    if (id > maxUnlockedDepth(this.save)) {
      this.audio.tick();
      this.ui.toast('この星域はまだ封じられています');
      return;
    }
    this.save.currentDepth = id;
    this.saveNow(true);
    this.audio.ui();
    haptic('tap');
    const d = DEPTHS[id - 1];
    this.world.setDepth(d);
    this.backdrop.setDepth(d);
    this.causeway.setDepth(d);
    this.swarm.setDepth(d);
    this.zenith.setDepth(d);
    this.ui.renderSheet('domains');
    this.ui.refreshHome();
  }

  prestige() {
    if (!canPrestige(this.save)) return;
    const gain = doPrestige(this.save);
    this.saveNow(true);
    this.audio.upgrade();
    haptic('gateBig');
    this.ui.toast(`輪廻しました — 星冠 +${gain}`);
    this.ui.renderSheet('records');
    this.ui.refreshHome();
  }

  sheetAction(action, el) {
    this.ui.sheetAction(action, el);
    if (action === 'haptics' || action === 'shake' || action === 'reduce' || action === 'quality') this.saveNow();
  }

  setVolume(kind, v) {
    const s = this.save.settings;
    if (kind === 'music') s.music = clamp(v, 0, 1);
    else s.sfx = clamp(v, 0, 1);
    this.audio.setVolumes({ [kind]: v });
    this.saveNow();
  }

  applySettings(initial = false) {
    const s = this.save.settings;
    this.audio.setVolumes({ music: s.music, sfx: s.sfx });
    setHaptics(s.haptics);
    document.body.classList.toggle('reduce-motion', s.reduceMotion);
    this.world.reduceMotion = s.reduceMotion;
    if (initial) {
      this.applyQuality();
    } else {
      this.applyQuality();
    }
    this.ui.applySettingsToUI();
  }

  applyQuality() {
    const q = this.save.settings.quality;
    if (q === 'high') {
      this.world.maxDpr = Math.min(window.devicePixelRatio || 1, 2);
      this.world.pixelScale = 1;
    } else if (q === 'low') {
      this.world.maxDpr = Math.min(window.devicePixelRatio || 1, 1.25);
      this.world.pixelScale = 0.8;
    } else {
      this.world.maxDpr = Math.min(window.devicePixelRatio || 1, 1.75);
      this.world.pixelScale = 1;
    }
    this.world.resize();
  }

  install() {
    if (!this.installEvent) {
      this.ui.toast('この端末では今すぐ追加できません');
      return;
    }
    this.installEvent.prompt();
    this.installEvent.userChoice.then(() => {
      this.installEvent = null;
      this.ui.renderSheet('settings');
    });
  }

  resetAll() {
    resetSave();
    location.reload();
  }

  saveNow(immediate = false) {
    writeSave(this.save, immediate);
  }

  onResize() {}

  hudPulse(op) {
    // reserved for per-gate DOM flourish
  }

  _loop(now) {
    requestAnimationFrame(this._loop);
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (dt > 0.08) dt = 0.08;
    if (dt <= 0) return;
    this.time += dt;
    if (this.hidden) return;

    const running = this.state === 'run';
    if (running) this.run.update(dt);
    this.ui.tick(dt);

    const vis = running ? this.run.getVisualState() : this._idleVisual(dt);
    this.swarm.setX(vis.swarmX || 0);
    this.swarm.update(dt, this.time, { fever: vis.fever, home: !running, lean: vis.lean });
    this.world.update(dt, {
      swarmX: vis.swarmX,
      progress: vis.progress,
      fever: vis.fever,
      speedSense: vis.speedSense,
      lean: vis.lean,
      fovPunch: vis.fovPunch || 0,
      shakeEnabled: this.save.settings.shake && !this.save.settings.reduceMotion,
    });
    this.backdrop.update(dt, vis.speed, vis.progress, vis.fever);
    this.causeway.update(dt, vis.speed, vis.progress, vis.fever);
    this.zenith.update(dt, this.time);
    this.fx.update(dt, this.time, this.world.camera);

    if (running) {
      this.swarm.setLog(this.run.crowdLog);
      const base = 0.16 + vis.progress * 0.66;
      const fever = this.run.feverTime > 0 ? 0.25 : 0;
      this.audio.setIntensity(clamp(base + fever + (this.run.state === 'zenith' ? 0.15 : 0), 0, 1));
    }

    this.world.render();
    this._perfTick(dt);
  }

  _idleVisual(dt) {
    const target = this.state === 'results' ? 0.5 : 0.0;
    return {
      swarmX: 0, progress: target, fever: 0, speed: this.state === 'results' ? 6 : 9,
      speedSense: 0, lean: 0, fovPunch: 0,
    };
  }

  _perfTick(dt) {
    const p = this._perf;
    p.acc += dt; p.frames++;
    p.timer += dt;
    if (p.timer < 1.5) return;
    const fps = p.frames / p.acc;
    this._fps = fps;
    p.frames = 0; p.acc = 0; p.timer = 0;
    if (this.save.settings.quality !== 'auto') return;
    if (fps < 47) {
      p.low++;
      p.high = 0;
      if (p.low >= 2 && this.world.pixelScale > 0.66) {
        this.world.setPixelScale(Math.max(0.66, this.world.pixelScale - 0.12));
        p.low = 0;
      }
    } else if (fps > 57) {
      p.high++;
      p.low = 0;
      if (p.high >= 4 && this.world.pixelScale < 1) {
        this.world.setPixelScale(Math.min(1, this.world.pixelScale + 0.08));
        p.high = 0;
      }
    }
  }
}


const app = new App();
window.__app = app;

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
