// Pooled combat VFX. No per-frame allocation: everything lives in fixed ring buffers created once.
//   Sprites  GPU-driven particles (one InstancedBufferGeometry per blend mode → 2 draw calls): spawn writes start position,
//            velocity, birth/life/size, colour, gravity/drag/kind into instanced attributes; the vertex shader integrates
//            the motion, so a particle costs nothing on the CPU after spawn. Kinds: round billboard, velocity-stretched
//            streak (sparks, tracers), smoke puff (rotating). Fades where the quad meets the ground (height soft-fade —
//            there is no scene depth texture on the direct-render tiers) and near the camera.
//   Chunks   CPU-simulated InstancedMesh pools: rock chips / metal shards / drone debris, brass shell casings (bounce + rest)
//   Rings    ground shockwave rings for explosions;   one pooled PointLight for the explosion flash
// Material-aware impacts: metal → sparks + hot streaks, concrete → grey chips + dust, wood → splinters, sand → dust puff
// + pebble spray, rock → stone chips + dust.
import * as THREE from 'three';

export type Surface = 'metal' | 'concrete' | 'wood' | 'sand' | 'rock' | 'drone';
const METAL = /^(container|tank|pole|rail|vent|hatch|drums|barrel\d?|ladder|gantry|g?stairs|landing|roof|ubox\d|aircon|propane|hydrant|trash|flood\w*|pipe|bollard|destructible-b)$/;
const WOOD = /^(crates?|crate\d|pallet|table|ramp|destructible)$/;
const SAND = /^(ground|sandbags|tyres)$/;
/** collider tag → impact surface */
export const surfaceOf = (tag: string | undefined): Surface => (!tag ? 'sand' : METAL.test(tag) ? 'metal' : WOOD.test(tag) ? 'wood' : SAND.test(tag) ? 'sand' : tag === 'rock' ? 'rock' : 'concrete');

// ---------------------------------------------------------------- procedural sprite atlas (2 × 2): dot, puff, streak, star
function atlas() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S * 2;
  const g = c.getContext('2d')!;
  // soft dot
  let gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  // smoke puff: clustered soft blobs with value noise
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const a = rnd() * 6.283, r = rnd() * S * 0.26, x = S + S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r, rr = S * (0.12 + rnd() * 0.16);
    gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, 6.283); g.fill();
  }
  // streak (horizontal, hot core)
  gr = g.createLinearGradient(0, S + S / 2 - 10, 0, S + S / 2 + 10);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(6, S + S / 2 - 10, S - 12, 20);
  const fade = g.createLinearGradient(0, 0, S, 0); fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.15, 'rgba(0,0,0,0)'); fade.addColorStop(0.85, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = fade; g.fillRect(0, S, S, S); g.globalCompositeOperation = 'source-over';
  // muzzle star: 5 tapered petals + core
  g.save(); g.translate(S + S / 2, S + S / 2);
  for (let i = 0; i < 5; i++) {
    g.rotate(6.283 / 5);
    gr = g.createLinearGradient(0, 0, S * 0.48, 0); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, -S * 0.07); g.lineTo(S * 0.48, 0); g.lineTo(0, S * 0.07); g.fill();
  }
  gr = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.3); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, S * 0.3, 0, 6.283); g.fill(); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

const VS = /* glsl */ `
attribute vec3 aP0; attribute vec3 aV; attribute vec4 aT; attribute vec4 aC; attribute vec4 aK;
uniform float uTime; uniform float uAspect;
varying vec2 vUv; varying vec4 vC; varying float vSoft;
void main() {
  float age = uTime - aT.x, t = age / aT.y;
  vC = aC; vUv = uv;
  if (t < 0.0 || t > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float drag = max(aK.y, 1e-3), e = exp(-drag * age);
  vec3 p = aP0 + aV * (1.0 - e) / drag + vec3(0.0, -0.5 * aK.x * age * age, 0.0);
  vec3 vel = aV * e + vec3(0.0, -aK.x * age, 0.0);
  float kind = floor(aK.z), size = mix(aT.z, aT.w, kind == 2.0 ? sqrt(t) : t);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec2 q = position.xy;
  if (kind == 1.0) {
    // velocity-aligned streak: long axis along the projected velocity
    vec3 dv = (modelViewMatrix * vec4(vel, 0.0)).xyz;
    vec2 d2 = dv.xy; float l = length(d2);
    vec2 ax = l > 1e-4 ? d2 / l : vec2(1.0, 0.0);
    float stretch = 1.0 + aK.w * length(vel);
    mv.xy += ax * q.x * size * stretch + vec2(-ax.y, ax.x) * q.y * size * 0.35;
  } else {
    float a = fract(aK.w) * 6.283 + (kind == 2.0 ? age * (fract(aK.w * 7.0) - 0.5) * 1.2 : 0.0);
    mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a));
    mv.xy += R * q * size;
  }
  // alpha over life: flashes/sparks fade out, smoke fades in then out
  float life = kind == 2.0 ? smoothstep(0.0, 0.12, t) * (1.0 - t) * (1.0 - t) : (1.0 - t * t);
  vC.a *= life;
  // soft against the ground (y = 0) and the camera
  vSoft = clamp(p.y / max(size * 0.6, 0.02), 0.0, 1.0) * clamp((-mv.z - 0.15) / 0.6, 0.0, 1.0);
  // atlas cell: kind 0 → dot, 1 → streak, 2 → puff, 3 → star
  vec2 cell = kind == 0.0 ? vec2(0.0, 0.5) : kind == 1.0 ? vec2(0.0, 0.0) : kind == 2.0 ? vec2(0.5, 0.5) : vec2(0.5, 0.0);
  vUv = cell + uv * 0.5;
  gl_Position = projectionMatrix * mv;
}`;
const FS = /* glsl */ `
uniform sampler2D uMap; uniform float uAdd;
varying vec2 vUv; varying vec4 vC; varying float vSoft;
void main() {
  vec4 tx = texture2D(uMap, vUv);
  float a = tx.a * vC.a * vSoft;
  if (a < 0.003) discard;
  gl_FragColor = uAdd > 0.5 ? vec4(vC.rgb * tx.rgb * a, 1.0) : vec4(vC.rgb * tx.rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Sprites {
  readonly mesh: THREE.Mesh;
  private p0: Float32Array; private v: Float32Array; private t: Float32Array; private c: Float32Array; private k: Float32Array;
  private attrs: THREE.InstancedBufferAttribute[];
  private head = 0; private lo = Infinity; private hi = -1;
  readonly cap: number;
  constructor(cap: number, map: THREE.Texture, additive: boolean, readonly time: { value: number }) {
    this.cap = cap;
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
    const mk = (n: number) => new Float32Array(cap * n);
    this.p0 = mk(3); this.v = mk(3); this.t = mk(4); this.c = mk(4); this.k = mk(4);
    for (let i = 0; i < cap; i++) this.t[i * 4] = -1e6; // all dead
    this.attrs = [new THREE.InstancedBufferAttribute(this.p0, 3), new THREE.InstancedBufferAttribute(this.v, 3), new THREE.InstancedBufferAttribute(this.t, 4), new THREE.InstancedBufferAttribute(this.c, 4), new THREE.InstancedBufferAttribute(this.k, 4)];
    ['aP0', 'aV', 'aT', 'aC', 'aK'].forEach((n, i) => { this.attrs[i].setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, this.attrs[i]); });
    g.instanceCount = cap;
    const m = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uTime: time, uMap: { value: map }, uAdd: { value: additive ? 1 : 0 }, uAspect: { value: 1 } },
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false; // positions are integrated in the shader; the pool spans the whole map
    this.mesh.renderOrder = additive ? 3 : 2;
  }
  /** kind: 0 dot · 1 streak · 2 smoke · 3 star. `stretch` (streaks) = length gain per m/s; otherwise a rotation seed */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number,
    r: number, g: number, b: number, a: number, grav: number, drag: number, kind: number, stretch = Math.random()) {
    const i = this.head; this.head = (this.head + 1) % this.cap;
    this.p0[i * 3] = x; this.p0[i * 3 + 1] = y; this.p0[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.t[i * 4] = this.time.value; this.t[i * 4 + 1] = life; this.t[i * 4 + 2] = s0; this.t[i * 4 + 3] = s1;
    this.c[i * 4] = r; this.c[i * 4 + 1] = g; this.c[i * 4 + 2] = b; this.c[i * 4 + 3] = a;
    this.k[i * 4] = grav; this.k[i * 4 + 1] = drag; this.k[i * 4 + 2] = kind; this.k[i * 4 + 3] = stretch;
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
  }
  flush() {
    if (this.hi < 0) return;
    const sizes = [3, 3, 4, 4, 4];
    this.attrs.forEach((a, j) => { a.clearUpdateRanges(); a.addUpdateRange(this.lo * sizes[j], (this.hi - this.lo + 1) * sizes[j]); a.needsUpdate = true; });
    this.lo = Infinity; this.hi = -1;
  }
}

/** CPU pool of small lit meshes with simple ballistic motion, ground bounce and rest */
class Chunks {
  readonly mesh: THREE.InstancedMesh;
  private pos: Float32Array; private vel: Float32Array; private rot: Float32Array; private spin: Float32Array; private life: Float32Array; private scl: Float32Array;
  private head = 0; private active = 0;
  private q = new THREE.Quaternion(); private e = new THREE.Euler(); private m = new THREE.Matrix4(); private s = new THREE.Vector3(); private p = new THREE.Vector3(); private col = new THREE.Color();
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly cap: number, private bounce = 0.35) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.count = cap;
    this.pos = new Float32Array(cap * 3); this.vel = new Float32Array(cap * 3); this.rot = new Float32Array(cap * 3); this.spin = new Float32Array(cap * 3);
    this.life = new Float32Array(cap); this.scl = new Float32Array(cap);
    this.m.makeScale(0, 0, 0); for (let i = 0; i < cap; i++) { this.mesh.setMatrixAt(i, this.m); this.mesh.setColorAt(i, this.col.setRGB(1, 1, 1)); }
  }
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, scale: number, life: number, c: THREE.Color) {
    const i = this.head; this.head = (this.head + 1) % this.cap;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.rot.set([Math.random() * 6, Math.random() * 6, Math.random() * 6], i * 3);
    this.spin.set([(Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24], i * 3);
    this.life[i] = life; this.scl[i] = scale; this.mesh.setColorAt(i, c);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.active = Math.max(this.active, 1);
  }
  update(dt: number, groundAt: (x: number, z: number) => number) {
    if (!this.active) return;
    let any = 0;
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      if (this.life[i] <= 0) { this.m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this.m); continue; }
      any++;
      const g = groundAt(this.pos[j], this.pos[j + 2]);
      const resting = this.pos[j + 1] <= g + 0.002 && Math.abs(this.vel[j + 1]) < 0.4;
      if (!resting) {
        this.vel[j + 1] -= 9.8 * dt;
        for (let a = 0; a < 3; a++) { this.pos[j + a] += this.vel[j + a] * dt; this.rot[j + a] += this.spin[j + a] * dt; }
        if (this.pos[j + 1] < g) { this.pos[j + 1] = g; this.vel[j + 1] *= -this.bounce; this.vel[j] *= 0.55; this.vel[j + 2] *= 0.55; for (let a = 0; a < 3; a++) this.spin[j + a] *= 0.5; }
      }
      const sc = this.scl[i] * Math.min(1, this.life[i] / 0.4);
      this.q.setFromEuler(this.e.set(this.rot[j], this.rot[j + 1], this.rot[j + 2]));
      this.m.compose(this.p.set(this.pos[j], this.pos[j + 1], this.pos[j + 2]), this.q, this.s.set(sc, sc, sc));
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) this.active = 0;
  }
}

const RING_VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const RING_FS = 'uniform float uA;uniform vec3 uC;varying vec2 vUv;void main(){float r=length(vUv-.5)*2.;float a=smoothstep(.72,.9,r)*(1.-smoothstep(.9,1.,r))*uA;gl_FragColor=vec4(uC*a,1.);}';

export class FX {
  readonly root = new THREE.Group();
  private time = { value: 0 };
  private add: Sprites; private alpha: Sprites;
  private chips: Chunks; private casings: Chunks; private debris: Chunks;
  private rings: { m: THREE.Mesh; t: number; s: number }[] = [];
  private light = new THREE.PointLight(0xffa050, 0, 26, 1.6);
  private lightT = 0;
  /** spawn-count multiplier per quality tier (Low 0.35 · Med 0.7 · High 1) */
  budget = 1;
  private c = new THREE.Color();
  constructor(scene: THREE.Scene, private groundAt: (x: number, z: number) => number, caps = { add: 1400, alpha: 1100 }) {
    const map = atlas();
    this.add = new Sprites(caps.add, map, true, this.time);
    this.alpha = new Sprites(caps.alpha, map, false, this.time);
    const chipGeo = new THREE.IcosahedronGeometry(1, 0); chipGeo.scale(1, 0.55, 0.8);
    this.chips = new Chunks(chipGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, flatShading: true }), 96);
    const shell = new THREE.CylinderGeometry(0.0048, 0.0048, 0.038, 8); shell.rotateZ(Math.PI / 2);
    this.casings = new Chunks(shell, new THREE.MeshStandardMaterial({ color: 0xc8963c, roughness: 0.28, metalness: 1 }), 40, 0.42);
    const deb = new THREE.BoxGeometry(1, 0.25, 0.6);
    this.debris = new Chunks(deb, new THREE.MeshStandardMaterial({ color: 0x3a3a36, roughness: 0.55, metalness: 0.6 }), 48, 0.3);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: RING_VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 }, uC: { value: new THREE.Color(1, 0.62, 0.32) } } }));
      m.rotation.x = -Math.PI / 2; m.visible = false; m.frustumCulled = false; this.rings.push({ m, t: 1, s: 1 }); this.root.add(m);
    }
    this.root.add(this.add.mesh, this.alpha.mesh, this.chips.mesh, this.casings.mesh, this.debris.mesh, this.light);
    scene.add(this.root);
  }
  private n(k: number) { return Math.max(1, Math.round(k * this.budget)); }
  private rs(s = 1) { return (Math.random() - 0.5) * 2 * s; }

  /** bullet impact on a surface; n = surface normal (approximate is fine) */
  impact(p: THREE.Vector3, n: THREE.Vector3, s: Surface) {
    const { x, y, z } = p;
    if (s === 'metal' || s === 'drone') {
      for (let i = 0, k = this.n(14); i < k; i++) {
        const sp = 3 + Math.random() * 7;
        this.add.spawn(x, y, z, (n.x + this.rs(0.8)) * sp, (n.y + this.rs(0.8) + 0.4) * sp, (n.z + this.rs(0.8)) * sp, 0.18 + Math.random() * 0.35, 0.012, 0.006, 1.6, 0.9, 0.42, 1, 9.8, 1.2, 1, 0.018);
      }
      this.add.spawn(x, y, z, 0, 0, 0, 0.06, 0.12, 0.22, 1.4, 0.95, 0.6, 1, 0, 1, 3);
      for (let i = 0, k = this.n(2); i < k; i++) this.alpha.spawn(x + n.x * 0.05, y + n.y * 0.05, z + n.z * 0.05, n.x * 0.4 + this.rs(0.2), 0.3, n.z * 0.4 + this.rs(0.2), 0.9, 0.08, 0.4, 0.42, 0.4, 0.38, 0.35, -0.3, 1.5, 2);
    } else {
      // dust colour + chip colour per surface
      const dust = s === 'sand' ? [0.62, 0.48, 0.32] : s === 'rock' ? [0.55, 0.44, 0.33] : s === 'wood' ? [0.5, 0.4, 0.28] : [0.62, 0.6, 0.56];
      const chip = s === 'sand' ? 0x8a6a48 : s === 'rock' ? 0x8a6c52 : s === 'wood' ? 0x9a7448 : 0xa8a49a;
      for (let i = 0, k = this.n(s === 'sand' ? 5 : 3); i < k; i++) {
        const up = 0.6 + Math.random();
        this.alpha.spawn(x, y, z, (n.x + this.rs(0.5)) * up, (n.y * up + 0.5) * (s === 'sand' ? 1.6 : 1), (n.z + this.rs(0.5)) * up, 1.1 + Math.random() * 0.8, 0.1, s === 'sand' ? 0.85 : 0.6, dust[0], dust[1], dust[2], 0.55, 0.15, 2.2, 2);
      }
      for (let i = 0, k = this.n(s === 'wood' ? 6 : 5); i < k; i++) {
        const sp = 2 + Math.random() * 4;
        this.chips.spawn(x + n.x * 0.03, y + n.y * 0.03, z + n.z * 0.03, (n.x + this.rs(0.7)) * sp, (n.y + this.rs(0.5) + 0.6) * sp, (n.z + this.rs(0.7)) * sp, (s === 'wood' ? 0.012 : 0.009) + Math.random() * 0.012, 1.6 + Math.random(), this.c.set(chip).multiplyScalar(0.8 + Math.random() * 0.4));
      }
      if (s !== 'sand' && s !== 'wood') for (let i = 0, k = this.n(4); i < k; i++) {
        const sp = 2 + Math.random() * 3;
        this.add.spawn(x, y, z, (n.x + this.rs(0.6)) * sp, (n.y + this.rs(0.6) + 0.3) * sp, (n.z + this.rs(0.6)) * sp, 0.08 + Math.random() * 0.1, 0.008, 0.004, 1.0, 0.7, 0.4, 0.8, 9.8, 1, 1, 0.012);
      }
    }
  }

  /** world-space muzzle smoke wisp (the flash sprite itself lives on the viewmodel) */
  muzzleSmoke(p: THREE.Vector3, d: THREE.Vector3) {
    for (let i = 0, k = this.n(2); i < k; i++)
      this.alpha.spawn(p.x, p.y, p.z, d.x * 1.2 + this.rs(0.15), d.y * 1.2 + 0.25, d.z * 1.2 + this.rs(0.15), 0.9 + Math.random() * 0.5, 0.04, 0.32, 0.72, 0.7, 0.66, 0.22, -0.25, 2.6, 2);
  }

  /** travelling tracer: a hot streak moving at ~260 m/s that dies where the round lands */
  tracer(o: THREE.Vector3, d: THREE.Vector3, dist: number, c: THREE.ColorRepresentation = 0xffc070) {
    const v = 260, life = Math.max(0.02, dist / v);
    this.c.set(c);
    this.add.spawn(o.x, o.y, o.z, d.x * v, d.y * v, d.z * v, life, 0.03, 0.03, this.c.r * 2.2, this.c.g * 2.2, this.c.b * 2.2, 0.9, 0, 0.001, 1, 0.0042);
  }

  /** brass casing ejected to the right/up of the weapon */
  casing(p: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3) {
    const s = 2.2 + Math.random();
    this.casings.spawn(p.x, p.y, p.z, right.x * s + up.x * 1.4 + this.rs(0.3), right.y * s + up.y * 1.6 + 0.8, right.z * s + up.z * 1.4 + this.rs(0.3), 1, 2.4, this.c.set(0xffffff));
  }

  /** drone kills, grenade-launcher rounds, fuel drums. scale 1 ≈ 40 mm HE */
  explosion(p: THREE.Vector3, scale = 1) {
    const { x, y, z } = p, S = scale;
    // fireball: hot core flashes + rolling orange puffs (additive), then soot
    for (let i = 0, k = this.n(18); i < k; i++) {
      const sp = (1.5 + Math.random() * 4) * S, h = Math.random();
      this.add.spawn(x, y + 0.2, z, this.rs(1) * sp, (0.4 + Math.random()) * sp * 0.8, this.rs(1) * sp, 0.35 + Math.random() * 0.45, 0.5 * S, (1.6 + Math.random()) * S, 2.2, 0.9 + 0.5 * h, 0.35 + 0.2 * h, 0.95, -1.5, 3.5, 2);
    }
    this.add.spawn(x, y + 0.3, z, 0, 0, 0, 0.12, 1.2 * S, 3.2 * S, 3, 2.2, 1.2, 1, 0, 1, 3);
    // sparks + embers
    for (let i = 0, k = this.n(36); i < k; i++) {
      const sp = (5 + Math.random() * 12) * S;
      const dx = this.rs(1), dy = Math.random() * 0.9 + 0.1, dz = this.rs(1), l = Math.hypot(dx, dy, dz);
      this.add.spawn(x, y + 0.2, z, dx / l * sp, dy / l * sp, dz / l * sp, 0.5 + Math.random() * 1.1, 0.03, 0.015, 1.8, 0.95, 0.4, 1, 9.8, 0.8, 1, 0.012);
    }
    // smoke column: dark, rising, growing, long-lived
    for (let i = 0, k = this.n(16); i < k; i++) {
      const u = Math.random();
      this.alpha.spawn(x + this.rs(0.6 * S), y + 0.3 + u * 1.5 * S, z + this.rs(0.6 * S), this.rs(0.8), (1.2 + u * 2.2) * S, this.rs(0.8), 3 + Math.random() * 3, 0.9 * S, (3.5 + Math.random() * 2) * S, 0.16 + u * 0.12, 0.15 + u * 0.1, 0.14 + u * 0.09, 0.75, -0.25, 0.55, 2);
    }
    // ground dust skirt
    for (let i = 0, k = this.n(10); i < k; i++) {
      const a = Math.random() * 6.283, sp = (3 + Math.random() * 3) * S;
      this.alpha.spawn(x, Math.max(0.15, y * 0.2), z, Math.cos(a) * sp, 0.4, Math.sin(a) * sp, 1.6 + Math.random(), 0.6 * S, 2.2 * S, 0.6, 0.48, 0.34, 0.5, 0.05, 1.8, 2);
    }
    // debris chunks + rock chips
    for (let i = 0, k = this.n(10); i < k; i++) {
      const sp = (3 + Math.random() * 6) * S;
      this.debris.spawn(x, y + 0.2, z, this.rs(1) * sp, (0.6 + Math.random()) * sp, this.rs(1) * sp, (0.03 + Math.random() * 0.05) * S, 4 + Math.random() * 2, this.c.setRGB(0.25, 0.25, 0.23));
    }
    for (let i = 0, k = this.n(10); i < k; i++) {
      const sp = (2 + Math.random() * 5) * S;
      this.chips.spawn(x, y + 0.1, z, this.rs(1) * sp, (0.5 + Math.random()) * sp, this.rs(1) * sp, 0.02 + Math.random() * 0.03, 2.5 + Math.random(), this.c.set(0x7a6248));
    }
    // shockwave ring on the ground
    const r = this.rings.find(q => q.t >= 1) ?? this.rings[0];
    r.t = 0; r.s = 7 * S; r.m.position.set(x, Math.max(0.05, groundSafe(this.groundAt(x, z)) + 0.05), z); r.m.visible = true;
    this.light.position.set(x, y + 1, z); this.light.intensity = 260 * S; this.lightT = 0.45;
  }

  /** dark smoke puff trailing a falling drone */
  smoke(p: THREE.Vector3, k = 1) {
    this.alpha.spawn(p.x, p.y, p.z, this.rs(0.3), 0.6, this.rs(0.3), 1.8 + Math.random(), 0.2 * k, 1.1 * k, 0.12, 0.11, 0.1, 0.7, -0.2, 0.9, 2);
    if (Math.random() < 0.5) this.add.spawn(p.x, p.y, p.z, this.rs(0.5), 0.5, this.rs(0.5), 0.25, 0.15, 0.3, 2, 0.9, 0.35, 0.8, -1, 2, 2);
  }

  update(dt: number) {
    this.time.value += dt;
    this.add.flush(); this.alpha.flush();
    this.chips.update(dt, this.groundAt); this.casings.update(dt, this.groundAt); this.debris.update(dt, this.groundAt);
    for (const r of this.rings) {
      if (r.t >= 1) continue;
      r.t = Math.min(1, r.t + dt / 0.55);
      const e = 1 - (1 - r.t) * (1 - r.t);
      r.m.scale.setScalar(0.5 + e * r.s); (r.m.material as THREE.ShaderMaterial).uniforms.uA.value = (1 - r.t) * 0.9;
      if (r.t >= 1) r.m.visible = false;
    }
    if (this.lightT > 0) { this.lightT -= dt; this.light.intensity *= Math.exp(-dt * 9); if (this.lightT <= 0) this.light.intensity = 0; }
  }
}
const groundSafe = (g: number) => (Number.isFinite(g) ? g : 0);

/** viewmodel muzzle flash: two crossed star sprites at the muzzle (additive), random roll + scale per shot */
export class MuzzleFlash {
  readonly obj = new THREE.Group();
  private t = 0;
  private mats: THREE.MeshBasicMaterial[] = [];
  constructor() {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d')!; g.translate(S / 2, S / 2);
    for (let i = 0; i < 6; i++) {
      g.rotate(6.283 / 6);
      const gr = g.createLinearGradient(0, 0, S * 0.5, 0); gr.addColorStop(0, 'rgba(255,236,190,1)'); gr.addColorStop(0.4, 'rgba(255,170,70,.75)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, -S * (i % 2 ? 0.05 : 0.08)); g.lineTo(S * (i % 2 ? 0.34 : 0.5), 0); g.lineTo(0, S * (i % 2 ? 0.05 : 0.08)); g.fill();
    }
    const cr = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.22); cr.addColorStop(0, 'rgba(255,250,230,1)'); cr.addColorStop(1, 'rgba(255,190,90,0)');
    g.fillStyle = cr; g.beginPath(); g.arc(0, 0, S * 0.22, 0, 6.283); g.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    // front-facing star + a side "cone" sprite along the barrel
    for (let i = 0; i < 2; i++) {
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(2.2, 1.6, 1.0), toneMapped: true, fog: false });
      const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      if (i === 1) { q.rotation.y = Math.PI / 2; q.scale.set(1.6, 0.7, 1); q.position.z = -0.05; }
      q.renderOrder = 5; q.frustumCulled = false; this.mats.push(m); this.obj.add(q);
    }
    this.obj.visible = false;
  }
  fire(size = 0.09) { this.t = 0.045; this.obj.visible = true; this.obj.rotation.z = Math.random() * 6.283; this.obj.scale.setScalar(size * (0.8 + Math.random() * 0.5)); }
  update(dt: number) { if (this.t <= 0) return; this.t -= dt; if (this.t <= 0) this.obj.visible = false; }
}
