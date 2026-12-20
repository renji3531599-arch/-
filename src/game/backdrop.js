import * as THREE from 'three';

const NOISE = /* glsl */`
vec2 hash2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return -1.0 + 2.0 * fract(sin(p) * 43758.5453123); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(dot(hash2(i), f), dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
             mix(dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i = 0; i < 3; i++){ v += a * noise(p); p *= 2.07; a *= 0.55; } return v; }
`;

export class Backdrop {
  constructor(world) {
    this.world = world;
    this.scene = world.scene;
    this.time = 0;
    this.speed = 0;
    this.mode = 'home';
    this.depth = null;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this._buildStars();
    this._buildNebulae();
    this._buildRidges();
    this._buildArches();
    this._buildDust();
    this._buildBeacon();
  }

  _buildStars() {
    const N = 2200;
    const pos = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const phase = new Float32Array(N);
    const tint = new Float32Array(N);
    const rand = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < N; i++) {
      const r = rand(220, 460);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(rand(-0.35, 1));
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.cos(phi) * r * 0.85 + 30;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r - 80;
      size[i] = rand(0.6, 2.8);
      phase[i] = Math.random() * 20;
      tint[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
    this.starMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uDpr: { value: 1 },
        uA: { value: new THREE.Color('#ffe6bf') }, uB: { value: new THREE.Color('#9fe8ff') },
        uOpacity: { value: 1 },
      },
      vertexShader: /* glsl */`
        attribute float aSize; attribute float aPhase; attribute float aTint;
        uniform float uTime, uDpr;
        varying float vA; varying float vTint;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.55 + 0.45 * sin(uTime * 0.55 + aPhase * 2.3);
          vA = tw;
          vTint = aTint;
          gl_PointSize = aSize * uDpr * (0.65 + tw * 0.55);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uA, uB; uniform float uOpacity;
        varying float vA; varying float vTint;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if(d > 0.5) discard;
          float core = smoothstep(0.5, 0.0, d);
          vec3 col = mix(uA, uB, vTint);
          gl_FragColor = vec4(col * core * vA * uOpacity, core * vA * uOpacity);
        }`,
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.stars = new THREE.Points(g, this.starMat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -10;
    this.group.add(this.stars);
  }

  _buildNebulae() {
    this.nebulaGroup = new THREE.Group();
    const defs = [
      { z: -290, y: 30, w: 700, h: 380, seed: 1.3, op: 0.9, colorIdx: 0 },
      { z: -380, y: 2, w: 860, h: 430, seed: 7.1, op: 0.62, colorIdx: 1 },
      { z: -240, y: 10, w: 520, h: 260, seed: 3.8, op: 0.3, colorIdx: 1 },
    ];
    this.nebulaMats = [];
    for (const d of defs) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 }, uSeed: { value: d.seed }, uOpacity: { value: d.op },
          uC1: { value: new THREE.Color('#2a1b52') },
          uC2: { value: new THREE.Color('#0b4148') },
          uC3: { value: new THREE.Color('#e8c088') },
        },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: NOISE + /* glsl */`
          uniform float uTime, uSeed, uOpacity;
          uniform vec3 uC1, uC2, uC3;
          varying vec2 vUv;
          void main(){
            vec2 p = vUv * vec2(2.4, 1.3) + uSeed;
            float t = uTime * 0.012;
            float n1 = fbm(p + vec2(t, -t * 0.6));
            float n2 = fbm(p * 1.8 - vec2(t * 1.3, t * 0.4) + n1 * 1.2);
            float mask = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x)
                       * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
            float d = clamp(n2 * 0.5 + 0.5 + n1 * 0.22, 0.0, 1.0);
            float dust = smoothstep(0.34, 0.92, d);
            vec3 col = mix(uC1, uC2, smoothstep(0.15, 0.95, n1 * 0.5 + 0.5));
            col = mix(col, uC3, smoothstep(0.66, 1.0, d) * 0.4);
            float a = mask * dust * uOpacity * 1.35;
            gl_FragColor = vec4(col * a, a);
          }`,
        transparent: true, depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending, toneMapped: false,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h), mat);
      m.position.set(0, d.y, d.z);
      m.renderOrder = -9;
      m.frustumCulled = false;
      this.nebulaGroup.add(m);
      this.nebulaMats.push(mat);
    }
    this.group.add(this.nebulaGroup);
  }

  _buildRidges() {
    const count = 34;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x141225, roughness: 0.55, metalness: 0.7, envMapIntensity: 1.5 });
    this.ridge = new THREE.InstancedMesh(geo, mat, count);
    this.ridge.frustumCulled = false;
    this.ridgeData = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const d = {
        x: side * (15 + Math.random() * 34),
        z: 8 - Math.random() * 300,
        w: 1.6 + Math.random() * 5.5,
        h: 6 + Math.random() * 42,
        rot: Math.random() * Math.PI,
        side,
      };
      this.ridgeData.push(d);
      dummy.position.set(d.x, d.h * 0.5 - 1.5, d.z);
      dummy.scale.set(d.w, d.h, d.w * (0.6 + Math.random() * 1.2));
      dummy.rotation.y = d.rot;
      dummy.updateMatrix();
      this.ridge.setMatrixAt(i, dummy.matrix);
    }
    this.ridge.instanceMatrix.needsUpdate = true;
    this.ridge.renderOrder = -5;
    this.group.add(this.ridge);

    const glowGeo = new THREE.OctahedronGeometry(0.22, 0);
    this.ridgeGlowMat = new THREE.MeshBasicMaterial({ color: 0xffcf8a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.ridgeGlow = new THREE.InstancedMesh(glowGeo, this.ridgeGlowMat, count);
    this.ridgeGlow.frustumCulled = false;
    this.ridgeGlow.renderOrder = -4;
    for (let i = 0; i < count; i++) {
      const d = this.ridgeData[i];
      dummy.position.set(d.x, d.h - 1.2, d.z);
      dummy.scale.setScalar(0.7 + Math.random() * 1.6);
      dummy.rotation.set(Math.random(), Math.random(), 0);
      dummy.updateMatrix();
      this.ridgeGlow.setMatrixAt(i, dummy.matrix);
    }
    this.ridgeGlow.instanceMatrix.needsUpdate = true;
    this.group.add(this.ridgeGlow);
  }

  _buildArches() {
    this.arches = [];
    const geo = new THREE.TorusGeometry(10.5, 0.055, 6, 96);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe8c088, transparent: true, opacity: 0.18,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(0, 4.2, -40 - i * 55);
      m.renderOrder = 4;
      this.group.add(m);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(10.9, 0.012, 4, 96), mat.clone());
      inner.material.opacity = 0.1;
      inner.position.copy(m.position);
      this.group.add(inner);
      this.arches.push({ m, inner, mat: m.material, mat2: inner.material });
    }
  }

  _buildDust() {
    const N = 260;
    const pos = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const phase = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30;
      pos[i * 3 + 1] = Math.random() * 14 - 1;
      pos[i * 3 + 2] = 10 - Math.random() * 90;
      size[i] = 0.5 + Math.random() * 1.8;
      phase[i] = Math.random() * 30;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    this.dustMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uDpr: { value: 1 }, uColor: { value: new THREE.Color('#ffe6bf') }, uOpacity: { value: 0.5 } },
      vertexShader: /* glsl */`
        attribute float aSize; attribute float aPhase;
        uniform float uTime, uDpr;
        varying float vA;
        void main(){
          vec3 p = position;
          p.y += sin(uTime * 0.35 + aPhase) * 0.6;
          p.x += sin(uTime * 0.22 + aPhase * 1.7) * 1.2;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vA = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 0.7 + aPhase * 3.1));
          gl_PointSize = aSize * uDpr * (90.0 / max(1.0, -mv.z));
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uOpacity;
        varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          if(d > 0.5) discard;
          float a = smoothstep(0.5, 0.0, d) * vA * uOpacity;
          gl_FragColor = vec4(uColor * a, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.dust = new THREE.Points(g, this.dustMat);
    this.dust.frustumCulled = false;
    this.group.add(this.dust);
  }

  _buildBeacon() {
    const group = new THREE.Group();
    group.position.set(0, 7.2, -240);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#ffe3b0') }, uPower: { value: 0.6 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: NOISE + /* glsl */`
        uniform float uTime; uniform vec3 uColor; uniform float uPower;
        varying vec2 vUv;
        void main(){
          vec2 p = vUv - 0.5;
          float r = length(p) * 2.0;
          float ang = atan(p.y, p.x);
          float rays = 0.5 + 0.5 * sin(ang * 14.0 + uTime * 0.4);
          float halo = exp(-r * 4.2) * 0.9 + exp(-r * 9.0) * 0.6;
          float ring = smoothstep(0.02, 0.0, abs(r - 0.42)) * 0.5;
          float a = (halo + ring * rays) * uPower;
          gl_FragColor = vec4(uColor * a, a);
        }`,
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(54, 54), mat);
    group.add(m);
    this.beacon = group;
    this.beaconMat = mat;
    this.group.add(group);
  }

  setDepth(d) {
    this.depth = d;
    this.starMat.uniforms.uA.value.set(d.star);
    this.starMat.uniforms.uB.value.set(d.accent);
    this.starMat.uniforms.uOpacity.value = 1;
    this.ridgeGlowMat.color.set(d.tint);
    this.arches.forEach((a) => { a.mat.color.set(d.tint); a.mat2.color.set(d.accent); });
    this.dustMat.uniforms.uColor.value.set(d.star);
    this.beaconMat.uniforms.uColor.value.set(d.tint);
    const cols = [d.nebula[0], d.nebula[1], d.nebula[2]];
    this.nebulaMats.forEach((m, i) => {
      m.uniforms.uC1.value.set(cols[i % 3]);
      m.uniforms.uC2.value.set(cols[(i + 1) % 3]);
      m.uniforms.uC3.value.set(d.tint);
    });
  }

  setMode(mode) {
    this.mode = mode;
    this.nebulaGroup.visible = true;
  }

  update(dt, speed, progress, fever) {
    this.time += dt;
    this.speed = speed;
    this.starMat.uniforms.uTime.value = this.time;
    this.starMat.uniforms.uDpr.value = this.world.dpr;
    this.dustMat.uniforms.uTime.value = this.time;
    this.dustMat.uniforms.uDpr.value = this.world.dpr;
    this.nebulaMats.forEach((m) => { m.uniforms.uTime.value = this.time; });
    this.beaconMat.uniforms.uTime.value = this.time;
    this.beaconMat.uniforms.uPower.value = 0.35 + progress * 1.4 + fever * 0.3;
    this.beacon.position.z = -240 + progress * 34;
    this.beacon.scale.setScalar(0.8 + progress * 1.2);

    this.stars.rotation.y = Math.sin(this.time * 0.02) * 0.02;
    this.stars.position.x = -this.world.swarmX * 0.03;

    const advancing = this.mode === 'run';
    const move = advancing ? speed * 0.28 : 0;
    if (advancing) {
      const dummy = new THREE.Object3D();
      for (let i = 0; i < this.ridgeData.length; i++) {
        const d = this.ridgeData[i];
        d.z += move * dt;
        if (d.z > 30) {
          d.z -= 320;
          d.x = (i % 2 === 0 ? -1 : 1) * (15 + Math.random() * 34);
          d.w = 1.6 + Math.random() * 5.5;
          d.h = 6 + Math.random() * 42;
          d.iScale = 0.6 + Math.random() * 1.2;
        }
        dummy.position.set(d.x, d.h * 0.5 - 1.5, d.z);
        dummy.scale.set(d.w, d.h, d.w * (d.iScale || 1));
        dummy.rotation.y = d.rot;
        dummy.updateMatrix();
        this.ridge.setMatrixAt(i, dummy.matrix);
        dummy.position.set(d.x, d.h - 1.2, d.z);
        dummy.scale.setScalar(0.7);
        dummy.rotation.set(0, this.time * 0.2 + i, 0);
        dummy.updateMatrix();
        this.ridgeGlow.setMatrixAt(i, dummy.matrix);
      }
      this.ridge.instanceMatrix.needsUpdate = true;
      this.ridgeGlow.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < this.arches.length; i++) {
        const a = this.arches[i];
        a.m.position.z += speed * 0.9 * dt;
        a.inner.position.z = a.m.position.z;
        if (a.m.position.z > 18) {
          a.m.position.z -= 220;
          a.inner.position.z = a.m.position.z;
        }
        a.m.rotation.z = Math.sin(this.time * 0.1 + i) * 0.08;
        a.inner.rotation.z = a.m.rotation.z;
      }
    }

    const feverAmt = fever || 0;
    this.nebulaMats.forEach((m, i) => {
      m.uniforms.uOpacity.value = (i === 0 ? 0.9 : i === 1 ? 0.62 : 0.45) * (1 + feverAmt * 0.5);
    });
  }

  dispose() {}
}
