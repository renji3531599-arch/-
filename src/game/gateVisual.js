import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RUN, GATE_TYPES } from '../data/config.js';
import { formatNum } from '../core/format.js';

const PORTAL_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uTime, uSeed, uReveal, uFlash, uHidden;

float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i = 0; i < 3; i++){ v += a * noise(p); p *= 2.11; a *= 0.55; } return v; }
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

void main(){
  vec2 p = (vUv - 0.5) * vec2(3.98, 5.5);
  float d = sdRR(p, vec2(1.86, 2.6), 0.16);
  float inside = smoothstep(0.02, -0.26, d);

  float t = uTime * 0.75 + uSeed * 9.0;
  float n = fbm(vec2(vUv.x * 5.0, vUv.y * 2.4 - t * 1.15));
  float n2 = fbm(vec2(vUv.x * 11.0 + 4.0, vUv.y * 5.0 + t * 0.6));
  float bands = 0.5 + 0.5 * sin((vUv.y * 6.5 - t * 1.7 + n * 1.4) * 6.28318);
  float scan = smoothstep(0.965, 1.0, 0.5 + 0.5 * sin((vUv.y + t * 0.13) * 28.0));

  // rising filaments of light instead of a flat pane
  float fil = pow(fbm(vec2(vUv.x * 30.0 + n * 2.4, vUv.y * 2.0 - t * 2.1)), 4.2);
  float strand = pow(0.5 + 0.5 * sin(vUv.x * 46.0 + n * 9.0), 6.0);
  float vert = smoothstep(0.5, 0.0, abs(vUv.x - 0.5) * 1.75);
  float fall = 0.35 + 0.65 * smoothstep(0.0, 0.95, vUv.y);
  float pool = exp(-pow(vUv.y * 9.0, 2.0)) * 0.5;

  float energy = inside * (0.07 + n * 0.34 + n2 * 0.1 + bands * 0.07 + scan * 0.12 + fil * strand * 4.6 * vert + pool * 3.2) * fall;
  float alpha = energy;
  vec3 col = uColor * (0.8 + 0.45 * n2);
  col = mix(col, vec3(1.0, 0.97, 0.92), clamp(fil * strand * vert * 0.9, 0.0, 1.0));
  col *= (0.9 + uFlash * 2.6);
  alpha *= uReveal * (1.0 - uHidden * 0.5);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

const BASE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uReveal, uTime;
void main(){
  vec2 p = vUv - 0.5;
  float r = length(p * vec2(1.0, 1.35));
  float a = exp(-r * 6.5) * 0.22 + exp(-r * 16.0) * 0.16;
  a *= uReveal;
  gl_FragColor = vec4(uColor * a, a);
}
`;

const labelCache = new Map();
const MAX_CACHE = 90;

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function makeGateLabel(main, sub, color) {
  const key = `${main}|${sub}|${color}`;
  if (labelCache.has(key)) return labelCache.get(key);
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // soft aura
  const aura = ctx.createRadialGradient(W / 2, 120, 3, W / 2, 120, 168);
  aura.addColorStop(0, hexA(color, 0.14));
  aura.addColorStop(1, hexA(color, 0));
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, W, H);

  // main numeral
  const size = main.length > 8 ? 82 : main.length > 6 ? 98 : 120;
  ctx.font = `600 ${size}px Sora, "Helvetica Neue", sans-serif`;
  const grad = ctx.createLinearGradient(0, 64, 0, 176);
  grad.addColorStop(0, '#fffdf6');
  grad.addColorStop(0.42, color);
  grad.addColorStop(1, shade(color, -0.28));
  ctx.shadowColor = color;
  ctx.shadowBlur = 30;
  ctx.fillStyle = grad;
  ctx.fillText(main, W / 2, 118);
  ctx.shadowBlur = 14;
  ctx.fillText(main, W / 2, 118);

  // sub label
  ctx.shadowBlur = 12;
  ctx.shadowColor = hexA(color, 0.8);
  ctx.font = `500 24px "Zen Kaku", sans-serif`;
  ctx.fillStyle = hexA(color, 0.92);
  const subText = sub.split('').join(String.fromCharCode(8202));
  ctx.fillText(subText, W / 2, 189);

  // ornaments
  ctx.shadowBlur = 8;
  ctx.strokeStyle = hexA(color, 0.55);
  ctx.lineWidth = 1.4;
  const half = Math.min(96, 36 + sub.length * 12);
  ctx.beginPath();
  ctx.moveTo(W / 2 - half - 46, 189); ctx.lineTo(W / 2 - half, 189);
  ctx.moveTo(W / 2 + half, 189); ctx.lineTo(W / 2 + half + 46, 189);
  ctx.stroke();
  ctx.fillStyle = hexA(color, 0.85);
  for (const sx of [W / 2 - half - 54, W / 2 + half + 54]) {
    ctx.save(); ctx.translate(sx, 189); ctx.rotate(Math.PI / 4); ctx.fillRect(-2.4, -2.4, 4.8, 4.8); ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  labelCache.set(key, tex);
  if (labelCache.size > MAX_CACHE) {
    const first = labelCache.keys().next().value;
    const t = labelCache.get(first);
    labelCache.delete(first);
    t.dispose();
  }
  return tex;
}

function hexA(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function shade(hex, amt) {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.max(0, Math.min(255, Math.round(r + (amt < 0 ? r * amt : (255 - r) * amt))));
  g = Math.max(0, Math.min(255, Math.round(g + (amt < 0 ? g * amt : (255 - g) * amt))));
  b = Math.max(0, Math.min(255, Math.round(b + (amt < 0 ? b * amt : (255 - b) * amt))));
  return `rgb(${r},${g},${b})`;
}

let sharedFrameGeo = null;
let sharedKeystoneGeo = null;
let sharedGlowGeo = null;
let sharedPortalGeo = null;
let sharedBaseGeo = null;
let sharedLabelGeo = null;
let sharedFrameMat = null;

function initShared(world) {
  if (sharedFrameGeo) return;

  const stone = [];
  const add = (geo, x, y, z, rz = 0) => {
    if (rz) geo.rotateZ(rz);
    geo.translate(x, y, z);
    stone.push(geo);
  };
  // pillars (slight taper) and their foot stones
  add(new THREE.CylinderGeometry(0.24, 0.3, 6.05, 10, 1), -2.3, 3.02, 0);
  add(new THREE.CylinderGeometry(0.24, 0.3, 6.05, 10, 1), 2.3, 3.02, 0);
  add(new THREE.BoxGeometry(0.92, 0.46, 0.92), -2.3, 0.23, 0);
  add(new THREE.BoxGeometry(0.92, 0.46, 0.92), 2.3, 0.23, 0);
  // top lintel with upswept ends
  add(new THREE.BoxGeometry(6.5, 0.34, 0.56), 0, 6.16, 0);
  add(new THREE.BoxGeometry(1.0, 0.28, 0.54), -3.36, 6.32, 0, 0.16);
  add(new THREE.BoxGeometry(1.0, 0.28, 0.54), 3.36, 6.32, 0, -0.16);
  // second beam and central plaque
  add(new THREE.BoxGeometry(5.35, 0.24, 0.44), 0, 5.6, 0);
  add(new THREE.BoxGeometry(0.72, 0.56, 0.2), 0, 5.9, 0.16);
  sharedFrameGeo = mergeGeometries(stone, false);
  sharedFrameGeo.computeVertexNormals();

  // glowing inlays (one merged mesh, tinted per gate)
  const glow = [];
  const gadd = (geo, x, y, z) => { geo.translate(x, y, z); glow.push(geo); };
  gadd(new THREE.BoxGeometry(0.045, 5.35, 0.045), -2.05, 3.05, 0.28);
  gadd(new THREE.BoxGeometry(0.045, 5.35, 0.045), 2.05, 3.05, 0.28);
  gadd(new THREE.BoxGeometry(0.56, 0.032, 0.56), -2.3, 1.05, 0);
  gadd(new THREE.BoxGeometry(0.56, 0.032, 0.56), 2.3, 1.05, 0);
  gadd(new THREE.BoxGeometry(0.56, 0.032, 0.56), -2.3, 4.9, 0);
  gadd(new THREE.BoxGeometry(0.56, 0.032, 0.56), 2.3, 4.9, 0);
  gadd(new THREE.BoxGeometry(5.05, 0.026, 0.034), 0, 5.46, 0.24);
  sharedGlowGeo = mergeGeometries(glow, false);

  sharedKeystoneGeo = new THREE.OctahedronGeometry(0.2, 0);
  sharedPortalGeo = new THREE.PlaneGeometry(3.98, 5.5);
  sharedBaseGeo = new THREE.PlaneGeometry(4.6, 6.2);
  sharedLabelGeo = new THREE.PlaneGeometry(3.7, 1.85);
  sharedFrameMat = new THREE.MeshStandardMaterial({
    color: 0x1d1729, metalness: 0.9, roughness: 0.3, envMapIntensity: 2.0,
    emissive: new THREE.Color(0x1c1424), emissiveIntensity: 1.1,
  });
}

export class GateVisual {
  constructor(world) {
    initShared(world);
    this.world = world;
    this.group = new THREE.Group();
    this.frame = new THREE.Mesh(sharedFrameGeo, sharedFrameMat);
    this.group.add(this.frame);

    this.rimMat = new THREE.MeshBasicMaterial({
      color: 0xffd79a, transparent: true, opacity: 0.34, side: THREE.BackSide,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.rim = new THREE.Mesh(sharedFrameGeo, this.rimMat);
    this.rim.scale.setScalar(1.045);
    this.rim.position.z = -0.02;
    this.group.add(this.rim);

    this.glowMat = new THREE.MeshBasicMaterial({
      color: 0xffd79a, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.glow = new THREE.Mesh(sharedGlowGeo, this.glowMat);
    this.glow.renderOrder = 5;
    this.group.add(this.glow);

    this.keystone = new THREE.Mesh(sharedKeystoneGeo, new THREE.MeshBasicMaterial({
      color: 0xffd79a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.keystone.position.set(0, 6.62, 0.34);
    this.group.add(this.keystone);

    this.portalMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#ffc46b') },
        uTime: { value: 0 }, uSeed: { value: Math.random() },
        uReveal: { value: 0 }, uFlash: { value: 0 }, uHidden: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: PORTAL_FRAG,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    this.portal = new THREE.Mesh(sharedPortalGeo, this.portalMat);
    this.portal.position.set(0, 2.92, 0.02);
    this.portal.renderOrder = 6;
    this.group.add(this.portal);

    this.baseMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color('#ffc46b') }, uReveal: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: BASE_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.base = new THREE.Mesh(sharedBaseGeo, this.baseMat);
    this.base.rotation.x = -Math.PI / 2;
    this.base.position.set(0, 0.02, 0.6);
    this.base.renderOrder = 6;
    this.group.add(this.base);

    this.label = new THREE.Mesh(sharedLabelGeo, new THREE.MeshBasicMaterial({
      map: null, transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    this.label.position.set(0, 7.15, 0.2);
    this.label.renderOrder = 9;
    this.group.add(this.label);

    this.group.visible = false;
    world.scene.add(this.group);

    this.state = 'idle';
    this.reveal = 0;
    this.flash = 0;
    this.fade = 1;
    this.seed = Math.random();
    this.color = new THREE.Color('#ffc46b');
  }

  configure(op) {
    this.op = op;
    const t = GATE_TYPES[op.type] || GATE_TYPES.mul;
    this.color.set(op.color || t.color);
    this.portalMat.uniforms.uColor.value.copy(this.color);
    this.baseMat.uniforms.uColor.value.copy(this.color);
    this.keystone.material.color.copy(this.color);
    this.glowMat.color.copy(this.color);
    this.rimMat.color.copy(this.color);
    this.label.material.map = op.texture;
    this.label.material.needsUpdate = true;
    this.portalMat.uniforms.uSeed.value = this.seed;
    this.portalMat.uniforms.uHidden.value = op.hidden ? 1 : 0;
    this.state = 'active';
    this.reveal = 0;
    this.flash = 0;
    this.fade = 1;
    this.group.visible = true;
    this.group.scale.set(1, 1, 1);
    this.label.scale.set(1, 1, 1);
    this.label.material.opacity = 1;
    this.frame.material = sharedFrameMat;
  }

  setTransform(x, y, z, swayX = 0) {
    this.group.position.set(x + swayX, y, z);
    this.group.rotation.y = swayX * 0.02;
  }

  setReveal(r) {
    this.reveal = r;
    this.portalMat.uniforms.uReveal.value = r;
    this.baseMat.uniforms.uReveal.value = r;
    this.baseMat.uniforms.uTime.value = this.time || 0;
    this.label.material.opacity = this.op && this.op.hidden ? 0 : r;
    this.keystone.material.opacity = r * 0.9;
    this.glowMat.opacity = r * 0.85;
    this.rimMat.opacity = r * 0.34;
  }

  pass() {
    this.state = 'passed';
    this.flash = 1;
  }

  shatter() {
    this.state = 'shatter';
    this.fade = 1;
  }

  hide() {
    this.group.visible = false;
    this.state = 'idle';
  }

  update(dt, time) {
    this.time = time;
    if (this.state === 'idle') return;
    this.portalMat.uniforms.uTime.value = time;
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.portalMat.uniforms.uFlash.value = this.flash;
    this.keystone.rotation.y = time * 0.9 + this.seed * 10;
    this.keystone.rotation.z = Math.sin(time * 0.8 + this.seed * 5) * 0.4;

    if (this.state === 'passed') {
      this.fade = Math.max(0, this.fade - dt * 2.6);
      const f = 1 - this.fade;
      this.portalMat.uniforms.uReveal.value = this.reveal * this.fade;
      this.label.material.opacity = this.fade;
      this.baseMat.uniforms.uReveal.value = this.reveal * this.fade;
      this.keystone.material.opacity = this.fade * 0.9;
      this.glowMat.opacity = this.fade * 0.85;
      this.rimMat.opacity = this.fade * 0.34;
      this.group.scale.setScalar(1 + f * 0.14);
      if (this.fade <= 0) this.hide();
    } else if (this.state === 'shatter') {
      this.fade = Math.max(0, this.fade - dt * 3.4);
      this.portalMat.uniforms.uReveal.value = this.reveal * this.fade;
      this.label.material.opacity = this.fade;
      this.baseMat.uniforms.uReveal.value = this.reveal * this.fade;
      this.keystone.material.opacity = this.fade * 0.9;
      this.glowMat.opacity = this.fade * 0.85;
      this.rimMat.opacity = this.fade * 0.34;
      this.group.scale.set(1, 1 - (1 - this.fade) * 0.5, 1);
      this.group.rotation.z = (1 - this.fade) * 0.06;
      if (this.fade <= 0) this.hide();
    }
  }
}

export class GateFactory {
  constructor(world) {
    this.world = world;
    this.pool = [];
    this.active = [];
  }
  acquire() {
    let g = this.pool.pop();
    if (!g) g = new GateVisual(this.world);
    this.active.push(g);
    return g;
  }
  release(g) {
    g.hide();
    const i = this.active.indexOf(g);
    if (i >= 0) this.active.splice(i, 1);
    this.pool.push(g);
  }
  reset() {
    for (const g of this.active) { g.hide(); this.pool.push(g); }
    this.active.length = 0;
  }
}

export function makeGateLabelText(type, value, mode) {
  const style = GATE_TYPES[type] || GATE_TYPES.mul;
  if (type === 'star') return `+${formatNum(value)}`;
  if (type === 'mul') return `×${formatNum(value, 3)}`;
  if (type === 'pct') return `+${Math.round(value * 100)}%`;
  if (type === 'curse') return value < 1 ? `×${formatNum(value, 2)}` : `−${Math.round((1 - value) * 100)}%`;
  if (type === 'resonance') return `×${formatNum(value, 2)}`;
  if (type === 'fever') return `×${formatNum(value, 2)}`;
  if (type === 'shield') return `+${value}`;
  return style.label;
}

export function clearGateLabels() {
  for (const t of labelCache.values()) t.dispose();
  labelCache.clear();
}
