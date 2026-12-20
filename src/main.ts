// ---------------------------------------------------------------
// main — boot pipeline, screen routing, frame loop
// ---------------------------------------------------------------
import { Stage } from './render/stage';
import { Swarm } from './render/swarm';
import { Track } from './render/track';
import { Particles } from './render/particles';
import { FX } from './render/fx';
import { Run, type ClearResult, type FailResult } from './game/run';
import { HUD } from './ui/hud';
import { Screens } from './ui/screens';
import { Input } from './core/input';
import { audio } from './core/audio';
import {
  loadSave, saveNow, accrueOffline, consumePending,
} from './core/save';
import * as B from './game/balance';
import { FONTS, NEBULA } from './generated/assets';
import { clamp } from './core/util';

async function boot(): Promise<void> {
  const fill = document.getElementById('bootfill') as HTMLElement;
  const setF = (v: number) => { fill.style.width = `${Math.round(v * 100)}%`; };
  setF(0.04);

  const save = loadSave();

  // ---- fonts (must exist before any canvas text) ----
  try {
    const jobs = FONTS.map(async (f) => {
      const face = new FontFace(f.family, `url(${f.uri})`, { weight: f.weight, style: 'normal' });
      await face.load();
      document.fonts.add(face);
    });
    await Promise.all(jobs);
  } catch { /* fall back to system fonts */ }
  setF(0.16);

  // ---- samples ----
  await audio.loadSamples((done, total) => setF(0.16 + 0.5 * (done / total)));
  audio.setVolumes(save.settings.se, save.settings.bgm);
  setF(0.68);

  // ---- backdrop preload ----
  await new Promise<void>((res) => {
    const img = new Image();
    img.onload = () => res();
    img.onerror = () => res();
    img.src = NEBULA;
  });
  setF(0.74);

  // ---- three ----
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const stage = new Stage(canvas);
  stage.setQuality(save.settings.quality);
  const track = new Track();
  stage.scene.add(track.group);
  const atlas = await Particles.makeAtlas();
  const particles = new Particles(save.settings.quality ? 3200 : 1600, atlas);
  stage.scene.add(particles.object);
  const swarm = new Swarm();
  stage.scene.add(swarm.group);
  const fx = new FX(stage);
  setF(0.86);

  // ---- resize ----
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    stage.resize(w, h);
    // keep the swarm fully on-screen at max deflection (camera follows at 0.5x)
    input.setTrack(4.1, w);
  };

  // ---- input ----
  let tapQueued = false;
  const input = new Input({
    onTap: () => { tapQueued = true; },
    onSteer: () => { /* target read each frame */ },
  });
  window.addEventListener('pointerdown', () => { void audio.unlock(); }, { once: true });

  // ---- hud / screens ----
  let paused = false;
  let inRun = false;

  const hud = new HUD({
    onPause: () => {
      if (!inRun || paused) return;
      paused = true;
      input.enabled = false;
      screens.showPause();
    },
    onDash: () => { tapQueued = true; },
  });
  hud.setVisible(false);

  const run = new Run({
    stage, swarm, track, particles, fx, save,
    cb: {
      onPower: (p, delta) => {
        hud.setPower(p, delta !== 0);
        if (p > save.stats.maxPower) save.stats.maxPower = p;
      },
      onChain: (c, fever) => hud.setChain(c, fever),
      onShards: (v) => hud.setShards(v),
      onProgress: (p) => hud.setProgress(p, run.stage, run.boss),
      onStageIntro: (s, boss) => {
        hud.stageIntro(s, boss);
        if (save.tut === 0) hud.showTutor('左右にスワイプしてゲートを選択！');
      },
      onDash: (cd, ready) => hud.setDash(cd, ready, true),
      onFirstGate: () => {
        hud.hideTutor();
        if (save.tut === 0) {
          save.tut = 1;
          saveNow();
        }
      },
    },
    onCleared: handleClear,
    onFailed: handleFail,
  });

  const screens = new Screens({
    startRun: (st) => beginRun(st),
    goHub: () => goHub(),
    resumeRun: () => {
      paused = false;
      screens.hidePause();
      input.enabled = true;
    },
    restartRun: () => {
      bankRunShards();
      paused = false;
      screens.hideAll();
      beginRun(run.stage, true);
    },
    quitRun: () => {
      bankRunShards();
      paused = false;
      goHub();
    },
    settingsChanged: () => {
      stage.setQuality(save.settings.quality);
      audio.setVolumes(save.settings.se, save.settings.bgm);
      saveNow();
    },
  });

  // ---- run routing ----
  function beginRun(stageNo: number, isRetry = false): void {
    void isRetry;
    inRun = true;
    paused = false;
    tapQueued = false;
    screens.hideAll();
    hud.setVisible(true);
    hud.railVisible(true);
    hud.setDash(0, true, true);
    hud.hideTutor();
    input.reset();
    input.enabled = true;
    run.start(stageNo);
    if (save.stats.runs === 0 && stageNo === 1 && save.tut === 0) {
      /* tutorial hint handled in onStageIntro */
    }
    save.stats.runs += 1;
    saveNow();
  }

  function bankRunShards(): void {
    if (run.shards > 0) {
      save.shards += run.shards;
      save.stats.totalShards += run.shards;
      run.shards = 0;
      saveNow();
    }
  }

  function goHub(): void {
    inRun = false;
    input.enabled = false;
    hud.setVisible(false);
    hud.railVisible(false);
    run.toIdle();
    screens.showHub();
    // offline reward toast
    if (save.pending > 0) {
      const p = consumePending();
      if (p > 0) {
        save.shards += p;
        saveNow();
        window.setTimeout(() => screens.showReward('おかえりなさい', p, '離れている間も残骸は溜まり続けていた'), 550);
      }
    }
  }

  function handleClear(r: ClearResult): void {
    inRun = false;
    input.enabled = false;
    bankRunShardsDirect(r);
    const newBest = r.stage >= save.best;
    if (newBest) save.best = r.stage;
    save.stage = r.stage + 1;
    save.stats.clears += 1;
    if (r.chainMax > save.stats.bestChain) save.stats.bestChain = r.chainMax;
    saveNow();
    hud.setVisible(false);
    hud.railVisible(false);
    screens.checkAchievements();
    screens.showResult(r, newBest);
  }

  function handleFail(r: FailResult): void {
    inRun = false;
    input.enabled = false;
    // run.shards already contains run + fail reward
    save.shards += run.shards;
    save.stats.totalShards += run.shards;
    run.shards = 0;
    if (r.chainMax > save.stats.bestChain) save.stats.bestChain = r.chainMax;
    save.stats.fails += 1;
    saveNow();
    hud.setVisible(false);
    hud.railVisible(false);
    screens.checkAchievements();
    screens.showFail(r);
  }

  function bankRunShardsDirect(_r: ClearResult): void {
    save.shards += run.shards;
    save.stats.totalShards += run.shards;
    run.shards = 0;
  }

  // lightweight debug handle (used by the automated harness)
  (window as unknown as { __MR?: unknown }).__MR = {
    run, input, save, stage, swarm, audio,
    get phase() { return run.phase; },
    get px() { return run.px; },
    get pz() { return run.pz; },
    get target() { return input.targetX; },
    get power() { return run.power; },
    get shards() { return run.shards; },
    get stageNo() { return run.stage; },
    get paused() { return paused; },
  };

  // ---- offline accrual (before first hub visit) ----
  const offlineGain = accrueOffline(B.offlineRate(save.best, save.prisms));
  void offlineGain;

  // ---- visibility / persistence ----
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      saveNow();
      if (inRun && !paused) {
        paused = true;
        input.enabled = false;
        screens.showPause();
      }
    }
  });
  window.addEventListener('pagehide', saveNow);

  // Esc = pause
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && inRun && !paused) {
      paused = true;
      input.enabled = false;
      screens.showPause();
    } else if (e.key === 'Escape' && inRun && paused) {
      paused = false;
      screens.hidePause();
      input.enabled = true;
    }
  });

  // prevent pinch zoom gestures globally
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  // ---- frame loop ----
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => window.setTimeout(resize, 60));

  let last = performance.now();
  let emaMs = 16.7;
  let frames = 0;
  let degraded = false;
  let firstFrame = true;

  const loop = (now: number) => {
    requestAnimationFrame(loop);
    let raw = (now - last) / 1000;
    last = now;
    if (raw > 0.05) raw = 0.05; // clamp long frames (tab switches)
    if (raw <= 0) raw = 1 / 60;

    input.update(raw);

    if (inRun && !paused) {
      const tap = tapQueued;
      tapQueued = false;
      run.update(raw, input.targetX, tap);
    } else if (!inRun) {
      run.update(raw, 0, false);
      tapQueued = false;
    } else {
      // paused: keep visuals alive but frozen gameplay
      run.update(0, input.targetX, false);
      tapQueued = false;
    }

    stage.render();

    // perf watchdog
    emaMs = emaMs * 0.95 + raw * 1000 * 0.05;
    frames++;
    if (!degraded && frames > 180 && emaMs > 21 && save.settings.quality === 1) {
      degraded = true;
      stage.setQuality(0);
    }

    if (firstFrame) {
      firstFrame = false;
      setF(1);
      const bootEl = document.getElementById('boot')!;
      window.setTimeout(() => {
        bootEl.style.opacity = '0';
        window.setTimeout(() => bootEl.remove(), 650);
      }, 250);
      screens.showTitle();
    }
  };
  requestAnimationFrame(loop);
}

void boot().catch((err) => {
  console.error(err);
  const bootEl = document.getElementById('boot');
  if (bootEl) {
    bootEl.innerHTML =
      '<div style="color:#ff8a9a;font-weight:700;letter-spacing:.1em;text-align:center;padding:0 24px;line-height:1.8">' +
      '初期化に失敗しました<br><span style="color:#9db0dd;font-size:13px">端末のブラウザを更新して再度お試しください</span></div>';
  }
});
