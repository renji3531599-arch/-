// ---------------------------------------------------------------
// props — gates, hazards, pickups (pooled, shared geometry)
// ---------------------------------------------------------------
import * as THREE from 'three';
import { gateSymbol, stripes, crystalFace, COL } from './textures';
import { TRACK_HALF } from './track';
import { rand, clamp } from '../core/util';

// ---------- shared resources ----------
const symbolCache = new Map<string, THREE.Texture>();
function symbol(label: string, positive: boolean, elite: boolean): THREE.Texture {
  const key = `${label}|${positive}|${elite}`;
  let t = symbolCache.get(key);
  if (!t) {
    t = gateSymbol(label, positive, elite);
    symbolCache.set(key, t);
  }
  return t;
}
const stripeTex = /* @__PURE__ */ stripes();
stripeTex.repeat.set(3, 1);
const crystalTex = /* @__PURE__ */ crystalFace();

const panelGeo = new THREE.PlaneGeometry(5.66, 3.1);
const postGeo = new THREE.BoxGeometry(0.2, 3.7, 0.2);
const barGeo = new THREE.BoxGeometry(6.3, 0.2, 0.2);
const blockGeo = new THREE.BoxGeometry(1, 1, 1);
const hubGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.5, 12);
const rotorGeo = new THREE.BoxGeometry(11.6, 0.62, 0.5);
const crystalGeo = new THREE.OctahedronGeometry(0.36, 0);

const matPanel = () =>
  new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: true });
const matGlow = (c: number, i = 1.5) =>
  new THREE.MeshStandardMaterial({ color: 0x0a1020, emissive: c, emissiveIntensity: i, roughness: 0.35, metalness: 0.5 });

export interface GateEffect {
  label: string; // "×2"
  mul: number;
  positive: boolean;
  elite: boolean;
}

// ---------------- Gate ----------------
export class GateSide {
  group = new THREE.Group();
  private panel: THREE.Mesh;
  private panelMat: THREE.MeshBasicMaterial;
  private posts: THREE.Mesh[] = [];
  passed = false;
  eff: GateEffect = { label: '×2', mul: 2, positive: true, elite: false };
  private collapse = 0;

  constructor(public side: -1 | 1) {
    const cx = side * (TRACK_HALF / 2 + 0.13);
    this.panel = new THREE.Mesh(panelGeo, matPanel());
    this.panelMat = this.panel.material as THREE.MeshBasicMaterial;
    this.panel.position.set(cx, 1.72, 0);
    this.panel.rotation.y = Math.PI; // face the oncoming camera
    this.group.add(this.panel);

    const col = 0x41f5ff;
    for (const px of [cx - 2.95, cx + 2.95]) {
      const p = new THREE.Mesh(postGeo, matGlow(col));
      p.position.set(px, 1.85, 0);
      this.posts.push(p);
      this.group.add(p);
    }
    const top = new THREE.Mesh(barGeo, matGlow(col, 1.1));
    top.position.set(cx, 3.7, 0);
    this.posts.push(top);
    this.group.add(top);
  }

  setEffect(e: GateEffect): void {
    this.eff = e;
    this.panelMat.map = symbol(e.label, e.positive, e.elite);
    this.panelMat.needsUpdate = true;
    this.passed = false;
    this.collapse = 0;
    this.panel.scale.setScalar(1);
    this.panel.visible = true;
    const col = e.positive ? (e.elite ? 0xffd23f : 0x41f5ff) : 0xff4d6a;
    for (const p of this.posts) (p.material as THREE.MeshStandardMaterial).emissive.setHex(col);
  }

  /** called the moment the runner crosses this side */
  cross(): void {
    this.collapse = 1;
  }

  update(dt: number, t: number, phase: number): void {
    if (this.collapse > 0) {
      this.collapse = Math.max(0, this.collapse - dt * 5.5);
      const k = this.collapse;
      this.panel.scale.set(1 + (1 - k) * 0.35, k, 1);
      (this.panelMat as THREE.MeshBasicMaterial).opacity = k;
      if (k === 0) this.panel.visible = false;
      return;
    }
    this.panel.position.y = 1.72 + Math.sin(t * 2.1 + phase) * 0.1;
  }

  reset(): void {
    this.collapse = 0;
    this.panel.visible = true;
    (this.panelMat as THREE.MeshBasicMaterial).opacity = 1;
    this.panel.scale.setScalar(1);
  }
}

export class GateRow {
  group = new THREE.Group();
  left = new GateSide(-1);
  right = new GateSide(1);
  z = 0;
  used = false;
  constructor() {
    this.group.add(this.left.group, this.right.group);
  }
  reset(z: number, eL: GateEffect, eR: GateEffect): void {
    this.z = z;
    this.used = false;
    this.group.position.z = z;
    this.left.reset();
    this.right.reset();
    this.left.setEffect(eL);
    this.right.setEffect(eR);
    this.group.visible = true;
  }
  update(dt: number, t: number): void {
    this.left.update(dt, t, 0);
    this.right.update(dt, t, 2.1);
  }
}

// ---------------- Hazards ----------------
export type HazardKind = 'blocker' | 'rotor' | 'sweeper';

export class Hazard {
  group = new THREE.Group();
  kind: HazardKind = 'blocker';
  z = 0;
  used = false;
  // params
  private gapC = 0;
  private gapW = 3.6;
  private phase = 0;
  private omega = 1.9;
  private amp = 4;
  private freq = 1.1;
  private rotor?: THREE.Group;
  private slider?: THREE.Group;
  private blockers: THREE.Mesh[] = [];
  private glow: THREE.Sprite;
  private glowMat: THREE.SpriteMaterial;

  constructor() {
    this.glowMat = new THREE.SpriteMaterial({
      map: crystalSprite(), color: 0xff4d6a, transparent: true, opacity: 0.0,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.position.y = 2.2;
    this.glow.scale.setScalar(7);
    this.group.add(this.glow);
  }

  reset(z: number, kind: HazardKind, stage: number): void {
    this.z = z;
    this.kind = kind;
    this.used = false;
    this.group.position.z = z;
    this.group.visible = true;
    // clear previous visuals (keep sprites)
    for (const c of [...this.group.children]) {
      if (c !== this.glow) this.group.remove(c);
    }
    this.blockers = [];
    this.rotor = undefined;
    this.slider = undefined;
    const diff = clamp(0.4 + stage * 0.02, 0.4, 0.9);

    if (kind === 'blocker') {
      this.gapW = rand(3.5, 4.6) * (1 - (stage > 12 ? 0.12 : 0));
      this.gapC = rand(-TRACK_HALF + this.gapW / 2 + 0.4, TRACK_HALF - this.gapW / 2 - 0.4);
      const sideW = TRACK_HALF * 2 - this.gapW;
      for (const s of [-1, 1]) {
        const w = sideW / 2;
        const m = new THREE.Mesh(blockGeo, stripeMat());
        const cx = s < 0 ? -TRACK_HALF + w / 2 : TRACK_HALF - w / 2;
        m.position.set(cx, 1.5, 0);
        m.scale.set(w - 0.1, 3, 0.7);
        this.group.add(m);
        this.blockers.push(m);
      }
      this.glowMat.opacity = 0.32;
    } else if (kind === 'rotor') {
      this.omega = rand(1.5, 1.9) + stage * 0.03;
      this.phase = rand(0, Math.PI * 2);
      const g = new THREE.Group();
      const hub = new THREE.Mesh(hubGeo, matGlow(0xff9a3d, 1.7));
      hub.rotation.x = Math.PI / 2;
      hub.position.y = 1.5;
      const bar = new THREE.Mesh(rotorGeo, stripeMat());
      bar.position.y = 1.5;
      g.add(hub, bar);
      this.rotor = g;
      this.group.add(g);
      this.glowMat.opacity = 0.22;
      void diff;
    } else {
      // sweeper: moving wall with a gap
      this.gapW = 3.9;
      this.freq = rand(0.75, 1.05);
      this.amp = TRACK_HALF - this.gapW / 2 - 0.3;
      this.phase = rand(0, Math.PI * 2);
      const g = new THREE.Group();
      const sideW = TRACK_HALF * 2 - this.gapW;
      for (const s of [-1, 1]) {
        const w = sideW / 2;
        const m = new THREE.Mesh(blockGeo, stripeMat());
        const cx = s < 0 ? -TRACK_HALF + w / 2 : TRACK_HALF - w / 2;
        m.position.set(cx, 1.5, 0);
        m.scale.set(w - 0.1, 3, 0.7);
        g.add(m);
        this.blockers.push(m);
      }
      this.slider = g;
      this.group.add(g);
      this.glowMat.opacity = 0.3;
    }
  }

  /** gap center in world x for the current time (blocker/sweeper) */
  private gapNow(t: number): number {
    if (this.kind === 'sweeper') return Math.sin(t * this.freq + this.phase) * this.amp;
    return this.gapC;
  }

  /** collision test at the hazard plane */
  hits(px: number, t: number, radius: number): boolean {
    if (this.kind === 'blocker' || this.kind === 'sweeper') {
      const c = this.gapNow(t);
      return Math.abs(px - c) > this.gapW / 2 - radius * 0.72;
    }
    // rotor: distance from the sweeping line
    const th = this.phase + t * this.omega;
    const dx = Math.cos(th), dz = Math.sin(th);
    const rx = px - 0, rz = 0; // relative to pivot at (0, z) — z cancels in-plane
    const dist = Math.abs(rx * dz - rz * dx);
    const along = Math.abs(rx * dx + rz * dz);
    return dist < 0.55 + radius * 0.6 && along < 6.4;
  }

  update(t: number): void {
    if (this.kind === 'rotor' && this.rotor) {
      this.rotor.rotation.y = -(this.phase + t * this.omega);
    } else if (this.kind === 'sweeper' && this.slider) {
      this.slider.position.x = this.gapNow(t);
    }
    this.glowMat.opacity = 0.2 + Math.abs(Math.sin(t * 6)) * 0.18;
  }
}

function stripeMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: stripeTex,
    emissiveMap: stripeTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.5,
    color: 0x1a1020,
    roughness: 0.5,
    metalness: 0.6,
  });
}

let sharedCrystalSprite: THREE.Texture | null = null;
function crystalSprite(): THREE.Texture {
  if (!sharedCrystalSprite) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,.95)');
    grad.addColorStop(0.3, 'rgba(255,120,150,.5)');
    grad.addColorStop(1, 'rgba(255,60,90,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    sharedCrystalSprite = new THREE.CanvasTexture(c);
  }
  return sharedCrystalSprite;
}

// ---------------- Pickups ----------------
export class Pickup {
  group = new THREE.Group();
  private mesh: THREE.Mesh;
  private mat: THREE.MeshStandardMaterial;
  private glow: THREE.Sprite;
  used = false;
  value = 1;
  private ph = rand(0, 6.28);
  private collected = 0; // 0 = idle, >0 = flying to player
  private target = new THREE.Vector3();

  constructor() {
    this.mat = new THREE.MeshStandardMaterial({
      map: crystalTex,
      emissiveMap: crystalTex,
      emissive: 0xffffff,
      emissiveIntensity: 1.6,
      color: 0xffffff,
      roughness: 0.2,
      metalness: 0.3,
      transparent: true,
    });
    this.mesh = new THREE.Mesh(crystalGeo, this.mat);
    this.mesh.position.y = 1.15;
    const gm = new THREE.SpriteMaterial({
      map: crystalSprite(), color: 0x41f5ff, transparent: true, opacity: 0.75,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.glow = new THREE.Sprite(gm);
    this.glow.position.y = 1.15;
    this.glow.scale.setScalar(2.4);
    this.group.add(this.mesh, this.glow);
  }

  reset(x: number, z: number, y: number, value: number): void {
    this.group.position.set(x, 0, z);
    this.mesh.position.y = y;
    this.glow.position.y = y;
    this.value = value;
    this.used = true;
    this.collected = 0;
    this.group.visible = true;
    this.mesh.scale.setScalar(1);
    this.mat.opacity = 1;
  }

  beginCollect(target: THREE.Vector3): void {
    if (this.collected) return;
    this.collected = 0.0001;
    this.target.copy(target);
  }
  get collecting(): boolean {
    return this.collected > 0;
  }

  /** returns true when fully collected (frame to award) */
  update(dt: number, t: number): boolean {
    if (!this.used) return false;
    this.mesh.rotation.y += dt * 2.4;
    this.mesh.rotation.x = Math.sin(t * 1.7 + this.ph) * 0.35;
    if (this.collected > 0) {
      this.collected = Math.min(1, this.collected + dt * 6.5);
      const k = this.collected;
      const p = this.group.position;
      p.x += (this.target.x - p.x) * (1 - Math.exp(-14 * dt));
      this.mesh.position.y += (this.target.y - this.mesh.position.y) * (1 - Math.exp(-14 * dt));
      this.glow.position.y = this.mesh.position.y;
      const s = 1 + k * 0.7;
      this.mesh.scale.setScalar(s);
      this.mat.opacity = 1 - k * k;
      this.glow.scale.setScalar(2.4 * (1 - k));
      if (k >= 1) {
        this.used = false;
        this.group.visible = false;
        return true;
      }
    } else {
      this.mesh.position.y += Math.sin(t * 3 + this.ph) * 0.006;
      this.glow.position.y = this.mesh.position.y;
    }
    return false;
  }
}
