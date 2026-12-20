// ---------------------------------------------------------------
// fx — camera rig, shake, hitstop, DOM popups, shockwaves, lines
// ---------------------------------------------------------------
import * as THREE from 'three';
import { rand, damp, clamp } from '../core/util';
import type { Stage } from './stage';

export class FX {
  private stage: Stage;
  private trauma = 0;
  hitstopT = 0;
  timeScale = 1;
  private camPos = new THREE.Vector3(0, 3.4, -8);
  private look = new THREE.Vector3(0, 1.2, 8);
  private fovTarget = 62;
  private rings: { m: THREE.Mesh; t: number; dur: number; s0: number; s1: number }[] = [];
  private ringPool: THREE.Mesh[] = [];
  private speedEl: HTMLDivElement;
  private flashEl: HTMLDivElement;
  private dmgEl: HTMLDivElement;
  private feverEl: HTMLDivElement;
  shakePow = 0;

  constructor(stage: Stage) {
    this.stage = stage;
    const fx = document.getElementById('fxlayer')!;
    const mk = (cls: string) => {
      const d = document.createElement('div');
      d.className = cls;
      fx.appendChild(d);
      return d;
    };
    // vignette always on
    mk('vignette');
    this.speedEl = document.createElement('div');
    this.speedEl.style.cssText =
      'position:absolute;inset:-12%;opacity:0;transition:opacity .3s;mix-blend-mode:screen;' +
      'background:repeating-conic-gradient(from 0deg at 50% 50%,rgba(150,220,255,0) 0deg 3.4deg,rgba(150,220,255,.16) 3.6deg 4.2deg);' +
      '-webkit-mask:radial-gradient(circle at 50% 50%,transparent 26%,#000 78%);mask:radial-gradient(circle at 50% 50%,transparent 26%,#000 78%);pointer-events:none';
    fx.appendChild(this.speedEl);
    this.feverEl = mk('feverframe');
    this.dmgEl = mk('dmg');
    this.flashEl = mk('flash');

    // shockwave ring meshes
    const ringGeo = new THREE.RingGeometry(0.84, 1, 48);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide,
          depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        })
      );
      m.visible = false;
      stage.scene.add(m);
      this.ringPool.push(m);
    }
  }

  addTrauma(v: number): void {
    this.trauma = clamp(this.trauma + v, 0, 1);
  }
  hitstop(dur: number, scale = 0.03): void {
    this.hitstopT = Math.max(this.hitstopT, dur);
    this.timeScale = scale;
  }

  flash(color = '#ffffff'): void {
    const el = this.flashEl;
    el.style.background = color;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }
  dmg(): void {
    const el = this.dmgEl;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }
  setFever(on: boolean): void {
    this.feverEl.classList.toggle('on', on);
  }

  popup(text: string, cls = '', xOff = 0): void {
    const host = document.getElementById('popups');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'pop ' + cls;
    el.textContent = text;
    el.style.marginLeft = `${xOff}px`;
    host.appendChild(el);
    window.setTimeout(() => el.remove(), 950);
  }

  ring(x: number, y: number, z: number, color: number, s0 = 1, s1 = 9, dur = 0.55): void {
    const m = this.ringPool.pop();
    if (!m) return;
    m.visible = true;
    m.position.set(x, y, z);
    m.scale.setScalar(s0);
    (m.material as THREE.MeshBasicMaterial).color.set(color);
    (m.material as THREE.MeshBasicMaterial).opacity = 1;
    m.quaternion.copy(this.stage.camera.quaternion);
    this.rings.push({ m, t: 0, dur, s0, s1 });
  }

  /** call every frame with the already-scaled dt */
  update(dt: number, t: number): void {
    // hitstop decay
    if (this.hitstopT > 0) {
      this.hitstopT -= dt;
      if (this.hitstopT <= 0) this.timeScale = 1;
      else this.timeScale = damp(this.timeScale, 0.03, 30, dt);
    }
    // rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) {
        r.m.visible = false;
        this.ringPool.push(r.m);
        this.rings[i] = this.rings[this.rings.length - 1];
        this.rings.pop();
        i--;
        continue;
      }
      const e = 1 - Math.pow(1 - k, 3);
      r.m.scale.setScalar(r.s0 + (r.s1 - r.s0) * e);
      (r.m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
      r.m.quaternion.copy(this.stage.camera.quaternion);
    }
    // shake decay (quadratic for punchy falloff)
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.shakePow = this.trauma * this.trauma;
    // speed lines intensity
    const target = clamp((this.speedNorm - 0.45) * 1.6, 0, 0.5);
    const cur = parseFloat(this.speedEl.style.opacity || '0');
    this.speedEl.style.opacity = String(damp(cur, target, 6, dt));
    this.speedEl.style.transform = `rotate(${(t * 14) % 360}deg)`;
  }

  speedNorm = 0;
  private rollCur = 0;

  /** full camera follow — call after world update */
  follow(px: number, pz: number, lean: number, dt: number, opts: { dash: number; fever: boolean; powerLift: number }): void {
    const cam = this.stage.camera;
    const back = 8.6 + opts.dash * 1.6 + opts.powerLift * 0.4;
    const height = 3.35 + opts.powerLift * 0.5;
    const tx = px * 0.5;
    const ty = height;
    const tz = pz - back;
    const l = 1 - Math.exp(-7.5 * dt);
    this.camPos.x += (tx - this.camPos.x) * l;
    this.camPos.y += (ty - this.camPos.y) * l;
    this.camPos.z += (tz - this.camPos.z) * l;

    // shake offsets
    const s = this.shakePow;
    if (s > 0.0005) {
      const tt = performance.now() * 0.001;
      const nx = Math.sin(tt * 61.7) * Math.sin(tt * 13.3);
      const ny = Math.sin(tt * 47.3 + 2) * Math.sin(tt * 17.9);
      const nz = Math.sin(tt * 53.1 + 4) * Math.sin(tt * 11.1);
      cam.position.set(
        this.camPos.x + nx * 0.55 * s,
        this.camPos.y + ny * 0.42 * s,
        this.camPos.z + nz * 0.3 * s
      );
    } else {
      cam.position.copy(this.camPos);
    }
    this.look.set(px * 0.62, 1.15 + opts.powerLift * 0.25, pz + 8.5);
    cam.lookAt(this.look);
    // banking roll
    const rollTarget = -lean * 0.055;
    this.rollCur = damp(this.rollCur, rollTarget, 8, dt);
    cam.rotateZ(this.rollCur + (s > 0.0005 ? Math.sin(performance.now() * 0.05) * 0.02 * s : 0));
    // fov pump
    const fovT = 62 + opts.dash * 11 + (opts.fever ? 5 : 0) + this.shakePow * 4;
    this.fovTarget = damp(this.fovTarget, fovT, 6, dt);
    if (Math.abs(cam.fov - this.fovTarget) > 0.01) {
      cam.fov = this.fovTarget;
      cam.updateProjectionMatrix();
    }
  }

  /** dramatic push-in used on wall impacts */
  nudge(amount: number): void {
    this.camPos.z += amount;
  }
}
