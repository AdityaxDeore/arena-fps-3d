// CC0 weapons + character → game-ready GLBs in public/assets/gear/ (see CREDITS.md).
//   python3 -I scripts/fetch_assets.py --gear                 (Poly Haven rifle + pistol → /tmp/v3dl/raw/models)
//   blender -b --factory-startup -P blender/prep_character.py -- <swat.glb> /tmp/v3c45/out/swat_uv.glb
//   node scripts/optimize_gear.mjs /tmp/v3dl/raw/models /tmp/v3c45/out/swat_uv.glb
// Weapons keep their native axes (muzzle +X, up +Y); the runtime turns them to face -Z.
// Writes src/world/gear_manifest.json (bounds, tris, clip names).
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, draco, flatten, getBounds, join, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';

const RAW = process.argv[2] || '/tmp/v3dl/raw/models';
const CHAR = process.argv[3] || '/tmp/v3c45/out/swat_uv.glb';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const OUT = path.join(ROOT, 'public/assets/gear');
// key: [poly haven id, node filter (one variant of the multi-state asset), triangle target, texture px]
const GUNS = {
  sniper: ['bolt_action_rifle_7_62', /^bolt_action_rifle_7_62(_scope|_wrap|_bolt_a|_trigger)?$/, 9000, 1024],
  pistol: ['service_pistol', /^service_pistol_(pistol|slide|hammer|trigger)_a$/, 6000, 1024],
};
// clips the game drives (the pack also has sword/kick/punch/wave/etc.)
const KEEP_CLIPS = /\|(Idle_Gun|Idle_Gun_Shoot|Run_Shoot|Run_Back|Run_Left|Run_Right|Walk|Death|HitRecieve)$/;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});
const triCount = doc => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
const r3 = v => v.map(x => Math.round(x * 1000) / 1000);
const kb = f => Math.round(fs.statSync(path.join(OUT, f)).size / 1024);

async function textures(doc, px) {
  for (const t of doc.getRoot().listTextures()) {
    const isColour = doc.getRoot().listMaterials().some(m => m.getBaseColorTexture() === t || m.getEmissiveTexture() === t);
    const img = sharp(Buffer.from(t.getImage())).resize(px, px, { fit: 'inside', withoutEnlargement: true });
    if (isColour) t.setImage(new Uint8Array(await img.webp({ quality: 84, effort: 6 }).toBuffer())).setMimeType('image/webp').setURI(t.getURI().replace(/\.\w+$/, '.webp'));
    else t.setImage(new Uint8Array(await img.jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer())).setMimeType('image/jpeg').setURI(t.getURI().replace(/\.\w+$/, '.jpg'));
  }
}

fs.mkdirSync(OUT, { recursive: true });
const manifest = {};
for (const [key, [id, filter, target, px]] of Object.entries(GUNS)) {
  const doc = await io.read(path.join(RAW, id, `${id}.gltf`));
  for (const n of doc.getRoot().listNodes()) if (!filter.test(n.getName())) n.dispose();
  await doc.transform(prune(), flatten(), join({ keepNamed: false }), weld(), dedup(), prune());
  const src = triCount(doc);
  const ratio = Math.min(1, target / src);
  if (ratio < 1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002, lockBorder: true }));
  await textures(doc, px);
  await doc.transform(prune(), draco({ method: 'edgebreaker' }));
  const b = getBounds(doc.getRoot().listScenes()[0]);
  await io.write(path.join(OUT, `${key}.glb`), doc);
  manifest[key] = { id, min: r3(b.min), max: r3(b.max), tris: triCount(doc) };
  console.log(key.padEnd(8), id.padEnd(24), `tris ${src} → ${manifest[key].tris}`, kb(`${key}.glb`) + ' KB');
}

{
  const doc = await io.read(CHAR);
  for (const a of doc.getRoot().listAnimations()) if (!KEEP_CLIPS.test(a.getName())) a.dispose();
  await doc.transform(prune(), dedup(), draco({ method: 'edgebreaker' }));
  const b = getBounds(doc.getRoot().listScenes()[0]);
  await io.write(path.join(OUT, 'soldier.glb'), doc);
  const clips = doc.getRoot().listAnimations().map(a => a.getName().split('|').pop());
  manifest.soldier = { id: 'quaternius_swat', min: r3(b.min), max: r3(b.max), tris: triCount(doc), clips };
  console.log('soldier ', 'quaternius SWAT'.padEnd(24), `tris ${manifest.soldier.tris}`, kb('soldier.glb') + ' KB', clips.join(','));
}
fs.writeFileSync(path.join(ROOT, 'src/world/gear_manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
