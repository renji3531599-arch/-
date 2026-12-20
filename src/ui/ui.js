import { formatLog, formatLogText, formatNum, formatInt, formatMult, jpNum, formatDepthJp, formatDepthName } from '../core/format.js';
import { UPGRADES, CONSTELLATION, ACHIEVEMENTS, DEPTHS, RUN } from '../data/config.js';
import { upgradeCost, constCost, derived, crownGain, canPrestige, maxUnlockedDepth, dailyReady } from '../data/progression.js';
import { clamp, damp } from '../core/rng.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(app) {
    this.app = app;
    this.hud = null;
    this.disp = { log: -Infinity, dust: 0, mult: 1, res: -1, fever: false, prog: -1, dist: -1, shields: -1 };
    this.texCache = {};
    this.announceTimer = 0;
    this.toastTimer = 0;
    this.resultTimer = 0;
    this.sheetName = null;
    this.sheetOpen = false;
    this.sliderActive = null;
    this._punchTimer = 0;
    this._ready = false;
    this._bind();
  }

  _bind() {
    const on = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', (e) => { e.preventDefault(); fn(e); }); };
    on('btn-launch', () => this.app.launch());
    on('btn-pause', () => this.app.pause(true));
    on('btn-resume', () => this.app.pause(false));
    on('btn-retreat', () => this.app.retreat());
    on('btn-again', () => this.app.again());
    on('btn-home', () => this.app.toHome());
    on('btn-gift', () => this.app.claimGift());
    on('btn-how', () => this.showHow(true));
    on('btn-how-close', () => this.showHow(false));
    on('btn-daily', () => this.app.claimDaily());
    on('chip-dust', () => this.openSheet('upgrades'));
    on('chip-crown', () => this.openSheet('records'));
    on('sheet-close', () => this.closeSheet());
    on('sheet-scrim', () => this.closeSheet());

    document.querySelectorAll('.dock-item').forEach((b) => {
      b.addEventListener('click', () => {
        this.app.audio.ui();
        this.openSheet(b.dataset.panel);
      });
    });

    $('pause-music').addEventListener('click', () => {
      const s = this.app.save.settings;
      s.music = s.music > 0.01 ? 0 : 0.72;
      this.app.audio.setVolumes({ music: s.music });
      this.refreshPauseToggles();
      this.app.saveNow();
      this.app.audio.ui();
    });
    $('pause-sfx').addEventListener('click', () => {
      const s = this.app.save.settings;
      s.sfx = s.sfx > 0.01 ? 0 : 0.85;
      this.app.audio.setVolumes({ sfx: s.sfx });
      this.refreshPauseToggles();
      this.app.saveNow();
      this.app.audio.ui();
    });

    $('sheet-body').addEventListener('click', (e) => {
      const buy = e.target.closest('[data-buy]');
      if (buy) { this.app.buyUpgrade(buy.dataset.buy); return; }
      const con = e.target.closest('[data-const]');
      if (con) { this.app.buyConst(con.dataset.const); return; }
      const depth = e.target.closest('[data-depth]');
      if (depth) { this.app.selectDepth(Number(depth.dataset.depth)); return; }
      const act = e.target.closest('[data-act]');
      if (act) { this.app.sheetAction(act.dataset.act, act); return; }
    });

    this._bindSheetDrag();
    this._bindSliders();

    const boot = $('boot');
    boot.addEventListener('pointerdown', (e) => {
      if (!this._ready) return;
      e.preventDefault();
      this.app.begin();
    });

    // sheet scrim
    $('sheet-scrim').addEventListener('pointerdown', () => this.closeSheet());

    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.sheetOpen) this.closeSheet();
        else if (!$('how').classList.contains('is-hidden')) this.showHow(false);
      }
    });
  }

  _bindSheetDrag() {
    const sheet = $('sheet');
    const grip = $('sheet-grip');
    let y0 = 0, dy = 0, dragging = false;
    grip.addEventListener('pointerdown', (e) => {
      dragging = true; y0 = e.clientY; dy = 0;
      sheet.classList.add('is-dragging');
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dy = Math.max(0, e.clientY - y0);
      sheet.style.transform = `translateY(${dy}px)`;
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      sheet.classList.remove('is-dragging');
      sheet.style.transform = '';
      if (dy > 90) this.closeSheet();
    };
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }

  _bindSliders() {
    const track = (el, kind) => {
      const set = (e) => {
        const r = el.getBoundingClientRect();
        const v = clamp((e.clientX - r.left) / r.width, 0, 1);
        this.app.setVolume(kind, v);
        this._paintSlider(el, v);
      };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        this.sliderActive = { el, kind };
        set(e);
      });
      el.addEventListener('pointermove', (e) => {
        if (!this.sliderActive || this.sliderActive.el !== el) return;
        set(e);
      });
      el.addEventListener('pointerup', () => { this.sliderActive = null; });
      el.addEventListener('pointercancel', () => { this.sliderActive = null; });
    };
    document.querySelectorAll('[data-slider]').forEach((el) => track(el, el.dataset.slider));
  }

  _paintSlider(el, v) {
    if (!el) return;
    const fill = el.querySelector('i');
    const knob = el.querySelector('b');
    if (fill) fill.style.width = `${v * 100}%`;
    if (knob) knob.style.left = `${v * 100}%`;
  }

  showBoot() {
    $('boot').classList.remove('boot-out');
    $('home').classList.add('is-hidden');
    $('hud').classList.add('is-hidden');
    $('boot-hint').textContent = '共鳴を待つ';
    $('boot-hint').classList.remove('is-ready', 'is-tap');
  }

  bootReady() {
    this._ready = true;
    const h = $('boot-hint');
    h.textContent = '触れて、目醒める';
    h.classList.add('is-ready', 'is-tap');
  }

  enterHome() {
    const boot = $('boot');
    boot.classList.add('boot-out');
    const home = $('home');
    home.classList.remove('is-hidden', 'is-leaving');
    $('hud').classList.add('is-hidden');
    $('results').classList.add('is-hidden');
    $('ui').classList.remove('is-dim');
    this.refreshHome();
  }

  enterRun() {
    const home = $('home');
    home.classList.add('is-leaving');
    setTimeout(() => home.classList.add('is-hidden'), 720);
    const hud = $('hud');
    hud.classList.remove('is-hidden');
    hud.classList.add('is-enter');
    requestAnimationFrame(() => requestAnimationFrame(() => hud.classList.remove('is-enter')));
    $('results').classList.add('is-hidden');
    $('pause').classList.add('is-hidden');
    $('announce').classList.remove('is-on');
    $('fever-frame').classList.remove('is-on');
    $('reso-note').textContent = '共鳴を集めよ';
    this.disp.log = -Infinity;
    this.hud = null;
    this.disp.res = -1;
    this.disp.prog = -1;
    this.disp.dist = -1;
    this.disp.dust = -1;
    this.disp.shields = -1;
    this.disp.fever = false;
    $('hud-hint').classList.remove('is-off');
    $('hud-hint').textContent = '指を滑らせて星霊を導く';
    this.refreshHome();
  }

  syncRun(hud) {
    if (!hud) return;
    this.hud = hud;
    this._target = hud;
  }

  tick(dt) {
    const h = this.hud;
    if (!h) return;
    const d = this.disp;
    if (d.log === -Infinity) d.log = h.crowdLog;
    const target = h.crowdLog;
    const diff = target - d.log;
    const rate = Math.abs(diff) > 0.6 ? 12 : 6.5;
    d.log = damp(d.log, target, rate, dt);
    if (Math.abs(target - d.log) < 0.0005) d.log = target;

    const f = formatLog(d.log, { digits: 3 });
    this._setNum('hud-crowd', f.num);
    this._setText('hud-unit', f.exp || f.unit);

    const mult = h.mult;
    if (Math.abs(mult - d.mult) > 0.001) {
      d.mult = mult;
      const m = `×${formatMult(mult)}`;
      this._setText('hud-mult-num', m);
    }
    const note = h.fever ? `星狂 ${Math.max(0, h.feverTime).toFixed(1)}s` : h.resonance >= h.resonanceNeed - 1 ? '共鳴間近' : '星門';
    this._setText('hud-mult-note', note);
    $('hud-mult').classList.toggle('is-hot', h.fever || h.resonance >= h.resonanceNeed - 1);

    if (h.resonance !== d.res) {
      d.res = h.resonance;
      const pips = $('reso-pips').children;
      for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < h.resonance);
      $('reso-pips').classList.toggle('is-full', h.resonance >= h.resonanceNeed);
      $('reso-note').textContent = h.fever ? '星狂、加護は倍加' : h.resonance >= h.resonanceNeed ? '星脈、満ちた' : `共鳴 ${h.resonance} / ${h.resonanceNeed}`;
    }
    if (h.fever !== d.fever) {
      d.fever = h.fever;
      $('fever-frame').classList.toggle('is-on', h.fever);
      $('app').classList.toggle('is-fever', h.fever);
    }

    const prog = Math.round(h.progress * 1000) / 10;
    if (prog !== d.prog) {
      d.prog = prog;
      $('hp-fill').style.width = `${prog}%`;
      $('hp-mark').style.left = `${prog}%`;
    }
    if (h.distance !== d.dist) {
      d.dist = h.distance;
      this._setText('hp-dist', formatInt(h.distance));
    }
    if (h.runDust !== d.dust) {
      d.dust = h.runDust;
      this._setText('hud-dust', formatNum(h.runDust));
    }
    if (h.shields !== d.shields) {
      d.shields = h.shields;
      const el = $('hud-stardust');
      if (el) el.title = `星環 ${h.shields}`;
    }
    if (h.hint) $('hud-hint').classList.remove('is-off');
    else $('hud-hint').classList.add('is-off');
  }

  _setNum(id, text) { this._setText(id, text); }
  _setText(id, text) {
    const el = $(id);
    if (el && el.textContent !== text) el.textContent = text;
  }

  punchNumber() {
    const el = document.querySelector('.crowd-value');
    if (!el) return;
    el.classList.remove('is-punch');
    void el.offsetWidth;
    el.classList.add('is-punch');
  }

  onGate(op, hud, side) {
    this.punchNumber();
    this.app.hudPulse(op);
  }

  floatGain(text, kind) {
    const el = $('float-gain');
    el.textContent = text;
    el.className = 'float-gain';
    if (kind === 'curse') el.style.color = '#ff8fa1';
    else if (kind === 'shield') el.style.color = '#9dffe4';
    else if (kind === 'star') el.style.color = '#e6efff';
    else el.style.color = '';
    void el.offsetWidth;
    el.classList.add('is-pop');
  }

  warn(text) {
    this.app.audio && this.app.audio.tick();
    this.toast(text, true);
  }

  miss(hud) {
    const el = document.querySelector('.crowd-block');
    if (el) {
      el.classList.remove('is-missed');
      void el.offsetWidth;
      el.classList.add('is-missed');
    }
    $('hud-mult-note').textContent = '空振り';
    this.floatGain('空振り', 'curse');
  }

  announce(kicker, text, big) {
    const a = $('announce');
    $('announce-kicker').textContent = kicker;
    $('announce-text').textContent = text;
    $('announce-text').classList.toggle('is-big', !!big);
    a.classList.remove('is-on');
    void a.offsetWidth;
    a.classList.add('is-on');
    clearTimeout(this.announceTimer);
    this.announceTimer = setTimeout(() => a.classList.remove('is-on'), 1900);
  }

  fever(on) {
    $('fever-frame').classList.toggle('is-on', on);
    $('app').classList.toggle('is-fever', on);
  }

  finale() {
    this.announce('天頂門、開く', '天頂', true);
    setTimeout(() => $('hud').classList.add('is-hidden'), 900);
  }

  collapse() {
    this.announce('群衆、尽く', '散華', true);
    setTimeout(() => $('hud').classList.add('is-hidden'), 700);
  }

  toast(text, danger = false) {
    const t = $('toast');
    t.textContent = text;
    t.style.borderColor = danger ? 'rgba(255,111,136,.4)' : '';
    t.style.color = danger ? '#ffb3bf' : '';
    t.classList.add('is-on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('is-on'), 2200);
  }

  showPause(on) {
    const el = $('pause');
    if (on) {
      el.classList.remove('is-hidden');
      el.classList.remove('is-enter');
      requestAnimationFrame(() => el.classList.remove('is-enter'));
      this.refreshPauseToggles();
    } else {
      el.classList.add('is-hidden');
    }
  }

  refreshPauseToggles() {
    const s = this.app.save.settings;
    $('pause-music').classList.toggle('is-on', s.music > 0.01);
    $('pause-sfx').classList.toggle('is-on', s.sfx > 0.01);
  }

  refreshHome() {
    const save = this.app.save;
    this._setText('home-dust', formatNum(save.stardust));
    this._setText('home-crown', formatInt(save.crowns));
    const best = save.stats.bestLog;
    this._setText('home-best', best > 0 ? formatLogText(best) : '—');
    const depth = DEPTHS.find((d) => d.id === save.currentDepth) || DEPTHS[0];
    this._setText('home-depth-num', formatDepthJp(depth.id));
    this._setText('home-depth-name', depth.name);
    this._setText('home-depth-num', formatDepthJp(depth.id));
    $('daily-dot').classList.toggle('is-off', !dailyReady(save));
    if (this.sheetOpen) this.renderSheet(this.sheetName);
  }

  showResults(result, info) {
    const r = $('results');
    const kicker = result.reason === 'zenith' ? '天頂帰還' : result.reason === 'collapse' ? '星霊散華' : '巡行撤退';
    const title = result.reason === 'zenith' ? '帰還' : result.reason === 'collapse' ? '散華' : '撤退';
    const sub = result.reason === 'zenith'
      ? '天頂門を抜け、星霊は星屑となって還った。'
      : result.reason === 'collapse'
        ? '群衆は尽きた。されど星屑は残る。'
        : '巡行を止め、星霊を還した。';
    this._setText('result-kicker', kicker);
    this._setText('result-title', title);
    this._setText('result-sub', sub);
    this._setText('grade', result.grade);
    const f = formatLog(result.peakLog);
    this._setText('result-peak', f.num);
    this._setText('result-peak-unit', f.exp || f.unit);
    this._setText('result-dist', formatInt(result.distance));
    this._setText('result-depth', (DEPTHS[result.depthId - 1] || DEPTHS[0]).name);
    this._setText('result-gates', String(result.gates));
    this._setText('result-fever', String(result.fever));
    this._setText('result-crown', String(info.crownGain || 0));
    $('row-crown').style.display = info.crownGain ? 'flex' : 'none';
    const crest = $('result-crest');
    crest.style.opacity = result.grade === 'D' ? '.55' : '1';

    $('unlock-card').classList.toggle('is-hidden', !info.unlock);
    if (info.unlock) this._setText('unlock-name', info.unlock.name);

    $('results').classList.remove('is-hidden');
    $('results').classList.add('is-enter');
    requestAnimationFrame(() => requestAnimationFrame(() => $('results').classList.remove('is-enter')));
    $('hud').classList.add('is-hidden');

    // count up reward
    clearInterval(this.resultTimer);
    const target = Math.max(0, Math.round(info.reward));
    let shown = 0;
    const started = performance.now();
    const dur = 1200;
    const step = () => {
      const p = Math.min(1, (performance.now() - started) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      shown = Math.round(target * e);
      this._setText('result-dust', formatNum(shown));
      if (p < 1) this.resultTimer = requestAnimationFrame(step);
      else this._setText('result-dust', formatNum(target));
    };
    this._setText('result-dust', '0');
    this.resultTimer = requestAnimationFrame(step);
  }

  hideResults() {
    $('results').classList.add('is-hidden');
    $('hud').classList.add('is-hidden');
  }

  showGift(data, onClaim) {
    this._giftClaim = onClaim;
    this._setText('gift-kicker', data.kicker || '星の余滴');
    this._setText('gift-title', data.title || '巡行の余韻');
    this._setText('gift-sub', data.sub || '');
    this._setText('gift-amount', formatNum(data.amount || 0));
    const g = $('gift');
    g.classList.remove('is-hidden');
    this._bindGiftOnce();
  }
  _bindGiftOnce() {
    const btn = $('btn-gift');
    if (btn._bound) return;
    btn._bound = true;
    btn.addEventListener('click', () => {
      $('gift').classList.add('is-hidden');
      this.app.audio.upgrade();
      if (this._giftClaim) { const f = this._giftClaim; this._giftClaim = null; f(); }
    });
  }
  hideGift() { $('gift').classList.add('is-hidden'); }

  showHow(on) {
    const el = $('how');
    if (on) { el.classList.remove('is-hidden'); el.classList.remove('is-enter'); requestAnimationFrame(() => el.classList.remove('is-enter')); }
    else el.classList.add('is-hidden');
  }

  openSheet(name) {
    this.sheetName = name;
    this.sheetOpen = true;
    this.renderSheet(name);
    const sheet = $('sheet');
    const scrim = $('sheet-scrim');
    scrim.classList.remove('is-hidden');
    sheet.classList.remove('is-hidden');
    sheet.classList.remove('is-open');
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('is-open')));
    document.querySelectorAll('.dock-item').forEach((b) => b.classList.toggle('is-active', b.dataset.panel === name));
  }

  closeSheet() {
    if (!this.sheetOpen) return;
    this.sheetOpen = false;
    const sheet = $('sheet');
    sheet.classList.remove('is-open');
    $('sheet-scrim').classList.add('is-hidden');
    setTimeout(() => { if (!this.sheetOpen) sheet.classList.add('is-hidden'); }, 560);
    document.querySelectorAll('.dock-item').forEach((b) => b.classList.remove('is-active'));
  }

  renderSheet(name) {
    const save = this.app.save;
    const body = $('sheet-body');
    if (name === 'upgrades') {
      $('sheet-kicker').textContent = 'SANCTUM';
      $('sheet-title').textContent = '星の器';
      body.innerHTML = this.upgradeMarkup(save);
      setTimeout(() => this._bindSliders(), 0);
      return;
    }
    if (name === 'domains') {
      $('sheet-kicker').textContent = 'STAR CHART';
      $('sheet-title').textContent = '星図';
      body.innerHTML = this.domainMarkup(save);
      setTimeout(() => this._bindSliders(), 0);
      return;
    }
    if (name === 'records') {
      $('sheet-kicker').textContent = 'RECORDS';
      $('sheet-title').textContent = '星勲';
      body.innerHTML = this.recordMarkup(save);
      setTimeout(() => this._bindSliders(), 0);
      return;
    }
    if (name === 'settings') {
      $('sheet-kicker').textContent = 'SETTINGS';
      $('sheet-title').textContent = '設定';
      body.innerHTML = this.settingsMarkup(save);
      setTimeout(() => this._bindSliders(), 0);
    }
  }

  upgradeMarkup(save) {
    const d = derived(save);
    let html = `<div class="up-list">`;
    for (const u of UPGRADES) {
      const lv = save.upgrades[u.id] || 0;
      const maxed = lv >= u.max;
      const cost = maxed ? 0 : upgradeCost(u, lv);
      const can = !maxed && save.stardust >= cost;
      html += `<div class="up-card ${can ? 'is-affordable' : ''}">
        <div class="up-icon">${u.icon}</div>
        <div class="up-main">
          <div class="up-name"><b>${u.name}</b><span>Lv ${lv} / ${u.max}</span></div>
          <p class="up-desc">${u.desc}</p>
          <div class="up-pips">${Array.from({ length: 10 }, (_, i) => `<i class="${i < Math.round((lv / u.max) * 10) ? 'on' : ''}"></i>`).join('')}</div>
        </div>
        <button class="up-buy ${maxed ? 'is-max' : ''} ${!can && !maxed ? 'is-locked' : ''}" data-buy="${u.id}" aria-label="${u.name}を強化">
          ${maxed ? '<b>極</b><span>MAX</span>' : `<b><i class="ic-dust"></i>${formatNum(cost)}</b><span>強化</span>`}
        </button>
      </div>`;
    }
    html += `</div>`;
    html += `<div class="up-sec">加護の総覧</div>
      <div class="stat-grid">
        <div class="stat-box"><span>星門の加護</span><b>+${Math.round((d.gateBonus - 1) * 100)}%</b></div>
        <div class="stat-box"><span>星屑倍率</span><b>×${d.dustMult.toFixed(2)}</b></div>
        <div class="stat-box"><span>開始群衆</span><b>${formatLogText(d.startLog)}</b></div>
        <div class="stat-box"><span>開始星環</span><b class="jp">${d.shields} 個</b></div>
      </div>
      <p class="up-note">星屑は巡行の帰還、星勲、星巡りの贈りで得られます。</p>`;
    return html;
  }

  domainMarkup(save) {
    const unlocked = maxUnlockedDepth(save);
    let html = `<div class="domain-list">`;
    for (const d of DEPTHS) {
      const lock = d.id > unlocked;
      const cur = save.currentDepth === d.id;
      const need = d.unlockLog > 0 ? `${formatLogText(d.unlockLog)} の群衆` : '最初から開放';
      html += `<div class="domain ${cur ? 'is-current' : ''} ${lock ? 'is-locked' : ''}" style="--d1:${d.tint};--d2:${d.nebula[0]}" data-depth="${d.id}">
        <div class="domain-orb"></div>
        <div class="domain-main">
          <div class="domain-name"><b>${d.name}</b><span>${d.en}</span></div>
          <p class="domain-desc">${d.desc}</p>
          <div class="domain-meta"><span>報酬 <b>×${d.reward}</b></span><span>深淵 <b>×${d.curse}</b></span><span>速度 <b>×${d.speed}</b></span></div>
        </div>
        <div class="domain-state">${lock ? '封' : cur ? '✓' : '—'}</div>
        ${lock ? `<span class="domain-lock">${need}</span>` : ''}
      </div>`;
    }
    html += `</div><p class="domain-note">深い星域ほど、星門の加護と星屑の報酬が大きくなり、深淵も強くなります。星域は<b>最高群衆</b>、または星冠の「深淵の鍵」で開放されます。</p>`;
    return html;
  }

  recordMarkup(save) {
    const s = save.stats;
    const gain = crownGain(save);
    const can = canPrestige(save);
    const done = ACHIEVEMENTS.filter((a) => save.achievements[a.id]).length;
    let html = `<div class="stat-grid">
      <div class="stat-box"><span>巡行回数</span><b>${formatInt(s.runs)}</b></div>
      <div class="stat-box"><span>最高群衆</span><b>${s.bestLog > 0 ? formatLogText(s.bestLog) : '—'}</b></div>
      <div class="stat-box"><span>最深星域</span><b class="jp">${DEPTHS[Math.max(0, s.bestDepth - 1)].name}</b></div>
      <div class="stat-box"><span>累計星屑</span><b>${formatNum(s.totalDust)}</b></div>
      <div class="stat-box"><span>最多星狂</span><b>${formatInt(s.maxFever)}</b></div>
      <div class="stat-box"><span>星勲</span><b>${done} / ${ACHIEVEMENTS.length}</b></div>
    </div>
    <div class="up-sec">星勲</div>
    <div class="ach-grid">${ACHIEVEMENTS.map((a) => {
      const isDone = !!save.achievements[a.id];
      return `<div class="ach ${isDone ? 'is-done' : ''}"><div class="ach-icon">${a.icon}</div><div class="ach-main"><b>${a.name}</b><span>${isDone ? '達成' : a.desc}</span></div></div>`;
    }).join('')}</div>
    <div class="up-sec">輪廻</div>
    <div class="pres-card ${can ? '' : 'is-locked'}">
      <div class="pres-head"><div><p class="pres-kicker">REBIRTH</p><div class="pres-title">輪廻</div></div><div class="pres-reward" style="border:0;padding:0"><b><i class="ic-crown"></i>${gain}</b></div></div>
      <p class="pres-desc">星門の器をすべて手放し、星冠を得ます。星冠は失われない星座の力。<br>必要条件：群衆 ${formatLogText(17)} 到達</p>
      <div class="pres-reward"><span>得られる星冠</span><b><i class="ic-crown"></i>${gain}</b></div>
      <button class="btn-ghost interactive" data-act="prestige" style="margin-top:12px;${can ? '' : 'opacity:.4;pointer-events:none'}">${can ? '輪廻する' : '条件を満たしていない'}</button>
    </div>
    <div class="up-sec">星座</div>
    <div class="const-grid">${CONSTELLATION.map((c) => {
      const lv = save.constellation[c.id] || 0;
      const cost = constCost(c, lv);
      const maxed = lv >= c.max;
      const afford = save.crowns >= cost && !maxed;
      return `<div class="const ${lv > 0 ? 'is-on' : ''}"><div class="const-icon">${c.icon}</div><div class="const-main"><b>${c.name}</b><span>${c.desc} ・ ${lv}/${c.max}</span></div><button class="const-buy ${afford ? '' : 'is-locked'}" data-const="${c.id}" ${maxed ? 'disabled' : ''}>${maxed ? '極' : `<i class="ic-crown"></i>${cost}`}</button></div>`;
    }).join('')}</div>
    <p class="up-note">星冠は輪廻でのみ得られ、輪廻しても失われません。</p>`;
    return html;
  }

  settingsMarkup(save) {
    const s = save.settings;
    const quality = s.quality === 'low' ? '軽量' : s.quality === 'high' ? '高画質' : '自動';
    const installable = !!this.app.installEvent;
    return `<div class="set-group">
      <div class="set-row"><div class="set-label"><b>音楽</b><span>環境音と生成される星の旋律</span></div><div class="slider" data-slider="music"><i style="width:${s.music * 100}%"></i><b style="left:${s.music * 100}%"></b></div></div>
      <div class="set-row"><div class="set-label"><b>音響</b><span>星門、星屑、星狂の効果音</span></div><div class="slider" data-slider="sfx"><i style="width:${s.sfx * 100}%"></i><b style="left:${s.sfx * 100}%"></b></div></div>
      <div class="set-row"><div class="set-label"><b>触覚</b><span>端末の振動で星門の手応え</span></div><button class="switch ${s.haptics ? 'is-on' : ''}" data-act="haptics"><i></i></button></div>
      <div class="set-row"><div class="set-label"><b>画面の揺れ</b><span>星門通過時のカメラ演出</span></div><button class="switch ${s.shake ? 'is-on' : ''}" data-act="shake"><i></i></button></div>
      <div class="set-row"><div class="set-label"><b>動きを抑える</b><span>点滅や揺れを控えめに</span></div><button class="switch ${s.reduceMotion ? 'is-on' : ''}" data-act="reduce"><i></i></button></div>
      <div class="set-row"><div class="set-label"><b>描画品質</b><span>端末に合わせて自動調整</span></div><button class="btn-text" style="width:auto;padding:0 16px;margin:0;height:36px" data-act="quality">${quality}</button></div>
      ${installable ? `<div class="set-row"><div class="set-label"><b>ホーム画面に追加</b><span>アプリとして全画面で起動</span></div><button class="btn-text" style="width:auto;padding:0 16px;margin:0;height:36px" data-act="install">追加</button></div>` : ''}
    </div>
    <div class="set-group">
      <div class="set-row"><div class="set-label"><b>星霊の導き方</b><span>操作と巡行の手引き</span></div><button class="btn-text" style="width:auto;padding:0 16px;margin:0;height:36px" data-act="how">開く</button></div>
      <div class="set-row"><div class="set-label"><b>星屑の初期化</b><span>すべての巡行記録が消えます</span></div><button class="btn-text danger" style="width:auto;padding:0 16px;margin:0;height:36px" data-act="reset">初期化</button></div>
    </div>
    <div class="credit-line">
      <b>星列 SEIRETSU</b><br>ASTRAL PROCESSION<br><br>
      音楽: Kevin MacLeod「Ancient Rite」 (FreePD / CC0 1.0)<br>
      効果音: 独自合成 (Web Audio)<br>
      書体: Cormorant Garamond, Sora, Shippori Mincho, Zen Kaku Gothic New (SIL OFL 1.1)<br>
      描画: three.js (MIT)<br>
      <span style="opacity:.6">© 2026 SEIRETSU STUDIO</span>
    </div>`;
  }

  sheetAction(action, el) {
    const app = this.app;
    const save = app.save;
    if (action === 'haptics') {
      save.settings.haptics = !save.settings.haptics;
      app.applySettings();
      el.classList.toggle('is-on', save.settings.haptics);
      app.audio.ui();
    } else if (action === 'shake') {
      save.settings.shake = !save.settings.shake;
      app.applySettings();
      el.classList.toggle('is-on', save.settings.shake);
      app.audio.ui();
    } else if (action === 'reduce') {
      save.settings.reduceMotion = !save.settings.reduceMotion;
      app.applySettings();
      el.classList.toggle('is-on', save.settings.reduceMotion);
      app.audio.ui();
    } else if (action === 'quality') {
      const q = save.settings.quality;
      save.settings.quality = q === 'auto' ? 'high' : q === 'high' ? 'low' : 'auto';
      app.applySettings();
      el.textContent = save.settings.quality === 'low' ? '軽量' : save.settings.quality === 'high' ? '高画質' : '自動';
      app.audio.ui();
    } else if (action === 'install') {
      app.install();
    } else if (action === 'how') {
      this.showHow(true);
    } else if (action === 'reset') {
      if (el.dataset.confirm === '1') {
        app.resetAll();
      } else {
        el.dataset.confirm = '1';
        el.textContent = '本当に初期化';
        app.audio.tick();
        setTimeout(() => { if (el) { el.dataset.confirm = ''; el.textContent = '初期化'; } }, 4000);
      }
    } else if (action === 'prestige') {
      if (el.dataset.confirm === '1') {
        app.prestige();
      } else {
        el.dataset.confirm = '1';
        el.textContent = '星冠を得て輪廻する';
        app.audio.tick();
        setTimeout(() => { if (el && el.isConnected) { el.dataset.confirm = ''; el.textContent = '輪廻する'; } }, 4500);
      }
    }
  }

  applySettingsToUI() {
    const s = this.app.save.settings;
    const music = document.querySelector('[data-slider="music"]');
    const sfx = document.querySelector('[data-slider="sfx"]');
    if (music) this._paintSlider(music, s.music);
    if (sfx) this._paintSlider(sfx, s.sfx);
    document.querySelectorAll('[data-act="haptics"]').forEach((e) => e.classList.toggle('is-on', s.haptics));
    document.querySelectorAll('[data-act="shake"]').forEach((e) => e.classList.toggle('is-on', s.shake));
    document.querySelectorAll('[data-act="reduce"]').forEach((e) => e.classList.toggle('is-on', s.reduceMotion));
  }
}
