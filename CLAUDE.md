# Arena FPS — rules every session
Stack: Vite+TypeScript+Three.js latest, Rapier, postprocessing, PeerJS multiplayer+bots.
Scale 1 unit=1m. PBR only. Poly Haven HDRI + matched sun, ACES, PCFSoft shadows, N8AO/bloom/SMAA.
Budgets: <400 draw calls, <2M tris on screen, hero tex 2K props 1K, download <80MB, 60fps mid GPU, 30+ integrated Low. Quality presets Low/Med/High/Ultra auto-benchmark.
Never procedural hero objects (weapon, character, vehicle). Real CC0/model-gen assets only, licence in CREDITS.md.
Never call done without headless screenshot at gameplay camera vs docs/REFERENCE.md, MUST list fixed.
One chunk per session. Commit each chunk. Screenshot same 3 angles every chunk.
Skills: read ONE lead skill per stage from ../games-v2/skills/ (threejs-game-skills director/graphics, godogen engine-guide/asset-gen).
