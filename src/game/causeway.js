import * as THREE from 'three';

const FRAG = /* glsl */`
precision highp float;
varying vec3 vWorld;
uniform vec3 uBase, uGlow, uAccent, uFog;
uniform float uTime, uSpeed, uProgress, uFever;

float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

void main(){
  float x = vWorld.x;
  float z = -vWorld.z + 8.0;
  vec3 col = uBase;

  // layered stone grain: coarse slabs + fine dust
  float n = hash21(floor(vec2(x * 1.5, z * 0.7)));
  float fine = hash21(floor(vec2(x * 7.0, z * 5.0)));
  col += uBase * n * 0.55;
  col += uBase * fine * 0.25;
  col += uAccent * 0.006 * (0.5 + 0.5 * sin(z * 0.9 + x * 2.0));

  // broad polished sheen down the middle
  float sheen = exp(-pow(x * 0.09, 2.0)) * 0.032;
  col += uGlow * sheen * (0.7 + 0.3 * sin(z * 0.04 - uTime * 0.6)) * (1.0 + 0.8 * smoothstep(40.0, -20.0, z));

  // reflected zenith column
  float colGlow = exp(-pow(x * 0.42, 2.0)) * (0.026 + uFever * 0.05);
  col += mix(uGlow, uAccent, 0.35) * colGlow * (0.65 + 0.35 * sin(z * 0.02 - uTime * 0.35));

  // edge light bands
  float edgeD = abs(abs(x) - 8.9);
  col += uGlow * smoothstep(0.20, 0.0, edgeD) * 0.10;
  col += uAccent * smoothstep(0.9, 0.0, edgeD) * 0.014;

  // embedded star dust in the stone
  vec2 cell = floor(vec2(x * 5.0, z * 5.0));
  vec2 jit = vec2(hash21(cell), hash21(cell + 17.0));
  float dotD = length(fract(vec2(x * 5.0, z * 5.0)) - (0.3 + jit * 0.4));
  float emb = smoothstep(0.16, 0.0, dotD) * step(0.955, hash21(cell + 3.7));
  emb *= 0.55 + 0.45 * sin(uTime * 1.6 + jit.x * 24.0);
  col += mix(uAccent, uGlow, jit.y) * emb * 0.95;

  // lane guides
  float laneD = abs(abs(x) - 2.85);
  float pulse = 0.55 + 0.45 * sin(z * 0.5 - uTime * 3.4);
  float lane = smoothstep(0.065, 0.0, laneD) * pulse;
  col += uGlow * lane * 0.22;
  float laneWide = exp(-pow(laneD * 1.3, 2.0)) * 0.02;
  col += uGlow * laneWide;

  // central seam
  float seam = smoothstep(0.03, 0.0, abs(x)) * (0.6 + 0.4 * sin(z * 0.35 + uTime * 1.2));
  col += uAccent * seam * 0.10;

  // transverse ribs
  float ribZ = abs(fract(z / 9.0) - 0.5) * 9.0;
  float rib = smoothstep(0.09, 0.0, ribZ) * step(0.0, z);
  col += uGlow * rib * 0.045;

  // running star streaks
  float sid = floor(x * 0.9 + 12.0);
  float sz = fract(z * 0.11 + uTime * (0.55 + uSpeed * 0.045) + hash21(vec2(sid, 3.0)) * 10.0);
  float streak = smoothstep(0.985, 1.0, sz) * smoothstep(0.55, 0.0, abs(x - (hash21(vec2(sid, 7.0)) - 0.5) * 34.0));
  col += mix(uGlow, uAccent, hash21(vec2(sid, 9.0))) * streak * 0.5;

  // outer darkness — no hard border, melt into the void
  float edgeFade = smoothstep(21.0, 8.4, abs(x));
  col *= edgeFade;

  // depth fog
  float fog = 1.0 - exp(-pow(max(0.0, z) * 0.0125, 2.0));
  col = mix(col, uFog, fog);

  // near fade to avoid hard camera cut
  col *= smoothstep(-26.0, 2.0, z);

  // fever heat
  col += uGlow * uFever * 0.025 * exp(-pow(x * 0.1, 2.0));

  gl_FragColor = vec4(col, 1.0);
}
`;

export class Causeway {
  constructor(world) {
    this.world = world;
    this.time = 0;
    const geo = new THREE.PlaneGeometry(44, 420, 1, 1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uBase: { value: new THREE.Color('#0b0912') },
        uGlow: { value: new THREE.Color('#e8c088') },
        uAccent: { value: new THREE.Color('#8fe6ff') },
        uFog: { value: new THREE.Color('#070610') },
        uTime: { value: 0 },
        uSpeed: { value: 14 },
        uProgress: { value: 0 },
        uFever: { value: 0 },
      },
      vertexShader: `varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: FRAG,
      depthWrite: true,
      fog: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(0, 0, -170);
    this.mesh.receiveShadow = false;
    this.world.scene.add(this.mesh);

    // rails
    this.rails = [];
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.07, 400),
        new THREE.MeshBasicMaterial({ color: 0xe8c088, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(side * 8.9, 0.012, -160);
      m.renderOrder = 2;
      this.world.scene.add(m);
      this.rails.push(m);
    }
  }

  setDepth(d) {
    this.mat.uniforms.uBase.value.set(d.track);
    this.mat.uniforms.uGlow.value.set(d.tint);
    this.mat.uniforms.uAccent.value.set(d.accent);
    this.mat.uniforms.uFog.value.set(d.fog);
    this.rails.forEach((r) => r.material.color.set(d.tint));
  }

  update(dt, speed, progress, fever) {
    this.time += dt;
    const u = this.mat.uniforms;
    u.uTime.value = this.time;
    u.uSpeed.value = speed;
    u.uProgress.value = progress;
    u.uFever.value = fever || 0;
    this.rails.forEach((r) => { r.material.opacity = 0.16 + (fever || 0) * 0.2; });
  }
}
