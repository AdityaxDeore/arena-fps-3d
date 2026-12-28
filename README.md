# Arena FPS 3D v2 — Multiplayer Browser FPS

Play: https://adityaxdeore.github.io/arena-fps-3d/
Suburb: https://adityaxdeore.github.io/arena-fps-3d/?map=suburb

Daylight industrial **Dockyard** + suburb **Larkspur Lane** (sniper street), Three.js, Chrome playable, adaptive quality for integrated GPUs.

![Dockyard](docs/shot-industrial.png)
![Larkspur](docs/shot-suburb.png)
![Blender objects](docs/blender-v2-objects.png)

## v3 (in progress)
v3 replaces the procedural flat-colour look with **real CC0 assets**. Chunk 1 brings in photoscanned 1K/2K PBR texture sets (Poly Haven + ambientCG) and a Poly Haven HDRI sky that drives both the background and the image-based lighting. The sun direction is measured from the HDRI. Plan: [`docs/V3_PLAN.md`](docs/V3_PLAN.md). Licences: [`CREDITS.md`](CREDITS.md).

![v3 chunk 1 — truck lane](docs/v3-c1-lane.png)

## Features
- Multiplayer: HOST ROOM code, friends JOIN same code (PeerJS/WebRTC host-relay, state/shoot/hit/death/bot sync @~16Hz) + 5 bots solo
- Bots: grid A* pathfinding, line-of-sight, strafe/engage, wall-occluded shots
- 3 weapons (1/2/3): VK-7 rifle, Kite SMG, Longshot sniper (scope ADS) — detailed viewmodels, gloved hands/fingers, sleeves, recoil/bob/reload
- Maps: corrugated ISO containers (true size), warehouse, tanks, gantry crane, pipe racks, drums / houses, fences, trees, grass, bus, mailboxes
- Destructible crates + exploding barrels, AABB/cylinder physics, step-up, gravity/jump
- HUD: minimap, killfeed, scoreboard, hitmarker, damage vignette, ammo/health/FPS
- Graphics: ACES, PMREM sky env, bloom, SMAA, soft shadows, procedural PBR textures/normal maps, AUTO/ULTRA/HIGH/SMOOTH dynamic tiers
- Blender: `blender/build_v2_objects.py` → `arena_fps_v2.blend`, `public/models/v2_objects.glb` (81,896 tris), Cycles render `docs/blender-v2-objects.png`

## Controls
WASD move · mouse aim · click fire · RMB ADS · Shift sprint · Space jump · R reload · 1/2/3 weapons · touch joystick/buttons

## Dev
```bash
npm install && npm run dev
npm run build && npm test
blender -b --python blender/build_v2_objects.py
npm run deploy   # GitHub Pages
```
Plan: `docs/V2_PLAN.md` (Claude Code Opus, plan-first).
