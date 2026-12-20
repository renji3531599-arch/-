import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/rng.js';

const FS_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BRIGHT_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tScene;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tScene, vUv).rgb * 0.25;
  c += texture2D(tScene, vUv + vec2( uTexel.x, 0.0)).rgb * 0.125;
  c += texture2D(tScene, vUv + vec2(-uTexel.x, 0.0)).rgb * 0.125;
  c += texture2D(tScene, vUv + vec2(0.0,  uTexel.y)).rgb * 0.125;
  c += texture2D(tScene, vUv + vec2(0.0, -uTexel.y)).rgb * 0.125;
  c += texture2D(tScene, vUv + uTexel).rgb * 0.0625;
  c += texture2D(tScene, vUv - uTexel).rgb * 0.0625;
  c += texture2D(tScene, vUv + vec2(uTexel.x, -uTexel.y)).rgb * 0.0625;
  c += texture2D(tScene, vUv + vec2(-uTexel.x, uTexel.y)).rgb * 0.0625;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float f = smoothstep(uThreshold, uThreshold + uKnee, l);
  gl_FragColor = vec4(c * f, 1.0);
}
`;

const BLUR_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tMap;
uniform vec2 uDir;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tMap, vUv).rgb * 0.2270270;
  c += texture2D(tMap, vUv + uDir * 1.3846153).rgb * 0.3162162;
  c += texture2D(tMap, vUv - uDir * 1.3846153).rgb * 0.3162162;
  c += texture2D(tMap, vUv + uDir * 3.2307692).rgb * 0.0702702;
  c += texture2D(tMap, vUv - uDir * 3.2307692).rgb * 0.0702702;
  gl_FragColor = vec4(c, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform vec2 uRes;
uniform float uTime;
uniform float uFlash;
uniform float uAberr;
uniform float uVignette;
uniform float uExposure;
uniform float uGrain;
uniform float uFever;
uniform float uBloom;
uniform float uFade;
uniform float uSpeed;
varying vec2 vUv;

float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main(){
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  float ab = uAberr * (0.18 + r2 * 1.4);
  vec3 col;
  col.r = texture2D(tScene, vUv + c * ab).r;
  col.g = texture2D(tScene, vUv).g;
  col.b = texture2D(tScene, vUv - c * ab).b;

  // radial speed smear toward the vanishing point
  if (uSpeed > 0.015) {
    vec2 dir = vUv - vec2(0.5, 0.42);
    float amt = uSpeed * 0.026;
    vec3 acc = col;
    acc += texture2D(tScene, vUv - dir * amt * 0.25).rgb;
    acc += texture2D(tScene, vUv - dir * amt * 0.5).rgb;
    acc += texture2D(tScene, vUv - dir * amt * 0.78).rgb;
    acc += texture2D(tScene, vUv - dir * amt * 1.1).rgb;
    acc += texture2D(tScene, vUv - dir * amt * 1.45).rgb;
    col = acc / 6.0;
  }

  vec3 bloom = texture2D(tBloom, vUv).rgb;
  col += bloom * uBloom;
  col *= uExposure;
  col = aces(col);
  // split-tone: violet shadows, warm highlights
  float tone = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col * vec3(0.78, 0.85, 1.18) + vec3(0.004, 0.003, 0.012), col, smoothstep(0.0, 0.42, tone));
  col = mix(col, col * vec3(1.07, 1.0, 0.9), smoothstep(0.45, 1.0, tone) * 0.45);
  col += uFlash * vec3(1.0, 0.9, 0.74);
  float vig = smoothstep(1.15, 0.25, length(c) * 1.32);
  col *= mix(1.0, vig, uVignette);
  col = mix(col, col * vec3(1.07, 1.0, 0.88) + vec3(0.015, 0.008, 0.0), uFever * 0.55);
  float g = hash(vUv * uRes + fract(uTime) * 133.0) - 0.5;
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col += g * uGrain * (0.3 + 0.8 * lum);
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col *= uFade;
  gl_FragColor = vec4(col, 1.0);
}
`;

class Quad {
  constructor(fragment, uniforms) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.material = new THREE.ShaderMaterial({
      vertexShader: FS_VERT, fragmentShader: fragment, uniforms,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }
  render(renderer, target) {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }
}

export class World {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.onQuality = opts.onQuality || (() => {});
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.quality = 'auto';
    this.pixelScale = 1;
    this.time = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false, powerPreference: 'high-performance',
      stencil: false, depth: true, preserveDrawingBuffer: false,
    });
    this.renderer.autoClear = true;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.maxDpr = Math.min(window.devicePixelRatio || 1, 1.75);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05040a);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 700);
    this.camera.position.set(0, 4.4, 13);
    this.camera.lookAt(0, 2.2, -12);

    this.scene.fog = new THREE.FogExp2(0x080614, 0.0075);

    // environment for metals
    this._buildEnvironment();

    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false });
    this.rt.texture.minFilter = THREE.LinearFilter;
    this.rt.texture.magFilter = THREE.LinearFilter;
    this.rt.texture.colorSpace = THREE.NoColorSpace;
    this.bloomA = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false });
    this.bloomB = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false });
    this.bloomA.texture.minFilter = THREE.LinearFilter;
    this.bloomA.texture.magFilter = THREE.LinearFilter;
    this.bloomB.texture.minFilter = THREE.LinearFilter;
    this.bloomB.texture.magFilter = THREE.LinearFilter;

    this.bright = new Quad(BRIGHT_FRAG, {
      tScene: { value: this.rt.texture },
      uTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
      uThreshold: { value: 0.9 },
      uKnee: { value: 0.5 },
    });
    this.blur = new Quad(BLUR_FRAG, {
      tMap: { value: this.bloomA.texture },
      uDir: { value: new THREE.Vector2(1 / 512, 0) },
    });
    this.composite = new Quad(COMPOSITE_FRAG, {
      tScene: { value: this.rt.texture },
      tBloom: { value: this.bloomB.texture },
      uRes: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uAberr: { value: 0.0012 },
      uVignette: { value: 0.9 },
      uExposure: { value: 1.0 },
      uGrain: { value: 0.011 },
      uFever: { value: 0 },
      uBloom: { value: 0.55 },
      uFade: { value: 1 },
      uSpeed: { value: 0 },
    });

    // camera state
    this.mode = 'home';
    this.camPos = new THREE.Vector3(0, 5.6, 14);
    this.camLook = new THREE.Vector3(0, 2.2, 0);
    this.camTargetPos = this.camPos.clone();
    this.camTargetLook = this.camLook.clone();
    this.shakeTrauma = 0;
    this.flash = 0;
    this.exposure = 1;
    this.speedSense = 0;
    this.fade = 1;
    this._bob = 0;
    this._orbit = 0;

    this.swarmX = 0;
    this._roll = 0;
    this._fovBase = 62;
    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(canvas.parentElement || canvas);
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
    this.resize();
    this.adapt = { low: 0, high: 0, timer: 0 };
  }

  _buildEnvironment() {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x060510);
    const geo = new THREE.SphereGeometry(50, 16, 12);
    const mat = new THREE.MeshBasicMaterial({ color: 0x0a0818, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(geo, mat));
    const panels = [
      { c: 0xffcf8a, i: 3.0, p: [0, 18, -28], s: [30, 10] },
      { c: 0x4fd8ff, i: 2.0, p: [-26, 2, 4], s: [12, 26] },
      { c: 0x6a3cff, i: 1.4, p: [26, 6, 8], s: [12, 26] },
      { c: 0xffe6c0, i: 2.4, p: [0, -14, 0], s: [40, 40] },
    ];
    for (const p of panels) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(p.s[0], p.s[1]),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(p.c).multiplyScalar(p.i), side: THREE.DoubleSide }));
      m.position.set(...p.p);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    }
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.envRT = pmrem.fromScene(envScene, 0.06, 0.1, 120);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();
  }

  resize() {
    const parent = this.canvas.parentElement || document.body;
    const w = Math.max(1, parent.clientWidth || window.innerWidth);
    const h = Math.max(1, parent.clientHeight || window.innerHeight);
    this.width = w;
    this.height = h;
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr) * this.pixelScale;
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const bw = Math.max(1, Math.floor(w * dpr));
    const bh = Math.max(1, Math.floor(h * dpr));
    this.rt.setSize(bw, bh);
    const bscale = 0.5;
    this.bloomA.setSize(Math.max(1, Math.floor(bw * bscale)), Math.max(1, Math.floor(bh * bscale)));
    this.bloomB.setSize(Math.max(1, Math.floor(bw * bscale)), Math.max(1, Math.floor(bh * bscale)));
    this.bright.material.uniforms.uTexel.value.set(1 / Math.max(1, Math.floor(bw * bscale)), 1 / Math.max(1, Math.floor(bh * bscale)));
    this.blur.material.uniforms.uDir.value.set(1 / Math.max(1, Math.floor(bw * bscale)), 0);
    this.composite.material.uniforms.uRes.value.set(bw, bh);
    // camera framing
    const aspect = w / h;
    this.aspect = aspect;
    const portrait = aspect < 0.82;
    this._fovBase = portrait ? 69 : 56;
    if (aspect < 0.6) this._fovBase = 74;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    if (this.onResize) this.onResize(w, h, aspect);
  }

  setDepth(def) {
    this.depth = def;
    this.scene.fog.color.set(def.fog);
    this.scene.background.set(def.sky);
    this._exposureBase = 1.14;
    if (this.composite) this.composite.material.uniforms.uExposure.value = this._exposureBase;
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'run') {
      this.camTargetPos.set(0, 3.95, 11.4);
      this.camTargetLook.set(0, 2.35, -16);
    } else if (mode === 'home') {
      this.camTargetPos.set(0, 5.4, 15.5);
      this.camTargetLook.set(0, 2.0, 0);
    } else if (mode === 'results') {
      this.camTargetPos.set(0, 5.0, 17);
      this.camTargetLook.set(0, 2.2, -2);
    }
  }

  addFlash(v) { this.flash = Math.min(1.6, this.flash + v * (this.reduceMotion ? 0.35 : 1)); }
  shake(v) { if (this.reduceMotion) return; this.shakeTrauma = Math.min(1, this.shakeTrauma + v); }

  update(dt, state = {}) {
    this.time += dt;
    const t = this.time;
    const portrait = this.aspect < 0.82;
    this.swarmX = state.swarmX || 0;

    if (this.mode === 'run') {
      const prog = state.progress || 0;
      const sx = this.swarmX;
      this.camTargetPos.set(sx * 0.26, 4.15 + Math.sin(t * 1.1) * 0.06, 12.6 - prog * 0.8);
      this.camTargetLook.set(sx * 0.62, 2.05, -18);
      const fovBase = portrait ? 69 + prog * 3 : 56 + prog * 2;
      this._fovBase = fovBase;
    } else if (this.mode === 'home') {
      this._orbit += dt * 0.045;
      const r = 15.5;
      this.camTargetPos.set(Math.sin(this._orbit) * 2.6, 5.6 + Math.sin(t * 0.35) * 0.3, r);
      this.camTargetLook.set(0, 1.9 + Math.sin(t * 0.5) * 0.08, 0);
      this._fovBase = portrait ? 66 : 52;
    } else if (this.mode === 'results') {
      this.camTargetPos.set(0, 5.8, 18.5);
      this.camTargetLook.set(0, 2.4, -2);
      this._fovBase = portrait ? 62 : 50;
    }

    const rate = this.mode === 'run' ? 5.2 : 1.4;
    this.camPos.x = damp(this.camPos.x, this.camTargetPos.x, rate, dt);
    this.camPos.y = damp(this.camPos.y, this.camTargetPos.y, rate, dt);
    this.camPos.z = damp(this.camPos.z, this.camTargetPos.z, rate, dt);
    this.camLook.x = damp(this.camLook.x, this.camTargetLook.x, rate, dt);
    this.camLook.y = damp(this.camLook.y, this.camTargetLook.y, rate, dt);
    this.camLook.z = damp(this.camLook.z, this.camTargetLook.z, rate, dt);

    this._roll = damp(this._roll, state.lean || 0, 4, dt);
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.35);
    const sh = this.shakeTrauma * this.shakeTrauma * (state.shakeEnabled === false ? 0 : 1);
    const shX = (Math.sin(t * 63.1) + Math.sin(t * 41.7) * 0.5) * sh * 0.34;
    const shY = (Math.sin(t * 57.3) + Math.sin(t * 33.1) * 0.5) * sh * 0.26;

    this.camera.position.set(this.camPos.x + shX, this.camPos.y + shY, this.camPos.z);
    this.camera.lookAt(this.camLook);
    this.camera.rotateZ(this._roll + shX * 0.03);
    const targetFov = this._fovBase + (state.fovPunch || 0) + sh * 1.5;
    this.camera.fov = damp(this.camera.fov, targetFov, 4, dt);
    this.camera.updateProjectionMatrix();

    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.speedSense = damp(this.speedSense, state.speedSense || 0, 3, dt);

    const u = this.composite.material.uniforms;
    u.uTime.value = t;
    u.uFlash.value = this.flash;
    u.uAberr.value = 0.0011 + (state.fever ? 0.0035 : 0) + this.speedSense * 0.0018;
    u.uFever.value = state.fever || 0;
    u.uBloom.value = 0.5 + (state.fever || 0) * 0.34;
    u.uSpeed.value = this.speedSense;
    u.uExposure.value = (this._exposureBase || 1) * (1 + (state.fever || 0) * 0.06);
    u.uFade.value = this.fade;
    u.uGrain.value = 0.009 + this.speedSense * 0.006;
    u.uVignette.value = 0.85;
  }

  render() {
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);

    this.bright.material.uniforms.tScene.value = this.rt.texture;
    this.bright.render(r, this.bloomA);

    this.blur.material.uniforms.tMap.value = this.bloomA.texture;
    this.blur.material.uniforms.uDir.value.set(1 / this.bloomA.width, 0);
    this.blur.render(r, this.bloomB);

    this.blur.material.uniforms.tMap.value = this.bloomB.texture;
    this.blur.material.uniforms.uDir.value.set(0, 1 / this.bloomB.height);
    this.blur.render(r, this.bloomA);

    this.composite.material.uniforms.tScene.value = this.rt.texture;
    this.composite.material.uniforms.tBloom.value = this.bloomA.texture;
    this.composite.render(r, null);
  }

  setPixelScale(s) {
    if (Math.abs(s - this.pixelScale) < 0.01) return;
    this.pixelScale = s;
    this.resize();
  }
}
