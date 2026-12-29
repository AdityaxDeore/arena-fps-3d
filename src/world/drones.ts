// Recon drones: team-neutral extra targets patrolling the sky lanes. LOCAL VISUAL + LOCAL HIT ONLY (not synced over the
// network: each peer flies its own drones on the same deterministic patrol loops; kills are not scored).
// Rendering: drone_lod{0,1,2}.glb (scripts/build_drone.mjs). Per LOD, one InstancedMesh per body material + one for the
// rotors + one for the rotor blur discs, so the whole fleet costs ≤ ~8 draw calls per visible LOD. Each frame every
// drone is binned into LOD0 (< 22 m) / LOD1 (< 55 m) / LOD2 by camera distance; bounding spheres are recomputed over the
// live instances so frustum culling stays correct while they move.
// Lifecycle: patrol (hover bob, bank into turns, rotors spinning) → hit (white-hot flash, sparks) → shot down (falls,
// tumbles, trails smoke) → ground impact explosion → respawn on its loop after 14 s.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { applyWear } from './wear';
import type { FX } from './fx';
import man from './v8_manifest.json';

const BASE = import.meta.env.BASE_URL + 'assets/models/v8/';
const HP = 60;
const LOD_D = [30, 75];
/** heavy recon class: the 1.2 m scan model flown at 1.9x (2.4 m span) so it reads at lane distance */
export const DRONE_SCALE = 1.9;

/** sun rim shared by drones (main sets direction + colour once) */
export const SUN_RIM = { dir: { value: new THREE.Vector3(1, 0.2, 0) }, color: { value: new THREE.Color(1, 0.7, 0.45) } };

/** runtime material prep shared by the game and tools/viewer.ts */
export function prepDrone(root: THREE.Object3D, cache = new Map<string, THREE.Material>()) {
  root.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial, name = src.name;
    let mat = cache.get(name) as THREE.MeshStandardMaterial | undefined;
    if (!mat) {
      mat = src;
      if (name === 'shell') applyWear(mat, { mode: 'tri', key: 'drone-shell', width: 0.007, freq: 60, edge: 1.15, flat: 0.05, bare: 0x9a9a98, metal: 1, dust: 0.3, scuff: 0, dustScale: 9 });
      if (name === 'dark') applyWear(mat, { mode: 'tri', key: 'drone-dark', width: 0.005, freq: 70, edge: 0.8, flat: 0.04, bare: 0x4a4a48, metal: 0.2, dust: 0.2, scuff: 0, dustScale: 9 });
      if (name === 'metal' || name === 'motor') applyWear(mat, { mode: 'none', key: 'drone-' + name, dust: 0.15, scuff: 0, dustScale: 9 });
      if (name === 'lens') { mat.emissiveIntensity = 9; mat.toneMapped = true; }
      if (name === 'led') mat.emissiveIntensity = 1.2;
      if (name === 'shell' || name === 'dark') sunRim(mat);
      cache.set(name, mat);
    }
    m.material = mat;
  });
}

/** low-sun rim: back-lit fresnel in the sun colour (reads the silhouette against the bright sky / dust) */
function sunRim(m: THREE.MeshStandardMaterial) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r);
    s.uniforms.uRimDir = SUN_RIM.dir; s.uniforms.uRimC = SUN_RIM.color;
    s.fragmentShader = 'uniform vec3 uRimDir, uRimC;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec3 V = normalize(cameraPosition - vWrW); vec3 N = normalize(vWrN);
    float fr = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    float back = 0.35 + 0.65 * clamp(dot(-V, uRimDir), 0.0, 1.0);
    totalEmissiveRadiance += uRimC * fr * back * 0.55; }`);
  };
  m.customProgramCacheKey = () => key() + '|rim';
}

type Drone = {
  loop: THREE.CatmullRomCurve3; len: number; u: number; speed: number; phase: number;
  pos: THREE.Vector3; yaw: number; bank: number; pitch: number;
  hp: number; state: 'fly' | 'fall' | 'dead'; t: number; flash: number;
  vel: THREE.Vector3; spin: THREE.Vector3; rot: THREE.Euler; smokeT: number; lod: number;
};
type Lod = { body: THREE.InstancedMesh[]; rotor: THREE.InstancedMesh; blur: THREE.InstancedMesh };

/** soft radial glow sprite (white, alpha falls off smoothly) */
function glowTexture() {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** red scan cone: additive, fades along its length and toward its rim (reads as a beam scattering in the dust) */
const BEAM_VS = `varying float vV; varying float vRim;
void main() {
  vV = uv.y;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vRim = abs(dot(n, normalize(cameraPosition - w.xyz)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const BEAM_FS = `uniform vec3 uC; varying float vV; varying float vRim;
void main() {
  float a = pow(vV, 2.2) * smoothstep(0.0, 0.6, vRim) * 0.16;
  gl_FragColor = vec4(uC * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** patrol loops (x, y, z): sky lanes over the north + south lanes, a figure around the warehouse roof, two out over the canyon */
const LOOPS: [number, number, number][][] = [
  [[-26, 9, -12], [-6, 10.5, -15], [14, 9, -12], [26, 8.5, -18], [6, 11, -22], [-18, 10, -20]],
  [[24, 9.5, 13], [4, 10, 17], [-16, 9, 13], [-27, 8.5, 19], [-6, 11.5, 22], [16, 10, 20]],
  [[-16, 13, -9], [0, 14.5, -11], [16, 13, -8], [15, 12.5, 9], [0, 14, 11], [-15, 13, 8]],
  [[-48, 18, -40], [-20, 22, -52], [20, 19, -46], [44, 16, -36], [10, 24, -32], [-30, 20, -30]],
  [[46, 17, 40], [10, 21, 52], [-30, 18, 46], [-50, 15, 30], [-12, 23, 34], [28, 20, 32]],
  [[-60, 12, 6], [-50, 14, -14], [-32, 13, -4], [-36, 11, 14], [-52, 15, 20]],
];

export class DroneFleet {
  readonly root = new THREE.Group();
  private drones: Drone[] = [];
  private lods: Lod[] = [];
  private rotorPos = man.drone.rotorPos.map(p => new THREE.Vector3(p[0], p[1], p[2]));
  private _m = new THREE.Matrix4(); private _r = new THREE.Matrix4(); private _r2 = new THREE.Matrix4(); private _q = new THREE.Quaternion(); private _e = new THREE.Euler(0, 0, 0, 'YXZ');
  private _v = new THREE.Vector3(); private _s = new THREE.Vector3(1, 1, 1); private _c = new THREE.Color(); private _t = new THREE.Vector3();
  private spin = 0;
  private eyeLocal = new THREE.Vector3(0, -0.12, 0.3);
  private eyes!: THREE.Points; private halos!: THREE.Points; private beams!: THREE.InstancedMesh;
  private pins = new Map<number, { p: THREE.Vector3; yaw: number }>();
  tris = 0;
  ready = false;
  /** called when the local player downs a drone */
  onKill: (() => void) | null = null;

  constructor(scene: THREE.Scene, count: number, private fx: FX, private groundAt: (x: number, z: number) => number) {
    for (let i = 0; i < Math.min(count, LOOPS.length); i++) {
      const loop = new THREE.CatmullRomCurve3(LOOPS[i].map(p => new THREE.Vector3(...p)), true, 'centripetal');
      this.drones.push({ loop, len: loop.getLength(), u: i * 0.17 % 1, speed: 4.5 + (i % 3) * 0.8, phase: i * 1.9, pos: new THREE.Vector3(), yaw: 0, bank: 0, pitch: 0,
        hp: HP, state: 'fly', t: 0, flash: 0, vel: new THREE.Vector3(), spin: new THREE.Vector3(), rot: new THREE.Euler(), smokeT: 0, lod: 2 });
    }
    scene.add(this.root);
  }

  async load(lowTier: boolean) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const cache = new Map<string, THREE.Material>();
    const n = this.drones.length;
    const blurMat = new THREE.MeshBasicMaterial({ map: blurTexture(), transparent: true, depthWrite: false, opacity: 0.5, color: 0x8c8a86, side: THREE.DoubleSide });
    const blurGeo = new THREE.CircleGeometry(0.215, 32); blurGeo.rotateX(-Math.PI / 2);
    // low tier never needs LOD0's 27 k triangles: its nearest band uses LOD1
    const files = lowTier ? [1, 1, 2] : [0, 1, 2];
    const scenes = await Promise.all([...new Set(files)].map(async l => [l, (await loader.loadAsync(BASE + `drone_lod${l}.glb`)).scene] as const));
    const byL = new Map(scenes);
    for (let li = 0; li < 3; li++) {
      const sc = byL.get(files[li])!;
      prepDrone(sc, cache);
      const body: THREE.InstancedMesh[] = [];
      let rotor: THREE.InstancedMesh | null = null;
      sc.updateMatrixWorld(true);
      sc.traverse(o => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        const isRotor = o.name === 'rotor' || o.parent?.name === 'rotor';
        const im = new THREE.InstancedMesh(bake(m), m.material, isRotor ? n * 4 : n);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0;
        im.castShadow = li < 2; im.receiveShadow = li === 0;
        if (!isRotor) { im.setColorAt(0, this._c.setRGB(1, 1, 1)); for (let i = 1; i < n; i++) im.setColorAt(i, this._c); }
        this.root.add(im);
        if (isRotor) rotor = im; else body.push(im);
      });
      const blur = new THREE.InstancedMesh(blurGeo, blurMat, n * 4); blur.count = 0; blur.instanceMatrix.setUsage(THREE.DynamicDrawUsage); blur.renderOrder = 2;
      this.root.add(blur);
      this.lods.push({ body, rotor: rotor!, blur });
      if (li === 0) sc.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'lens') { const b = bake(m); b.computeBoundingBox(); b.boundingBox!.getCenter(this.eyeLocal); } });
    }
    // red eye: hot core + wide halo sprites (no fog: the glow is the light itself, the dust around it does the scattering)
    const glow = glowTexture();
    const pts = (size: number, c: number, op: number) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ map: glow, size, color: c, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: true }));
      p.frustumCulled = false; p.renderOrder = 5; this.root.add(p); return p;
    };
    this.eyes = pts(0.55, 0xff3a1c, 1); this.halos = pts(3.2, 0xff2a10, 0.45);
    const cone = new THREE.CylinderGeometry(0.02, 1.9, 13, 20, 1, true); cone.translate(0, -6.5, 0); cone.rotateX(-(Math.PI / 2 - 0.62)); // -Y → forward-down (local +Z is the flight direction)
    this.beams = new THREE.InstancedMesh(cone, new THREE.ShaderMaterial({ vertexShader: BEAM_VS, fragmentShader: BEAM_FS, uniforms: { uC: { value: new THREE.Color(1.0, 0.16, 0.06) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), n);
    this.beams.count = 0; this.beams.frustumCulled = false; this.beams.renderOrder = 4; this.root.add(this.beams);
    this.tris = man.drone.tris[files[0]];
    this.ready = true;
  }

  /** ray vs drone spheres; returns the nearest hit within maxD */
  raycast(o: THREE.Vector3, d: THREE.Vector3, maxD: number): { i: number; t: number } | null {
    let best: { i: number; t: number } | null = null;
    const R = man.drone.radius * DRONE_SCALE;
    this.drones.forEach((dr, i) => {
      if (dr.state !== 'fly') return;
      const ox = o.x - dr.pos.x, oy = o.y - dr.pos.y, oz = o.z - dr.pos.z;
      const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - R * R, disc = b * b - c;
      if (disc < 0) return;
      const t = -b - Math.sqrt(disc);
      if (t > 0 && t < maxD && (!best || t < best.t)) best = { i, t };
    });
    return best;
  }

  /** apply damage at a hit point (local only) */
  damage(i: number, dmg: number, at: THREE.Vector3, dir: THREE.Vector3) {
    const d = this.drones[i]; if (!d || d.state !== 'fly') return false;
    d.hp -= dmg; d.flash = 1;
    this.fx.impact(at, this._v.copy(dir).negate(), 'drone');
    if (d.hp <= 0) {
      d.state = 'fall'; d.t = 0;
      d.vel.copy(dir).multiplyScalar(3.5).add(this._t.set(0, 1.2, 0)).add(this._v.copy(this.loopTangent(d)).multiplyScalar(d.speed * 0.8));
      d.spin.set((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6);
      d.rot.set(d.pitch, d.yaw, d.bank, 'YXZ');
      this.fx.explosion(d.pos, 0.35);
      this.onKill?.();
      return true;
    }
    return false;
  }

  private loopTangent(d: Drone) { return d.loop.getTangentAt(d.u, this._t); }

  get alive() { return this.drones.filter(d => d.state === 'fly').length; }
  /** QA: position of drone i */
  pos(i: number) { return this.drones[i]?.pos.clone(); }
  /** QA: hold drone i at a fixed point / heading (null releases it back to its loop) */
  pin(i: number, p: [number, number, number] | null, yaw = 0) { if (p) this.pins.set(i, { p: new THREE.Vector3(...p), yaw }); else this.pins.delete(i); }

  update(dt: number, cam: THREE.Vector3) {
    if (!this.ready) return;
    this.spin += dt * 62;
    const counts = [0, 0, 0], rc = [0, 0, 0];
    let ne = 0; const ep = this.eyes.geometry.attributes.position as THREE.BufferAttribute, hp = this.halos.geometry.attributes.position as THREE.BufferAttribute;
    for (const d of this.drones) {
      if (d.state === 'fly') {
        d.u = (d.u + (d.speed * dt) / d.len) % 1;
        d.loop.getPointAt(d.u, d.pos);
        const tg = d.loop.getTangentAt(d.u, this._t);
        const ahead = d.loop.getTangentAt((d.u + 0.02) % 1, this._v);
        const turn = tg.x * ahead.z - tg.z * ahead.x;                               // signed curvature → bank
        d.yaw = Math.atan2(tg.x, tg.z);
        d.bank += (THREE.MathUtils.clamp(-turn * 9, -0.45, 0.45) - d.bank) * Math.min(1, dt * 3);
        d.pitch += (0.12 + Math.sin(d.phase + performance.now() * 0.0009) * 0.03 - d.pitch) * Math.min(1, dt * 2);
        d.pos.y += Math.sin(d.phase + performance.now() * 0.0017) * 0.18;
        const pin = this.pins.get(this.drones.indexOf(d));
        if (pin) { d.pos.copy(pin.p); d.pos.y += Math.sin(d.phase + performance.now() * 0.0017) * 0.06; d.yaw = pin.yaw; d.bank = 0; }
        this._e.set(d.pitch, d.yaw, d.bank, 'YXZ');
      } else if (d.state === 'fall') {
        d.t += dt; d.vel.y -= 9.8 * dt; d.pos.addScaledVector(d.vel, dt);
        d.rot.x += d.spin.x * dt; d.rot.y += d.spin.y * dt; d.rot.z += d.spin.z * dt;
        this._e.copy(d.rot);
        d.smokeT -= dt; if (d.smokeT <= 0) { d.smokeT = 0.05; this.fx.smoke(d.pos, 0.9); }
        const g = this.groundAt(d.pos.x, d.pos.z);
        if (d.pos.y <= g + 0.25 || d.t > 4) { d.pos.y = Math.max(d.pos.y, g + 0.3); this.fx.explosion(d.pos, 1); d.state = 'dead'; d.t = 0; }
      } else {
        d.t += dt; if (d.t > 14) { d.state = 'fly'; d.hp = HP; d.u = Math.random(); d.flash = 0; }
        continue;
      }
      d.flash = Math.max(0, d.flash - dt * 7);
      const dist = d.pos.distanceTo(cam);
      const l = dist < LOD_D[0] ? 0 : dist < LOD_D[1] ? 1 : 2;
      d.lod = l;
      const L = this.lods[l], j = counts[l]++;
      this._q.setFromEuler(this._e);
      this._s.setScalar(DRONE_SCALE);
      this._m.compose(d.pos, this._q, this._s);
      if (d.state === 'fly') {
        this._v.copy(this.eyeLocal).applyMatrix4(this._m);
        ep.setXYZ(ne, this._v.x, this._v.y, this._v.z); hp.setXYZ(ne, this._v.x, this._v.y, this._v.z);
        this._r.copy(this._m).multiply(this._r2.makeTranslation(this.eyeLocal.x, this.eyeLocal.y, this.eyeLocal.z)).multiply(this._r2.makeScale(1 / DRONE_SCALE, 1 / DRONE_SCALE, 1 / DRONE_SCALE));
        this.beams.setMatrixAt(ne, this._r); ne++;
      }
      const f = d.flash, burnt = d.state === 'fall' ? 0.35 : 1;
      this._c.setRGB(burnt + f * 4, burnt + f * 3, burnt + f * 2.2);
      for (const im of L.body) { im.setMatrixAt(j, this._m); im.setColorAt(j, this._c); }
      // rotors: spinning at the arm tips (opposite directions on the diagonals), blur disc fades in with speed
      const rs = d.state === 'fly' ? this.spin : this.spin * 0.15;
      for (let k = 0; k < 4; k++) {
        const dir = k % 2 ? 1 : -1;
        this._r.makeRotationY(rs * dir + k).setPosition(this.rotorPos[k]);
        const mm = this._r.premultiply(this._m);
        const ri = rc[l]++;
        L.rotor.setMatrixAt(ri, mm);
        this._r.makeRotationY(rs * dir * 0.13).setPosition(this.rotorPos[k].x, this.rotorPos[k].y + 0.014, this.rotorPos[k].z);
        L.blur.setMatrixAt(ri, this._r.premultiply(this._m));
      }
    }
    this.eyes.geometry.setDrawRange(0, ne); this.halos.geometry.setDrawRange(0, ne); ep.needsUpdate = true; hp.needsUpdate = true;
    this.beams.count = ne; this.beams.instanceMatrix.needsUpdate = true;
    this.lods.forEach((L, l) => {
      for (const im of L.body) { im.count = counts[l]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; if (counts[l]) im.computeBoundingSphere(); }
      L.rotor.count = rc[l]; L.rotor.instanceMatrix.needsUpdate = true; if (rc[l]) L.rotor.computeBoundingSphere();
      L.blur.count = rc[l]; L.blur.instanceMatrix.needsUpdate = true; if (rc[l]) L.blur.computeBoundingSphere();
    });
  }
}

/** meshopt-quantized glTF keeps a dequantization transform on the node: expand attributes to float and bake it in */
export function bake(m: THREE.Mesh) {
  const g = m.geometry.clone();
  for (const [k, a] of Object.entries(g.attributes)) {
    const src = a as THREE.BufferAttribute;
    if (src.array instanceof Float32Array && !(src as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
    const out = new Float32Array(src.count * src.itemSize);
    for (let i = 0; i < src.count; i++) for (let c = 0; c < src.itemSize; c++) out[i * src.itemSize + c] = src.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(out, src.itemSize));
  }
  g.applyMatrix4(m.matrixWorld);
  g.computeBoundingSphere();
  return g;
}

/** rotor motion-blur disc: radial streak ring, darker toward the tips */
function blurTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!, img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2), r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const blade = 0.5 + 0.5 * Math.cos(a * 2);                                     // two-blade sweep density
    const ring = r < 0.1 ? 0 : r > 0.98 ? 0 : (0.25 + 0.35 * blade) * Math.min(1, (r - 0.1) / 0.15) * (1 - Math.pow(r, 6)) * (0.8 + 0.2 * Math.sin(r * 40));
    const i = (y * S + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(ring * 255);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
