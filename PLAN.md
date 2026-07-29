# Build `endless-flat-world` incrementally

I want you to build an open-source browser-native project called **`endless-flat-world`** using Babylon.js and TypeScript.

The long-term purpose is to explore how far modern AI coding agents can push procedural world generation, rendering, simulation, and interactive 3D environments.

However, do not attempt to build the final vision immediately.

The project must evolve through very small, playable, validated versions. Each version should add one clearly visible capability while preserving everything that already works.

The first version is only an endless flat world with a controllable humanoid player.

## Core philosophy

Build this project as a sequence of increasingly capable versions:

```text
Simple
→ stable
→ deterministic
→ streamed
→ visually richer
→ environmentally richer
→ alive
```

Do not implement ten shallow systems at once.

Do not scaffold future systems merely to make the repository look complete.

Do not claim that unfinished placeholder systems are implemented.

For every version:

1. Define one primary capability.
2. Define measurable acceptance criteria.
3. Implement it completely.
4. Run and test it.
5. Review the implementation.
6. Fix discovered problems.
7. Record performance and limitations.
8. Preserve all previous behaviour.
9. Stop before beginning the next version unless explicitly instructed to continue.

Only plan the current version and the next two or three likely versions in detail. Keep later ideas in a lightweight backlog rather than designing the entire future engine now.

---

# Permanent architectural invariants

Although features will be introduced gradually, the following properties must be designed correctly from the beginning.

## Deterministic world

The world must be generated from stable inputs:

```ts
generateWorldElement(
  worldSeed,
  generationVersion,
  worldCoordinate,
  systemIdentifier
);
```

Given the same:

- World seed
- Generation version
- Coordinates
- Generator configuration

the result must always be the same.

Generation must not depend on:

- Chunk loading order
- Player travel direction
- Frame rate
- Worker completion order
- Previous calls to a global random-number generator
- Whether neighbouring chunks are currently loaded

Use independently derived seeded random streams for each subsystem and coordinate region.

For example:

```ts
terrainSeed = hash(worldSeed, "terrain", chunkX, chunkZ);
rockSeed = hash(worldSeed, "rocks", chunkX, chunkZ);
treeSeed = hash(worldSeed, "trees", chunkX, chunkZ);
```

This must eventually allow two separate clients to independently generate the same world at the same coordinates.

## Infinite streamed world

Never generate the entire world.

Divide the world into addressable spatial chunks.

Only keep chunks needed around the player.

The chunk system must support:

- Positive and negative chunk coordinates
- Deterministic chunk identity
- Loading nearby chunks
- Unloading distant chunks
- Regenerating an unloaded chunk identically
- Cancelling obsolete chunk work
- A configurable loading radius
- A configurable unloading radius
- Resource disposal
- Bounded memory use

## Stable player position

The player's canonical position must exist independently of currently loaded meshes.

Do not treat Babylon.js mesh transforms as the only authoritative world position.

Maintain a logical world position such as:

```ts
type WorldPosition = {
  x: number;
  y: number;
  z: number;
};
```

or, when required for precision:

```ts
type WorldPosition = {
  cellX: number;
  cellZ: number;
  localX: number;
  localY: number;
  localZ: number;
};
```

The renderer may use camera-relative coordinates or a floating origin, but origin changes must never change the player's canonical location.

## Multiplayer-ready determinism

Do not implement networking in the early versions.

However, do not create an architecture that would prevent multiplayer later.

Assume that a future authoritative server will store and replicate:

```text
World seed
Generation version
Player world positions
Player rotations
Dynamic entities
Persistent modifications
```

Assume that clients will independently generate static terrain and environmental objects from the same seed and coordinates.

Static generated content and dynamic multiplayer state must remain conceptually separate.

## Versioned generation

World generation behaviour must have an explicit version:

```ts
const GENERATION_VERSION = 1;
```

Changing generation algorithms may otherwise silently change existing worlds.

The world identity should conceptually be:

```text
world seed + generation version
```

## One capability per version

Each version should introduce one main visible improvement.

Small supporting changes are allowed when required, but avoid bundling unrelated systems.

For example, do not introduce terrain elevation, forests, water, clouds, animals, weather, and multiplayer in one version.

---

# Initial version sequence

This sequence is a starting direction, not a complete permanent roadmap.

Later versions should be selected based on what the current engine needs and what experiments are most valuable.

## V0 — Flat world and humanoid movement

Build the smallest playable world.

Requirements:

- Babylon.js
- TypeScript with strict mode
- Browser-native application
- Preferred WebGPU rendering with a practical fallback
- Large flat ground
- Third-person humanoid player
- Character movement
- Mouse-controlled camera
- Walking
- Running
- Jumping
- Gravity
- Ground detection
- Smooth acceleration and deceleration
- Stable frame-rate-independent movement
- Basic lighting
- Basic sky color
- Reset player position
- Development diagnostics

The movement feeling should take inspiration from smooth exploration games such as No Man's Sky rather than competitive shooters.

Do not add procedural terrain height yet.

Do not add biomes.

Do not add vegetation.

Do not add water.

Do not add animals.

The purpose of V0 is to make moving through the world feel correct.

### V0 acceptance criteria

- The application runs directly in a modern browser.
- The player can walk, run, rotate, look around, and jump.
- Movement is independent of frame rate.
- The character does not fall through the ground.
- The camera behaves correctly during movement and jumping.
- The project has strict TypeScript compilation without ignored errors.
- No major Babylon.js resources leak when restarting the world.
- Movement logic is separate from world generation logic.

---

## V0.1 — Endless flat chunk streaming

Replace the single large ground plane with streamed flat chunks.

The world should still look flat and simple.

Add:

- Stable chunk coordinates
- Chunk loading around the player
- Chunk unloading behind the player
- Bounded loaded chunk count
- Debug chunk borders
- Visible chunk coordinate display
- Teleportation to arbitrary coordinates
- Deterministic chunk identities
- Safe disposal of unloaded chunk resources

The player should be able to continue travelling indefinitely without reaching an edge.

### V0.1 acceptance criteria

- Travelling in any horizontal direction continuously creates new ground.
- No whole-world mesh is created.
- Chunks unload after leaving the retention radius.
- Memory stabilizes during extended travel.
- Returning to a coordinate recreates the same chunk identity.
- There are no visible holes between chunks.
- Positive and negative coordinates work.
- Teleporting far away does not break streaming.
- Player movement remains stable while chunks load and unload.

---

## V0.2 — Deterministic seed foundation

Introduce explicit world seeds and generation versions.

The terrain remains flat.

Add:

- Configurable world seed
- Generation version
- Stable coordinate hashing
- Independent deterministic random streams
- Seed display
- Seed input
- Reloading a world from a seed
- Automated determinism tests

Even though the world is visually flat, each chunk should already be able to produce deterministic metadata that future systems can consume.

For example:

```ts
type ChunkGenerationContext = {
  worldSeed: string;
  generationVersion: number;
  chunkX: number;
  chunkZ: number;
};
```

### V0.2 acceptance criteria

- The same seed and coordinates always produce identical test outputs.
- Chunk generation order does not change results.
- Reloading the browser preserves the generated world when using the same seed.
- Different seeds produce different deterministic metadata.
- Terrain, biome, vegetation, and object systems will be able to derive separate random streams.
- No subsystem relies on mutable global randomness.

---

## V0.3 — Coordinate precision and floating origin

Make long-distance travel stable.

Add:

- Canonical player world coordinates
- Render-relative local coordinates
- Floating-origin or camera-relative rendering
- Safe origin rebasing
- Coordinate diagnostics
- Long-distance teleport stress tests

The visual world may shift around the player internally, but the canonical player coordinates must remain unchanged.

### V0.3 acceptance criteria

- The player can teleport extremely far from the initial origin.
- Character movement does not visibly jitter.
- Camera movement remains stable.
- Origin rebasing does not alter canonical coordinates.
- Chunk addressing remains correct after rebasing.
- Returning to an earlier coordinate still resolves the same generated chunk.

---

## V1 — Terrain height variation

Only after V0 through V0.3 are stable, add height.

Introduce deterministic continuous terrain elevation.

Start with:

- Plains
- Gentle hills
- Larger gradual elevation regions
- Smooth chunk borders
- Terrain normals
- Terrain collision
- Player slope movement

Do not add biomes yet.

Avoid overcomplicated terrain generation.

Start with one readable terrain profile and improve it based on direct observation.

### V1 acceptance criteria

- Terrain heights match exactly at chunk boundaries.
- The same seed and coordinates produce identical heights.
- The player can walk across chunk boundaries without collision discontinuities.
- Terrain does not visibly regenerate when revisited.
- Height generation is independent of chunk loading order.
- Terrain remains streamable and memory bounded.
- Terrain generation does not cause unacceptable main-thread stalls.

---

## V1.1 — Terrain shape quality

Improve terrain generation without adding a new environmental system.

Explore combinations of:

- Multi-scale noise
- Domain warping
- Ridges
- Valleys
- Plateaus
- Regional height variation
- Large-scale landforms

The goal is to stop the world from feeling like basic noise.

Add live development controls for terrain parameters and several curated seeds.

### V1.1 acceptance criteria

- Large terrain features span multiple chunks.
- The world does not resemble uniform rolling noise.
- Different seeds generate meaningfully different terrain.
- Chunk borders remain seamless.
- Terrain generation remains deterministic.
- The system has automated boundary tests.

---

## V2 — Environmental fields and biomes

Add continuous deterministic environmental fields.

Start with:

- Temperature
- Moisture
- Elevation
- Slope
- Regional variation

Use these fields to classify a small number of biomes.

For example:

- Grassland
- Dry plains
- Wet lowlands
- Rocky highlands

Initially, biomes may only change terrain color and material properties.

Do not add trees or dense vegetation yet.

### V2 acceptance criteria

- Biomes span coherent regions larger than individual chunks.
- Biome boundaries do not follow chunk borders.
- The same seed and coordinates always produce the same biome values.
- Biome transitions are gradual where appropriate.
- Biome fields are queryable independently of rendered meshes.
- Multiple clients using the same inputs would classify coordinates identically.

---

## V2.5 — Deterministic scattered placement

Build a generic deterministic spatial-placement system before adding detailed natural assets.

Represent placements initially using simple debug shapes.

The system should support rules such as:

```text
Place object only when:
- biome matches
- slope is acceptable
- elevation is acceptable
- minimum spacing is respected
- deterministic density test succeeds
```

Important: placement must not depend on whether neighbouring chunks loaded first.

The system must correctly handle objects near chunk boundaries.

### V2.5 acceptance criteria

- Reloading the same region produces identical placements.
- Loading chunks in a different order produces identical placements.
- Objects do not duplicate at chunk boundaries.
- Minimum-distance rules work across chunk boundaries.
- Placement can be queried without requiring the chunk mesh to exist.
- Different placement categories can use independent seeds.

---

## V3 — First natural objects

Use the deterministic placement system to add a small number of natural objects.

Start with only one or two categories:

- Rocks
- Small plants

Use efficient instancing.

Do not immediately add forests, grass covering the whole world, or many asset types.

Focus on:

- Correct placement
- Scale variation
- Rotation variation
- Material variation
- LOD or distance culling
- Resource disposal
- Performance instrumentation

---

## V4 — First trees or palms

Add one high-quality vegetation family appropriate to one biome.

For example:

- A small tree family
- A palm family
- A stylized alien plant family

Begin with a curated modular asset system rather than trying to procedurally generate every imaginable tree.

Variation may come from:

- Trunk selection
- Canopy selection
- Scale
- Branch parameters
- Color range
- Lean
- Age
- Seeded material parameters

The same species instance at the same coordinate must remain stable.

---

## V5 — Sun movement and day/night cycle

Add a deterministic simulation clock and moving sun.

Include:

- Sun position over time
- Directional lighting
- Shadow updates
- Dawn
- Day
- Sunset
- Night
- Time controls
- Pause and speed controls

The simulation time must be conceptually separate from real wall-clock time so multiplayer can later synchronize it.

---

## V6 — Sky and stars

Improve the sky independently from weather and clouds.

Add:

- Day sky
- Sunset gradients
- Night sky
- Deterministic stars
- Sun and moon representation if appropriate
- Horizon blending
- Exposure adaptation or controlled exposure

Do not add volumetric clouds yet.

---

## V7 — Water level, ponds, lakes, and sea

Introduce water as another deterministic world field.

Start with a global water level and terrain intersections.

Then explore:

- Shore detection
- Lakes or ponds
- Water material
- Reflections
- Refraction
- Depth coloring
- Underwater transition

Rivers should be treated as a separate later problem if they require flow networks or terrain carving.

Do not bundle basic sea rendering, procedural watersheds, river erosion, and ocean simulation into one version.

---

## Later possibilities

Do not fully plan or implement these yet.

Keep them in a lightweight backlog:

```text
Atmospheric scattering
Weather
Wind
Grass rendering
More vegetation families
Rivers
Terrain erosion
Volumetric fog
Volumetric clouds
Procedural landmarks
Animal movement
Quadruped creatures
Birds
Flocks
Creature generation
Soundscapes
Multiplayer synchronization
Persistent world changes
```

Choose the next version based on the engine's current weaknesses, performance, and research value.

---

# Multiplayer architecture principle

Multiplayer should be added only after the deterministic world and coordinate systems are mature.

When multiplayer eventually begins, start with the smallest possible test:

```text
Two browser clients
+ same world seed
+ same generation version
+ same coordinates
= same generated environment
```

The server should not send the entire terrain.

The server should initially transmit only:

- World identity
- Player identity
- Player canonical position
- Player rotation
- Player movement state
- Simulation time

Each client independently generates static terrain.

The server later becomes authoritative for dynamic objects and persistent modifications.

A future player state may resemble:

```ts
type NetworkPlayerState = {
  playerId: string;
  worldId: string;
  generationVersion: number;
  position: WorldPosition;
  rotation: Quaternion;
  velocity: Vector3;
  simulationTick: number;
};
```

Do not mix multiplayer state with deterministic static generation.

---

# Required working method

For every requested version, follow this process.

## Step 1 — Inspect

Inspect the existing repository and run the current version.

Understand:

- Existing architecture
- Current behaviour
- Current tests
- Current performance
- Known limitations

## Step 2 — Define the version

Before coding, write a concise version specification containing:

- One primary capability
- Why it belongs next
- Systems affected
- Systems explicitly excluded
- Acceptance criteria
- Determinism risks
- Streaming risks
- Performance risks
- Multiplayer compatibility considerations

## Step 3 — Research only what is necessary

Research candidate techniques for the current capability.

Do not research and design unrelated future systems.

Compare only approaches relevant to the current version.

## Step 4 — Implement the smallest complete version

Implement the capability fully enough to be useful and testable.

Avoid placeholder abstractions for hypothetical future needs.

However, preserve the permanent architectural invariants.

## Step 5 — Validate

Run:

- Type checking
- Unit tests
- Determinism tests
- Chunk-boundary tests where relevant
- Long-travel tests
- Memory tests
- Visual inspection
- Performance measurements

## Step 6 — Independent review

Use a separate review agent after implementation.

The reviewer should inspect:

- Correctness
- Determinism
- Chunk lifecycle
- Resource cleanup
- Performance
- Visual artefacts
- Architectural regressions
- Multiplayer compatibility
- Acceptance criteria

The reviewer must report concrete findings rather than saying merely that the implementation is good or bad.

## Step 7 — Repair and finish

Address review findings.

Then document:

- What changed
- How to run it
- Acceptance criteria results
- Performance results
- Known limitations
- Recommended next version

Do not automatically implement the recommended next version unless instructed.

---

# Agent usage

Do not fan out a large number of agents across future systems.

For one version, use only the agents that materially help.

A reasonable pattern is:

```text
Lead implementation agent
+ optional focused research agent
+ independent review agent
```

Use parallel agents only for work that is genuinely independent.

The lead agent owns architectural consistency and final integration.

Do not allow different agents to independently redesign core world coordinates, chunk ownership, determinism, or rendering architecture.

---

# Current instruction

Implement **V0 only**.

Build:

- A browser-native Babylon.js TypeScript application
- A third-person humanoid player
- Walking
- Running
- Jumping
- Gravity
- Ground detection
- Mouse-controlled camera
- A large flat ground
- Basic lighting and sky
- Reset controls
- A small diagnostics display

Do not implement chunk streaming yet.

Do not implement procedural height.

Do not implement biomes.

Do not implement natural objects.

Do not implement water.

Do not implement clouds.

Do not implement multiplayer.

Keep the code clean enough that V0.1 can replace the large ground with streamed flat chunks without rewriting the player controller.

Begin by inspecting the repository, define the V0 acceptance criteria precisely, and then build and run the working version.

Do not stop after writing a plan.