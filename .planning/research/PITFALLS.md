# Pitfalls Research

> Isometric web-based AI agent visualization workspace with real-time data integration and animated characters.

---

## Critical Pitfalls

### P1: Isometric Depth Sorting (Z-Order) Breaks with Moving Characters

**Risk level:** High
**Description:** Isometric rendering simulates 3D in 2D. The standard approach (Y-sorting: draw objects bottom-to-top by Y coordinate) breaks when characters walk behind/in front of furniture. A character's Y coordinate can place it "behind" an object it should visually be "in front of" because the Cartesian Y axis doesn't align with the isometric projection axis. This creates visual glitches where characters clip through desks, walls render on top of agents, and furniture pops in/out of correct layering mid-walk.

**Warning signs:**
- Characters visually "pass through" furniture during pathfinding
- Objects flicker between foreground/background as characters walk near them
- Depth looks correct when characters are stationary but breaks during movement
- Tall furniture items (bookshelves, monitors on desks) sort incorrectly relative to characters at certain angles

**Prevention:**
- Use dual-coordinate sorting: convert Cartesian coordinates to isometric coordinates and use **isometric Y** for objects approached from the right, **isometric X** for objects approached from the left (the periphery.blog solution)
- Alternatively, assign each object a "sort key" derived from `(isoX + isoY)` with tie-breaking on `isoX`
- Keep character sort collision masks that detect nearby furniture and override sort order by taking the highest Z of colliding objects +1
- Test depth sorting with characters walking full circles around every furniture type; don't just test stationary placement
- Design furniture sprites with clear "footprint" collision shapes that define their isometric ground area

**Phase relevance:** Core engine (Phase 1). Must be correct before any room templates are built. Retrofitting depth sorting is extremely painful because it touches every render call.

---

### P2: Game Loop / Render Loop Pegs CPU on Inactive Tabs

**Risk level:** High
**Description:** A naive `requestAnimationFrame` game loop runs at 60fps continuously, even when the tab is backgrounded, nothing is animating, or the user isn't looking at the workspace. Browsers throttle rAF in background tabs (typically to 1fps), but the loop still runs. When the tab is foregrounded after backgrounding, a burst of accumulated delta-time can cause characters to teleport or animations to fast-forward. Additionally, running canvas redraws every frame when nothing changed wastes CPU and drains laptop batteries.

**Warning signs:**
- High CPU usage (>15%) when the workspace tab is open but idle
- Characters teleport or speed-warp when switching back to the tab
- Animations play at wrong speed on high-refresh-rate monitors (120/144Hz)
- Users report fan noise or battery drain just from having the tab open

**Prevention:**
- Clamp delta-time to a maximum (e.g., 100ms) to prevent teleportation after tab-resume
- Use a **fixed timestep** for game logic (e.g., 16.67ms ticks) with variable rendering — decouple update rate from frame rate
- Implement a **dirty flag** system: only redraw when state actually changes (agent status update, character position change, UI interaction)
- When all characters are idle (no active walking/animation), drop to a low-frequency update (e.g., 2fps check for new events) instead of full 60fps rendering
- Use `document.visibilitychange` to pause/resume the loop entirely when the tab is hidden

**Phase relevance:** Core engine (Phase 1). The game loop architecture is foundational — changing it later means refactoring every system that depends on frame timing.

---

### P3: Heuristic-Based Agent Status Detection Misfires

**Risk level:** High (this is pixel-agents' #1 user-facing problem)
**Description:** Without explicit status signals from the CLI tool, you must guess agent state from output patterns — "is it typing?", "is it waiting for input?", "is it done?". Heuristics based on idle timers and output pattern matching frequently misfire: agents show "typing" when they're actually waiting for approval, show "idle" when they're running a long command, or show "done" when they're just pausing between tool calls. This directly undermines the core value proposition (seeing what agents are doing).

**Warning signs:**
- Characters animate "typing" when the agent is waiting for user input
- Characters go idle during long-running shell commands (the agent is active, just waiting on a tool)
- Brief status flickering: character rapidly switches between states as heuristics disagree
- "Finished" detection triggers mid-turn during pauses between sequential tool calls
- Status is consistently 3-10 seconds behind actual agent state

**Prevention:**
- Define an explicit **state machine** with clear transitions, not ad-hoc if/else chains. States: `idle`, `thinking`, `writing_code`, `reading_files`, `running_command`, `waiting_for_input`, `waiting_for_approval`, `error`, `finished`
- Use **tool-call type** as primary signal (more reliable than output text): `write` tool = writing, `read` tool = reading, `bash` tool = running command
- For "waiting for input" vs "finished": track the **conversation turn structure**, not idle time. If the last message was an `assistant` turn with no pending tool calls, the agent is waiting for user input
- Add a **confidence/staleness indicator**: if the last signal is >30 seconds old, show a "status uncertain" visual treatment (dimmed, question mark) rather than showing a stale status confidently
- Build a **replay test harness**: record real JSONL transcripts from diverse sessions, replay them against the status detection logic, and assert correct state transitions. This is how you catch heuristic regressions

**Phase relevance:** Integration layer (Phase 2). Design the state machine in Phase 1, but iteratively improve heuristics throughout all phases as you encounter new edge cases.

---

### P4: Canvas 2D Performance Death by a Thousand Draw Calls

**Risk level:** High
**Description:** Canvas 2D is fast for simple scenes but degrades non-linearly as draw calls increase. An isometric office with 200+ furniture tiles, multiple animated characters (each with multi-frame sprite sheets), floor tiles, wall tiles, speech bubbles, and UI overlays can easily hit 500-1000+ `drawImage` calls per frame. Each call is a CPU operation (no GPU batching like WebGL). Performance collapses on mid-range laptops and tablets.

**Warning signs:**
- Frame rate drops below 30fps with 3+ agents and a furnished room
- `drawImage` is the top entry in Chrome DevTools Performance profiler
- Adding more furniture causes linear FPS degradation
- Mobile/tablet performance is unusable even with simple rooms

**Prevention:**
- **Pre-render static layers**: Bake floor tiles, walls, and static furniture into an off-screen canvas (a "background buffer"). Only re-render this when the room layout changes. Draw it as a single `drawImage` call per frame
- **Hybrid layering**: Use 2-3 stacked canvases — background (static), midground (characters + interactive items), foreground (UI/speech bubbles). Only redraw layers that changed
- **Sprite atlas**: Pack all sprites into a single texture atlas. Multiple `drawImage` calls from the same source image are faster than from separate images
- **Viewport culling**: Only draw tiles/objects within the visible viewport. For a scrollable/zoomable office, this can eliminate 50-80% of draw calls
- **Benchmark early**: Create a "stress test" scene with max furniture + max agents before building features on top. Know your performance ceiling from day one

**Phase relevance:** Core engine (Phase 1). The rendering architecture (layered canvases, background caching) must be designed upfront. Bolting it on later requires rewriting the entire render pipeline.

---

### P5: WebSocket / Event Stream Reconnection and Message Ordering

**Risk level:** High
**Description:** The connection between the visualization and the data source (OpenCode CLI) will drop — network blips, CLI restarts, laptop sleep/wake, process crashes. Naive implementations either silently lose messages (agent does something but character doesn't react) or duplicate messages on reconnect (character replays old actions). Additionally, if events arrive out of order (common with burst activity), the state machine can enter invalid states.

**Warning signs:**
- After laptop sleep/wake, characters are stuck in their last state and never update
- Agent completes a task but character still shows "typing" until page refresh
- Duplicate animations play (character sits down twice, walks to desk twice)
- Console shows WebSocket errors that are silently swallowed

**Prevention:**
- Implement **exponential backoff reconnection** with jitter — don't hammer the server on reconnect
- On reconnect, request a **full state snapshot** rather than trying to replay missed events. The current state of each agent is what matters, not the history of missed transitions
- Assign **monotonic sequence IDs** to events. On the client, discard events with IDs lower than the last processed ID
- Show a visible **connection status indicator** in the UI (connected/reconnecting/disconnected). Don't silently show stale data — users must know when the view is stale
- Implement a **heartbeat/keepalive**: if no events received for N seconds, actively poll for current state rather than assuming nothing changed

**Phase relevance:** Integration layer (Phase 2). But the event model (sequence IDs, snapshot capability) must be designed in Phase 1.

---

### P6: Agent-Terminal Lifecycle Sync Desynchronizes

**Risk level:** High
**Description:** Agents (CLI processes) and their visual characters must maintain a 1:1 relationship. This breaks when: terminals are rapidly opened/closed, the CLI crashes without cleanup, sessions are restored after IDE restart, or sub-agents spawn/die during a parent task. pixel-agents explicitly lists this as a known limitation — "the way agents are connected to terminal instances is not super robust and sometimes desyncs."

**Warning signs:**
- Orphan characters appear (no backing agent process)
- Ghost agents run without visible characters
- Closing and reopening a terminal creates a duplicate character
- Sub-agent characters persist after the parent task completes
- Character count doesn't match terminal/process count

**Prevention:**
- Use the **process/session ID** as the canonical link, not terminal window identity. Terminals are UI constructs that can be destroyed/recreated; process IDs are stable
- Implement a periodic **reconciliation loop**: every N seconds, enumerate active CLI processes and compare against rendered characters. Remove orphans, spawn missing characters
- For sub-agents: model them explicitly with a `parentAgentId` link and a `lifecycle` tied to the parent's task scope. When the parent task finishes, transition sub-agent characters to a "completed" state (don't just delete them — animate them leaving)
- On startup/restore, always start from a **fresh process scan** rather than trusting persisted state from last session

**Phase relevance:** Integration layer (Phase 2). Core architecture decision that affects data model design (Phase 1).

---

### P7: Vector Art Sprite Rendering at Non-Integer Scales

**Risk level:** Medium
**Description:** Vector/illustrated isometric art (not pixel art) rendered to Canvas 2D at non-integer zoom levels produces blurry or aliased edges. Unlike pixel art where you can use `image-rendering: pixelated`, vector-style sprites need smooth anti-aliasing — but Canvas 2D's `drawImage` with fractional pixel coordinates or non-integer scale factors creates sub-pixel rendering artifacts. Furniture edges look fuzzy, character outlines shimmer during walk animations, and thin lines (desk edges, chair legs) disappear or double.

**Warning signs:**
- Sprite edges look "soft" or blurred at certain zoom levels
- Thin lines on furniture flicker or disappear
- Character outlines shimmer/wobble during walk animation
- Art looks crisp at 1x but breaks at 0.75x or 1.5x zoom

**Prevention:**
- Snap sprite positions to **integer pixel coordinates** before drawing (`Math.round()` on x/y). Sub-pixel positioning is the #1 cause of blurry sprites
- Pre-render sprites at **multiple resolution tiers** (1x, 2x) rather than scaling one source at runtime. Choose the closest tier and scale minimally
- If supporting zoom, quantize to **fixed zoom steps** (50%, 75%, 100%, 150%, 200%) rather than continuous zoom. Pre-render background buffers for each step
- Use `context.imageSmoothingEnabled = true` for vector art (unlike pixel art which needs it false)
- Test all art assets at every supported zoom level during asset creation, not after integration

**Phase relevance:** Core engine + Asset pipeline (Phase 1). The zoom system and sprite rendering approach must match the art style from the start.

---

### P8: Real-Time Event Flood During Burst Agent Activity

**Risk level:** Medium
**Description:** AI agents can generate dozens of tool calls in seconds during burst activity (e.g., editing 10 files in a multi-file refactor, running a test suite). Each event triggers a state update, character animation change, and potential speech bubble. If the UI tries to faithfully represent every event in real-time, the result is: animation jitter (character rapidly switching between typing/reading/running), speech bubble spam, and wasted render cycles for states that last <100ms.

**Warning signs:**
- Characters rapidly flicker between animation states during burst activity
- Speech bubbles appear and disappear too fast to read
- UI feels "noisy" and chaotic when agents are busy
- Performance drops during burst activity because of animation/state thrashing

**Prevention:**
- Implement **event debouncing/coalescing**: buffer incoming events for ~500ms before applying state changes. If multiple state changes arrive in that window, only apply the final state
- For speech bubbles: enforce a **minimum display time** (e.g., 3 seconds). Queue messages rather than replacing instantly
- Design character animations with **interruptible transitions**: a character should smoothly blend from one action to another, not snap between poses. Use transition states (e.g., "finishing typing" before "starting reading")
- Aggregate burst tool calls into **summary states**: "editing multiple files" instead of rapidly cycling through each individual file-edit animation
- Log detailed events but render summarized states

**Phase relevance:** UX + Animation system (Phase 2-3). Needs the state machine from P3 and animation system from Phase 1 to be in place.

---

### P9: Memory Leaks from Long-Running Game Loop + Event Listeners

**Risk level:** Medium
**Description:** The workspace is designed to run indefinitely in a browser tab (users leave it open all day). Canvas game loops, WebSocket event handlers, animation frame callbacks, and sprite image references accumulate over hours. Event listeners attached to destroyed characters aren't cleaned up. Sprite images for disconnected agents remain in memory. The result: steadily increasing memory usage that eventually causes tab crashes or system slowdown.

**Warning signs:**
- Memory usage in Chrome Task Manager grows steadily over hours
- Tab becomes sluggish after running for 4+ hours
- Heap snapshots show detached DOM nodes or unreferenced Image objects
- Performance degrades throughout the workday even without increasing agent count

**Prevention:**
- Implement explicit **lifecycle cleanup** for every entity: when an agent disconnects, null its sprite references, remove its event listeners, clear its animation state
- Use **WeakRef** or **WeakMap** for sprite caches so unused sprites can be garbage collected
- Pool and reuse objects (animation frames, position vectors) instead of allocating new ones every frame
- Run periodic **heap snapshots** during development with the workspace open for 2+ hours. Compare early vs late snapshots to find leaks
- Set up an automated **canary test**: run the workspace headlessly for 8 hours, monitor memory usage, fail if it exceeds a threshold

**Phase relevance:** Core engine (Phase 1, ongoing). Memory management patterns must be established early but monitored throughout development.

---

### P10: BYOK API Key Security in Client-Side Application

**Risk level:** Medium
**Description:** BYOK (Bring Your Own Key) means API keys are handled client-side. If keys are stored in localStorage, transmitted over unencrypted channels, or logged to console during debugging, they can be stolen. XSS vulnerabilities in the workspace (e.g., from rendering agent output as HTML) could exfiltrate keys.

**Warning signs:**
- API keys visible in browser DevTools (localStorage, Network tab)
- Keys appear in console logs or error reports
- No CSP (Content Security Policy) headers configured
- Agent output rendered as innerHTML rather than textContent

**Prevention:**
- Store keys in **memory only** (never localStorage/sessionStorage for long-term storage). If persistence is needed, use the browser's **Credential Management API** or encrypt with a user-provided passphrase before storing
- Never log keys — use a key sanitization wrapper that masks all but the last 4 characters in any log output
- Strictly sanitize all agent output before rendering. Use **textContent** or a sanitization library, never innerHTML with agent-generated content
- Implement a strict **Content Security Policy** that blocks inline scripts and limits fetch destinations
- Keys should flow directly from the client to the LLM API endpoint — never route through your own server unless absolutely necessary

**Phase relevance:** Architecture (Phase 1). Security architecture is almost impossible to retrofit.

---

## Lessons from pixel-agents

pixel-agents (pablodelucca/pixel-agents, ~6K stars) is the closest prior art. Their documented limitations are direct warnings:

### 1. Agent-Terminal Sync Fragility
**Their problem:** "The way agents are connected to Claude Code terminal instances is not super robust and sometimes desyncs, especially when terminals are rapidly opened/closed or restored across sessions."

**Root cause:** Binding agent identity to terminal window instances rather than to the underlying process/session. Terminals are ephemeral UI constructs in VS Code — they get destroyed on panel hide, recreated on restore, and their identity is not stable.

**Our lesson:** Use the CLI process ID or session file path as the canonical agent identifier. Never rely on the UI container (terminal, panel, tab) as the source of truth for agent existence. Implement a reconciliation loop that periodically checks "which processes are actually running?" rather than trusting lifecycle events alone.

### 2. Heuristic Status Detection Misfires
**Their problem:** "Claude Code's JSONL transcript format does not provide clear signals for when an agent is waiting for user input or when it has finished its turn. The current detection is based on heuristics (idle timers, turn-duration events) and often misfires."

**Root cause:** Relying on timing-based heuristics ("no activity for 5 seconds = idle") rather than structural analysis of the conversation flow. An agent can be actively processing but not writing to the transcript for several seconds (e.g., during thinking), or it can pause briefly between sequential tool calls.

**Our lesson:**
- Parse the **tool call structure** in the event stream, not just timing. A pending tool call means the agent is working. No pending tool calls after an assistant message means it's the user's turn.
- For OpenCode specifically: investigate whether the CLI exposes machine-readable status events (not just JSONL transcripts). If it does, use those. If not, this is a feature request to make upstream.
- Accept that heuristics will never be perfect — design the UX to **degrade gracefully** when status is uncertain (show "thinking..." with reduced confidence rather than confidently showing the wrong state).

### 3. Architecture Coupling to VS Code
**Their problem:** pixel-agents is deeply coupled to VS Code's extension API (terminal creation, webview panels, file watchers). This makes it impossible to run standalone.

**Our lesson:** Design a **clean separation** between:
- **Data layer**: Reads agent events from whatever source (CLI process, WebSocket, file watcher)
- **State layer**: Maintains agent state machines, room state, character positions
- **Render layer**: Canvas rendering, animations, UI

Each layer should communicate through well-defined interfaces, not direct API calls. The data layer is the only part that should know about the host environment (VS Code, Electron, browser, etc.).

### 4. Real Bug Pattern: "Agent not visible in office"
**Their issue #162:** Agent spawned successfully in the terminal but never appeared as a character in the office view. Cause: race condition between terminal creation event and webview initialization. The webview wasn't ready to receive the "new agent" message when it was sent.

**Our lesson:** Use a **message queue with replay** for the communication between data source and visualization. If the renderer isn't ready when an event arrives, queue it. When the renderer initializes, replay all queued events. Never fire-and-forget agent lifecycle events.

---

## Performance Pitfalls

### Canvas Rendering Specifics

| Pitfall | Impact | Mitigation |
|---------|--------|------------|
| Redrawing entire canvas every frame | 50-80% wasted CPU | Dirty-region tracking; only redraw changed areas |
| Separate image per sprite frame | Draw call overhead per unique source | Single sprite atlas texture; `drawImage` with source rect |
| No off-screen canvas for static content | Recalculating tile positions every frame | Pre-composite background to off-screen canvas |
| `globalCompositeOperation` changes mid-frame | Forces GPU pipeline flush | Batch all operations using the same composite mode |
| Drawing text every frame (speech bubbles) | `fillText` is expensive | Pre-render text to off-screen canvas; cache until content changes |
| High-DPI (`devicePixelRatio > 1`) not handled | Blurry rendering on Retina/HiDPI displays | Scale canvas backing store; use CSS for display size |
| `save()`/`restore()` for every sprite | Context state stack operations add up | Minimize state changes; manually reset only what you changed |

### Isometric Specifics

| Pitfall | Impact | Mitigation |
|---------|--------|------------|
| Recalculating iso-to-screen coordinates every frame | Unnecessary math per tile | Cache screen coordinates; only recalculate on camera/zoom change |
| Sorting all objects every frame | O(n log n) sort per frame is wasteful | Use insertion-based sort (objects rarely change relative order between frames) |
| Drawing tiles outside viewport | Wasted draw calls | Calculate visible tile range from camera position; only iterate visible tiles |
| Large room sizes (32x32+) | 1000+ tiles even before furniture | Chunk-based rendering; LOD (level of detail) for distant tiles |

---

## Integration Pitfalls

### Connecting to OpenCode CLI

| Pitfall | Description | Prevention |
|---------|-------------|------------|
| **Polling JSONL files directly** | File I/O polling is slow, misses rapid updates, and doesn't scale | Use the CLI's event streaming API if available; fall back to file watching with `fs.watch`/`FileSystemObserver` only if necessary |
| **Parsing incomplete JSONL lines** | File writes aren't atomic — you can read a half-written JSON line | Buffer file reads; only parse complete lines (terminated by `\n`); handle JSON parse errors gracefully |
| **Assuming stable JSONL schema** | CLI tools change their output format between versions | Version-check the CLI on startup; use a schema adapter layer that maps raw events to your internal event model |
| **No graceful degradation when CLI is unavailable** | Blank screen or crash if OpenCode isn't running | Show an empty office with a clear "Waiting for OpenCode..." state; provide demo/simulation mode for development |
| **Race condition on startup** | Visualization starts before CLI has written its first events | Queue events; support "late join" by reading existing transcript file to reconstruct current state |
| **Tight coupling to one CLI tool** | Architecture that only works with OpenCode, can't support others | Abstract behind an `AgentDataSource` interface with methods like `getAgents()`, `onStateChange()`, `getHistory()` |

### Chat Interface Integration

| Pitfall | Description | Prevention |
|---------|-------------|------------|
| **Rendering agent output as HTML** | XSS via agent-generated content | Always use textContent or a markdown renderer with HTML sanitization |
| **Blocking UI thread with message parsing** | Large agent outputs (code blocks, diffs) freeze the UI | Parse/render messages in a Web Worker or use incremental rendering |
| **No message virtualization** | Long conversations consume unbounded memory | Virtualize the message list; only keep recent messages in DOM |
| **Conflating chat state with agent state** | Chat message list and agent activity status become entangled | Separate concerns: chat is a log of messages, agent state is current activity. They're related but independent |

---

## UX Pitfalls

### Agent Visualization

| Pitfall | Description | Prevention |
|---------|-------------|------------|
| **Status overload** | Too many distinct visual states confuse users | Limit to 5-6 clearly distinct states with high visual contrast. "Writing code" and "editing file" don't need separate animations — users don't care about the tool-call distinction |
| **Animation that obscures status** | Walk animations, transitions, and flourishes make it hard to tell what an agent is actually doing | Ensure the current activity is always visible regardless of animation state. Use persistent status indicators (icons, color coding) alongside animation |
| **No visual hierarchy among agents** | When 4+ agents are active, users can't quickly find the one that needs attention | Highlight agents that need input (pulsing, color change). Dim or desaturate idle agents. Sort/group agents by status |
| **Assuming users watch continuously** | Users will glance at the workspace, not stare at it. Important state changes will be missed | Use **notification badges**, sound cues (optional), and a **status summary bar** ("2 agents working, 1 waiting for input") visible at a glance |
| **"Cute" overriding "useful"** | The game metaphor can make it hard to take the tool seriously or extract actionable information | Every visual element must serve an informational purpose. The office is a spatial layout for agents, not decoration. If an animation doesn't communicate state, cut it |
| **No "what happened while I was away" summary** | User leaves for 30 minutes, returns, has no idea what changed | Maintain an activity log / timeline view. On return, show a summary: "Agent A completed task X. Agent B is waiting for input since 2:15 PM." |
| **Inaccessible interaction model** | Canvas-only rendering has zero accessibility | Provide keyboard navigation, screen reader text for agent states, and a fallback text-based agent list alongside the visual workspace |
| **Tiny click targets** | Isometric characters are small and overlapping | Use generous hit boxes (larger than visual sprite). When characters overlap, show a selection popup listing overlapping agents |

### Room/Layout UX

| Pitfall | Description | Prevention |
|---------|-------------|------------|
| **Forcing layout customization upfront** | New users want to see agents immediately, not design an office | Ship 3-4 pre-built room templates. Default to a sensible layout. Make customization optional and discoverable, not required |
| **Layout editor complexity** | Isometric tile editors are inherently confusing (diagonal grid, depth ambiguity) | Keep the editor simple: place furniture from a catalog, snap to grid, drag to reposition. Don't expose raw tile editing to users |
| **Room state not persisting** | User spends 10 minutes arranging furniture, refreshes, it's gone | Auto-save layout on every change. Store in localStorage with cloud sync as an upgrade path |

---

## Phase Mapping Summary

| Phase | Pitfalls to Address |
|-------|-------------------|
| **Phase 1: Core Engine** | P1 (depth sorting), P2 (game loop), P4 (render performance), P7 (vector scaling), P9 (memory leaks), P10 (security architecture) |
| **Phase 2: Integration** | P3 (status detection), P5 (reconnection), P6 (lifecycle sync), P8 (event flooding), all Integration Pitfalls |
| **Phase 3: UX Polish** | All UX Pitfalls, P8 refinement (animation smoothing) |
| **Ongoing** | P3 (heuristic improvement), P9 (memory monitoring), performance profiling |
