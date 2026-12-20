// ---------------------------------------------------------------
// track — the ribbon road, energy rails, posts, beams, debris
// ---------------------------------------------------------------
import * as THREE from 'three';
import { roadSurface, beamTex, softDot } from './textures';

export const TRACK_HALF = 6.2;
export const TRACK_LEN = 720; // covers the longest stage + wall run-up

export class Track {
  group = new THREE.Group();
  private road: THREE.Mesh;
  private railL: THREE.Mesh;
  private railR: THREE.Mesh;
  private posts: THREE.InstancedMesh;
  private beams: THREE.Group;
  private debris: THREE.InstancedMesh;
  private debrisData: { p: THREE.Vector3; r: THREE.Vector3; s: number; ph: number }[] = [];
  private texFlow: THREE.CanvasTexture;
  private dummy = new THREE.Object3D();
  private postCount = 0;

  constructor() {
    const { map, emissive } = roadSurface();
    map.repeat.set(1, TRACK_LEN / 24);
    emissive.repeat.set(1, TRACK_LEN / 24);
    this.texFlow = emissive;

    const roadGeo = new THREE.PlaneGeometry(TRACK_HALF * 2 + 0.8, TRACK_LEN, 1, 1);
    const roadMat = new THREE.MeshStandardMaterial({
      map,
      emissiveMap: emissive,
      emissive: 0xffffff,
      emissiveIntensity: 0.5,
      roughness: 0.62,
      metalness: 0.35,
      envMapIntensity: 0.5,
    });
    this.road = new THREE.Mesh(roadGeo, roadMat);
    this.road.rotation.x = -Math.PI / 2;
    this.road.position.set(0, 0, TRACK_LEN / 2 - 24);
    this.group.add(this.road);

    // energy rails
    const railGeo = new THREE.BoxGeometry(0.14, 0.14, TRACK_LEN);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x061018,
      emissive: 0x41f5ff,
      emissiveIntensity: 1.45,
      roughness: 0.3,
      metalness: 0.6,
    });
    this.railL = new THREE.Mesh(railGeo, railMat);
    this.railL.position.set(-TRACK_HALF - 0.28, 0.1, TRACK_LEN / 2 - 24);
    this.railR = this.railL.clone();
    this.railR.position.x = TRACK_HALF + 0.28;
    this.group.add(this.railL, this.railR);

    // posts every 9u along both edges
    const postGeo = new THREE.BoxGeometry(0.16, 1.5, 0.16);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x0a1226,
      emissive: 0x2f6bff,
      emissiveIntensity: 0.95,
      roughness: 0.4,
      metalness: 0.5,
    });
    this.postCount = Math.floor(TRACK_LEN / 9) * 2;
    this.posts = new THREE.InstancedMesh(postGeo, postMat, this.postCount);
    let i = 0;
    for (let z = -20; z < TRACK_LEN - 24; z += 9) {
      for (const x of [-TRACK_HALF - 0.28, TRACK_HALF + 0.28]) {
        this.dummy.position.set(x, 0.75, z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.posts.setMatrixAt(i++, this.dummy.matrix);
      }
    }
    this.posts.count = i;
    this.group.add(this.posts);

    // vertical light beams (atmosphere)
    this.beams = new THREE.Group();
    const beamMat = new THREE.MeshBasicMaterial({
      map: beamTex(),
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const beamGeo = new THREE.PlaneGeometry(3.4, 30);
    for (let z = 10; z < TRACK_LEN - 40; z += 46) {
      for (const x of [-13, 13]) {
        const b = new THREE.Mesh(beamGeo, beamMat);
        b.position.set(x, 12, z);
        b.rotation.y = Math.PI;
        this.beams.add(b);
      }
    }
    this.group.add(this.beams);

    // floating debris outside the track
    const dGeo = new THREE.TetrahedronGeometry(1, 0);
    const dMat = new THREE.MeshStandardMaterial({
      color: 0x111a3a,
      emissive: 0x3d5bff,
      emissiveIntensity: 0.38,
      roughness: 0.35,
      metalness: 0.75,
      flatShading: true,
    });
    const N = 70;
    this.debris = new THREE.InstancedMesh(dGeo, dMat, N);
    for (let k = 0; k < N; k++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.debrisData.push({
        p: new THREE.Vector3(side * (9 + Math.random() * 26), 1.5 + Math.random() * 17, Math.random() * TRACK_LEN - 30),
        r: new THREE.Vector3(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28),
        s: 0.4 + Math.random() * 1.7,
        ph: Math.random() * 6.28,
      });
    }
    this.group.add(this.debris);
  }

  update(t: number, dt: number, intensity: number): void {
    // energy flow along the rails/chevrons
    this.texFlow.offset.y -= dt * (0.35 + intensity * 1.4);
    const rail = this.railL.material as THREE.MeshStandardMaterial;
    rail.emissiveIntensity = 1.15 + Math.sin(t * 3) * 0.22 + intensity * 0.75;
    (this.railR.material as THREE.MeshStandardMaterial).emissiveIntensity = rail.emissiveIntensity;
    (this.posts.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.75 + intensity * 0.6;
    // debris drift
    for (let k = 0; k < this.debrisData.length; k++) {
      const d = this.debrisData[k];
      this.dummy.position.copy(d.p);
      this.dummy.position.y += Math.sin(t * 0.7 + d.ph) * 0.7;
      this.dummy.rotation.set(d.r.x + t * 0.2, d.r.y + t * 0.14, d.r.z);
      this.dummy.scale.setScalar(d.s);
      this.dummy.updateMatrix();
      this.debris.setMatrixAt(k, this.dummy.matrix);
    }
    this.debris.instanceMatrix.needsUpdate = true;
  }
}

/** soft ambient glow dot texture shared by several systems */
export const sharedDot = /* @__PURE__ */ (() => softDot(0.2))();
