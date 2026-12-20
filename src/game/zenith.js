import * as THREE from 'three';

const DISC_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor, uCore;
uniform float uTime, uOpen, uIntensity;
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0,0.0)), u.x), mix(hash21(i + vec2(0.0,1.0)), hash21(i + vec2(1.0,1.0)), u.x), u.y);
}
void main(){
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  float ang = atan(p.y, p.x);
  float t = uTime * 0.35;
  float swirl = noise(vec2(ang * 3.0 + t, r * 6.0 - t * 1.5)) * 0.6 + noise(vec2(ang * 7.0 - t * 1.7, r * 14.0 + t)) * 0.4;
  float core = exp(-r * 7.0) * 1.4;
  float ring = smoothstep(0.05, 0.0, abs(r - 0.52)) * 0.5 + smoothstep(0.03, 0.0, abs(r - 0.78)) * 0.6;
  float rays = pow(max(0.0, sin(ang * 16.0 + swirl * 4.0 + t * 2.0)), 6.0) * smoothstep(0.95, 0.3, r) * 0.5;
  float disc = smoothstep(0.98, 0.85, r) * (0.12 + swirl * 0.35);
  float a = (core + ring + rays + disc) * uIntensity * (0.65 + uOpen * 0.9);
  vec3 col = mix(uColor, uCore, clamp(core * 0.6 + ring * 0.4, 0.0, 1.0));
  gl_FragColor = vec4(col * a * 1.6, a);
}
`;

export class ZenithGate {
  constructor(world) {
    this.world = world;
    this.time = 0;
    this.group = new THREE.Group();
    this.group.position.set(0, 7.2, -220);
    this.group.visible = false;
    world.scene.add(this.group);

    this.discMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#ffcf8a') },
        uCore: { value: new THREE.Color('#fff7e4') },
        uTime: { value: 0 }, uOpen: { value: 0 }, uIntensity: { value: 0.8 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: DISC_FRAG,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.disc = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), this.discMat);
    this.disc.renderOrder = 6;
    this.group.add(this.disc);

    this.raysMat = this.discMat.clone();
    this.raysMat.uniforms.uIntensity.value = 0.3;
    this.raysMat.uniforms.uOpen.value = 0;
    this.rays = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), this.raysMat);
    this.rays.renderOrder = 4;
    this.group.add(this.rays);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x0b0a12, metalness: 0.95, roughness: 0.28, envMapIntensity: 1.3,
      emissive: new THREE.Color(0x2a1a08), emissiveIntensity: 0.6,
    });
    const big = new THREE.Mesh(new THREE.TorusGeometry(11.4, 0.62, 12, 120), frameMat);
    this.group.add(big);
    this.frame = big;

    this.ringMats = [];
    const ringDefs = [
      { r: 9.4, t: 0.09, c: '#ffcf8a', o: 0.8 },
      { r: 12.6, t: 0.045, c: '#8fe6ff', o: 0.45 },
      { r: 14.2, t: 0.02, c: '#ffcf8a', o: 0.25 },
    ];
    this.rings = ringDefs.map((d, i) => {
      const mat = new THREE.MeshBasicMaterial({ color: d.c, transparent: true, opacity: d.o, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const m = new THREE.Mesh(new THREE.TorusGeometry(d.r, d.t, 6, 140), mat);
      m.rotation.z = i * 0.4;
      this.group.add(m);
      this.ringMats.push(mat);
      return m;
    });

    this.shardGeo = new THREE.OctahedronGeometry(0.32, 0);
    this.shards = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(this.shardGeo, new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0x8fe6ff : 0xffd79a, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      m.userData.a = (i / 14) * Math.PI * 2;
      m.userData.r = 10 + (i % 3) * 1.6;
      this.group.add(m);
      this.shards.push(m);
    }

    this.beamMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color('#ffcf8a') }, uOpacity: { value: 0.18 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity, uTime;
        void main(){
          float x = abs(vUv.x - 0.5) * 2.0;
          float beam = exp(-x * x * 30.0) * smoothstep(0.0, 0.25, vUv.y) * (0.35 + 0.65 * smoothstep(1.0, 0.4, vUv.y));
          beam *= 0.75 + 0.25 * sin(vUv.y * 22.0 - uTime * 2.0);
          gl_FragColor = vec4(uColor * beam * uOpacity, beam * uOpacity);
        }`,
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(120, 260), this.beamMat);
    this.beam.position.set(0, -120, -10);
    this.group.add(this.beam);

    this.open = 0;
    this.targetOpen = 0;
    this.intensity = 0.7;
  }

  setDepth(d) {
    this.discMat.uniforms.uColor.value.set(d.tint);
    this.raysMat.uniforms.uColor.value.set(d.accent);
    this.beamMat.uniforms.uColor.value.set(d.tint);
    this.ringMats.forEach((m, i) => m.color.set(i === 1 ? d.accent : d.tint));
  }

  show(z) {
    this.group.visible = true;
    this.group.position.z = z;
  }

  hide() { this.group.visible = false; this.open = 0; this.targetOpen = 0; }

  setIntensity(v) { this.intensity = v; }

  update(dt, time) {
    if (!this.group.visible) return;
    this.time = time;
    this.open += (this.targetOpen - this.open) * Math.min(1, dt * 2.2);
    this.discMat.uniforms.uTime.value = time;
    this.discMat.uniforms.uOpen.value = this.open;
    this.discMat.uniforms.uIntensity.value = this.intensity;
    this.raysMat.uniforms.uTime.value = time * 0.7;
    this.raysMat.uniforms.uOpen.value = this.open;
    this.raysMat.uniforms.uIntensity.value = this.intensity * 0.55;
    this.beamMat.uniforms.uTime.value = time;
    this.beamMat.uniforms.uOpacity.value = 0.06 + this.open * 0.22;

    this.rings[0].rotation.z = time * 0.06;
    this.rings[1].rotation.z = -time * 0.09;
    this.rings[2].rotation.z = time * 0.15;
    this.rays.rotation.z = time * 0.01;
    this.rays.scale.setScalar(1 + this.open * 0.3 + Math.sin(time * 0.7) * 0.02);
    this.disc.scale.setScalar(0.9 + this.open * 0.25 + Math.sin(time * 0.8) * 0.015);
    this.frame.rotation.z = time * 0.02;
    this.shards.forEach((s, i) => {
      const a = s.userData.a + time * (0.12 + this.open * 0.3) * (i % 2 ? 1 : -1);
      const rr = s.userData.r * (1 + this.open * 0.35);
      s.position.set(Math.cos(a) * rr, Math.sin(a) * rr, Math.sin(time + i) * 1.2);
      s.rotation.set(time * 0.5 + i, time * 0.7, 0);
      s.material.opacity = 0.55 + 0.45 * Math.sin(time * 2 + i * 1.3);
    });
  }
}
