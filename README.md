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

## Netcode
- **Topology:** host relay over PeerJS/WebRTC. Guests connect only to the host; the host forwards each guest message (state, shoot, hit, death, hello, bye) to the other guests. Host runs the bots and broadcasts them; guests can hit bots — the hit goes to the host, who owns bot hp and applies it.
- **Rates:** state 20 Hz (50 ms) with `seq` + sender `ts`; host bots at 20 Hz in one `bots` message; ping every 1 s per connection.
- **Interpolation:** every remote player and guest-side bot has a snapshot buffer. Rendering uses `now - 100 ms`, lerping position and shortest-arc yaw between the bracketing snapshots. Past the newest snapshot it extrapolates with the last velocity for at most 150 ms, then holds. Snapshot time = sender `ts` + a per-sender clock offset (min of recv-ts over 64 msgs), so jitter does not distort timing. A jump over 8 m (respawn) resets the buffer instead of sliding. Out-of-order/duplicate messages (`seq <=` last) are dropped. hp/k/d/team apply immediately.
- **Hit registration / lag compensation:** the shooter is authoritative. Hit tests run against the position buffer sampled at `now - 100 ms`, which is exactly what is drawn. Buffer times are arrival-aligned (they already include the one-way latency, about ping/2), so this equals the usual "rewind to now - interp - ping/2" and the crosshair test matches what the shooter saw. The buffer keeps 500 ms of history. The victim validates: damage must be 0 < dmg <= 120, the shooter must be alive and an enemy (no friendly fire). Deaths are deduplicated per victim (1.5 s window) so a kill cannot score twice.
- **Ping:** `{t:'ping',id,ts}` carries the sender's `performance.now()`; the receiver replies `{t:'pong',id,ts}` with the same `ts`; RTT = `now - ts`. Smoothed with an EMA (alpha 0.25), jitter = EMA of `|rtt - previous rtt|`. Ping/pong are point-to-point and never relayed. Each client sends its measured RTT-to-host inside its state message, so the scoreboard shows every player's real value. HUD: green < 60 ms, amber < 120 ms, red >= 120 ms; `SOLO` offline, `HOST` for the host. A reading older than 4 s is shown as `—`, never a stale number.
- **Transport limit:** one PeerJS `DataConnection` (ordered, reliable). A lost packet stalls later ones (head-of-line blocking), seen as a brief freeze then catch-up on bad links. Interpolation hides small stalls; a second unreliable channel is not implemented.
- **NAT:** the app uses the public PeerJS broker and Google STUN only. There is no TURN server, so players behind strict or symmetric NAT (some mobile carriers, corporate networks) may fail to connect.
- **Test with two browsers:** `npm run dev`, open the page in two windows (or two devices on the same network), pick the same room code, host in one and join in the other. Add `?debug` for the fps line. Throttle one tab in DevTools (Network > custom latency) to watch ping change. `npm test` runs the protocol tests (`scripts/net-test*.mjs`); they exercise `src/net.ts` directly. Self-hosted broker: run `npx peer --port 9000` and open `?peerhost=<host>&peerport=9000` (add `&peersecure=1` for wss); `scripts/mp-test.mjs` automates a two-browser host+join+ping check against a local broker.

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
