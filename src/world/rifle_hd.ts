// Hero rifle (M4 CARBINE) material prep on the CC0 Quaternius base (public/assets/gear/m4.glb, untextured, 1.9 k tris).
// The GLB carries no edge data, so the sharp-edge distance (`_edist`, see wear.ts 'tri' mode) is baked here at load from
// the mesh's own dihedral angles; receiver / rail / mag edges then chip to bare steel and the tops collect dust.
// PBR values per physicallybased.info: parkerized steel (dark, metal 1, rough ~0.45), bare steel chips (0.56 albedo,
// rough ~0.3), glass-filled polymer furniture (albedo ~0.04-0.1, dielectric, rough ~0.5-0.6). The receiver gets a thin
// clearcoat (Cerakote-style finish) on desktop. Shared by the game (main.ts) and tools/viewer.ts.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyWear } from './wear';
import { SUN_RIM } from './drones';

let texCache: Promise<Record<string, THREE.Texture>> | null = null;
function textures(base: string) {
  if (texCache) return texCache;
  const L = new THREE.TextureLoader();
  const one = (f: string, srgb: boolean, rep: number) => L.loadAsync(base + 'assets/tex/' + f).then(t => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(rep); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t;
  });
  // gun-scale tiling: the 1 m sets repeat every ~12 cm so the grain reads at arm's length
  texCache = Promise.all([one('gunmetal_nor.jpg', false, 8), one('gunmetal_arm.jpg', false, 8), one('polymer_nor.jpg', false, 10), one('polymer_arm.jpg', false, 10)])
    .then(([gn, ga, pn, pa]) => ({ gn, ga, pn, pa }));
  return texCache;
}

/** non-indexed copy with `_edist` (vec3): exact distance in metres to each sharp triangle edge (dihedral > sharpDeg) */
export function bakeEdgeDist(src: THREE.BufferGeometry, sharpDeg = 30) {
  const g0 = src.clone(); g0.deleteAttribute('uv'); g0.deleteAttribute('normal');
  const welded = mergeVertices(g0, 1e-5);
  const pos = welded.attributes.position, idx = welded.index!.array, T = idx.length / 3;
  const P = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i);
  const fn: THREE.Vector3[] = [], edges = new Map<string, number[]>();
  const ek = (u: number, v: number) => (u < v ? u + '_' + v : v + '_' + u);
  for (let t = 0; t < T; t++) {
    const a = P(idx[t * 3]), b = P(idx[t * 3 + 1]), c = P(idx[t * 3 + 2]);
    fn.push(new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize());
    for (let e = 0; e < 3; e++) { const k = ek(idx[t * 3 + e], idx[t * 3 + (e + 1) % 3]); const l = edges.get(k); if (l) l.push(t); else edges.set(k, [t]); }
  }
  const cos = Math.cos(THREE.MathUtils.degToRad(sharpDeg));
  // the source triangles map 1:1 onto the welded ones (mergeVertices keeps the index order)
  const out = (src.index ? src.toNonIndexed() : src.clone());
  const ed = new Float32Array(T * 9);
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();
  for (let t = 0; t < T; t++) {
    const v = [0, 1, 2].map(j => P(idx[t * 3 + j]));
    for (let e = 0; e < 3; e++) {
      const o = (e + 2) % 3, tris = edges.get(ek(idx[t * 3 + e], idx[t * 3 + (e + 1) % 3]))!;
      const sharp = tris.length < 2 || tris.some(q => q !== t && fn[q].dot(fn[t]) < cos);
      const A = v[e], B = v[(e + 1) % 3], C = v[o], len = A.distanceTo(B);
      const h = len > 1e-9 ? ab.subVectors(B, A).cross(ac.subVectors(C, A)).length() / len : 0;
      for (let j = 0; j < 3; j++) ed[(t * 3 + j) * 3 + e] = sharp ? (j === o ? h : 0) : 9;
    }
  }
  out.setAttribute('_edist', new THREE.BufferAttribute(ed, 3));
  return out;
}

/** names come from the base GLB: Gunmetal (receiver, barrel, rail), Polymer (furniture), Polymer.001 (tan furniture).
 *  Geometry + material swap happen synchronously (before any viewmodel clone); textures attach when loaded. */
export function prepRifle(root: THREE.Object3D, base = import.meta.env.BASE_URL, clearcoat = true) {
  if (root.userData.hd) return Promise.resolve();
  root.userData.hd = true;
  const swapped = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const meshes: THREE.Mesh[] = [];
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) meshes.push(m); });
  for (const m of meshes) {
    if (!m.geometry.attributes._edist) m.geometry = bakeEdgeDist(m.geometry);
    const src = m.material as THREE.MeshStandardMaterial;
    let mat = swapped.get(src);
    if (!mat) {
      const n = src.name;
      if (/^Gunmetal/.test(n)) {
        const p = new THREE.MeshPhysicalMaterial();
        THREE.MeshStandardMaterial.prototype.copy.call(p, src);
        if (clearcoat) { p.clearcoat = 0.18; p.clearcoatRoughness = 0.45; }
        mat = p;
        mat.color.setRGB(0.085, 0.087, 0.09); mat.roughness = 0.46; mat.metalness = 0.92;
        applyWear(mat, { mode: 'tri', key: 'rifle-steel', width: 0.0042, freq: 62, edge: 1.35, flat: 0.07, bare: 0x8f8f8b, metal: 1, dust: 0.18, scuff: 0, dustScale: 18 });
      } else {
        mat = src.clone();
        const tan = n.endsWith('.001');
        // furniture: black polymer, tan (FDE) on the .001 parts
        if (tan) mat.color.setRGB(0.20, 0.155, 0.095); else mat.color.setRGB(0.042, 0.042, 0.044);
        mat.roughness = 0.58; mat.metalness = 0;
        applyWear(mat, { mode: 'tri', key: 'rifle-poly', width: 0.0034, freq: 75, edge: 1.0, flat: 0.04, bare: tan ? 0x6e6250 : 0x4a4844, metal: 0, dust: 0.2, scuff: 0, dustScale: 18 });
      }
      mat.name = src.name; mat.side = THREE.FrontSide;
      // camera-space viewmodel: the player's body shades it from most of the sky, so it takes ~half the scene IBL
      mat.envMapIntensity = 0.5;
      rimOn(mat);
      swapped.set(src, mat);
    }
    m.material = mat;
  }
  return textures(base).then(t => {
    for (const mat of swapped.values()) {
      if (/^Gunmetal/.test(mat.name)) { mat.normalMap = t.gn; mat.normalScale.set(0.6, 0.6); mat.roughnessMap = t.ga; mat.roughness = 1.25; }
      else { mat.normalMap = t.pn; mat.normalScale.set(0.8, 0.8); mat.roughnessMap = t.pa; mat.roughness = 1.45; }
      mat.needsUpdate = true;
    }
  });
}

function rimOn(m: THREE.MeshStandardMaterial) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r);
    s.uniforms.uRimDir = SUN_RIM.dir; s.uniforms.uRimC = SUN_RIM.color;
    s.fragmentShader = 'uniform vec3 uRimDir, uRimC;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec3 V = normalize(cameraPosition - vWrW); float fr = pow(1.0 - clamp(dot(normalize(vWrN), V), 0.0, 1.0), 4.0);
    totalEmissiveRadiance += uRimC * fr * 0.18; }`);
  };
  m.customProgramCacheKey = () => key() + '|rim';
}
