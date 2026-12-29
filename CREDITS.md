# Credits

Every third-party asset in this repo is **CC0 1.0 (public domain)**. Nothing here uses a non-CC0 licence, logo or trademark. Container lettering is generic words (CARGO, SEA FREIGHT…) and invented serials.

Assets are fetched and processed reproducibly by `python3 -I scripts/fetch_assets.py`. It downloads from the Poly Haven and ambientCG APIs and resizes/compresses into `public/assets/`. Licence pages were checked on 2026-12-28:
- Poly Haven: https://polyhaven.com/license ("All assets … are licensed as CC0")
- ambientCG: https://docs.ambientcg.com/license/ ("All ambientCG assets are provided under the Creative Commons CC0 1.0 Universal License")

## Textures and HDRI (`public/assets/`)
Files: `tex/<key>_diff.webp` (diffuse), `tex/<key>_nor.jpg` (OpenGL normal), `tex/<key>_arm.jpg` (R = AO, G = roughness, B = metalness). Each is resized to 1K, or 2K for ground and asphalt diffuse/normal. Modifications are resizing, recompression, ARM channel packing for ambientCG, and greyscaling of tintable diffuses.

| File | Asset | Source | Author(s) | Licence | URL | Used for |
|---|---|---|---|---|---|---|
| `ground_diff/nor/arm` | dense_sand | Poly Haven | Dimitrios Savva | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/dense_sand | desert ground (1K) |
| `asphalt_diff/nor/arm` | asphalt_02 | Poly Haven | Rob Tuytel | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/asphalt_02 | truck lane |
| `paint_diff/nor/arm` | green_metal_rust | Poly Haven | Rob Tuytel | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/green_metal_rust | painted steel: containers, tanks, crane, pipes (diffuse greyscaled for tinting) |
| `rust_diff/nor/arm` | rusty_metal_02 | Poly Haven | Rob Tuytel | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/rusty_metal_02 | rusted oil drums |
| `cladding_diff/nor/arm` | corrugated_iron_02 | Poly Haven | Jenelle van Heerden, Sergej Majboroda | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/corrugated_iron_02 | warehouse cladding + roof |
| `plate_diff/nor/arm` | metal_plate | Poly Haven | Rob Tuytel | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/metal_plate | diamond-plate decks / walkways |
| `wallPanel_diff/nor/arm` | concrete_wall_004 | Poly Haven | Dario Barresi, Charlotte Baglioni | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/concrete_wall_004 | perimeter precast wall |
| `concrete_diff/nor/arm` | brushed_concrete | Poly Haven | Dario Barresi, Dimitrios Savva | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/brushed_concrete | jersey barriers, bund walls, plinths (diffuse greyscaled for tinting) |
| `wood_diff/nor/arm` | plywood | Poly Haven | Rob Tuytel | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/plywood | crates, pallets |
| `metal_diff/nor/arm` | Metal032 | ambientCG | ambientCG (Lennart Demes) | [CC0 1.0](https://docs.ambientcg.com/license/) | https://ambientcg.com/view?id=Metal032 | galvanised poles, rails, ladders (diffuse greyscaled for tinting) |
| `hdri/goegap_road_2k.hdr` | goegap_road | Poly Haven | Greg Zaal (backplates: James Ray Cock) | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/goegap_road | sky background + image-based lighting |

| `gunmetal_diff/nor/arm` | Metal038 | ambientCG | ambientCG (Lennart Demes) | [CC0 1.0](https://docs.ambientcg.com/license/) | https://ambientcg.com/view?id=Metal038 | reserved for weapon steel (PLAN_V4 chunk 3) |
| `polymer_diff/nor/arm` | Plastic012B | ambientCG | ambientCG (Lennart Demes) | [CC0 1.0](https://docs.ambientcg.com/license/) | https://ambientcg.com/view?id=Plastic012B | reserved for weapon polymer (PLAN_V4 chunk 3) (diffuse greyscaled for tinting) |
| `leather_diff/nor/arm` | Leather026 | ambientCG | ambientCG (Lennart Demes) | [CC0 1.0](https://docs.ambientcg.com/license/) | https://ambientcg.com/view?id=Leather026 | reserved for gloves/boots (PLAN_V4 chunk 3) (diffuse greyscaled for tinting) |
| `fabric_diff/nor/arm` | Fabric061 | ambientCG | ambientCG (Lennart Demes) | [CC0 1.0](https://docs.ambientcg.com/license/) | https://ambientcg.com/view?id=Fabric061 | soldier uniform weave (normal + roughness detail) (diffuse greyscaled for tinting) |

## Weapons and characters (`public/assets/gear/`)
Processed by `scripts/optimize_gear.mjs`: one variant per multi-state asset, simplified (sniper ≈ 9 K tris, pistol ≈ 6 K), textures ≤ 1K WebP/JPG, Draco. The soldier was joined into one skinned mesh and re-UV'd to metres by `blender/prep_character.py`, with 9 of the pack's clips kept.

| File | Asset | Source | Author(s) | Licence | URL | Used for |
|---|---|---|---|---|---|---|
| `gear/sniper.glb` | bolt_action_rifle_7_62 | Poly Haven | see asset page | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/bolt_action_rifle_7_62 | LONGSHOT viewmodel |
| `gear/pistol.glb` | service_pistol | Poly Haven | see asset page | [CC0 1.0](https://polyhaven.com/license) | https://polyhaven.com/a/service_pistol | PX-9 viewmodel |
| `gear/soldier.glb` | SWAT (animated) | Quaternius, via the Poly Pizza mirror | Quaternius | [CC0 1.0](https://quaternius.com/) | Poly Pizza model page: **TODO, the exact URL was not recorded when this was downloaded** | bots + remote players |

## Original work (not third-party)
- `public/models/*.glb`, `blender/*`: made by the project author in Blender (v1/v2). The v3 build doesn't load them yet.
- Procedural code-generated textures (`src/world/textures.ts`: stencil atlas, hazard hatch, paint-wear alpha) and the synthesized audio.
| `gear/ak47/aug/deagle/dragunov/kar98/launcher/m416/mg3/mp5/s686/aa12/scar/uzi/vector.glb` | Ultimate Gun Pack base meshes + Blender signature modifications (blender/prep_arsenal.py) | Quaternius | [CC0 1.0](https://quaternius.com/) | https://quaternius.com/ | AKM/AUG/Desert Eagle/SKS/Kar98/launcher/M416/MG3/MP5K/S686/S12K/SCAR/Uzi/Vector viewmodels, lazy-loaded |

## v7 asset pass (all Poly Haven, CC0 1.0, https://polyhaven.com/license)
Fetched by `python3 -I scripts/fetch_assets.py --v7`; diffuse+normal+ARM (AO/rough/metal), resized/recompressed.
| File | Asset | URL | Used for |
|---|---|---|---|
| cladding | corrugated_iron_03 | https://polyhaven.com/a/corrugated_iron_03 | warehouse wall cladding, fine ribs (2K) |
| roofing | corrugated_iron | https://polyhaven.com/a/corrugated_iron | warehouse roof sheeting + parapet cap (2K) |
| slab | concrete_slab_wall_02 | https://polyhaven.com/a/concrete_slab_wall_02 | formwork concrete low/blast walls, jersey, plinth (2K, greyscaled tint) |
| plaster | concrete_wall_007 | https://polyhaven.com/a/concrete_wall_007 | spawn house + warehouse interior walls |
| floorIn | concrete_floor_02 | https://polyhaven.com/a/concrete_floor_02 | warehouse interior floor |
| wood | brown_planks_09 | https://polyhaven.com/a/brown_planks_09 | crate boards, pallets, board ramps |
| hessian | hessian_380 | https://polyhaven.com/a/hessian_380 | sandbag fabric |
Megascans skipped: not CC0, no verified free licence for this use. Quaternius guns/soldier CC0 as above.
