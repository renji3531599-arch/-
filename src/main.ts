/**
 * ============================================================
 *  インフレラッシュ — エントリポイント
 * ============================================================
 */
import './style.css';
import { progress } from './meta/progress.ts';
import { audio } from './audio/audio.ts';
import { Game, ROAD_HALF } from './game/game.ts';
import { Renderer } from './game/render.ts';
import { ui } from './ui/ui.ts';
import { clamp } from './core/rng.ts';
import { Big, fmt } from './core/num.ts';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new Renderer(canvas);

type State = 'title' | 'home' | 'game' | 'paused' | 'revive' | 'result';
let state: State = 'title';
let game: Game | null = null;
let deathTimer = 0;
let coinCommitted = false;

/* ------------------------------------------------------------ */
/*  起動                                                         */
/* ------------------------------------------------------------ */

function boot() {
  audio.setMuted(progress.muted);
  ui.setSound(progress.muted);
  ui.updateTitle(progress);
  ui.updateHome(progress);
  ui.show('title');
  ui.toggleFps(false);
  setupInput();
  requestAnimationFrame(loop);
}

/* ------------------------------------------------------------ */
/*  ゲーム開始 / 終了                                            */
/* ------------------------------------------------------------ */

function startRun() {
  const g = new Game(progress, undefined, progress.startStage());
  game = g;
  wireEvents(g);
  deathTimer = 0;
  coinCommitted = false;
  renderer.fx.clear();
  state = 'game';
  ui.show('game');
  ui.setCoinsHUD(progress.coins);
  audio.init();
  audio.resume();
  audio.playTrack('run');
  audio.setIntensity(0.35);
  audio.whoosh();
}

function commitCoins() {
  if (!game || coinCommitted) return;
  coinCommitted = true;
  if (game.runCoins > 0) progress.addCoins(Math.floor(game.runCoins));
}

function endRun(reason: string) {
  if (!game) return;
  const prevBestStage = progress.bestStage;
  const prevBestLog = progress.bestCount().l;
  commitCoins();
  progress.recordRun(game.stage, game.peak, game.runCoins, game.gatesPassed);
  const record = game.stage > prevBestStage || game.peak.l > prevBestLog + 0.0001;
  state = 'result';
  audio.playTrack('result');
  audio.setIntensity(0.15);
  ui.showResult({
    stage: game.stage,
    peak: game.peak,
    coins: game.runCoins,
    gates: game.gatesPassed,
    combo: game.bestCombo,
    record,
    reason,
  });
  ui.updateTitle(progress);
  ui.updateHome(progress);
}

function goHome() {
  if (game && state === 'game') {
    commitCoins();
    progress.recordRun(game.stage, game.peak, game.runCoins, game.gatesPassed);
  }
  state = 'home';
  game = null;
  ui.show('home');
  ui.updateHome(progress);
  audio.init();
  audio.playTrack('menu');
  audio.setIntensity(0.2);
}

function goTitle() {
  state = 'title';
  game = null;
  ui.show('title');
  ui.updateTitle(progress);
  audio.playTrack('menu');
}

/* ------------------------------------------------------------ */
/*  イベント接続                                                 */
/* ------------------------------------------------------------ */

function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* 非対応環境は無視 */
  }
}

function wireEvents(g: Game) {
  g.events = {
    onGate(pair, gate, result, delta, crit, golden) {
      const power = clamp(0.8 + delta.l * 0.9, 0.8, 3.2);
      renderer.gateFX(g, pair.passX, pair.z, result.gte(Big.from(1)), power, gate.op.value < 1 ? '#ff5d7a' : golden ? '#ffd76b' : '#5ffbf1');
      audio.gate(g.combo, gate.op.value < 1 ? 'div' : crit ? 'crit' : 'mul');
      if (result.gte(Big.from(1))) audio.crowd(0.6 + g.combo * 0.1);
      ui.popCount(crit || golden || delta.l > 0.7);
      audio.setIntensity(0.35 + g.heat * 0.65);
      if (golden || crit) audio.crit();
      buzz(golden || crit ? [10, 24, 20] : 8);
    },
    onMega(pair) {
      void pair;
    },
    onHazard(h, lost) {
      void h;
      void lost;
      audio.explode(0.6);
      buzz([26, 18, 26]);
      audio.setIntensity(0.3 + g.heat * 0.6);
      ui.toast('障害物！ −30%', 'warn', 1100);
    },
    onCoin() {
      audio.coin(Math.random() * 7);
    },
    onBossHit() {
      buzz([90, 60, 140]);
      audio.explode(1.6);
      audio.gameOver();
    },
    onBossBreak() {
      buzz([40, 50, 90]);
      audio.explode(1.4);
      audio.levelUp();
      audio.crowd(1.6);
      for (let i = 0; i < 70; i++) {
        renderer.fx.spawn({
          type: 'confetti',
          x: g.playerX + (Math.random() - 0.5) * 7,
          y: 7 + Math.random() * 4,
          z: g.playerZ + Math.random() * 6,
          vx: (Math.random() - 0.5) * 3,
          vy: 1 + Math.random() * 2,
          vz: (Math.random() - 0.5) * 2,
          color: ['#ffd76b', '#5ffbf1', '#ff59d6', '#a78bff', '#ffffff'][i % 5],
          size: 0.16,
          max: 2.4 + Math.random(),
          grav: 3.2,
          drag: 0.8,
          add: false,
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 12,
        });
      }
    },
    onStageClear(stage) {
      ui.toast(`STAGE ${stage} CLEAR!`, 'gold', 1600);
      audio.setIntensity(0.4);
      audio.playTrack('run');
      ui.popCount(true);
    },
    onStageStart(stage) {
      if (stage > 1) {
        audio.playTrack('run');
        audio.setIntensity(0.4);
      }
    },
    onMilestone(label) {
      audio.milestone();
      ui.toast(`${label} 突破！`, 'gold', 1700);
      ui.popCount(true);
      audio.setIntensity(Math.min(1, 0.5 + g.heat * 0.5));
    },
    onOverdrive() {
      audio.feverStart();
      audio.playTrack('fever');
      audio.setIntensity(1);
      ui.toast('OVERDRIVE!!', 'gold', 1500);
    },
    onDeath() {
      audio.explode(1.1);
      audio.gameOver();
      deathTimer = 0;
    },
    onCombo(n) {
      if (n > 0 && n % 5 === 0) ui.toast(`${n} COMBO!`, 'gold', 900);
    },
    onText(t) {
      renderer.fx.text(t);
    },
  };
}

/* ------------------------------------------------------------ */
/*  入力                                                         */
/* ------------------------------------------------------------ */

const keys = { left: false, right: false };
let pointerDown = false;

function setTarget(clientX: number) {
  if (!game || state !== 'game') return;
  const max = ROAD_HALF - 0.7;
  const t = clamp((clientX - renderer.cx) / (renderer.W * 0.38), -1, 1);
  game.targetX = t * max;
}

function setupInput() {
  const unlock = () => {
    audio.init();
    audio.resume();
  };

  window.addEventListener('pointerdown', (e) => {
    unlock();
    if (state !== 'game') return;
    pointerDown = true;
    setTarget(e.clientX);
  });
  window.addEventListener('pointermove', (e) => {
    if (pointerDown) setTarget(e.clientX);
  });
  window.addEventListener('pointerup', () => {
    pointerDown = false;
  });
  window.addEventListener('pointercancel', () => {
    pointerDown = false;
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
    if (e.key === 'Escape' && state === 'game') pauseGame();
    unlock();
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'game') pauseGame();
  });
  window.addEventListener('blur', () => {
    if (state === 'game') pauseGame();
  });
  window.addEventListener('resize', () => {
    renderer.resize();
  });

  // UI ハンドラ
  ui.h = {
    onStart: () => {
      audio.init();
      audio.resume();
      audio.ui();
      startRun();
    },
    onPlay: () => {
      audio.ui();
      startRun();
    },
    onHome: () => {
      audio.ui();
      goHome();
    },
    onBackTitle: () => {
      audio.ui();
      goTitle();
    },
    onRetry: () => {
      audio.ui();
      startRun();
    },
    onPause: () => {
      audio.ui();
      pauseGame();
    },
    onResume: () => {
      audio.ui();
      resumeGame();
    },
    onQuit: () => {
      audio.ui();
      if (game && state !== 'result') {
        commitCoins();
        progress.recordRun(game.stage, game.peak, game.runCoins, game.gatesPassed);
      }
      ui.hide('overlay-pause');
      goHome();
    },
    onRevive: () => {
      if (!game) return;
      const cost = reviveCost();
      if (!payFromRun(cost)) {
        ui.toast('コインが足りない…', 'warn');
        return;
      }
      audio.upgrade();
      audio.playTrack('run');
      game.revive();
      state = 'game';
      deathTimer = 0;
      ui.hide('overlay-revive');
      ui.show('game');
    },
    onGiveUp: () => {
      ui.hide('overlay-revive');
      endRun('RUN OVER');
    },
    onBuy: (id) => {
      if (progress.buy(id)) {
        audio.upgrade();
        ui.updateHome(progress);
        ui.toast('強化完了！');
      } else {
        audio.whoosh();
        ui.toast('コインが足りない…', 'warn');
      }
    },
    onBuyUnit: () => {
      if (progress.buyUnit()) {
        audio.levelUp();
        ui.updateHome(progress);
        ui.toast('進化！ 全体倍率アップ', 'gold');
      } else {
        ui.toast('コインが足りない…', 'warn');
      }
    },
    onRebirth: () => {
      const gain = progress.rebirth();
      if (gain > 0) {
        audio.milestone();
        ui.toast(`星屑 +${gain} を獲得！`, 'gold', 2400);
        ui.updateHome(progress);
        ui.updateTitle(progress);
      }
    },
    onSound: () => {
      const m = !audio.isMuted;
      audio.setMuted(m);
      progress.setMuted(m);
      ui.setSound(m);
      audio.init();
      audio.ui();
    },
    onHowTo: () => {
      audio.ui();
      ui.showOverlay('overlay-howto');
    },
  };
  ui.setSound(progress.muted);

  // タブ音は静かに
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => audio.ui()));
}

function pauseGame() {
  if (state !== 'game') return;
  state = 'paused';
  ui.showOverlay('overlay-pause');
}

function resumeGame() {
  if (state !== 'paused') return;
  state = 'game';
  ui.hide('overlay-pause');
}

function reviveCost(): number {
  if (!game) return 999999;
  return Math.round(50 + game.stage * 22);
}

function payFromRun(cost: number): boolean {
  if (!game) return false;
  if (progress.coins + game.runCoins < cost) return false;
  // ラン中の獲得分から先に支払う
  const fromRun = Math.min(game.runCoins, cost);
  game.runCoins -= fromRun;
  const rest = cost - fromRun;
  if (rest > 0) progress.spendCoins(rest);
  return true;
}

/* ------------------------------------------------------------ */
/*  メインループ                                                 */
/* ------------------------------------------------------------ */

let last = performance.now();
let acc = 0;
let frames = 0;
let fpsTimer = 0;
let slowFrames = 0;
let qualityReduced = 0;

function loop(now: number) {
  const raw = (now - last) / 1000;
  last = now;
  const dt = Math.min(0.05, raw);

  if (state === 'game' && game) {
    if (keys.left) game.targetX = clamp(game.targetX - 7.5 * dt, -(ROAD_HALF - 0.7), ROAD_HALF - 0.7);
    if (keys.right) game.targetX = clamp(game.targetX + 7.5 * dt, -(ROAD_HALF - 0.7), ROAD_HALF - 0.7);

    game.update(dt, 0);
    renderer.fx.update(dt);

    // オーバードライブ終了で曲を戻す
    if (!game.overdriveActive && game.state === 'running') {
      if (audio.currentTrack === 'fever') audio.playTrack('run');
    }

    const totalCoins = progress.coins + game.runCoins;
    ui.updateHUD(game, progress.bestStage, totalCoins);

    // 死亡処理
    if (game.state === 'dead') {
      deathTimer += dt;
      if (deathTimer > 0.9 && state === 'game') {
        const cost = reviveCost();
        const canAfford = progress.coins + game.runCoins >= cost;
        if (!game.reviveUsed && canAfford) {
          state = 'revive';
          audio.setIntensity(0.1);
          ui.showRevive(cost, canAfford);
        } else {
          endRun(game.count.isZero ? 'RUN OVER' : 'RETIRED');
        }
      }
    }
  } else if (state === 'revive' && game) {
    game.update(dt, 0);
    renderer.fx.update(dt);
  }

  if (game && (state === 'game' || state === 'paused' || state === 'revive' || state === 'result')) {
    renderer.draw(game, dt);
  } else if (state === 'title' || state === 'home') {
    // 背景はCSSのみ
  }

  // パフォーマンス監視
  acc += raw;
  frames++;
  fpsTimer += raw;
  if (acc > 0.25) {
    const fps = frames / acc;
    ui.setFps(Math.round(fps));
    if (fps < 46) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 1);
    if (slowFrames > 8 && qualityReduced < 2) {
      qualityReduced++;
      slowFrames = 0;
      renderer.quality = qualityReduced === 1 ? 0.75 : 0.5;
      renderer.resize();
      if (game) game.maxAgents = Math.max(180, game.maxAgents - 140);
    }
    acc = 0;
    frames = 0;
  }
  void fpsTimer;

  requestAnimationFrame(loop);
}

boot();

/* デバッグ用（コンソールから触れる） */
(window as any).__r = renderer;
(window as any).__inflate = {
  progress,
  get game() {
    return game;
  },
  startRun,
  endRun,
  progressAdd(n: number) {
    progress.addCoins(n);
    ui.updateHome(progress);
  },
  fmt,
};
