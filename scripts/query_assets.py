#!/usr/bin/env python3
"""List candidate CC0 texture sets. python3 -I scripts/query_assets.py <regex>"""
import json, re, sys, urllib.request
UA = {'User-Agent': 'arena-fps-asset-fetch/1.0'}
pat = re.compile(sys.argv[1] if len(sys.argv) > 1 else '.')
def get(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40))
ph = get('https://api.polyhaven.com/assets?t=textures')
print('POLYHAVEN')
for k, v in ph.items():
    if pat.search(k) or pat.search(' '.join(v.get('categories', []) + v.get('tags', []))):
        print(' ', k, v.get('categories'), v.get('max_resolution'))
print('AMBIENTCG')
for q in sys.argv[2:]:
    d = get(f'https://ambientcg.com/api/v2/full_json?type=Material&q={q}&limit=30&sort=Popular')
    for a in d.get('foundAssets', []):
        print(' ', a['assetId'], a.get('displayName'), a.get('tags', [])[:5])
