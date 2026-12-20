import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/rng.js';

export function radialTexture(size = 128, inner = 'rgba(255,255,255,1)', mid = 'rgba(255,240,210,0.45)') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.22, mid);
  g.addColorStop(0.55, 'rgba(255,220,170,0.12)');
  g.addColorStop(1, 'rgba(255,220,170,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

export class Swarm {
  constructor(world) {
    this.world = world;
    this.N = 5200;
    this.time = 0;
    this.log = Math.log10(12);
    this.spread = 1;
    this.pulse = 0;
    this.fever = 0;
    this.group = new THREE.Group();
    world.scene.add(this.group);

    const N = this.N;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    const phase = new Float32Array(N);
    const radius = new Float32Array(N);
    const speed = new Float32Array(N);
    const yy = new Float32Array(N);
    const size = new Float32Array(N);
    const layer = new Float32Array(N);
    const tint = new Float32Array(N);
    const trail = new Float32Array(N);
    const big = new Float32Array(N);

    const rand = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < N; i++) {
      const r = Math.random();
      let l, rad, yExtra;
      if (r < 0.5) { l = 0; rad = Math.pow(Math.random(), 0.65) * 1.9; yExtra = rand(-0.7, 1.3); }
      else if (r < 0.74) { l = 1; rad = rand(1.9, 3.0); yExtra = rand(-0.4, 1.9); }
      else if (r < 0.9) { l = 2; rad = rand(0.8, 2.5); yExtra = rand(0.2, 2.6); }
      else { l = 3; rad = rand(3.0, 4.6); yExtra = rand(-0.9, 3.6); }
      seed[i] = Math.random();
      phase[i] = Math.random() * Math.PI * 2;
      radius[i] = rad * (r < 0.5 ? 1.22 : 1.28);
      speed[i] = rand(0.25, 0.95) * (l === 2 ? 0.45 : 1);
      yy[i] = yExtra;
      size[i] = rand(0.75, 2.35) * (l === 3 ? 0.7 : 1);
      layer[i] = l;
      tint[i] = Math.random();
      trail[i] = Math.random() < 0.62 ? 0 : Math.pow(Math.random(), 1.55) * 7.5;
      big[i] = Math.random() < 0.03 && l < 2 ? 1 : 0;
      if (big[i]) { speed[i] *= 0.45; size[i] *= 1.1; trail[i] *= 0.4; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aRadius', new THREE.BufferAttribute(radius, 1));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    g.setAttribute('aY', new THREE.BufferAttribute(yy, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aLayer', new THREE.BufferAttribute(layer, 1));
    g.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
    g.setAttribute('aTrail', new THREE.BufferAttribute(trail, 1));
    g.setAttribute('aBig', new THREE.BufferAttribute(big, 1));

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uDpr: { value: 1 }, uSpread: { value: 1 }, uPulse: { value: 0 },
        uFever: { value: 0 }, uLean: { value: 0 }, uOpacity: { value: 1 },
        uColorA: { value: new THREE.Color('#ffd79a') },
        uColorB: { value: new THREE.Color('#8fe6ff') },
        uColorC: { value: new THREE.Color('#ffffff') },
        uCount: { value: this.N },
        uHome: { value: 0 },
      },
      vertexShader: /* glsl */`
        attribute float aSeed, aPhase, aRadius, aSpeed, aY, aSize, aLayer, aTint, aTrail, aBig;
        uniform float uTime, uDpr, uSpread, uPulse, uFever, uLean, uHome;
        varying float vTint, vAlpha, vCore;
        varying float vLayer, vBig;
        void main(){
          float t = uTime;
          float rad = aRadius * uSpread * (1.0 + uPulse * 0.22);
          float ang = aPhase + t * aSpeed * (0.75 + uFever * 0.55);
          vec3 p;
          if (aLayer < 0.5) {
            p = vec3(cos(ang) * rad, aY + sin(t * 1.25 + aSeed * 14.0) * 0.16, sin(ang) * rad * 0.62);
          } else if (aLayer < 1.5) {
            p = vec3(cos(ang) * rad, aY + sin(t * 0.9 + aPhase) * 0.2, sin(ang) * rad * 0.78);
          } else if (aLayer < 2.5) {
            p = vec3(cos(ang) * rad * 1.05, aY + sin(t * 0.7 + aPhase) * 0.25, sin(ang) * rad * 0.5 + 1.60 + sin(aSeed * 31.0) * 1.4);
          } else {
            p = vec3(cos(ang * 0.7) * rad, aY + sin(t * 0.4 + aPhase) * 0.35, sin(ang * 0.7) * rad * 1.15);
          }
          p.x += sin(t * 0.9 + aSeed * 7.0) * 0.08;
          p.y += sin(t * 1.7 + aSeed * 9.0) * 0.05;
          float lean = uLean * (0.55 + aY * 0.35);
          p.x += lean;
          p.z -= sqrt(max(0.0, aY)) * abs(uLean) * 0.45;
          // comet tail: motes stream behind the procession, hugging the causeway
          float tail = aTrail;
          p.z += tail * (1.0 + uFever * 0.25);
          p.y = mix(p.y, p.y * 0.5 + 0.1 + sin(t * 1.4 + aSeed * 9.0) * 0.12, smoothstep(0.0, 3.0, tail));
          p.x += sin(t * 1.1 + aSeed * 23.0) * tail * 0.03;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float tailScale = 1.0 / (1.0 + tail * 0.16);
          float bigMul = 1.0 + aBig * 1.5;
          float sz = aSize * uDpr * (62.0 / max(0.6, -mv.z)) * (1.0 + uPulse * 0.4) * (1.0 + uFever * 0.22) * tailScale * bigMul;
          gl_PointSize = clamp(sz, 0.9, 19.0 * bigMul);
          vBig = aBig;
          vTint = mix(aTint, 1.0, smoothstep(0.0, 5.0, tail) * 0.55);
          vLayer = aLayer;
          vAlpha = (0.55 + 0.45 * sin(t * 2.2 + aSeed * 20.0)) * (0.55 + 0.45 * (1.0 - aLayer * 0.12));
          vAlpha *= 1.0 / (1.0 + tail * 0.42);
          vCore = 1.0 - clamp(aLayer * 0.18, 0.0, 0.4);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColorA, uColorB, uColorC;
        uniform float uOpacity, uFever;
        varying float vTint, vAlpha, vCore, vLayer, vBig;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.0, d);
          float hot = pow(core, mix(4.2, 2.9, vBig));
          float halo = pow(core, 1.8) * vBig * 0.09;
          float spark = pow(max(0.0, 1.0 - d * 4.4), 2.0);
          vec3 col = mix(uColorA, uColorB, smoothstep(0.25, 0.95, vTint));
          col = mix(col, uColorC, hot * 0.62 + uFever * 0.3 + vBig * 0.2);
          float a = (hot * 0.9 + spark * 0.35 + core * 0.08 + halo) * vAlpha * uOpacity;
          gl_FragColor = vec4(col * (hot * 1.65 + spark * 0.55 + core * 0.12 + halo * 0.9) * (1.0 + uFever * 0.4), a);
        }`,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.group.add(this.points);

    // halo sprite
    this.haloTex = radialTexture(256, 'rgba(255,250,235,0.95)', 'rgba(255,220,170,0.5)');
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.haloTex, color: 0xffdfae, transparent: true, opacity: 0.08,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false,
    }));
    this.halo.scale.setScalar(9);
    this.halo.position.y = 1.2;
    this.halo.renderOrder = 7;
    this.group.add(this.halo);

    // light pool cast on the causeway beneath the procession
    const poolGeo = new THREE.PlaneGeometry(1, 1);
    this.pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({
      map: this.haloTex, color: 0xffcf8a, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
    }));
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.position.set(0, -1.12, 0.4);
    this.pool.scale.set(7.5, 10, 1);
    this.pool.renderOrder = 3;
    this.group.add(this.pool);

    // crown
    this.crown = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd79a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.02, 6, 96), ringMat);
    ring.rotation.x = Math.PI / 2.9;
    this.crown.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.008, 4, 96), ringMat.clone());
    ring2.material.opacity = 0.3;
    ring2.rotation.x = Math.PI / 1.7;
    this.crown.add(ring2);
    const shardGeo = new THREE.OctahedronGeometry(0.075, 0);
    this.shards = [];
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Mesh(shardGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? 0x8fe6ff : 0xffd79a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      s.userData.a = (i / 7) * Math.PI * 2;
      s.userData.r = 0.95 + (i % 2) * 0.18;
      this.crown.add(s);
      this.shards.push(s);
    }
    this.crown.position.y = 2.85;
    this.group.add(this.crown);

    const orb = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex, color: 0xfff2d6, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    orb.scale.setScalar(1.9);
    orb.position.y = 0;
    this.crown.add(orb);

    this.group.position.set(0, 1.15, 0);
    this.targetX = 0;
    this.x = 0;
    this.baseY = 1.15;
  }

  setLog(log) {
    this.log = log;
    const l = Math.max(1, log);
    const count = Math.floor(clamp(380 + (l - 1) * 168, 380, this.N));
    this.points.geometry.setDrawRange(0, count);
    this.spread = clamp(0.62 + Math.log10(1 + l) * 0.36, 0.62, 2.05);
    this.mat.uniforms.uSpread.value = this.spread;
    const cs = clamp(0.42 + l * 0.013, 0.42, 1.0);
    this.halo.scale.setScalar(3.6 + this.spread * 1.5);
    this.crown.scale.setScalar(cs);
    this.crown.position.y = 2.5 + this.spread * 0.34;
  }

  setX(x) { this.targetX = x; }

  impact(strength = 1) {
    this.pulse = Math.min(1.4, this.pulse + strength);
  }

  update(dt, time, opts = {}) {
    this.time = time;
    this.pulse = Math.max(0, this.pulse - dt * 3.0);
    const fever = opts.fever || 0;
    this.fever = damp(this.fever, fever, 4, dt);
    const rate = opts.home ? 3.0 : 13.5;
    this.x = damp(this.x, this.targetX, rate, dt);
    const lean = clamp((this.targetX - this.x) * 0.18 + (opts.lean || 0), -0.7, 0.7);
    const bob = Math.sin(time * 1.2) * 0.06 + Math.sin(time * 0.53) * 0.03;
    this.group.position.x = this.x;
    this.group.position.y = 1.15 + bob + this.pulse * 0.06;
    this.group.rotation.y = Math.sin(time * 0.3) * 0.04 + (opts.home ? time * 0.06 : 0);
    this.group.rotation.z = -lean * 0.09;

    const u = this.mat.uniforms;
    u.uTime.value = time;
    u.uDpr.value = this.world.dpr;
    u.uPulse.value = this.pulse;
    u.uFever.value = this.fever;
    u.uLean.value = opts.home ? 0 : lean;
    u.uOpacity.value = opts.home ? 0.95 : 1;
    this.halo.material.opacity = 0.085 + this.fever * 0.11 + this.pulse * 0.08;
    this.halo.scale.setScalar((3.6 + this.spread * 1.5) * (1 + this.pulse * 0.1));
    this.halo.position.x = -lean * 0.2;
    this.pool.position.x = -lean * 0.12;
    this.pool.scale.set((6.4 + this.spread * 2.0) * (1 + this.pulse * 0.12), 8.5 + this.spread * 1.6, 1);
    this.pool.material.opacity = (0.16 + this.fever * 0.12 + this.pulse * 0.06) * (opts.home ? 0.85 : 1);
    this.pool.material.color.copy(this.mat.uniforms.uColorA.value);

    const spin = time * (0.35 + this.fever * 0.8);
    this.crown.rotation.y = spin;
    this.crown.rotation.z = Math.sin(time * 0.4) * 0.08;
    this.crown.position.x = -lean * 0.5;
    this.crown.position.y = (2.5 + this.spread * 0.34) + Math.sin(time * 1.1) * 0.08;
    const cr = this.crown.scale.x;
    this.shards.forEach((s, i) => {
      const a = s.userData.a + time * (0.4 + this.fever * 0.7) * (i % 2 ? 1 : -1);
      s.position.set(Math.cos(a) * s.userData.r, Math.sin(time * 1.3 + i) * 0.14, Math.sin(a) * s.userData.r);
      s.rotation.x = time * 0.6 + i;
      s.rotation.y = time * 0.9 + i;
      s.material.opacity = 0.6 + 0.4 * Math.sin(time * 2 + i);
      s.scale.setScalar((0.8 + Math.sin(time * 1.7 + i) * 0.2) / Math.max(0.55, cr));
    });
  }

  setDepth(d) {
    this.mat.uniforms.uColorA.value.set(d.tint);
    this.mat.uniforms.uColorB.value.set(d.accent);
    this.halo.material.color.set(d.tint);
  }
}
