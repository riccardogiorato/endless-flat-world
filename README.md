# endless-flat-world
An open-source engine for seamless infinite procedural worlds in the browser

Built with [Babylon.js](https://www.babylonjs.com/) and strict TypeScript.
V0 is a first-person flat-world walker; V1 adds endless deterministic
streaming; V2 adds continuous deterministic terrain height. Same seed +
generation version + coordinates ⇒ exactly the same world on every client.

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
| `/` | V2 endless deterministic height-field world |
| `/lab/` | Index of isolated verification labs |
| `/lab/player` | V0 movement/jumping/gravity/ground-collision lab (single flat ground) |
| `/lab/chunks` | V1/V2 terrain and chunk debug view: borders, coordinates, counts, hashes |
| `/lab/sky` | Isolated deterministic sky recipe lab |

World configuration via URL params: `?seed=1337&gen=3&loadRadius=4&retentionRadius=6`
(safe integers only; radii clamped to ≤ 32 and retention is normalized to at
least the load radius). Generations 1 and 2 remain available as flat worlds;
unknown generation versions fall back to the current version.

## Scripts

```sh
bun run dev          # dev server (main world + isolated /lab/ pages)
bun run build        # typecheck + production build
bun run test         # unit tests (vitest): hashing, coordinates, generation, planner
bun run test:e2e     # browser behavior/render tests across V0 + V1 + V2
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
              (pure load/unload diffing), terrainHeight (canonical V2
              surface query), ChunkStreamer + ChunkMeshFactory
  app/        composition roots: flatWorldApp (V0), chunkWorldApp (V1/V2)
tests/
  unit/       Vitest tests — determinism is pinned with hash anchors
  e2e/        Playwright tests driven through window.__EFW__
```

### The determinism contract

`generateChunk(...)` and `terrainHeight(...)` are pure: integer-addressed
hashing, no `Math.random`, no `Date`, and no dependence on call order,
loading order, frame rate, or travel direction. Chunk coordinates are exact
safe integers; `CHUNK_SIZE` is 64 and part of the versioned contract.

Generation 3 samples broad four-chunk landforms plus one-chunk hills into a
two-unit grid. The canonical height query uses the same triangle interpolation
as the rendered mesh, and adjacent chunks query identical border heights and
normals. Generations 1 and 2 stay exactly flat for old shared URLs.

### Coordinate precision (render-origin model)

The canonical position is `{ chunkX, chunkZ, localX, localY, localZ }`
with locals in `[0, 64)`. The player simulates in local space of the
current chunk; on every boundary crossing the origin rebases by an exact
multiple of 64 (a power of two — zero float drift), so rendered coordinates
stay tiny throughout the supported safe-integer chunk range. Centers too
close to the numeric boundary to fit the configured load radius are rejected
before world state changes.

### Streaming

Chunks load in a Chebyshev square of `loadRadius` (default 4 ⇒ exactly 81)
around the player and unload beyond `retentionRadius` (default 6 — the
hysteresis band prevents thrash while walking; teleports force-clear to
exactly 81). Unloaded chunks dispose their mesh, material, and edges
resources; loaded count is provably bounded.

## Testing

Browser tests drive the dev-only `window.__EFW__` interface (scene/physics
readiness, position, velocity, grounded, chunk ids/hashes, teleport, reset,
lifecycle/resource counts, canonical terrain height, captured runtime errors).
Screenshot probes verify that V2 is visibly non-flat and that a fixed
four-chunk intersection has no framebuffer gap. Tests also walk, jump,
teleport, unload/reload, and regenerate height samples while asserting zero
captured runtime errors.

## How was it built?

The versions are built and reviewed incrementally with coding agents. V2 was
routed through TogetherLink with its default Kimi K3 model, then verified with
unit, browser behavior, and actual-framebuffer tests.

## Versions

Agent "V0: player controller subsystem" finished · 21m 8s
