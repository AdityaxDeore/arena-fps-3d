# Fetch Poly Haven thumbnails for candidate v8 assets (HDRIs / rocks / textures) into work/v8thumbs for visual picking.
# Usage: python3 -I scripts/v8_thumbs.py name1 name2 ...
import sys, os, urllib.request
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'work', 'v8thumbs')
os.makedirs(out, exist_ok=True)
for k in sys.argv[1:]:
    url = f'https://cdn.polyhaven.com/asset_img/thumbs/{k}.png?width=480&height=240'
    req = urllib.request.Request(url, headers={'User-Agent': 'arena-fps-asset-fetch/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r, open(os.path.join(out, k + '.png'), 'wb') as f:
        f.write(r.read())
    print('ok', k)
