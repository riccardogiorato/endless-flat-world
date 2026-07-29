# endless-flat-world
An open-source engine for seamless infinite procedural worlds in the browser

Built with [Babylon.js](https://www.babylonjs.com/) and strict TypeScript.
V0 is a first-person flat-world walker; V1 is an endless deterministic
flat chunk world. Same seed + generation version + coordinates ⇒ exactly
the same environment on every client.

## Quick start

```sh
bun install
bunx playwright install chromium   # for browser tests
bun run dev                        # http://localhost:5173
```

Controls: **WASD** move · **Shift** run · **Space** jump · **click** for mouse look (pointer lock).

## Pages

| URL | What |
| --- | --- |
| `/` | V1 endless deterministic chunk world |
| `/lab/player` | V0 movement/jumping/gravity/ground-collision lab (single flat ground) |
| `/lab/chunks` | V1 chunk debug view: coordinates, borders, loaded count, radii, hashes, seed/gen |

World configuration via URL params: `?seed=1337&gen=1&loadRadius=4&retentionRadius=6`
(safe integers only; radii clamped to ≤ 32).

## Scripts

```sh
bun run dev          # dev server (MPA: /, /lab/player, /lab/chunks)
bun run build        # typecheck + production build
bun run test         # unit tests (vitest): hashing, coordinates, generation, planner
bun run test:e2e     # browser tests (playwright): 22 tests across V0 + V1
bun run typecheck    # strict tsc
```

## Architecture

```
src/
  core/       engine, environment (light/sky/fog), diagnostics overlay,
              testInterface (window.__EFW__), GroundHeightProvider seam
  player/     PlayerController (kinematic: walk/run/jump/gravity,
              frame-rate independent), FirstPersonCameraRig (pointer lock)
  ground/     FlatGround — V0 single ground, implements GroundHeightProvider
  world/      coordinates (canonical WorldPosition), hash (MurmurHash3-style,
              integer-only), generateChunk (pure contract), ChunkPlanner
              (pure load/unload diffing), ChunkStreamer + ChunkMeshFactory
  app/        composition roots: flatWorldApp (V0), chunkWorldApp (V1)
tests/
  unit/       56 vitest tests — determinism is pinned with hash anchors
  e2e/        22 Playwright tests driven through window.__EFW__
```

### The determinism contract

`generateChunk(worldSeed, generationVersion, chunkX, chunkZ)` is pure:
integer-only hashing, no `Math.random`, no `Date`, no dependence on call
order, loading order, frame rate, or travel direction. Chunk coordinates
are exact safe integers; `CHUNK_SIZE` is 64 and part of the contract
(bump `GENERATION_VERSION` to change any output).

### Coordinate precision (render-origin model)

The canonical position is `{ chunkX, chunkZ, localX, localY, localZ }`
with locals in `[0, 64)`. The player simulates in local space of the
current chunk; on every boundary crossing the origin rebases by an exact
multiple of 64 (a power of two — zero float drift), so rendered
coordinates stay tiny no matter how far you travel.

### Streaming

Chunks load in a Chebyshev square of `loadRadius` (default 4 ⇒ exactly 81)
around the player and unload beyond `retentionRadius` (default 6 — the
hysteresis band prevents thrash while walking; teleports force-clear to
exactly 81). Unloaded chunks dispose their mesh, material, and edges
resources; loaded count is provably bounded.

## Testing

Browser tests drive the dev-only `window.__EFW__` interface (scene/physics
readiness, position, velocity, grounded, chunk ids/hashes, teleport,
reset, resource counts, captured runtime errors) — no screenshot
assertions. Every test also asserts zero captured runtime errors.

## How was it built?

Single prompt running inside TogetherLink Claude with Kimi K3 model.

Using "prompt.md" content only.

## Versions

Agent "V0: player controller subsystem" finished · 21m 8s
