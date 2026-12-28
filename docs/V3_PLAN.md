# Arena FPS 3D — v3 plan

## Why v3
v2 was rejected as "very bad, too blocky". The root causes:
- **No real surface data.** Every material was a flat colour with a weak procedural canvas texture, so concrete, steel and wood all looked like plastic.
- **Box silhouettes.** Props were built from `BoxGeometry`. Edges were hard, there was no bevel, trim or secondary detail, and no small clutter.
- **A fake sky.** A gradient shader dome fed the PMREM, so reflections and ambient light had no real-world variation.
- **Weak proportions and layout.** Props sat on an open grid with no lanes, no chokepoints, and cover at random heights.

v3 fixes this with **real CC0 photoscanned PBR textures, a real HDRI sky, and CC0 models**. Procedural geometry stays only where it beats a model, for example ISO containers with true trapezoidal corrugation.

## Hard rules
- **CC0 only.** Sources: Poly Haven (textures, HDRIs, models), ambientCG, Kenney, Quaternius, and OpenGameArt items explicitly tagged CC0. Every file is logged in `CREDITS.md` with its source URL and licence. No logos, trademarks, or brand names (container branding stays generic).
- Downloads are reproducible: `python3 -I scripts/fetch_assets.py` pulls from the Poly Haven and ambientCG APIs into `/tmp`, then resizes and compresses into `public/assets/`.
- `npm run build` passes and there are zero console errors after every chunk. Solo vs bots and PeerJS host/join keep working. The map stays deterministic (seeded) so every peer collides identically.
- Smooth on an integrated GPU in Chrome: AUTO tiers, a draw-call budget, and a texture memory budget.

## Art target
Daylight industrial, in the spirit of a modern competitive shooter (CS2/COD-style readability, all original content). That means:
- Mid-morning sun, partly cloudy sky, warm key light and cool sky fill, crisp but soft shadows.
- Materials read at 1–10 m: worn concrete slabs with joints, cracked asphalt lanes, chipped painted steel, rust streaks, galvanised poles, weathered timber.
- Clear value separation. Players and cover silhouettes read against mid-grey concrete. Saturated colour goes only on containers and hazard paint.
- ACES tone mapping, subtle bloom (threshold ≥ 0.9), SMAA, and light distance haze.

## Asset budget
| Item | Budget |
|---|---|
| Textures, ground/asphalt | diffuse + normal 2K, ARM 1K |
| Textures, other materials | 1K diffuse / normal / ARM |
| Diffuse format | WebP q82 (sRGB) |
| Normal + ARM format | JPG q90 **4:4:4** (WebP's 4:2:0 chroma smears packed channels and normals) |
| HDRI | 2K `.hdr` (~6 MB), used for both background and PMREM env |
| Models | glTF, meshopt-compressed, embedded textures ≤1K WebP |
| First-load total | ≤ 30 MB (chunk 1 ≈ 20 MB) |
| Draw calls (high) | < 150, via merged statics plus `InstancedMesh` for repeated models |

ARM packing (Poly Haven's convention): R = ambient occlusion, G = roughness, B = metalness. One texture feeds `aoMap`, `roughnessMap` and `metalnessMap`.

## Material map (chunk 1)
| Material key | Asset | Source | Real tile size | Used on |
|---|---|---|---|---|
| `ground` | concrete_floor_worn_001 | Poly Haven | 3.0 m | yard slabs |
| `asphalt` | asphalt_02 | Poly Haven | 3.0 m | truck lane |
| `paint` (tintable) | green_metal_rust → greyscale | Poly Haven | 1.0 m | containers, tanks, crane, pipes, racking |
| `rust` | rusty_metal_02 | Poly Haven | 1.0 m | oil drums (on 21 m tank walls it tiled visibly, so tanks use `paint`) |
| `cladding` | corrugated_iron_02 | Poly Haven | 2.7 m | warehouse walls and roof |
| `plate` | metal_plate (diamond plate) | Poly Haven | 0.5 m | crane deck, tank walkways |
| `wallPanel` | concrete_wall_004 | Poly Haven | — | perimeter precast wall (concrete_slab_wall_02 read as a timber fence) |
| `concrete` (tintable) | brushed_concrete | Poly Haven | 2.5 m | jersey barriers, bund walls, plinths, booth |
| `wood` | plywood | Poly Haven | — | crates, pallets (weathered_planks was too dark to read as cover) |
| `metal` (tintable) | Metal032 (galvanised) | ambientCG | 1.0 m | poles, rails, ladders, bollards |
| env + sky | kloofendal_48d_partly_cloudy_puresky | Poly Haven HDRI | — | `scene.background` + `scene.environment` |

Real tile sizes for every set are in `src/world/asset_manifest.json`, written by the fetch script from Poly Haven's `dimensions`.

QA results from chunk 1:
- The flat-colour skyline towers are removed. They were the blockiest thing left against a real sky. Distant silhouettes come back in chunk 3 as textured props.
- A pure-sky HDRI has a dark lower hemisphere and there is no GI, so a warm hemisphere fill (0.55) stands in for concrete bounce light. `environmentIntensity` is 0.8.

Tintable materials have their diffuse converted to normalised greyscale (mean ≈ 0.78). The per-vertex colour then sets the paint colour while keeping the scanned chips, streaks and pores. The sun direction is derived at runtime from the HDRI's brightest texel, so shadows match the sky.

## Map: "Dockyard" v3 layout (chunk 3)
The playable area stays **92 × 68 m** (x −46…46, z −34…34), which suits 2–8 players plus bots. The structure is three lanes plus a mid, read north to south:
```
 z=-34 ┌───────────────── precast wall + gate ─────────────────┐
       │  WAREHOUSE (34×16, 7.5 m eaves)        TANK FARM      │  north: long interior lane,
       │  2 roll-up doors, racking, catwalk     2 tanks + bund │  close range
 z=-12 │──────── pipe rack ──────────────── bund wall ─────────│
       │  CONTAINER STACKS (2-high)   MID: crane + truck lane  │  mid: long sightline down the
 z=  0 │═══════ asphalt truck lane, 11 m wide (x −46…46) ══════│  asphalt (sniper), crossed via
       │  container maze 1-high       forklift + IBC totes     │  container gaps
 z= 12 │  crates / pallets / barriers   guard booth + gate     │  south: short-range cover
 z= 34 └──────────────────── spawns (both ends) ───────────────┘
```
Proportions (metres):
- Eye height is 1.62 m. Cover tiers are **1.0 m** (crouch/peek: barriers 0.81, IBC 1.0, pallets of bags), **1.3–1.6 m** (crates, drums on pallets), and **2.6 m** (one container: full cover). A 2-high stack is 5.2 m.
- Door openings are 5 m wide × 4.2 m. Lanes are ≥ 3 m wide, chokepoints 2.4–3 m.
- The longest sightline is about 60 m, down the truck lane, and is broken by one crane leg and one parked truck so it is never a free corridor.
- Each lane has 2+ connectors to the mid, so no dead ends. Spawns are at both short ends, behind cover.

## Architecture changes
```
src/world/
  assets.ts        texture loader cache: PBR sets (diff/nor/arm) with metre repeat, anisotropy per tier
  env.ts           HDRI load → PMREM env + background, sun direction from HDRI, fallback sky until loaded
  materials.ts     builds PBR materials from assets.ts (replaces the procedural canvas set)
  models.ts        (chunk 2) GLTFLoader + meshopt decoder, instanced placements, collider from bbox
  map_dockyard.ts  (chunk 3) layout extracted from main.ts
```
`textures.ts` stays only for things photoscans can't give: stencil text atlas, hatch stripes, paint-wear decal alpha.

## Chunks (one commit each)
1. **Plan + CC0 textures + HDRI** *(this chunk)*. Write `fetch_assets.py` and `CREDITS.md`, add `assets.ts`/`env.ts`, swap every flat-colour material for real PBR, route the warehouse, tanks, walls and barriers to the right material, add HDRI env and background, and align the sun.
2. **CC0 models**, fetched, meshopt-optimised and instanced. From Poly Haven: concrete_road_barrier / _02, industrial_pastic_container (IBC), Barrel_01/02, wooden_crate_01/02, cardboard_box_01, cement_bag, flood_lights, street_lamp_01, utility_box_01/02, power_box_01, exterior_aircon_unit, modular_industrial_pipes_01, modular_chainlink_fence, fire_hydrant, old_tyre, hand_truck, metal_trash_can, propane_tank. Kenney/Quaternius CC0 for a forklift or truck if a clean one exists. Colliders come from the model bounding box, with manual overrides.
3. **Dockyard v3 re-layout** to the plan above: map module, warehouse rebuild (cladding, columns, catwalk, skylights), container detail pass (corrugation, door gear, generic stencils), decals (oil stains, leaks, paint lines), bevels on the remaining procedural blocks, and LOD for the far skyline.
4. **Animated characters**: Quaternius CC0 rigged soldier/character plus the CC0 animation library (idle/walk/run/shoot/death), `AnimationMixer`, team tint, animation state synced over the existing `state` message (versioned if the protocol changes).
5. **Viewmodels and hands**: Poly Haven `bolt_action_rifle_7_62` (sniper) and `service_pistol`, a CC0 rifle/SMG (Quaternius gun pack) if available, otherwise a detailed procedural model using the new PBR steel/polymer. Gloved arms from a CC0 character's arm mesh, or a detailed procedural set. Draw, reload, inspect and ADS animations.
6. **Lighting, post and performance**: soft shadows (PCFSoft, texel-snapped follow-cam, maybe two cascades on ultra), SSAO/GTAO on ultra only, bloom/SMAA tuning, anisotropy and pixel ratio per tier, draw-call and VRAM audit, KTX2 if a CC0-clean encoder is usable here.
7. **Suburb v3**, only if Dockyard quality holds.
8. **Screenshot QA vs reference**: compare a fixed set of camera shots per chunk against the art target, iterate shapes and materials, and update the README and screenshots.

## QA per chunk
- `npm run build` passes; headless Chromium run shows **zero console errors** (`scripts/shot.mjs`).
- Fixed screenshot set: spawn view, mid lane, warehouse door, tank farm, close-up of a container wall at 1 m.
- Solo vs bots loop runs for 30 s with no errors.
