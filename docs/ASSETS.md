# Create + render high-quality assets: land, cars, planes, small things
Universal: reference orthographic front/side/top -> blockout real scale silhouette -> primary/secondary/tertiary forms -> high-poly -> retopo low -> UV -> bake normal/AO/roughness -> PBR texture -> LOD 100/50/25/10 -> GLB meshopt+KTX2 -> render Cycles 4 angles -> screenshot in game vs reference.
Cars/planes/weapons (hard surface): blueprint planes, mirror, quad cage + subdivision support loops, bevel every edge (micro-bevel catches light), boolean cuts then bevel, weighted normals. Paint clearcoat, glass, carbon, tire tread normal. Interior separate.
Land: heightmap ridged/fbm + hydraulic/thermal erosion, flatten play area, slope/height splat grass/rock/snow, Poisson scatter trees/rocks/grass by slope+height, instancing, fog/aerial perspective. Terrain Mixer free / Lithos.
Small things: mid-poly bevel+weighted normals, trim sheets/atlas, cylinder segments by screen size (bolt 6-8, handle 12-16, barrel 24-32, hero 48+), decals/wear/dust roughness variation. Atlas small props = fewer draw calls.
AI route: concept sheet front/side/back -> Hunyuan3D/TRELLIS on Colab T4 (Hunyuan mini 6-12GB fits T4 16GB, TRELLIS 12-16GB borderline) -> Blender cleanup, retopo, UV, bake. Run 2-3 candidates, pick best silhouette. Never ship raw AI mesh.
Render gate: Cycles hero alone, HDRI matched, 4 angles, compare proportions vs reference with numbers. Then in-game screenshot same camera.
Budgets web: character 5-15k, prop 500-3k, hero vehicle/weapon 20-50k LOD0, env chunk 10-50k. Detail in normal map, not tris.
