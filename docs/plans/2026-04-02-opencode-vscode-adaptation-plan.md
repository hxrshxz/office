# OpenCode VS Code Adaptation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Adapt the imported `pixel-agents` VS Code extension to support OpenCode as a first-class runtime, starting with a reliable presence-first milestone and preserving the existing webview/UI contract.

**Architecture:** Keep the current pixel-agents webview and office simulation largely unchanged. Move runtime-specific behavior behind backend seams: `RuntimeAdapter` for launch/restore and a new OpenCode activity path for runtime events. Use OpenCode's official local server (`opencode serve`) plus HTTP/SSE as the source of truth rather than trying to port Claude transcript watching.

**Tech Stack:** VS Code extension host, TypeScript, React webview, existing pixel-agents renderer, `opencode serve`, HTTP/SSE, Node tests, `@vscode/test-electron`, Playwright smoke tests.

---

### Task 1: Lock Down Runtime And Restore Semantics

**Files:**
- Modify: `src/runtimeAdapter.ts`
- Modify: `src/agentManager.ts`
- Test: `src/runtimeAdapter.test.ts`
- Test: `src/agentManager.test.ts`

**Step 1: Write the failing tests**

Add/extend tests for:
- OpenCode restore without server URL should not emit malformed attach commands.
- OpenCode restore with dead server URL should fall back safely.
- OpenCode launch failure should not create orphaned terminals.
- Restored OpenCode agents with no transcript path should not be auto-pruned.
- Restored OpenCode agents with persisted session metadata should reattach correctly.

**Step 2: Run test to verify it fails**

Run:
```bash
npx tsx src/runtimeAdapter.test.ts
npx tsx src/agentManager.test.ts
```

Expected:
- At least one test fails for the targeted restore/launch regression.

**Step 3: Write minimal implementation**

Implement only the restore/launch fixes needed:
- validate or degrade `openCodeServerUrl` before reuse
- avoid malformed attach commands
- create terminals only after OpenCode session startup succeeds
- make stale-prune logic runtime-aware for transcript-less OpenCode presence
- keep OpenCode restore asynchronous but deterministic

**Step 4: Run test to verify it passes**

Run:
```bash
npx tsx src/runtimeAdapter.test.ts
npx tsx src/agentManager.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/runtimeAdapter.ts src/agentManager.ts src/runtimeAdapter.test.ts src/agentManager.test.ts
git commit -m "fix: stabilize opencode launch and restore lifecycle"
```

### Task 2: Make OpenCode The Explicit VS Code Runtime Path

**Files:**
- Modify: `src/extension.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `src/constants.ts`
- Modify: `package.json`
- Test: `src/PixelAgentsViewProvider.test.ts`

**Step 1: Write the failing test**

Add/extend tests verifying:
- `webviewReady` waits for async restore before sending `existingAgents`
- the OpenCode command path creates agents through the runtime-neutral flow
- provider-neutral message handling remains compatible with existing webview behavior

**Step 2: Run test to verify it fails**

Run:
```bash
npx tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL on early/incorrect message ordering or missing OpenCode create path expectations.

**Step 3: Write minimal implementation**

Implement:
- one canonical backend entry for creating runtime-backed agents
- explicit OpenCode command registration
- preserve legacy compatibility (`openClaude`) only where needed
- keep `existingAgents` timing correct for async restore

**Step 4: Run test to verify it passes**

Run:
```bash
npx tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/extension.ts src/PixelAgentsViewProvider.ts src/constants.ts package.json src/PixelAgentsViewProvider.test.ts
git commit -m "feat: add explicit opencode extension entrypoints"
```

### Task 3: Make `+ Agent` Use OpenCode Presence First

**Files:**
- Modify: `webview-ui/src/components/BottomToolbar.tsx`
- Modify: `webview-ui/src/hooks/useEditorActions.ts`
- Modify: `webview-ui/src/App.tsx`
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: `e2e/tests/agent-spawn.spec.ts`

**Step 1: Write the failing test**

Update/add a targeted test that verifies the normal `+ Agent` flow creates the intended runtime-backed agent path for the current milestone.

If UI-level e2e is too expensive for red/green, add a targeted extension-host or Node-level test first and keep the smoke path for confirmation.

**Step 2: Run test to verify it fails**

Run one of:
```bash
npx tsx src/PixelAgentsViewProvider.test.ts
```
and/or
```bash
npm run e2e -- e2e/tests/agent-spawn.spec.ts
```

Expected:
- FAIL because the `+ Agent` path still routes through the old default/legacy runtime semantics.

**Step 3: Write minimal implementation**

Implement only:
- `+ Agent` should create OpenCode presence for the first milestone
- keep the webview protocol stable
- avoid a broad rename sweep
- if needed, leave Claude as a fallback command rather than the default button path

**Step 4: Run test to verify it passes**

Run:
```bash
npx tsx src/PixelAgentsViewProvider.test.ts
npm run e2e -- e2e/tests/agent-spawn.spec.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add webview-ui/src/components/BottomToolbar.tsx webview-ui/src/hooks/useEditorActions.ts webview-ui/src/App.tsx src/PixelAgentsViewProvider.ts e2e/tests/agent-spawn.spec.ts
git commit -m "feat: route agent creation through opencode presence"
```

### Task 4: Introduce OpenCode Activity Source Skeleton

**Files:**
- Create: `src/openCodeActivitySource.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `src/types.ts`
- Test: `src/openCodeActivitySource.test.ts`

**Step 1: Write the failing test**

Write tests for a minimal activity source interface that can:
- connect to OpenCode event transport
- emit normalized office events for coarse states only
- handle reconnect-safe no-op behavior when activity is unavailable

Test only the initial coarse states:
- session active
- session idle
- session error
- permission/waiting placeholder if explicitly available

**Step 2: Run test to verify it fails**

Run:
```bash
npx tsx src/openCodeActivitySource.test.ts
```

Expected:
- FAIL because the file or required behavior does not exist yet.

**Step 3: Write minimal implementation**

Create an activity source skeleton that:
- does not replace the whole Claude watcher stack yet
- can be instantiated independently
- translates only coarse OpenCode session states into the existing message model
- keeps event normalization backend-only

Defer:
- full tool parity
- subagent parity
- transcript/history hydration

**Step 4: Run test to verify it passes**

Run:
```bash
npx tsx src/openCodeActivitySource.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/openCodeActivitySource.ts src/openCodeActivitySource.test.ts src/PixelAgentsViewProvider.ts src/types.ts
git commit -m "feat: add opencode activity source skeleton"
```

### Task 5: Add Minimal OpenCode Event Mapping

**Files:**
- Modify: `src/openCodeActivitySource.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: `src/openCodeActivitySource.test.ts`

**Step 1: Write the failing test**

Add tests covering normalized event mapping for the first useful states:
- session active -> `agentStatus` / working state
- session idle -> clear activity / idle state
- session error -> error state
- permission event -> waiting bubble state if supported

**Step 2: Run test to verify it fails**

Run:
```bash
npx tsx src/openCodeActivitySource.test.ts
```

Expected:
- FAIL on the unmapped cases.

**Step 3: Write minimal implementation**

Implement only coarse mapping from OpenCode events into existing webview messages.

Do not implement yet:
- fine-grained tool progress
- child session visualization
- external session discovery

**Step 4: Run test to verify it passes**

Run:
```bash
npx tsx src/openCodeActivitySource.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/openCodeActivitySource.ts src/openCodeActivitySource.test.ts src/PixelAgentsViewProvider.ts
git commit -m "feat: map coarse opencode session states to office events"
```

### Task 6: Keep Claude-Specific Watchers Isolated Instead Of Default

**Files:**
- Modify: `src/fileWatcher.ts`
- Modify: `src/agentManager.ts`
- Modify: `src/runtimeAdapter.ts`
- Test: `src/agentManager.test.ts`

**Step 1: Write the failing test**

Write a regression test showing that Claude transcript scanning/adoption logic is not incorrectly applied to OpenCode agents during presence-first mode.

**Step 2: Run test to verify it fails**

Run:
```bash
npx tsx src/agentManager.test.ts
```

Expected:
- FAIL if default-runtime assumptions still leak into OpenCode paths.

**Step 3: Write minimal implementation**

Implement only enough runtime-conditional behavior so:
- OpenCode presence-first agents do not enter Claude transcript logic accidentally
- Claude-specific scanning remains available for Claude runtime only

**Step 4: Run test to verify it passes**

Run:
```bash
npx tsx src/agentManager.test.ts
npm run check-types
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/fileWatcher.ts src/agentManager.ts src/runtimeAdapter.ts src/agentManager.test.ts
git commit -m "refactor: isolate claude transcript flows from opencode mode"
```

### Task 7: Add Minimal Integration Tests For OpenCode Command Flow

**Files:**
- Create/Modify: extension-host tests under the repo’s existing test structure
- Modify: `package.json` if a test command is needed

**Step 1: Write the failing test**

Add one integration-style test that verifies:
- invoking the OpenCode command reaches the runtime launch path
- the extension persists the expected session metadata

**Step 2: Run test to verify it fails**

Run the targeted integration command for that test only.

Expected:
- FAIL before the implementation is complete.

**Step 3: Write minimal implementation**

Implement only the missing wiring needed for the test.

**Step 4: Run test to verify it passes**

Run the same targeted integration test.

Expected:
- PASS

**Step 5: Commit**

```bash
git add <exact integration test files> package.json
git commit -m "test: cover opencode extension command flow"
```

### Task 8: Run Full Verification

**Files:**
- No code changes required unless verification fails

**Step 1: Run targeted unit tests**

Run:
```bash
npx tsx src/runtimeAdapter.test.ts
npx tsx src/openCodeSession.test.ts
npx tsx src/agentManager.test.ts
npx tsx src/PixelAgentsViewProvider.test.ts
npx tsx src/openCodeActivitySource.test.ts
```

Expected:
- PASS

**Step 2: Run full build**

Run:
```bash
npm run build
```

Expected:
- PASS

**Step 3: Run the highest-value smoke test**

Run:
```bash
npm run e2e -- e2e/tests/agent-spawn.spec.ts
```

Expected:
- PASS

**Step 4: Manual preview**

Run:
```bash
cd webview-ui && npm run dev -- --host 0.0.0.0
```

Expected:
- browser mock loads and the imported pixel-agents UI still renders cleanly

**Step 5: Commit**

```bash
git add .
git commit -m "feat: add opencode presence-first vscode integration"
```

### Task 9: Deferred Work List (Do Not Implement In This Pass)

**Files:**
- No code changes

Document these explicitly as deferred after verification:
- full OpenCode tool lifecycle parity
- child session/subagent visualization parity
- permission bubble parity unless official events are confirmed and reliable
- OpenCode external-session discovery
- making OpenCode the default runtime without beta/feature gating if upstream behavior is still uncertain
