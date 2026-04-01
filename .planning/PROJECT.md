# Office -- AI Agent Workspace

## What This Is

A web-based isometric workspace that visualizes AI coding agents as animated characters in a modern illustrated office. Instead of watching agent activity scroll by in a terminal, you see agents walk to their desks, type code, spawn subagents in rooms, and display real-time status -- a companion view that makes AI orchestration visible and delightful.

Think "The Sims" meets developer tooling. The office metaphor maps directly to agent hierarchy: rooms contain teams, main agents sit at primary desks, and subagents appear when work is assigned.

## Core Value

**Make AI agent activity visible, understandable, and enjoyable.** The ONE thing that must work: when an AI agent is doing something, you can see it happening in the office -- animated, labeled, and alive.

## Who It's For

AI power users and developers who already work with AI coding agents (OpenCode, Claude Code, Cursor, etc.) and want a visual companion that shows what their agents are actually doing.

## How It Works

### The Office

- Pre-defined room templates (office layouts users can select from)
- Each room represents a workspace for a main agent and its subagents
- Modern illustrated isometric style (vector art, clean lines -- NOT pixel art)
- Rooms contain desks, whiteboards, status boards, and environmental details

### The Agents

- **Real agents:** Connected to OpenCode (v1) via log/transcript watching or event stream (TBD after research)
- **Simulated agents:** Virtual agents for demos, testing, and onboarding
- Each agent is an animated character with states: idle, walking, typing, reading, conferring, waiting
- Subagents spawn as new characters inside the parent agent's room when work is delegated
- Status bubbles, progress indicators, and task labels float above agents

### Interaction Model

- **Companion view:** Runs alongside the OpenCode CLI in a browser tab
- **Click to inspect:** Click any agent to see current task, logs, output in a side panel
- **Chat interface:** Talk to the main agent directly from the workspace UI
- **Status at a glance:** Floating indicators show what every agent is doing without clicking

### Integration (v1: OpenCode)

- Connects to OpenCode to detect agent spawning, task assignment, tool usage, and completion
- Integration method TBD -- will research what OpenCode exposes (JSONL transcripts, WebSocket events, or file watching)
- Reference: pixel-agents (github.com/pablodelucca/pixel-agents) watches Claude Code's JSONL transcript files
- Future integrations: VS Code, Cursor, Codex, and other AI coding tools

### Technical

- **Platform:** Web browser (React-based SPA)
- **Rendering:** Canvas 2D or WebGL for isometric rendering with character animations
- **Auth model:** BYOK (Bring Your Own Key) for API keys
- **Users:** Single user for v1, multiplayer/shared offices later

## Inspiration & References

- **pixel-agents** (github.com/pablodelucca/pixel-agents) -- VS Code extension that visualizes Claude Code agents as pixel art characters in an office. Key inspiration for concept, but differs in: web-based (not VS Code), illustrated vector style (not pixel art), room-based hierarchy, and OpenCode integration
- The image reference: isometric office with multiple workers, break rooms, manager offices -- this spatial metaphor for agent hierarchy

## Requirements

### Validated

(None yet -- ship to validate)

### Active

- [ ] Isometric office rendering with illustrated vector art style
- [ ] Animated agent characters with multiple states (idle, typing, reading, walking, waiting)
- [ ] Room-based layout with pre-defined templates
- [ ] Real-time agent activity tracking from OpenCode
- [ ] Subagent visualization (spawn in parent's room)
- [ ] Click-to-inspect agent detail panel
- [ ] Chat interface for main agent interaction
- [ ] Status bubbles and progress indicators
- [ ] BYOK API key management
- [ ] Simulated agent mode for demos/testing

### Out of Scope

- Pixel art style -- deliberately choosing modern illustrated isometric
- VS Code extension -- this is a standalone web app
- Multi-user/multiplayer -- deferred to post-v1
- Office layout editor -- templates only for v1, editor later
- Integration with Cursor/VS Code/Codex -- v1 is OpenCode only
- Mobile support -- desktop browser only for v1

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Web app over VS Code extension | Broader reach, no IDE dependency, simpler deployment | Pending |
| Illustrated vector over pixel art | Modern aesthetic, differentiates from pixel-agents | Pending |
| Pre-defined rooms over layout editor | Reduce v1 scope, editor comes later | Pending |
| OpenCode first | User's primary tool, research integration path | Pending |
| Companion view (not replacement) | CLI remains primary interface, workspace adds visibility | Pending |
| BYOK model | No backend infrastructure needed for v1, users control costs | Pending |

## Constraints

- Must run in modern browsers without plugins
- Must work alongside OpenCode CLI without interfering
- Integration method depends on what OpenCode exposes (requires research)
- Single developer building this

---
*Last updated: 2026-04-02 after initialization*
