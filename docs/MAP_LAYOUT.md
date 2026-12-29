# STRIKE PROTOCOL — Dockyard TDM layout (v5)

Original layout inspired by BGMI/FF/COD TDM principles (Warehouse/Hangar/Shipment/Nuketown/Bermuda training): symmetrical, central contested structure, two side lanes, protected spawns. No copyrighted map copied.

## Plan (92 × 68 m, mirror symmetry about x = 0; west = blue, east = red)
```
        N lane: container yard (stacks, tunnel containers, ramps to tops)
  [BLUE BASE]  plaza cover  [ CENTRAL WAREHOUSE 28×20×6.2 ]  plaza cover  [RED BASE]
        S lane: watchtower pair, sandbags, timber house, low walls
```
- Spawn bases: block house each end, 3 exits (centre + N/S side doors), blast wall in front of centre door = no sightline into spawn, team stripe/banners, supply dressing. Spawn protection unchanged.
- Centre warehouse: 4 doors (E/W/N/S), interior containers + racking + crates/barrels, 2 gantries (y 3.0) with stairs, roof via 4 outside stair flights, 6×6 skylight opening, parapet half-cover, AC/hatch roof furniture. Highest value, exposed from all sides.
- North lane: container stacks 1–2 high, open tunnel containers, crate steps to tops — long lane broken by offset full cover (AWM lane with counters).
- South lane: watchtower pair (sandbag parapet, exposed perch), sandbag nests, timber house, jersey barriers — close/mid flank.
- Cover: half cover 1.1 m (low walls, sandbags, jersey), full cover 2.2 m+ (blast walls, containers), spacing ≤12 m on open plaza. Cross-connectors at warehouse N/S doors + lane gaps. No dead ends.
- Timing: identical mirrored routes both teams; centre clash symmetric.
- Bots: nav routes verified headless — reachability 4539/4539 free cells, 6/6 routes ok incl. roof (y 6.2) and tower (y 4.8). Minimap shapes generated from same layout data.

## Phone optimisation
- Touch: floating left joystick (sprint at rim), right drag look, FIRE hold, ADS tap-toggle/hold, JUMP/CROUCH/RLD, weapon bar 1–6 + cycle, pause. Multi-touch by touch-id; safe-area insets; HUD scaled in vmin.
- Quality tiers Low/Med/High auto by FPS + deviceMemory/cores; adaptive DPR (phone Med 1.25 verified headless, Low lower, desktop cap 2), shadows/post scaled, half-res textures on low-end, settings override + sensitivity + touch size/opacity.
- PWA: manifest (fullscreen, landscape, icons), versioned service worker, fullscreen/landscape prompt.
- Budget: dist 54 MB total (existing assets), no new heavy downloads this chunk. Target 60 fps mid phone / 30 fps low-end — real-phone FPS untested.
