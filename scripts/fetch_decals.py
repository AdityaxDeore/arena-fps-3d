#!/usr/bin/env python3
"""Fetch CC0 ambientCG decals (1K PNG) and pack them for the game.

Run with: python3 -I scripts/fetch_decals.py
Raw zips go to /tmp/v4dl/raw/ (untrusted data, only decoded as images, never executed). Outputs:
  public/assets/decal/<key>_c.webp   colour RGB + opacity in A (premultiplied-safe, sRGB)
  public/assets/decal/<key>_n.jpg    OpenGL normal map (only for decals that have relief: manhole, asphalt damage)
  public/assets/decal/<key>_m.jpg    greyscale streak mask for the 'Leaking' sets (they ship a darkening colour, no opacity);
                                     the game tints it rust/grime in the shader
  /tmp/v4dl/decal_rows.md            table rows for CREDITS.md
"""
import io, os, sys, urllib.request, zipfile
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = '/tmp/v4dl/raw'
OUT = os.path.join(ROOT, 'public/assets/decal')
UA = {'User-Agent': 'arena-fps-asset-fetch/1.0'}

# key, ambientCG id, output px, keep normal, use
DECALS = [
    ('leakA', 'Leaking012A', 512, False, 'rust streaks running down container doors and sides'),
    ('leakB', 'Leaking016A', 512, False, 'heavy rust bleed under container top rails'),
    ('leakC', 'Leaking017A', 512, False, 'water/rust drips on precast wall and container corners'),
    ('crack', 'AsphaltDamage001', 1024, True, 'broken patches and cracks in concrete slabs + asphalt'),
    ('drain', 'ManholeCover011', 512, True, 'cast-iron drain grates flush with the yard slabs'),
]


def get(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return dest
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r, open(dest + '.part', 'wb') as f:
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            f.write(b)
    os.replace(dest + '.part', dest)
    return dest


def main():
    os.makedirs(OUT, exist_ok=True)
    rows = []
    for key, aid, px, keep_n, use in DECALS:
        z = os.path.join(RAW, f'{aid}_1K-PNG.zip')  # pre-fetched (ambientCG drops urllib keep-alive): curl -sL -o <z> https://ambientcg.com/get?file=<aid>_1K-PNG.zip
        if not os.path.exists(z):
            get(f'https://ambientcg.com/get?file={aid}_1K-PNG.zip', z)
        with zipfile.ZipFile(z) as zf:
            names = zf.namelist()

            def pick(*sfx):
                for s in sfx:
                    for n in names:
                        if n.lower().endswith(s.lower()) and '/' not in n.strip('/'):
                            return Image.open(io.BytesIO(zf.read(n)))
                return None
            col = pick('_Color.png')
            op = pick('_Opacity.png')
            nor = pick('_NormalGL.png')
        if col is None:
            raise SystemExit(f'{aid}: missing colour in {names}')
        if op is None:  # 'Leaking' sets: colour is a multiply mask (≈200…255) → stretch the darkening into 0…1
            L = col.convert('L').resize((px, px), Image.LANCZOS)
            lo = L.getextrema()[0]
            m = L.point(lambda v: max(0, min(255, round((255 - v) * 255 / max(1, 255 - lo)))))
            m.save(os.path.join(OUT, f'{key}_m.jpg'), 'JPEG', quality=88)
            rows.append(f'| `decal/{key}_m` | {aid} | ambientCG | ambientCG (Lennart Demes) | [CC0 1.0](https://docs.ambientcg.com/license/) | https://ambientcg.com/view?id={aid} | {use} |')
            print('mask', key, aid, file=sys.stderr)
            continue
        col = col.convert('RGB').resize((px, px), Image.LANCZOS)
        a = op.convert('L').resize((px, px), Image.LANCZOS)
        rgba = col.copy()
        rgba.putalpha(a)
        rgba.save(os.path.join(OUT, f'{key}_c.webp'), 'WEBP', quality=86, method=6, exact=True)
        if keep_n and nor is not None:
            nor.convert('RGB').resize((px, px), Image.LANCZOS).save(os.path.join(OUT, f'{key}_n.jpg'), 'JPEG', quality=90, subsampling=0)
        rows.append(f'| `decal/{key}_*` | {aid} | ambientCG | ambientCG (Lennart Demes) | [CC0 1.0](https://docs.ambientcg.com/license/) | https://ambientcg.com/view?id={aid} | {use} |')
        print('decal', key, aid, file=sys.stderr)
    with open('/tmp/v4dl/decal_rows.md', 'w') as f:
        f.write('\n'.join(rows) + '\n')


if __name__ == '__main__':
    main()
