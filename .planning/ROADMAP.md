# Roadmap -- Office

## Overview
4 phases | 20 requirements | Quick depth

## Phases

### Phase 1: Foundation & Rendering
**Goal:** A static isometric office renders in the browser, connected to OpenCode's SSE event stream.
**Dependencies:** None
**Requirements:** RENDER-01, RENDER-02, INTEG-01, CONFIG-03
**Success Criteria:**
1. User sees an isometric office with illustrated vector art (desks, chairs, plants, whiteboards) in a browser tab
2. User can configure the OpenCode server URL and the app establishes an SSE connection to `GET /event`
3. SSE events from OpenCode are received and logged to the browser console (proving the data pipeline works end-to-end)

### Phase 2: Agent Characters
**Goal:** AI agents appear as animated characters that move, animate, and reflect real-time state from OpenCode events.
**Dependencies:** Phase 1
**Requirements:** AGENT-01, AGENT-02, AGENT-03, AGENT-04, AGENT-05, AGENT-06, INTEG-02, INTEG-03
**Success Criteria:**
1. User sees a distinct animated character spawn for each active OpenCode agent, with animation state matching the agent's activity (typing when writing files, reading when searching)
2. When an agent spawns subagents, new characters appear in the same room with a visible parent link
3. Status bubbles above each character show current activity text, and token health bars display context window usage
4. Characters pathfind around furniture to reach their assigned desks instead of walking through objects
5. Agent states (active, idle, waiting, errored, finished) are accurately detected from SSE events and reflected in character appearance

### Phase 3: Interaction & UI
**Goal:** Users can inspect agents, chat with them, view activity timelines, and navigate the office with camera controls.
**Dependencies:** Phase 2
**Requirements:** RENDER-03, UI-01, UI-02, UI-03, UI-04
**Success Criteria:**
1. User can pan and zoom the camera around the office to focus on different areas
2. User can click any agent character to open an inspect panel showing current task, activity log, and token usage
3. User can type a message in the chat interface and send it to the main agent, receiving responses in-line
4. User can view an activity timeline/waterfall showing chronological agent activity with tool calls
5. User receives sound and desktop notifications when an agent needs attention or finishes work

### Phase 4: Configuration & Polish
**Goal:** The workspace is self-contained — users can manage API keys, run demo agents, and track costs without external setup.
**Dependencies:** Phase 1, Phase 2
**Requirements:** CONFIG-01, CONFIG-02, INTEG-04
**Success Criteria:**
1. User can enter, update, and delete API keys client-side through a settings panel (keys never leave the browser)
2. User can launch simulated/demo agents that animate in the office without a live OpenCode connection
3. User can see per-agent and per-task cost tracking in the workspace (token counts, estimated cost)

## Requirement Mapping

| REQ-ID | Phase | Description |
|--------|-------|-------------|
| RENDER-01 | 1 | Isometric office with illustrated vector art style |
| RENDER-02 | 1 | Furniture and environmental objects (desks, chairs, plants, whiteboards, screens) |
| RENDER-03 | 3 | Pan and zoom camera controls |
| AGENT-01 | 2 | Distinct animated character per AI agent |
| AGENT-02 | 2 | Multiple animation states (idle, walking, typing, reading, waiting, errored) |
| AGENT-03 | 2 | BFS pathfinding around furniture to assigned desks |
| AGENT-04 | 2 | Subagent spawn in parent's room with visual parent link |
| AGENT-05 | 2 | Status bubbles showing current activity text/icons |
| AGENT-06 | 2 | Token health bars and context window usage indicators |
| INTEG-01 | 1 | SSE connection to OpenCode server via `GET /event` |
| INTEG-02 | 2 | Tool usage maps to character animations |
| INTEG-03 | 2 | Agent state detection and display (active, idle, waiting, errored, finished) |
| INTEG-04 | 4 | Per-agent and per-task cost tracking |
| UI-01 | 3 | Click-to-inspect panel (task, activity log, token usage) |
| UI-02 | 3 | Chat interface for main agent interaction |
| UI-03 | 3 | Activity timeline/waterfall view |
| UI-04 | 3 | Sound and desktop notifications |
| CONFIG-01 | 4 | BYOK API key management (client-side) |
| CONFIG-02 | 4 | Simulated/demo agent mode |
| CONFIG-03 | 1 | Configurable OpenCode server URL |

## Coverage Validation
- Total v1 requirements: 20
- Mapped to phases: 20
- Unmapped: 0

---
*Last updated: 2026-04-02 after roadmap creation*
