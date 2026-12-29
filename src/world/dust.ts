// Golden-hour atmosphere: drifting dust motes + faked light shafts.
//   Motes  one draw call. A fixed pool (count per tier: Low 0-200 · Med 800 · High 2000) lives in a camera-centred box
//          that wraps in the vertex shader (mod), so the volume is endless and the CPU never touches it after creation.
//          Height distribution is skewed: dense in the first ~1.2 m (kicked-up sand along the lanes), sparse at eye level,
//          a few large slow motes higher up that catch the sun. Lit with a forward-scattering phase term, so looking
//          toward the low sun the dust glows warm; looking away it is a faint grey. Soft sprites, near-camera fade.
//   Shafts additive planes with a scrolling noise mask where the sun enters the warehouse (doorways on the sun side) and
//          a long wedge through each skylight. They fade when seen edge-on and when the camera is inside them.
import * as THREE from 'three';

const MOTE_VS = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime; uniform vec3 uCam; uniform vec3 uBox; uniform vec3 uWind; uniform vec3 uSun;
varying float vA; varying vec3 vCol; varying vec2 vUv; varying float vPuff;
uniform vec3 uSunC; uniform vec3 uAmb;
void main() {
  vUv = uv;
  vec3 p0 = aSeed.xyz * uBox;                                   // local start inside the box (y already skewed)
  float big = step(0.93, fract(aSeed.w * 13.7));
  vec3 drift = uWind * (0.6 + fract(aSeed.w * 7.3)) * uTime + vec3(sin(uTime * 0.7 + aSeed.w * 40.0), cos(uTime * 0.5 + aSeed.w * 23.0) * 0.4, cos(uTime * 0.6 + aSeed.w * 31.0)) * 0.35;
  vec3 rel = p0 + drift - uCam;
  rel.xz = mod(rel.xz + uBox.xz * 0.5, uBox.xz) - uBox.xz * 0.5;   // wrap around the camera horizontally
  vec3 wp = vec3(uCam.x + rel.x, p0.y + drift.y, uCam.z + rel.z);
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  // ~9 % of the ground band are slow haze puffs (2-5 m soft sprites): the visible 'volume' between the motes
  float puff = step(0.91, fract(aSeed.w * 5.3)) * step(p0.y, 1.4);
  float size = mix(0.05, 0.15, fract(aSeed.w * 3.1)) * (1.0 + big * 2.5);
  size = mix(size, mix(2.2, 5.0, fract(aSeed.w * 17.1)), puff);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
  vec3 V = normalize(wp - cameraPosition);
  float mu = dot(V, uSun);
  float phase = 0.25 + 2.4 * pow(max(mu, 0.0), 6.0) + 0.6 * pow(max(mu, 0.0), 2.0);  // Henyey-Greenstein-ish forward lobe
  vCol = uSunC * phase + uAmb;
  float dist = -mv.z;
  vA = smoothstep(0.4, 2.5, dist) * (1.0 - smoothstep(26.0, 34.0, dist)) * mix(0.75, 0.35, big);
  vA = mix(vA, 0.075 * smoothstep(1.5, 6.0, dist) * (1.0 - smoothstep(24.0, 34.0, dist)), puff);
  vPuff = puff;
}`;
const MOTE_FS = /* glsl */ `
varying float vA; varying vec3 vCol; varying vec2 vUv; varying float vPuff;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float a = mix(1.0 - smoothstep(0.0, 1.0, r), pow(max(1.0 - r, 0.0), 2.0), vPuff) * vA;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SHAFT_VS = /* glsl */ `
varying vec2 vUv; varying float vFace; varying vec3 vW;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vec3 n = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
  vFace = abs(dot(n, normalize(cameraPosition - w.xyz)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHAFT_FS = /* glsl */ `
uniform float uTime; uniform vec3 uC; uniform float uI;
varying vec2 vUv; varying float vFace; varying vec3 vW;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  // u across the shaft, v along it (0 at the opening)
  float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
  float along = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.6);
  float motes = 0.65 + 0.35 * n(vec2(vUv.x * 9.0, vUv.y * 3.0 - uTime * 0.12)) * n(vec2(vUv.x * 23.0 + uTime * 0.05, vUv.y * 7.0));
  float camIn = smoothstep(0.6, 2.2, distance(cameraPosition, vW));
  float a = edge * along * motes * smoothstep(0.08, 0.55, vFace) * camIn * uI;
  gl_FragColor = vec4(uC * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Atmosphere {
  readonly root = new THREE.Group();
  private motes: THREE.Mesh;
  private u: Record<string, THREE.IUniform>;
  private shaftMat: THREE.ShaderMaterial;
  private max: number;
  constructor(scene: THREE.Scene, sunDir: THREE.Vector3, sunColor: THREE.Color, max = 2000) {
    this.max = max;
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
    const seed = new Float32Array(max * 4);
    let s = 9001; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < max; i++) {
      const band = rnd();
      // 62 % hug the ground (0-1.2 m), 26 % low haze to 4 m, 12 % sparse motes up to 22 m
      const y = band < 0.62 ? Math.pow(rnd(), 1.8) * 1.2 : band < 0.88 ? 1.2 + rnd() * 2.8 : 4 + rnd() * 18;
      seed.set([rnd() - 0.5, y / 22, rnd() - 0.5, rnd()], i * 4);
    }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = max;
    this.u = {
      uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(56, 22, 56) },
      uWind: { value: new THREE.Vector3(0.55, 0.02, 0.22) }, uSun: { value: sunDir.clone().normalize() },
      uSunC: { value: sunColor.clone().multiplyScalar(0.3) }, uAmb: { value: new THREE.Color(0.075, 0.062, 0.05) },
    };
    this.motes = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: MOTE_VS, fragmentShader: MOTE_FS, uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    this.motes.frustumCulled = false; this.motes.renderOrder = 1;
    this.shaftMat = new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: this.u.uTime, uC: { value: sunColor.clone().multiplyScalar(0.5) }, uI: { value: 1 } } });
    this.root.add(this.motes);
    scene.add(this.root);
  }

  /** mote count for the current tier (0 hides the volume) */
  setCount(n: number) {
    const c = Math.min(this.max, Math.max(0, Math.round(n)));
    (this.motes.geometry as THREE.InstancedBufferGeometry).instanceCount = c;
    this.motes.visible = c > 0;
  }

  /**
   * A light shaft entering through an opening: `o` = opening centre, `w` × `h` its size, `n` = inward normal of the
   * wall/roof the opening is in. The shaft runs along the sun direction (into the building) for `len` metres.
   */
  shaft(o: THREE.Vector3, w: number, h: number, len: number, sunDir: THREE.Vector3, intensity = 1) {
    const d = sunDir.clone().negate().normalize();                       // light travels away from the sun
    for (const [axis, size] of [[new THREE.Vector3(0, 1, 0), w], [new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize(), h]] as const) {
      // two crossed planes, each containing the travel direction: one spans the opening width, the other its height
      const g = new THREE.PlaneGeometry(size, len); g.translate(0, -len / 2, 0); g.rotateX(Math.PI); // +v runs along the shaft
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
      const m = new THREE.Mesh(g, this.shaftMat.clone());
      (m.material as THREE.ShaderMaterial).uniforms.uTime = this.u.uTime;
      (m.material as THREE.ShaderMaterial).uniforms.uI.value = intensity;
      // local +Y → d (travel), local X → across the opening
      const across = new THREE.Vector3().crossVectors(axis, d).normalize();
      const nrm = new THREE.Vector3().crossVectors(across, d).normalize();
      m.matrix.makeBasis(across, d, nrm).setPosition(o); m.matrixAutoUpdate = false; m.matrixWorldNeedsUpdate = true;
      m.renderOrder = 4; m.frustumCulled = true; m.geometry.computeBoundingSphere();
      this.root.add(m);
    }
  }

  update(dt: number, cam: THREE.Vector3) {
    this.u.uTime.value += dt;
    (this.u.uCam.value as THREE.Vector3).copy(cam);
  }
}
