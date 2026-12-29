// Hero rifle (M4 CARBINE) material prep: the CC0 Quaternius base + v8 detail parts (scripts/build_rifle.mjs) carry
// per-vertex convexity, so the receiver / rail / mag edges chip to bare steel and the tops collect dust.
// Shared by the game (gear.ts) and tools/viewer.ts.
import * as THREE from 'three';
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

/** names come from the base GLB (Gunmetal, Polymer, Polymer.001) and the detail pass (Steel, Optic, Glass, Brass) */
export async function prepRifle(root: THREE.Object3D, base = import.meta.env.BASE_URL) {
  const t = await textures(base);
  const done = new Set<THREE.Material>();
  root.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
      if (done.has(mat)) continue; done.add(mat);
      const n = mat.name;
      const curv = !!m.geometry.attributes._edist;
      if (/^Gunmetal|^Steel/.test(n)) {
        // parkerized receiver steel: dark phosphate finish, chips to bright steel on the edges
        Object.assign(mat, { normalMap: t.gn, roughnessMap: t.ga, metalnessMap: t.ga, roughness: 1.15, metalness: 0.9 });
        mat.color.setRGB(0.07, 0.072, 0.075); mat.normalScale.set(0.6, 0.6);
        applyWear(mat, { mode: curv ? 'tri' : 'none', key: 'rifle-steel', width: 0.0028, freq: 70, edge: 1.25, flat: 0.06, bare: 0xb8b8b4, metal: 1, dust: 0.35, scuff: 0, dustScale: 18 });
      } else if (/^Polymer/.test(n)) {
        Object.assign(mat, { normalMap: t.pn, roughnessMap: t.pa, roughness: 1, metalness: 0 });
        mat.color.setRGB(n.endsWith('.001') ? 0.11 : 0.045, n.endsWith('.001') ? 0.095 : 0.045, n.endsWith('.001') ? 0.07 : 0.047); mat.normalScale.set(0.8, 0.8);
        applyWear(mat, { mode: curv ? 'tri' : 'none', key: 'rifle-poly', width: 0.0022, freq: 80, edge: 0.9, flat: 0.03, bare: 0x6a675e, metal: 0, dust: 0.45, scuff: 0, dustScale: 18 });
      } else if (n === 'Optic') {
        mat.color.setRGB(0.05, 0.052, 0.05);
        applyWear(mat, { mode: curv ? 'tri' : 'none', key: 'rifle-optic', width: 0.0025, freq: 80, edge: 1.3, flat: 0.05, bare: 0xa8a8a2, metal: 1, dust: 0.4, scuff: 0, dustScale: 18 });
      } else if (n === 'Glass') {
        // coated optic glass: near-black, mirror-smooth so it picks up the sky reflection
        Object.assign(mat, { roughness: 0.02, metalness: 1, transparent: true, opacity: 0.82 });
        mat.color.setRGB(0.25, 0.32, 0.36);
      } else if (n === 'Reticle') {
        mat.emissiveIntensity = 6; mat.toneMapped = true;
      }
      if (/^Gunmetal|^Steel|^Polymer|^Optic/.test(n)) rimOn(mat);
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
    totalEmissiveRadiance += uRimC * fr * 0.22; }`);
  };
  m.customProgramCacheKey = () => key() + '|rim';
}
