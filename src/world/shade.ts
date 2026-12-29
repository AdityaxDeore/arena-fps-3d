// GI stand-ins (v8 gate D / F), all zero extra passes:
//   interiorAO   a soft occlusion volume for the warehouse shell: inside the hall the sky/IBL bounce is cut, opening up
//                under the roof hole and at the four doors, so the interior reads as shade (not as a lit stage) while the
//                direct sun through doors / skylight still lands with real shadows. Patched into three's aomap chunk.
//   contactAO    a top-down occlusion texture baked once from the collider footprints (containers, crates, walls, drums …)
//                and blurred: darkens the ground around every base and the bottom ~1 m of the objects themselves.
//   groundDetail layered dry-yard ground: macro albedo breakup, wind ripples (normal), dried-mud crack patches (the
//                crackRock set at a second scale), and a few damp patches near drains (dark albedo + low roughness, so the
//                HDRI sky reflects in them). Every layer is a texture lookup or value noise.
import * as THREE from 'three';
import type { Box } from '../physics/collision';
import type { PBRSet } from './assets';
import { WEAR_NOISE } from './wear';

/** world position from the view-space position every lit material already has (no extra varying) */
const WPOS = 'vec3 shW = cameraPosition + transpose( mat3( viewMatrix ) ) * ( - vViewPosition );';

export function installInteriorAO(hx: number, hz: number, hh: number, hole: number, door: number) {
  const f = (n: number) => n.toFixed(3);
  THREE.ShaderChunk.aomap_fragment += /* glsl */ `
#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON )
{
  ${WPOS}
  vec2 q = abs( shW.xz );
  float din = min( ${f(hx)} - q.x, ${f(hz)} - q.y );
  float inside = smoothstep( -0.05, 1.4, din ) * ( 1.0 - smoothstep( ${f(hh + 0.05)}, ${f(hh + 0.25)}, shW.y ) );
  float sky = 1.0 - smoothstep( ${f(hole)}, ${f(hole + 4.0)}, max( q.x, q.y ) );
  float drs = exp( - min( length( vec2( q.x - ${f(hx)}, max( q.y - ${f(door)}, 0.0 ) ) ), length( vec2( q.y - ${f(hz)}, max( q.x - ${f(door)}, 0.0 ) ) ) ) / 2.6 );
  float occ = 1.0 - 0.62 * inside * ( 1.0 - 0.55 * sky ) * ( 1.0 - 0.6 * drs );
  reflectedLight.indirectDiffuse *= occ;
  reflectedLight.indirectSpecular *= occ;
}
#endif
`;
}

/** bake + blur a top-down occlusion map of ground-contact footprints over [-ex,ex]×[-ez,ez] */
export function bakeContactAO(boxes: Box[], ex: number, ez: number, pxPerM = 5) {
  const W = Math.ceil(ex * 2 * pxPerM), H = Math.ceil(ez * 2 * pxPerM);
  const a = new Float32Array(W * H);
  for (const b of boxes) {
    if (b.minY > 0.35 || b.maxY < 0.25) continue;
    const area = (b.maxX - b.minX) * (b.maxZ - b.minZ); if (area > 600) continue;
    const k = Math.min(1, 0.45 + (b.maxY - b.minY) * 0.22);
    const x0 = Math.max(0, Math.floor((b.minX + ex) * pxPerM)), x1 = Math.min(W - 1, Math.ceil((b.maxX + ex) * pxPerM));
    const z0 = Math.max(0, Math.floor((b.minZ + ez) * pxPerM)), z1 = Math.min(H - 1, Math.ceil((b.maxZ + ez) * pxPerM));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) a[z * W + x] = Math.max(a[z * W + x], k);
  }
  // 3 box-blur passes ≈ gaussian, radius ~0.55 m
  const r = Math.max(1, Math.round(0.55 * pxPerM)), t = new Float32Array(W * H);
  for (let pass = 0; pass < 3; pass++) {
    for (let z = 0; z < H; z++) { let s = 0; for (let x = -r; x <= r; x++) s += a[z * W + Math.min(W - 1, Math.max(0, x))];
      for (let x = 0; x < W; x++) { t[z * W + x] = s / (2 * r + 1); s += a[z * W + Math.min(W - 1, x + r + 1)] - a[z * W + Math.max(0, x - r)]; } }
    for (let x = 0; x < W; x++) { let s = 0; for (let z = -r; z <= r; z++) s += t[Math.min(H - 1, Math.max(0, z)) * W + x];
      for (let z = 0; z < H; z++) { a[z * W + x] = s / (2 * r + 1); s += t[Math.min(H - 1, z + r + 1) * W + x] - t[Math.max(0, z - r) * W + x]; } }
  }
  const px = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const v = Math.round(255 * (1 - 0.7 * Math.min(1, a[i]))); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v; px[i * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(px, W, H, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { tex, rect: new THREE.Vector4(-ex, -ez, 1 / (2 * ex), 1 / (2 * ez)) };
}

/** chain the contact-AO lookup onto a lit material (keeps any existing onBeforeCompile) */
export function applyContactAO(m: THREE.Material, ao: { tex: THREE.Texture; rect: THREE.Vector4 }) {
  const mm = m as THREE.MeshStandardMaterial;
  if (!mm.isMeshStandardMaterial || mm.userData.contactAO) return;
  mm.userData.contactAO = true;
  const prev = mm.onBeforeCompile, key = mm.customProgramCacheKey.bind(mm);
  mm.onBeforeCompile = (s, r) => {
    prev.call(mm, s, r);
    s.uniforms.uCAO = { value: ao.tex }; s.uniforms.uCAOR = { value: ao.rect };
    s.fragmentShader = 'uniform sampler2D uCAO;\nuniform vec4 uCAOR;\n' + s.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
  {
    ${WPOS}
    vec2 cuv = ( shW.xz - uCAOR.xy ) * uCAOR.zw;
    float cao = texture2D( uCAO, cuv ).r;
    float hw = 1.0 - smoothstep( 0.05, 1.1, shW.y );
    cao = mix( 1.0, cao, hw * step( 0.0, cuv.x ) * step( cuv.x, 1.0 ) * step( 0.0, cuv.y ) * step( cuv.y, 1.0 ) );
    reflectedLight.indirectDiffuse *= cao;
    reflectedLight.indirectSpecular *= mix( 1.0, cao, 0.7 );
    reflectedLight.directDiffuse *= mix( 1.0, cao, 0.35 );
  }`);
  };
  mm.customProgramCacheKey = () => key() + '|cao';
  mm.needsUpdate = true;
}

/** layered dry-yard ground on top of the sand PBR set (see header). `damp` = xz centres of damp patches */
export function groundDetail(m: THREE.MeshStandardMaterial, crack: PBRSet, damp: [number, number][] = []) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  const dv = damp.slice(0, 6); while (dv.length < 6) dv.push([9999, 9999]);
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r);
    s.uniforms.uCrN = { value: crack.normalMap }; s.uniforms.uCrD = { value: crack.map };
    s.uniforms.uDamp = { value: dv.map(p => new THREE.Vector2(p[0], p[1])) };
    s.fragmentShader = 'uniform sampler2D uCrN, uCrD;\nuniform vec2 uDamp[6];\n' + WEAR_NOISE + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  ${WPOS}
  vec2 gdP = shW.xz;
  // macro breakup: large soft tone patches (compacted vs. loose sand) so the tiling never reads
  float gdM = wrN(gdP * 0.045) * 0.6 + wrN(gdP * 0.17 + 7.0) * 0.4;
  diffuseColor.rgb *= mix(0.84, 1.1, gdM);
  // dried-mud crack patches: crackRock albedo at 1.6 m, masked by low-frequency noise
  float gdCr = smoothstep(0.52, 0.7, wrN(gdP * 0.07 + 31.0));
  vec3 gdCrd = texture2D(uCrD, gdP / 1.6).rgb;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (gdCrd / max(dot(gdCrd, vec3(0.333)), 0.05)) * 0.92, gdCr * 0.75);
  // damp patches (darkened albedo; roughness below)
  float gdDamp = 0.0;
  for (int i = 0; i < 6; i++) { vec2 gdDD = gdP - uDamp[i]; gdDamp = max(gdDamp, 1.0 - smoothstep(0.6, 2.4, length(gdDD) + (wrN(gdP * 1.7 + float(i)) - 0.5) * 1.6)); }
  diffuseColor.rgb *= 1.0 - 0.42 * gdDamp;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.12, smoothstep(0.35, 0.9, gdDamp));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // wind ripples: crest lines across the prevailing wind, warped; plus the crack-patch normal
    float gdPh = dot(gdP, vec2(0.93, 0.36)) * 7.5 + wrN(gdP * 0.6) * 5.0;
    float gdRip = (1.0 - gdCr) * (1.0 - gdDamp) * smoothstep(0.3, 0.75, wrN(gdP * 0.12 + 3.0)) * 0.22;
    vec3 gdRn = vec3(cos(gdPh) * 0.93, 0.0, cos(gdPh) * 0.36) * gdRip;
    vec3 gdCn = texture2D(uCrN, gdP / 1.6).xyz * 2.0 - 1.0;
    // uv = world xz on a horizontal plane: tangent +x, bitangent +z → the perturbation is already world-space
    vec3 gdPert = vec3(gdRn.x + gdCn.x * gdCr * 0.9, 0.0, gdRn.z + gdCn.y * gdCr * 0.9);
    normal = normalize(normal + mat3(viewMatrix) * gdPert);
  }`);
  };
  m.customProgramCacheKey = () => key() + '|groundDetail';
  m.needsUpdate = true;
}
