# Reintegrate Preserved Functionality Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reintroduce the preserved voice, collaboration, chat, call, and runtime functionality from `preserve-current-functionality` onto the known-good `c6a2b79` baseline without regressing the restored idle/running/subagent UI behavior.

**Architecture:** Reintegrate the preserved branch in four controlled batches rather than replaying the old combined commits. Keep the new `DebugView` idle -> running -> subagent-running regression test as the guardrail after every risky batch, especially around `PixelAgentsViewProvider.ts`, `useExtensionMessages.ts`, `officeState.ts`, and protocol/types changes.

**Tech Stack:** VS Code extension host, TypeScript, React, Vite, Node test runner, browser-mock webview tests.

---

### Task 1: Batch 1 Diff Extraction

**Files:**
- Read donor diff from: `preserve-current-functionality`
- Modify plan target list only after diff review

**Step 1: Identify Batch 1 files**

Files to port first:
- `src/capabilities/featureFlags.ts`
- `src/capabilities/index.ts`
- `src/capabilities/types.ts`
- `src/promptDelivery.ts`
- `src/runtimeAdapter.ts`
- `src/runtimeAdapter.test.ts`
- `src/openCodeSession.ts`
- `src/openCodeSession.test.ts`
- `src/agentManager.ts`
- `src/agentManager.test.ts`
- `src/transcriptParser.ts`
- `src/types.ts`
- seam-only hunks in `src/PixelAgentsViewProvider.ts`
- matching seam tests in `src/PixelAgentsViewProvider.test.ts`
- matching seam tests in `src/extension.test.ts`

**Step 2: Extract donor hunks with subagents**

Run scout subagents to identify only the seam/contract hunks from the donor worktree.

**Step 3: Record precise hunk targets before edits**

Document which hunks are safe to port without voice/collab UI.

**Step 4: Commit plan progress only if needed**

No commit required yet.

### Task 2: Batch 1 TDD Guardrail

**Files:**
- Test: `webview-ui/test/browserStartup.test.ts`
- Test: any newly touched provider/runtime/session tests

**Step 1: Re-run the existing browser regression test before Batch 1 changes**

Run: `cd webview-ui && npm test -- test/browserStartup.test.ts`
Expected: PASS on current baseline.

**Step 2: Re-run targeted baseline backend tests before Batch 1 changes**

Run:
- `node --import tsx src/runtimeAdapter.test.ts`
- `node --import tsx src/openCodeSession.test.ts`
- `node --import tsx src/agentManager.test.ts`

Expected: PASS.

**Step 3: If Batch 1 requires changed behavior, add failing test first**

Only add/adjust tests if the seam additions need new assertions. Otherwise preserve the current passing guardrail.

### Task 3: Implement Batch 1

**Files:**
- Modify the Batch 1 files listed above

**Step 1: Port minimal capability/prompt/runtime seam code**

Do not port voice/collab UI behavior yet.

**Step 2: Keep `PixelAgentsViewProvider.ts` edits narrowly scoped**

Only bring in capability contract, prompt delivery, and runtime/session seam changes.

**Step 3: Keep `src/types.ts` message additions synchronized**

Do not partially port message shapes.

**Step 4: Run targeted tests**

Run:
- `node --import tsx src/runtimeAdapter.test.ts`
- `node --import tsx src/openCodeSession.test.ts`
- `node --import tsx src/agentManager.test.ts`
- `node --import tsx src/PixelAgentsViewProvider.test.ts`
- `node --import tsx src/extension.test.ts`
- `cd webview-ui && npm test -- test/browserStartup.test.ts`

Expected: PASS.

### Task 4: Batch 2 Voice Reintegration

**Files:**
- `src/speech/handyBridgeClient.ts`
- `src/speech/index.ts`
- `src/speech/types.ts`
- `src/configPersistence.ts`
- `src/configPersistence.test.ts`
- `webview-ui/src/voice/VoicePromptBox.tsx`
- `webview-ui/src/voice/index.ts`
- `webview-ui/src/voice/voiceInputState.ts`
- `webview-ui/src/components/BottomToolbar.tsx`
- `webview-ui/src/components/SettingsModal.tsx`
- voice-only hunks in `webview-ui/src/App.tsx`
- voice-only hunks in `src/PixelAgentsViewProvider.ts`
- matching voice tests in `src/PixelAgentsViewProvider.test.ts`
- matching voice tests in `src/extension.test.ts`

**Step 1: If new voice behavior needs new tests, add failing tests first**

Target:
- `src/configPersistence.test.ts`
- `src/extension.test.ts`
- `webview-ui/test/useExtensionMessages.test.ts`

**Step 2: Port bridge-client-only voice functionality**

Do not port runtime launch yet.

**Step 3: Re-run guardrails**

Run:
- `node --import tsx src/configPersistence.test.ts`
- `node --import tsx src/PixelAgentsViewProvider.test.ts`
- `node --import tsx src/extension.test.ts`
- `cd webview-ui && npm test`

Expected: PASS.

### Task 5: Batch 3 Collaboration/Chat/Call Reintegration

**Files:**
- `src/chat/types.ts`
- `src/call/signalingClient.ts`
- `src/call/types.ts`
- `src/collab/index.ts`
- `src/collab/roomClient.ts`
- `src/collab/roomStatePublisher.ts`
- `src/collab/types.ts`
- `webview-ui/src/chat/ChatPanel.tsx`
- `webview-ui/src/chat/chatState.ts`
- `webview-ui/src/collab/CollabPanel.tsx`
- `webview-ui/src/collab/types.ts`
- `webview-ui/src/collab/useCollabState.ts`
- collab/chat/call hunks in `webview-ui/src/App.tsx`
- collab/chat/call hunks in `webview-ui/src/hooks/useExtensionMessages.ts`
- collab-only hunks in `webview-ui/src/office/engine/officeState.ts`
- matching tests in `webview-ui/test/useExtensionMessages.test.ts`
- matching provider/extension tests

**Step 1: Add failing tests for any new reducer/message-flow behavior first**

Focus on `useExtensionMessages` and provider tests.

**Step 2: Port collaboration foundation serially**

Do not land large unrelated `App.tsx` and `useExtensionMessages.ts` edits in one unreviewed shot.

**Step 3: Re-run guardrails**

Run:
- `node --import tsx src/PixelAgentsViewProvider.test.ts`
- `node --import tsx src/extension.test.ts`
- `cd webview-ui && npm test`

Expected: PASS.

### Task 6: Batch 4 Runtime Launch And Backend Transport

**Files:**
- `src/speech/handyBridgeRuntime.ts`
- backend-transport hunks in `src/collab/roomClient.ts`
- `src/collab/roomClient.test.ts`
- related runtime/collab types
- related provider/extension tests

**Step 1: Add failing tests first for runtime launch and backend-capable transport**

Target:
- `src/collab/roomClient.test.ts`
- `src/extension.test.ts`

**Step 2: Port runtime launch and transport selection last**

Keep the operational complexity out of earlier batches.

**Step 3: Re-run guardrails**

Run:
- `node --import tsx src/collab/roomClient.test.ts`
- `node --import tsx src/extension.test.ts`
- `cd webview-ui && npm test`

Expected: PASS.

### Task 7: Final Verification

**Files:**
- Whole project verification

**Step 1: Run backend tests**

Run:
- `node --import tsx src/runtimeAdapter.test.ts`
- `node --import tsx src/openCodeSession.test.ts`
- `node --import tsx src/agentManager.test.ts`
- `node --import tsx src/openCodeActivitySource.test.ts`
- `node --import tsx src/PixelAgentsViewProvider.test.ts`
- `node --import tsx src/extension.test.ts`
- `node --import tsx src/collab/roomClient.test.ts`

**Step 2: Run webview tests**

Run: `cd webview-ui && npm test`

**Step 3: Run full build**

Run: `npm run build`

**Step 4: Manual smoke**

Reload Extension Dev Host and verify:
- parent starts idle
- parent becomes running on work
- subagents appear and run
- reintroduced voice/collab/chat/call surfaces still work
