# Arena FPS 3D — v2 plan

Goal: take the v1 prototype (one 450-line `main.ts`, a dusk container yard from a Blender GLB, sphere colliders) to a v2 that looks and plays like a modern browser FPS. It should feel like a daylight industrial map in a competitive shooter, keep a detailed first-person weapon, and keep working multiplayer. It has to run in Chrome on integrated GPUs.

Source of direction: `docs/REFERENCE_QUEUE.md` item 4. That means a polished front menu, **daylight industrial maps**, a sniper-friendly suburb map, a detailed viewmodel with hands and gloves, and a readable minimap and killfeed. Everything is built original and procedural. No assets, names, layouts or UI from existing games.

## Hard constraints
- The game stays playable after every chunk: `npm run build` passes, solo vs bots works, and PeerJS host/join works.
- The protocol in `src/net.ts` stays wire-compatible inside a chunk. If a chunk changes it, the change is versioned.
- The map is **deterministic** (seeded RNG), so every peer builds the identical layout and collisions match.
- 60 fps target on integrated GPUs through AUTO quality. The ultra tier only scales up when frame time allows.
- Light load: the procedural map builds in under 1 s and adds no new large downloads.

## Architecture (chunk 1)
```
src/
  main.ts                 bootstrap: wire modules, main loop, QA hooks
  net.ts                  pure protocol (unchanged, unit-tested)
  core/
    renderer.ts           WebGLRenderer, EffectComposer (Render → Bloom → SMAA → Output), quality tiers, adaptive FPS controller, resize
    input.ts              keyboard / mouse / pointer-lock / touch joystick + look
    audio.ts              synth SFX
    rng.ts                seeded mulberry32 RNG
  world/
    textures.ts           procedural canvas textures + height→normal maps (concrete, asphalt, grime, wood, paint wear, hatch)
    batch.ts              MeshBatcher: collect transformed geometries per material, merge into static meshes
    sky.ts                daylight sky dome shader, sun + hemisphere lights, PMREM environment, shadow follow-cam
    props.ts              prop builders: shipping container, crate, pallet, jersey barrier, bollard, cone, tank, crane, light pole, pipes
    map.ts                "Dockyard" layout: places props, emits colliders, spawns, minimap shapes, markings
  physics/
    collision.ts          AABB + cylinder colliders, circle-vs-box push-out with step-up/landing, ray vs world
  game/
    entities.ts           Ent type, remote/bot meshes (character GLB + nametag + ring)
    weapon.ts             viewmodel, firing, spread, recoil, tracers, impact sparks, wall-occluded hit test
    bots.ts               bot AI: line of sight, engage band, strafe, stuck detection + detour
    session.ts            PeerJS host-relay session (host/join, relay, message dispatch)
  ui/
    hud.ts                stats, ammo, scoreboard, killfeed, hit marker, damage vignette, minimap (pre-rendered base layer)
```
Rules: modules talk through a small shared `Game` context object rather than globals. World modules know nothing about networking. `net.ts` stays pure.

## Chunks
1. **Architecture refactor.** Split `main.ts` into the modules above with zero behaviour change. Verify build, solo, host/join.
2. **Daylight industrial map ("Dockyard").** Fully procedural Three.js, high detail, real-world proportions:
   - ISO containers at true sizes (20 ft 6.06×2.59×2.44 m, 40 ft 12.19×2.59×2.44 m), real trapezoidal corrugated side and door panels, corner posts and castings, rails, door lock bars and handles, vertex-coloured paint with a grime/rust map, stacked 1–2 high.
   - Warehouse (36×18 m, 8 m eaves, pitched roof) with corrugated cladding, two roll-up door openings you can walk through, steel columns, interior racking and crates, roof skylights.
   - Storage tanks (Ø6 m) with stiffener rings, domed roofs, caged ladders, a concrete bund wall (low cover) and a pipe rack.
   - Rail gantry crane (22 m span, 16 m tall) with box girders, trolley, cables, spreader, cab and hazard striping.
   - Wooden crates (framed boards), pallets, jersey barriers (true profile), bollards, cones, light poles, a guard booth.
   - Ground: concrete slabs with expansion joints and an asphalt lane, crisp painted markings as decal geometry (lane lines, bay boxes, hatched no-park zones, arrows, stencilled bay codes).
   - Perimeter precast wall + distant skyline silhouettes, so the map reads as a place.
   - Collision: AABB + cylinder world, step-up onto low props (crates, bund wall), bullets stop at walls, bots need line of sight.
   - Lighting: physically based sky shader → PMREM `scene.environment`, warm sun with a texel-snapped shadow camera that follows the player, hemisphere fill, light haze fog. Post: ACES, subtle bloom, SMAA. Adaptive tiers scale pixel ratio, shadow map size, bloom and SMAA.
3. **Viewmodel v2.** Procedural gloved hands and sleeves on the rifle, reload/inspect/sprint animations, ADS sight picture, muzzle flash sprite and shell ejection, footstep and weapon audio layers.
4. **Front menu v2.** Original cinematic menu: slow camera over the map, layered UI panels for play, loadout and settings (sensitivity, FOV, quality), room browser by code, and a post-match screen.
5. **HUD v2.** Rotating minimap with the map's base layer and vision cones, compact killfeed with weapon/headshot glyphs, damage direction indicators, a scoreboard on Tab, and round timer/score.
6. **Gameplay depth.** Bot navigation graph (waypoints across lanes), a second weapon (bolt sniper with a scope overlay), match flow (timer, score limit, respawn protection), and host-authoritative hit validation.
7. **Second map: suburb (sniper lanes).** Houses, fences, long sightlines, trees and grass. It reuses the prop/batch/collision system.
8. **Performance + polish pass.** Instancing audit, draw-call budget (<150 on high), texture memory budget, mobile parity at 390 px, an updated README and screenshots.

## Verification per chunk
- `npm run build` (tsc + vite) is clean.
- `npm test` (protocol sim) passes.
- Headless QA (`scripts/qa.mjs`): loads, solo starts, moves, shoots, no console errors, screenshots updated.
- Manual check: host/join between two tabs.

## Out of scope for v2
TURN relay server, accounts/matchmaking, anti-cheat beyond host validation.
