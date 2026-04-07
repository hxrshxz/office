# Easy-Mode Collaboration UI Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make `CollabPanel` the default host/guest collaboration flow so a user can start or join a local room from the panel with minimal setup, while keeping advanced transport configuration in settings.

**Architecture:** Keep the existing room-client architecture, but stop treating the collab transport as a one-time decision at provider startup. The extension should own a small local-server lifecycle state machine and publish that state to the webview, while the webview renders simple host/guest states in `CollabPanel` and leaves future-facing transport configuration in `SettingsModal`.

**Tech Stack:** TypeScript, VS Code extension host, React webview UI, existing collab room client, Node test runner with `tsx`, existing webview node tests.

---

### Task 1: Add Provider-Managed Local Server Lifecycle and Message Contract

**Files:**
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`
- Modify: `src/collab/roomClient.ts`
- Test: `src/collab/roomClient.test.ts`
- Modify: `src/collab/types.ts`

**Step 1: Write the failing test**

Add one provider regression test that proves the webview can start and stop the local collab backend and receives status updates:

```ts
await emit({ type: 'startLocalCollabServer' });

assert.deepEqual(postedMessages.at(-1), {
  type: 'localCollabServerStatus',
  status: 'running',
  backendUrl: 'http://127.0.0.1:8787',
});

await emit({ type: 'stopLocalCollabServer' });

assert.deepEqual(postedMessages.at(-1), {
  type: 'localCollabServerStatus',
  status: 'stopped',
  backendUrl: null,
});
```

Add one room-client test that proves transport selection can be recreated after the backend URL changes instead of being locked at provider construction time:

```ts
const firstClient = createRoomClient({ backendUrl: undefined, fetch: undefined });
assert.equal(firstClient.getTransportInfo().kind, 'in-process');

const secondClient = createRoomClient({ backendUrl: 'http://127.0.0.1:8787', fetch });
assert.deepEqual(secondClient.getTransportInfo(), {
  kind: 'websocket',
  backendUrl: 'http://127.0.0.1:8787',
});
```

Also add message-contract assertions for the new types:
- webview -> extension: `startLocalCollabServer`, `stopLocalCollabServer`
- extension -> webview: `localCollabServerStatus`

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- FAIL because the provider does not expose local server lifecycle messages yet.
- FAIL because the provider still commits to one collab transport too early.

**Step 3: Write minimal implementation**

Implement the smallest provider-side lifecycle that supports the easy flow:

```ts
type LocalCollabServerStatus = 'stopped' | 'starting' | 'running' | 'stopping' | 'error';

interface LocalCollabServerState {
  status: LocalCollabServerStatus;
  backendUrl: string | null;
  errorMessage?: string;
}
```

In `src/PixelAgentsViewProvider.ts`:
- handle `startLocalCollabServer` by starting or reusing the local backend server
- handle `stopLocalCollabServer` by stopping it and clearing the backend URL
- post `localCollabServerStatus` after every transition
- recreate the provider-owned collab backend transport after server start instead of keeping a stale client instance
- keep the change minimal: do not redesign unrelated room logic or LiveKit logic

In `src/collab/types.ts`, add exact message payload types for the three new messages so the provider and webview share one contract.

In `src/collab/roomClient.ts`, keep transport creation explicit and re-creatable. Do not add persistence in this task.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/PixelAgentsViewProvider.ts src/PixelAgentsViewProvider.test.ts src/collab/roomClient.ts src/collab/roomClient.test.ts src/collab/types.ts
git commit -s -m "feat: add local collab server lifecycle messages"
```

### Task 2: Make CollabPanel the Easy Host/Guest Flow Surface

**Files:**
- Modify: `webview-ui/src/collab/CollabPanel.tsx`
- Modify: `webview-ui/src/collab/useCollabState.ts`
- Modify: `webview-ui/src/hooks/useExtensionMessages.ts`
- Modify: `webview-ui/src/App.tsx`
- Test: `webview-ui/test/collabPanel.test.ts`
- Test: `webview-ui/test/useExtensionMessages.test.ts`

**Step 1: Write the failing test**

Create one `CollabPanel` test for the host flow and one for the guest flow.

Host flow test:

```ts
renderCollabPanel({
  inRoom: false,
  role: null,
  localServerStatus: { status: 'stopped', backendUrl: null },
});

clickText('Start Collaboration');

assert.deepEqual(postedMessages, [{ type: 'startLocalCollabServer' }]);
```

Then rerender with room state and verify the panel shows:
- room code
- copy invite action
- participants
- call action
- chat action

Guest flow test:

```ts
renderCollabPanel({ inRoom: false, roomId: null, role: null });
typeIntoRoomCode('team-sync-demo');
clickText('Join Room');

assert.deepEqual(postedMessages.at(-1), {
  type: 'collabJoinRoom',
  roomId: 'team-sync-demo',
});
```

Add one `useExtensionMessages` test that proves `localCollabServerStatus` updates the webview collaboration state without requiring a room join first.

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
```

Expected:
- FAIL because `CollabPanel` is not yet the full easy-mode surface.
- FAIL because local server status is not stored in webview state.

**Step 3: Write minimal implementation**

Update `webview-ui/src/collab/useCollabState.ts` so the panel state is driven by a small set of explicit UI modes:

```ts
type EasyCollabPanelMode =
  | 'disconnected'
  | 'starting-local-room'
  | 'host-room'
  | 'join-ready'
  | 'guest-room';
```

Render the smallest possible easy-mode states in `webview-ui/src/collab/CollabPanel.tsx`:
- no room: `Start Collaboration` primary button
- no room: room-code input + `Join Room`
- host room: room code, copy invite, participant list, call/chat actions
- guest room: shared room state, participant list, call/chat actions

In `webview-ui/src/hooks/useExtensionMessages.ts`, store `localCollabServerStatus` alongside the existing room state.

In `webview-ui/src/App.tsx`, wire the panel actions to:
- `startLocalCollabServer`
- `collabCreateRoom` after the backend is running
- `collabJoinRoom` for guests

Keep this task UI-only:
- do not add browser guest mode
- do not move advanced backend configuration into the panel
- do not redesign unrelated toolbar or call UI

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add webview-ui/src/collab/CollabPanel.tsx webview-ui/src/collab/useCollabState.ts webview-ui/src/hooks/useExtensionMessages.ts webview-ui/src/App.tsx webview-ui/test/collabPanel.test.ts webview-ui/test/useExtensionMessages.test.ts
git commit -s -m "feat: add easy-mode collab panel flow"
```

### Task 3: Move Advanced Transport Controls into Settings Only

**Files:**
- Modify: `webview-ui/src/components/SettingsModal.tsx`
- Test: `webview-ui/test/settingsModal.test.ts`
- Modify: `src/configPersistence.ts`
- Test: `src/configPersistence.test.ts`
- Modify: `src/collab/types.ts`

**Step 1: Write the failing test**

Add one settings UI test that proves advanced collab controls are limited to mode selection and a backend URL field:

```ts
renderSettingsModal({
  collab: { mode: 'local', backendUrl: '' },
});

clickText('Internet');
typeIntoLabel('Remote Backend URL', 'https://collab.example.test');

assert.deepEqual(postedMessages.at(-1), {
  type: 'saveSettings',
  settings: {
    collab: { mode: 'internet', backendUrl: 'https://collab.example.test' },
  },
});
```

Add one config-persistence test for the new shape:

```ts
const config = readConfigFromJson({
  externalAssetDirectories: [],
  collab: { mode: 'internet', backendUrl: 'https://collab.example.test' },
});

assert.deepEqual(config.collab, {
  mode: 'internet',
  backendUrl: 'https://collab.example.test',
});
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx/esm --test webview-ui/test/settingsModal.test.ts
node --import tsx src/configPersistence.test.ts
```

Expected:
- FAIL because settings do not yet expose or persist the easy-mode advanced collab options.

**Step 3: Write minimal implementation**

Extend the persisted config shape just enough for the future internet flow:

```ts
interface PixelAgentsCollabConfig {
  mode?: 'local' | 'internet';
  backendUrl?: string;
}
```

Update `webview-ui/src/components/SettingsModal.tsx` so the advanced section contains only:
- `Local` vs `Internet` mode toggle
- remote backend URL text field

Rules for this task:
- `Local` means the panel easy flow should prefer provider-managed local server startup
- `Internet` means the panel should later use the configured backend URL, but do not build browser guest mode now
- keep any copy concise and future-facing
- do not duplicate these controls into `CollabPanel`

Update `src/collab/types.ts` and provider settings plumbing so the webview receives/saves the new config cleanly.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx/esm --test webview-ui/test/settingsModal.test.ts
node --import tsx src/configPersistence.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add webview-ui/src/components/SettingsModal.tsx webview-ui/test/settingsModal.test.ts src/configPersistence.ts src/configPersistence.test.ts src/collab/types.ts
git commit -s -m "feat: add advanced collab transport settings"
```

### Task 4: Add Stable Invite Metadata Groundwork Without Browser Guest Mode

**Files:**
- Create: `src/collab/inviteMetadata.ts`
- Test: `src/collab/inviteMetadata.test.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`
- Modify: `webview-ui/src/collab/useCollabState.ts`
- Modify: `webview-ui/src/collab/CollabPanel.tsx`
- Test: `webview-ui/test/collabPanel.test.ts`

**Step 1: Write the failing test**

Add one small invite-metadata helper test:

```ts
assert.deepEqual(buildInviteMetadata({
  roomId: 'team-sync-demo',
  backendUrl: 'http://127.0.0.1:8787',
}), {
  roomId: 'team-sync-demo',
  inviteCode: 'team-sync-demo',
  shareTarget: 'room',
  backendUrl: 'http://127.0.0.1:8787',
});
```

Add one provider/webview regression test proving the copied invite payload is built from stable room identity, not from a transient local-only label:

```ts
await emit({ type: 'collabCreateRoom' });

assert.equal(lastRoomState.invite?.roomId, lastRoomState.roomId);
assert.equal(lastRoomState.invite?.inviteCode, lastRoomState.roomId);
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/collab/inviteMetadata.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
```

Expected:
- FAIL because invite metadata is not yet modeled separately from the room state.

**Step 3: Write minimal implementation**

Create one tiny helper in `src/collab/inviteMetadata.ts`:

```ts
export interface CollabInviteMetadata {
  roomId: string;
  inviteCode: string;
  shareTarget: 'room';
  backendUrl?: string;
}
```

Use it only to prepare future-friendly metadata for copy/share actions:
- `roomId` is the stable identity
- `inviteCode` matches the current room identity for now
- `shareTarget` stays `'room'` so this can later become a share link without changing the panel model
- `backendUrl` is optional and only included when it helps an internet-friendly flow later

Wire the helper through provider room-state messages and the panel copy-invite action.

Explicitly do not build in this task:
- browser guest mode
- share-link URL generation
- auth or signed invites

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/collab/inviteMetadata.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/collab/inviteMetadata.ts src/collab/inviteMetadata.test.ts src/PixelAgentsViewProvider.ts src/PixelAgentsViewProvider.test.ts webview-ui/src/collab/useCollabState.ts webview-ui/src/collab/CollabPanel.tsx webview-ui/test/collabPanel.test.ts
git commit -s -m "feat: add stable collab invite metadata"
```

### Task 5: Run Focused Verification for the Easy-Mode Collaboration Slice

**Files:**
- No code changes required unless a verification failure reveals a small bug in one of the files above.

**Step 1: Run the focused extension tests**

Run:

```bash
node --import tsx src/collab/roomClient.test.ts
node --import tsx src/configPersistence.test.ts
node --import tsx src/collab/inviteMetadata.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 2: Run the focused webview tests**

Run:

```bash
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
node --import tsx/esm --test webview-ui/test/settingsModal.test.ts
```

Expected:
- PASS

**Step 3: Run lint and build checks for the touched surfaces**

Run:

```bash
npm run lint
npm run lint:webview
npm run build
```

Expected:
- PASS

**Step 4: Run one manual smoke in the Extension Development Host**

Verify this exact flow manually:
1. Open `CollabPanel`.
2. Click `Start Collaboration`.
3. Confirm the panel shows the room code and participant list.
4. Copy the invite metadata and confirm it uses the stable room ID.
5. Stop and restart the local server and confirm the panel can still create a room.
6. Paste a room code into the guest join field and confirm `Join Room` still works.
7. Open `SettingsModal` and confirm only advanced collab transport controls live there.

**Step 5: Commit**

```bash
git status
```

Expected:
- Clean working tree for the easy-collab changes, or only intentional follow-up fixes discovered during verification.

## Verification Commands

Use these exact commands before calling the feature done:

```bash
node --import tsx src/collab/roomClient.test.ts
node --import tsx src/configPersistence.test.ts
node --import tsx src/collab/inviteMetadata.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
node --import tsx/esm --test webview-ui/test/settingsModal.test.ts
npm run lint
npm run lint:webview
npm run build
```

## Notes

- Keep every code change minimal and local to this easy-mode flow.
- Follow TDD strictly: failing test first, minimal code second, passing test third.
- Do not implement browser guest mode in this plan.
- Do not move advanced transport setup back into `CollabPanel`.
- Reuse stable room identity everywhere invite/call/chat actions need a room reference.

Plan complete and saved to `docs/plans/2026-04-07-easy-collab-ui.md`. Two execution options:

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

Which approach?
