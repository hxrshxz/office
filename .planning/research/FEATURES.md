# Features Research

> Research conducted across: Pixel Agents (VS Code, 6K stars), AgentOffice, Agent Town (91 stars), OpenCode Monitor (35 stars), AgentOps, LangSmith, Langfuse, CrewAI Studio, Maxim AI, Arize Phoenix, OpenClaw Office.
>
> Last updated: 2026-04-02

---

## Product Landscape Summary

The market splits into two distinct categories that this project bridges:

1. **Agent Observability Platforms** (LangSmith, AgentOps, Langfuse, Maxim AI, Arize Phoenix) -- engineering dashboards with traces, metrics, cost tracking. Powerful but clinical. No spatial metaphor, no delight.

2. **Agent Visualization Workspaces** (Pixel Agents, AgentOffice, Agent Town, OpenClaw Office) -- animated virtual offices with characters representing agents. High delight, light on deep observability.

**The gap**: No product combines illustrated spatial visualization with meaningful real-time observability AND chat-based agent interaction. That's the opportunity.

---

## Table Stakes

Features that are must-have for the product to be viable. Without these, users leave immediately.

### TS-1: Real-Time Agent Activity Visualization
- **What**: Each active agent rendered as an animated character whose state reflects actual activity (idle, writing code, reading files, running commands, waiting for input).
- **Why table stakes**: This is the core promise. Pixel Agents proved the concept -- 6K stars in weeks. Every competitor (AgentOffice, Agent Town, OpenClaw Office) replicates this.
- **Complexity**: Medium. Requires state machine for character animations + data adapter to read agent activity.
- **Reference**: Pixel Agents watches Claude Code's JSONL transcript files; Agent Town uses WebSocket to OpenClaw gateway.

### TS-2: Multi-Agent Awareness
- **What**: Support visualizing multiple concurrent agent sessions. Each agent = one character at one desk.
- **Why table stakes**: Power users run 2-5 agents simultaneously. Pixel Agents, Agent Town, AgentOffice all support this. Single-agent-only would be a dealbreaker.
- **Complexity**: Low-Medium. State management for N agents, desk assignment logic.

### TS-3: Agent State Indicators
- **What**: Clear visual feedback for agent states: active/working, idle, waiting for user input, errored/failed, finished.
- **Why table stakes**: Both Pixel Agents (speech bubbles, animation states) and observability tools (AgentOps session status, LangSmith trace status) treat this as fundamental. Users need to glance and know what's happening.
- **Complexity**: Low. Map agent status enum to character animation state + visual indicator (bubble, icon, color).

### TS-4: Click-to-Inspect Agent Detail Panel
- **What**: Click an agent character to open a side panel showing: current task, recent activity log, model info, token/cost usage.
- **Why table stakes**: Every observability tool has drill-down. AgentOps has "Session Drilldown." LangSmith has hierarchical trace view. Pixel Agents roadmap lists "Deep inspection." Agent Town has chat panels per worker. Without this, the visualization is purely decorative.
- **Complexity**: Medium. Requires pulling structured data from agent runtime and rendering in a panel UI.

### TS-5: Chat Interface for Agent Interaction
- **What**: Send messages/prompts to agents directly from the workspace. Not just monitoring -- bidirectional communication.
- **Why table stakes**: Agent Town lets you "walk up and talk" to workers. OpenCode Monitor supports messaging. This is what separates a monitoring tool from a workspace. Users need to give instructions without switching to a terminal.
- **Complexity**: Medium. Requires message routing to agent runtime (e.g., OpenCode REST API).

### TS-6: Pre-defined Room/Office Templates
- **What**: Ship with ready-to-use room layouts so users get value immediately without designing a space.
- **Why table stakes**: Pixel Agents ships a default office. AgentOffice has a pre-built layout. Zero-config first experience is critical. Nobody wants to design a room before seeing their agents work.
- **Complexity**: Low. Design + export a few JSON layout templates.

### TS-7: Web-Based Access
- **What**: Runs in a browser. Not locked to VS Code or a specific editor.
- **Why table stakes**: Pixel Agents is VS Code-only (its biggest limitation per reviews). Agent Town runs at localhost:3000. OpenCode Monitor is a desktop app. A web-based approach is strictly more accessible.
- **Complexity**: Low (it's the default architecture choice). The differentiator is choosing web over extension.

### TS-8: Sound/Desktop Notifications
- **What**: Audio or system notification when an agent finishes, errors, or needs approval.
- **Why table stakes**: Pixel Agents has optional chime on turn completion. OpenCode Monitor has desktop notifications. Users run agents in background -- they need interrupts.
- **Complexity**: Low. Browser Notification API + optional audio.

---

## Differentiators

Features that set this product apart from alternatives and create competitive advantage.

### D-1: Illustrated Isometric Art Style (NOT Pixel Art)
- **What**: Modern vector isometric illustration style -- clean, professional, distinctive. Think Monument Valley meets Slack's illustration style, not retro pixel art.
- **Why differentiating**: Every single competitor (Pixel Agents, AgentOffice, Agent Town, OpenClaw Office) uses pixel art. It's becoming a saturated aesthetic. A polished isometric vector style is visually distinct, more accessible to non-developer audiences, and signals higher production quality.
- **Complexity**: High. Requires professional illustration work for characters, furniture, room elements. But it's a one-time art investment that creates lasting brand identity.
- **Depends on**: Asset pipeline for isometric sprites/SVGs.

### D-2: Token Health Bars & Context Window Visualization
- **What**: In-world visual representation of each agent's token usage, context window fill level, and rate limit status. Rendered as game-like health/mana bars above or near the character.
- **Why differentiating**: AgentOps and LangSmith track tokens in dashboards. Pixel Agents' roadmap lists "token health bars" but hasn't shipped them. No product shows token economics as spatial, glanceable in-world indicators.
- **Complexity**: Medium. Requires reading token usage from agent runtime + rendering as in-world UI overlay.
- **Depends on**: TS-4 (agent data pipeline).

### D-3: BYOK (Bring Your Own Key) Architecture
- **What**: Users provide their own API keys for LLM providers. No proxy, no stored keys on server.
- **Why differentiating**: Most observability tools (LangSmith, AgentOps) are SaaS with their own accounts. Pixel Agents connects to local Claude Code. BYOK for a web workspace means zero vendor lock-in + privacy.
- **Complexity**: Low-Medium. Secure key handling in browser (never sent to your server), passed through to agent runtime.

### D-4: Agent Activity Timeline / Waterfall View
- **What**: Within the inspect panel, show a temporal waterfall of agent actions (tool calls, LLM calls, file operations) similar to AgentOps' Session Waterfall or Chrome DevTools network tab.
- **Why differentiating**: This bridges the gap between "fun visualization" and "serious observability." Pixel Agents has zero observability depth. AgentOps has this but no spatial metaphor. Combining both is unique.
- **Complexity**: Medium-High. Requires structured event logging from agent runtime + timeline rendering component.
- **Depends on**: TS-4 (inspect panel), agent runtime event stream.

### D-5: Sub-Agent Visualization with Parent Links
- **What**: When an agent spawns sub-agents (e.g., via Task tool), new characters appear with a visible connection to the parent. Think: org chart rendered spatially.
- **Why differentiating**: Pixel Agents supports this ("Task tool sub-agents spawn as separate characters linked to their parent"). It's a feature users explicitly love. Agent Town has Workers vs Agents distinction. Making this first-class with visual hierarchy is a strong differentiator.
- **Complexity**: Medium. Requires detecting sub-agent spawn events + rendering linked characters + connection visualization.
- **Depends on**: TS-1 (agent visualization), TS-2 (multi-agent).

### D-6: Room Templates with Thematic Purpose
- **What**: Beyond generic offices -- rooms that map to workflows: "War Room" (debugging), "Library" (research), "Lab" (experimentation), "Bullpen" (parallel tasks). Each room has different furniture/ambience but the layout is pre-designed.
- **Why differentiating**: Pixel Agents has one office. AgentOffice has one office. Agent Town has one office. Nobody offers thematic rooms that map to developer mental models.
- **Complexity**: Medium. Art + design work per room template. No additional code complexity beyond the base room system.
- **Depends on**: TS-6 (room templates), D-1 (art style).

### D-7: Cost Tracking Dashboard
- **What**: Aggregate and per-agent cost tracking for LLM API usage. Show spend over time, cost per task, model comparison.
- **Why differentiating**: AgentOps and LangSmith have cost dashboards. No visualization workspace does. Combining spatial fun with financial awareness is powerful for teams watching budgets.
- **Complexity**: Medium. Requires token-to-cost mapping per model provider + aggregation + chart rendering.
- **Depends on**: TS-4 (agent data pipeline).

### D-8: Companion Mode (Side-by-Side with Terminal)
- **What**: Designed to run alongside OpenCode CLI in a browser window/tab. Not replacing the terminal but augmenting it with spatial context.
- **Why differentiating**: Pixel Agents is an in-editor panel. OpenCode Monitor is a separate desktop app. Explicitly designing for companion usage (responsive layout, minimal footprint, always-on-top option) is a UX choice competitors haven't optimized for.
- **Complexity**: Low. Responsive layout design + optional compact mode.

### D-9: Customizable Character Appearances
- **What**: Users can choose from a diverse set of character designs, or eventually upload custom character assets.
- **Why differentiating**: Pixel Agents has 6 characters. AgentOffice has fixed sprites. Offering meaningful character customization (roles, accessories, colors) adds personality and user attachment.
- **Complexity**: Low for selection from presets. High for custom upload pipeline.

---

## Anti-Features

Things to deliberately NOT build, and why.

### AF-1: Office Layout Editor (v1)
- **What NOT to build**: A drag-and-drop room designer where users place individual desks, walls, and furniture.
- **Why not**: Pixel Agents and AgentOffice both ship layout editors. Users spend time decorating instead of working. It's a creativity trap that delays time-to-value. Pre-defined room templates (TS-6) deliver the same spatial variety without the design burden. Consider for v2+ only if there's strong demand.
- **Build instead**: TS-6 (pre-defined room templates) with a simple room selector.

### AF-2: Agent Orchestration / Task Assignment
- **What NOT to build**: Workflow builder, task queue management, or the ability to create/assign agent tasks from the workspace UI.
- **Why not**: CrewAI Studio, Agent Town, and AgentOffice all have task assignment. But this product is a companion view for OpenCode CLI, not a replacement for it. Orchestration belongs in the CLI/terminal. Building orchestration creates scope creep and competes with the agent runtime itself.
- **Build instead**: TS-5 (chat interface) for lightweight interaction. Let the terminal handle complex orchestration.

### AF-3: Framework-Specific Deep Integration (v1)
- **What NOT to build**: Custom adapters for LangChain, CrewAI, AutoGen, etc.
- **Why not**: AgentOps integrates with 400+ frameworks. LangSmith is LangChain-native. Building broad framework support is a massive maintenance burden. v1 should target OpenCode CLI exclusively and nail that integration perfectly.
- **Build instead**: One excellent OpenCode adapter. Design the adapter interface to be extensible for future framework support.

### AF-4: Historical Session Replay
- **What NOT to build**: "Time travel" replay of past agent sessions (like AgentOps' session replay).
- **Why not**: Requires persistent storage, timeline scrubbing UI, and state reconstruction. High complexity, moderate value for a companion view. Live monitoring is the core use case.
- **Build instead**: D-4 (activity timeline) for the current session only. Consider replay in v2+.

### AF-5: LLM Evaluation / Benchmarking
- **What NOT to build**: Quality evaluation, automated testing, LLM-as-a-judge, A/B testing.
- **Why not**: LangSmith and Maxim AI own this space with deep evaluation suites. It's not aligned with the spatial visualization concept. Trying to compete on evaluation is a losing battle.
- **Build instead**: Nothing. This is a different product category.

### AF-6: SaaS / Cloud-Hosted Version (v1)
- **What NOT to build**: Multi-tenant cloud deployment, user accounts, billing.
- **Why not**: v1 is single-user, local-first. BYOK architecture means no server-side key management. Cloud adds auth, billing, compliance, and infrastructure complexity. Ship local-first, validate demand, then consider cloud.
- **Build instead**: Local web server (localhost) that users run alongside their development environment.

### AF-7: Mobile App / Responsive Mobile View
- **What NOT to build**: Mobile-optimized layout or native mobile app.
- **Why not**: The isometric workspace is inherently a desktop experience. Mobile development doubles the frontend effort. The target user is sitting at a desk coding.
- **Build instead**: Desktop-optimized responsive layout for various monitor sizes (companion mode).

### AF-8: Pixel Art Style
- **What NOT to build**: Pixel art characters or retro 8-bit aesthetics.
- **Why not**: Pixel art is now the default in this space (Pixel Agents, AgentOffice, Agent Town, OpenClaw Office all use it). Using pixel art makes this product look like a clone. The illustrated isometric style IS the visual differentiator.
- **Build instead**: D-1 (illustrated isometric art style).

---

## Feature Dependencies

```
TS-7 (Web-Based) ─────────────────────────── Foundation for everything
  |
  ├── TS-6 (Room Templates) ──────────────── Requires art assets
  |     |
  |     └── D-6 (Thematic Rooms) ─────────── Extension of room templates
  |
  ├── TS-1 (Agent Activity Visualization) ── Core rendering engine
  |     |
  |     ├── TS-2 (Multi-Agent) ───────────── Multiple agents in scene
  |     |     |
  |     |     └── D-5 (Sub-Agent Links) ──── Parent-child relationships
  |     |
  |     ├── TS-3 (State Indicators) ──────── Visual states on characters
  |     |     |
  |     |     └── D-2 (Token Health Bars) ── In-world metrics overlay
  |     |
  |     └── TS-8 (Notifications) ─────────── Triggered by state changes
  |
  ├── TS-4 (Inspect Panel) ──────────────── Agent data pipeline
  |     |
  |     ├── D-4 (Activity Timeline) ──────── Temporal event view
  |     |
  |     └── D-7 (Cost Dashboard) ─────────── Aggregated cost data
  |
  ├── TS-5 (Chat Interface) ─────────────── Message routing to agents
  |
  ├── D-1 (Isometric Art Style) ─────────── Art direction (parallel track)
  |
  ├── D-3 (BYOK) ────────────────────────── Key management architecture
  |
  ├── D-8 (Companion Mode) ──────────────── Layout/UX design
  |
  └── D-9 (Character Customization) ─────── Character asset pipeline
```

### Critical Path
1. **TS-7** (web foundation) + **D-1** (art style) can be developed in parallel
2. **TS-1** (core visualization) depends on both the rendering engine and having character art
3. **TS-4** (inspect panel) + **TS-5** (chat) are the two major data integration pieces
4. Everything else layers on top

---

## Complexity Estimates

| ID | Feature | Complexity | Effort Estimate | Notes |
|----|---------|-----------|----------------|-------|
| **TS-1** | Agent Activity Visualization | Medium | 2-3 weeks | State machine + isometric rendering engine + agent adapter |
| **TS-2** | Multi-Agent Awareness | Low-Medium | 1 week | Extends TS-1 with agent registry |
| **TS-3** | Agent State Indicators | Low | 3-5 days | Animation states + visual overlays |
| **TS-4** | Click-to-Inspect Panel | Medium | 1-2 weeks | Data pipeline + panel UI + agent runtime integration |
| **TS-5** | Chat Interface | Medium | 1-2 weeks | Message routing + chat UI + agent runtime API |
| **TS-6** | Room Templates | Low | 3-5 days | JSON templates + room selector UI (once art exists) |
| **TS-7** | Web-Based Access | Low | Baseline | Architecture choice, not a feature to build |
| **TS-8** | Notifications | Low | 2-3 days | Browser Notification API + audio |
| **D-1** | Isometric Art Style | High | 3-4 weeks | Professional illustration: characters, furniture, rooms. Parallel art track. |
| **D-2** | Token Health Bars | Medium | 1 week | Requires token data from runtime + in-world rendering |
| **D-3** | BYOK Architecture | Low-Medium | 3-5 days | Secure browser-side key storage + passthrough |
| **D-4** | Activity Timeline | Medium-High | 2-3 weeks | Event stream parsing + waterfall/timeline UI component |
| **D-5** | Sub-Agent Visualization | Medium | 1-2 weeks | Spawn detection + linked character rendering |
| **D-6** | Thematic Room Templates | Medium | 1-2 weeks | Art per room + template definitions |
| **D-7** | Cost Dashboard | Medium | 1-2 weeks | Token-to-cost mapping + charts |
| **D-8** | Companion Mode | Low | 3-5 days | Responsive layout + compact view |
| **D-9** | Character Customization | Low-High | 3 days (presets) to 2 weeks (custom upload) | Depends on scope |

---

## Key Insights from Research

1. **The pixel-art virtual office genre is exploding** -- Pixel Agents (6K stars), Agent Town (91 stars), AgentOffice, OpenClaw Office, agents-in-the-office all launched in Feb-Mar 2026. There's clear demand, but the space is crowded with similar pixel-art implementations.

2. **Nobody has bridged the visualization/observability gap** -- Fun workspace tools have zero metrics depth. Serious observability tools (LangSmith, AgentOps) have zero spatial metaphor. The product that combines both wins a unique position.

3. **Chat interaction is the wedge** -- The jump from "monitoring" to "workspace" happens when you can talk to agents, not just watch them. Agent Town figured this out with walk-up-and-talk. This product should make chat-based interaction first-class.

4. **Art style is the brand** -- In a sea of pixel art, illustrated isometric is immediately distinctive. This is both the biggest investment and the biggest moat -- nobody can clone the art overnight.

5. **OpenCode-first is strategically sound** -- Pixel Agents targets Claude Code. Agent Town targets OpenClaw. Targeting OpenCode CLI with a dedicated companion view fills a gap and builds on a growing open-source ecosystem (OpenCode Monitor has 35 stars with 60 contributors).

6. **Scope discipline is critical** -- Every project in this space has an ambitious roadmap (VR, multiplayer, plugin systems, marketplace). The ones that succeed are the ones that ship a tight v1. This product should resist the urge to build an orchestration platform.
