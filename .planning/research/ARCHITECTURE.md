# Architecture Research

## System Overview

The workspace is a standalone web application that connects to one or more running OpenCode server instances to visualize AI coding agents as animated characters in an isometric illustrated office environment.

```
+------------------------------------------------------------------+
|                        Browser Client                            |
|                                                                  |
|  +------------------+  +---------------------+  +-----------+   |
|  |   React UI       |  |  Isometric Engine    |  | Chat UI   |   |
|  |  (panels, menus, |  |  (Canvas 2D render   |  | (message  |   |
|  |   inspectors)    |  |   loop, sprites,     |  |  input,   |   |
|  |                  |  |   pathfinding, FSM)   |  |  stream)  |   |
|  +--------+---------+  +----------+-----------+  +-----+-----+   |
|           |                       |                      |        |
|  +--------+-----------------------+----------------------+-----+  |
|  |              State Manager (Zustand / signals)              |  |
|  |  agents[], room layout, selections, chat messages           |  |
|  +---------------------------+---------------------------------+  |
|                              |                                    |
|  +---------------------------+---------------------------+        |
|  |         Integration Layer (SSE client)                |        |
|  |  Connect to OpenCode server, parse events,            |        |
|  |  map to agent states                                  |        |
|  +---------------------------+---------------------------+        |
+------------------------------------------------------------------+
                               |
                          SSE / HTTP
                               |
+------------------------------------------------------------------+
|                    OpenCode Server (Hono)                         |
|  `opencode serve --port 4096 --cors http://localhost:5173`       |
|                                                                  |
|  GET  /event              → SSE stream (all bus events)          |
|  GET  /session             → list sessions                       |
|  GET  /session/:id/message → messages + parts                   |
|  POST /session/:id/message → send prompt (sync)                 |
|  POST /session/:id/prompt_async → send prompt (async)           |
|  GET  /session/status      → per-session status map              |
|  POST /session/:id/abort   → abort running session               |
|  GET  /config/providers    → available providers/models          |
|  PUT  /auth/:id            → set API key                        |
+------------------------------------------------------------------+
```

## Core Components

### 1. Integration Layer (OpenCode Client)

**Responsibility:** Connect to one or more OpenCode server instances, consume SSE event streams, and normalize events into workspace-level agent state updates.

**Boundaries:**
- Input: SSE stream from `GET /event`, HTTP responses from REST endpoints
- Output: Normalized agent activity events dispatched to the state manager
- Does NOT render anything; purely data

**Key interfaces:**
- `connectToServer(url, credentials?)` - establish SSE connection
- `onAgentEvent(callback)` - subscribe to normalized events
- Event types: `agent.active`, `agent.idle`, `agent.tool_use`, `agent.tool_result`, `agent.thinking`, `agent.error`, `session.created`, `session.completed`

**How OpenCode exposes data:**
- `GET /event` - Server-Sent Events stream. First event is `server.connected`, then all bus events flow through. This is the primary real-time data source.
- `GET /session/status` - polling fallback for session states
- `GET /session/:id/message` - fetch message history for a session
- The SSE stream emits structured events for message parts, tool calls, status changes. The integration layer maps these to agent activity states (typing, reading, thinking, idle, waiting for permission).

**OpenCode vs pixel-agents approach:**
- pixel-agents watches JSONL transcript files on disk via `fs.watch` + polling. This works because it's a VS Code extension with filesystem access.
- Our web app cannot access the filesystem. Instead, we use OpenCode's HTTP server + SSE stream, which is the officially supported integration path.
- OpenCode's client/server architecture (`opencode serve`) was explicitly designed for this use case -- multiple clients connecting to a single server.

### 2. State Manager

**Responsibility:** Single source of truth for the entire workspace. All components read from here; only the integration layer and user interactions write to it.

**Boundaries:**
- Input: Integration layer events, user interactions (click, chat)
- Output: Reactive state that drives both the isometric engine and React UI
- Technology: Zustand (lightweight, works outside React components, supports subscriptions from the game loop)

**State shape (conceptual):**
```typescript
interface WorkspaceState {
  // Connection
  servers: ServerConnection[]

  // Agents (derived from OpenCode sessions)
  agents: Agent[]  // id, name, sessionId, status, currentTool, position, animation, seat

  // Room
  room: RoomLayout  // grid, furniture, walls, floor tiles

  // UI
  selectedAgentId: string | null
  inspectorOpen: boolean
  chatSessionId: string | null
  chatMessages: ChatMessage[]

  // Camera
  camera: { x: number, y: number, zoom: number }
}

interface Agent {
  id: string
  sessionId: string
  displayName: string
  status: 'idle' | 'typing' | 'reading' | 'thinking' | 'walking' | 'waiting'
  currentTool: string | null  // e.g. 'Edit', 'Read', 'Bash'
  position: { gridX: number, gridY: number }
  targetSeat: { gridX: number, gridY: number } | null
  animationState: AnimationState
  palette: number
}
```

### 3. Isometric Engine

**Responsibility:** Render the isometric office scene on a Canvas 2D context. Manage the game loop, sprite rendering, character animation, pathfinding, and camera.

**Boundaries:**
- Input: Reads from the state manager (agents, room layout, camera)
- Output: Pixels on a `<canvas>` element; hit-test results for mouse interaction
- Does NOT own state; reads reactively from the state manager
- Dispatches interaction events (click on agent, click on tile) back to the state manager

**Sub-components:**

#### 3a. Game Loop
- `requestAnimationFrame`-based loop with delta time capping (max 100ms per frame to prevent jumps)
- Phases per frame: **update** (advance animations, pathfinding, FSM transitions) then **render** (draw scene)
- Target: 60fps, but visual-only (no physics simulation) so graceful degradation is fine

#### 3b. Isometric Renderer
- Canvas 2D context (NOT WebGL -- simpler, sufficient for vector-style illustrated art, better compatibility)
- Dimetric projection: `screenX = (gridX - gridY) * tileWidth/2`, `screenY = (gridX + gridY) * tileHeight/2`
- Z-sorting: all entities (furniture, characters, walls) sorted by Y-coordinate before drawing, with tie-breaking for same-row items (characters in front of chairs, behind desks)
- Camera: pan (drag) + zoom (scroll/buttons), viewport culling for performance
- DPR-aware rendering for crisp display on Retina screens

#### 3c. Sprite System
- **Vector-style illustrated sprites** -- pre-rendered as PNGs from vector art (SVG/Figma), loaded as sprite sheets
- Sprite sheet format: rows = directions (down, up, right; left = flipped right), columns = animation frames
- `SpriteCache`: pre-render sprites to offscreen canvases at the current zoom level, cache by sprite ID + zoom
- Character sprites: 4 directions x multiple animation frames (walk cycle, typing, reading, idle)
- Furniture sprites: static, loaded from a furniture catalog

#### 3d. Character Animation FSM
Following pixel-agents' proven pattern:
```
                 ┌──────────────────────────────────┐
                 │                                  │
                 v                                  │
  ┌──────┐   task    ┌──────────┐  arrived   ┌─────┴─────┐
  │ IDLE ├──────────>│ WALKING  ├───────────>│  WORKING   │
  │      │<──────────┤ (to seat)│            │(type/read) │
  └──┬───┘  done     └──────────┘            └────────────┘
     │                                             ^
     │  no task    ┌──────────┐                    │
     └────────────>│ WANDERING├────────────────────┘
                   │(random)  │   task assigned
                   └──────────┘
```
- **Idle**: Standing at seat or random position. Triggers wander after timeout.
- **Walking**: BFS pathfinding on walkability grid, moving tile-by-tile toward destination.
- **Working**: At desk, playing tool-specific animation (typing for Edit/Bash/Write, reading for Read/Grep/Glob).
- **Wandering**: Random movement to nearby walkable tiles (adds life to idle agents).
- **Waiting**: Agent needs permission or input -- show speech bubble.

Tool-to-animation mapping (from pixel-agents):
| Tool | Animation |
|------|-----------|
| Edit, Write, Bash, Task | Typing |
| Read, Grep, Glob, WebFetch | Reading |
| Thinking (no tool) | Idle + thought bubble |

#### 3e. Pathfinding
- BFS on the tile walkability grid (simple, fast, correct for uniform-cost grids)
- Walkability grid derived from room layout: floor tiles are walkable, walls/furniture are blocked
- Per-character exception: a character's own assigned seat is walkable for them but blocked for others

#### 3f. Hit Testing
- On mouse click/hover, convert screen coordinates to isometric grid coordinates using inverse projection
- Check against character bounding boxes (z-sorted, front-to-back for correct occlusion)
- Report hits to the state manager for selection/inspection

### 4. Room System

**Responsibility:** Define and manage the isometric room layout -- floor tiles, walls, furniture placement, walkability grid, seat assignments.

**Boundaries:**
- Input: Room template JSON files (pre-defined layouts)
- Output: Parsed room data (tile grid, furniture instances, seat positions, walkability grid) stored in state manager

**Key decisions:**
- Start with **pre-defined room templates** (no editor in v1). Templates are JSON files defining grid dimensions, tile types, furniture placements.
- Furniture catalog: JSON file mapping furniture IDs to sprite references, footprints, categories, and properties (isDesk, isSeat).
- Seats derived from chair furniture positions + facing direction.
- Room templates can be swapped at runtime but not edited.

### 5. React UI Layer

**Responsibility:** All non-canvas UI -- panels, overlays, chat interface, settings, agent inspector.

**Boundaries:**
- Input: State manager (reactive subscriptions)
- Output: React DOM overlays positioned relative to the canvas
- Does NOT draw on the canvas; sits in a layer above it
- Dispatches user actions to the state manager

**Sub-components:**

#### 5a. Agent Inspector Panel
- Slide-out panel showing agent details when an agent is clicked
- Shows: agent name, current status, active tool, session history, token usage
- Source: `GET /session/:id/message` for message history

#### 5b. Chat Interface
- Chat panel for interacting with a selected agent
- Send messages via `POST /session/:id/message` or `POST /session/:id/prompt_async`
- Stream responses via SSE events
- Shows message history from `GET /session/:id/message`

#### 5c. Connection Manager / Settings
- Configure OpenCode server URL(s)
- BYOK: set API keys via `PUT /auth/:id`
- Select provider/model via `PATCH /config`
- Show connection status

#### 5d. Agent HUD Overlays
- Floating labels/bubbles above characters (rendered as DOM elements positioned using canvas-to-screen coordinate mapping)
- Show: agent name, current tool, status indicators
- Alternative: render directly on canvas (simpler coordinate management, pixel-perfect alignment)

### 6. Asset Pipeline

**Responsibility:** Load, parse, and cache all visual assets (sprite sheets, room templates, furniture catalog).

**Boundaries:**
- Input: Static asset files (PNGs, JSONs) served by the web app's dev/prod server
- Output: Parsed sprite data, room layouts, furniture catalog available to the engine

**Key concerns:**
- Preload all assets before first render (loading screen)
- Sprite sheets: illustrated vector art exported as PNGs at specific tile sizes
- Support for multiple character palettes (color variations per agent)

## Data Flow

### Real-time Agent Activity Flow

```
OpenCode Server                    Browser
     │                               │
     │  GET /event (SSE)             │
     │<──────────────────────────────│  Integration Layer connects
     │                               │
     │  event: message.part.create   │
     │  data: { tool_use: "Edit" }   │
     │──────────────────────────────>│
     │                               │  Integration Layer parses
     │                               │  → dispatches agent.tool_use("Edit")
     │                               │
     │                               │  State Manager updates:
     │                               │  agent.status = "typing"
     │                               │  agent.currentTool = "Edit"
     │                               │
     │                               │  Game Loop (next frame):
     │                               │  - Character FSM: IDLE → WALKING (to seat)
     │                               │  - Pathfinding: BFS route calculated
     │                               │  - Animation: walk cycle begins
     │                               │
     │                               │  (N frames later, character arrives)
     │                               │  - Character FSM: WALKING → WORKING
     │                               │  - Animation: typing animation plays
     │                               │
     │  event: message.part.create   │
     │  data: { tool_result: ... }   │
     │──────────────────────────────>│
     │                               │  agent.tool_use completed
     │                               │
     │  event: session.completed     │
     │──────────────────────────────>│
     │                               │  agent.status = "idle"
     │                               │  Character FSM: WORKING → IDLE
```

### User Interaction Flow (Chat)

```
User types message in Chat UI
       │
       v
React Chat Component
       │  POST /session/:id/prompt_async
       v
OpenCode Server processes prompt
       │
       │  SSE events stream back:
       │  - message.part.create (text chunks)
       │  - message.part.create (tool_use)
       │  - message.part.create (tool_result)
       │  - session status changes
       v
Integration Layer → State Manager → UI updates
                                   → Engine updates (character animation)
```

### User Interaction Flow (Click Agent)

```
User clicks on canvas
       │
       v
Hit Testing (screen → isometric coords → entity lookup)
       │
       v
State Manager: selectedAgentId = "agent-1"
       │
       ├──> React UI: Inspector panel opens with agent details
       │    └── Fetches GET /session/:id/message for history
       │
       └──> Engine: Selected character gets highlight outline
```

## Integration Layer

### Primary Integration: OpenCode HTTP Server + SSE

OpenCode's `opencode serve` command starts a Hono-based HTTP server with:

1. **SSE Event Stream** (`GET /event`): The primary real-time data channel. Emits all internal bus events including:
   - Session lifecycle (created, completed, aborted)
   - Message parts (text, tool_use, tool_result, thinking)
   - Status changes
   - Permission requests

2. **REST API**: Full CRUD for sessions, messages, config, auth. See [Server docs](https://opencode.ai/docs/server/).

3. **CORS support**: `--cors` flag allows browser origins. Critical for our web app.

4. **Authentication**: Optional HTTP basic auth via `OPENCODE_SERVER_PASSWORD`.

### Integration Architecture

```typescript
class OpenCodeClient {
  private eventSource: EventSource
  private baseUrl: string

  // Connect to SSE stream
  connect(url: string) {
    this.baseUrl = url
    this.eventSource = new EventSource(`${url}/event`)

    this.eventSource.addEventListener('message', (e) => {
      const event = JSON.parse(e.data)
      this.handleEvent(event)
    })
  }

  // Map OpenCode events → workspace agent states
  private handleEvent(event: OpenCodeEvent) {
    switch (event.type) {
      case 'session.created':
        // New agent appeared
        break
      case 'message.part.create':
        if (event.properties.part.type === 'tool-invocation') {
          // Agent is using a tool → map to animation
          const tool = event.properties.part.toolName
          const animation = mapToolToAnimation(tool)
          // dispatch to state manager
        }
        break
      case 'session.completed':
        // Agent finished → idle
        break
    }
  }

  // REST methods for on-demand data
  async listSessions(): Promise<Session[]> { ... }
  async getMessages(sessionId: string): Promise<Message[]> { ... }
  async sendMessage(sessionId: string, content: string): Promise<void> { ... }
  async setApiKey(providerId: string, key: string): Promise<void> { ... }
}
```

### Alternative Integration: JSONL File Watching (Not Recommended for Web)

pixel-agents uses `fs.watch` on JSONL transcript files (`~/.claude/projects/<hash>/<session>.jsonl`). This is not viable for a web application because:
- No filesystem access from the browser
- Would require a separate Node.js sidecar process
- OpenCode's HTTP API is the officially supported integration path

However, the JSONL parsing logic from pixel-agents is informative for understanding what event shapes to expect and how to map them to agent states.

## Rendering Pipeline

### Frame Lifecycle

```
requestAnimationFrame(tick)
       │
       v
1. Calculate deltaTime (cap at 100ms)
       │
       v
2. UPDATE phase
   ├── Read agent states from state manager
   ├── Update character FSMs (idle→walk→work transitions)
   ├── Advance pathfinding (move characters along BFS paths)
   ├── Advance animation frame counters
   └── Update camera (smooth follow if tracking agent)
       │
       v
3. RENDER phase
   ├── Clear canvas
   ├── Apply camera transform (translate + scale)
   ├── Draw floor tiles (bottom layer)
   ├── Draw walls
   ├── Collect all entities: furniture + characters + overlays
   ├── Z-sort by Y coordinate
   ├── Draw sorted entities front-to-back
   ├── Draw speech bubbles / status indicators
   └── Draw selection highlights
       │
       v
4. Schedule next frame
```

### Isometric Projection

```
World Grid (logical)          Screen (pixels)

  (0,0) (1,0) (2,0)              /\
  (0,1) (1,1) (2,1)    →      /\/ \/\
  (0,2) (1,2) (2,2)         /\/ \/  \/\

  gridToScreen(gx, gy):
    sx = (gx - gy) * TILE_W / 2
    sy = (gx + gy) * TILE_H / 2

  screenToGrid(sx, sy):
    gx = (sx / (TILE_W/2) + sy / (TILE_H/2)) / 2
    gy = (sy / (TILE_H/2) - sx / (TILE_W/2)) / 2
```

### Rendering Technology Choice: Canvas 2D

**Why Canvas 2D over WebGL/PixiJS:**
- Simpler architecture for a visualization (not a game with complex particle effects)
- Pre-rendered illustrated vector sprites don't need GPU shader effects
- Easier hit-testing with manual coordinate math
- Smaller bundle size (no PixiJS dependency)
- pixel-agents proves Canvas 2D is sufficient for this exact use case

**Why Canvas 2D over SVG DOM:**
- Better performance with many animated sprites (no DOM thrashing)
- Consistent rendering across browsers
- Easier z-sorting (just draw order)
- Sprite sheet animation is more natural

**Consider PixiJS if:**
- Performance becomes an issue with 20+ animated agents
- Need advanced visual effects (particles, filters, blend modes)
- The migration path is clean: PixiJS uses a similar sprite/container/render-loop model

## Build Order

Dependencies flow downward -- build from bottom to top.

```
Phase 1: Foundation
├── 1a. Project scaffolding (Vite + React + TypeScript)
├── 1b. State manager (Zustand store with typed state)
└── 1c. Integration layer (OpenCode SSE client + REST methods)
     └── Can test with `opencode serve` immediately

Phase 2: Rendering Core
├── 2a. Isometric math (grid ↔ screen conversions, camera)
├── 2b. Game loop (rAF + delta time)
├── 2c. Tile renderer (floor grid, walls)
└── 2d. Static room template loader
     └── Can see a room on screen

Phase 3: Characters
├── 3a. Sprite loader + sprite sheet parser
├── 3b. Character renderer (draw at position, direction, animation frame)
├── 3c. Pathfinding (BFS on walkability grid)
├── 3d. Character FSM (idle → walk → work → idle)
└── 3e. Wire integration layer → character FSM
     └── Characters animate based on real OpenCode activity

Phase 4: Interaction
├── 4a. Hit testing (click → isometric → entity)
├── 4b. Agent inspector panel
├── 4c. Chat interface (send/receive messages)
└── 4d. Camera controls (pan, zoom)
     └── Full interactive workspace

Phase 5: Polish
├── 5a. Connection manager / settings UI
├── 5b. BYOK (API key configuration)
├── 5c. Speech bubbles / status overlays
├── 5d. Multiple room templates
├── 5e. Sound notifications (optional)
└── 5f. Spawn/despawn effects
```

### Why This Order

1. **Integration layer first** (1c): The entire app is meaningless without OpenCode data. Build and test the SSE client early. Everything else is visualization of this data.

2. **Rendering before characters** (Phase 2 before 3): You need the canvas, camera, and tile rendering before you can place characters in the scene.

3. **Characters before interaction** (Phase 3 before 4): Hit testing and inspection only make sense when there are characters to interact with.

4. **Chat late** (4c): Requires both the integration layer (send/receive) AND the UI framework. Can be built independently once both are stable.

5. **Polish last** (Phase 5): Effects, sounds, and advanced settings are not load-bearing.

## Key Architecture Decisions

### Decision 1: Standalone Web App vs VS Code Extension

**Choice: Standalone web app (Vite + React)**

| Option | Pros | Cons |
|--------|------|------|
| VS Code Extension | Direct filesystem access, like pixel-agents | Locked to VS Code, complex extension API, limited UI |
| Standalone Web App | Framework-agnostic, richer UI, shareable | No filesystem access, needs OpenCode server running |

OpenCode's `opencode serve` with SSE makes a standalone web app fully viable. The server was designed for exactly this use case.

### Decision 2: Canvas 2D vs PixiJS vs SVG

**Choice: Canvas 2D (with PixiJS as escape hatch)**

Canvas 2D is proven by pixel-agents for this exact type of application. Start simple, migrate to PixiJS only if performance demands it. The rendering abstraction layer should make this migration straightforward.

### Decision 3: Illustrated Vector Art vs Pixel Art

**Choice: Illustrated vector art (pre-rendered to PNGs)**

- Art is created in vector tools (Figma, Illustrator, SVG)
- Exported as PNG sprite sheets at fixed tile dimensions
- Loaded and rendered exactly like pixel art sprites but with illustrated aesthetic
- This means the rendering pipeline is identical to pixel-agents; only the art assets differ

### Decision 4: State Management Approach

**Choice: Zustand**

- Game loop needs to read state outside React render cycle (Zustand supports `getState()`)
- React UI needs reactive subscriptions (Zustand supports `useStore()`)
- Simpler than Redux, more capable than Context for cross-boundary state
- Single store with slices for agents, room, camera, UI

### Decision 5: Multi-Agent Support

**Choice: One character per OpenCode session**

- Each active OpenCode session maps to one character in the office
- Sessions are discovered via `GET /session` + `GET /session/status`
- New sessions → spawn new character (with spawn effect)
- Completed/deleted sessions → despawn character
- Sub-agents (Task tool): could spawn temporary characters near the parent (following pixel-agents' pattern)

### Decision 6: Real-time Data Strategy

**Choice: SSE primary, REST supplementary**

- SSE (`GET /event`) for real-time state changes (tool use, status, messages)
- REST for on-demand data (message history, session list, config)
- No polling loops -- SSE is push-based
- Reconnection logic with exponential backoff on SSE disconnect

### Decision 7: Room Layout Format

**Choice: JSON template files (compatible with pixel-agents format)**

- Adopt a similar schema to pixel-agents: `{ version, cols, rows, tiles, furniture, tileColors }`
- Pre-defined templates for v1 (no editor)
- Room editor is a Phase 5+ feature if needed
- Templates bundled as static JSON assets

### Decision 8: BYOK Implementation

**Choice: Use OpenCode's built-in auth API**

- `PUT /auth/:id` sets API keys per provider
- `GET /config/providers` lists available providers
- No need to manage keys ourselves; OpenCode handles provider auth
- Keys stored server-side in `~/.local/share/opencode/auth.json`
- Web UI just provides a form that calls the API

## Technology Stack Summary

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| Build tool | Vite | Fast HMR, TypeScript native, good React support |
| UI framework | React 19 + TypeScript | Ecosystem, component model, team familiarity |
| State | Zustand | Works in and outside React, minimal boilerplate |
| Rendering | Canvas 2D API | Proven for isometric visualizations, simple |
| Styling | Tailwind CSS (UI) | Rapid UI development for panels/overlays |
| HTTP client | fetch + EventSource | Native browser APIs, no extra dependencies |
| Pathfinding | BFS (custom) | Simple, correct for uniform-cost grids, ~50 lines |
| Art format | PNG sprite sheets | Universal, cacheable, DPR-aware |

## Open Questions for Design Phase

1. **Multi-server support**: Should the workspace connect to multiple OpenCode servers simultaneously (multiple offices)? Or one server with multiple sessions?
2. **Room persistence**: Should room customizations (furniture rearrangement, agent seat assignments) persist across browser sessions? LocalStorage vs server-side?
3. **Performance ceiling**: At what agent count does Canvas 2D become a bottleneck? Need to benchmark with 20+ animated characters.
4. **Art pipeline**: Who creates the illustrated vector sprites? What's the exact tile size and sprite sheet format? This blocks Phase 3.
5. **Mobile support**: Should the workspace work on mobile/tablet? Affects touch handling and camera controls.
