// Print a coarse X-profile of a GLB (per 1 cm slab: y range + max |z|) to place detail parts on a base model.
// Usage: node scripts/lib/profile.mjs <file.glb> [x0] [x1] [step]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
const [file, x0 = -0.3, x1 = 0.7, st = 0.01] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const doc = await io.read(file);
const bins = new Map();
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
  const pos = p.getAttribute('POSITION'), mat = p.getMaterial()?.getName();
  for (let i = 0; i < pos.getCount(); i++) {
    const [x, y, z] = pos.getElement(i, []);
    const k = Math.floor(x / st);
    const b = bins.get(k) ?? { y0: 9, y1: -9, z: 0, mats: new Set() };
    b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); b.z = Math.max(b.z, Math.abs(z)); b.mats.add(mat);
    bins.set(k, b);
  }
}
for (let k = Math.floor(x0 / st); k <= Math.floor(x1 / st); k++) { const b = bins.get(k); if (b) console.log((k * st).toFixed(2), 'y', b.y0.toFixed(3), b.y1.toFixed(3), 'z', b.z.toFixed(3), [...b.mats].join(',')); }
