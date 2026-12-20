// ---------------------------------------------------------------
// swarm — the player mass: core, orbiting motes, comet tail, aura
// ---------------------------------------------------------------
import * as THREE from 'three';
import { softDot } from './textures';
import { MAG_COLORS_SAFE } from './swarmconst';
import { magTier } from '../core/util';

const TAIL_TEX = (() => {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const g = c.getContext('2d')!;
  // image top = apex (v1) → transparent tip; image bottom = base (v0) → bright at the core
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.45, 'rgba(150,235,255,.28)');
  grad.addColorStop(1, 'rgba(140,200,255,.85)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

export class Swarm {
  group = new THREE.Group();
  private core: THREE.Mesh;
  private coreMat: THREE.MeshStandardMaterial;
  private glow: THREE.Sprite;
  private glowMat: THREE.SpriteMaterial;
  private tail: THREE.Mesh;
  private tailMat: THREE.MeshBasicMaterial;
  private layers: { mesh: THREE.InstancedMesh; speed: number; spin: THREE.Vector3 }[] = [];
  private dummy = new THREE.Object3D();
  private radius = 0.62;
  private flash = 0;
  private baseEmissive = new THREE.Color(0x76e6ff);
  private targetEmissive = new THREE.Color(0x76e6ff);
  private pulse = 0;

  constructor() {
    // core
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: this.baseEmissive,
      emissiveIntensity: 1.25,
      roughness: 0.18,
      metalness: 0.1,
      flatShading: true,
    });
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), this.coreMat);
    this.core.position.y = 0;
    this.group.add(this.core);

    // aura sprite
    this.glowMat = new THREE.SpriteMaterial({
      map: softDot(0.12),
      color: 0x9be9ff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.scale.setScalar(2.6);
    this.group.add(this.glow);

    // comet tail (points toward -z, i.e. back to the camera)
    this.tailMat = new THREE.MeshBasicMaterial({
      map: TAIL_TEX,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const tailGeo = new THREE.ConeGeometry(1, 1, 18, 1, true);
    tailGeo.translate(0, 0.5, 0); // base at origin, apex at +y
    this.tail = new THREE.Mesh(tailGeo, this.tailMat);
    this.tail.rotation.x = -Math.PI / 2; // apex -> -z (trails toward camera)
    this.group.add(this.tail);

    // three orbiting mote shells
    const moteGeo = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xdff8ff,
        emissive: 0x41f5ff,
        emissiveIntensity: 1.0,
        roughness: 0.3,
        metalness: 0.2,
        flatShading: true,
      });
      const mesh = new THREE.InstancedMesh(moteGeo, mat, 600);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      this.layers.push({
        mesh,
        speed: [0.9, -0.55, 0.32][i],
        spin: new THREE.Vector3([0.2, -0.35, 0.5][i], 1, 0),
      });
    }
    this.setPower(10, 1);
  }

  /** scale the whole visual mass with current power */
  setPower(power: number, prisms: number): void {
    const L = Math.log10(Math.max(10, power));
    const tier = magTier(power);
    this.radius = 0.46 + 0.125 * L; // 0.65 → ~3 at extreme scales
    this.core.scale.setScalar(this.radius);
    this.glow.scale.setScalar(this.radius * 3.1);
    this.tail.scale.set(this.radius * 0.72, this.radius * 3.4, this.radius * 0.72);

    const count = Math.min(1500, Math.round(16 * Math.pow(L, 1.55)));
    const shell = this.radius * 1.55;
    for (let li = 0; li < 3; li++) {
      const layer = this.layers[li];
      const frac = [0.4, 0.38, 0.22][li];
      const n = Math.max(4, Math.round(count * frac));
      layer.mesh.count = n;
      const rBase = shell * [0.75, 1.0, 1.3][li];
      for (let i = 0; i < n; i++) {
        // fibonacci-ish sphere distribution with jitter
        const y = 1 - (i / Math.max(1, n - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const th = i * 2.39996 + li * 1.7;
        const r = rBase * (0.82 + Math.random() * 0.4);
        this.dummy.position.set(Math.cos(th) * rad * r, y * r * 0.8, Math.sin(th) * rad * r);
        const s = this.radius * (0.09 + Math.random() * 0.15);
        this.dummy.scale.setScalar(s);
        this.dummy.rotation.set(Math.random() * 6.28, Math.random() * 6.28, 0);
        this.dummy.updateMatrix();
        layer.mesh.setMatrixAt(i, this.dummy.matrix);
      }
      layer.mesh.instanceMatrix.needsUpdate = true;
      const mat = layer.mesh.material as THREE.MeshStandardMaterial;
      const c = new THREE.Color(MAG_COLORS_SAFE[Math.min(tier, MAG_COLORS_SAFE.length - 1)]);
      mat.emissive.copy(c);
      mat.color.copy(c).lerp(new THREE.Color(0xffffff), 0.55);
    }
    // core / aura hue climbs the magnitude ramp
    this.baseEmissive.set(MAG_COLORS_SAFE[Math.min(tier, MAG_COLORS_SAFE.length - 1)]);
    this.glowMat.color.copy(this.baseEmissive);
    this.tailMat.color.copy(this.baseEmissive).lerp(new THREE.Color(0xffffff), 0.35);
    this.pulse = 1; // pop on change
  }

  setFlash(v: number): void {
    this.flash = v;
  }

  get parts() {
    const p: Record<string, THREE.Object3D> = { core: this.core, glow: this.glow, tail: this.tail };
    this.layers.forEach((l, i) => (p['motes' + i] = l.mesh));
    return p;
  }

  update(t: number, dt: number, lean: number, speedNorm: number): void {
    for (const l of this.layers) {
      l.mesh.rotation.y += dt * l.speed * (1 + speedNorm * 0.6);
      l.mesh.rotation.x += dt * l.speed * 0.21;
    }
    // breathing + damage flash
    this.pulse = Math.max(0, this.pulse - dt * 3);
    const breathe = 1 + Math.sin(t * 3.1) * 0.045 + this.pulse * 0.22;
    this.core.scale.setScalar(this.radius * breathe);
    this.core.rotation.y += dt * 0.6;
    this.core.rotation.x += dt * 0.23;
    const dmg = this.flash;
    const target = dmg > 0
      ? new THREE.Color(0xff4d5e)
      : this.baseEmissive;
    this.targetEmissive.copy(target);
    this.coreMat.emissive.lerp(this.targetEmissive, 1 - Math.exp(-12 * dt));
    this.coreMat.emissiveIntensity = 1.25 + this.pulse * 1.5 + dmg * 1.1;
    this.glowMat.opacity = 0.3 + this.pulse * 0.24 + Math.sin(t * 2.2) * 0.05;

    // banking + squash from steering
    const bank = -lean * 0.34;
    this.group.rotation.z += (bank - this.group.rotation.z) * (1 - Math.exp(-10 * dt));
    const sx = 1 - Math.abs(lean) * 0.16;
    const sy = 1 + Math.abs(lean) * 0.1 + this.pulse * 0.1;
    this.group.scale.set(sx, sy, 1 + speedNorm * 0.1);
    // tail stretches with speed
    this.tailMat.opacity = 0.26 + speedNorm * 0.3;
    this.tail.position.z = -this.radius * 0.4;
    this.tail.scale.y = this.radius * (3.6 + speedNorm * 3.2);
  }
}
