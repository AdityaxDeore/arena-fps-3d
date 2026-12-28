// Weathering shaders layered onto the CC0 PBR materials (MeshStandardMaterial.onBeforeCompile):
//   container(): rust streaks hanging from the top rail (ambientCG "Leaking" masks), rust patches along the rails and
//                corner castings (Poly Haven rusty_metal_02), a grime band at the bottom, dust on roofs, faded paint.
//   ground():    macro albedo variation (no visible 3 m tile repeat), damp patches and standing puddles that are
//                darker, near-mirror smooth and flat-normalled so they reflect the HDRI sky.
// Everything is driven by world position, so it needs no extra UVs and costs a few texture taps per pixel.
import * as THREE from 'three';
import type { PBRSet, Decals } from './assets';

/** cheap 2D value noise + 4-octave fbm (shared by all patches) */
const NOISE = /* glsl */ `
float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1, 0)), u.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), u.x), u.y);
}
float wFbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * wNoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

const VERT_HEAD = 'varying vec3 vWPos;\nvarying vec3 vWNor;\n';
const VERT_BODY = `
  vec4 wWorld = modelMatrix * vec4(transformed, 1.0);
  vWPos = wWorld.xyz;
  vWNor = normalize(mat3(modelMatrix) * objectNormal);
`;

function patch(m: THREE.MeshStandardMaterial, key: string, fn: (s: THREE.WebGLProgramParametersWithUniforms) => void) {
  m.onBeforeCompile = fn;
  m.customProgramCacheKey = () => key;
}

/** shipping-container paint: see file header. `rust` supplies the bare-steel colour; vertex `aux` = container base y */
export function container(m: THREE.MeshStandardMaterial, rust: PBRSet, d: Decals) {
  m.userData.aux = true;
  patch(m, 'container-weather', s => {
    Object.assign(s.uniforms, { uLeakA: { value: d.leakA }, uLeakB: { value: d.leakB }, uLeakC: { value: d.leakC }, uRust: { value: rust.map } });
    s.vertexShader = 'attribute float aux;\nvarying float vAux;\n' + VERT_HEAD + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux = aux;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_BODY);
    s.fragmentShader = 'uniform sampler2D uLeakA, uLeakB, uLeakC, uRust;\nvarying float vAux;\n' + VERT_HEAD + NOISE + s.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  float yl = vWPos.y - vAux;                          // height inside this container, 0 … 2.59 m
  vec3 wn = normalize(vWNor);
  float side = 1.0 - smoothstep(0.5, 0.9, abs(wn.y));
  vec2 tng = normalize(vec2(-wn.z, wn.x) + vec2(1e-4));
  float u = dot(vWPos.xz, tng);                       // metres along the face
  float pat = wFbm(vec2(u * 0.28, vAux * 1.7) + vWPos.xz * 0.013);
  // 1) rust streaks hanging from the top rail, broken up so neighbouring panels differ
  float hang = clamp((2.59 - yl) / 2.4, 0.0, 1.0);
  float s1 = texture2D(uLeakA, vec2(u / 2.3, 1.0 - hang)).r;
  float s2 = texture2D(uLeakB, vec2(u / 3.2 + 0.31, 1.0 - hang * 1.15)).r;
  float s3 = texture2D(uLeakC, vec2(u / 1.7 + 0.73, 1.0 - hang * 0.9)).r;
  float streak = side * clamp(s1 * 1.1 + s2 * 0.9 + s3 * 0.7, 0.0, 1.0) * smoothstep(0.32, 0.62, pat) * (1.0 - 0.6 * hang);
  // 2) rust patches: strongest at the bottom side rail and under the top rail, plus scattered chips
  float rails = smoothstep(0.42, 0.06, yl) + 0.7 * smoothstep(2.3, 2.56, yl);
  float chip = wFbm(vWPos.xz * 1.9 + vec2(yl * 2.3, u * 0.7));
  float rustM = smoothstep(0.66, 0.8, chip + rails * 0.32 + (pat - 0.5) * 0.35);
  vec3 rustC = texture2D(uRust, vec2(u, yl) * 0.9).rgb * vec3(1.05, 0.82, 0.66);
  // 3) faded, chalky paint (sun-bleached toward grey), grime band at the base, dust on the roof
  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(1.02, 1.0, 0.97), 0.22 + 0.16 * pat);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.29, 0.2), streak * 0.85);
  diffuseColor.rgb = mix(diffuseColor.rgb, rustC, rustM);
  float grime = smoothstep(0.95, 0.0, yl) * (0.55 + 0.45 * pat);
  diffuseColor.rgb *= 1.0 - 0.42 * grime * side;
  float roof = smoothstep(0.7, 0.95, wn.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.28, 0.25), roof * (0.35 + 0.35 * chip));
  float wRough = max(rustM, max(streak * 0.7, roof * 0.6));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.93, wRough);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = mix(metalnessFactor, 0.35, rustM);');
  });
  return m;
}

/** yard concrete / asphalt: macro variation, damp patches and puddles. `seed` decorrelates the two surfaces */
export function ground(m: THREE.MeshStandardMaterial, seed: number, puddles = 1) {
  patch(m, 'ground-weather-' + seed, s => {
    s.uniforms.uSeed = { value: seed };
    s.uniforms.uPuddles = { value: puddles };
    s.vertexShader = VERT_HEAD + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_BODY);
    s.fragmentShader = 'uniform float uSeed, uPuddles;\n' + VERT_HEAD + NOISE + s.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  vec2 gp = vWPos.xz + uSeed * 31.7;
  float macro = wFbm(gp / 17.0), mid = wFbm(gp / 3.3 + 7.0);
  diffuseColor.rgb *= mix(0.68, 1.06, macro) * mix(0.9, 1.04, mid);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.04, 1.0, 0.93), smoothstep(0.45, 0.75, macro)); // warm dust, cool damp
  // puddles collect in large low patches; a damp halo surrounds each
  float wet = wFbm(gp / 6.5 + 3.1) + (wFbm(gp / 40.0) - 0.5) * 0.6;
  float gDamp = smoothstep(0.55, 0.64, wet) * uPuddles;
  float gPud = smoothstep(0.645, 0.67, wet) * uPuddles;
  diffuseColor.rgb *= mix(1.0, 0.62, gDamp);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55 + vec3(0.004, 0.006, 0.008), gPud);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.38, gDamp);\n  roughnessFactor = mix(roughnessFactor, 0.035, gPud);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, normalize(vNormal), gPud * 0.92));');
  });
  return m;
}

/** harbour water: deep green-grey, glossy, two scrolling procedural wave normal layers (canvas, no download) */
export function water() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!, img = g.createImageData(S, S);
  // height field from a few tiling sine/noise octaves → central-difference normals (tileable by construction)
  const h = new Float32Array(S * S), TAU = Math.PI * 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    h[y * S + x] = Math.sin(TAU * (3 * u + 2 * v)) * 0.5 + Math.sin(TAU * (5 * u - 4 * v) + 1.3) * 0.3 + Math.sin(TAU * (9 * u + 7 * v) + 2.1) * 0.15 + Math.sin(TAU * (-13 * u + 11 * v)) * 0.08;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)], dy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
    const n = new THREE.Vector3(-dx * 2.2, -dy * 2.2, 1).normalize(), i = (y * S + x) * 4;
    img.data[i] = (n.x * 0.5 + 0.5) * 255; img.data[i + 1] = (n.y * 0.5 + 0.5) * 255; img.data[i + 2] = (n.z * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.repeat.set(40, 40);
  const m = new THREE.MeshStandardMaterial({ name: 'water', color: 0x16262a, roughness: 0.07, metalness: 0.0, normalMap: t, normalScale: new THREE.Vector2(0.35, 0.35) });
  const t2 = t.clone(); t2.repeat.set(13, 13); t2.needsUpdate = true;
  patch(m, 'water', s => {
    s.uniforms.uT = { value: 0 }; s.uniforms.uN2 = { value: t2 };
    m.userData.shader = s;
    s.fragmentShader = 'uniform float uT;\nuniform sampler2D uN2;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */ `
  vec3 n1 = texture2D(normalMap, vNormalMapUv + vec2(uT * 0.004, uT * 0.0025)).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uN2, vNormalMapUv * 0.33 - vec2(uT * 0.0016, -uT * 0.0021)).xyz * 2.0 - 1.0;
  vec3 mapN = normalize(vec3((n1.xy + n2.xy) * normalScale, 1.0));
  normal = normalize(tbn * mapN);`);
  });
  return m;
}
