#!/usr/bin/env python3
"""Fetch CC0 textures + HDRI (Poly Haven + ambientCG APIs), resize/compress into public/assets/.

Run with: python3 -I scripts/fetch_assets.py
Raw downloads go to /tmp/v3dl/raw/<asset>/ (untrusted data, never executed). Outputs:
  public/assets/tex/<key>_diff.webp | _nor.jpg | _arm.jpg   (ARM: R=AO, G=roughness, B=metalness)
  public/assets/hdri/<id>_2k.hdr
  src/world/asset_manifest.json (tile sizes in metres, imported by src/world/assets.ts)
  /tmp/v3dl/credits_rows.md     (table rows for CREDITS.md)
"""
import io, json, os, sys, urllib.request, zipfile
from PIL import Image, ImageOps, ImageStat

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = '/tmp/v3dl/raw'
OUT_TEX = os.path.join(ROOT, 'public/assets/tex')
OUT_HDR = os.path.join(ROOT, 'public/assets/hdri')
UA = {'User-Agent': 'arena-fps-asset-fetch/1.0'}

# key, source, asset id, diffuse/normal res, ARM res, tintable (greyscale diffuse), use
TEX = [
    ('ground', 'ph', 'concrete_floor_worn_001', 2048, 1024, False, 'yard concrete slabs'),
    ('asphalt', 'ph', 'asphalt_02', 2048, 1024, False, 'truck lane'),
    ('paint', 'ph', 'green_metal_rust', 1024, 1024, True, 'painted steel: containers, tanks, crane, pipes'),
    ('rust', 'ph', 'rusty_metal_02', 1024, 1024, False, 'rusted oil drums'),
    ('cladding', 'ph', 'corrugated_iron_02', 1024, 1024, False, 'warehouse cladding + roof'),
    ('plate', 'ph', 'metal_plate', 1024, 1024, False, 'diamond-plate decks / walkways'),
    ('wallPanel', 'ph', 'concrete_wall_004', 1024, 1024, False, 'perimeter precast wall'),
    ('concrete', 'ph', 'brushed_concrete', 1024, 1024, True, 'jersey barriers, bund walls, plinths'),
    ('wood', 'ph', 'plywood', 1024, 1024, False, 'crates, pallets'),
    ('metal', 'acg', 'Metal032', 1024, 1024, True, 'galvanised poles, rails, ladders'),
    # v3 chunk 4-5: weapon + character surfaces (small 1K sets, tiled on the procedural rifle/SMG, hands and soldiers)
    ('gunmetal', 'acg', 'Metal038', 1024, 1024, False, 'weapon steel: barrels, receivers, rails'),
    ('polymer', 'acg', 'Plastic012B', 1024, 1024, True, 'weapon polymer furniture, magazines, grips'),
    ('leather', 'acg', 'Leather026', 1024, 1024, True, 'gloves, boots, slings'),
    ('fabric', 'acg', 'Fabric061', 1024, 1024, True, 'uniforms + sleeves (team colour via tint)'),
]
HDRI = [('sky', 'kloofendal_48d_partly_cloudy_puresky', '2k')]
# Poly Haven CC0 models (1k glTF). Raw files land in /tmp/v3dl/raw/models/<id>/; scripts/optimize_models.mjs
# then simplifies + Draco-compresses them into public/assets/models/. key, asset id, use
MODELS = [
    ('barrier', 'concrete_road_barrier', 'checkered jersey barriers on the truck lane'),
    ('barrier2', 'concrete_road_barrier_02', 'plain jersey barriers, gate chicane'),
    ('ibc', 'industrial_pastic_container', 'IBC totes (1 m crouch cover)'),
    ('barrel1', 'Barrel_01', 'steel drums'),
    ('barrel2', 'Barrel_02', 'steel drums'),
    ('barrel3', 'barrel_03', 'steel drums'),
    ('crate1', 'wooden_crate_01', 'wooden crates'),
    ('crate2', 'wooden_crate_02', 'wooden crates'),
    ('carton', 'cardboard_box_01', 'carton clutter on pallets'),
    ('cement', 'cement_bag', 'cement bag stacks'),
    ('flood', 'flood_lights', 'flood-light heads on yard masts'),
    ('pipes', 'modular_industrial_pipes_01', 'pipe runs along the warehouse + tank farm'),
    ('ubox1', 'utility_box_01', 'electrical cabinets'),
    ('ubox2', 'utility_box_02', 'electrical cabinets'),
    ('aircon', 'exterior_aircon_unit', 'condenser units by the guard booth / warehouse'),
    ('hydrant', 'fire_hydrant', 'fire hydrants'),
    ('tyre', 'old_tyre', 'tyre piles'),
    ('trash', 'metal_trash_can', 'bins'),
    ('propane', 'propane_tank', 'gas bottles'),
    # v4 chunk 1: small ground clutter so the yard reads as used, not empty
    ('trashbag', 'trashbag', 'bin bags by booths and bins'),
    ('canRust', 'can_rusted', 'rusted cans in the debris along walls'),
    ('jerry', 'metal_jerrycan', 'fuel jerrycans by the forklift bay / pallets'),
    ('plcrate', 'plastic_crate_01', 'stacked plastic crates'),
    ('oiltin', 'oil_tin', 'oil tins next to the drums'),
]
MODELS_ONLY = [m for m in MODELS if '--only' not in __import__('sys').argv or m[0] in __import__('sys').argv[__import__('sys').argv.index('--only') + 1].split(',')]


def get(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return dest
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r, open(dest + '.part', 'wb') as f:
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            f.write(b)
    os.replace(dest + '.part', dest)
    return dest


def jget(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return json.load(r)


def tint_ready(im):
    """greyscale, mean luminance → 0.78 so vertex colours read as the paint colour"""
    g = ImageOps.grayscale(im)
    m = ImageStat.Stat(g).mean[0] / 255
    k = 0.78 / max(m, 0.05)
    g = g.point(lambda v: min(255, int(v * k)))
    return Image.merge('RGB', (g, g, g))


# painted sets whose scan has no metalness layer: bare-steel chips are written into ARM B from the colour scan
CHIPS = {'paint'}


def chip_mask(diff, arm):
    """paint and rust are both dielectric (B 0). The scan's darkest non-orange scratch lines are where the paint
    is scratched through to steel, so they become metal (B 1). Threshold: below the 1st brightness percentile."""
    d = diff.convert('RGB').resize(arm.size)
    hsv = d.convert('HSV')
    hh, ss, vv = hsv.split()
    hist = vv.histogram()
    n, acc, cut = sum(hist), 0, 0
    for v, c in enumerate(hist):
        acc += c
        if acc >= 0.01 * n:
            cut = v
            break
    hp, sp, vp = hh.load(), ss.load(), vv.load()
    w, h = d.size
    m = Image.new('L', (w, h), 0)
    mp = m.load()
    k = 0
    for y in range(h):
        for x in range(w):
            orange = 10 <= hp[x, y] <= 40 and sp[x, y] > 110  # rust bloom (PIL hue 0-255)
            if vp[x, y] < cut and not orange:
                mp[x, y] = 255
                k += 1
    print(f'chip mask: {100 * k / (w * h):.2f}% scratched-through steel (V < {cut})', file=sys.stderr)
    r, g, _ = arm.convert('RGB').split()
    return Image.merge('RGB', (r, g, m))


def arm_stats(path):
    """2nd/98th percentile of the ARM roughness (G) and metalness (B) channels; the runtime remaps
    [p2, p98] onto each material's physical range (src/world/physmat.ts)"""
    im = Image.open(path).convert('RGB')
    out = {}
    for ch, name in ((1, 'g'), (2, 'b')):
        h = im.getchannel(ch).histogram()
        n, acc, lo, hi = sum(h), 0, None, 255
        for v, c in enumerate(h):
            acc += c
            if lo is None and acc >= 0.02 * n:
                lo = v
            if acc >= 0.98 * n:
                hi = v
                break
        out[name] = [round(lo / 255, 3), round(hi / 255, 3)]
    return out


def save(im, path, res, kind):
    im = im.convert('RGB')
    if im.size != (res, res):
        im = im.resize((res, res), Image.LANCZOS)
    if kind == 'diff':
        im.save(path, 'WEBP', quality=82 if res <= 1024 else 76, method=6)
    else:  # 2K normals are mostly high-frequency noise: q84 keeps them under ~2 MB
        im.save(path, 'JPEG', quality=90 if res <= 1024 else 84, subsampling=0, optimize=True)


def polyhaven(key, aid, res, arm_res, tint):
    files = jget(f'https://api.polyhaven.com/files/{aid}')
    info = jget(f'https://api.polyhaven.com/info/{aid}')
    src = '2k' if max(res, arm_res) > 1024 else '1k'
    d = os.path.join(RAW, aid)
    urls = {k: files[m][src]['jpg']['url'] for k, m in (('diff', 'Diffuse'), ('nor', 'nor_gl'), ('arm', 'arm'))}
    raw = {k: Image.open(get(u, os.path.join(d, os.path.basename(u)))) for k, u in urls.items()}
    diff = tint_ready(raw['diff']) if tint else raw['diff']
    save(diff, os.path.join(OUT_TEX, f'{key}_diff.webp'), res, 'diff')
    save(raw['nor'], os.path.join(OUT_TEX, f'{key}_nor.jpg'), res, 'nor')
    arm = chip_mask(raw['diff'], raw['arm']) if key in CHIPS else raw['arm']
    save(arm, os.path.join(OUT_TEX, f'{key}_arm.jpg'), arm_res, 'arm')
    tile = round(info['dimensions'][0] / 1000, 3)
    authors = ', '.join(info.get('authors', {}).keys())
    return tile, f'https://polyhaven.com/a/{aid}', authors


def ambientcg(key, aid, res, arm_res, tint):
    src = '2K' if max(res, arm_res) > 1024 else '1K'
    d = os.path.join(RAW, aid)
    z = get(f'https://ambientcg.com/get?file={aid}_{src}-JPG.zip', os.path.join(d, f'{aid}_{src}-JPG.zip'))
    with zipfile.ZipFile(z) as zf:
        names = {os.path.basename(n): n for n in zf.namelist() if n.lower().endswith('.jpg') and '..' not in n}
        def pick(suffix):
            n = next((v for k, v in names.items() if k.endswith(f'_{suffix}.jpg')), None)
            return Image.open(io.BytesIO(zf.read(n))) if n else None
        col, nor, rough, met, ao = pick('Color'), pick('NormalGL'), pick('Roughness'), pick('Metalness'), pick('AmbientOcclusion')
    size = col.size
    L = lambda im, fill: (ImageOps.grayscale(im).resize(size) if im else Image.new('L', size, fill))
    arm = Image.merge('RGB', (L(ao, 255), L(rough, 128), L(met, 0)))  # no metalness map → dielectric
    save(tint_ready(col) if tint else col, os.path.join(OUT_TEX, f'{key}_diff.webp'), res, 'diff')
    save(nor, os.path.join(OUT_TEX, f'{key}_nor.jpg'), res, 'nor')
    save(arm, os.path.join(OUT_TEX, f'{key}_arm.jpg'), arm_res, 'arm')
    return 1.0, f'https://ambientcg.com/view?id={aid}', 'ambientCG (Lennart Demes)'


# Poly Haven CC0 weapons (viewmodels + third-person). scripts/optimize_gear.mjs turns them into public/assets/gear/.
GEAR = [
    ('sniper', 'bolt_action_rifle_7_62', 'LONGSHOT bolt-action viewmodel + bot weapon'),
    ('pistol', 'service_pistol', 'PX-9 sidearm viewmodel'),
]


def fetch_models(models=None, tag='model'):
    """download each model's 1k glTF + bin + textures, keeping the relative layout the .gltf expects"""
    rows = []
    for key, aid, use in (models or MODELS):
        files = jget(f'https://api.polyhaven.com/files/{aid}')
        info = jget(f'https://api.polyhaven.com/info/{aid}')
        g = files['gltf']['1k']['gltf']
        d = os.path.join(RAW, 'models', aid)
        get(g['url'], os.path.join(d, f'{aid}.gltf'))
        for rel, f in g['include'].items():
            rel = os.path.normpath(rel)
            if rel.startswith('..') or os.path.isabs(rel):
                raise ValueError(f'unsafe include path {rel}')
            get(f['url'], os.path.join(d, rel))
        authors = ', '.join(info.get('authors', {}).keys())
        rows.append(f'| `models/{key}.glb` (+ `_lod1`) | {aid} | Poly Haven | {authors} | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/{aid} | {use} |')
        print(tag, key, aid, file=sys.stderr)
    if models is not None:
        with open('/tmp/v3dl/gear_rows.md', 'w') as f:
            f.write('\n'.join(rows).replace('(+ `_lod1`)', '').replace('`models/', '`gear/') + '\n')
        return
    with open('/tmp/v3dl/model_rows.md', 'w') as f:
        f.write('\n'.join(rows) + '\n')
    with open('/tmp/v3dl/models.json', 'w') as f:
        json.dump([[k, a] for k, a, _ in MODELS], f)


# v7 asset pass (python3 -I scripts/fetch_assets.py --v7): only these sets are fetched and MERGED into the existing manifest.
# 'cladding' and 'wood' are replaced in place; the rest are new keys. All CC0 (Poly Haven).
V7 = [
    ('cladding', 'ph', 'corrugated_iron_03', 2048, 1024, False, 'warehouse wall cladding (fine ribs)'),
    ('roofing', 'ph', 'corrugated_iron', 2048, 1024, False, 'warehouse roof sheeting + parapet cap'),
    ('slab', 'ph', 'concrete_slab_wall_02', 2048, 1024, True, 'formwork-board concrete: low walls, blast walls, jersey barriers, bund + plinth'),
    ('plaster', 'ph', 'concrete_wall_007', 1024, 1024, False, 'spawn house walls, warehouse interior walls'),
    ('floorIn', 'ph', 'concrete_floor_02', 1024, 1024, False, 'warehouse interior floor slab'),
    ('wood', 'ph', 'brown_planks_09', 1024, 1024, False, 'crate boards, pallets, board ramps'),
    ('hessian', 'ph', 'hessian_380', 1024, 1024, False, 'sandbag fabric'),
]


def main_v7():
    global RAW
    RAW = os.path.join(ROOT, 'work/raw')
    os.makedirs(OUT_TEX, exist_ok=True)
    mpath = os.path.join(ROOT, 'src/world/asset_manifest.json')
    manifest = json.load(open(mpath)); rows = []
    for key, _s, aid, res, arm_res, tint, use in V7:
        tile, url, authors = polyhaven(key, aid, res, arm_res, tint)
        tile = {'cladding': 5.4}.get(key, tile)  # corrugated_iron_03: ribs measure 0.055 m at its 2.0 m native size; 5.4 m tile → 0.15 m pitch (plausible sheet profile)
        manifest['tex'][key] = {'id': aid, 'tile': tile, 'res': res, **arm_stats(os.path.join(OUT_TEX, f'{key}_arm.jpg'))}
        rows.append(f'| `{key}_diff/nor/arm` | {aid} | Poly Haven | {authors} | [CC0 1.0](https://polyhaven.com/license) | {url} | {use} (tile {tile} m) |')
        print('v7', key, aid, 'tile', tile, 'm', file=sys.stderr)
    json.dump(manifest, open(mpath, 'w'), indent=1)
    open(os.path.join(ROOT, 'work/v7_credits_rows.md'), 'w').write('\n'.join(rows) + '\n')


# v8 golden-hour canyon pass (python3 -I scripts/fetch_assets.py --v8). All CC0 Poly Haven.
#   models: photoscanned cliffs / boulders (glTF at the given texture res) → work/raw/models/<id>/, decimated into LOD chains
#           by scripts/build_v8.mjs;  texture: sandstone crack network (triplanar detail on the cliffs);  HDRI: golden-hour sky
V8_MODELS = [
    ('cliffStrata', 'mountainside', '2k', 'layered strata cliff faces ringing the arena'),
    ('cliffBlock', 'namaqualand_cliff_02', '2k', 'fractured block cliff faces, canyon walls'),
    ('talusWall', 'namaqualand_cliff_01', '1k', 'boulder talus at cliff bases'),
    ('boulderA', 'namaqualand_boulder_02', '1k', 'talus boulders, pebble scatter source'),
    ('boulderB', 'namaqualand_boulder_04', '1k', 'talus boulders'),
]
V8_TEX = [('crackRock', 'ph', 'sandstone_cracks', 1024, 1024, False, 'crack network detail (normal + roughness) on cliffs')]
V8_HDRI = ('sky', 'qwantani_sunset_puresky', '2k')


def main_v8():
    global RAW
    RAW = os.path.join(ROOT, 'work/raw')
    os.makedirs(OUT_TEX, exist_ok=True)
    mpath = os.path.join(ROOT, 'src/world/asset_manifest.json')
    manifest = json.load(open(mpath)); rows = []
    for key, aid, res, use in V8_MODELS:
        files = jget(f'https://api.polyhaven.com/files/{aid}')
        info = jget(f'https://api.polyhaven.com/info/{aid}')
        g = files['gltf'][res]['gltf']
        d = os.path.join(RAW, 'models', aid)
        get(g['url'], os.path.join(d, f'{aid}.gltf'))
        for rel, f in g['include'].items():
            rel = os.path.normpath(rel)
            if rel.startswith('..') or os.path.isabs(rel):
                raise ValueError(f'unsafe include path {rel}')
            get(f['url'], os.path.join(d, rel))
        authors = ', '.join(info.get('authors', {}).keys())
        rows.append(f'| `models/v8/{key}_lod0/1/2.glb` | {aid} | Poly Haven | {authors} | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/{aid} | {use} (dims {[round(v / 1000, 1) for v in info["dimensions"]]} m) |')
        print('v8 model', key, aid, file=sys.stderr)
    for key, _s, aid, res, arm_res, tint, use in V8_TEX:
        tile, url, authors = polyhaven(key, aid, res, arm_res, tint)
        manifest['tex'][key] = {'id': aid, 'tile': tile, 'res': res, **arm_stats(os.path.join(OUT_TEX, f'{key}_arm.jpg'))}
        rows.append(f'| `{key}_diff/nor/arm` | {aid} | Poly Haven | {authors} | [CC0 1.0](https://polyhaven.com/license) | {url} | {use} (tile {tile} m) |')
    key, aid, res = V8_HDRI
    files = jget(f'https://api.polyhaven.com/files/{aid}')
    info = jget(f'https://api.polyhaven.com/info/{aid}')
    name = f'{aid}_{res}.hdr'
    raw = get(files['hdri'][res]['hdr']['url'], os.path.join(RAW, aid, name))
    with open(raw, 'rb') as f, open(os.path.join(OUT_HDR, name), 'wb') as o:
        o.write(f.read())
    old = manifest['hdri'].get(key, {}).get('file')
    manifest['hdri'][key] = {'id': aid, 'file': f'assets/hdri/{name}'}
    if old and old != manifest['hdri'][key]['file'] and os.path.exists(os.path.join(ROOT, 'public', old)):
        os.remove(os.path.join(ROOT, 'public', old))  # the previous sky is no longer referenced; keep the download small
    authors = ', '.join(info.get('authors', {}).keys())
    rows.append(f'| `hdri/{name}` | {aid} | Poly Haven | {authors} | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/{aid} | golden-hour sky background + IBL, sun direction measured from it |')
    json.dump(manifest, open(mpath, 'w'), indent=1)
    open(os.path.join(ROOT, 'work/v8_credits_rows.md'), 'w').write('\n'.join(rows) + '\n')


def main():
    if '--v8' in sys.argv:
        return main_v8()
    if '--v7' in sys.argv:
        return main_v7()
    if '--models' in sys.argv:
        return fetch_models(None if '--only' not in sys.argv else MODELS_ONLY, 'model')
    if '--gear' in sys.argv:
        return fetch_models(GEAR, 'gear')
    os.makedirs(OUT_TEX, exist_ok=True)
    os.makedirs(OUT_HDR, exist_ok=True)
    manifest, rows = {'tex': {}, 'hdri': {}}, []
    for key, srcname, aid, res, arm_res, tint, use in TEX:
        fn = polyhaven if srcname == 'ph' else ambientcg
        tile, url, authors = fn(key, aid, res, arm_res, tint)
        manifest['tex'][key] = {'id': aid, 'tile': tile, 'res': res, **arm_stats(os.path.join(OUT_TEX, f'{key}_arm.jpg'))}
        src = 'Poly Haven' if srcname == 'ph' else 'ambientCG'
        lic = 'https://polyhaven.com/license' if srcname == 'ph' else 'https://docs.ambientcg.com/license/'
        rows.append(f'| `{key}_diff/nor/arm` | {aid} | {src} | {authors} | [CC0 1.0]({lic}) | {url} | {use}{" (diffuse greyscaled for tinting)" if tint else ""} |')
        print('tex', key, aid, tile, 'm', file=sys.stderr)
    for key, aid, res in HDRI:
        files = jget(f'https://api.polyhaven.com/files/{aid}')
        info = jget(f'https://api.polyhaven.com/info/{aid}')
        u = files['hdri'][res]['hdr']['url']
        name = f'{aid}_{res}.hdr'
        raw = get(u, os.path.join(RAW, aid, name))
        with open(raw, 'rb') as f, open(os.path.join(OUT_HDR, name), 'wb') as o:
            o.write(f.read())
        manifest['hdri'][key] = {'id': aid, 'file': f'assets/hdri/{name}'}
        authors = ', '.join(info.get('authors', {}).keys())
        rows.append(f'| `hdri/{name}` | {aid} | Poly Haven | {authors} | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/{aid} | sky background + image-based lighting |')
        print('hdri', aid, file=sys.stderr)
    with open(os.path.join(ROOT, 'src/world/asset_manifest.json'), 'w') as f:
        json.dump(manifest, f, indent=1)
    with open('/tmp/v3dl/credits_rows.md', 'w') as f:
        f.write('\n'.join(rows) + '\n')


if __name__ == '__main__':
    main()
