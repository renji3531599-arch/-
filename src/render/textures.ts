// ---------------------------------------------------------------
// textures — everything drawn procedurally onto canvases
// ---------------------------------------------------------------
import * as THREE from 'three';

function cv(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  return [c, g];
}
function finish(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export const COL = {
  cy: '#41f5ff',
  mg: '#ff45a8',
  gd: '#ffd23f',
  vi: '#8b5cff',
  gn: '#4dff9e',
  rd: '#ff4d6a',
  wh: '#ffffff',
};

/** gate panel face: big value + soft glow border */
export function gateSymbol(main: string, positive: boolean, elite = false): THREE.CanvasTexture {
  const [c, g] = cv(384, 256);
  const col = positive ? (elite ? COL.gd : COL.cy) : COL.rd;
  g.clearRect(0, 0, 384, 256);
  // panel body
  const r = 34;
  g.beginPath();
  g.roundRect(10, 10, 364, 236, r);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, positive ? 'rgba(20,44,80,.86)' : 'rgba(70,16,34,.86)');
  grad.addColorStop(1, positive ? 'rgba(8,16,40,.92)' : 'rgba(30,6,20,.92)');
  g.fillStyle = grad;
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = col;
  g.shadowColor = col;
  g.shadowBlur = 13;
  g.stroke();
  g.shadowBlur = 0;
  // inner highlight
  g.beginPath();
  g.roundRect(24, 24, 336, 100, 20);
  const hg = g.createLinearGradient(0, 24, 0, 124);
  hg.addColorStop(0, 'rgba(255,255,255,.14)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hg;
  g.fill();
  // value
  g.font = '800 96px MRNum, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = col;
  g.shadowBlur = 18;
  g.fillStyle = '#fff';
  g.fillText(main, 192, 118);
  g.shadowBlur = 0;
  // sub label
  g.font = '700 30px MRJp, sans-serif';
  g.fillStyle = positive ? 'rgba(190,240,255,.95)' : 'rgba(255,190,205,.95)';
  g.fillText(positive ? 'この先へ' : '避けろ', 192, 205);
  return finish(c);
}

/** refreshable big number panel (wall HP) */
export class NumberPanel {
  readonly tex: THREE.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private c: HTMLCanvasElement;
  private last = '';
  constructor(private w = 512, private h = 256) {
    [this.c, this.g] = cv(w, h);
    this.tex = finish(this.c);
  }
  draw(text: string, color: string, sub = ''): void {
    const key = text + '|' + color + '|' + sub;
    if (key === this.last) return;
    this.last = key;
    const g = this.g;
    g.clearRect(0, 0, this.w, this.h);
    g.font = '800 96px MRNum, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = color;
    g.shadowBlur = 40;
    g.fillStyle = '#fff';
    g.fillText(text, this.w / 2, this.h / 2 - (sub ? 18 : 0));
    g.shadowBlur = 0;
    if (sub) {
      g.font = '700 34px MRJp, sans-serif';
      g.fillStyle = color;
      g.fillText(sub, this.w / 2, this.h / 2 + 74);
    }
    this.tex.needsUpdate = true;
  }
}

/** hazard warning stripes */
export function stripes(): THREE.CanvasTexture {
  const [c, g] = cv(128, 128);
  g.fillStyle = '#1a0d14';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = COL.rd;
  g.lineWidth = 22;
  for (let i = -128; i < 256; i += 44) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 128, 128);
    g.stroke();
  }
  g.globalAlpha = 0.25;
  g.fillStyle = '#000';
  for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 128, 2);
  const t = finish(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** the road surface: dark deck + glowing edges + scrolling chevrons */
export function roadSurface(): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const W = 256, H = 1024;
  const [c, g] = cv(W, H);
  // deck
  const bg = g.createLinearGradient(0, 0, W, 0);
  bg.addColorStop(0, '#0c1330');
  bg.addColorStop(0.5, '#0a0f26');
  bg.addColorStop(1, '#0c1330');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // speckle noise
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${140 + Math.random() * 60},${170 + Math.random() * 60},255,${Math.random() * 0.06})`;
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  // lane guides
  g.fillStyle = 'rgba(120,160,255,.10)';
  g.fillRect(W * 0.5 - 1, 0, 2, H);
  g.fillStyle = 'rgba(120,160,255,.05)';
  g.fillRect(W * 0.25 - 1, 0, 2, H);
  g.fillRect(W * 0.75 - 1, 0, 2, H);

  // emissive layer (edges + chevrons only)
  const [ce, ge] = cv(W, H);
  ge.clearRect(0, 0, W, H);
  // bright edges
  const edge = (x: number) => {
    const lg = ge.createLinearGradient(x - 14, 0, x + 14, 0);
    lg.addColorStop(0, 'rgba(65,245,255,0)');
    lg.addColorStop(0.5, 'rgba(65,245,255,1)');
    lg.addColorStop(1, 'rgba(65,245,255,0)');
    ge.fillStyle = lg;
    ge.fillRect(x - 14, 0, 28, H);
  };
  edge(10);
  edge(W - 10);
  // chevrons pointing forward (up the texture)
  ge.strokeStyle = 'rgba(120,220,255,.5)';
  ge.lineWidth = 10;
  ge.lineCap = 'round';
  for (let y = 40; y < H; y += 150) {
    ge.beginPath();
    ge.moveTo(W * 0.5 - 34, y + 34);
    ge.lineTo(W * 0.5, y);
    ge.lineTo(W * 0.5 + 34, y + 34);
    ge.stroke();
  }
  // faint cross glow bands
  ge.fillStyle = 'rgba(90,150,255,.10)';
  for (let y = 0; y < H; y += 256) ge.fillRect(0, y, W, 6);

  const map = finish(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const emissive = finish(ce);
  emissive.wrapS = emissive.wrapT = THREE.RepeatWrapping;
  return { map, emissive };
}

/** soft radial dot for particles / glows */
export function softDot(hardness = 0.18): THREE.CanvasTexture {
  const [c, g] = cv(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(hardness, 'rgba(255,255,255,.85)');
  grad.addColorStop(0.5, 'rgba(255,255,255,.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return finish(c, false);
}

/** four-point sparkle */
export function sparkle(): THREE.CanvasTexture {
  const [c, g] = cv(128, 128);
  g.translate(64, 64);
  const arm = (rot: number, len: number, w: number) => {
    g.save();
    g.rotate(rot);
    const grad = g.createLinearGradient(0, -len, 0, len);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, -len);
    g.quadraticCurveTo(w, 0, 0, len);
    g.quadraticCurveTo(-w, 0, 0, -len);
    g.fill();
    g.restore();
  };
  arm(0, 62, 7);
  arm(Math.PI / 2, 46, 6);
  arm(Math.PI / 4, 30, 4);
  arm(-Math.PI / 4, 30, 4);
  return finish(c, false);
}

/** crystal shard pickup face */
export function crystalFace(): THREE.CanvasTexture {
  const [c, g] = cv(128, 128);
  g.translate(64, 64);
  g.beginPath();
  g.moveTo(0, -54);
  g.lineTo(34, -14);
  g.lineTo(24, 46);
  g.lineTo(-24, 46);
  g.lineTo(-34, -14);
  g.closePath();
  const grad = g.createLinearGradient(0, -54, 0, 46);
  grad.addColorStop(0, '#e8ffff');
  grad.addColorStop(0.4, '#7df3ff');
  grad.addColorStop(1, '#2f7dff');
  g.fillStyle = grad;
  g.shadowColor = '#41f5ff';
  g.shadowBlur = 18;
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = 'rgba(255,255,255,.9)';
  g.lineWidth = 3;
  g.stroke();
  g.beginPath();
  g.moveTo(0, -54);
  g.lineTo(-8, 10);
  g.lineTo(24, 46);
  g.moveTo(-8, 10);
  g.lineTo(-34, -14);
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.stroke();
  return finish(c, false);
}

/** vertical light beam used along track edges */
export function beamTex(): THREE.CanvasTexture {
  const [c, g] = cv(64, 256);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(65,245,255,0)');
  grad.addColorStop(0.5, 'rgba(65,245,255,.8)');
  grad.addColorStop(1, 'rgba(65,245,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  const lg = g.createLinearGradient(0, 0, 64, 0);
  lg.addColorStop(0, 'rgba(0,0,0,1)');
  lg.addColorStop(0.5, 'rgba(0,0,0,0)');
  lg.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = lg;
  g.fillRect(0, 0, 64, 256);
  return finish(c, false);
}
