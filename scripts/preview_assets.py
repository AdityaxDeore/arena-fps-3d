#!/usr/bin/env python3
"""Contact sheet of candidate textures (thumbnails only). python3 -I scripts/preview_assets.py OUT.png ph:id acg:Id ...  (also prints ambientCG hits for q:<query>)"""
import io, json, sys, urllib.request
from PIL import Image, ImageDraw
UA = {'User-Agent': 'arena-fps-asset-fetch/1.0'}
def raw(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40).read()
items = []
for a in sys.argv[2:]:
    src, i = a.split(':', 1)
    if src == 'q':
        d = json.loads(raw(f'https://ambientcg.com/api/v2/full_json?type=Material&q={i}&limit=20&sort=Popular'))
        print(i, [x['assetId'] for x in d.get('foundAssets', [])]); continue
    if src == 'ph': u = f'https://cdn.polyhaven.com/asset_img/thumbs/{i}.png?width=256&height=256'
    else:
        u = f'https://ambientcg.com/get?file={i}_PREVIEW.png'
    try: items.append((a, Image.open(io.BytesIO(raw(u))).convert('RGB').resize((256, 256))))
    except Exception as e: print('fail', a, e)
cols = 6; rows = (len(items) + cols - 1) // cols
sheet = Image.new('RGB', (cols * 256, rows * 276), (20, 20, 20)); dr = ImageDraw.Draw(sheet)
for n, (a, im) in enumerate(items):
    x, y = n % cols * 256, n // cols * 276; sheet.paste(im, (x, y)); dr.text((x + 4, y + 258), a, fill=(255, 255, 255))
sheet.save(sys.argv[1])
