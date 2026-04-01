# Research Summary

## Project
Web-based isometric workspace that visualizes AI coding agents as animated characters in a modern illustrated office. Connects to OpenCode server via SSE, renders an isometric Canvas 2D scene, and provides chat-based agent interaction — bridging the gap between "fun visualization" tools and serious observability platforms.

## Stack Recommendation
- **React 19.2 + TypeScript 5.7** — SPA, no framework (no SSR/routing needed)
- **Canvas 2D** (custom isometric engine) — proven by pixel-agents, sufficient for <50 entities
- **Zustand v5** — works both inside React and from the game loop via `getState()`
- **Vite 8** (Rolldown) — 10-30x faster builds, single dev/prod pipeline
- **Tailwind CSS v4 + shadcn/ui** — copy-paste components, zero design-system lock-in
- **Framer Motion 12** — UI panel transitions
- **Vitest 4 + Playwright** — unit/integration + E2E
- **pnpm 9** — package manager
- **SSE via OpenCode `GET /event`** — real-time agent events; REST for on-demand data

## Feature Priorities

### Table Stakes (must ship)
- Real-time agent activity visualization (character animations reflect actual tool use)
- Multi-agent support (one character per OpenCode session)
- Agent state indicators (active, idle, waiting, errored, finished)
- Click-to-inspect panel (current task, activity log, token usage)
- Chat interface for bidirectional agent interaction
- Pre-defined room templates (zero-config first experience)
- Web-based access (not locked to VS Code)
- Sound/desktop notifications on agent events

### Differentiators (competitive advantage)
- Illustrated isometric art style (every competitor uses pixel art — this is the brand moat)
- Token health bars & context window visualization (in-world, glanceable)
- Activity timeline/waterfall view (bridges visualization + observability)
- Sub-agent visualization with parent links
- Cost tracking dashboard (per-agent, per-task)
- Companion mode (side-by-side with terminal, compact layout)
- BYOK architecture (keys stay client-side, no vendor lock-in)

### Anti-Features (do NOT build)
- Office layout editor in v1 (creativity trap — ship templates instead)
- Agent orchestration / task assignment (that's the CLI's job)
- Framework-specific adapters (OpenCode-only in v1; extensible interface for later)
- Historical session replay (live monitoring is the core use case)
- LLM evaluation / benchmarking (different product category)
- SaaS / cloud / multi-tenant (local-first for v1)
- Mobile app (desktop-only use case)
- Pixel art (saturated aesthetic — illustrated style is the differentiator)

## Architecture Overview
The app is a standalone SPA with three decoupled layers: an **Integration Layer** (SSE client connecting to OpenCode server, normalizing events), a **State Manager** (Zustand stores shared between React UI and Canvas engine), and an **Isometric Engine** (Canvas 2D game loop with sprite rendering, BFS pathfinding, and character FSM — zero React imports). React handles all non-canvas UI (panels, chat, inspector) as DOM overlays. Data flows one way: OpenCode SSE events → state manager → both engine and React UI react independently.

## Build Order
1. **Foundation** — Vite scaffold, Zustand stores, OpenCode SSE client (test with `opencode serve` immediately)
2. **Rendering Core** — Isometric math, game loop (rAF + delta time), tile renderer, static room loader
3. **Characters** — Sprite loader, character renderer, BFS pathfinding, character FSM, wire SSE events to animations
4. **Interaction** — Hit testing (click → iso coords → entity), inspector panel, chat interface, camera controls
5. **Polish** — Connection manager, BYOK settings, speech bubbles, multiple room templates, notifications, spawn/despawn effects

## Critical Risks
1. **Isometric depth sorting breaks with moving characters** — Use `(isoX + isoY)` sort key with tie-breaking; test characters walking full circles around all furniture
2. **Game loop pegs CPU on idle/background tabs** — Dirty-flag rendering, `visibilitychange` pause, clamp delta-time to 100ms max
3. **Heuristic status detection misfires** — Use tool-call type as primary signal (not idle timers); show "status uncertain" after 30s staleness
4. **Canvas 2D performance death by draw calls** — Pre-render static layers to off-screen canvas; viewport culling; benchmark early with max furniture + agents
5. **SSE reconnection drops/duplicates events** — Exponential backoff reconnect; full state snapshot on reconnect instead of replaying missed events

## Key Insight
No product today combines spatial agent visualization with real observability depth. The pixel-art office genre is exploding but every entry is shallow — fun to watch, useless for debugging. The winning move is to bridge that gap: an illustrated (not pixel art) isometric workspace that makes agent state *glanceable* while providing drill-down observability (timelines, token metrics, cost tracking) that serious users actually need. Art style is the moat; observability depth is the wedge.
