# Runtime Structure Refactor Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Land a clean `src/runtimes/` split for Claude Code and OpenCode, then remove runtime-specific assumptions from shared contracts and orchestration so the backend can later absorb a third runtime such as Codex without another large rewrite.

**Architecture:** Keep top-level product orchestration in `src/PixelAgentsViewProvider.ts`, `src/agentManager.ts`, `src/types.ts`, and `src/constants.ts`. Runtime-specific implementations live under `src/runtimes/{claudeCode,opencode}`; shared helpers live under `src/runtimes/shared` and `src/runtimes/normalized`; registry and contracts define runtime-neutral seams. Phase 1 preserves current behavior while finishing the folder split and compatibility shims. Phase 2 changes contracts and orchestration so shared types no longer encode OpenCode-only concepts or Claude-only transcript assumptions.

**Tech Stack:** VS Code extension host, TypeScript, `node --import tsx` tests, `npm run check-types`, `npm run lint`, `npm run build`.

---

## Rules

- Keep `src/PixelAgentsViewProvider.ts`, `src/agentManager.ts`, `src/types.ts`, and `src/constants.ts` top-level.
- Keep runtime-specific implementation under `src/runtimes/opencode/` and `src/runtimes/claudeCode/`.
- Do not create `src/runtimes/codex/` yet.
- Keep old top-level runtime paths as shims only while imports are still migrating.
- Do not change office behavior, agent semantics, or collaboration behavior as part of the refactor.
- Claude-specific transcript scanning must remain a Claude capability, not a default runtime assumption.
- OpenCode-specific session transport must not appear in runtime-neutral contracts when Phase 2 is complete.

---

## Verification Commands

**Focused checks during implementation:**

```bash
node --import tsx src/runtimeAdapter.test.ts
node --import tsx src/openCodeSession.test.ts
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/runtimes/claudeCode/transcriptParser.test.ts
node --import tsx src/agentManager.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
npm run check-types
```

**Final gate:**

```bash
npm run lint
npm run check-types
node --import tsx src/runtimeAdapter.test.ts
node --import tsx src/openCodeSession.test.ts
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/runtimes/claudeCode/transcriptParser.test.ts
node --import tsx src/agentManager.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
npm run build
```

---

## Phase 1: Structural Split

### Task 1: Finish Runtime Folder Ownership

**Files:**
- Modify: `src/runtimeAdapter.ts`
- Modify: `src/openCodeSession.ts`
- Modify: `src/openCodeActivitySource.ts`
- Modify: `src/fileWatcher.ts`
- Modify: `src/transcriptParser.ts`
- Modify: `src/promptDelivery.ts`
- Modify: `src/timerManager.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `src/agentManager.ts`
- Test: `src/runtimeAdapter.test.ts`
- Test: `src/openCodeSession.test.ts`
- Test: `src/openCodeActivitySource.test.ts`
- Test: `src/runtimes/claudeCode/transcriptParser.test.ts`

**Step 1: Write the failing tests**

Add or tighten assertions proving the old top-level files are only compatibility entrypoints and the runtime-specific implementations live under `src/runtimes/`:

```ts
import { getRuntimeAdapterById } from './runtimeAdapter.js';
import { getRuntimeAdapterById as getRuntimeAdapterByIdFromShim } from './runtimeAdapter.js';

assert.equal(getRuntimeAdapterById('claude-code').supportsWatchAllSessions, true);
assert.equal(getRuntimeAdapterById('opencode').supportsWatchAllSessions, false);
assert.equal(getRuntimeAdapterByIdFromShim('opencode').id, 'opencode');
```

Mirror that pattern for `openCodeSession`, `openCodeActivitySource`, `fileWatcher`, and `transcriptParser` where practical.

**Step 2: Run tests to verify they fail**

Run:

```bash
node --import tsx src/runtimeAdapter.test.ts
node --import tsx src/openCodeSession.test.ts
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/runtimes/claudeCode/transcriptParser.test.ts
```

Expected:
- FAIL until the old top-level files are only re-export shims and imports are aligned.

**Step 3: Write minimal implementation**

Make the visible ownership match the structure already introduced:

```ts
// src/openCodeSession.ts
export {
  buildOpenCodeAttachCommand,
  extractOpenCodeSessionId,
  sendOpenCodeSessionPrompt,
} from './runtimes/opencode/openCodeSession.js';
```

```ts
// src/fileWatcher.ts
export {
  dismissedJsonlFiles,
  ensureProjectScan,
  isTrackedProjectDir,
  readNewLines,
  startExternalSessionScanning,
  startFileWatching,
  startStaleExternalAgentCheck,
} from './runtimes/claudeCode/fileWatcher.js';
```

Update top-level orchestration files to import directly from `src/runtimes/...` where that improves clarity, but keep shims in place for low-risk compatibility.

**Step 4: Run tests to verify they pass**

Run:

```bash
node --import tsx src/runtimeAdapter.test.ts
node --import tsx src/openCodeSession.test.ts
node --import tsx src/openCodeActivitySource.test.ts
node --import tsx src/runtimes/claudeCode/transcriptParser.test.ts
npm run check-types
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/runtimeAdapter.ts src/openCodeSession.ts src/openCodeActivitySource.ts src/fileWatcher.ts src/transcriptParser.ts src/promptDelivery.ts src/timerManager.ts src/PixelAgentsViewProvider.ts src/agentManager.ts src/runtimeAdapter.test.ts src/openCodeSession.test.ts src/openCodeActivitySource.test.ts src/runtimes/claudeCode/transcriptParser.test.ts
git commit -s -m "refactor(runtimes): stabilize runtime folder split"
```

---

### Task 2: Keep Shared Helpers Shared, Not Runtime-Specific

**Files:**
- Modify: `src/runtimes/shared/promptDelivery.ts`
- Modify: `src/runtimes/shared/timerManager.ts`
- Modify: `src/runtimes/normalized/officeEvents.ts`
- Modify: `src/runtimes/claudeCode/transcriptParser.ts`
- Modify: `src/runtimes/opencode/openCodeActivitySource.ts`
- Test: `src/openCodeActivitySource.test.ts`
- Test: `src/runtimes/claudeCode/transcriptParser.test.ts`

**Step 1: Write the failing tests**

Lock the genuinely shared normalization behavior with focused assertions:

```ts
assert.equal(formatToolStatus('Read', { file_path: '/tmp/example.txt' }), 'Reading example.txt');
assert.equal(formatToolStatus('Task', { description: 'Investigate failure' }), 'Subtask: Investigate failure');
```

Keep one OpenCode event-shape assertion so the move does not change emitted office events.

**Step 2: Run tests to verify they fail**

Run:

```bash
node --import tsx src/runtimes/claudeCode/transcriptParser.test.ts
node --import tsx src/openCodeActivitySource.test.ts
```

Expected:
- FAIL until shared helpers are owned by `shared/` or `normalized/` instead of by one runtime module.

**Step 3: Write minimal implementation**

Only move helpers with two real consumers. Leave runtime-specific code in the runtime folders.

**Step 4: Run tests to verify they pass**

Run:

```bash
node --import tsx src/runtimes/claudeCode/transcriptParser.test.ts
node --import tsx src/openCodeActivitySource.test.ts
npm run check-types
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/runtimes/shared/promptDelivery.ts src/runtimes/shared/timerManager.ts src/runtimes/normalized/officeEvents.ts src/runtimes/claudeCode/transcriptParser.ts src/runtimes/opencode/openCodeActivitySource.ts src/openCodeActivitySource.test.ts src/runtimes/claudeCode/transcriptParser.test.ts
git commit -s -m "refactor(runtimes): extract shared runtime helpers"
```

---

## Phase 2: Runtime-Neutral Contracts

### Task 3: Remove OpenCode Types From Generic Contracts

**Files:**
- Modify: `src/runtimes/contracts/runtimeAdapter.ts`
- Modify: `src/types.ts`
- Modify: `src/runtimes/opencode/adapter.ts`
- Modify: `src/runtimes/opencode/openCodeActivityManager.ts`
- Modify: `src/runtimeAdapter.test.ts`
- Test: `src/runtimeAdapter.test.ts`

**Step 1: Write the failing tests**

Add assertions around runtime capability shape rather than OpenCode transport details. Example: adapter capability methods exist and do not require OpenCode-specific types in generic imports.

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/runtimeAdapter.test.ts
```

Expected:
- FAIL because `RuntimeAdapter` and shared state still mention `OpenCodeActivityTransport`, `openCodeSessionId`, or `openCodeServerUrl` directly.

**Step 3: Write minimal implementation**

Refactor generic contracts to express capabilities and generic runtime session metadata instead of OpenCode-specific transport:

- Move OpenCode transport typing into `src/runtimes/opencode/`.
- Replace OpenCode-only fields in shared agent state with runtime-neutral metadata, or with adapter-owned logic when shared persistence does not need the fields.
- Keep behavior identical.

**Step 4: Run tests to verify they pass**

Run:

```bash
node --import tsx src/runtimeAdapter.test.ts
npm run check-types
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/runtimes/contracts/runtimeAdapter.ts src/types.ts src/runtimes/opencode/adapter.ts src/runtimes/opencode/openCodeActivityManager.ts src/runtimeAdapter.test.ts
git commit -s -m "refactor(runtimes): make runtime contracts neutral"
```

---

### Task 4: Make Registry And Agent Lifecycle Capability-Driven

**Files:**
- Modify: `src/runtimes/registry/runtimeRegistry.ts`
- Modify: `src/agentManager.ts`
- Modify: `src/agentManager.test.ts`
- Test: `src/agentManager.test.ts`
- Test: `src/runtimeAdapter.test.ts`

**Step 1: Write the failing tests**

Add assertions that restore and launch logic are chosen by runtime capability, not by hardcoded `opencode` branching or transcript-only assumptions.

**Step 2: Run tests to verify they fail**

Run:

```bash
node --import tsx src/agentManager.test.ts
node --import tsx src/runtimeAdapter.test.ts
```

Expected:
- FAIL until registry and launch/restore logic delegate through runtime capabilities instead of runtime-name branches.

**Step 3: Write minimal implementation**

Make transcript handling optional capability and keep Claude-specific session scanning behind the Claude adapter.

**Step 4: Run tests to verify they pass**

Run:

```bash
node --import tsx src/agentManager.test.ts
node --import tsx src/runtimeAdapter.test.ts
npm run check-types
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/runtimes/registry/runtimeRegistry.ts src/agentManager.ts src/agentManager.test.ts src/runtimeAdapter.test.ts
git commit -s -m "refactor(runtimes): make runtime lifecycle capability-driven"
```

---

### Task 5: Remove Runtime-Specific Branching From Provider Wiring

**Files:**
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `src/PixelAgentsViewProvider.test.ts`
- Modify: `src/runtimes/opencode/openCodeActivityManager.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`
- Test: `src/openCodeActivitySource.test.ts`

**Step 1: Write the failing tests**

Add provider-level assertions that activity hookup goes through runtime contracts/registry without OpenCode-specific provider wiring.

**Step 2: Run tests to verify they fail**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx src/openCodeActivitySource.test.ts
```

Expected:
- FAIL until provider wiring talks to generic runtime capabilities rather than OpenCode-specific setup paths.

**Step 3: Write minimal implementation**

Keep `PixelAgentsViewProvider.ts` as product orchestration, but remove direct ownership of runtime-specific activity lifecycle where contracts can own it.

**Step 4: Run tests to verify they pass**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx src/openCodeActivitySource.test.ts
npm run check-types
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/PixelAgentsViewProvider.ts src/PixelAgentsViewProvider.test.ts src/runtimes/opencode/openCodeActivityManager.ts src/openCodeActivitySource.test.ts
git commit -s -m "refactor(runtimes): route provider through runtime capabilities"
```

---

## End State Checklist

- `src/runtimes/contracts/` contains runtime-neutral contracts.
- `src/runtimes/registry/` routes by capability and runtime identity without OpenCode-specific leakage.
- `src/runtimes/shared/` contains shared helpers only.
- `src/runtimes/normalized/` contains small event/status normalization helpers only.
- `src/runtimes/opencode/` owns OpenCode-only session and activity code.
- `src/runtimes/claudeCode/` owns Claude-only transcript and file-watching code.
- `src/agentManager.ts` and `src/PixelAgentsViewProvider.ts` remain top-level product orchestration files.
- Claude transcript scanning is still explicit and runtime-specific.
- OpenCode-specific session transport is no longer present in generic contracts or shared state.
- The codebase can later add `src/runtimes/codex/` without another contract rewrite.

Plan complete and saved to `docs/plans/2026-04-08-runtime-structure-refactor.md`. Two execution options:

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

Subagent-driven execution is already in progress in this session.
