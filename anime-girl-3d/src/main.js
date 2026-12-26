// Anime Girl 3D — procedurally modelled toon-shaded character with inverted-hull
// outlines. Every part is built from parametric surfaces, so the model looks
// correct from every angle, including from directly below.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ------------------------------------------------------------------ *
 *  Renderer / scene / camera
 * ------------------------------------------------------------------ */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 60);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minPolarAngle = 0;          // 真上〜真下まで全方位
controls.maxPolarAngle = Math.PI;
controls.minDistance = 0.5;
controls.maxDistance = 9;
controls.screenSpacePanning = true;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

/* ------------------------------------------------------------------ *
 *  Lighting — key + rim + fill, plus a strong light from below so the
 *  underside (skirt lining, soles, chin) stays readable.
 * ------------------------------------------------------------------ */
scene.add(new THREE.HemisphereLight(0xfff6ff, 0x7d6aa3, 1.1));

const key = new THREE.DirectionalLight(0xfff1e6, 2.3);
key.position.set(1.8, 3.2, 2.6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -1.4;
key.shadow.camera.right = 1.4;
key.shadow.camera.top = 2.2;
key.shadow.camera.bottom = -0.2;
key.shadow.camera.near = 0.5;
key.shadow.camera.far = 12;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
scene.add(key);

const rim = new THREE.DirectionalLight(0xbfd8ff, 1.6);
rim.position.set(-2.4, 2.2, -3.2);
scene.add(rim);

const under = new THREE.DirectionalLight(0xfde7ff, 1.1);
under.position.set(0.3, -3.0, 1.4);
scene.add(under);

/* ------------------------------------------------------------------ *
 *  Shared toon ramp + outline material
 * ------------------------------------------------------------------ */
const rampData = new Uint8Array([95, 150, 205, 255]);
const rampTex = new THREE.DataTexture(rampData, rampData.length, 1, THREE.RedFormat);
rampTex.minFilter = THREE.NearestFilter;
rampTex.magFilter = THREE.NearestFilter;
rampTex.needsUpdate = true;

function toon(color, extra = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: rampTex, ...extra });
}

// Inverted-hull outline: push back-faces out along their normals.
const outlineMat = new THREE.ShaderMaterial({
  uniforms: { uWidth: { value: 0.0022 }, uColor: { value: new THREE.Color(0x2a1733) } },
  vertexShader: `
    uniform float uWidth;
    void main() {
      vec3 p = position + normal * uWidth;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 uColor;
    void main() { gl_FragColor = vec4(uColor, 1.0); }`,
  side: THREE.BackSide,
});

/* ------------------------------------------------------------------ *
 *  Geometry helpers
 * ------------------------------------------------------------------ */
// Generic parametric surface: fn(u, v, outVec3) for u,v in [0,1].
function paramGeometry(fn, nu, nv) {
  const pos = [], uvs = [], idx = [];
  const p = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      fn(u, v, p);
      pos.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + (nu + 1), d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Hair/cloth ribbon following curve(v); widthFn(v) gives its width.
function strip(curve, widthFn, outward, { thick = 0.006, nu = 6, nv = 30 } = {}) {
  const N = outward.clone().normalize();
  const e = 0.004;
  return paramGeometry((u, v, p) => {
    const c = curve(v);
    const T = curve(Math.min(1, v + e)).sub(curve(Math.max(0, v - e))).normalize();
    const L = new THREE.Vector3().crossVectors(T, N).normalize();
    const s = u * 2 - 1;
    p.copy(c).addScaledVector(L, s * widthFn(v) * 0.5).addScaledVector(N, thick * (1 - s * s));
  }, nu, nv);
}

function comb(pts, w) {
  const r = new THREE.Vector3();
  pts.forEach((p, i) => r.addScaledVector(p, w[i]));
  return r;
}
const quad = (a, b, c, t) => comb([a, b, c], [(1 - t) ** 2, 2 * (1 - t) * t, t * t]);

// Capsule limb between two points.
const UP = new THREE.Vector3(0, 1, 0);
function limbGeo(a, b, r) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const geo = new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 10, 18);
  geo.userData.mid = a.clone().add(b).multiplyScalar(0.5);
  geo.userData.q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  return geo;
}

// Seeded RNG so the hair is identical on every load.
let seed = 20261226;
const rand = () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/* ------------------------------------------------------------------ *
 *  Procedural textures (eyes, mouths, blush, brows, lids)
 * ------------------------------------------------------------------ */
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const ellipsePath = (g, x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };

function drawEye(g, s) {
  g.clearRect(0, 0, s, s);
  const cx = s / 2, cy = s / 2;
  g.save();
  ellipsePath(g, cx, cy + 4, s * 0.47, s * 0.47);
  g.clip();

  // sclera
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, s, s);

  // iris: deep indigo -> electric blue -> pale aqua at the rim
  const iris = g.createRadialGradient(cx, cy + 16, 6, cx, cy + 6, s * 0.52);
  iris.addColorStop(0.0, '#16215a');
  iris.addColorStop(0.35, '#2f5fcf');
  iris.addColorStop(0.75, '#6fc8ff');
  iris.addColorStop(1.0, '#e9fbff');
  g.fillStyle = iris;
  ellipsePath(g, cx, cy + 8, s * 0.44, s * 0.5);
  g.fill();

  // inner glow ring
  const ring = g.createRadialGradient(cx, cy + 8, s * 0.18, cx, cy + 8, s * 0.36);
  ring.addColorStop(0, 'rgba(255,140,200,0.0)');
  ring.addColorStop(1, 'rgba(255,140,200,0.35)');
  g.fillStyle = ring;
  ellipsePath(g, cx, cy + 8, s * 0.36, s * 0.4);
  g.fill();

  // pupil
  g.fillStyle = '#070a1f';
  ellipsePath(g, cx, cy + 10, s * 0.17, s * 0.2);
  g.fill();

  // large + small highlights
  g.fillStyle = '#ffffff';
  ellipsePath(g, cx - s * 0.15, cy - s * 0.12, s * 0.12, s * 0.13); g.fill();
  ellipsePath(g, cx + s * 0.17, cy + s * 0.2, s * 0.06, s * 0.065); g.fill();
  g.globalAlpha = 0.85;
  ellipsePath(g, cx + s * 0.02, cy + s * 0.31, s * 0.025, s * 0.025); g.fill();
  g.globalAlpha = 1;

  // upper-lid shadow
  const lid = g.createLinearGradient(0, 0, 0, s * 0.42);
  lid.addColorStop(0, 'rgba(25,10,35,0.9)');
  lid.addColorStop(1, 'rgba(25,10,35,0)');
  g.fillStyle = lid;
  g.fillRect(0, 0, s, s * 0.42);
  g.restore();

  // thick upper lash line
  g.strokeStyle = '#150b1d';
  g.lineCap = 'round';
  g.lineWidth = s * 0.075;
  g.beginPath();
  g.ellipse(cx, cy + 4, s * 0.47, s * 0.47, 0, Math.PI * 1.06, Math.PI * 1.94);
  g.stroke();
  // wing flick
  g.lineWidth = s * 0.04;
  g.beginPath();
  g.moveTo(s * 0.92, s * 0.2);
  g.quadraticCurveTo(s * 0.98, s * 0.28, s * 0.99, s * 0.42);
  g.stroke();
  // soft lower lash
  g.strokeStyle = 'rgba(60,35,70,0.55)';
  g.lineWidth = s * 0.02;
  g.beginPath();
  g.ellipse(cx, cy + 4, s * 0.45, s * 0.45, 0, Math.PI * 0.12, Math.PI * 0.88);
  g.stroke();
}

function drawLid(g, s) {
  g.fillStyle = '#ffe2d5';
  g.fillRect(0, 0, s, s);
  g.strokeStyle = '#150b1d';
  g.lineCap = 'round';
  g.lineWidth = s * 0.06;
  g.beginPath();
  g.moveTo(s * 0.12, s * 0.46);
  g.quadraticCurveTo(s * 0.5, s * 0.66, s * 0.88, s * 0.46);
  g.stroke();
  g.lineWidth = s * 0.03;
  g.beginPath();
  g.moveTo(s * 0.1, s * 0.46);
  g.lineTo(s * 0.04, s * 0.4);
  g.stroke();
}

function drawMouth(kind) {
  return (g, s) => {
    g.clearRect(0, 0, s, s);
    g.strokeStyle = '#8a3044';
    g.fillStyle = '#5b1c2e';
    g.lineCap = 'round';
    if (kind === 'smile') {
      g.lineWidth = s * 0.07;
      g.beginPath();
      g.moveTo(s * 0.3, s * 0.4);
      g.quadraticCurveTo(s * 0.5, s * 0.78, s * 0.7, s * 0.4);
      g.stroke();
    } else if (kind === 'open') {
      ellipsePath(g, s * 0.5, s * 0.46, s * 0.2, s * 0.17);
      g.fill();
      g.fillStyle = '#ff8aa3';
      ellipsePath(g, s * 0.5, s * 0.6, s * 0.11, s * 0.07);
      g.fill();
    } else {
      g.lineWidth = s * 0.06;
      g.beginPath();
      g.moveTo(s * 0.38, s * 0.5);
      g.quadraticCurveTo(s * 0.5, s * 0.56, s * 0.62, s * 0.5);
      g.stroke();
    }
  };
}

function drawBlush(g, s) {
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,112,150,0.75)');
  grd.addColorStop(0.6, 'rgba(255,112,150,0.3)');
  grd.addColorStop(1, 'rgba(255,112,150,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
}

function drawBrow(g, s) {
  g.strokeStyle = '#9d8fd8';
  g.lineCap = 'round';
  g.lineWidth = s * 0.09;
  g.beginPath();
  g.moveTo(s * 0.08, s * 0.7);
  g.quadraticCurveTo(s * 0.5, s * 0.1, s * 0.94, s * 0.5);
  g.stroke();
}

function mirrored(tex) {
  const t = tex.clone();
  t.repeat.x = -1;
  t.offset.x = 1;
  t.needsUpdate = true;
  return t;
}

const eyeTex = canvasTex(256, drawEye);
const lidTex = canvasTex(256, drawLid);
const browTex = canvasTex(256, drawBrow);
const blushTex = canvasTex(128, drawBlush);
const mouthTex = {
  neutral: canvasTex(128, drawMouth('neutral')),
  smile: canvasTex(128, drawMouth('smile')),
  open: canvasTex(128, drawMouth('open')),
};

/* ------------------------------------------------------------------ *
 *  Materials
 * ------------------------------------------------------------------ */
const M = {
  skin: toon(0xffe1d3),
  hair: toon(0xf1edff, { side: THREE.DoubleSide }),
  hairIn: toon(0xc4b7f0, { side: THREE.DoubleSide }),
  brow: toon(0x9d8fd8),
  navy: toon(0x2d3770),
  navyIn: toon(0x1d2456, { side: THREE.DoubleSide }),
  blouse: toon(0xfdfcff),
  red: toon(0xe5344f),
  sock: toon(0xf8f7ff),
  shoe: toon(0x3b2d47),
  skirt: toon(0x2b3068, { side: THREE.DoubleSide }),
  lining: toon(0xe8e0ff, { side: THREE.DoubleSide }),
  gold: toon(0xf6c75a),
  floor: new THREE.MeshBasicMaterial({ color: 0x000000 }),
};

const decalMat = (tex, extra = {}) =>
  toon(0xffffff, { map: tex, alphaTest: 0.5, ...extra });

/* ------------------------------------------------------------------ *
 *  Character root
 * ------------------------------------------------------------------ */
const character = new THREE.Group();
scene.add(character);

function part(geo, mat, { outline = true, cast = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  character.add(m);
  if (outline) {
    const o = new THREE.Mesh(geo, outlineMat);
    o.castShadow = false;
    o.receiveShadow = false;
    m.add(o);
  }
  return m;
}

function limb(a, b, r, mat, opts) {
  const geo = limbGeo(a, b, r);
  const m = part(geo, mat, opts);
  m.position.copy(geo.userData.mid);
  m.quaternion.copy(geo.userData.q);
  return m;
}

function ellipsoid(center, rx, ry, rz, mat, opts) {
  const g = new THREE.SphereGeometry(1, 32, 20);
  const m = part(g, mat, opts);
  m.position.copy(center);
  m.scale.set(rx, ry, rz);
  return m;
}

/* ------------------------------------------------------------------ *
 *  Head: skull + face decals (eyes, lids, brows, mouth, blush)
 * ------------------------------------------------------------------ */
const H = new THREE.Vector3(0, 1.5, 0);   // head centre
const RH = 0.2;                           // head radius

// Point on the head sphere at (longitude, latitude), offset by r.
const sph = (lon, lat, r = RH) =>
  new THREE.Vector3(
    H.x + r * Math.sin(lon) * Math.cos(lat),
    H.y + r * Math.sin(lat),
    H.z + r * Math.cos(lon) * Math.cos(lat),
  );

// A spherical patch placed on the head, centred at (lon, lat).
// half-angles a (around) / b (vertical); off = offset above skin.
function decal(lon, lat, a, b, off, material, roll = 0) {
  const pivot = new THREE.Group();
  pivot.position.copy(H);
  pivot.rotation.set(-lat, lon, roll, 'YXZ');
  character.add(pivot);
  const g = new THREE.SphereGeometry(RH + off, 32, 16, Math.PI / 2 - a, 2 * a, Math.PI / 2 - b, 2 * b);
  const m = new THREE.Mesh(g, material);
  m.castShadow = false;
  m.receiveShadow = false;
  pivot.add(m);
  return m;
}

// Skull
const head = part(new THREE.SphereGeometry(RH, 72, 56), M.skin);

// Cheeks and jaw softening (subtle ellipsoids under skin, purely shading)
ellipsoid(new THREE.Vector3(0, 1.43, 0.02), 0.155, 0.12, 0.15, M.skin, { outline: false });

// Eyes
const EYE_LON = 0.36, EYE_LAT = -0.07;
const eyeMatL = decalMat(eyeTex);
const eyeMatR = decalMat(mirrored(eyeTex));
decal(EYE_LON, EYE_LAT, 0.3, 0.36, 0.004, eyeMatL);
decal(-EYE_LON, EYE_LAT, 0.3, 0.36, 0.004, eyeMatR);

// Closed-eye lids (blink)
const lidMat = decalMat(lidTex);
const lidL = decal(EYE_LON, EYE_LAT, 0.3, 0.36, 0.0055, lidMat);
const lidR = decal(-EYE_LON, EYE_LAT, 0.3, 0.36, 0.0055, lidMat);
lidL.visible = lidR.visible = false;

// Eyebrows
const browMat = decalMat(browTex, { color: 0xffffff });
decal(EYE_LON + 0.02, 0.44, 0.3, 0.16, 0.006, browMat);
decal(-EYE_LON - 0.02, 0.44, 0.3, 0.16, 0.006, decalMat(mirrored(browTex)));

// Mouth (swappable for expressions)
const mouthMat = decalMat(mouthTex.neutral);
const mouth = decal(0, -0.3, 0.1, 0.085, 0.0045, mouthMat);

// Blush
const blushMat = toon(0xffffff, { map: blushTex, transparent: true, depthWrite: false, opacity: 0 });
decal(EYE_LON + 0.3, -0.2, 0.2, 0.14, 0.0038, blushMat);
decal(-EYE_LON - 0.3, -0.2, 0.2, 0.14, 0.0038, blushMat);

/* ------------------------------------------------------------------ *
 *  Hair
 * ------------------------------------------------------------------ */
// Crown cap — hairline lowers toward the front, sweeps down behind the ears.
const capGeo = paramGeometry((u, v, p) => {
  const phi = u * Math.PI * 2;
  const sinP = Math.sin(phi);
  const thMax = 1.9 - 0.85 * Math.pow(Math.max(sinP, 0), 1.4);
  const th = v * thMax;
  const r = RH + 0.016;
  p.set(
    H.x - r * Math.cos(phi) * Math.sin(th),
    H.y + r * Math.cos(th),
    H.z + r * Math.sin(phi) * Math.sin(th),
  );
}, 128, 48);
part(capGeo, M.hair);

// Back hair — long, flowing sheets falling to the hips.
const NB = 15;
for (let i = 0; i < NB; i++) {
  const k = i / (NB - 1);
  const a = (k * 2 - 1) * 1.15 + (rand() - 0.5) * 0.12;
  const len = 0.86 + rand() * 0.1;
  const wv = 0.078 + rand() * 0.02;
  const phase = rand() * 6;
  const curve = (v) => {
    const y = 1.56 - len * v;
    const rho = 0.205 + 0.035 * v + 0.05 * v * v;
    const ang = a * (1 + 0.32 * v);
    const wave = Math.sin(v * 5.2 + phase) * 0.022 * v;
    return new THREE.Vector3(
      rho * Math.sin(ang) + wave,
      y,
      -rho * Math.cos(ang),
    );
  };
  const width = (v) => wv * (1 - 0.35 * v) * Math.pow(Math.max(0, 1 - v), 0.3);
  const g = strip(curve, width, new THREE.Vector3(Math.sin(a), 0.12, -Math.cos(a)), { nu: 6, nv: 36, thick: 0.007 });
  part(g, i % 3 === 0 ? M.hairIn : M.hair);
}

// Front side locks falling over the shoulders.
for (const s of [-1, 1]) {
  for (let j = 0; j < 2; j++) {
    const off = j * 0.025;
    const p0 = new THREE.Vector3(s * (0.178 + off * 0.2), 1.5 - off * 0.3, 0.1 + off * 0.2);
    const p1 = new THREE.Vector3(s * 0.23, 1.28 - off, 0.13 + off * 0.2);
    const p2 = new THREE.Vector3(s * 0.225, 1.02 + off, 0.15);
    const p3 = new THREE.Vector3(s * (0.2 + off * 0.2), 0.8 + off * 0.3, 0.16);
    const curve = (v) => {
      const mt = 1 - v;
      return new THREE.Vector3()
        .addScaledVector(p0, mt * mt * mt)
        .addScaledVector(p1, 3 * mt * mt * v)
        .addScaledVector(p2, 3 * mt * v * v)
        .addScaledVector(p3, v * v * v);
    };
    const width = (v) => (0.085 - off * 0.5) * Math.pow(Math.max(0, 1 - v * 0.92), 0.45);
    const g = strip(curve, width, new THREE.Vector3(s * 0.55, 0.15, 1), { nu: 6, nv: 30, thick: 0.008 });
    part(g, M.hair);
  }
}

// Bangs — sweeping strands over the forehead, tapered to fine points.
const NF = 8;
for (let k = 0; k < NF; k++) {
  const f = k / (NF - 1) - 0.5;
  const lon = f * 1.7 + (rand() - 0.5) * 0.05;
  const S = sph(lon * 0.9, 1.24 + rand() * 0.04, RH + 0.012);
  const T = sph(lon * 1.2, 0.46 + 0.05 * Math.abs(f) + rand() * 0.02, RH + 0.024);
  const Mp = sph(lon * 1.02, 0.98, RH + 0.04);
  const N = sph(lon, 0.7, 1).sub(H);
  const w = 0.078 + rand() * 0.01;
  const curve = (v) => quad(S, Mp, T, v);
  const width = (v) => w * (1 - 0.25 * v) * Math.pow(Math.max(0, 1 - v), 0.42);
  const g = strip(curve, width, N, { nu: 6, nv: 30, thick: 0.006 });
  part(g, k % 2 ? M.hair : M.hairIn);
}

// Side bangs down past the temples.
for (const s of [-1, 1]) {
  const S = sph(s * 0.78, 1.18, RH + 0.012);
  const Mp = sph(s * 0.9, 0.7, RH + 0.035);
  const T = sph(s * 0.9, 0.02, RH + 0.03);
  const N = sph(s * 1.0, 0.5, 1).sub(H);
  const curve = (v) => quad(S, Mp, T, v);
  const width = (v) => 0.07 * Math.pow(Math.max(0, 1 - v * 0.95), 0.4);
  part(strip(curve, width, N, { nu: 6, nv: 30, thick: 0.007 }), M.hair);
}

// Ahoge (curl on top of the head).
{
  const S = new THREE.Vector3(0.0, 1.69, 0.0);
  const Mp = new THREE.Vector3(0.012, 1.8, -0.01);
  const T = new THREE.Vector3(0.06, 1.76, -0.005);
  const curve = (v) => quad(S, Mp, T, v);
  const width = (v) => 0.028 * Math.pow(Math.max(0, 1 - v), 0.5);
  part(strip(curve, width, new THREE.Vector3(0, 0.3, 1), { nu: 4, nv: 20, thick: 0.004 }), M.hair);
}

// Hair ribbon on the left temple (viewer's right).
{
  const p = sph(-0.95, 0.62, RH + 0.03);
  const pivot = new THREE.Group();
  pivot.position.copy(p);
  character.add(pivot);
  const outward = p.clone().sub(H).normalize();
  pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), outward);
  for (const s of [-1, 1]) {
    const loop = new THREE.SphereGeometry(1, 24, 16);
    const m = new THREE.Mesh(loop, M.red);
    m.position.set(s * 0.028, 0.0, 0.004);
    m.scale.set(0.03, 0.02, 0.008);
    m.rotation.z = s * 0.4;
    m.castShadow = true;
    pivot.add(m);
    const o = new THREE.Mesh(loop, outlineMat);
    o.position.copy(m.position);
    o.scale.copy(m.scale);
    o.rotation.copy(m.rotation);
    pivot.add(o);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 12), M.red);
  knot.position.set(0, 0, 0.008);
  pivot.add(knot);
}

/* ------------------------------------------------------------------ *
 *  Torso, blazer, blouse, bow, collar
 * ------------------------------------------------------------------ */
const torsoPts = [
  [0.001, 0.84], [0.12, 0.86], [0.15, 0.93], [0.136, 1.0], [0.126, 1.08],
  [0.152, 1.18], [0.168, 1.26], [0.142, 1.32], [0.075, 1.36], [0.001, 1.37],
].map(([r, y]) => new THREE.Vector2(r, y));
const torso = part(new THREE.LatheGeometry(torsoPts, 64), M.navy);
torso.scale.z = 0.7;

// Blouse front (bust + chest)
ellipsoid(new THREE.Vector3(0, 1.17, 0.11), 0.07, 0.1, 0.03, M.blouse, { outline: true });
// Blazer lapels — two navy wedges either side of the blouse
for (const s of [-1, 1]) {
  const lapel = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 3), M.navyIn);
  lapel.position.set(s * 0.05, 1.2, 0.115);
  lapel.rotation.set(0.1, 0.0, s * 0.35);
  lapel.scale.set(1, 1, 0.45);
  character.add(lapel);
}

// Collar
{
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.022, 14, 40), M.blouse);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.33, 0);
  collar.scale.set(1, 1, 0.8);
  collar.castShadow = true;
  character.add(collar);
}

// Bow tie
{
  const bow = new THREE.Group();
  bow.position.set(0, 1.285, 0.135);
  character.add(bow);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), M.red);
    w.position.set(s * 0.034, 0, 0);
    w.scale.set(0.034, 0.025, 0.014);
    w.rotation.z = s * 0.45;
    bow.add(w);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), M.red);
  knot.scale.z = 0.8;
  bow.add(knot);
}

// Neck
part(new THREE.CylinderGeometry(0.056, 0.064, 0.2, 24), M.skin, { outline: false }).position.set(0, 1.34, 0);

/* ------------------------------------------------------------------ *
 *  Skirt (pleated, double-sided, lined) — the hem is what you see
 *  from below, so the lining is modelled too.
 * ------------------------------------------------------------------ */
const PLEATS = 26;
const skirtGeo = (scale = 1, yOff = 0) =>
  paramGeometry((u, v, p) => {
    const th = u * Math.PI * 2;
    const y = 0.95 - v * 0.5 + yOff;
    const base = 0.158 + 0.04 * v + 0.07 * Math.pow(v, 2.4);
    const pleat = 1 + 0.035 * v * Math.abs(Math.sin(th * PLEATS / 2));
    const r = base * pleat * scale;
    p.set(r * Math.sin(th), y, r * Math.cos(th) * 0.92);
  }, 260, 26);

const skirt = part(skirtGeo(1), M.skirt);
part(skirtGeo(0.955, 0.001), M.lining, { outline: false, cast: false });

// Waistband
{
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.158, 0.012, 12, 64), M.navyIn);
  band.rotation.x = Math.PI / 2;
  band.position.set(0, 0.95, 0);
  band.scale.set(1, 1, 0.92);
  character.add(band);
}

/* ------------------------------------------------------------------ *
 *  Arms
 * ------------------------------------------------------------------ */
for (const s of [-1, 1]) {
  const shoulder = new THREE.Vector3(s * 0.185, 1.25, 0);
  const elbow = new THREE.Vector3(s * 0.22, 1.01, 0.02);
  const wrist = new THREE.Vector3(s * 0.235, 0.84, 0.07);

  // sleeve
  limb(shoulder, elbow.clone().lerp(shoulder, 0.25), 0.066, M.navy);
  limb(shoulder, elbow.clone().lerp(shoulder, 0.3), 0.06, M.navy, { outline: true });
  part(new THREE.SphereGeometry(0.068, 24, 18), M.navy).position.copy(shoulder);
  // upper arm skin
  limb(shoulder, elbow, 0.046, M.skin, { outline: false });
  // forearm
  limb(elbow, wrist, 0.04, M.skin, { outline: false });
  // hand (mitten-ish mitt shape)
  ellipsoid(wrist.clone().add(new THREE.Vector3(s * 0.005, -0.045, 0.02)), 0.04, 0.06, 0.035, M.skin, { outline: true });
  // cuff
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.011, 10, 28), M.blouse);
  cuff.position.copy(wrist).add(new THREE.Vector3(0, 0.01, 0));
  cuff.rotation.set(Math.PI / 2 - 0.2, 0, 0);
  character.add(cuff);
}

/* ------------------------------------------------------------------ *
 *  Legs, socks, shoes
 * ------------------------------------------------------------------ */
for (const s of [-1, 1]) {
  const hip = new THREE.Vector3(s * 0.085, 0.9, 0);
  const knee = new THREE.Vector3(s * 0.09, 0.5, 0.012);
  const ankle = new THREE.Vector3(s * 0.09, 0.12, 0.0);
  limb(hip, knee, 0.072, M.skin, { outline: false });
  limb(knee, ankle, 0.056, M.skin, { outline: false });
  // knee-high socks
  limb(knee.clone().add(new THREE.Vector3(0, 0.02, 0)), ankle.clone().lerp(knee, 0.12), 0.06, M.sock);
  // shoe
  const shoe = ellipsoid(new THREE.Vector3(s * 0.09, 0.05, 0.04), 0.066, 0.05, 0.12, M.shoe, { outline: true });
  shoe.rotation.x = -0.05;
}

/* ------------------------------------------------------------------ *
 *  Ground: translucent disc (visible from below) + soft shadow catcher
 * ------------------------------------------------------------------ */
const floorTex = canvasTex(256, (g, s) => {
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,220,255,0.30)');
  grd.addColorStop(0.7, 'rgba(180,150,255,0.12)');
  grd.addColorStop(1, 'rgba(180,150,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
});
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(1.6, 96),
  new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.0005;
scene.add(floor);

const grid = new THREE.GridHelper(3.2, 32, 0xc9a7ff, 0x8a72c8);
grid.material.transparent = true;
grid.material.opacity = 0.22;
grid.material.depthWrite = false;
grid.position.y = 0.0;
scene.add(grid);

const shadowCatcher = new THREE.Mesh(
  new THREE.PlaneGeometry(6, 6),
  new THREE.ShadowMaterial({ opacity: 0.22 }),
);
shadowCatcher.rotation.x = -Math.PI / 2;
shadowCatcher.position.y = 0.0003;
shadowCatcher.receiveShadow = true;
scene.add(shadowCatcher);

/* ------------------------------------------------------------------ *
 *  Expressions, blink, camera presets, UI
 * ------------------------------------------------------------------ */
const EXPR = {
  neutral: { mouth: mouthTex.neutral, blush: 0.0 },
  smile: { mouth: mouthTex.smile, blush: 0.45 },
  shy: { mouth: mouthTex.open, blush: 1.0 },
};
let targetBlush = 0;
let blushAlpha = 0;
function setExpression(name) {
  const e = EXPR[name];
  mouthMat.map = e.mouth;
  mouthMat.needsUpdate = true;
  targetBlush = e.blush;
}

const VIEWS = {
  front: { pos: [0, 1.2, 3.4], tgt: [0, 0.92, 0] },
  three: { pos: [2.1, 1.45, 2.5], tgt: [0, 0.92, 0] },
  side: { pos: [3.4, 1.1, 0.0], tgt: [0, 0.92, 0] },
  back: { pos: [0, 1.2, -3.4], tgt: [0, 0.92, 0] },
  top: { pos: [0.0, 3.4, 0.9], tgt: [0, 0.8, 0] },
  under: { pos: [0.0, -0.2, 1.5], tgt: [0, 0.7, 0.0] },   // 真下から（スカート裏・靴底）
  under2: { pos: [1.6, -0.1, 2.0], tgt: [0, 0.8, 0] },      // 斜め下から
};

let tween = null;
const clock = new THREE.Clock();
function flyTo(view) {
  const v = VIEWS[view];
  tween = {
    t0: clock.getElapsedTime(),
    dur: 0.9,
    fromP: camera.position.clone(),
    toP: new THREE.Vector3(...v.pos),
    fromT: controls.target.clone(),
    toT: new THREE.Vector3(...v.tgt),
  };
}

const ui = {
  expr: document.querySelectorAll('[data-expr]'),
  views: document.querySelectorAll('[data-view]'),
  actions: document.querySelectorAll('[data-action]'),
};
ui.views.forEach((b) => b.addEventListener('click', () => flyTo(b.dataset.view)));
ui.expr.forEach((b) => b.addEventListener('click', () => {
  ui.expr.forEach((x) => x.classList.toggle('on', x === b));
  setExpression(b.dataset.expr);
}));
let autoSpin = false;
ui.actions.forEach((b) => b.addEventListener('click', () => {
  const a = b.dataset.action;
  if (a === 'blink') blinkEnd = clock.getElapsedTime() + 0.16;
  if (a === 'spin') {
    autoSpin = !autoSpin;
    controls.autoRotate = autoSpin;
    controls.autoRotateSpeed = 1.6;
    b.classList.toggle('on', autoSpin);
  }
  if (a === 'reset') flyTo('front');
}));

flyTo('front');
camera.position.set(...VIEWS.front.pos);
controls.target.set(...VIEWS.front.tgt);
controls.update();

/* ------------------------------------------------------------------ *
 *  Animation loop
 * ------------------------------------------------------------------ */
let nextBlink = 2.0;
let blinkEnd = 0;
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

function frame() {
  const t = clock.getElapsedTime();

  // breathing
  torso.scale.y = 1 + 0.006 * Math.sin(t * 2.0);

  // blink
  if (t > nextBlink) {
    blinkEnd = t + 0.14;
    nextBlink = t + 2.4 + Math.random() * 3.2;
  }
  const closed = t < blinkEnd;
  lidL.visible = lidR.visible = closed;

  // blush fade
  blushAlpha += (targetBlush - blushAlpha) * 0.12;
  blushMat.opacity = blushAlpha;

  // camera tween
  if (tween) {
    const k = Math.min(1, (t - tween.t0) / tween.dur);
    const e = ease(k);
    camera.position.lerpVectors(tween.fromP, tween.toP, e);
    controls.target.lerpVectors(tween.fromT, tween.toT, e);
    if (k >= 1) tween = null;
  }

  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
