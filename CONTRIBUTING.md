# Contributing to Pixel Agents

Thanks for your interest in contributing to Pixel Agents! All contributions are welcome — features, bug fixes, documentation improvements, refactors, and more.

This project is licensed under the [MIT License](LICENSE), so your contributions will be too. No CLA or DCO is required.

## Quickstart

### Prerequisites

- [Node.js](https://nodejs.org/) (v22 recommended)
- [VS Code](https://code.visualstudio.com/) (v1.105.0 or later)

### Setup

```bash
git clone https://github.com/pablodelucca/pixel-agents.git
cd pixel-agents
npm install
npm --prefix call-ui install
npm --prefix collab-backend install
cd webview-ui && npm install && cd ..
npm run build
```

Open the repo in VS Code and press **F5** to launch the Extension Development Host.

### Useful Commands

Run these from the repository root unless noted otherwise:

| Command | Purpose |
|---|---|
| `npm run build` | Full extension + webview build |
| `npm run watch` | Backend watch mode for extension development |
| `npm run lint` | Lint extension source |
| `npm run lint:webview` | Lint the webview app |
| `npm run e2e` | Run Playwright VS Code integration tests |
| `npm run rc:check` | Run source-only release-candidate checks |
| `PIXEL_E2E_LIVE_OPENCODE=1 npm run release-check` | Run release checks with the real live OpenCode smoke |
| `cd collab-backend && npm run test:runtime` | Run the Cloudflare Worker runtime verification suite |
| `npx @vscode/vsce package --out artifacts/pixel-agents.vsix` | Build the release VSIX |
| `node scripts/verify-vsix.mjs artifacts/pixel-agents.vsix` | Verify the VSIX contains the browser companion artifacts |
| `cd webview-ui && npm run dev` | Run the standalone mock webview |

`npm run rc:check` is the source-only RC gate and treats extension checks plus webview lint/tests as blocking. Use `PIXEL_E2E_LIVE_OPENCODE=1 npm run release-check` for release verification, because it adds the OpenCode-backed smoke on top of `rc:check`. Pair it with `cd collab-backend && npm run test:runtime`, VSIX packaging, and `node scripts/verify-vsix.mjs artifacts/pixel-agents.vsix` before publishing.

## Hosted Collaboration Notes

- `setup-token v2` is the public hosted bootstrap contract.
- Hosted setup tokens contain backend URL, signed invite metadata, and optional hosted LiveKit `serverUrl` only.
- Do not document or distribute `LIVEKIT_API_SECRET` to end users. Managed LiveKit secrets stay on the Cloudflare backend.
- The browser companion launches with a localhost `launchId` handshake, not with a LiveKit token in the browser URL.

See [docs/release-checklist.md](docs/release-checklist.md) for the full deployment and release checklist.

### Useful VS Code Tasks

Open **Tasks: Run Task** and use:

- `watch` for backend watch mode while developing the extension
- `Mocked Pixel Agent Dev Server` for the standalone webview dev server
- `Run CI (act)` if you use `act` locally

## Development Workflow

For extension development with live rebuilds, run:

```bash
npm run watch
```

This starts parallel watchers for the extension backend (esbuild) and TypeScript type-checking.

> **Note:** The webview (Vite) is not included in `watch`. After changing webview code, run `npm run build:webview`, `npm run build`, or use `cd webview-ui && npm run dev` for standalone iteration.

## Running the Mocked Pixel Agent

The webview can be developed outside VS Code either from the CLI or from a VS Code task.

### Option 1: CLI

From the repository root:

```bash
cd webview-ui
npm run dev
```

Vite will print a local URL (typically `http://localhost:5173`) where the mocked app is available.

### Option 2: VS Code Run Task

1. Open the command palette and run **Tasks: Run Task**.
2. Select **Mocked Pixel Agent Dev Server**.
3. Open the local URL shown in the task terminal output (typically `http://localhost:5173`).

### Project Structure

| Directory | Description |
|---|---|
| `src/` | Extension backend — Node.js, VS Code API |
| `webview-ui/` | React + TypeScript frontend (separate Vite project) |
| `scripts/` | Asset extraction and generation tooling |
| `assets/` | Bundled sprites, catalog, and default layout |

## Code Guidelines

### Constants

**No unused locals or parameters** (`noUnusedLocals` and `noUnusedParameters` are enabled). All magic numbers and strings are centralized — don't add inline constants to source files:

- **Extension backend:** `src/constants.ts`
- **Webview:** `webview-ui/src/constants.ts`
- **CSS variables:** `webview-ui/src/index.css` `:root` block (`--pixel-*` properties)

### UI Styling

The project uses a pixel art aesthetic. All overlays should use:

- Sharp corners (`border-radius: 0`)
- Solid backgrounds and `2px solid` borders
- Hard offset shadows (`2px 2px 0px`, no blur) — use `var(--pixel-shadow)`
- The FS Pixel Sans font (loaded in `index.css`)

These conventions are enforced by custom ESLint rules (`eslint-rules/pixel-agents-rules.mjs`):

| Rule | Scope | What it checks |
|---|---|---|
| `no-inline-colors` | Extension + Webview | No hex/rgb/rgba/hsl/hsla literals outside `constants.ts` |
| `pixel-shadow` | Webview only | Box shadows must use `var(--pixel-shadow)` or `2px 2px 0px` |
| `pixel-font` | Webview only | Font family must reference FS Pixel Sans |

These rules are set to `warn` — they won't block your PR but will flag violations for cleanup.

## End-to-End Tests

The `e2e/` directory contains Playwright tests that launch a real VS Code instance with the extension loaded in development mode.

### Running e2e tests locally

```bash
# Build the extension first (tests load the compiled output)
npm run build

# Runs the e2e test
npm run e2e

# Runs the OpenCode-gated live smoke only when enabled
PIXEL_E2E_LIVE_OPENCODE=1 npm run e2e:live-opencode

# Runs source checks plus the required live OpenCode smoke
PIXEL_E2E_LIVE_OPENCODE=1 npm run release-check

# Step-by-step debug mode
npm run e2e:debug
```

On the first run, `@vscode/test-electron` will download a stable VS Code release into `.vscode-test/` (≈200 MB). Subsequent runs reuse the cache.

### Artifacts

All test artifacts are written to `test-results/e2e/`:

| Path | Contents |
|---|---|
| `test-results/e2e/videos/<test-name>/` | `.webm` screen recording for every test |
| `playwright-report/e2e/` | Playwright HTML report (`npx playwright show-report playwright-report/e2e`) |
| `test-results/e2e/*.png` | Final screenshots saved on failure |

On failure, the test output prints the path to the video for that run.

### Mock claude

Tests never invoke the real `claude` CLI. Instead, a bash script at `e2e/fixtures/mock-claude` is copied into an isolated `bin/` directory and prepended to `PATH` before VS Code starts.

The mock:
1. Parses `--session-id <uuid>` from its arguments.
2. Appends a line to `$HOME/.claude-mock/invocations.log` so tests can assert it was called.
3. Creates `$HOME/.claude/projects/<project-hash>/<session-id>.jsonl` with a minimal init line so the extension's file-watcher can detect the session.
4. Sleeps for 30 s (keeps the terminal alive) then exits.

Each test runs with an isolated `HOME` and `--user-data-dir`, so no test state leaks between runs or into your real VS Code profile.

## Asset Workflow

Most contributors do not need the asset pipeline. When you do:

- source extraction and export scripts live in `scripts/`
- `npm run import-tileset` starts the interactive import flow
- browser helpers such as `scripts/asset-manager.html` and `scripts/wall-tile-editor.html` are for reviewing and exporting furniture or wall assets

Keep asset updates small and verify the generated catalog or sprites in the running extension before opening a PR.

## Submitting a Pull Request

1. Fork the repo and create a feature branch from `master`
2. Make your changes
3. Verify the relevant checks locally:
   ```bash
    npm run lint                         # Extension lint
    npm run lint:webview                 # Webview lint
    npm run build                        # Type check + esbuild + Vite
    ```
   Run `npm run e2e` for behavior changes, `npm run rc:check` for source-only RC coverage, and `PIXEL_E2E_LIVE_OPENCODE=1 npm run release-check` before release-oriented changes.
4. Open a pull request against `master` with:
   - A **conventional commit PR title** (e.g. `feat: add zoom controls`, `fix: character freezing on terminal close`, `refactor: extract pathfinding module`). CI enforces this format — see [Conventional Commits](https://www.conventionalcommits.org/).
   - A clear description of what changed and why
   - How you tested the changes (steps to reproduce / verify)
   - **Screenshots or GIFs for any UI changes**

> **Note:** PRs are merged using **squash and merge** — all commits in your PR are combined into a single commit on `master`. Your PR title becomes the commit message, which is why the conventional commit format matters.

## Reporting Bugs

[Open a bug report](https://github.com/pablodelucca/pixel-agents/issues/new?template=bug_report.yml) — the form will guide you through providing the details we need.

## Feature Requests

Have an idea? [Open a feature request](https://github.com/pablodelucca/pixel-agents/issues/new?template=feature_request.yml) — the form will guide you through describing the problem and your proposed solution. You can also browse and join ongoing conversations in [Discussions](https://github.com/pablodelucca/pixel-agents/discussions).

## Security Issues

Please report security vulnerabilities privately — see [SECURITY.md](SECURITY.md) for details.

For release-oriented collaboration changes, also verify that Cloudflare deployment docs and backend config stay aligned:

- `collab-backend/.dev.vars.example` for local `wrangler dev` secrets
- `collab-backend/wrangler.toml` for production vars and route placeholders
- `docs/release-checklist.md` for the publish-time release gate

## Code of Conduct

This project follows the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code.
