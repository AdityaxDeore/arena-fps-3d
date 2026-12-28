# PLAN_AAA — Strike Protocol: Neon Siege (28 Dec 2026)

## Status of this chunk: rebrand only; the rest is blocked or out of scope
| Item | State |
|---|---|
| In-game title → STRIKE PROTOCOL: NEON SIEGE (menu + tab title; repo stays `arena-fps-3d`) | DONE |
| New CC0 assets (desert HDRI, sand PBR, gun models) | BLOCKED: network calls (Poly Haven / ambientCG) needed approval and were not granted in this session, so no licence check was possible. Nothing added |
| Desert hero map | NOT STARTED: needs a desert HDRI and sand/rust PBR first |
| M4 / AWM / P90 / M249 / flamethrower | NOT STARTED: repo has 2 CC0 guns (pistol, sniper), each with a Blender-prepped arms rig. Each new gun needs a model and an arms rig |
| Team deathmatch | NOT STARTED: current mode is free-for-all (scoreboard in `src/main.ts`, no teams on player or bots) |
| postprocessing (N8AO/SMAA, 4 presets), Rapier | NOT STARTED: still three's EffectComposer and AABB physics (PLAN_V4 gaps 3, 4) |
| Screenshot gate vs reference | NOT RUN for a desert map (none exists). v4 shots are still the latest |

## Proposed split (one chunk each, per CLAUDE.md)
1. **Desert look**: Poly Haven desert HDRI (2K), ambientCG sand/dry-ground + rust PBR, warm fog, matched sun. Re-skin the existing Dockyard first.
2. **Map layout**: 3 lanes, mid contested, cover 1.1 m crouch / 2.2 m full, spacing 8–15 m, catwalk + container-top verticality, one long sightline in mid only, safe spawns.
3. **Weapons**: source CC0 rifle/SMG/LMG models (Quaternius, Kenney, Poly Pizza; check each licence), build arms rigs with `blender/prep_arms.py`, stats table, slots 1–5.
4. **Flamethrower**: cone particles + damage-over-time on the existing particle system.
5. **TDM + HUD**: team assignment, team score, respawn, killfeed colours, scoreboard by team.
6. **Render stack**: `postprocessing` (N8AO/bloom/SMAA), Low/Med/High/Ultra auto-benchmark.

## Layout sketch for chunk 2 (top-down)
```
 N  spawn B (safe, behind full cover)
    | west lane: close, 8–12 m cover | MID: one 60 m line broken by crane + truck | east lane: catwalk @3.6 m |
 S  spawn A
```
Each lane has 2 flank connectors to mid.

## MUST / SHOULD versus docs/REFERENCE.md
- MUST: desert palette (sand, concrete, rusted metal), 5 weapons with distinct silhouettes, TDM, postprocessing presets.
- SHOULD: decals/wear on sand, flamethrower VFX, team-coloured minimap.
