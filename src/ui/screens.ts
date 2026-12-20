// ---------------------------------------------------------------
// screens — title / hub / shop / prestige / achievements / settings
//            results / pause / reward toast — one continuous space
// ---------------------------------------------------------------
import { loadSave, saveNow, resetSave, type SaveData } from '../core/save';
import * as B from '../game/balance';
import { audio } from '../core/audio';
import { HAP } from '../core/haptics';
import { fmtBig, clamp } from '../core/util';
import type { ClearResult, FailResult } from '../game/run';

export interface ScreensDeps {
  startRun(stage: number): void;
  goHub(): void;
  resumeRun(): void;
  restartRun(): void;
  quitRun(): void;
  settingsChanged(): void;
}

const ICO = {
  shop: '<path d="M4 7h16l-1.2 12.2A2 2 0 0 1 16.8 21H7.2a2 2 0 0 1-2-1.8L4 7Zm4 0V5.5A4 4 0 0 1 16 5.5V7"/>',
  prestige: '<path d="M12 2 3 8.5 12 22l9-13.5L12 2Zm0 5 4.5 5.5L12 18l-4.5-5.5L12 7Z"/>',
  achv: '<path d="M8 21h8M12 17v4M6 4h12v5a6 6 0 0 1-12 0V4Zm0 2H3v2a4 4 0 0 0 4 4M18 6h3v2a4 4 0 0 1-4 4"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
};

export class Screens {
  private root = document.getElementById('screens')!;
  private save: SaveData;
  private deps: ScreensDeps;
  private sheetEl!: HTMLElement;
  private scrimEl!: HTMLElement;
  private currentSheet: string | null = null;
  private titleEl!: HTMLElement;
  private hubEl!: HTMLElement;
  private resultEl!: HTMLElement;
  private failEl!: HTMLElement;
  private pauseEl!: HTMLElement;
  private rewardEl!: HTMLElement;
  private shopBody!: HTMLElement;
  private achvBody!: HTMLElement;
  private setBody!: HTMLElement;
  private credBody!: HTMLElement;
  private prestBody!: HTMLElement;
  private shardChipEls: HTMLElement[] = [];
  private countTimer: number | null = null;

  constructor(deps: ScreensDeps) {
    this.deps = deps;
    this.save = loadSave();
    this.build();
  }

  private build(): void {
    this.root.innerHTML = `
      <div class="screen" id="s-title">
        <div class="inner">
          <div class="logo">
            <div class="logo-en">MASS RUSH</div>
            <div class="logo-jp">大膨張</div>
          </div>
          <div class="tapstart">タップして開始</div>
        </div>
        <div class="foot">v1.0 · 選択をくぐり抜け、力を膨らませろ</div>
      </div>

      <div class="screen" id="s-hub">
        <div class="inner">
          <div class="hub-top">
            <span class="chip"><span class="crystal"></span><span class="num" data-shards>0</span></span>
            <span class="chip"><span class="prism"></span><span class="num" data-prisms>0</span></span>
            <span class="chip">記録 <span class="num" data-best style="color:#ffe9a0">1</span></span>
          </div>
          <div class="stagecard">
            <div class="k">次の深度</div>
            <div class="d num" data-stage>1</div>
            <div class="sub" data-stage-sub>ここから続く</div>
          </div>
          <button class="btn primary big wide" data-act="start">
            <span class="shine"></span>スタート
          </button>
          <div class="navrow">
            <button class="navbtn" data-act="shop">${svgIco(ICO.shop)}<span>強化</span></button>
            <button class="navbtn" data-act="prestige">${svgIco(ICO.prestige)}<span>昇華</span></button>
            <button class="navbtn" data-act="achv">${svgIco(ICO.achv)}<span>実績</span></button>
            <button class="navbtn" data-act="settings">${svgIco(ICO.settings)}<span>設定</span></button>
          </div>
          <div class="smallrow">
            <span class="smalllink" data-act="credits">クレジット</span>
            <span class="smalllink" data-act="title">タイトル</span>
          </div>
        </div>
      </div>

      <div class="screen dimm" id="s-result">
        <div class="inner">
          <div class="r-title">突破!</div>
          <div class="r-stats" data-rstats></div>
          <div class="r-actions">
            <button class="btn primary big wide" data-act="next"><span class="shine"></span>次の深度へ</button>
            <div style="display:flex;gap:10px;width:100%">
              <button class="btn ghost" style="flex:1" data-act="shop">強化</button>
              <button class="btn ghost" style="flex:1" data-act="home">ホーム</button>
            </div>
          </div>
        </div>
      </div>

      <div class="screen dimm" id="s-fail">
        <div class="inner">
          <div class="r-title">敗北</div>
          <div class="r-stats" data-rstats></div>
          <div class="r-actions">
            <button class="btn primary big wide" data-act="retry"><span class="shine"></span>再挑戦</button>
            <button class="btn ghost wide" data-act="home">ホームへ</button>
          </div>
        </div>
      </div>

      <div class="screen dimm" id="s-pause">
        <div class="inner">
          <div class="ptitle">ポーズ</div>
          <div class="r-actions" style="width:100%">
            <button class="btn primary big wide" data-act="resume"><span class="shine"></span>再開</button>
            <button class="btn ghost wide" data-act="retry">やり直す</button>
            <button class="btn ghost wide" data-act="home">ホームへ</button>
          </div>
        </div>
      </div>

      <div class="reward" id="s-reward">
        <div class="rt" data-reward-title>おかえりなさい</div>
        <div class="rv"><span class="crystal" style="width:22px;height:22px"></span><span data-reward-v>0</span></div>
        <div class="rn" data-reward-note>離島の間も蓄積していた</div>
        <button class="btn gold" data-act="reward-ok">受け取る</button>
      </div>

      <div class="sheet-scrim" id="sheet-scrim" style="position:absolute;inset:0;background:rgba(2,3,10,.5);opacity:0;pointer-events:none;transition:opacity .3s"></div>

      <div class="sheet" id="sheet">
        <div class="grab"></div>
        <div class="sheet-head">
          <div class="sheet-title" data-sheet-title>強化</div>
          <span class="chip"><span class="crystal"></span><span class="num" data-shards>0</span></span>
        </div>
        <div class="sheet-body" data-sheet-body></div>
      </div>
    `;

    this.titleEl = this.root.querySelector('#s-title')!;
    this.hubEl = this.root.querySelector('#s-hub')!;
    this.resultEl = this.root.querySelector('#s-result')!;
    this.failEl = this.root.querySelector('#s-fail')!;
    this.pauseEl = this.root.querySelector('#s-pause')!;
    this.rewardEl = this.root.querySelector('#s-reward')!;
    this.sheetEl = this.root.querySelector('#sheet')!;
    this.scrimEl = this.root.querySelector('#sheet-scrim')!;
    this.shopBody = this.root.querySelector('[data-sheet-body]')!;
    this.achvBody = this.shopBody;
    this.setBody = this.shopBody;
    this.credBody = this.shopBody;
    this.prestBody = this.shopBody;
    this.shardChipEls = Array.from(this.root.querySelectorAll('[data-shards]'));

    // title tap
    this.titleEl.addEventListener('pointerup', () => {
      audio.unlock().then(() => audio.setMode('menu'));
      HAP.ui();
      this.showHub();
    });

    // generic actions
    this.root.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!t) return;
      const act = t.dataset.act;
      e.stopPropagation();
      switch (act) {
        case 'start': this.tap(() => this.deps.startRun(this.save.stage)); break;
        case 'next': this.tap(() => this.deps.startRun(this.save.stage)); break;
        case 'retry': this.tap(() => this.deps.restartRun()); break;
        case 'resume': this.tap(() => this.deps.resumeRun()); break;
        case 'home': case 'quit': this.tap(() => this.deps.quitRun()); break;
        case 'shop': this.tap(() => this.openSheet('shop')); break;
        case 'prestige': this.tap(() => this.openSheet('prestige')); break;
        case 'achv': this.tap(() => this.openSheet('achv')); break;
        case 'settings': this.tap(() => this.openSheet('settings')); break;
        case 'credits': this.tap(() => this.openSheet('credits')); break;
        case 'title': this.tap(() => this.showTitle()); break;
        case 'reward-ok': this.tap(() => this.hideReward()); break;
        case 'sheet-close': this.tap(() => this.closeSheet()); break;
      }
    });
    this.scrimEl.addEventListener('click', () => this.closeSheet());
  }

  private tap(fn: () => void): void {
    HAP.ui();
    audio.play('click-button-medium', { bus: 'ui', gain: 0.8 });
    fn();
  }

  // ---------- screen switching ----------
  private show(id: string | null): void {
    for (const el of this.root.querySelectorAll('.screen')) el.classList.remove('on');
    if (id) this.root.querySelector('#' + id)?.classList.add('on');
  }

  showTitle(): void {
    this.closeSheet();
    this.show('s-title');
    audio.setMode('menu');
  }

  showHub(): void {
    this.closeSheet();
    this.save = loadSave();
    this.refreshHub();
    this.show('s-hub');
    audio.setMode('menu');
    this.checkAchievements();
    this.refreshHub();
  }

  private refreshHub(): void {
    const s = this.save;
    this.setShardChips(s.shards);
    const q = (sel: string) => this.hubEl.querySelector(sel) as HTMLElement;
    q('[data-prisms]').textContent = String(s.prisms);
    q('[data-best]').textContent = String(s.best);
    q('[data-stage]').textContent = String(s.stage);
    q('[data-stage-sub]').textContent =
      s.stage > 1 ? `最深 ${s.best} · 力の継承あり` : 'ここからすべてが始まる';
    // hot dots
    const shopHot = s.upgrades.some((lv, i) => lv < B.UPGRADES[i].max && s.shards >= B.upgradeCost(i, lv));
    const prestHot = this.prestigeGain() > 0;
    const achvHot = this.hasNewAchv();
    const nav = (act: string) => this.hubEl.querySelector(`[data-act="${act}"]`) as HTMLElement;
    nav('shop').classList.toggle('hot', shopHot);
    nav('prestige').classList.toggle('hot', prestHot);
    nav('achv').classList.toggle('hot', achvHot);
    if (shopHot || prestHot || achvHot) {
      for (const act of ['shop', 'prestige', 'achv']) {
        const b = nav(act);
        if (b.classList.contains('hot') && !b.querySelector('.dot')) {
          const d = document.createElement('i');
          d.className = 'dot';
          b.appendChild(d);
        }
        if (!b.classList.contains('hot')) b.querySelector('.dot')?.remove();
      }
    } else {
      for (const act of ['shop', 'prestige', 'achv']) nav(act).querySelector('.dot')?.remove();
    }
  }

  private setShardChips(v: number): void {
    for (const el of this.shardChipEls) el.textContent = fmtBig(v);
    const r = this.rewardEl.querySelector('[data-reward-v]');
    void r;
  }

  hideAll(): void {
    this.closeSheet();
    this.show(null);
    this.rewardEl.classList.remove('on');
  }

  // ---------- results ----------
  showResult(r: ClearResult, newBest: boolean): void {
    this.save = loadSave();
    const q = this.resultEl.querySelector.bind(this.resultEl);
    const stats = q('[data-rstats]') as HTMLElement;
    const stageAfter = r.stage + 1;
    stats.innerHTML = `
      ${newBest ? '<div class="r-line hero"><span class="k">NEW RECORD</span><span class="v" style="color:#ffe9a0">深度 ' + stageAfter + '</span></div>' : ''}
      <div class="r-line hero"><span class="k">撃破した壁</span><span class="v">${fmtBig(r.dealt)}</span></div>
      <div class="r-line"><span class="k">残った力</span><span class="v" style="color:#aef4ff">${fmtBig(r.leftover)}</span></div>
      <div class="r-line"><span class="k">最高連鎖</span><span class="v" style="color:#ffb08a">×${r.chainMax}</span></div>
      <div class="r-line"><span class="k">通過ゲート</span><span class="v">${r.gates}</span></div>
      <div class="r-line hero"><span class="k">獲得残骸</span><span class="v goldtext num" data-reward-count>0</span></div>
    `;
    this.show('s-result');
    this.countUp(q('[data-reward-count]') as HTMLElement, r.shards);
    audio.setMode('menu');
    audio.play('sting-warm-short', { bus: 'ui', gain: 0.7 });
  }

  showFail(r: FailResult): void {
    this.save = loadSave();
    const stats = this.failEl.querySelector('[data-rstats]') as HTMLElement;
    stats.innerHTML = `
      <div class="r-line"><span class="k">到達深度</span><span class="v">${r.stage}</span></div>
      <div class="r-line"><span class="k">最高連鎖</span><span class="v" style="color:#ffb08a">×${r.chainMax}</span></div>
      <div class="r-line"><span class="k">通過ゲート</span><span class="v">${r.gates}</span></div>
      <div class="r-line hero"><span class="k">拾った残骸</span><span class="v goldtext num">${fmtBig(r.shards)}</span></div>
    `;
    this.show('s-fail');
    audio.setMode('menu');
  }

  showPause(): void {
    this.show('s-pause');
  }
  hidePause(): void {
    if (this.pauseEl.classList.contains('on')) this.show(null);
  }

  private countUp(el: HTMLElement, target: number): void {
    if (this.countTimer) clearInterval(this.countTimer);
    const t0 = performance.now();
    const dur = 900;
    const tick = () => {
      const k = clamp((performance.now() - t0) / dur, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmtBig(target * e);
      if (k >= 1 && this.countTimer) {
        clearInterval(this.countTimer);
        this.countTimer = null;
        el.textContent = fmtBig(target);
      }
    };
    this.countTimer = window.setInterval(tick, 30);
    tick();
  }

  // ---------- reward toast ----------
  showReward(title: string, amount: number, note: string): void {
    (this.rewardEl.querySelector('[data-reward-title]') as HTMLElement).textContent = title;
    (this.rewardEl.querySelector('[data-reward-note]') as HTMLElement).textContent = note;
    const v = this.rewardEl.querySelector('[data-reward-v]') as HTMLElement;
    this.rewardEl.classList.add('on');
    this.countUp(v, amount);
    audio.play('shimmer-long-bright', { bus: 'ui', gain: 0.75 });
    audio.play('sting-airy-short', { bus: 'ui', gain: 0.55, delay: 0.2 });
    HAP.buy();
  }
  hideReward(): void {
    this.rewardEl.classList.remove('on');
    this.tap(() => {});
  }
  get rewardOpen(): boolean {
    return this.rewardEl.classList.contains('on');
  }

  // ---------- sheets ----------
  openSheet(kind: 'shop' | 'prestige' | 'achv' | 'settings' | 'credits'): void {
    this.currentSheet = kind;
    const title = this.sheetEl.querySelector('[data-sheet-title]') as HTMLElement;
    const body = this.sheetEl.querySelector('[data-sheet-body]') as HTMLElement;
    title.textContent = { shop: '強化', prestige: '昇華', achv: '実績', settings: '設定', credits: 'クレジット' }[kind];
    this.setShardChips(this.save.shards);
    if (kind === 'shop') this.renderShop(body);
    else if (kind === 'prestige') this.renderPrestige(body);
    else if (kind === 'achv') this.renderAchv(body);
    else if (kind === 'settings') this.renderSettings(body);
    else this.renderCredits(body);
    this.sheetEl.classList.add('on');
    this.scrimEl.style.opacity = '1';
    this.scrimEl.style.pointerEvents = 'auto';
    audio.play('click-latch-firm', { bus: 'ui', gain: 0.7 });
  }

  closeSheet(): void {
    if (!this.currentSheet) return;
    this.currentSheet = null;
    this.sheetEl.classList.remove('on');
    this.scrimEl.style.opacity = '0';
    this.scrimEl.style.pointerEvents = 'none';
    this.refreshHubIfNeeded();
  }

  private refreshHubIfNeeded(): void {
    if (this.hubEl.classList.contains('on')) this.refreshHub();
  }

  // ---- shop ----
  private renderShop(body: HTMLElement): void {
    const s = this.save;
    body.innerHTML = B.UPGRADES.map((u, i) => {
      const lv = s.upgrades[i];
      const maxed = lv >= u.max;
      const cost = maxed ? 0 : B.upgradeCost(i, lv);
      const afford = !maxed && s.shards >= cost;
      const pips = Array.from({ length: u.max }, (_, k) => `<i class="${k < lv ? 'on' : ''}"></i>`).join('');
      return `
        <div class="ucard ${maxed ? 'max' : ''}" data-card="${i}">
          <div class="uicon"><svg viewBox="0 0 24 24"><path d="${u.icon}"/></svg></div>
          <div class="umid">
            <div class="uname">${u.name}</div>
            <div class="udesc">${u.desc}</div>
            <div class="upips">${pips}</div>
          </div>
          <div class="ubuy">
            ${maxed
              ? '<span class="ulevel">MAX</span><span class="ucost" style="color:#ffe9a0">完成</span>'
              : `<span class="ulevel">Lv${lv}</span>
                 <span class="ucost"><span class="crystal"></span>${fmtBig(cost)}</span>
                 <button class="btn ${afford ? 'primary' : ''} ubtn ${afford ? '' : 'off'}" data-buy="${i}">強化</button>`}
          </div>
        </div>`;
    }).join('');

    body.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.buyUpgrade(parseInt(btn.dataset.buy!, 10), body);
      });
    });
  }

  private buyUpgrade(i: number, body: HTMLElement): void {
    const s = this.save;
    const u = B.UPGRADES[i];
    const lv = s.upgrades[i];
    if (lv >= u.max) return;
    const cost = B.upgradeCost(i, lv);
    if (s.shards < cost) {
      audio.play('digital-denied', { bus: 'ui', gain: 0.7 });
      HAP.hit();
      const card = body.querySelector(`[data-card="${i}"]`);
      card?.animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(0)' }],
        { duration: 240 }
      );
      return;
    }
    s.shards -= cost;
    s.upgrades[i] = lv + 1;
    saveNow();
    HAP.buy();
    audio.play('money-register', { bus: 'ui', gain: 0.85 });
    audio.play('click-latch-firm', { bus: 'ui', gain: 0.6, delay: 0.08 });
    this.setShardChips(s.shards);
    // targeted re-render of this card with a shine sweep
    const u2 = B.UPGRADES[i];
    const lv2 = s.upgrades[i];
    const maxed = lv2 >= u2.max;
    const cost2 = maxed ? 0 : B.upgradeCost(i, lv2);
    const afford = !maxed && s.shards >= cost2;
    const pips = Array.from({ length: u2.max }, (_, k) => `<i class="${k < lv2 ? 'on' : ''}"></i>`).join('');
    const card = body.querySelector(`[data-card="${i}"]`) as HTMLElement;
    card.classList.toggle('max', maxed);
    card.innerHTML = `
      <div class="uicon"><svg viewBox="0 0 24 24"><path d="${u2.icon}"/></svg></div>
      <div class="umid">
        <div class="uname">${u2.name}</div>
        <div class="udesc">${u2.desc}</div>
        <div class="upips">${pips}</div>
      </div>
      <div class="ubuy">
        ${maxed
          ? '<span class="ulevel">MAX</span><span class="ucost" style="color:#ffe9a0">完成</span>'
          : `<span class="ulevel">Lv${lv2}</span>
             <span class="ucost"><span class="crystal"></span>${fmtBig(cost2)}</span>
             <button class="btn ${afford ? 'primary' : ''} ubtn ${afford ? '' : 'off'}" data-buy="${i}">強化</button>`}
      </div>`;
    const nb = card.querySelector<HTMLButtonElement>('[data-buy]');
    nb?.classList.add('sweep');
    nb?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.buyUpgrade(i, body);
    });
    this.checkAchievements();
    this.setShardChips(this.save.shards);
  }

  // ---- prestige ----
  private prestigeGain(): number {
    return Math.max(0, B.prismGain(this.save.best) - this.save.prisms);
  }

  private renderPrestige(body: HTMLElement): void {
    const s = this.save;
    const gain = this.prestigeGain();
    const locked = s.best < B.PRESTIGE_AT;
    body.innerHTML = `
      <div class="panel" style="padding:20px;text-align:center">
        <div style="font-weight:800;font-size:17px;letter-spacing:.2em;color:#ffe9a0">昇華</div>
        <div style="font-size:13px;color:var(--tx2);margin-top:10px;line-height:1.7">
          力を世界に還して【輝石】を刻みます。<br>
          輝石 ×1 ごとに <b style="color:#fff">全力 +15%</b> が永続します。
        </div>
        <div style="display:flex;justify-content:center;gap:26px;margin-top:16px">
          <div><div style="font-size:11px;color:var(--tx3);letter-spacing:.2em">現在</div>
            <div style="display:flex;align-items:center;gap:7px;justify-content:center;margin-top:5px">
              <span class="prism"></span><span class="num" style="font-size:26px;color:#ffe9a0">${s.prisms}</span></div></div>
          <div><div style="font-size:11px;color:var(--tx3);letter-spacing:.2em">獲得</div>
            <div style="display:flex;align-items:center;gap:7px;justify-content:center;margin-top:5px">
              <span class="prism"></span><span class="num" style="font-size:26px;color:${gain > 0 ? '#fff' : '#5f6f9c'}">+${gain}</span></div></div>
        </div>
        <div style="font-size:12px;color:var(--tx3);margin-top:14px;line-height:1.7">
          ${locked
            ? `深度 ${B.PRESTIGE_AT} に到達すると解放`
            : '失うもの: 深度・強化・残骸<br>残るもの: 輝石・実績・記録・設定'}
        </div>
      </div>
      <button class="btn ${gain > 0 && !locked ? 'gold' : 'ghost'} big wide" data-prestige-confirm ${gain <= 0 || locked ? 'disabled style=pointer-events:auto' : ''}>
        <span class="shine"></span>${locked ? '未解放' : gain > 0 ? '昇華する' : 'これ以上昇華できない'}
      </button>
    `;
    const btn = body.querySelector<HTMLButtonElement>('[data-prestige-confirm]');
    btn?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (gain <= 0 || locked) return;
      // second confirmation step
      body.innerHTML = `
        <div class="panel" style="padding:22px;text-align:center">
          <div style="font-weight:800;font-size:16px;color:#ffb3c0;letter-spacing:.14em">本当に昇華しますか?</div>
          <div style="font-size:13px;color:var(--tx2);margin-top:12px;line-height:1.8">
            深度・強化・残骸がすべてリセットされ<br>
            <b style="color:#ffe9a0">輝石 +${gain}</b> を獲得します
          </div>
        </div>
        <button class="btn gold big wide" data-do><span class="shine"></span>決定</button>
        <button class="btn ghost wide" data-cancel>やめる</button>
      `;
      audio.play('click-clip-medium', { bus: 'ui', gain: 0.8 });
      body.querySelector<HTMLButtonElement>('[data-do]')!.addEventListener('click', (e2) => {
        e2.stopPropagation();
        this.doPrestige(gain);
      });
      body.querySelector<HTMLButtonElement>('[data-cancel]')!.addEventListener('click', (e2) => {
        e2.stopPropagation();
        HAP.ui();
        this.renderPrestige(body);
      });
    });
  }

  private doPrestige(gain: number): void {
    const s = this.save;
    s.prisms += gain;
    s.shards = 0;
    s.stage = 1;
    s.upgrades = new Array(B.UPGRADES.length).fill(0);
    s.stats.prestiges += 1;
    saveNow();
    audio.play('sting-airy-long', { bus: 'ui', gain: 0.85 });
    audio.play('digital-breach', { bus: 'ui', gain: 0.7, delay: 0.15 });
    HAP.smash();
    this.closeSheet();
    this.showHub();
    const announce = document.createElement('div');
    announce.className = 'announce on';
    announce.style.cssText = 'position:absolute;top:40%;left:50%;transform:translate(-50%,-50%);z-index:50';
    announce.textContent = `昇華 +${gain}`;
    this.root.appendChild(announce);
    window.setTimeout(() => announce.remove(), 1600);
    this.checkAchievements();
  }

  // ---- achievements ----
  private hasNewAchv(): boolean {
    return B.ACHIEVEMENTS.some((a, i) => !(this.save.achv & (1 << i)) && a.test(this.save));
  }

  checkAchievements(): number[] {
    const s = this.save;
    const newly: number[] = [];
    B.ACHIEVEMENTS.forEach((a, i) => {
      if (!(s.achv & (1 << i)) && a.test(s)) {
        s.achv |= 1 << i;
        newly.push(i);
      }
    });
    if (newly.length) {
      saveNow();
      audio.play('sting-bold-short', { bus: 'ui', gain: 0.85 });
      HAP.buy();
      const a = B.ACHIEVEMENTS[newly[0]];
      const ann = document.createElement('div');
      ann.className = 'announce on';
      ann.style.cssText = 'position:absolute;top:30%;left:50%;transform:translate(-50%,-50%);z-index:50;font-size:clamp(18px,5vw,30px)';
      ann.textContent = `実績「${a.name}」解除!`;
      this.root.appendChild(ann);
      window.setTimeout(() => ann.remove(), 2000);
    }
    return newly;
  }

  private renderAchv(body: HTMLElement): void {
    const s = this.save;
    body.innerHTML = B.ACHIEVEMENTS.map((a, i) => {
      const done = !!(s.achv & (1 << i));
      return `
        <div class="arow ${done ? 'done' : ''}">
          <div class="abadge">${done ? '✓' : i + 1}</div>
          <div class="atxt">
            <div class="aname">${a.name}</div>
            <div class="anote">${a.note}</div>
          </div>
          <div class="abonus">+${Math.round(B.ACHV_BONUS * 100)}%</div>
        </div>`;
    }).join('') + `
      <div style="text-align:center;font-size:12.5px;color:var(--tx2);padding:6px 0 2px">
        達成率 ${B.achvCount(s.achv)} / ${B.ACHIEVEMENTS.length} · 全力ブースト
        <b style="color:#4dff9e">+${Math.round((B.achvMult(s.achv) - 1) * 100)}%</b>
      </div>`;
    void this.achvBody;
  }

  // ---- settings ----
  private renderSettings(body: HTMLElement): void {
    const s = this.save;
    body.innerHTML = `
      <div class="srow"><div>音楽<div class="sub">BGM 音量</div></div>
        <input class="slider" type="range" min="0" max="100" value="${Math.round(s.settings.bgm * 100)}" data-set="bgm"></div>
      <div class="srow"><div>効果音<div class="sub">SE 音量</div></div>
        <input class="slider" type="range" min="0" max="100" value="${Math.round(s.settings.se * 100)}" data-set="se"></div>
      <div class="srow"><div>振動<div class="sub">触覚フィードバック</div></div>
        <div class="toggle ${s.settings.hapt ? 'on' : ''}" data-toggle="hapt"></div></div>
      <div class="srow"><div>画質<div class="sub">${s.settings.quality ? '高解像度 + ブルーム' : '軽量モード'}</div></div>
        <div class="toggle ${s.settings.quality ? 'on' : ''}" data-toggle="quality"></div></div>
      <div class="srow" style="cursor:pointer" data-act-credits><div>クレジット<div class="sub">素材とライセンス</div></div>
        <span style="color:var(--tx3)">›</span></div>
      <div class="srow" style="cursor:pointer" data-reset><div style="color:#ff8a9a">データ消去<div class="sub">すべて初期化</div></div>
        <span style="color:var(--tx3)">›</span></div>
    `;
    body.querySelectorAll<HTMLInputElement>('.slider').forEach((el) => {
      el.addEventListener('input', () => {
        const v = el.valueAsNumber / 100;
        if (el.dataset.set === 'bgm') s.settings.bgm = v;
        else s.settings.se = v;
        audio.setVolumes(s.settings.se, s.settings.bgm);
        saveNow();
      });
      el.addEventListener('change', () => audio.play('click-tap-soft', { bus: 'ui', gain: 0.7 }));
    });
    body.querySelectorAll<HTMLElement>('.toggle').forEach((el) => {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const k = el.dataset.toggle!;
        if (k === 'hapt') s.settings.hapt = !s.settings.hapt;
        else s.settings.quality = s.settings.quality ? 0 : 1;
        el.classList.toggle('on');
        saveNow();
        this.deps.settingsChanged();
        audio.play(k === 'hapt' ? 'click-latch-firm' : 'click-toggle-on-firm', { bus: 'ui', gain: 0.75 });
        HAP.tick();
        // refresh sub label
        const sub = el.parentElement?.querySelector('.sub');
        if (sub && k === 'quality') sub.textContent = s.settings.quality ? '高解像度 + ブルーム' : '軽量モード';
      });
    });
    (body.querySelector('[data-act-credits]') as HTMLElement).addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.openSheet('credits');
    });
    (body.querySelector('[data-reset]') as HTMLElement).addEventListener('click', (ev) => {
      ev.stopPropagation();
      const row = body.querySelector('[data-reset]') as HTMLElement;
      if (row.dataset.confirm) {
        resetSave();
        audio.play('digital-power-down', { bus: 'ui', gain: 0.8 });
        window.location.reload();
        return;
      }
      row.dataset.confirm = '1';
      (row.firstElementChild as HTMLElement).innerHTML =
        '<span style="color:#ff4d6a">本当に消去する?</span><div class="sub">もう一度タップで確定</div>';
      audio.play('digital-denied', { bus: 'ui', gain: 0.7 });
    });
    void this.setBody;
  }

  // ---- credits ----
  private renderCredits(body: HTMLElement): void {
    body.innerHTML = `
      <div class="credits">
        <div class="lic">
          <h4>音楽 (タイトル)</h4>
          「Science Fiction」 — Royalty-Free Music Pack / effacestudios<br>
          License: <b>CC0 1.0</b> (Public Domain)
        </div>
        <div class="lic">
          <h4>効果音</h4>
          cc0-game-sfx — mascari4615 (CC0 1.0)<br>
          Interface Sounds / UI Audio — Kenney (CC0 1.0), mirror by Calinou
        </div>
        <div class="lic">
          <h4>パーティクル素材</h4>
          Kenney Particle Pack — Kenney (CC0 1.0), mirror by Calinou
        </div>
        <div class="lic">
          <h4>フォント</h4>
          Poppins — Indian Type Foundry (SIL OFL 1.1)<br>
          M PLUS Rounded 1c — M+ FONTS (SIL OFL 1.1)
        </div>
        <div class="lic">
          <h4>ライブラリ</h4>
          three.js — MIT License · esbuild — MIT License
        </div>
        <div class="lic">
          <h4>楽曲システム</h4>
          ゲーム内BGMはWebAudioによる実時間プロシージャル構成。<br>
          連鎖と規模に応じてレイヤーが増減します。
        </div>
        <div style="text-align:center;color:var(--tx3);font-size:12px;padding-top:4px">MASS RUSH v1.0 · Thank you for playing</div>
      </div>`;
    void this.credBody;
  }
}

function svgIco(path: string): string {
  return `<svg viewBox="0 0 24 24">${path}</svg>`;
}
