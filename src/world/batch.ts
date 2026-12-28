// Collects transformed geometry per material and merges it into a few static meshes (low draw calls).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Entry = { mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean; receive: boolean };
const KEEP = new Set(['position', 'normal', 'uv']);
/** materials with `userData.aux` get a per-vertex float (e.g. a container's base height for the weathering shader) */
const _c = new THREE.Color();

export class Batcher {
  private entries = new Map<THREE.Material, Entry>();
  tris = 0;

  private entry(mat: THREE.Material) {
    let e = this.entries.get(mat);
    if (!e) { e = { mat, geos: [], cast: true, receive: true }; this.entries.set(mat, e); }
    return e;
  }

  shadow(mat: THREE.Material, cast: boolean, receive = true) {
    const e = this.entry(mat); e.cast = cast; e.receive = receive;
  }

  add(geo: THREE.BufferGeometry, mat: THREE.Material, m?: THREE.Matrix4, color?: THREE.ColorRepresentation, aux = 0) {
    const g = geo.clone();
    for (const k of Object.keys(g.attributes)) if (!KEEP.has(k)) g.deleteAttribute(k);
    const n = g.attributes.position.count;
    if (!g.index) { const idx = new Array<number>(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(idx); }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (m) g.applyMatrix4(m);
    if ((mat as THREE.MeshStandardMaterial).vertexColors) {
      _c.set(color ?? 0xffffff);
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    if (mat.userData.aux) g.setAttribute('aux', new THREE.BufferAttribute(new Float32Array(n).fill(aux), 1));
    g.clearGroups();
    this.entry(mat).geos.push(g);
  }

  build(parent: THREE.Object3D) {
    for (const e of this.entries.values()) {
      if (!e.geos.length) continue;
      const merged = mergeGeometries(e.geos, false);
      e.geos.forEach(g => g.dispose());
      e.geos = [];
      if (!merged) { console.warn('[batch] merge failed for', e.mat.name || e.mat.type); continue; }
      merged.computeBoundingSphere();
      this.tris += merged.index ? merged.index.count / 3 : merged.attributes.position.count / 3;
      const mesh = new THREE.Mesh(merged, e.mat);
      mesh.castShadow = e.cast; mesh.receiveShadow = e.receive;
      mesh.matrixAutoUpdate = false;
      mesh.name = e.mat.name;
      parent.add(mesh);
    }
  }
}
