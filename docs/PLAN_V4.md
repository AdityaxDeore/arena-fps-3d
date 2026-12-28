# Arena FPS 3D — v4 plan (28 Dec 2026)

v3 fixed surfaces (CC0 photoscans + HDRI) and props (CC0 Poly Haven models). What still breaks the project
rules (`CLAUDE.md`) and the look in `docs/REFERENCE.md`:

| # | Gap vs rules / reference | Severity |
|---|---|---|
| 1 | **Hero weapon is procedural** (boxes + capsule hands) and fills ~25 % of every gameplay frame | MUST |
| 2 | **Characters are procedural** (capsules, sphere head), no skeleton or animation | MUST |
| 3 | Render stack is three's `EffectComposer` + UnrealBloom, `PCFShadowMap`, 3 tiers. Rules ask for `postprocessing` with N8AO/bloom/SMAA, PCFSoft, and Low/Med/High/Ultra presets with an auto-benchmark | MUST |
| 4 | Physics is a hand-rolled AABB world. Rules ask for Rapier | MUST |
| 5 | The parked trailer is a procedural vehicle | MUST |
| 6 | Flat, single-height play space. Reference container yards (BF3 Noshahr, CS2/COD industrial) use container tops, catwalks and stairs | SHOULD |
| 7 | Headless QA used 8 ad-hoc angles. Rules ask for the same 3 every chunk | MUST (process) |

---

## 1. Art bible

**Setting:** an original daylight container port called "Dockyard", in the spirit of a modern competitive shooter: readable, grounded, industrial. It contains no real brands, logos or game-specific landmarks.

**Light**
- Mid-morning sun from a Poly Haven HDRI (`kloofendal_48d_partly_cloudy_puresky`). The sun direction is measured from the HDRI's brightest texel, so the light and the sky always agree.
- Warm key light (≈ 5600 K, intensity 3), cool sky fill from the PMREM, plus a warm hemisphere bounce of 0.55 because there is no GI.
- ACES Filmic tone mapping at exposure 1.0. Bloom only above luminance 0.9, which means lamps, muzzle flash and sun glints. Distance haze uses the HDRI horizon colour.
- Shadows are PCFSoft: crisp near the player, soft at 40 m. N8AO supplies contact darkening where boxes meet the ground. That darkening is the main "grounded, not floating" cue.

**Value and colour**
- The ground and walls are mid-grey concrete (albedo 0.35–0.5). Characters must read as darker silhouettes against it.
- Saturation is reserved for containers (rust red, ocean blue, teal, green, purple, ochre), hazard paint (yellow/black) and team accents.
- Team colours: hostile is warm red `#a8402e`, friendly is cold blue `#2e6aa8`. The target is team colour on helmet, vest and armband only, with bodies in neutral navy or olive. Chunk 1 tints the whole uniform at 38 % because the soldier's material slots aren't mapped yet. Per-part accents come in chunk 3.

**Materials (PBR only, metallic-roughness)**
- Concrete gets slab joints, stains and tyre scuffs. Asphalt is cracked, with worn yellow and white lines.
- Container steel is painted, with chipped edges showing bare steel (ARM metalness chips) and rust streaks.
- Poles and rails are galvanised. Pallets and crates are weathered timber.
- Weapons use their scanned Poly Haven PBR as authored. They are not retinted.
- Roughness never drops below 0.25, except on glass and wet patches.

**Shape language**
- Every hero object is a real CC0 model or a model-gen asset. Procedural geometry is allowed only for architecture (walls, slabs, container shells with true corrugation, warehouse frame).
- Edges are bevelled or chamfered. Pure boxes are not allowed at gameplay distance.

**Scale (1 unit = 1 m)**

| Element | Size |
|---|---|
| Eye height | 1.62 m |
| Character height | 1.80 m |
| Container | 2.59 m high × 2.44 m wide × 6.06 or 12.19 m long |
| Door opening | 5 × 4.2 m |
| Low cover | 1.0 m |
| Half cover | 1.3–1.6 m |
| Full cover | 2.6 m |

---

## 2. Map layout: Dockyard v4

The playable area stays **92 × 68 m** (x −46…46, z −34…34) for 2–8 players plus bots. The v3 three-lane layout stays (see `src/world/map_dockyard.ts`). v4 adds height and replaces vehicles.

```
 z=-34 ┌──────────────── precast perimeter wall + gate ────────────────┐
       │ WAREHOUSE 34×16 (interior lane, catwalk @3.6 m)   TANK FARM   │ north: close range
 z=-12 │──── pipe rack (crawl-under @1.1 m) ───────── bund wall ───────│
       │ CONTAINER STACKS 2-high   ◄ v4: stairs + walkable tops @2.6 m │ mid: long lane,
 z=  0 │═══ asphalt truck lane 11 m ═══ RTG crane ═══ CC0 truck+trailer│ broken twice
       │ container maze 1-high      forklift (CC0) + IBC totes         │
 z= 12 │ crates / pallets / barriers   guard booth + gate              │ south: short range
 z= 34 └──────── spawn W (−42, 28) ────────────── spawn E (42, −28) ────┘
```

Rules for the layout:
- The longest sightline is about 60 m down the truck lane, broken by a crane leg and a truck, so it is never a free corridor.
- Each lane has at least 2 connectors to the mid, so there are no dead ends.
- The high ground (container tops, catwalk) is reached by 2 stairs or ladders per side and is exposed from at least 2 angles.
- Spawns sit behind full cover and have no line of sight to the enemy spawn.

**Fixed QA angles.** These are the same 3 every chunk, at 1280×720 with the HUD on. They are run by `scripts/shot4.mjs` and saved to `docs/v4-c<N>-<angle>.png`.

| Angle | Camera (x, z, yaw, pitch) | Weapon | Purpose |
|---|---|---|---|
| **A spawn** | (−42.6, 28, −1.25, −0.04) | slot 1 | first impression: viewmodel, materials, sky, 2 bots at mid range |
| **B lane** | (−38, 2, −π/2, −0.02) | slot 2 | longest sightline: haze, LOD, sightline breakers, bots at 12 m and 25 m |
| **C contact** | (2, 13, 2.7, −0.06) | slot 1 | close fight: one bot at about 4.5 m to show character detail and animation, plus cover height |

---

## 3. Asset list (free sources, licence logged in `CREDITS.md`)

**Status key:** ✅ on disk, 🔜 planned for a later chunk, 🔍 candidate source whose licence must be confirmed on its page before download.

| Asset | Use | Source | Licence | Status |
|---|---|---|---|---|
| kloofendal_48d_partly_cloudy_puresky 2K HDRI | sky + IBL | Poly Haven | CC0 | ✅ |
| concrete_floor_worn_001, asphalt_02, green_metal_rust, rusty_metal_02, corrugated_iron_02, metal_plate, concrete_wall_004, brushed_concrete, plywood | map PBR | Poly Haven | CC0 | ✅ |
| Metal032 | galvanised steel | ambientCG | CC0 | ✅ |
| Metal038, Plastic012B, Leather026, Fabric061 | weapon and character detail (gunmetal, polymer, leather, fabric) | ambientCG | CC0 | ✅ |
| barrier ×2, IBC, barrels ×3, crates ×2, carton, cement bag, flood light, pipes, utility boxes ×2, aircon, hydrant, tyre, trash can, propane | props | Poly Haven | CC0 | ✅ |
| **bolt_action_rifle_7_62** | LONGSHOT sniper (viewmodel + world) | Poly Haven | CC0 | ✅ `gear/sniper.glb` |
| **service_pistol** | PX-9 sidearm (viewmodel) | Poly Haven | CC0 | ✅ `gear/pistol.glb` |
| **SWAT animated character** (9 clips: idle, walk, run ×4, shoot, hit, death) | bots + remote players | Quaternius (Poly Pizza mirror) | CC0 | ✅ `gear/soldier.glb` |
| Assault rifle (AR) | VK-7 primary | Poly Haven or Sketchfab with the CC0 filter; fallback is a model-gen asset with PBR from the ambientCG gunmetal/polymer sets | CC0 / own | 🔍 chunk 3 |
| SMG | KITE SMG | same as the AR | CC0 / own | 🔍 chunk 3 |
| First-person arms (gloved) | viewmodel hands | the arm mesh cut from the Quaternius SWAT in Blender, or a model-gen asset | CC0 / own | 🔜 chunk 3 |
| Semi truck + skeletal trailer | lane sightline breaker (replaces the procedural trailer) | Kenney Car Kit / Quaternius vehicle packs, retextured with PBR paint/rust | CC0 | 🔍 chunk 5 |
| Forklift | south-lane cover | Kenney / Quaternius / Poly Pizza (check per model) | CC0 | 🔍 chunk 5 |
| Stairs, ladders, catwalk grating | v4 vertical routes | Poly Haven `metal_grate_*` textures + architecture geometry | CC0 | 🔜 chunk 6 |
| Decals (oil, cracks, paint lines, leaks) | ground and container grime | ambientCG decal sets | CC0 | 🔜 chunk 6 |
| Animation extras (reload, ADS) | viewmodel | authored in Blender on the FP arms (own work) | own | 🔜 chunk 3 |
| Weapon and impact SFX | audio | Kenney audio packs / freesound items marked CC0 | CC0 | 🔜 chunk 8 |

Pipeline:
- `python3 -I scripts/fetch_assets.py [--models|--gear]` downloads from the source APIs into `/tmp`.
- Blender prep goes in `blender/*.py`.
- `scripts/optimize_*.mjs` produces Draco or meshopt GLBs with ≤1K WebP colour textures and 4:4:4 JPG packed maps.
- The manifests (`src/world/*_manifest.json`) record bounds, triangle counts and clip names.

---

## 4. Budgets

| Metric | Budget | Now (v3 end) | How it is checked |
|---|---|---|---|
| Draw calls | < 400 (target < 250 on High) | ~150–200 | `__qa.state().calls` in the shot script |
| Triangles on screen | < 2 M | ~0.9 M map + ~40 K characters | `renderer.info.render.triangles` |
| Hero textures | 2K (ground and asphalt) | 2K | manifest |
| Prop, weapon and character textures | 1K | 1K | optimiser |
| Download (first load) | < 80 MB | ~34 MB | `du -sh dist` |
| Frame rate, mid GPU, High | 60 fps | n/a (headless runs SwiftShader) | manual + `?bench=1` (chunk 2) |
| Frame rate, integrated GPU, Low | 30+ fps | n/a | manual (chunk 7) |
| Characters | ≤ 8 K tris each, 1 skinned mesh | 7.7 K | gear manifest |
| Viewmodel | ≤ 15 K tris | 6–9 K | gear manifest |

**Quality presets** (chunk 2). A 3 s startup benchmark picks the preset, and the adaptive step-down stays.

| Preset | Pixel ratio | Shadow map | N8AO | Bloom | AA |
|---|---|---|---|---|---|
| Low | 0.75–1 | 1024 PCF | off | off | FXAA |
| Medium | 1 | 2048 PCFSoft | half-res | on | SMAA |
| High | ≤ 1.5 | 2048 PCFSoft | on | on | SMAA |
| Ultra | ≤ 2 | 4096 PCFSoft | full-res | on | SMAA |

---

## 5. Chunk order (one chunk per session, one commit each, 3 QA angles each)

1. **Hero gear: real weapons and characters.** *(this session)*
   - Load `gear/*.glb`.
   - The viewmodel becomes the real Poly Haven service pistol (PX-9, slot 1) and bolt-action rifle (LONGSHOT, slot 2). Procedural guns and capsule hands are removed.
   - Bots and remote players become the CC0 Quaternius SWAT with `AnimationMixer`: idle, walk, run, strafe, back, shoot and death are picked from velocity and state. Team tint goes on cloned materials, with fabric/leather PBR detail.
   - Add the `scripts/shot4.mjs` 3-angle QA and the `CREDITS.md` rows.
   - No new npm dependencies.
2. **Render foundation.**
   - Swap the `EffectComposer` for `postprocessing` (`EffectComposer`, `N8AOPostPass`, Bloom, SMAA) and switch shadows to PCFSoft with a texel-snapped follow camera.
   - Add the Low/Medium/High/Ultra presets, the startup auto-benchmark and an on-screen budget readout (calls, tris, fps).
3. **Primary weapons and arms.**
   - Add a CC0 or model-gen AR and SMG plus first-person gloved arms.
   - Animate draw, reload, ADS and inspect. Attach the weapon to the bot's right hand.
4. **Rapier.**
   - Use `@dimforge/rapier3d-compat`: a kinematic character controller for the player and bots, raycasts for hit-scan, static colliders built from the map's footprints, and rigid bodies for destructibles. The deterministic map build stays.
5. **Vehicles.**
   - A CC0 truck, trailer and forklift replace the procedural trailer, each with box colliders. The crane gets a detail pass.
6. **Dockyard art pass vs reference.**
   - Container-top routes with stairs and ladders, a warehouse catwalk, ambientCG decals, skyline LOD, and a lighting tune against the BF3/CS2 reference boards.
7. **Performance and download.**
   - KTX2/Basis textures where the encoder is CC0-clean, a draw-call audit, confirmation of 30 fps on integrated Low, and a check that the build stays under 80 MB.
8. **Multiplayer and bots polish.**
   - Sync animation state in a versioned `state` message, add bot cover selection, and add CC0 SFX.
9. **Larkspur v4**, only if Dockyard holds the bar.

## 6. Definition of done (per chunk)
- `npm run build` passes, and the headless run shows 0 console errors.
- `node scripts/shot4.mjs c<N>` writes A/B/C to `docs/`. Each angle is compared against `docs/REFERENCE.md`, and every MUST gap visible in the shot is either fixed or listed in the commit message as carried over.
- Draw calls and triangles stay within budget, as reported by the shot script.
- Every new asset has a `CREDITS.md` row.
