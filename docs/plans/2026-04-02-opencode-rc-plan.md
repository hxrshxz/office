# OpenCode Release Candidate Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Harden the OpenCode-first extension into a release-candidate by improving live smoke reliability, packaging hygiene, onboarding clarity, release checks, and basic branding/docs consistency.

**Architecture:** Keep the current extension and webview architecture intact. This phase should not change the core Office event model; it should harden testability and runtime UX around that model, tighten the release artifact, and align docs/manifest metadata with the current OpenCode-first behavior.

**Tech Stack:** VS Code extension host, Playwright/Electron E2E, TypeScript, esbuild, Vite, npm scripts, Marketplace/Open VSX packaging.

---

### Task 1: Harden Live OpenCode Smoke Preflight

**Files:**
- Modify: `e2e/tests/live-opencode-smoke.spec.ts`
- Modify: `e2e/helpers/launch.ts` if needed
- Modify: `e2e/helpers/webview.ts` only if needed

**Step 1: Write the failing test**

Add/adjust the live smoke so it fails fast on missing env or unhealthy OpenCode server preconditions, rather than entering the full VS Code flow and failing opaquely later.

**Step 2: Run test to verify it fails**

Run the live smoke with missing/invalid env.

Expected:
- clear preflight failure or clean skip behavior

**Step 3: Write minimal implementation**

Implement only:
- explicit env gate
- explicit OpenCode server health preflight
- clearer test artifact/debug output

**Step 4: Run test to verify it passes**

Run the live smoke again in both:
- env absent / invalid
- env present if available locally

Expected:
- graceful skip/fail-fast behavior
- no opaque hang

**Step 5: Commit**

```bash
git add e2e/tests/live-opencode-smoke.spec.ts e2e/helpers/launch.ts e2e/helpers/webview.ts
git commit -m "test: harden live opencode smoke preflight"
```

### Task 2: Add Release Candidate Check Command

**Files:**
- Modify: `package.json`
- Modify: docs if command needs explanation

**Step 1: Write the failing test**

Add a script-level expectation for an RC gate command that runs the correct local checks.

If no script harness exists, use a targeted verification of the new script command after implementation.

**Step 2: Run test to verify it fails**

Run:
```bash
npm run rc:check
```

Expected:
- FAIL because the command does not exist yet.

**Step 3: Write minimal implementation**

Add a single RC check command that runs:
- targeted OpenCode tests
- full build
- live smoke only when env gate is present

Keep it deterministic and local-developer friendly.

**Step 4: Run test to verify it passes**

Run:
```bash
npm run rc:check
```

Expected:
- PASS (or live smoke cleanly skipped when env absent)

**Step 5: Commit**

```bash
git add package.json
git commit -m "chore: add release candidate verification command"
```

### Task 3: Tighten VSIX Packaging Hygiene

**Files:**
- Modify: `.vscodeignore`
- Modify: `package.json` if package scripts need tweaks

**Step 1: Write the failing test**

Use package inspection as the failing test.

Run:
```bash
npx @vscode/vsce ls
```

Expected:
- currently includes dev/test/planning/report files that should not ship

**Step 2: Run test to verify it fails**

Capture at least a few currently included dev-only paths.

**Step 3: Write minimal implementation**

Tighten `.vscodeignore` to exclude:
- planning docs
- test artifacts/reports
- local tooling junk
- dev-only folders not needed at runtime

Do not exclude anything needed by the extension at runtime.

**Step 4: Run test to verify it passes**

Run:
```bash
npx @vscode/vsce ls
```

Expected:
- dev-only files no longer appear in the package listing

**Step 5: Commit**

```bash
git add .vscodeignore package.json
git commit -m "chore: tighten extension package contents"
```

### Task 4: Align Manifest Metadata With OpenCode-First Reality

**Files:**
- Modify: `package.json`

**Step 1: Write the failing test**

Treat manifest inspection as the failing test.

Check that the manifest still presents the extension as Claude-first or too generic.

**Step 2: Run test to verify it fails**

Read current metadata and identify outdated fields.

**Step 3: Write minimal implementation**

Update only the minimal high-value metadata:
- description
- keywords
- bugs/homepage if missing
- categories or other discoverability fields if appropriate

Do not over-polish the listing.

**Step 4: Run test to verify it passes**

Re-read `package.json` and verify metadata is OpenCode-first and internally consistent.

**Step 5: Commit**

```bash
git add package.json
git commit -m "chore: align marketplace metadata with opencode"
```

### Task 5: Fix First-Run Runtime Failure UX

**Files:**
- Modify: `src/runtimeAdapter.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: matching runtime/provider tests

**Step 1: Write the failing test**

Add failing tests for the default OpenCode path when:
- `opencode` binary is missing
- server start fails

Expected user-facing behavior:
- no silent failure
- no orphaned create flow
- actionable error message path

**Step 2: Run test to verify it fails**

Run targeted tests.

Expected:
- FAIL because the UX/error path is incomplete.

**Step 3: Write minimal implementation**

Add only the smallest missing UX layer:
- catch default launch failures in provider/message flow
- show actionable VS Code error/warning message
- avoid silent dead ends

**Step 4: Run test to verify it passes**

Run the targeted tests.

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/runtimeAdapter.ts src/PixelAgentsViewProvider.ts <matching test files>
git commit -m "fix: surface actionable opencode launch failures"
```

### Task 6: Update README For OpenCode-First Reality

**Files:**
- Modify: `README.md`

**Step 1: Write the failing test**

Use doc review as the failing check.

Identify still-outdated Claude-first wording and missing OpenCode-first explanation.

**Step 2: Run test to verify it fails**

Read README and enumerate mismatches.

**Step 3: Write minimal implementation**

Update README with:
- OpenCode as the primary runtime
- Claude as legacy/fallback
- command palette command table
- concise contributor quickstart
- clear sessions/config/layout/troubleshooting references

Keep it concise.

**Step 4: Run test to verify it passes**

Read the updated sections and verify internal consistency with current code.

**Step 5: Commit**

```bash
git add README.md
git commit -m "docs: update readme for opencode-first workflow"
```

### Task 7: Clean Contributor / Webview Docs

**Files:**
- Modify: `CONTRIBUTING.md`
- Modify or replace: `webview-ui/README.md`
- Optionally create: `docs/asset-workflow.md`

**Step 1: Write the failing test**

Use doc review as the failing check.

Identify stale Vite-template content, missing quickstart, or unclear asset workflow notes.

**Step 2: Run test to verify it fails**

Read these docs and capture mismatches.

**Step 3: Write minimal implementation**

Implement only:
- contributor quickstart
- useful VS Code tasks / test commands
- remove/replace default Vite README noise
- small asset workflow note if necessary

**Step 4: Run test to verify it passes**

Re-read updated docs and verify they reflect current repo reality.

**Step 5: Commit**

```bash
git add CONTRIBUTING.md webview-ui/README.md docs/asset-workflow.md
git commit -m "docs: improve contributor and asset workflow guidance"
```

### Task 8: Final RC Verification

**Files:**
- No code changes required unless verification fails

**Step 1: Run targeted suite**

Run:
```bash
node --import tsx src/runtimeAdapter.test.ts
node --import tsx src/openCodeSession.test.ts
node --import tsx src/agentManager.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/extension.test.ts
```

Expected:
- PASS

**Step 2: Run RC check**

Run:
```bash
npm run rc:check
```

Expected:
- PASS or live smoke cleanly skipped when env absent

**Step 3: Inspect VSIX contents**

Run:
```bash
npx @vscode/vsce ls
```

Expected:
- no obvious dev/test/planning/report junk in package

**Step 4: Build package**

Run:
```bash
npm run package
```

Expected:
- PASS and produces installable VSIX

**Step 5: Commit**

```bash
git add .
git commit -m "chore: prepare opencode release candidate"
```

### Task 9: Deferred Work

**Files:**
- No code changes

Explicitly defer:
- broader always-on live CI against real OpenCode
- full diagnostics export system
- deep nested subagent visualization
- major UI redesign/polish beyond small high-value improvements
