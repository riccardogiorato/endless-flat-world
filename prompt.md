Here is a tighter version that covers only **V0 and V1**, while preserving determinism, coordinate precision, browser verification, and aggressive sub-agent usage.

I want you to build an open-source browser-native project called **`endless-flat-world`**.

Build it with Babylon.js and strict TypeScript.

The project should begin as a simple third-person exploration experience and gradually become an endless deterministic procedural world.

Build only V0 and V1. Do not add terrain height, biomes, vegetation, water, weather, animals, multiplayer, combat, inventory, or unrelated features.

Use production-quality code and best practices, but do not overengineer future systems.

## Core rules

The world must eventually allow different clients using the same seed, generation version, and coordinates to generate exactly the same environment.

Use:

- JavaScript `number` values for CPU simulation
- Exact safe-integer chunk coordinates
- A fixed chunk size of 64 world units
- Local coordinates inside each chunk
- Camera-relative or origin-relative rendering when required
- Stable seeded hashing
- No `Math.random()` for world generation
- No dependence on chunk loading order, frame rate, or player travel direction

Canonical world position should use this model once chunks are introduced:

```ts
type WorldPosition = {
  chunkX: number;
  chunkZ: number;
  localX: number;
  localY: number;
  localZ: number;
};
```

`chunkX` and `chunkZ` must always remain safe integers.

Never generate or store the entire world.

## V0 — Flat world and player movement

Build:

- A large flat ground
- A visible simple humanoid character
- Third-person mouse-controlled camera
- Walking
- Running
- Jumping
- Gravity
- Reliable ground detection
- Smooth acceleration and deceleration
- Frame-rate-independent movement
- Basic lighting and sky
- Player reset
- FPS, position, velocity, and grounded-state diagnostics

Keep the player controller separate from the ground implementation so V1 can replace the ground without rewriting movement.

Use a placeholder humanoid or a clearly permissive asset. Do not spend significant time on character art.

### V0 verification

Verify in a real browser that:

- The application loads successfully.
- The scene and physics report ready.
- The player settles onto the floor under gravity.
- Holding forward for three seconds moves the player.
- The player does not fall through the floor.
- Jumping raises the player and returns them to the floor.
- Moving continuously for at least thirty seconds remains stable.
- Reset restores a valid player position.
- Position and velocity never contain `NaN` or infinity.
- There are no console errors or unhandled promise rejections.

Create a small `/lab/player` browser page for testing movement, jumping, gravity, and ground collision in isolation.

Do not begin V1 until V0 passes its tests and review.

## V1 — Endless deterministic flat chunks

Replace the single ground with streamed square chunks.

Add:

- Configurable world seed
- Explicit generation version
- Stable positive and negative chunk coordinates
- A pure deterministic chunk generator
- Chunk loading around the player
- Chunk unloading outside the retention radius
- Bounded loaded chunk count
- Deterministic chunk hashes or debug values
- Optional debug tint per chunk
- Chunk-border debug view
- Current world and chunk coordinate display
- Teleportation to arbitrary chunk coordinates
- Correct disposal of unloaded Babylon.js resources
- Unit tests for deterministic generation and coordinate conversion

The terrain must remain completely flat.

Use a deterministic contract similar to:

```ts
generateChunk(
  worldSeed,
  generationVersion,
  chunkX,
  chunkZ
);
```

The same inputs must always produce the same output, regardless of loading order or previous generation calls.

### V1 verification

Verify in a real browser that:

- The player can move indefinitely without reaching an edge.
- The player can cross at least ten chunk boundaries without holes.
- Gravity and player movement remain stable while chunks stream.
- Only nearby chunks remain loaded.
- Loaded chunk count stays within the configured limit.
- Distant chunks unload.
- Returning to a previous location recreates the same chunk hash.
- Refreshing with the same seed recreates the same chunk hashes.
- Loading chunks in different orders produces identical outputs.
- Negative chunk coordinates work.
- Teleporting far away loads the correct nearby chunks.
- Unloaded meshes, materials, observers, and related resources are disposed.
- No coordinates contain `NaN` or infinity.
- There are no console errors or unhandled promise rejections.

Create a `/lab/chunks` browser page showing:

- Chunk coordinates
- Chunk borders
- Loaded chunk count
- Load and retention radii
- Generation hashes
- Current seed and generation version

## Test interface

Expose a development-only browser test interface with methods or values for:

- Scene readiness
- Physics readiness
- Player position
- Player velocity
- Grounded state
- Loaded chunk count
- Loaded chunk identities
- Chunk generation hashes
- Player reset
- Teleportation
- Runtime errors

Use this interface for browser end-to-end tests instead of relying only on screenshots.

## Sub-agent workflow

Fan out sub-agents aggressively, but give each one a narrow and non-conflicting responsibility.

For V0, use focused sub-agents for areas such as:

- Player movement and jumping
- Third-person camera
- Physics and ground collision
- Browser test automation
- Architecture and resource cleanup

For V1, use focused sub-agents for areas such as:

- World coordinates
- Deterministic hashing
- Chunk generation
- Chunk streaming and disposal
- Browser stress testing
- Determinism tests

Keep one lead agent responsible for integration and architectural consistency.

Use `/goal` for every substantial subsystem, with measurable acceptance criteria.

After each subsystem is implemented, assign a separate review sub-agent.

The reviewer must inspect:

- Correctness
- Runtime behavior
- Determinism
- Physics stability
- Resource cleanup
- TypeScript quality
- Browser errors
- Acceptance criteria

The reviewer may reject the implementation and require fixes.

Iterate until concrete review findings are resolved.

Do not create endless subjective review loops or add features outside V0 and V1.

## Execution

1. Inspect the repository.
2. Run the existing project.
3. Implement and verify V0.
4. Review V0 with separate sub-agents.
5. Fix all concrete V0 findings.
6. Implement and verify V1.
7. Review V1 with separate sub-agents.
8. Fix all concrete V1 findings.
9. Run unit tests and full browser end-to-end tests.
10. Report what passed, what failed, and any known limitations.

Do not stop after planning or scaffolding.

Do not implement anything beyond V0 and V1.


## Extra prompts

It looks bad it needs to be FPV first person view no third person!

Commit all changes when done with v0 and push then proceed with v1