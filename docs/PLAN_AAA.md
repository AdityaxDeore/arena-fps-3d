# PLAN_AAA — Strike Protocol:  (28 Dec 2026)

## Status after chunk 2 (28 Dec 2026): code-only; NOT visually verified
This session could run file edits, `git status` and `npx tsc --noEmit` only. `curl`, `node`, `blender`, `npm run build` and `npm run deploy` all stopped at an approval prompt that was not granted, and nothing was routed around it. So: **typecheck passes, but no production build, no screenshots, no push, no deploy.**

| Item | State |
|---|---|
| In-game title → STRIKE PROTOCOL; "NEON SIEGE" removed from the menu `<h1>` | DONE (index.html) |
| New CC0 assets (desert HDRI, sand PBR, Quaternius guns) | NOT DONE: no network. Nothing added, CREDITS.md unchanged. Poly Haven / ambientCG / Quaternius were not contacted, so no licence was re-checked this session |
| Desert look | PARTIAL, tint only: warm fog (lerped to sand 0xdcc7a2), amber sun, warm hemisphere ground colour, worn-concrete yard slab tinted sand. Still the partly-cloudy Kloofendal HDRI. Not a desert HDRI, not sand PBR |
| Map layout (3 lanes, 1.1/2.2 m cover audit, catwalk, flank connectors) | NOT DONE: needs screenshots to iterate safely. Dockyard v3 layout unchanged |
| Weapon slots 1–6 with distinct stats (M4, AWM, P90, M249, flamethrower, PX-9) | STATS + BEHAVIOUR DONE, MODELS NOT: dmg / RPM / mag / reload / spread / ADS zoom / recoil / move speed / sound per weapon, per-weapon ammo kept across switches. Only the sniper and pistol meshes (+ arms) exist, so M4, M249, flamethrower reuse the sniper mesh and P90 reuses the pistol mesh as stand-ins. **Silhouettes are not distinct yet** |
| M4 / P90 / M249 / flamethrower models | NOT DONE: needs Blender (blocked) and the arms source rig (not in the repo; `prep_arms.py` needs `ARMS.blend`) |
| Flamethrower | DONE in code, unverified in a browser: pooled cone particles (`src/world/flame.ts`, 1 draw call), cone hit test against enemies (walls stop it), burn damage-over-time (~14 hp/s for 2.5 s after contact), fuel = ammo, refuel on reload, remote players see the jet via `shoot` messages with `fl:true` |
| Team deathmatch | DONE in code, unverified in a browser: teams A (blue) / B (red), solo 3v3 (you + 2 bots vs 3 bots), team score to 30 then reset, respawn on own side with 2 s protection, no friendly fire, team-coloured killfeed, HUD team score, Tab scoreboard by team, bots target the nearest enemy of either kind (bot-vs-bot fights), enemy name tags no longer show through walls. Multiplayer team = host A, guests split by id parity, `state` carries `team` |
| Minimap | DONE in code: team colours, spawn zones, heading tick, enemies only while in your line of sight |
| postprocessing (N8AO/SMAA, 4 presets), Rapier | NOT STARTED: still three's EffectComposer and AABB physics (PLAN_V4 gaps 3, 4). Budgets (<400 draw calls, Low 30+ fps) not measured this session |
| Screenshot gate vs reference | NOT RUN (no node/Chromium launch). Latest shots remain `docs/v4-c1b-*` |
| `npm run build`, commit, push, deploy | build NOT RUN (`tsc --noEmit` only); see the end of this file for the commit/deploy state |

### What the next session needs first
1. Approve `curl` (Poly Haven desert HDRI + sand, ambientCG Ground080/Concrete034, Quaternius guns), `blender`, `node`, `npm run build/deploy`.
2. Find or re-download the OpenGameArt "fps arms" rig (`ARMS.blend`) so each new gun gets a baked arms pose.
3. Run `node scripts/shot4.mjs c2` and fix MUST items before touching the layout.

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

## Commit / deploy state (28 Dec 2026)
`git add` was also stopped at an approval prompt, so **nothing is committed, pushed or deployed**. All of this chunk's work, plus the earlier v4 files, is still uncommitted in the working tree. `.claude/` and `scripts/tmp/` should stay out of the commit. The live site is whatever was last deployed, not this code.
