import * as THREE from 'three';

const MAX = 1400;

const RING_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uProgress, uSeed;
void main(){
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  float ang = atan(p.y, p.x);
  float band = smoothstep(0.08, 0.0, abs(r - 0.72)) + smoothstep(0.26, 0.0, abs(r - 0.86)) * 0.35;
  float flick = 0.75 + 0.25 * sin(ang * 18.0 + uSeed * 9.0 + uProgress * 6.0);
  float fade = pow(1.0 - uProgress, 1.6);
  float a = band * flick * fade;
  gl_FragColor = vec4(uColor * a * 1.8, a);
}
`;

export class Fx {
  constructor(world) {
    this.world = world;
    this.time = 0;
    this.pos = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 3);
    this.size = new Float32Array(MAX);
    this.life = new Float32Array(MAX);
    this.ttl = new Float32Array(MAX);
    this.alive = 0;
    this.cursor = 0;
    this.gravity = new Float32Array(MAX);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uDpr: { value: 1 }, uTime: { value: 0 } },
      vertexShader: /* glsl */`
        attribute vec3 aColor; attribute float aSize; attribute float aLife;
        uniform float uDpr;
        varying vec3 vColor; varying float vLife;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uDpr * (210.0 / max(0.5, -mv.z)) * (0.35 + aLife * 0.9), 1.0, 42.0);
          vColor = aColor; vLife = aLife;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vColor; varying float vLife;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          if(d > 0.5) discard;
          float core = smoothstep(0.5, 0.0, d);
          float a = pow(core, 1.7) * vLife;
          gl_FragColor = vec4(vColor * (1.3 + core), a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 12;
    world.scene.add(this.points);
    g.setDrawRange(0, 0);

    this.rings = [];
    const baseGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color('#ffc46b') }, uProgress: { value: 0 }, uSeed: { value: Math.random() } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: RING_FRAG,
        transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false,
      });
      const m = new THREE.Mesh(baseGeo, mat);
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 11;
      world.scene.add(m);
      this.rings.push({ mesh: m, mat, t: 1, dur: 1, r: 3, active: false });
    }
    this.bufferDirty = false;
  }

  spawn(pos, color, opts = {}) {
    const {
      count = 16, speed = 4, spread = 0.6, up = 1.2, size = 2.2, ttl = 1.1, gravity = -2.2, dir = null,
    } = opts;
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const k = this.cursor;
      this.cursor = (this.cursor + 1) % MAX;
      this.pos[k * 3] = pos.x + (Math.random() - 0.5) * spread;
      this.pos[k * 3 + 1] = pos.y + (Math.random() - 0.5) * spread;
      this.pos[k * 3 + 2] = pos.z + (Math.random() - 0.5) * spread;
      const vx = dir ? dir.x + (Math.random() - 0.5) * speed : (Math.random() - 0.5) * speed * 2;
      const vy = dir ? dir.y + (Math.random() - 0.2) * speed * 0.7 : Math.random() * speed * 0.8 + up;
      const vz = dir ? dir.z + (Math.random() - 0.5) * speed : (Math.random() - 0.5) * speed;
      this.vel[k * 3] = vx;
      this.vel[k * 3 + 1] = vy;
      this.vel[k * 3 + 2] = vz;
      const tint = 0.75 + Math.random() * 0.45;
      this.col[k * 3] = c.r * tint;
      this.col[k * 3 + 1] = c.g * tint;
      this.col[k * 3 + 2] = c.b * tint;
      this.size[k] = size * (0.5 + Math.random() * 0.9);
      this.life[k] = 1;
      this.ttl[k] = ttl * (0.6 + Math.random() * 0.7);
      this.gravity[k] = gravity;
      this.alive = Math.min(MAX, this.alive + 1);
    }
    this.bufferDirty = true;
  }

  burst(pos, color, strength = 1) {
    this.spawn(pos, color, {
      count: Math.floor(18 + strength * 22), speed: 4 + strength * 5, spread: 0.5,
      up: 1.8, size: 2.4, ttl: 1.1, gravity: -2.4,
    });
    this.spawn(pos, '#ffffff', { count: 8, speed: 2.4, spread: 0.3, up: 0.8, size: 1.6, ttl: 0.6, gravity: -1 });
  }

  rain(color, center = new THREE.Vector3(0, 8, 0)) {
    this.spawn(center, color, { count: 60, speed: 5, spread: 14, up: -1, size: 2, ttl: 2.6, gravity: -5 });
  }

  ring(pos, color, radius = 4, dur = 0.8, tilt = 0) {
    const r = this.rings.find((x) => !x.active) || this.rings[0];
    r.active = true;
    r.t = 0;
    r.dur = dur;
    r.r = radius;
    r.mesh.position.copy(pos);
    r.mesh.visible = true;
    r.mat.uniforms.uColor.value.set(color);
    r.mat.uniforms.uSeed.value = Math.random();
    r.mat.uniforms.uProgress.value = 0;
    r.tilt = tilt;
    return r;
  }

  update(dt, time, camera) {
    this.time = time;
    this.mat.uniforms.uDpr.value = this.world.dpr;
    this.mat.uniforms.uTime.value = time;
    let maxAlive = 0;
    let dirty = this.bufferDirty;
    for (let k = 0; k < MAX; k++) {
      if (this.life[k] <= 0) continue;
      const nl = this.life[k] - dt / this.ttl[k];
      if (nl <= 0) { this.life[k] = 0; dirty = true; continue; }
      this.life[k] = nl;
      const i = k * 3;
      this.vel[i] *= 1 - dt * 1.6;
      this.vel[i + 1] += this.gravity[k] * dt;
      this.vel[i + 1] *= 1 - dt * 0.9;
      this.vel[i + 2] *= 1 - dt * 1.6;
      this.pos[i] += this.vel[i] * dt;
      this.pos[i + 1] += this.vel[i + 1] * dt;
      this.pos[i + 2] += this.vel[i + 2] * dt;
      maxAlive = k + 1;
      dirty = true;
    }
    if (dirty) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.aLife.needsUpdate = true;
      this.geo.attributes.aColor.needsUpdate = true;
      this.geo.attributes.aSize.needsUpdate = true;
      this.bufferDirty = false;
    }
    this.geo.setDrawRange(0, Math.max(1, maxAlive));

    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt / r.dur;
      if (r.t >= 1) { r.active = false; r.mesh.visible = false; continue; }
      const p = r.t;
      const s = r.r * (0.36 + p * 1.7);
      r.mesh.scale.set(s, s, 1);
      r.mat.uniforms.uProgress.value = p;
      if (camera) {
        r.mesh.quaternion.copy(camera.quaternion);
        r.mesh.rotateZ(r.tilt || 0);
      }
    }
  }
}
