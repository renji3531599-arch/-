// ---------------------------------------------------------------
// hud — in-run overlay: power, chain, shards, rail, dash, banners
// ---------------------------------------------------------------
import { fmtBig, magTier, clamp } from '../core/util';

const POWER_GRADS = [
  'linear-gradient(180deg,#ffffff 6%,#cfeaff 40%,#63dcff 100%)', // 0 cyan
  'linear-gradient(180deg,#ffffff 6%,#cfeaff 40%,#63dcff 100%)', // 1 cyan
  'linear-gradient(180deg,#ffffff 6%,#d9ffe9 40%,#5affc0 100%)', // 2 mint
  'linear-gradient(180deg,#fffdf0 6%,#ffe9a0 45%,#ffc23e 100%)', // 3 gold
  'linear-gradient(180deg,#ffffff 6%,#ffe0b0 45%,#ff9a3d 100%)', // 4 orange
  'linear-gradient(180deg,#ffffff 6%,#ffd0c0 45%,#ff6a5c 100%)', // 5 red
  'linear-gradient(180deg,#ffffff 6%,#ffd6f0 45%,#ff4d9f 100%)', // 6 magenta
  'linear-gradient(180deg,#ffffff 6%,#ead6ff 45%,#b06bff 100%)', // 7 violet
  'linear-gradient(180deg,#ffffff 40%,#ffffff 60%,#ffffff 100%)', // 8 white-hot
];
const POWER_FILT = [
  'drop-shadow(0 3px 18px rgba(70,200,255,.45))',
  'drop-shadow(0 3px 18px rgba(70,200,255,.45))',
  'drop-shadow(0 3px 18px rgba(90,255,190,.5))',
  'drop-shadow(0 3px 20px rgba(255,190,60,.55))',
  'drop-shadow(0 3px 20px rgba(255,150,60,.55))',
  'drop-shadow(0 3px 20px rgba(255,100,90,.55))',
  'drop-shadow(0 3px 22px rgba(255,80,160,.6))',
  'drop-shadow(0 3px 22px rgba(180,110,255,.6))',
  'drop-shadow(0 3px 26px rgba(255,255,255,.75))',
];

export class HUD {
  private root = document.getElementById('hud')!;
  private powerEl!: HTMLElement;
  private chainEl!: HTMLElement;
  private chainNEl!: HTMLElement;
  private shardsEl!: HTMLElement;
  private fillEl!: HTMLElement;
  private beaconEl!: HTMLElement;
  private depthEl!: HTMLElement;
  private railEl!: HTMLElement;
  private dashEl!: HTMLElement;
  private coolEl!: HTMLElement;
  private introEl!: HTMLElement;
  private announceEl!: HTMLElement;
  private tutorEl!: HTMLElement;
  private tutorTxt!: HTMLElement;
  private lastPowerStr = '';
  private lastTier = -1;
  private onPause: () => void;
  private onDash: () => void;

  constructor(cb: { onPause: () => void; onDash: () => void }) {
    this.onPause = cb.onPause;
    this.onDash = cb.onDash;
    this.root.innerHTML = `
      <div class="hud-top">
        <button class="iconbtn" id="h-pause" aria-label="pause">
          <svg viewBox="0 0 24 24"><path d="M9 5v14M15 5v14"/></svg>
        </button>
        <div class="hud-shards"><span class="crystal"></span><span class="num" id="h-shards">0</span></div>
      </div>
      <div class="hud-power">
        <div class="power-label">POWER</div>
        <div class="power-num num" id="h-power">10</div>
        <div class="chain" id="h-chain"><span class="flame"></span><span class="num" id="h-chain-n">×0</span></div>
      </div>
      <div class="rail" id="h-rail">
        <div class="depth num" id="h-depth">DEPTH 1</div>
        <div class="line">
          <div class="fillbar" id="h-fill"></div>
          <div class="beacon" id="h-beacon"></div>
          <div class="wallmark"></div>
        </div>
      </div>
      <button class="dash" id="h-dash" aria-label="dash">
        <div class="cool" id="h-cool"></div>
        <svg viewBox="0 0 24 24"><path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z"/></svg>
      </button>
      <div class="stage-intro" id="h-intro"><div class="k"></div><div class="v num"></div></div>
      <div class="announce" id="h-announce"></div>
      <div class="tutor" id="h-tutor"><div class="finger"></div><div class="ttxt"></div></div>
    `;
    this.powerEl = this.root.querySelector('#h-power')!;
    this.chainEl = this.root.querySelector('#h-chain')!;
    this.chainNEl = this.root.querySelector('#h-chain-n')!;
    this.shardsEl = this.root.querySelector('#h-shards')!;
    this.fillEl = this.root.querySelector('#h-fill')!;
    this.beaconEl = this.root.querySelector('#h-beacon')!;
    this.depthEl = this.root.querySelector('#h-depth')!;
    this.railEl = this.root.querySelector('#h-rail')!;
    this.dashEl = this.root.querySelector('#h-dash')!;
    this.coolEl = this.root.querySelector('#h-cool')!;
    this.introEl = this.root.querySelector('#h-intro')!;
    this.announceEl = this.root.querySelector('#h-announce')!;
    this.tutorEl = this.root.querySelector('#h-tutor')!;
    this.tutorTxt = this.root.querySelector('.ttxt')!;
    this.root.querySelector('#h-pause')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onPause();
    });
    this.dashEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.onDash();
    });
  }

  setVisible(v: boolean): void {
    this.root.style.opacity = v ? '1' : '0';
    this.root.style.pointerEvents = v ? '' : 'none';
    this.root.style.transition = 'opacity .3s';
  }

  setPower(p: number, pop = true): void {
    const str = fmtBig(p);
    if (str !== this.lastPowerStr) {
      this.lastPowerStr = str;
      this.powerEl.textContent = str;
      if (pop) {
        this.powerEl.classList.remove('pop');
        void this.powerEl.offsetWidth;
        this.powerEl.classList.add('pop');
      }
    }
    const tier = magTier(p);
    if (tier !== this.lastTier) {
      this.lastTier = tier;
      this.powerEl.style.backgroundImage = POWER_GRADS[tier];
      this.powerEl.style.filter = POWER_FILT[tier];
    }
  }

  setChain(chain: number, fever: boolean): void {
    if (chain < 2) {
      this.chainEl.classList.remove('on', 'fever');
      return;
    }
    this.chainEl.classList.add('on');
    this.chainEl.classList.toggle('fever', fever);
    this.chainNEl.textContent = `×${chain}`;
  }

  setShards(v: number): void {
    this.shardsEl.textContent = fmtBig(v);
  }

  setProgress(p: number, stage: number, boss: boolean): void {
    const pc = `${clamp(p, 0, 1) * 100}%`;
    this.fillEl.style.height = pc;
    this.beaconEl.style.top = pc;
    const label = `DEPTH ${stage}${boss ? ' ·BOSS' : ''}`;
    if (this.depthEl.textContent !== label) this.depthEl.textContent = label;
    this.depthEl.style.color = boss ? '#ffd23f' : '';
  }

  railVisible(v: boolean): void {
    this.railEl.classList.toggle('on', v);
  }

  setDash(cd: number, ready: boolean, unlocked: boolean): void {
    this.dashEl.classList.toggle('on', unlocked);
    if (!unlocked) return;
    this.dashEl.classList.toggle('ready', ready);
    this.coolEl.style.setProperty('--cd', String(clamp(1 - cd / 5, 0, 1)));
  }

  stageIntro(stage: number, boss: boolean): void {
    const k = this.introEl.querySelector('.k') as HTMLElement;
    const v = this.introEl.querySelector('.v') as HTMLElement;
    k.textContent = boss ? 'BOSS STAGE' : 'DEPTH';
    v.textContent = String(stage);
    v.style.backgroundImage = boss
      ? 'linear-gradient(180deg,#fff,#ffe9a0 55%,#ff9a3d)'
      : 'linear-gradient(180deg,#fff,#8be9ff 55%,#4f7bff)';
    this.introEl.classList.remove('on');
    void this.introEl.offsetWidth;
    this.introEl.classList.add('on');
  }

  announce(text: string): void {
    this.announceEl.textContent = text;
    this.announceEl.classList.remove('on');
    void this.announceEl.offsetWidth;
    this.announceEl.classList.add('on');
  }

  showTutor(text: string): void {
    this.tutorTxt.textContent = text;
    this.tutorEl.classList.add('on');
  }
  hideTutor(): void {
    this.tutorEl.classList.remove('on');
  }
}
