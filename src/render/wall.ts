// ---------------------------------------------------------------
// wall — the break barrier at the end of every stage
// ---------------------------------------------------------------
import * as THREE from 'three';
import { NumberPanel, stripes } from './textures';
import { fmtBig } from '../core/util';

const stripeTex = stripes();
stripeTex.repeat.set(4, 1);

export class Wall {
  group = new THREE.Group();
  z: number;
  hp: number;
  maxHp: number;
  cols: number;
  rows: number;
  broken = false;
  breaking = false;
  private seg: THREE.InstancedMesh;
  private segAlive: boolean[] = [];
  private segPos: THREE.Vector3[] = [];
  private segVel: THREE.Vector3[] = [];
  private segSpin: THREE.Vector3[] = [];
  private dummy = new THREE.Object3D();
  private panel: THREE.Mesh;
  private panelMat: THREE.MeshBasicMaterial;
  private num: NumberPanel;
  private frame: THREE.Mesh[] = [];
  private destroyedCount = 0;
  readonly segCount: number;

  constructor(z: number, hp: number, boss: boolean) {
    this.z = z;
    this.hp = hp;
    this.maxHp = hp;
    this.cols = boss ? 10 : 8;
    this.rows = boss ? 4 : 3;
    this.segCount = this.cols * this.rows;
    this.group.position.z = z;

    const cw = 12.4 / this.cols;
    const ch = (boss ? 4.3 : 3.3) / this.rows;
    const geo = new THREE.BoxGeometry(cw - 0.07, ch - 0.07, 0.72);
    const mat = new THREE.MeshStandardMaterial({
      map: stripeTex,
      color: boss ? 0x2a1420 : 0x141a30,
      emissive: boss ? 0xff5a2e : 0x3d5bff,
      emissiveIntensity: 0.4,
      roughness: 0.42,
      metalness: 0.72,
    });
    this.seg = new THREE.InstancedMesh(geo, mat, this.segCount);
    this.seg.frustumCulled = false;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c;
        const x = -6.2 + cw / 2 + c * cw;
        const y = ch / 2 + r * ch;
        this.segPos.push(new THREE.Vector3(x, y, 0));
        this.segVel.push(new THREE.Vector3());
        this.segSpin.push(new THREE.Vector3());
        this.segAlive.push(true);
        this.dummy.position.set(x, y, 0);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.seg.setMatrixAt(i, this.dummy.matrix);
      }
    }
    this.seg.instanceMatrix.needsUpdate = true;
    this.group.add(this.seg);

    // glowing frame
    const fmat = new THREE.MeshStandardMaterial({
      color: 0x120a14, emissive: boss ? 0xff9a3d : 0xff4d6a, emissiveIntensity: 1.5, roughness: 0.4, metalness: 0.5,
    });
    const postGeo = new THREE.BoxGeometry(0.26, (boss ? 4.3 : 3.3) + 0.6, 0.9);
    const l = new THREE.Mesh(postGeo, fmat);
    l.position.set(-6.35, ((boss ? 4.3 : 3.3) + 0.6) / 2, 0);
    const r = l.clone();
    r.position.x = 6.35;
    const topGeo = new THREE.BoxGeometry(13, 0.26, 0.9);
    const top = new THREE.Mesh(topGeo, fmat);
    top.position.set(0, (boss ? 4.3 : 3.3) + 0.5, 0);
    this.frame.push(l, r, top);
    this.group.add(l, r, top);

    // hazard floor stripe in front
    const floorMat = new THREE.MeshBasicMaterial({
      map: stripeTex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 1.6), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.03, -1.6);
    this.group.add(floor);

    // HP number panel
    this.num = new NumberPanel(768, 256);
    this.panel = new THREE.Mesh(
      new THREE.PlaneGeometry(8.4, 2.8),
      new THREE.MeshBasicMaterial({ map: this.num.tex, transparent: true, depthWrite: false, toneMapped: false })
    );
    this.panelMat = this.panel.material as THREE.MeshBasicMaterial;
    this.panel.position.set(0, (boss ? 4.3 : 3.3) + 2.4, 0);
    this.panel.rotation.y = Math.PI;
    this.group.add(this.panel);
    this.refreshNumber();
  }

  private refreshNumber(): void {
    if (this.broken) return;
    const ratio = this.hp / this.maxHp;
    const col = ratio > 0.6 ? '#ff9a3d' : ratio > 0.3 ? '#ff6a4d' : '#ff4d6a';
    this.num.draw(fmtBig(this.hp), col, '壁の耐久');
  }

  /** apply damage; returns segments destroyed this call */
  damage(dealt: number): { destroyed: number; positions: THREE.Vector3[] } {
    this.hp = Math.max(0, this.hp - dealt);
    const targetDestroyed = Math.min(
      this.segCount - 1,
      Math.floor((1 - this.hp / this.maxHp) * this.segCount)
    );
    const out: THREE.Vector3[] = [];
    while (this.destroyedCount < targetDestroyed) {
      const i = this.destroyedCount++;
      // destroy from the middle outward for a nice pattern
      const c = i % this.cols;
      const order = Math.abs(c - (this.cols - 1) / 2) + (Math.random() * 0.9);
      void order;
      this.segAlive[i] = false;
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.seg.setMatrixAt(i, this.dummy.matrix);
      out.push(this.segPos[i].clone().add(new THREE.Vector3(0, 0, this.z)));
    }
    this.seg.instanceMatrix.needsUpdate = true;
    this.refreshNumber();
    return { destroyed: out.length, positions: out };
  }

  get aliveSegments(): number {
    return this.segCount - this.destroyedCount;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.num.tex.dispose();
  }

  /** final shatter */
  breakWall(): void {
    if (this.broken) return;
    this.broken = true;
    this.breaking = true;
    this.hp = 0;
    this.panel.visible = false;
    for (const f of this.frame) f.visible = false;
    for (let i = 0; i < this.segCount; i++) {
      if (!this.segAlive[i]) continue;
      const p = this.segPos[i];
      const dir = new THREE.Vector3(p.x * 0.35, 1.4 + Math.random() * 2.2, 3.5 + Math.random() * 5.5);
      this.segVel[i].copy(dir);
      this.segSpin[i].set(randSpin(), randSpin(), randSpin());
    }
  }

  update(dt: number, t: number): void {
    if (!this.broken) {
      // pulse the frame
      const k = 1 + Math.sin(t * 5) * 0.25 * (1 - this.hp / this.maxHp + 0.3);
      for (const f of this.frame) {
        const m = f.material as THREE.MeshStandardMaterial;
        m.emissiveIntensity = 1.4 * k;
      }
      this.panel.position.y = this.panel.position.y; // static; bob via group
      this.panel.position.x = Math.sin(t * 1.4) * 0.12;
      return;
    }
    if (this.breaking) {
      let any = false;
      for (let i = 0; i < this.segCount; i++) {
        if (!this.segAlive[i]) continue;
        any = true;
        const v = this.segVel[i];
        v.y -= 22 * dt;
        const p = this.segPos[i];
        p.addScaledVector(v, dt);
        if (p.y < -4) {
          this.segAlive[i] = false;
          this.dummy.position.set(0, -200, 0);
          this.dummy.scale.setScalar(0.001);
          this.dummy.updateMatrix();
          this.seg.setMatrixAt(i, this.dummy.matrix);
          continue;
        }
        this.dummy.position.copy(p);
        this.dummy.rotation.set(
          (this.segSpin[i].x += dt * 3) * 0.4,
          (this.segSpin[i].y += dt * 3) * 0.4,
          (this.segSpin[i].z += dt * 3) * 0.4
        );
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.seg.setMatrixAt(i, this.dummy.matrix);
      }
      this.seg.instanceMatrix.needsUpdate = true;
      if (!any) this.breaking = false;
    }
  }
}

function randSpin(): number {
  return (Math.random() - 0.5) * 8;
}
