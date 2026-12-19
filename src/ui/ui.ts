/**
 * ============================================================
 *  UI — DOMレイヤ（HUD / ホーム / リザルト / オーバーレイ）
 * ============================================================
 */
import { Big, fmt, digitLabel, comma } from '../core/num.ts';
import { UPGRADES, TIERS, Progress } from '../meta/progress.ts';
import { Game } from '../game/game.ts';
import { getUnit } from '../game/sprites.ts';
import { clamp, easeOutCubic } from '../core/rng.ts';

export type ScreenName = 'title' | 'home' | 'game' | 'result';

const SVG = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS: Record<string, string> = {
  users: SVG(
    '<circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c0-3.4 2.9-5.6 6.5-5.6s6.5 2.2 6.5 5.6"/><circle cx="17.5" cy="9" r="2.6"/><path d="M16 14.6c3 .2 5.5 2.2 5.5 5"/>',
  ),
  bolt: SVG('<path d="M13 2 4.5 13.5H11l-1 8.5 9-12H12l1-8z"/>'),
  coin: SVG('<circle cx="12" cy="12" r="8.6"/><path d="M8 8l4 4.5L16 8"/><path d="M12 12.5V17"/>'),
  star: SVG('<path d="M12 3l2.7 5.9 6.3.7-4.7 4.4 1.3 6.3L12 17l-5.6 3.3 1.3-6.3L3 9.6l6.3-.7z"/>'),
  clover: SVG('<circle cx="9" cy="9" r="3.2"/><circle cx="15" cy="9" r="3.2"/><circle cx="9" cy="15" r="3.2"/><circle cx="15" cy="15" r="3.2"/><path d="M12 10v4"/>'),
  magnet: SVG('<path d="M6 4v7a6 6 0 0 0 12 0V4h-4v7a2 2 0 0 1-4 0V4z"/>'),
  wind: SVG('<path d="M3 8h9a3 3 0 1 0-3-3"/><path d="M3 13h13a3 3 0 1 1-3 3"/><path d="M3 18h6"/>'),
  heart: SVG('<path d="M12 20s-7.5-4.7-7.5-9.5A4.5 4.5 0 0 1 12 7.6a4.5 4.5 0 0 1 7.5 2.9C19.5 15.3 12 20 12 20z"/>'),
};

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as unknown as T;
}

export interface UIHandlers {
  onStart?: () => void;
  onPlay?: () => void;
  onHome?: () => void;
  onBackTitle?: () => void;
  onRetry?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onQuit?: () => void;
  onRevive?: () => void;
  onGiveUp?: () => void;
  onBuy?: (id: string) => void;
  onBuyUnit?: () => void;
  onRebirth?: () => void;
  onSound?: () => void;
  onHowTo?: () => void;
}

export interface ResultStats {
  stage: number;
  peak: Big;
  coins: number;
  gates: number;
  combo: number;
  record: boolean;
  reason: string;
}

const $count = el('hud-count');
const $digit = el('hud-digit');
const $stage = el('hud-stage');
const $best = el('hud-best');
const $coins = el('hud-coins');
const $feverFill = el('fever-fill');
const $feverPct = el('fever-pct');
const $comboPill = el('combo-pill');
const $comboN = $comboPill.querySelector('.combo-n') as HTMLElement;
const $odBanner = el('od-banner');
const $tip = el('tip');
const $hud = el('hud');

export class UI {
  h: UIHandlers = {};
  private screen: ScreenName = 'title';
  private lastCount = '';
  private lastDigit = '';
  private lastStage = -1;
  private lastCoins = -1;
  private lastCombo = -1;
  private lastFever = -1;
  private lastPopBeats = 0;
  private lastCountAt = 0;
  private lastBest = -1;
  private popTimer = 0;
  private odTimer = 0;
  private resultAnim = 0;

  constructor() {
    this.bind();
  }

  private bind() {
    const on = (id: string, fn?: () => void) => {
      const e = document.getElementById(id);
      if (e) e.addEventListener('click', (ev) => {
        ev.preventDefault();
        fn?.();
      });
    };
    on('btn-start', () => this.h.onStart?.());
    on('btn-play', () => this.h.onPlay?.());
    on('btn-home', () => this.h.onHome?.());
    on('btn-home-back', () => this.h.onBackTitle?.());
    on('btn-retry', () => this.h.onRetry?.());
    on('btn-pause', () => this.h.onPause?.());
    on('btn-resume', () => this.h.onResume?.());
    on('btn-quit', () => this.h.onQuit?.());
    on('btn-revive', () => this.h.onRevive?.());
    on('btn-giveup', () => this.h.onGiveUp?.());
    on('btn-result-home', () => this.h.onHome?.());
    on('btn-evolve', () => this.h.onBuyUnit?.());
    on('btn-rebirth', () => this.h.onRebirth?.());
    on('btn-sound-title', () => this.h.onSound?.());
    on('btn-sound-pause', () => this.h.onSound?.());
    on('btn-howto', () => this.h.onHowTo?.());
    on('btn-howto-close', () => this.hide('overlay-howto'));

    document.querySelectorAll<HTMLElement>('.tab').forEach((t) => {
      t.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((x) => x.classList.remove('active'));
        t.classList.add('active');
        const panel = document.getElementById('tab-' + t.dataset.tab);
        panel?.classList.add('active');
      });
    });
  }

  /* ---------------- 画面 ---------------- */

  show(name: ScreenName) {
    this.screen = name;
    const canvas = el('game');
    const map: Record<ScreenName, string> = {
      title: 'screen-title',
      home: 'screen-home',
      game: '',
      result: 'screen-result',
    };
    ['screen-title', 'screen-home', 'screen-result'].forEach((id) => el(id).classList.add('hidden'));
    if (map[name]) el(map[name]).classList.remove('hidden');
    $hud.classList.toggle('hidden', name !== 'game');
    canvas.classList.toggle('hidden', name === 'home' || name === 'title');
    if (name === 'game') {
      el('overlay-pause').classList.add('hidden');
      el('overlay-revive').classList.add('hidden');
    }
  }

  hide(id: string) {
    el(id).classList.add('hidden');
  }
  showOverlay(id: string) {
    el(id).classList.remove('hidden');
  }

  /* ---------------- タイトル ---------------- */

  updateTitle(p: Progress) {
    el('t-best-stage').textContent = p.bestStage > 0 ? String(p.bestStage) : '—';
    el('t-best-count').textContent = p.bestStage > 0 ? p.bestCountLabel() : '—';
    el('t-total-coins').textContent = p.data.totalCoins > 0 ? fmt(Big.from(p.data.totalCoins)) : '—';
    this.drawUnitCanvas('title-unit', p.tier, 300);
  }

  /* ---------------- ホーム ---------------- */

  updateHome(p: Progress) {
    el('home-coins').textContent = fmt(Big.from(Math.floor(p.coins)));
    el('home-stardust').textContent = String(p.data.stardust);
    el('home-stage').textContent = String(this.startStage(p));
    this.renderUpgrades(p);
    this.renderEvolve(p);
    this.renderRebirth(p);
  }

  startStage(p: Progress): number {
    if (p.bestStage <= 2) return 1;
    return Math.max(1, Math.floor(p.bestStage * 0.55));
  }

  private renderUpgrades(p: Progress) {
    const list = el('upgrade-list');
    let html = '';
    for (const u of UPGRADES) {
      const lv = p.level(u.id);
      const maxed = lv >= u.max;
      const locked = p.bestStage < u.unlock && p.data.peakStage < u.unlock;
      const cost = p.cost(u.id);
      const can = p.canBuy(u.id);
      const pct = Math.round((lv / u.max) * 100);
      html += `<div class="upg ${locked ? 'locked' : ''} ${maxed ? 'max' : ''}" style="--accent:${u.accent}">
        <div class="upg-icon">${ICONS[u.icon] ?? ''}</div>
        <div class="upg-body">
          <div class="upg-name">${u.name}<span class="upg-lv">Lv.${lv}</span></div>
          <div class="upg-desc">${locked ? `STAGE ${u.unlock} で解放` : u.desc(lv)}</div>
          <div class="upg-bar"><i style="width:${pct}%"></i></div>
        </div>
        <button class="upg-buy" data-upg="${u.id}" ${!can || maxed || locked ? 'disabled' : ''}>
          ${maxed ? 'MAX' : `<span>¥${fmt(Big.from(cost))}</span><small>${locked ? 'LOCKED' : '強化'}</small>`}
        </button>
      </div>`;
    }
    list.innerHTML = html;
    list.querySelectorAll<HTMLElement>('[data-upg]').forEach((b) => {
      b.addEventListener('click', () => this.h.onBuy?.(b.dataset.upg!));
    });
  }

  private renderEvolve(p: Progress) {
    const tier = TIERS[p.tier];
    el('unit-name').textContent = tier.name;
    el('unit-lv').textContent = String(p.unitLevel);
    el('unit-mult').textContent = `×${p.unitMult().toFixed(2)}`;
    const next = p.unitToNextTier();
    const inTier = 12 - next;
    el('tier-fill').style.width = `${clamp((inTier / 12) * 100, 0, 100)}%`;
    el('tier-note').textContent = p.unitMaxed() ? '最終形態に到達' : next > 0 ? `あと${next}レベルで進化` : 'まもなく進化';
    el('evolve-cost').textContent = fmt(Big.from(p.unitCost()));
    const btn = el<HTMLButtonElement>('btn-evolve');
    btn.disabled = p.coins < p.unitCost() || p.unitMaxed();
    const stage = document.querySelector('.unit-stage') as HTMLElement | null;
    if (stage) {
      stage.style.setProperty('--tier-color', tier.color);
      stage.style.setProperty('--tier-glow', tier.glow);
    }
    this.drawUnitCanvas('unit-canvas', p.tier, 480);
    const set = (id: string, v: string) => {
      const e = document.getElementById(id);
      if (e) e.textContent = v;
    };
    set('us-start', String(p.startCount()));
    set('us-global', '×' + p.globalMult().toFixed(2));
    set('us-coin', '×' + p.wealthMult().toFixed(2));
    set('us-crit', Math.round(p.critChance() * 100) + '%');
    set('us-star', '+' + Math.round((p.globalMult() / Math.max(0.0001, p.unitMult()) - 1) * 100) + '%');
  }

  private renderRebirth(p: Progress) {
    const gain = p.stardustGain();
    el('rebirth-gain').textContent = String(gain);
    const btn = el<HTMLButtonElement>('btn-rebirth');
    btn.disabled = gain <= 0;
    el('rebirth-need').textContent =
      gain > 0 ? `星屑 +${gain}（累計 +${(p.data.stardust * 3).toFixed(0)}% → +${((p.data.stardust + gain) * 3).toFixed(0)}%）` : '最高ステージ12で解放';
  }

  drawUnitCanvas(id: string, tier: number, size: number) {
    const cv = document.getElementById(id) as HTMLCanvasElement | null;
    if (!cv) return;
    const g = cv.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, cv.width, cv.height);
    const t = TIERS[Math.min(TIERS.length - 1, tier)];
    // 後光
    const grd = g.createRadialGradient(cv.width / 2, cv.height * 0.55, 10, cv.width / 2, cv.height * 0.55, cv.width * 0.5);
    grd.addColorStop(0, t.glow + 'aa');
    grd.addColorStop(1, t.glow + '00');
    g.fillStyle = grd;
    g.fillRect(0, 0, cv.width, cv.height);
    // 影
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath();
    g.ellipse(cv.width / 2, cv.height * 0.87, cv.width * 0.26, cv.height * 0.055, 0, 0, Math.PI * 2);
    g.fill();
    const img = getUnit(tier, 3);
    const s = size * 0.92;
    g.drawImage(img, (cv.width - s) / 2, cv.height * 0.9 - s, s, s);
  }

  setCoinsHUD(n: number) {
    const v = Math.floor(n);
    if (v === this.lastCoins) return;
    this.lastCoins = v;
    $coins.textContent = fmt(Big.from(v));
  }

  setSound(muted: boolean) {
    const icon = muted ? '🔇' : '🔊';
    for (const id of ['sound-icon-title', 'sound-icon-pause']) {
      const e = document.getElementById(id);
      if (e) e.textContent = icon;
    }
  }

  /* ---------------- HUD ---------------- */

  updateHUD(game: Game, bestStage: number, totalCoins: number) {
    // 人数（描画負荷を抑えるため ~30fps で更新）
    const nowMs = performance.now();
    const label = fmt(Big.fromLog(Math.max(0, game.displayLog)));
    if (label !== this.lastCount && nowMs - this.lastCountAt > 32) {
      this.lastCountAt = nowMs;
      this.lastCount = label;
      $count.textContent = label;
      if (label.length > 8) {
        $count.style.fontSize = `clamp(20px, ${Math.max(4.6, 10.5 - (label.length - 8) * 0.55)}vw, 62px)`;
      } else {
        $count.style.fontSize = '';
      }
    }
    const dl = digitLabel(Big.fromLog(Math.max(0, game.displayLog)));
    if (dl !== this.lastDigit) {
      this.lastDigit = dl;
      $digit.textContent = dl;
    }
    if (game.stage !== this.lastStage) {
      this.lastStage = game.stage;
      $stage.textContent = String(game.stage);
    }
    if (bestStage !== this.lastBest) {
      this.lastBest = bestStage;
      $best.textContent = String(bestStage);
    }
    this.setCoinsHUD(totalCoins);

    // FEVER
    const fever = Math.round(game.heat * 100);
    if (fever !== this.lastFever) {
      this.lastFever = fever;
      $feverFill.style.width = `${fever}%`;
      $feverPct.textContent = `${fever}%`;
      $feverFill.parentElement?.parentElement?.classList.toggle('full', fever >= 100);
    }

    // コンボ
    const combo = game.combo;
    if (combo !== this.lastCombo) {
      this.lastCombo = combo;
      if (combo >= 2) {
        $comboPill.classList.remove('hidden');
        $comboN.textContent = String(combo);
        $comboPill.style.animation = 'none';
        void $comboPill.offsetWidth;
        $comboPill.style.animation = '';
      } else {
        $comboPill.classList.add('hidden');
      }
    }

    // オーバードライブ表示
    if (game.overdriveActive) {
      if ($odBanner.classList.contains('hidden')) {
        $odBanner.classList.remove('hidden');
        $odBanner.style.animation = 'none';
        void $odBanner.offsetWidth;
        $odBanner.style.animation = '';
      }
      $count.classList.add('gold');
    } else {
      if (!$odBanner.classList.contains('hidden')) $odBanner.classList.add('hidden');
      $count.classList.remove('gold');
    }

    // ポップ演出
    if (this.popTimer > 0) {
      this.popTimer -= 1;
      if (this.popTimer === 0) $count.classList.remove('pop', 'big');
    }

    // チュートリアル
    if (game.tutorialT > 0 && game.stage === 1) {
      $tip.classList.remove('hidden');
    } else if (!$tip.classList.contains('hidden')) {
      $tip.classList.add('hidden');
    }
  }

  popCount(big = false) {
    $count.classList.remove('pop', 'big');
    void $count.offsetWidth;
    $count.classList.add(big ? 'big' : 'pop');
    this.popTimer = big ? 34 : 16;
  }

  /* ---------------- リザルト ---------------- */

  showResult(s: ResultStats) {
    this.show('result');
    el('result-kicker').textContent = s.reason;
    el('result-title').textContent = s.reason === 'WALL BREAK' ? '突破!' : 'リザルト';
    el('result-stage').textContent = String(s.stage);
    el('result-gates').textContent = String(s.gates);
    el('result-combo').textContent = String(s.combo);
    el('result-coins').textContent = fmt(Big.from(Math.floor(s.coins)));
    el('result-record').classList.toggle('hidden', !s.record);
    el('result-digit').textContent = digitLabel(s.peak);
    const $c = el('result-count');
    const start = performance.now();
    const startLog = 0;
    const endLog = Math.max(0.5, s.peak.l);
    const dur = 1100;
    const tick = (now: number) => {
      const k = clamp((now - start) / dur, 0, 1);
      const v = startLog + (endLog - startLog) * easeOutCubic(k);
      $c.textContent = fmt(Big.fromLog(v));
      if (k < 1) requestAnimationFrame(tick);
      else $c.textContent = fmt(s.peak);
    };
    $c.textContent = '0';
    requestAnimationFrame(tick);
    void this.resultAnim;
  }

  showRevive(cost: number, canAfford: boolean) {
    el('revive-cost').textContent = fmt(Big.from(cost));
    const btn = el<HTMLButtonElement>('btn-revive');
    btn.disabled = !canAfford;
    this.showOverlay('overlay-revive');
  }

  /* ---------------- トースト ---------------- */

  toast(msg: string, kind: 'info' | 'gold' | 'warn' = 'info', ms = 1900) {
    const layer = el('toast-layer');
    const d = document.createElement('div');
    d.className = 'toast ' + (kind === 'info' ? '' : kind);
    d.textContent = msg;
    layer.appendChild(d);
    setTimeout(() => {
      d.style.transition = 'opacity .3s, transform .3s';
      d.style.opacity = '0';
      d.style.transform = 'translateY(-10px)';
      setTimeout(() => d.remove(), 320);
    }, ms);
  }

  /* ---------------- その他 ---------------- */

  setFps(v: number) {
    const e = document.getElementById('fps');
    if (e) e.textContent = `${v} FPS`;
  }
  toggleFps(show: boolean) {
    document.getElementById('fps')?.classList.toggle('hidden', !show);
  }
  get currentScreen() {
    return this.screen;
  }
  n(v: number) {
    return comma(v);
  }
}

export const ui = new UI();
