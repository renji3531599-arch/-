// ---------------------------------------------------------------
// stage — renderer, camera, post-processing, sky & stars
// ---------------------------------------------------------------
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { NEBULA } from '../generated/assets';
import { softDot } from './textures';

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  private dome: THREE.Mesh;
  private stars: THREE.Points;
  private pmrem: THREE.PMREMGenerator;
  dpr = 1;
  quality: 0 | 1 = 1;
  private w = 1;
  private h = 1;

  constructor(canvas: HTMLCanvasElement) {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    this.renderer = renderer;

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 520);
    this.camera.position.set(0, 3.4, -8);
    this.camera.lookAt(0, 1.2, 8);

    this.scene.fog = new THREE.FogExp2(0x05070f, 0.0058);

    // lighting: soft ambient dome + key + cool rim
    const hemi = new THREE.HemisphereLight(0x5a72c8, 0x0a0c1a, 0.62);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xdfe9ff, 1.3);
    key.position.set(-6, 12, -4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x41f5ff, 0.65);
    rim.position.set(7, 4, 9);
    this.scene.add(rim);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    const env = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = env.texture;

    // nebula dome
    const tex = new THREE.TextureLoader().load(NEBULA);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(420, 32, 20),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    this.dome.rotation.y = Math.PI * 0.5; // keep the seam behind the camera
    this.scene.add(this.dome);

    // star field (three depth layers in one buffer)
    this.stars = this.makeStars();
    this.scene.add(this.stars);

    // post
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.46, 0.5, 0.74);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  private makeStars(): THREE.Points {
    const N = 1600;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const r = 260 + Math.random() * 140;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = Math.abs(r * Math.cos(ph)) * 0.75 - 40;
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      const tint = Math.random();
      col[i * 3] = 0.7 + tint * 0.3;
      col[i * 3 + 1] = 0.75 + tint * 0.25;
      col[i * 3 + 2] = 1;
      size[i] = 1.4 + Math.random() * 3.4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTex: { value: softDot(0.4) }, uTime: { value: 0 } },
      vertexShader: `
        attribute float aSize; attribute vec3 color;
        varying vec3 vColor; varying float vTw;
        uniform float uTime;
        void main(){
          vColor = color;
          vTw = 0.72 + 0.28 * sin(uTime * 2.0 + position.x * 0.13 + position.y * 0.07);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (340.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor; varying float vTw;
        void main(){
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(vColor * vTw, t.a * 0.9);
        }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  setQuality(q: 0 | 1): void {
    this.quality = q;
    this.bloom.enabled = q === 1;
    this.applySize();
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.applySize();
  }

  private applySize(): void {
    const cap = this.quality === 1 ? 2 : 1.25;
    this.dpr = Math.min(window.devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(this.w, this.h);
    this.bloom.resolution.set(this.w * this.dpr * 0.5, this.h * this.dpr * 0.5);
    this.camera.aspect = this.w / this.h;
    // keep the playfield readable in landscape / ultrawide
    const fovBoost = this.camera.aspect > 0.62 ? 0 : (0.62 - this.camera.aspect) * 26;
    this.camera.fov = 62 + fovBoost;
    this.camera.updateProjectionMatrix();
  }

  updateSky(t: number, speed: number): void {
    const m = this.stars.material as THREE.ShaderMaterial;
    m.uniforms.uTime.value = t;
    this.stars.rotation.z = t * 0.004 * (1 + speed * 0.03);
    this.dome.rotation.z = t * 0.0015;
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}
