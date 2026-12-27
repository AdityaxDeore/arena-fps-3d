# Arena FPS 3D — Multiplayer

High-poly Blender container-yard FPS in Three.js. Playable in Chrome, smooth on integrated GPUs via adaptive quality tiers.

**Play:** https://adityaxdeore.github.io/arena-fps-3d/

![Menu](docs/shot-menu.png)
![Gameplay](docs/shot-game.png)
![Blender Cycles render](docs/blender-render.png)

## Multiplayer (actually working)
- **HOST ROOM**: pick a room code (e.g. `ARENA1`), click HOST.
- **JOIN ROOM**: friends open the same link, enter the **same code**, click JOIN.
- Real WebRTC peer-to-peer via PeerJS (host-relay): position/rotation/health/kills sync at 12 Hz, shooting tracers, hit/headshot damage, deaths, killfeed, scoreboard.
- 5 server-style bots (simulated by host, snapshots synced to guests) fill the match — solo play always works.
- Note: P2P needs both players online simultaneously; strict NATs may need a TURN relay (not included).

## Controls
WASD move · mouse aim · click fire · RMB ADS · Shift sprint · Space jump · R reload.
Touch: left joystick, drag right side to aim, FIRE/ADS/JUMP/RLD buttons.

## Graphics
Blender-built high-poly arena (corrugated containers, crane, floodlight towers, skyline with emissive windows), detailed rifle viewmodel + character (GLB, PBR), dusk sky shader, planar wet-concrete reflection, puddles, volumetric floodlight cones, dust/stars, ACES tone mapping, UnrealBloom, SMAA, PCF soft shadows, tracers/sparks/muzzle flash, recoil/bob/FOV kick, synthesized audio.
AUTO quality scales pixel ratio/bloom/reflection/shadows by measured FPS for 60fps on no-dedicated-GPU laptops; ULTRA/HIGH/SMOOTH can be forced.

## Develop
```bash
npm install
npm run dev
npm test          # multiplayer protocol simulation test
npm run build
npm run deploy    # GitHub Pages
blender -b --python blender/build_assets.py   # regenerate assets + Cycles render
```
Assets: `blender/arena_fps.blend`, `public/models/{arena,rifle,character}.glb`.

MIT © Aditya Chandrajit Deore
