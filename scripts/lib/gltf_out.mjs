// three.js BufferGeometry sets → GLB via glTF-Transform (meshopt-compressed, quantized). Custom per-vertex data travels as
// glTF application attributes (`_EDIST` → three's `_edist`).
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

/** meshes: [{ name, prims: Map<matKey, BufferGeometry> }], mats: { key: {color:[r,g,b], rough, metal, emissive?:[r,g,b], emissiveStrength?, alpha?} } */
export async function writeGLB(file, meshes, mats) {
  const doc = new Document(), buf = doc.createBuffer();
  const scene = doc.createScene('scene'), mcache = new Map();
  const mat = k => {
    if (mcache.has(k)) return mcache.get(k);
    const d = mats[k], m = doc.createMaterial(k).setBaseColorFactor([...d.color, d.alpha ?? 1]).setRoughnessFactor(d.rough).setMetallicFactor(d.metal);
    if (d.emissive) m.setEmissiveFactor(d.emissive);
    if (d.alpha !== undefined && d.alpha < 1) m.setAlphaMode('BLEND');
    if (d.double) m.setDoubleSided(true);
    mcache.set(k, m); return m;
  };
  const acc = (arr, type) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  for (const { name, prims } of meshes) {
    const mesh = doc.createMesh(name);
    for (const [k, g] of prims) {
      const p = doc.createPrimitive().setMaterial(mat(k))
        .setAttribute('POSITION', acc(new Float32Array(g.attributes.position.array), 'VEC3'))
        .setAttribute('NORMAL', acc(new Float32Array(g.attributes.normal.array), 'VEC3'));
      if (g.attributes.uv) p.setAttribute('TEXCOORD_0', acc(new Float32Array(g.attributes.uv.array), 'VEC2'));
      if (g.attributes.edist) p.setAttribute('_EDIST', acc(new Float32Array(g.attributes.edist.array), 'VEC3'));
      if (g.index) p.setIndices(acc(new Uint32Array(g.index.array), 'SCALAR'));
      mesh.addPrimitive(p);
    }
    scene.addChild(doc.createNode(name).setMesh(mesh));
  }
  await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(file, doc);
}
