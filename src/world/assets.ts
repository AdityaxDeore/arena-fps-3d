// CC0 PBR texture sets (Poly Haven / ambientCG, see CREDITS.md), fetched by scripts/fetch_assets.py.
// Geometry UVs are in metres, so every texture repeats at 1 / (real-world tile size).
import * as THREE from 'three';
import manifest from './asset_manifest.json';
import { texDiv } from '../core/quality';

export type TexKey = keyof typeof manifest.tex;
/** diffuse + OpenGL normal + ARM (R = AO, G = roughness, B = metalness) */
export type PBRSet = { map: THREE.Texture; normalMap: THREE.Texture; arm: THREE.Texture; tile: number };

const BASE = import.meta.env.BASE_URL + 'assets/';
const all: THREE.Texture[] = [];
let aniso = 8;

function load(loader: THREE.TextureLoader, file: string, srgb: boolean, tile: number) {
  return loader.loadAsync(BASE + 'tex/' + file).then(t => {
    // low-end tier: upload half-resolution maps (a quarter of the GPU memory / bandwidth)
    const div = texDiv(), im = t.image as HTMLImageElement;
    if (div > 1 && im?.width > 256) {
      const c = document.createElement('canvas'); c.width = im.width / div; c.height = im.height / div;
      c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); (t as { image: unknown }).image = c;
    }
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.setScalar(1 / tile);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    all.push(t);
    return t;
  });
}

/** Load every texture set listed in the manifest; resolves once all are on the CPU. */
export async function loadTextures(onProgress?: (f: number) => void) {
  const mgr = new THREE.LoadingManager();
  if (onProgress) mgr.onProgress = (_u, n, total) => onProgress(n / total);
  const loader = new THREE.TextureLoader(mgr);
  const keys = Object.keys(manifest.tex) as TexKey[];
  const sets = await Promise.all(keys.map(async k => {
    const tile = manifest.tex[k].tile;
    const [map, normalMap, arm] = await Promise.all([
      load(loader, `${k}_diff.webp`, true, tile), load(loader, `${k}_nor.jpg`, false, tile), load(loader, `${k}_arm.jpg`, false, tile)]);
    return [k, { map, normalMap, arm, tile }] as const;
  }));
  return Object.fromEntries(sets) as Record<TexKey, PBRSet>;
}

/** register a texture loaded elsewhere (glTF props) so tier changes update its anisotropy */
export function trackTexture(t: THREE.Texture) {
  if (all.includes(t)) return;
  t.anisotropy = aniso; t.needsUpdate = true; all.push(t);
}

/** anisotropic filtering per quality tier (grazing-angle ground detail is the main win) */
export function setAnisotropy(n: number) {
  aniso = n;
  for (const t of all) if (t.anisotropy !== n) { t.anisotropy = n; t.needsUpdate = true; }
}

export const hdriUrl = (key: keyof typeof manifest.hdri) => import.meta.env.BASE_URL + manifest.hdri[key].file;

/** CC0 ambientCG decals (scripts/fetch_decals.py): streak masks, asphalt damage, drain grate. 0…1 UVs, no tiling. */
export type Decals = { leakA: THREE.Texture; leakB: THREE.Texture; leakC: THREE.Texture; crack: THREE.Texture; crackN: THREE.Texture; drain: THREE.Texture; drainN: THREE.Texture };
export async function loadDecals(): Promise<Decals> {
  const loader = new THREE.TextureLoader();
  const one = (f: string, srgb: boolean, wrap = false) => loader.loadAsync(BASE + 'decal/' + f).then(t => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso; all.push(t);
    return t;
  });
  const [leakA, leakB, leakC, crack, crackN, drain, drainN] = await Promise.all([
    one('leakA_m.jpg', false, true), one('leakB_m.jpg', false, true), one('leakC_m.jpg', false, true),
    one('crack_c.webp', true), one('crack_n.jpg', false), one('drain_c.webp', true), one('drain_n.jpg', false)]);
  return { leakA, leakB, leakC, crack, crackN, drain, drainN };
}
