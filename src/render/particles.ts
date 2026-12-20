// ---------------------------------------------------------------
// particles — pooled CPU-integrated additive point system with a
//             4-quadrant sprite atlas (soft · star · spark · flare)
// ---------------------------------------------------------------
import * as THREE from 'three';
import { PARTICLES } from '../generated/assets';
import { sharedDot } from './track';

interface P {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number;
  s0: number; s1: number;
  r: number; g: number; b: number;
  drag: number; grav: number;
  sprite: number;
}

export const SPR = { soft: 0, star: 1, spark: 2, flare: 3 } as const;

export class Particles {
  private pts: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private siz: Float32Array;
  private alp: Float32Array;
  private spr: Float32Array;
  private pool: P[] = [];
  private active: P[] = [];
  private geo: THREE.BufferGeometry;
  private max: number;

  /** build the 2×2 sprite atlas from embedded Kenney PNGs */
  static async makeAtlas(): Promise<THREE.Texture> {
    const names = ['circle_01', 'star_01', 'spark_03', 'flare_01'];
    const imgs = await Promise.all(
      names.map(
        (n) =>
          new Promise<HTMLImageElement>((res) => {
            const im = new Image();
            im.onload = () => res(im);
            im.onerror = () => res(im);
            im.src = PARTICLES[n];
          })
      )
    );
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, S, S);
    imgs.forEach((im, i) => {
      const x = (i % 2) * (S / 2);
      const y = Math.floor(i / 2) * (S / 2);
      if (im.width) g.drawImage(im, x, y, S / 2, S / 2);
    });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  constructor(capacity = 3000, atlas?: THREE.Texture) {
    this.max = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.siz = new Float32Array(capacity);
    this.alp = new Float32Array(capacity);
    this.spr = new Float32Array(capacity);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alp, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSprite', new THREE.BufferAttribute(this.spr, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTex: { value: atlas ?? sharedDot }, uScale: { value: 700 } },
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aSprite;
        varying vec3 vC; varying float vA; varying vec2 vOff;
        uniform float uScale;
        void main(){
          vC = aColor; vA = aAlpha;
          vOff = vec2(mod(aSprite, 2.0), floor(aSprite / 2.0)) * 0.5;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (uScale / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vC; varying float vA; varying vec2 vOff;
        void main(){
          vec4 t = texture2D(uTex, vOff + gl_PointCoord * 0.5);
          gl_FragColor = vec4(vC, t.a * vA);
          if (gl_FragColor.a < 0.003) discard;
        }`,
    });
    this.pts = new THREE.Points(this.geo, mat);
    this.pts.frustumCulled = false;
    for (let i = 0; i < capacity; i++) this.pool.push(this.mk());
  }
  private mk(): P {
    return {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1,
      s0: 1, s1: 0, r: 1, g: 1, b: 1, drag: 2, grav: 0, sprite: 0,
    };
  }
  get object(): THREE.Points {
    return this.pts;
  }

  spawn(
    x: number, y: number, z: number,
    o: {
      vx?: number; vy?: number; vz?: number;
      life?: number; size?: number; endSize?: number;
      color?: THREE.Color | number; color2?: THREE.Color | number;
      drag?: number; grav?: number; sprite?: number;
    } = {}
  ): void {
    if (this.active.length >= this.max) return;
    const p = this.pool.pop() ?? this.mk();
    p.x = x; p.y = y; p.z = z;
    p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.vz = o.vz ?? 0;
    p.max = p.life = o.life ?? 0.7;
    p.s0 = o.size ?? 1.4;
    p.s1 = o.endSize ?? 0;
    const c1 = o.color instanceof THREE.Color ? o.color : new THREE.Color(o.color ?? 0xffffff);
    if (o.color2 !== undefined) {
      const c2 = o.color2 instanceof THREE.Color ? o.color2 : new THREE.Color(o.color2);
      c1.lerp(c2, Math.random());
    }
    p.r = c1.r; p.g = c1.g; p.b = c1.b;
    p.drag = o.drag ?? 2.2;
    p.grav = o.grav ?? 0;
    p.sprite = o.sprite ?? 0;
    this.active.push(p);
  }

  burst(
    x: number, y: number, z: number, n: number,
    o: Parameters<Particles['spawn']>[3] & { speed?: number; spread?: number } = {}
  ): void {
    const speed = o.speed ?? 6;
    const sp = o.spread ?? 1;
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const v = speed * (0.35 + Math.random() * 0.9);
      this.spawn(x, y, z, {
        ...o,
        vx: Math.sin(ph) * Math.cos(th) * v * sp,
        vy: Math.abs(Math.cos(ph)) * v * sp * (o.vy !== undefined ? Math.sign(o.vy) : 1),
        vz: Math.sin(ph) * Math.sin(th) * v * sp,
      });
    }
  }

  update(dt: number): void {
    const act = this.active;
    let n = 0;
    for (let i = 0; i < act.length; i++) {
      const p = act[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.pool.push(p);
        act[i] = act[act.length - 1];
        act.pop();
        i--;
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vz *= d;
      p.vy = p.vy * d - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = 1 - p.life / p.max;
      const o = n * 3;
      this.pos[o] = p.x; this.pos[o + 1] = p.y; this.pos[o + 2] = p.z;
      this.col[o] = p.r; this.col[o + 1] = p.g; this.col[o + 2] = p.b;
      this.siz[n] = p.s0 + (p.s1 - p.s0) * k;
      this.alp[n] = Math.min(1, (1 - k) * 1.6);
      this.spr[n] = p.sprite;
      n++;
    }
    this.geo.setDrawRange(0, n);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSprite as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    for (const p of this.active) this.pool.push(p);
    this.active.length = 0;
    this.geo.setDrawRange(0, 0);
  }
}
