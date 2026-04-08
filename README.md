<h1 align="center">
    <a href="https://github.com/pablodelucca/pixel-agents/discussions">
        <img src="https://raw.githubusercontent.com/pablodelucca/pixel-agents/master/webview-ui/public/banner.png" alt="Pixel Agents">
    </a>
</h1>

<h2 align="center" style="padding-bottom: 20px;">
  The game interface where AI agents build real things
</h2>

<div align="center" style="margin-top: 25px;">

[![version](https://img.shields.io/endpoint?url=https%3A%2F%2Fgist.githubusercontent.com%2Fpablodelucca%2F3cd28398fa4a2c0a636e1d51d41aee39%2Fraw%2Fversion.json)](https://github.com/pablodelucca/pixel-agents/releases)
[![marketplaces](https://img.shields.io/endpoint?url=https%3A%2F%2Fgist.githubusercontent.com%2Fpablodelucca%2F3cd28398fa4a2c0a636e1d51d41aee39%2Fraw%2Finstalls.json)](https://marketplace.visualstudio.com/items?itemName=pablodelucca.pixel-agents)
[![stars](https://img.shields.io/github/stars/pablodelucca/pixel-agents?logo=github&color=0183ff&style=flat)](https://github.com/pablodelucca/pixel-agents/stargazers)
[![license](https://img.shields.io/github/license/pablodelucca/pixel-agents?color=0183ff&style=flat)](https://github.com/pablodelucca/pixel-agents/blob/master/LICENSE)
[![good first issues](https://img.shields.io/github/issues/pablodelucca/pixel-agents/good%20first%20issue?color=7057ff&label=good%20first%20issues)](https://github.com/pablodelucca/pixel-agents/issues?q=is%3Aopen+is%3Aissue+label%3A%22good+first+issue%22)

</div>

<div align="center">
<a href="https://marketplace.visualstudio.com/items?itemName=pablodelucca.pixel-agents">🛒 VS Code Marketplace</a> • <a href="https://github.com/pablodelucca/pixel-agents/discussions">💬 Discussions</a> • <a href="https://github.com/pablodelucca/pixel-agents/issues">🐛 Issues</a> • <a href="CONTRIBUTING.md">🤝 Contributing</a> • <a href="CHANGELOG.md">📋 Changelog</a>
</div>

<br/>

Pixel Agents turns multi-agent AI systems into something you can actually see and manage. Each agent becomes a character in a pixel art office. They walk around, sit at their desk, and visually reflect what they are doing — typing when writing code, reading when searching files, waiting when it needs your attention.

Pixel Agents is now **OpenCode-first** in VS Code. OpenCode is the primary runtime and command flow; Claude Code remains available as a legacy fallback where needed.

This is the source code for the free Pixel Agents extension for VS Code — install from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=pablodelucca.pixel-agents) or [Open VSX](https://open-vsx.org/extension/pablodelucca/pixel-agents) with the full furniture catalog included.

![Pixel Agents screenshot](https://raw.githubusercontent.com/pablodelucca/pixel-agents/master/webview-ui/public/Screenshot.jpg)

## Features

- **One agent, one character** — every OpenCode or Claude Code terminal gets its own animated character
- **Live activity tracking** — characters animate based on what the agent is actually doing (writing, reading, running commands)
- **Office layout editor** — design your office with floors, walls, and furniture using a built-in editor
- **Speech bubbles** — visual indicators when an agent is waiting for input or needs permission
- **Sound notifications** — optional chime when an agent finishes its turn
- **Sub-agent visualization** — Task tool sub-agents spawn as separate characters linked to their parent
- **Persistent layouts** — your office design is saved and shared across VS Code windows
- **External asset directories** — load custom or third-party furniture packs from any folder on your machine
- **Diverse characters** — 6 diverse characters. These are based on the amazing work of [JIK-A-4, Metro City](https://jik-a-4.itch.io/metrocity-free-topdown-character-pack).

<p align="center">
  <img src="https://raw.githubusercontent.com/pablodelucca/pixel-agents/master/webview-ui/public/characters.png" alt="Pixel Agents characters" width="320" height="72" style="image-rendering: pixelated;">
</p>

## Requirements

- VS Code 1.105.0 or later
- [OpenCode CLI](https://opencode.ai/) installed and available on your `PATH`
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) only if you want the legacy fallback runtime
- **Platform**: Windows, Linux, and macOS are supported

## Getting Started

If you just want to use Pixel Agents, install the [VS Code extension](https://marketplace.visualstudio.com/items?itemName=pablodelucca.pixel-agents), make sure `opencode` works in your shell, then open the **Pixel Agents** panel.

### Usage

1. Open the **Pixel Agents** panel.
2. Click **+ Agent** to start a new **OpenCode** agent.
3. Start working in the spawned terminal and watch the office react in real time.
4. Click a character to select it, then click a seat to reassign it.
5. Click **Layout** to edit the office.

### Command Palette

| Command | What it does |
| --- | --- |
| `Pixel Agents: Show Panel` | Reveals the Pixel Agents panel |
| `Pixel Agents: Open OpenCode Agent` | Starts a new OpenCode agent |
| `Pixel Agents: Open Claude Agent (Legacy)` | Starts a Claude Code agent |
| `Pixel Agents: Export Layout as Default` | Writes the current layout to `webview-ui/public/assets/default-layout-{N}.json` for development |
### Contributor Quickstart

```bash
git clone https://github.com/pablodelucca/pixel-agents.git
cd pixel-agents
npm install
cd webview-ui && npm install && cd ..
npm run build
```

Then press **F5** to open the Extension Development Host. Useful local checks:

- `npm run build`
- `npm run rc:check` for the release workflow's source-only RC gate, including webview lint/tests as blocking checks
- `PIXEL_E2E_LIVE_OPENCODE=1 npm run release-check` for the full release path, which adds the live OpenCode smoke on top of `rc:check`
- `cd collab-backend && npm run test:runtime` to validate the hardened Cloudflare Worker and Durable Object runtime path
- `npx @vscode/vsce package --out artifacts/pixel-agents.vsix && node scripts/verify-vsix.mjs artifacts/pixel-agents.vsix` to verify the packaged extension contains the browser companion
- `PIXEL_E2E_LIVE_OPENCODE=1 npm run e2e:live-opencode` to run only the live OpenCode smoke

## Layout Editor

The built-in editor lets you design your office:

- **Floor** — Full HSB color control
- **Walls** — Auto-tiling walls with color customization
- **Tools** — Select, paint, erase, place, eyedropper, pick
- **Undo/Redo** — 50 levels with Ctrl+Z / Ctrl+Y
- **Export/Import** — Share layouts as JSON files via the Settings modal

The grid is expandable up to 64×64 tiles. Click the ghost border outside the current grid to grow it.

### Office Assets

All office assets (furniture, floors, walls) are now **fully open-source** and included in this repository under `webview-ui/public/assets/`. No external purchases or imports are needed — everything works out of the box.

Each furniture item lives in its own folder under `assets/furniture/` with a `manifest.json` that declares its sprites, rotation groups, state groups (on/off), and animation frames. Floor tiles are individual PNGs in `assets/floors/`, and wall tile sets are in `assets/walls/`. This modular structure makes it easy to add, remove, or modify assets without touching any code.

To add a new furniture item, create a folder in `webview-ui/public/assets/furniture/` with your PNG sprite(s) and a `manifest.json`, then rebuild. The asset manager (`scripts/asset-manager.html`) provides a visual editor for creating and editing manifests.

To use furniture from an external directory, open Settings → **Add Asset Directory**. See [docs/external-assets.md](docs/external-assets.md) for the full manifest format and how to use third-party asset packs.

Characters are based on the amazing work of [JIK-A-4, Metro City](https://jik-a-4.itch.io/metrocity-free-topdown-character-pack).

## Runtime Files

- **Layout**: `~/.pixel-agents/layout.json`
- **Config**: `~/.pixel-agents/config.json`
- **Claude transcript sessions**: `~/.claude/projects/...`
- **OpenCode sessions**: created through the local OpenCode server and attached into the VS Code terminal flow

## Hosted Collaboration

The hardened hosted flow is backend-issued and room-authenticated:

1. Deploy `collab-backend/` to Cloudflare Workers.
2. Configure Wrangler secrets on the backend for `JWT_SECRET`, `ADMIN_SECRET`, and optional `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `LIVEKIT_SERVER_URL` if you want managed hosted calls.
3. Issue a `setup-token v2` from `POST /api/setup-token/issue` using the backend `ADMIN_SECRET`.
4. Apply that setup token in Pixel Agents.

`setup-token v2` bootstraps hosted access with the backend URL, a signed invite, and optional hosted LiveKit `serverUrl`. It does **not** distribute LiveKit signing secrets or reusable room-authority secrets to clients.

Hosted room joins require signed invite metadata, and room state mutations stay host-authoritative on both the local and Cloudflare collaboration backends. Guests can join, chat, send shared prompts, and participate in calls, but they cannot publish room snapshots/events or answer token requests as the room host.

## Browser Companion Calls

Pixel Agents includes a small browser companion page for LiveKit audio and screen share.

- The extension opens the browser companion with a short-lived `launchId`.
- The companion fetches the one-time launch payload from the local `127.0.0.1` call server before connecting.
- LiveKit tokens are not placed in browser URL query params.

For hosted collaboration, the practical call path is still room-based: host and guest join the same Pixel Agents collab room first, then launch the browser companion from the toolbar.

See [docs/release-checklist.md](docs/release-checklist.md) for the deployment, release, and verification checklist that matches the shipped flow.

## How It Works

Pixel Agents launches OpenCode by default and maps runtime activity into the office view. Claude Code is still supported as a legacy fallback, and Claude transcript files remain part of the current activity-tracking pipeline.

The webview runs a lightweight game loop with canvas rendering, BFS pathfinding, and a character state machine (idle → walk → type/read). Everything is pixel-perfect at integer zoom levels.

## Tech Stack

- **Extension**: TypeScript, VS Code Webview API, esbuild
- **Webview**: React 19, TypeScript, Vite, Canvas 2D

## Known Limitations

- **Agent-terminal sync** — terminal adoption and restore are much better than early versions, but agents can still desync when terminals are rapidly opened, closed, or restored.
- **Heuristic-based status detection** — some waiting/turn-end states still rely on transcript or activity heuristics, so short-lived states can occasionally flicker or be missed.
- **Linux/macOS tip** — if you launch VS Code without a folder open, agents will start in your home directory.

## Troubleshooting

If an agent does not spawn, attach, or update correctly:

1. **Check the runtime first** — confirm `opencode` is installed and works in your shell. If you are using the legacy path, confirm `claude` is installed too.
2. **Use Debug View** — in the Pixel Agents panel, open **Settings** and enable **Debug View** to inspect per-agent connection details.
3. **Check persisted files** — verify `~/.pixel-agents/layout.json` and `~/.pixel-agents/config.json` are valid if layout or asset settings look wrong.
4. **Use the Debug Console** — when running from source, open **View > Debug Console** and search for `[Pixel Agents]` for launch, restore, and activity logs.

## Where This Is Going

The long-term vision is an interface where managing AI agents feels like playing the Sims, but the results are real things built.

- **Agents as characters** you can see, assign, monitor, and redirect, each with visible roles (designer, coder, writer, reviewer), stats, context usage, and tools.
- **Desks as directories** — drag an agent to a desk to assign it to a project or working directory.
- **An office as a project** — with a Kanban board on the wall where idle agents can pick up tasks autonomously.
- **Deep inspection** — click any agent to see its model, branch, system prompt, and full work history. Interrupt it, chat with it, or redirect it.
- **Token health bars** — rate limits and context windows visualized as in-game stats.
- **Fully customizable** — upload your own character sprites, themes, and office assets. Eventually maybe even move beyond pixel art into 3D or VR.

For this to work, the architecture needs to be modular at every level:

- **Platform-agnostic**: VS Code extension today, Electron app, web app, or any other host environment tomorrow.
- **Agent-agnostic**: Claude Code today, but built to support Codex, OpenCode, Gemini, Cursor, Copilot, and others through composable adapters.
- **Theme-agnostic**: community-created assets, skins, and themes from any contributor.

We're actively working on the core module and adapter architecture that makes this possible. If you're interested to talk about this further, please visit our [Discussions Section](https://github.com/pablodelucca/pixel-agents/discussions).


## Community & Contributing

Use **[Issues](https://github.com/pablodelucca/pixel-agents/issues)** to report bugs or request features. Join **[Discussions](https://github.com/pablodelucca/pixel-agents/discussions)** for questions and conversations.

See [CONTRIBUTING.md](CONTRIBUTING.md) for instructions on how to contribute.

Please read our [Code of Conduct](CODE_OF_CONDUCT.md) before participating.

## Supporting the Project

If you find Pixel Agents useful, consider supporting its development:

<a href="https://github.com/sponsors/pablodelucca">
  <img src="https://img.shields.io/badge/Sponsor-GitHub-ea4aaa?logo=github" alt="GitHub Sponsors">
</a>
<a href="https://ko-fi.com/pablodelucca">
  <img src="https://img.shields.io/badge/Support-Ko--fi-ff5e5b?logo=ko-fi" alt="Ko-fi">
</a>

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=pablodelucca/pixel-agents&type=Date)](https://www.star-history.com/?repos=pablodelucca%2Fpixel-agents&type=date&legend=bottom-right)

## License

This project is licensed under the [MIT License](LICENSE).
