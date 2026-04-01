# Stack Research: Isometric Web-Based AI Agent Visualization Workspace

> **Research Date:** April 2, 2026
> **Project Type:** Greenfield isometric 2D/2.5D web application with animated characters, real-time data integration, and chat interfaces
> **Reference Project:** [pixel-agents](https://github.com/pablodelucca/pixel-agents) (React 19 + Canvas 2D + Vite + TypeScript)

---

## Recommended Stack

### Core Framework

**React 19.x (`react@^19.2.0`) + TypeScript 5.x**

| Detail | Value |
|--------|-------|
| Latest stable | `react@19.2.4` (patched), `react@19.2.0` (feature release, Oct 2025) |
| TypeScript | `typescript@^5.7` (TS 6.0 is in beta as of Feb 2026, not yet stable) |
| Confidence | **High** |

**Rationale:**
- React 19 is the industry standard for component-driven UIs in 2026. The reference project (pixel-agents) uses React 19 successfully for this exact use case.
- React 19.2 adds `useEffectEvent`, `Activity` (keep-alive), and `cacheSignal` — useful for managing agent lifecycle and preserving canvas state when switching views.
- The ecosystem around React (shadcn/ui, Zustand, Framer Motion) is unmatched for building the non-canvas UI layer (chat panels, inspectors, overlays).
- TypeScript 5.x is stable and well-supported. Avoid TS 6.0 beta for production.

**Why NOT Next.js / Remix / Astro:**
- This is a single-page application, not a content site. No SSR, no routing, no SEO. A framework would add complexity with zero benefit.
- The app runs as a companion view (VS Code webview, Electron panel, or standalone browser tab). SPA architecture is the correct fit.

---

### Rendering Engine

**Canvas 2D API (native) + custom isometric engine**

| Detail | Value |
|--------|-------|
| Rendering | HTML5 Canvas 2D Context |
| React integration | Canvas managed outside React reconciler (imperative game loop) |
| Confidence | **High** |

**Rationale:**
- pixel-agents proves this architecture works: a lightweight game loop with Canvas 2D rendering, BFS pathfinding, and character state machines. Their codebase has 5.8k+ stars and runs smoothly.
- Isometric tile rendering is fundamentally simple math (dimetric projection: `screenX = (tileX - tileY) * tileWidth/2`, `screenY = (tileX + tileY) * tileHeight/2`). A custom engine for this is ~200-400 lines of core code. No framework needed.
- Canvas 2D is sufficient for illustrated vector-style sprites rendered as pre-exported PNGs. WebGL is overkill for a workspace with <50 animated entities.
- The canvas runs its own requestAnimationFrame loop, completely decoupled from React's reconciliation. React manages UI overlays (panels, chat, menus) as DOM elements positioned over the canvas.

**Why NOT PixiJS v8:**
- PixiJS v8.17.1 is excellent for complex 2D games (WebGPU/WebGL rendering, advanced batching, 410k weekly downloads). However:
  - It adds ~350KB to the bundle for features we won't use (filters, advanced blending, particle systems, WebGPU renderer).
  - The `@pixi/react` bridge (v8.0.5, 53k weekly downloads) adds another abstraction layer that can fight with our game loop.
  - For <50 sprites with simple frame-based animations on a static isometric grid, Canvas 2D is faster to implement, easier to debug, and has zero dependency risk.
  - pixel-agents validates this: they ship a production Canvas 2D renderer without PixiJS.
- **Escape hatch:** If requirements grow (100+ agents, particle effects, complex shaders), migrating to PixiJS v8 is straightforward since both use the same Canvas/WebGL primitives. Design the rendering interface to be swappable.

**Why NOT Phaser:**
- Phaser is a full game engine (physics, audio, scenes, input systems). This project needs ~10% of what Phaser offers. The overhead (bundle size, learning curve, opinionated architecture) isn't justified for a visualization workspace.

---

### Character Animation

**Sprite sheet frame animation (custom) + Lottie for UI micro-animations**

| Detail | Value |
|--------|-------|
| Character sprites | Pre-rendered sprite sheets (PNG), frame-based animation via Canvas 2D |
| UI animations | `@lottiefiles/dotlottie-react@^0.18.8` for micro-interactions |
| Transition animations | `motion@^12.38.0` (Framer Motion) for panel/overlay transitions |
| Confidence | **High** (sprites), **Medium** (Lottie — may not be needed in v1) |

**Rationale:**
- Illustrated vector characters are designed in tools like Figma/Illustrator, exported as sprite sheets (idle, walk-N/S/E/W, type, read, wait — ~8-12 states, 4-8 frames each). This is the standard approach for 2D character animation in web apps.
- Canvas 2D `drawImage()` with source rectangle clipping is the most performant way to animate sprite sheets. No library needed.
- pixel-agents uses exactly this approach: sprite sheets with a character state machine (idle -> walk -> type/read).
- Lottie (`@lottiefiles/dotlottie-react`) is useful for UI flourishes (loading indicators, success animations, notification badges) but is not needed for the core character system.

**Why NOT Spine 2D:**
- Spine is a skeletal animation tool ($70-350 license per seat) designed for complex character rigs with bone hierarchies, IK, mesh deformation. It's ideal for games with hundreds of unique character animations.
- Our characters have a fixed set of states (~10) with short loops (~4-8 frames). Sprite sheets are simpler, faster, and free.
- Spine's runtime (`@esotericsoftware/spine-webgl@4.2.108`) adds WebGL dependency and significant complexity for no benefit at our scale.

---

### State Management

**Zustand v5 (`zustand@^5.0.12`)**

| Detail | Value |
|--------|-------|
| Latest stable | `zustand@5.0.12` (Mar 2026) |
| Weekly downloads | 30.7M |
| Bundle size | ~2.9KB gzipped |
| Confidence | **High** |

**Rationale:**
- Zustand is the consensus choice for React state management in 2026. It is the #1 recommended library across every comparison article from the last year.
- Flux-style stores map perfectly to agent state: `useAgentStore`, `useWorkspaceStore`, `useChatStore`. Each store is independent, testable, and subscribable from both React components and the Canvas game loop.
- Zustand works outside React (vanilla `subscribe()`), which is critical: the Canvas rendering loop needs to read agent state without triggering React re-renders.
- The `subscribeWithSelector` middleware enables fine-grained subscriptions — the canvas only re-renders when agent positions/states change, not when chat messages update.
- `persist` middleware handles saving workspace layouts to localStorage.
- Devtools middleware integrates with Redux DevTools for debugging agent state transitions.

**Why NOT Jotai:**
- Jotai's atomic model is better for deeply nested, interdependent state (like form builders). Agent state is naturally store-shaped (a map of agent IDs to agent objects), not atom-shaped.
- Jotai atoms live inside React's component tree, making it harder to access state from the Canvas game loop without extra plumbing.

**Why NOT Redux Toolkit:**
- Redux adds ~11KB + boilerplate for features (middleware chaining, normalized entities, sagas) that don't apply here. Zustand does everything this project needs in 2.9KB.

---

### Real-time Communication

**File-system polling (v1) + SSE upgrade path (v2)**

| Detail | Value |
|--------|-------|
| v1 approach | JSONL file watching (matching pixel-agents architecture) |
| v2 approach | Server-Sent Events (SSE) via native `EventSource` API |
| Libraries | None required for v1; `eventsource-parser` for v2 SSE parsing |
| Confidence | **High** (v1 file polling), **Medium** (v2 SSE — depends on agent API design) |

**Rationale:**
- **v1 (File Polling):** pixel-agents watches Claude Code's JSONL transcript files to track agent activity. This is the proven approach for a companion view alongside CLI agents. No server needed — the extension/app reads files directly.
  - VS Code extension: use `vscode.workspace.createFileSystemWatcher`
  - Electron app: use `fs.watch` / `chokidar`
  - Browser app: requires a thin local server to bridge file system access
- **v2 (SSE):** When the product expands beyond local file watching (remote agents, multi-user, cloud deployment), SSE is the right choice:
  - SSE is unidirectional (server -> client), which matches the "agent broadcasts events, client displays them" pattern perfectly.
  - SSE auto-reconnects, works through proxies, and requires no special server infrastructure (unlike WebSockets).
  - The agent monitoring use case is fundamentally read-heavy: dozens of status updates per second, rarely any client-to-server commands.

**Why NOT WebSockets:**
- WebSockets are bidirectional. The primary data flow here is server->client (agent events). The small amount of client->server communication (start agent, send chat message) works fine over regular HTTP POST requests.
- WebSockets require connection management, heartbeats, reconnection logic, and don't work through all proxies. SSE handles all of this natively.
- For the chat interface specifically: chat messages are sent via HTTP POST, responses stream back via SSE. This is the exact pattern used by every major AI chat product (ChatGPT, Claude, etc.).

---

### UI Components

**shadcn/ui + Tailwind CSS v4 + Framer Motion**

| Detail | Value |
|--------|-------|
| Component library | `shadcn/ui` (latest, copy-paste model — no version pinning) |
| CSS framework | `tailwindcss@^4.1` (CSS-native config, no `tailwind.config.js`) |
| Animation | `motion@^12.38.0` (Framer Motion) for UI transitions |
| Icons | `lucide-react@latest` |
| Confidence | **High** |

**Rationale:**
- shadcn/ui is the default UI component system for React + Tailwind projects in 2026. It provides accessible, well-designed components (Dialog, Sheet, ScrollArea, Tabs, Tooltip, Command) that map directly to our UI needs:
  - **Chat interface:** ScrollArea + custom message components
  - **Agent inspector:** Sheet (slide-over panel) with Tabs for different views
  - **Command palette:** Command component for quick actions
  - **Notifications:** Toast for agent status updates
- shadcn/ui is copy-paste, not a dependency. Components live in your codebase and are fully customizable. No version lock-in, no breaking updates.
- Tailwind CSS v4 is a complete rewrite with CSS-native configuration, 2-10x faster builds, and full shadcn/ui compatibility.
- Framer Motion (now `motion@12.x`) handles panel slide-ins, chat message animations, and layout transitions. 43.7M weekly downloads — it's the standard.

**Why NOT Material UI / Ant Design / Chakra:**
- These are opinionated design systems that impose their visual language. This project has a custom illustrated aesthetic — the UI layer needs to complement the isometric canvas, not fight it.
- Bundle size: MUI adds 200-500KB depending on usage. shadcn/ui adds only what you use (tree-shakeable, copied into your codebase).

---

### Build Tools

**Vite 8 (`vite@^8.0.0`) + `@vitejs/plugin-react@^6.0.0`**

| Detail | Value |
|--------|-------|
| Latest stable | `vite@8.0.0` (Mar 12, 2026) |
| React plugin | `@vitejs/plugin-react@6.0.0` (uses Oxc, drops Babel dependency) |
| Bundler | Rolldown (Rust-based, unified dev+prod, 10-30x faster than Rollup) |
| Confidence | **High** |

**Rationale:**
- Vite 8 is the most significant release since Vite 2. It replaces the dual-bundler architecture (esbuild dev + Rollup prod) with Rolldown, a single Rust-based bundler. Benefits:
  - 10-30x faster production builds (Linear: 46s -> 6s)
  - Single transformation pipeline = no more "works in dev, breaks in prod" inconsistencies
  - Most existing Vite plugins work without modification (Rolldown uses the same plugin API as Rollup)
- `@vitejs/plugin-react` v6 uses Oxc for React Refresh transforms, dropping Babel entirely. Smaller install, faster transforms.
- Browser console forwarding (`server.forwardConsole`) pipes browser errors to the terminal — especially useful during development with coding agents.
- Built-in TypeScript path alias resolution (`resolve.tsconfigPaths`) eliminates the need for alias plugins.
- Vite is what pixel-agents uses. Ecosystem alignment matters.

**Why NOT Webpack / Turbopack:**
- Webpack is legacy for new projects in 2026. Slower, more complex configuration, larger ecosystem debt.
- Turbopack is tightly coupled to Next.js. Not suitable for standalone SPA builds.

---

### Testing

**Vitest 4.x + Playwright + React Testing Library**

| Detail | Value |
|--------|-------|
| Unit/Integration | `vitest@^4.1.2` (latest stable, Mar 2026) |
| Component testing | `@testing-library/react@latest` |
| E2E | `@playwright/test@latest` |
| Confidence | **High** |

**Rationale:**
- Vitest 4 is the standard testing framework for Vite projects. It shares Vite's config, runs tests in parallel by default, and has first-class TypeScript support.
- The modern testing stack is Vitest (unit/integration) + Playwright (E2E). This is the consensus across all 2026 testing comparison articles.
- React Testing Library for component tests (chat UI, panels, overlays).
- Canvas rendering logic should be tested with unit tests against the state machine and coordinate math, not by rendering actual canvases (those are E2E/visual regression tests).

**Why NOT Jest:**
- Jest works but requires separate configuration from Vite, adding maintenance overhead. Vitest shares Vite's transform pipeline, so imports, aliases, and module resolution work identically in tests and production.

---

### Package Manager

**pnpm (`pnpm@^9`)**

| Detail | Value |
|--------|-------|
| Confidence | **High** |

**Rationale:**
- Fastest install times, strictest dependency resolution (prevents phantom dependencies), efficient disk usage via content-addressable storage.
- If the project grows into a monorepo (extension + web app + shared libs), pnpm workspaces are well-supported.

---

## Complete Dependency List

```jsonc
// package.json (core dependencies)
{
  "dependencies": {
    "react": "^19.2.0",
    "react-dom": "^19.2.0",
    "zustand": "^5.0.12",
    "motion": "^12.38.0",
    "lucide-react": "latest",
    "@lottiefiles/dotlottie-react": "^0.18.8"  // optional, for UI micro-animations
  },
  "devDependencies": {
    "typescript": "^5.7.0",
    "vite": "^8.0.0",
    "@vitejs/plugin-react": "^6.0.0",
    "tailwindcss": "^4.1.0",
    "vitest": "^4.1.2",
    "@testing-library/react": "latest",
    "@playwright/test": "latest",
    // shadcn/ui components are copied into src/, not installed as deps
  }
}
```

---

## Architecture Pattern

```
src/
  app/                    # React app shell (providers, layout)
  components/
    ui/                   # shadcn/ui components (Button, Dialog, Sheet, etc.)
    chat/                 # Chat interface components
    inspector/            # Agent detail panel components
    workspace/            # Canvas container + overlay components
  engine/                 # Canvas rendering engine (NO React dependency)
    core/                 # Game loop, camera, input handling
    isometric/            # Tile math, grid rendering, depth sorting
    characters/           # Sprite sheet loader, animation state machine
    pathfinding/          # BFS/A* for character movement
    rooms/                # Room templates, furniture placement
  stores/                 # Zustand stores
    agent-store.ts        # Agent state (id, status, position, activity)
    workspace-store.ts    # Room layout, camera position, zoom
    chat-store.ts         # Chat messages, active conversation
  adapters/               # Agent integration adapters
    claude-code.ts        # JSONL file watcher for Claude Code
    opencode.ts           # Adapter for OpenCode CLI
    types.ts              # Agent-agnostic event interface
  lib/                    # Shared utilities
  types/                  # TypeScript type definitions
```

**Key architectural principle:** The `engine/` directory has ZERO React imports. It communicates with React via Zustand stores (which work in vanilla JS). The Canvas game loop subscribes to store changes and renders accordingly. React components subscribe to the same stores for UI updates. This separation ensures:
1. The game loop runs at 60fps without React reconciliation overhead
2. The engine is testable without jsdom/React
3. The engine is portable (could run in a Web Worker, Electron, or standalone)

---

## What NOT to Use

| Technology | Why Not |
|---|---|
| **Next.js / Remix / Astro** | SPA, not a website. No SSR, no routing, no SEO needed. Framework overhead with zero benefit. |
| **PixiJS** (for v1) | Overkill for <50 sprites. Adds 350KB+ for unused features. Canvas 2D is sufficient and simpler. Reconsider if requirements grow to 100+ entities. |
| **Phaser** | Full game engine. We need ~10% of its features. The opinionated architecture would constrain our UI integration. |
| **Spine 2D** | Paid license ($70-350), skeletal animation complexity not needed for simple state-based sprite animation. |
| **Three.js / Babylon.js** | 3D engines for a 2D isometric project. Wrong tool entirely. |
| **Redux Toolkit** | 11KB + boilerplate for features we don't need. Zustand does everything in 2.9KB. |
| **Jotai** | Atomic model doesn't fit store-shaped agent state. Harder to access from Canvas game loop. |
| **WebSockets** (for v1) | Bidirectional not needed. SSE is simpler for the server->client event pattern. File polling is even simpler for v1. |
| **Jest** | Requires separate config from Vite. Vitest shares the same pipeline. |
| **Webpack** | Legacy for new projects. Slower, more complex. |
| **Material UI / Ant Design** | Opinionated design systems that clash with custom illustrated aesthetic. Large bundles. |
| **CSS Modules / Styled Components** | Tailwind v4 is the standard. Adding another styling system creates inconsistency. |
| **Lerna / Nx** (for v1) | Monorepo tooling not needed for a single-package v1. pnpm workspaces suffice if needed later. |

---

## Confidence Levels

| Decision | Confidence | Notes |
|---|---|---|
| React 19 + TypeScript | **High** | Industry standard. Validated by pixel-agents. |
| Canvas 2D (custom engine) | **High** | Validated by pixel-agents. Right tool for <50 entities. |
| Sprite sheet animation | **High** | Standard approach for 2D character animation. |
| Zustand v5 | **High** | Consensus choice. Works outside React (critical for Canvas). |
| Vite 8 | **High** | Major release with Rolldown. Ecosystem standard. |
| Tailwind CSS v4 + shadcn/ui | **High** | Default SaaS UI stack in 2026. |
| Vitest 4 + Playwright | **High** | Standard testing stack for Vite projects. |
| File polling (v1 real-time) | **High** | Proven by pixel-agents for local agent monitoring. |
| SSE (v2 real-time) | **Medium** | Correct pattern, but design depends on future agent API decisions. |
| Lottie for UI animations | **Medium** | Nice-to-have, may not be needed in v1. Framer Motion may suffice. |
| pnpm | **High** | Best-in-class package manager for modern projects. |

---

## Open Questions

### 1. Illustrated vs. Pixel Art Style
The reference (pixel-agents) uses pixel art. This project specifies "illustrated vector isometric style (NOT pixel art)." This affects:
- **Asset pipeline:** Illustrated sprites are larger (higher resolution), requiring more careful sprite sheet packing and potentially lazy loading per room.
- **Animation frame count:** Illustrated characters may need more frames for smooth animation (8-12 per state vs. 4-6 for pixel art).
- **Tooling:** Consider TexturePacker or free alternatives (ShoeBox, free-tex-packer) for sprite sheet generation.
- **Needs prototyping:** Create one character with all states in the illustrated style and benchmark Canvas 2D performance with the target sprite sizes.

### 2. VS Code Extension vs. Standalone Web App vs. Both
- pixel-agents is a VS Code extension. This project mentions "companion view alongside OpenCode CLI."
- **If VS Code extension:** Use VS Code Webview API. The SPA runs inside a webview panel. Build with Vite, embed in extension.
- **If Electron app:** Same SPA, wrapped in Electron. Gains direct file system access for agent monitoring.
- **If browser app:** Need a thin local server (Express/Hono) to bridge file system watching to the browser via SSE.
- **Recommendation:** Design the SPA to be host-agnostic. The adapter layer (`adapters/`) abstracts the data source. The rendering and UI work identically in all three hosts.
- **Needs decision:** Which host(s) to target for v1? This affects the real-time communication approach.

### 3. Isometric Depth Sorting Complexity
- Simple isometric grids use painter's algorithm (sort by y-coordinate, draw back-to-front).
- Characters walking between furniture items require per-entity depth sorting on every frame.
- **Needs prototyping:** Test depth sorting with a furnished room + 4-6 moving characters. If performance is fine with a simple sort, no optimization needed. If not, consider spatial partitioning (quadtree).

### 4. Multi-Agent Orchestration UI
- How does the user assign agents to tasks? Drag-and-drop? Command palette? Chat commands?
- pixel-agents assigns agents to desks via click-to-select + click-seat. Is this sufficient for our use case?
- **Needs design:** This is a UX question, not a tech stack question. The stack supports all interaction patterns.

### 5. BYOK (Bring Your Own Key) Security
- API keys stored client-side (localStorage or Electron secure storage).
- For a browser app, keys never leave the client — all API calls go directly from browser to AI provider.
- For an Electron app, use `safeStorage` API for encrypted key storage.
- **Needs design:** Key management UX and security model, especially if the app ever becomes multi-user.
