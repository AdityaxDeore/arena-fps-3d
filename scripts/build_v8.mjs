// v8 canyon rock pipeline: Poly Haven CC0 photoscans → LOD0 / LOD1 (25 %) / LOD2 (6 %) GLB chains (meshoptimizer
// simplification, Draco geometry, WebP colour + 4:4:4 JPG data maps). LOD1/LOD2 carry no textures: the runtime reuses
// LOD0's material, so a chain costs one texture set. Also writes a ~70-tri pebble for the instanced scatter.
// Run after `python3 -I scripts/fetch_assets.py --v8`:   node scripts/build_v8.mjs
// Writes public/assets/models/v8/<key>_lod{0,1,2}.glb and src/world/v8_manifest.json (bounds in metres, tris per LOD).
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { center, cloneDocument, dedup, draco, flatten, getBounds, join, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const RAW = path.join(ROOT, 'work/raw/models');
const OUT = path.join(ROOT, 'public/assets/models/v8');
// key: [poly haven id, LOD0 triangle target, texture px]
const ROCKS = {
  cliffStrata: ['mountainside', 64000, 2048],
  cliffBlock: ['namaqualand_cliff_02', 72000, 2048],
  talusWall: ['namaqualand_cliff_01', 22000, 1024],
  boulderA: ['namaqualand_boulder_02', 5000, 1024],
  boulderB: ['namaqualand_boulder_04', 5000, 1024],
};
const LOD_RATIO = [1, 0.25, 0.06];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});
const triCount = doc => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);

async function textures(doc, px) {
  for (const t of doc.getRoot().listTextures()) {
    const isColour = doc.getRoot().listMaterials().some(m => m.getBaseColorTexture() === t);
    const img = sharp(Buffer.from(t.getImage())).resize(px, px, { fit: 'inside', withoutEnlargement: true });
    if (isColour) { t.setImage(new Uint8Array(await img.webp({ quality: 84, effort: 6 }).toBuffer())).setMimeType('image/webp'); t.setURI(t.getURI().replace(/\.\w+$/, '.webp')); }
    else { t.setImage(new Uint8Array(await img.jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer())).setMimeType('image/jpeg'); t.setURI(t.getURI().replace(/\.\w+$/, '.jpg')); }
  }
}
async function lod(doc, target, error, lockBorder = true) {
  const ratio = Math.min(1, target / triCount(doc));
  if (ratio < 1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error, lockBorder }));
}
const stripTextures = doc => { for (const m of doc.getRoot().listMaterials()) m.setBaseColorTexture(null).setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null); };

fs.mkdirSync(OUT, { recursive: true });
const MAN = path.join(ROOT, 'src/world/v8_manifest.json');
const manifest = fs.existsSync(MAN) ? JSON.parse(fs.readFileSync(MAN, 'utf8')) : {};
const kb = f => Math.round(fs.statSync(path.join(OUT, f)).size / 1024);
const r3 = v => v.map(x => Math.round(x * 1000) / 1000);
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;

for (const [key, [id, target, px]] of Object.entries(ROCKS)) {
  if (ONLY && !ONLY.includes(key)) continue;
  const doc = await io.read(path.join(RAW, id, `${id}.gltf`));
  await doc.transform(prune(), flatten(), join({ keepNamed: false }), weld(), center({ pivot: 'below' }), dedup(), prune());
  for (const m of doc.getRoot().listMaterials()) m.setName(key);
  const srcTris = triCount(doc);
  const base = cloneDocument(doc);
  const tris = [];
  for (let l = 0; l < 3; l++) {
    const d = l === 0 ? doc : cloneDocument(base);
    // cliffs keep their open scan borders welded to the ground; closed-ish boulders may collapse borders to reach the target
    const boulder = key.startsWith('boulder');
    await lod(d, target * LOD_RATIO[l], [boulder ? 0.01 : 0.002, 0.02, 0.08][l], !boulder);
    if (l === 0) await textures(d, px); else stripTextures(d);
    await d.transform(prune(), draco({ method: 'edgebreaker' }));
    tris.push(triCount(d));
    await io.write(path.join(OUT, `${key}_lod${l}.glb`), d);
    if (l === 0) { const b = getBounds(d.getRoot().listScenes()[0]); manifest[key] = { id, min: r3(b.min), max: r3(b.max) }; }
  }
  manifest[key].tris = tris;
  console.log(key.padEnd(12), id.padEnd(24), `src ${srcTris} → ${tris.join(' / ')}`, [0, 1, 2].map(l => kb(`${key}_lod${l}.glb`) + 'KB').join(' '));
  if (key === 'boulderA') {
    // pebble for the instanced scatter: same scan shape, positions only (UV seams would block the simplifier), ~70 triangles;
    // the runtime recomputes normals and shades it with a triplanar rock material
    const p = cloneDocument(base);
    for (const m of p.getRoot().listMeshes()) for (const pr of m.listPrimitives()) for (const s of pr.listSemantics()) if (s !== 'POSITION') pr.setAttribute(s, null);
    await p.transform(weld({ tolerance: 0.001 }));
    await lod(p, 70, 0.5, false); stripTextures(p);
    await p.transform(prune(), draco({ method: 'edgebreaker' }));
    await io.write(path.join(OUT, 'pebble.glb'), p);
    manifest.pebble = { id, tris: [triCount(p)] };
    console.log('pebble', triCount(p), 'tris', kb('pebble.glb') + 'KB');
  }
}
fs.writeFileSync(MAN, JSON.stringify(manifest, null, 1) + '\n');
