# Requirements -- Office

## v1 Requirements

### Rendering & Office

- [ ] **RENDER-01**: User can view an isometric office with illustrated vector art style
- [ ] **RENDER-02**: Office contains furniture and environmental objects (desks, chairs, plants, whiteboards, screens)
- [ ] **RENDER-03**: User can pan and zoom the camera around the office

### Agent Characters

- [ ] **AGENT-01**: Each AI agent appears as a distinct animated character in the office
- [ ] **AGENT-02**: Characters display multiple animation states (idle, walking, typing, reading, waiting, errored)
- [ ] **AGENT-03**: Characters pathfind around furniture using BFS to reach assigned desks
- [ ] **AGENT-04**: When an agent spawns subagents, new characters appear in the parent's room with visual parent link
- [ ] **AGENT-05**: Status bubbles float above agents showing current activity text/icons
- [ ] **AGENT-06**: Token health bars and context window usage displayed as in-world indicators above agents

### Integration & Data

- [ ] **INTEG-01**: Workspace connects to OpenCode server via SSE (`GET /event`) for real-time agent events
- [ ] **INTEG-02**: Agent tool usage maps to character animations (write file = typing, search = reading, run command = working)
- [ ] **INTEG-03**: Agent states (active, idle, waiting for input, errored, finished) are detected and displayed accurately
- [ ] **INTEG-04**: Per-agent and per-task cost tracking visible in the workspace

### UI & Interaction

- [ ] **UI-01**: User can click any agent to open an inspect panel showing current task, activity log, and token usage
- [ ] **UI-02**: User can chat with the main agent through a built-in chat interface in the workspace
- [ ] **UI-03**: Activity timeline/waterfall view shows chronological agent activity with tool calls
- [ ] **UI-04**: Sound and desktop notifications fire when an agent needs attention or finishes work

### Configuration

- [ ] **CONFIG-01**: User can enter and manage API keys client-side (BYOK)
- [ ] **CONFIG-02**: User can run the workspace with simulated/demo agents for testing and onboarding
- [ ] **CONFIG-03**: User can configure the OpenCode server URL to connect to

## v2 Requirements (Deferred)

- Pre-defined room template selection (multiple layouts to choose from)
- Companion mode layout (compact side-by-side with terminal)
- Theme settings (light/dark mode, color themes)
- Multiple room navigation
- Multiplayer/shared offices

## Out of Scope

- Office layout editor -- templates only, editor deferred
- Agent orchestration/task assignment -- CLI handles this, workspace visualizes
- Other tool integrations (Cursor, VS Code, Codex) -- OpenCode only for v1
- Historical session replay -- live monitoring is the core use case
- LLM evaluation/benchmarking -- different product category
- SaaS/cloud/multi-tenant -- local-first for v1
- Mobile app -- desktop browser only
- Pixel art style -- illustrated vector is the differentiator

## Traceability

| REQ-ID | Phase | Status |
|--------|-------|--------|
| RENDER-01 | — | Pending |
| RENDER-02 | — | Pending |
| RENDER-03 | — | Pending |
| AGENT-01 | — | Pending |
| AGENT-02 | — | Pending |
| AGENT-03 | — | Pending |
| AGENT-04 | — | Pending |
| AGENT-05 | — | Pending |
| AGENT-06 | — | Pending |
| INTEG-01 | — | Pending |
| INTEG-02 | — | Pending |
| INTEG-03 | — | Pending |
| INTEG-04 | — | Pending |
| UI-01 | — | Pending |
| UI-02 | — | Pending |
| UI-03 | — | Pending |
| UI-04 | — | Pending |
| CONFIG-01 | — | Pending |
| CONFIG-02 | — | Pending |
| CONFIG-03 | — | Pending |

---
*Last updated: 2026-04-02 after initialization*
