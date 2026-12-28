// Poly Haven CC0 glTF → game-ready GLB: pick one variant's nodes, flatten/join, re-pivot (x/z centre, base at y=0),
// simplify (LOD0 + texture-less LOD1), resize/re-encode textures (WebP colour, 4:4:4 JPG data maps), Draco geometry.
// Run after `python3 -I scripts/fetch_assets.py --models`:   node scripts/optimize_models.mjs /tmp/v3dl/raw/models
// Writes public/assets/models/<key>.glb + <key>_lod1.glb and src/world/model_manifest.json (bounds in metres, tris).
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { center, cloneDocument, dedup, draco, flatten, getBounds, join, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';

const RAW = process.argv[2] || '/tmp/v3dl/raw/models';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const OUT = path.join(ROOT, 'public/assets/models');
// key: [poly haven id, node-name filter, LOD0 triangle target, texture px, pivot]
// LOD1 (far) keeps ~1/6 of LOD0 and no textures of its own: the runtime reuses LOD0's materials.
const PARTS = {
  barrier: ['concrete_road_barrier', null, 5000, 1024],
  barrier2: ['concrete_road_barrier_02', null, 3500, 1024],
  ibc: ['industrial_pastic_container', null, 1600, 512],
  barrel1: ['Barrel_01', null, 1200, 512],
  barrel2: ['Barrel_02', null, 1200, 512],
  barrel3: ['barrel_03', null, 1000, 512],
  crate1: ['wooden_crate_01', null, 1500, 512],
  crate2: ['wooden_crate_02', null, 1500, 1024],
  carton: ['cardboard_box_01', null, 600, 512],
  cement: ['cement_bag', null, 844, 512],
  floodStand: ['flood_lights', /^flood_lights_standing_double_a_/, 4000, 512],
  floodHead: ['flood_lights', /^flood_lights_wall_(base|light)$/, 1200, 512],
  pipe: ['modular_industrial_pipes_01', /_pipe02$/, 600, 512],
  ubox1: ['utility_box_01', null, 1500, 512],
  ubox2: ['utility_box_02', null, 1800, 512],
  aircon: ['exterior_aircon_unit', /^exterior_aircon_unit$/, 2500, 512],
  hydrant: ['fire_hydrant', /^fire_hydrant(_cap_0\d)?$/, 2000, 512],
  tyre: ['old_tyre', null, 1400, 512, 'center'],
  trash: ['metal_trash_can', /^metal_trash_can(_lid|_handle_left|_handle_right)?$/, 2000, 512],
  propane: ['propane_tank', null, 1500, 512],
  // v4 chunk 1: ground clutter
  trashbag: ['trashbag', null, 900, 512],
  canRust: ['can_rusted', null, 300, 256],
  jerry: ['metal_jerrycan', null, 900, 512],
  // plastic_crate_01 dropped: 18k tris of thin ribs that meshopt can't reduce below 10k for a 30 cm crate
  oiltin: ['oil_tin', null, 500, 256],
};
// `--only a,b` re-optimises just those keys and merges them into the existing manifest
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
const LOD1_MIN = 1200; // LOD0 at or below this many triangles is cheap enough to draw at any range

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});

const triCount = doc => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);

/** resize every texture to ≤px; colour → WebP q82, data maps (normal / ORM) → JPG q90 without chroma subsampling */
async function textures(doc, px) {
  for (const t of doc.getRoot().listTextures()) {
    const isColour = doc.getRoot().listMaterials().some(m => m.getBaseColorTexture() === t || m.getEmissiveTexture() === t);
    const img = sharp(Buffer.from(t.getImage())).resize(px, px, { fit: 'inside', withoutEnlargement: true });
    if (isColour) { t.setImage(new Uint8Array(await img.webp({ quality: 82, effort: 6 }).toBuffer())).setMimeType('image/webp'); t.setURI(t.getURI().replace(/\.\w+$/, '.webp')); }
    else { t.setImage(new Uint8Array(await img.jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer())).setMimeType('image/jpeg'); t.setURI(t.getURI().replace(/\.\w+$/, '.jpg')); }
  }
}

async function lod(doc, target, error) {
  const ratio = Math.min(1, target / triCount(doc));
  if (ratio < 1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error, lockBorder: false }));
}

fs.mkdirSync(OUT, { recursive: true });
const MAN = path.join(ROOT, 'src/world/model_manifest.json');
const manifest = ONLY ? JSON.parse(fs.readFileSync(MAN, 'utf8')) : {};
for (const [key, [id, filter, target, px, pivot]] of Object.entries(PARTS)) {
  if (ONLY && !ONLY.includes(key)) continue;
  const src = path.join(RAW, id, `${id}.gltf`);
  const doc = await io.read(src);
  if (filter) for (const n of doc.getRoot().listNodes()) if (!filter.test(n.getName())) n.dispose();
  await doc.transform(prune(), flatten(), join({ keepNamed: false }), weld(), center({ pivot: pivot === 'center' ? 'center' : 'below' }), dedup(), prune());
  const srcTris = triCount(doc);
  const far = cloneDocument(doc);
  await lod(doc, target, 0.01);
  await textures(doc, px);
  await doc.transform(prune(), draco({ method: 'edgebreaker' }));
  const b = getBounds(doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]);
  const tris = triCount(doc);
  await io.write(path.join(OUT, `${key}.glb`), doc);
  let lod1 = 0;
  if (tris > LOD1_MIN) {
    await lod(far, Math.max(150, tris / 6), 0.06);
    for (const m of far.getRoot().listMaterials()) m.setBaseColorTexture(null).setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null);
    await far.transform(prune(), draco({ method: 'edgebreaker' }));
    lod1 = triCount(far);
    await io.write(path.join(OUT, `${key}_lod1.glb`), far);
  }
  const r3 = v => v.map(x => Math.round(x * 1000) / 1000);
  manifest[key] = { id, min: r3(b.min), max: r3(b.max), tris, lod1 };
  const kb = f => Math.round(fs.statSync(path.join(OUT, f)).size / 1024);
  console.log(key.padEnd(11), id.padEnd(30), `tris ${srcTris} → ${tris}${lod1 ? ' / lod1 ' + lod1 : ''}`, 'size', b.max.map((v, i) => (v - b.min[i]).toFixed(2)).join('×'), kb(`${key}.glb`) + ' KB');
}
fs.writeFileSync(MAN, JSON.stringify(manifest, null, 1) + '\n');
