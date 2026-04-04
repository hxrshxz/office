# OpenCode Phase 2 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Extend the stable OpenCode presence-first milestone to support fine-grained tool lifecycle, live smoke validation against a real OpenCode server, explicit permission/waiting states, and child-session/subagent visualization.

**Architecture:** Keep the existing office UI and message model as the primary contract. Expand the backend event normalization path in `src/openCodeActivitySource.ts` and `src/PixelAgentsViewProvider.ts` to emit the same high-level messages already used by the Claude transcript path (`agentToolStart`, `agentToolDone`, `agentToolPermission`, `subagentToolStart`, etc.). Validate the contract early with one opt-in live smoke path against real `opencode serve`, then add permissions and child-session handling incrementally.

**Tech Stack:** VS Code extension host, TypeScript, existing Pixel Agents webview, OpenCode server/SSE, React webview state hooks, `@vscode/test-electron`, Playwright smoke helpers, Node-based targeted tests.

---

### Task 1: Expand Normalized OpenCode Event Schema

**Files:**
- Modify: `src/types.ts`
- Modify: `src/openCodeActivitySource.ts`
- Test: `src/openCodeActivitySource.test.ts`

**Step 1: Write the failing test**

Add failing tests for normalized OpenCode tool-part mapping covering:
- tool start from `message.part.updated` with `part.type === 'tool'`
- tool running/progress update without creating duplicate active tools
- tool completion
- tool error completion

Use stable IDs from OpenCode payloads (`callID`, `sessionID`, tool name).

**Step 2: Run test to verify it fails**

Run:
```bash
node --import tsx src/openCodeActivitySource.test.ts
```

Expected:
- FAIL because the current schema only supports coarse `agentStatus` / `agentToolsClear`.

**Step 3: Write minimal implementation**

Expand the normalized event union minimally to support the current webview contract:
- `agentToolStart`
- `agentToolDone`
- optional `toolName` / `taskLabel`

Do not redesign the protocol.

**Step 4: Run test to verify it passes**

Run:
```bash
node --import tsx src/openCodeActivitySource.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/types.ts src/openCodeActivitySource.ts src/openCodeActivitySource.test.ts
git commit -m "feat: add normalized opencode tool lifecycle events"
```

### Task 2: Map Primary-Session Tool Lifecycle Into Existing Office Events

**Files:**
- Modify: `src/openCodeActivitySource.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `webview-ui/src/hooks/useExtensionMessages.ts` only if absolutely required
- Test: `src/openCodeActivitySource.test.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`

**Step 1: Write the failing test**

Add failing tests for:
- a tool entering `pending`/`running` emits the correct active tool message
- a later update for the same tool call updates existing state instead of duplicating
- terminal `completed`/`error` emits `agentToolDone`
- idle still clears tool state correctly

**Step 2: Run test to verify it fails**

Run:
```bash
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL on missing mapping/propagation.

**Step 3: Write minimal implementation**

Implement only the primary-session tool lifecycle mapping.

Do not implement yet:
- permission prompts
- subagents
- live E2E harness changes

**Step 4: Run test to verify it passes**

Run:
```bash
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/openCodeActivitySource.ts src/PixelAgentsViewProvider.ts src/openCodeActivitySource.test.ts src/PixelAgentsViewProvider.test.ts
git commit -m "feat: map primary opencode tool lifecycle to office events"
```

### Task 3: Add One Opt-In Live OpenCode Smoke Path

**Files:**
- Modify/Create: `e2e/tests/` live smoke spec
- Modify: `e2e/helpers/launch.ts` only if required
- Modify: `e2e/helpers/webview.ts` only if required
- Modify: `package.json` if an opt-in command is needed

**Step 1: Write the failing test**

Add one opt-in live smoke spec guarded by env, for example:
- `PIXEL_E2E_LIVE_OPENCODE=1`

Scenario:
- open the extension in a real VS Code/Electron instance
- use a real local OpenCode server/session
- assert agent presence appears and one real activity update is observed

**Step 2: Run test to verify it fails**

Run the targeted live smoke command only when env is set.

Expected:
- FAIL if the live path is not wired correctly yet.

**Step 3: Write minimal implementation**

Only add the smallest harness/hooks needed to make the live smoke path workable.

Keep it opt-in and serial.

**Step 4: Run test to verify it passes**

Run the same live smoke command.

Expected:
- PASS when environment prerequisites are present.

**Step 5: Commit**

```bash
git add e2e package.json
git commit -m "test: add live opencode smoke path"
```

### Task 4: Add Explicit OpenCode Permission/Waiting Mapping

**Files:**
- Modify: `src/types.ts`
- Modify: `src/openCodeActivitySource.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: `src/openCodeActivitySource.test.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`

**Step 1: Write the failing test**

Add failing tests for:
- permission asked -> `agentToolPermission`
- permission replied/cleared -> `agentToolPermissionClear`
- question/approval-like pending state mapped only from explicit OpenCode signals, not inactivity inference

**Step 2: Run test to verify it fails**

Run:
```bash
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL on missing permission event mapping.

**Step 3: Write minimal implementation**

Implement explicit permission/waiting mapping using real OpenCode event signals only.

Do not infer permissions from idle or timing heuristics.

**Step 4: Run test to verify it passes**

Run:
```bash
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/types.ts src/openCodeActivitySource.ts src/PixelAgentsViewProvider.ts src/openCodeActivitySource.test.ts src/PixelAgentsViewProvider.test.ts
git commit -m "feat: add explicit opencode permission state mapping"
```

### Task 5: Add Child-Session / Subagent Spawn Mapping

**Files:**
- Modify: `src/types.ts`
- Modify: `src/openCodeActivitySource.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `webview-ui/src/hooks/useExtensionMessages.ts` only if needed for replay gaps
- Test: `src/openCodeActivitySource.test.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`

**Step 1: Write the failing test**

Add failing tests for:
- a `subtask`/child-session signal spawns the subagent event path
- child tool events map to `subagentToolStart` / `subagentToolDone`
- child completion maps to `subagentClear`

Use child session identity, not status-string parsing.

**Step 2: Run test to verify it fails**

Run:
```bash
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL because child-session mapping does not exist yet.

**Step 3: Write minimal implementation**

Implement only a first-class child-session/subagent mapping for the current event model.

Do not attempt nested/hierarchical visualization beyond one parent-child layer unless already natural.

**Step 4: Run test to verify it passes**

Run:
```bash
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/types.ts src/openCodeActivitySource.ts src/PixelAgentsViewProvider.ts src/openCodeActivitySource.test.ts src/PixelAgentsViewProvider.test.ts
git commit -m "feat: add opencode child-session subagent mapping"
```

### Task 6: Replay Active Permission + Subagent State On Reload

**Files:**
- Modify: `src/agentManager.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: `src/agentManager.test.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`

**Step 1: Write the failing test**

Add failing tests for webview reload/reconnect ensuring that active:
- tool state
- permission state
- subagent state

are replayed using existing event names after `existingAgents`.

**Step 2: Run test to verify it fails**

Run:
```bash
node --import tsx src/agentManager.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL on missing replay for permission/subagent-active state.

**Step 3: Write minimal implementation**

Replay the existing event sequence instead of inventing a snapshot protocol.

**Step 4: Run test to verify it passes**

Run:
```bash
node --import tsx src/agentManager.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/agentManager.ts src/PixelAgentsViewProvider.ts src/agentManager.test.ts src/PixelAgentsViewProvider.test.ts
git commit -m "feat: replay opencode permission and subagent state after reload"
```

### Task 7: Run Phase-2 Verification

**Files:**
- No code changes required unless verification fails

**Step 1: Run targeted test suites**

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

**Step 2: Run full build**

Run:
```bash
npm run build
```

Expected:
- PASS

**Step 3: Run live smoke when configured**

Run the opt-in live smoke command.

Expected:
- PASS when env prerequisites are present
- SKIP/exit cleanly when env is absent

**Step 4: Manual preview**

Run:
```bash
cd webview-ui && npm run dev -- --host 0.0.0.0
```

Expected:
- browser mock still renders cleanly

**Step 5: Commit**

```bash
git add .
git commit -m "feat: add opencode phase 2 event parity"
```

### Task 8: Deferred Work (Still Not Included)

**Files:**
- No code changes

Explicitly defer:
- full multi-level nested subagent trees
- exact tool-output streaming visualization beyond current office event model
- remote/proxied OpenCode server hardening
- broad CI enforcement of real live OpenCode smoke
