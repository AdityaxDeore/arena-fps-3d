// Battle-worn layer for painted hard surfaces (MeshStandardMaterial.onBeforeCompile, chains with any existing patch):
//   edge chips   paint chipped back to bare steel along convex edges. The edge signal is either
//                'box'  : per-vertex `edge` = (u m, v m, face width m, face height m) from props.box() → exact distance to the face edge
//                'tri'  : per-vertex `_edist` (vec3) baked offline (scripts/lib/meshkit.mjs edgeDist()): the interpolated
//                         minimum is the exact distance in metres to the nearest sharp edge of the triangle
//                'none' : no edge signal (dust / scuffs only, e.g. photoscanned props that already carry wear in their textures)
//                broken up by object-space fbm so it reads as chips, not a stroke; a darker paint rim sits around each chip.
//   dust         sand settles on up-facing surfaces (world normal), clumped by world-space noise
//   scuffs       darker rubbed band at boot / contact height above the surface base
// Chip scale is in metres so it stays readable at gameplay distance (containers ~6-12 cm chips, rifle ~1-2 cm).
import * as THREE from 'three';

export type WearOpts = {
  mode: 'box' | 'tri' | 'none';
  /** chip noise frequency (1/m) */
  freq?: number;
  /** edge band width in metres ('box' / 'tri') */
  width?: number;
  /** 0…1 overall amount of edge chipping */
  edge?: number;
  /** sparse chips on flat areas (0…1) */
  flat?: number;
  /** bare-metal albedo (linear) */
  bare?: THREE.ColorRepresentation;
  /** 1 = chips are metallic steel, 0 = chips are dielectric (concrete / wood rubbing through) */
  metal?: number;
  dust?: number;
  scuff?: number;
  /** world-space scale for dust clumps */
  dustScale?: number;
  /** vertical rust streaks running down from rails / seams on vertical faces (0…1) */
  streak?: number;
  /** darker splash-back grime band in the first ~0.9 m above the ground (0…1) */
  grime?: number;
  /** stable program cache key */
  key: string;
};

export const WEAR_NOISE = /* glsl */ `
float wrH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wrN(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wrH(i), wrH(i + vec2(1, 0)), u.x), mix(wrH(i + vec2(0, 1)), wrH(i + vec2(1, 1)), u.x), u.y); }
float wrN3(vec3 p) { return (wrN(p.xy) + wrN(p.yz + 17.3) + wrN(p.zx + 31.7)) * 0.3333; }
float wrF3(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++) { s += a * wrN3(p); p = p * 2.07 + 11.3; a *= 0.5; } return s / 0.875; }
`;

const DUST = new THREE.Color(0.42, 0.33, 0.22);

/** patch the shader source in place (usable from inside another onBeforeCompile) */
export function injectWear(s: THREE.WebGLProgramParametersWithUniforms, o: WearOpts) {
  const bare = new THREE.Color(o.bare ?? 0x8a8c8e);
  Object.assign(s.uniforms, {
    wrBare: { value: bare }, wrDustC: { value: DUST },
    wrP: { value: new THREE.Vector4(o.freq ?? 14, o.width ?? 0.05, o.edge ?? 1, o.flat ?? 0.15) },
    wrQ: { value: new THREE.Vector4(o.metal ?? 1, o.dust ?? 0.6, o.scuff ?? 0.5, o.dustScale ?? 1.6) },
    wrS: { value: new THREE.Vector2(o.streak ?? 0, o.grime ?? 0) },
  });
  const box = o.mode === 'box', curv = o.mode === 'tri';
  s.vertexShader = (box ? 'attribute vec4 edge;\nvarying vec4 vWrEdge;\n' : curv ? 'attribute vec3 _edist;\nvarying vec3 vWrTri;\n' : '')
    + 'varying vec3 vWrP;\nvarying vec3 vWrW;\nvarying vec3 vWrN;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  {
    mat4 wrM = modelMatrix;
    #ifdef USE_INSTANCING
      wrM = wrM * instanceMatrix;
    #endif
    vWrP = position;
    vWrW = (wrM * vec4(transformed, 1.0)).xyz;
    vWrN = normalize(mat3(wrM) * objectNormal);
    ${box ? 'vWrEdge = edge;' : curv ? 'vWrTri = _edist;' : ''}
  }`);
  s.fragmentShader = (box ? 'varying vec4 vWrEdge;\n' : curv ? 'varying vec3 vWrTri;\n' : '')
    + 'uniform vec3 wrBare, wrDustC;\nuniform vec4 wrP, wrQ;\nuniform vec2 wrS;\nvarying vec3 vWrP;\nvarying vec3 vWrW;\nvarying vec3 vWrN;\n' + WEAR_NOISE
    + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float wrEdgeF = 0.0;
  ${box ? `float wrD = min(min(vWrEdge.x, vWrEdge.z - vWrEdge.x), min(vWrEdge.y, vWrEdge.w - vWrEdge.y));
  wrEdgeF = 1.0 - smoothstep(0.0, wrP.y, wrD);` : ''}
  ${curv ? 'wrEdgeF = 1.0 - smoothstep(0.0, wrP.y, min(vWrTri.x, min(vWrTri.y, vWrTri.z)));' : ''}
  float wrC = wrF3(vWrP * wrP.x), wrC2 = wrN3(vWrP * wrP.x * 2.9 + 5.1);
  float wrRaw = wrEdgeF * wrP.z * (0.55 + 0.75 * wrC) + wrP.w * smoothstep(0.72, 0.9, wrC * 0.7 + wrC2 * 0.45);
  float wrWear = smoothstep(0.5, 0.56, wrRaw);
  float wrRim = clamp(smoothstep(0.34, 0.5, wrRaw) - wrWear, 0.0, 1.0);
  diffuseColor.rgb *= 1.0 - 0.38 * wrRim;
  diffuseColor.rgb = mix(diffuseColor.rgb, wrBare * (0.75 + 0.5 * wrC2), wrWear);
  vec3 wrNn = normalize(vWrN);
  float wrUp = smoothstep(0.3, 0.92, wrNn.y);
  float wrDust = wrUp * smoothstep(0.32, 0.72, wrF3(vWrW * wrQ.w + 3.7)) * wrQ.y;
  // dust also gathers in creases / against edges facing up (thin film everywhere up-facing)
  wrDust = max(wrDust, wrUp * 0.28 * wrQ.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, wrDustC * (0.85 + 0.3 * wrC2), wrDust * (1.0 - wrWear * 0.6));
  float wrSide = 1.0 - abs(wrNn.y);
  float wrScuff = wrSide * (1.0 - smoothstep(0.08, 0.55, vWrW.y)) * smoothstep(0.35, 0.7, wrN3(vWrW * vec3(9.0, 2.0, 9.0))) * wrQ.z;
  diffuseColor.rgb *= 1.0 - 0.35 * wrScuff;
  // rust streaks: long thin runs (high frequency across the face, low along gravity), longest under the top rail
  float wrH2 = vWrW.x + vWrW.z;
  float wrSt = wrSide * smoothstep(0.58, 0.86, wrN(vec2(wrH2 * 4.3, vWrW.y * 0.28 + wrN(vec2(wrH2 * 0.9, 1.7)) * 1.5)))
             * smoothstep(0.35, 0.65, wrN(vec2(wrH2 * 0.55, 9.1))) * wrS.x;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.085, 0.035) * (0.8 + 0.4 * wrC2), wrSt * 0.7 * (1.0 - wrWear));
  // splash-back grime from the yard: dusty-dark band at the base, ragged top edge
  float wrG = (1.0 - smoothstep(0.15, 0.95 + 0.35 * wrC, vWrW.y)) * wrS.y;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.56, 0.48) + wrDustC * 0.12, wrG);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, mix(0.75, 0.34, wrQ.x), wrWear);
  roughnessFactor = mix(roughnessFactor, 0.96, wrDust);
  roughnessFactor = mix(roughnessFactor, 0.9, max(wrSt, wrG) * 0.8);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  metalnessFactor = mix(metalnessFactor, wrQ.x, wrWear);
  metalnessFactor = mix(metalnessFactor, 0.0, wrDust);
  metalnessFactor = mix(metalnessFactor, 0.0, wrSt * 0.7);`);
}

/** add the wear layer to a material, keeping any onBeforeCompile already installed */
export function applyWear<T extends THREE.MeshStandardMaterial>(m: T, o: WearOpts): T {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => { prev.call(m, s, r); injectWear(s, o); };
  m.customProgramCacheKey = () => prevKey() + '|wear-' + o.key;
  if (o.mode === 'box') m.userData.edge = true;
  m.needsUpdate = true;
  return m;
}
