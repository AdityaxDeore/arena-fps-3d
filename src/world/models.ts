// CC0 Poly Haven props (see CREDITS.md), optimised by scripts/optimize_models.mjs into Draco GLBs.
// Placements are recorded synchronously while the map is built (so colliders stay deterministic across peers);
// geometry streams in afterwards and becomes one InstancedMesh per (model, material, LOD).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import manifest from './model_manifest.json';
import { trackTexture } from './assets';

export type ModelKey = keyof typeof manifest;
type Part = { geo: THREE.BufferGeometry; mat: THREE.Material };
type Slot = { key: ModelKey; mats: THREE.Matrix4[]; cols: THREE.Color[]; hi: THREE.InstancedMesh[]; lo: THREE.InstancedMesh[]; range2: number };

const BASE = import.meta.env.BASE_URL + 'assets/models/';
const _p = new THREE.Vector3(), _last = new THREE.Vector3(1e9, 0, 0);

/** model bounds in metres (local space, base at y=0, centred on x/z unless noted in the optimiser) */
export function modelSize(key: ModelKey) {
  const m = manifest[key];
  return new THREE.Vector3(m.max[0] - m.min[0], m.max[1] - m.min[1], m.max[2] - m.min[2]);
}

export class Props {
  private slots = new Map<ModelKey, Slot>();
  instances = 0;
  tris = 0;
  drawCalls = 0;

  /** record one placement; `shade` is a per-instance brightness multiplier for variety */
  add(key: ModelKey, m: THREE.Matrix4, shade = 1) {
    let s = this.slots.get(key);
    if (!s) {
      const size = modelSize(key), r = Math.max(size.x, size.y, size.z);
      // LOD1 switch distance grows with object size (a 1.5 m barrier swaps at ~40 m, a 0.5 m bin at ~26 m)
      const d = 19 + 14 * r;
      s = { key, mats: [], cols: [], hi: [], lo: [], range2: d * d };
      this.slots.set(key, s);
    }
    s.mats.push(m.clone());
    s.cols.push(new THREE.Color(shade, shade, shade));
    this.instances++;
  }

  /** load every placed model (LOD0 + LOD1) and add instanced meshes to `parent` */
  async build(parent: THREE.Object3D, renderer: THREE.WebGLRenderer, onProgress?: (f: number) => void) {
    const draco = new DRACOLoader(); // r188 resolves its bundled glTF decoder (wasm) itself
    const mgr = new THREE.LoadingManager();
    if (onProgress) mgr.onProgress = (_u, n, total) => onProgress(n / total);
    const loader = new GLTFLoader(mgr).setDRACOLoader(draco);
    const parts = async (file: string): Promise<Part[]> => {
      const g = await loader.loadAsync(BASE + file);
      g.scene.updateMatrixWorld(true);
      const out: Part[] = [];
      g.scene.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap, mat.emissiveMap]) if (t) trackTexture(t);
        out.push({ geo, mat });
      });
      return out;
    };
    await Promise.all([...this.slots.values()].map(async s => {
      const lod1 = manifest[s.key].lod1 > 0;
      const [hi, lo] = await Promise.all([parts(s.key + '.glb'), lod1 ? parts(s.key + '_lod1.glb') : Promise.resolve([])]);
      const n = s.mats.length;
      const mk = (p: Part, mat: THREE.Material) => {
        const im = new THREE.InstancedMesh(p.geo, mat, n);
        im.castShadow = im.receiveShadow = true;
        for (let i = 0; i < n; i++) { im.setMatrixAt(i, s.mats[i]); im.setColorAt(i, s.cols[i]); }
        im.computeBoundingSphere(); // over every instance, so it stays a valid superset after LOD reshuffles
        im.name = s.key;
        parent.add(im);
        this.drawCalls++;
        return im;
      };
      s.hi = hi.map(p => mk(p, p.mat));
      // LOD1 files carry no textures: reuse the LOD0 material with the same name
      s.lo = lo.map(p => mk(p, hi.find(h => h.mat.name === p.mat.name)?.mat ?? hi[0].mat));
      for (const p of hi) this.tris += (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count) / 3 * n;
      if (!s.lo.length) s.range2 = Infinity;
    }));
    draco.dispose();
    // upload textures now instead of hitching on the first frame that sees each prop
    for (const s of this.slots.values()) for (const im of s.hi) {
      const m = im.material as THREE.MeshStandardMaterial;
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) renderer.initTexture(t);
    }
  }

  /** swap instances between LOD0 and LOD1 by distance; cheap enough to run whenever the camera moves ~1 m */
  update(cam: THREE.Vector3) {
    if (cam.distanceToSquared(_last) < 1) return;
    _last.copy(cam);
    for (const s of this.slots.values()) {
      if (!s.lo.length || !s.hi.length) continue;
      let h = 0, l = 0;
      for (let i = 0; i < s.mats.length; i++) {
        _p.setFromMatrixPosition(s.mats[i]);
        const near = _p.distanceToSquared(cam) < s.range2;
        const set = near ? s.hi : s.lo, j = near ? h++ : l++;
        for (const im of set) { im.setMatrixAt(j, s.mats[i]); im.setColorAt(j, s.cols[i]); }
      }
      for (const im of s.hi) { im.count = h; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
      for (const im of s.lo) { im.count = l; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    }
  }
}
