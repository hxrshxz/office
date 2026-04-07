# LiveKit Host Setup UI Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let the host finish LiveKit setup from the existing Pixel Agents settings UI, persist that config cleanly, and immediately republish room readiness so collaboration rooms can transition to `host-ready` without editing config files.

**Architecture:** Keep the current config-file-backed LiveKit model, but expose the existing `livekit` object through the same settings pipeline already used for collaboration settings. The extension host remains the source of truth for readiness, and the webview only needs minimal state plumbing plus a small CTA when the host has not configured LiveKit yet.

**Tech Stack:** TypeScript, VS Code extension host, React webview UI, existing config persistence in `src/configPersistence.ts`, Node test runner with `tsx`.

---

### Task 1: Normalize Persisted LiveKit Settings

**Files:**
- Modify: `src/configPersistence.ts`
- Test: `src/configPersistence.test.ts`

**Step 1: Write the failing test**

Extend `src/configPersistence.test.ts` with coverage that locks the desired normalization behavior for `livekit`:

```ts
const parsedConfig = readConfigFromJson({
  externalAssetDirectories: [],
  livekit: {
    apiKey: '  API123  ',
    apiSecret: '  secret-123  ',
    serverUrl: '  wss://livekit.example.test  ',
  },
});

assert.deepEqual(parsedConfig.livekit, {
  apiKey: 'API123',
  apiSecret: 'secret-123',
  serverUrl: 'wss://livekit.example.test',
});
```

Also add one empty-value case:

```ts
assert.deepEqual(
  readConfigFromJson({
    externalAssetDirectories: [],
    livekit: { apiKey: ' ', apiSecret: ' ', serverUrl: ' ' },
  }).livekit,
  {},
);
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/configPersistence.test.ts
```

Expected:
- FAIL if `livekit` trimming/empty normalization is not locked precisely enough yet.

**Step 3: Write minimal implementation**

In `src/configPersistence.ts`:
- keep `PixelAgentsLiveKitConfig` as the persisted shape
- normalize `apiKey`, `apiSecret`, and `serverUrl` with the existing `normalizeConfiguredValue()` helper
- preserve the current minimal output shape so blank values become omitted keys, not whitespace strings
- do not add new persistence files or a separate LiveKit config path

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/configPersistence.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/configPersistence.ts src/configPersistence.test.ts
git commit -s -m "test: lock livekit config normalization"
```

### Task 2: Extend Provider Settings Save/Load and Republish Readiness

**Files:**
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `src/types.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`

**Step 1: Write the failing test**

Extend `src/PixelAgentsViewProvider.test.ts` with one settings round-trip test and one readiness republish test.

Settings round-trip example:

```ts
await emit({
  type: 'saveSettings',
  settings: {
    livekit: {
      apiKey: 'API123',
      apiSecret: 'secret-123',
      serverUrl: 'wss://livekit.example.test',
    },
  },
});

const settingsLoaded = webview.postedMessages.find(
  (message) => message.type === 'settingsLoaded',
);

assert.deepEqual(settingsLoaded?.livekit, {
  apiKey: 'API123',
  apiSecret: 'secret-123',
  serverUrl: 'wss://livekit.example.test',
});
```

Host-readiness republish example:

```ts
await hostWebview.emit({ type: 'collabCreateRoom' });
hostWebview.webview.postedMessages.length = 0;

await hostWebview.emit({
  type: 'saveSettings',
  settings: {
    livekit: {
      apiKey: 'API123',
      apiSecret: 'secret-123',
      serverUrl: 'wss://livekit.example.test',
    },
  },
});

assert.ok(
  hostWebview.webview.postedMessages.some(
    (message) =>
      message.type === 'liveKitCallStatus' && message.readiness === 'host-ready',
  ),
);
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL because `saveSettings` only carries `collab` today.
- FAIL because the provider does not republish room readiness after a host saves LiveKit settings from the UI.

**Step 3: Write minimal implementation**

In `src/types.ts`, extend `SettingsLoadedMessage` with an optional `livekit` object:

```ts
livekit?: {
  apiKey?: string;
  apiSecret?: string;
  serverUrl?: string;
};
```

In `src/PixelAgentsViewProvider.ts`:
- read `message.settings.livekit` alongside `message.settings.collab`
- merge the normalized `livekit` object into `writeConfig()` using the existing config path
- include `livekit: readConfig().livekit` in both the immediate `settingsLoaded` response and the `webviewReady` bootstrap payload
- after `writeConfig()` and `recreateRoomClient()`, call `publishRoomCallReadiness()` so an active host room republishes `host-ready` immediately
- keep the existing room/client recreation flow intact; do not redesign join/call behavior

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/PixelAgentsViewProvider.ts src/PixelAgentsViewProvider.test.ts src/types.ts
git commit -s -m "feat: save livekit settings through the provider"
```

### Task 3: Thread LiveKit Settings Through Webview State and Messages

**Files:**
- Modify: `webview-ui/src/components/settingsModalMessage.ts`
- Modify: `webview-ui/src/hooks/useExtensionMessages.ts`
- Modify: `webview-ui/src/App.tsx`
- Modify: `webview-ui/src/components/BottomToolbar.tsx`
- Test: `webview-ui/test/settingsModal.test.ts`
- Test: `webview-ui/test/useExtensionMessages.test.ts`

**Step 1: Write the failing test**

Extend `webview-ui/test/settingsModal.test.ts` so the settings message builder carries both `collab` and `livekit`:

```ts
assert.deepEqual(
  buildSettingsMessage(
    { mode: 'internet', backendUrl: 'https://collab.example.test' },
    { apiKey: 'API123', apiSecret: 'secret-123', serverUrl: 'wss://livekit.example.test' },
  ),
  {
    type: 'saveSettings',
    settings: {
      collab: { mode: 'internet', backendUrl: 'https://collab.example.test' },
      livekit: {
        apiKey: 'API123',
        apiSecret: 'secret-123',
        serverUrl: 'wss://livekit.example.test',
      },
    },
  },
);
```

Extend `webview-ui/test/useExtensionMessages.test.ts` with one bootstrap assertion:

```ts
const next = applyBootstrapMessage(
  { layoutReady: false, bootstrapError: null, voicePromptAvailable: false },
  {
    type: 'settingsLoaded',
    livekit: { serverUrl: 'wss://livekit.example.test' },
  },
);

assert.equal(next.voicePromptAvailable, false);
```

Then add a state test around the hook reducer path that `settingsLoaded.livekit` is stored for the modal props.

**Step 2: Run test to verify it fails**

Run:

```bash
npm --prefix webview-ui test
```

Expected:
- FAIL because the settings message builder cannot include `livekit` yet.
- FAIL because the webview does not retain `settingsLoaded.livekit` for the modal.

**Step 3: Write minimal implementation**

In `webview-ui/src/components/settingsModalMessage.ts`:
- replace `buildCollabSettingsMessage()` with a minimal builder that returns one `saveSettings` payload containing both `collab` and `livekit`

In `webview-ui/src/hooks/useExtensionMessages.ts`:
- add webview state for the optional `livekit` settings object
- update the `settingsLoaded` branch to store `msg.livekit` without changing unrelated bootstrap behavior

In `webview-ui/src/App.tsx` and `webview-ui/src/components/BottomToolbar.tsx`:
- pass the stored `livekit` config down to `SettingsModal`
- keep the existing modal ownership and toolbar structure unchanged

Do not introduce a new global settings store.

**Step 4: Run test to verify it passes**

Run:

```bash
npm --prefix webview-ui test
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add webview-ui/src/components/settingsModalMessage.ts webview-ui/src/hooks/useExtensionMessages.ts webview-ui/src/App.tsx webview-ui/src/components/BottomToolbar.tsx webview-ui/test/settingsModal.test.ts webview-ui/test/useExtensionMessages.test.ts
git commit -s -m "feat: thread livekit settings through the webview"
```

### Task 4: Add Minimal LiveKit Fields to SettingsModal

**Files:**
- Modify: `webview-ui/src/components/SettingsModal.tsx`
- Modify: `webview-ui/test/settingsModal.test.ts`

**Step 1: Write the failing test**

Add a focused test for the modal save payload so the UI fields are locked to the existing settings channel:

```ts
assert.deepEqual(
  buildSettingsMessage(
    { mode: 'local', backendUrl: '' },
    {
      apiKey: 'API123',
      apiSecret: 'secret-123',
      serverUrl: 'wss://livekit.example.test',
    },
  ).settings.livekit,
  {
    apiKey: 'API123',
    apiSecret: 'secret-123',
    serverUrl: 'wss://livekit.example.test',
  },
);
```

If needed, add a small component-level assertion in the same test file that the labels `LiveKit API Key`, `LiveKit API Secret`, and `LiveKit Server URL` render when the modal is open.

**Step 2: Run test to verify it fails**

Run:

```bash
npm --prefix webview-ui test
```

Expected:
- FAIL because the modal has no LiveKit fields and no save path for them.

**Step 3: Write minimal implementation**

In `webview-ui/src/components/SettingsModal.tsx`:
- add local state for `apiKey`, `apiSecret`, and `serverUrl`, seeded from the new `livekitConfig` prop
- render three plain text inputs in the existing Collaboration section, below the backend URL controls
- on change, post the unified `saveSettings` payload using the shared builder
- trim values before sending, but do not add validation, masking workflows, or a setup wizard
- keep the current pixel-modal layout and interaction model

**Step 4: Run test to verify it passes**

Run:

```bash
npm --prefix webview-ui test
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add webview-ui/src/components/SettingsModal.tsx webview-ui/test/settingsModal.test.ts
git commit -s -m "feat: add livekit fields to settings modal"
```

### Task 5: Add the Minimal Host Setup CTA in the Collab Panel

**Files:**
- Modify: `webview-ui/src/collab/CollabPanel.tsx`
- Test: `webview-ui/test/collabPanel.test.ts`

**Step 1: Write the failing test**

Extend `webview-ui/test/collabPanel.test.ts` so the host-missing state shows a setup prompt instead of only a passive label:

```ts
const hostMissingView = CollabPanel({
  isOpen: true,
  inRoom: true,
  roomId: 'room-host',
  role: 'host',
  joinRoomId: '',
  participants: [],
  displayedAgents: [],
  sharedLayoutSummary: null,
  panelMode: 'host-room',
  localServerStatus: { status: 'running', backendUrl: 'http://127.0.0.1:8787' },
  invite: null,
  callReadiness: 'host-not-configured',
  onJoinRoomIdChange: () => {},
  onCreateRoom: () => {},
  onJoinRoom: () => {},
  onCopyInvite: () => {},
  onToggleCall: () => {},
  onToggleChat: () => {},
});

assert.match(collectText(hostMissingView), /Configure LiveKit in Settings/);
```

**Step 2: Run test to verify it fails**

Run:

```bash
npm --prefix webview-ui test
```

Expected:
- FAIL because the host-missing UI only says `Host not configured` today.

**Step 3: Write minimal implementation**

In `webview-ui/src/collab/CollabPanel.tsx`:
- keep the existing role/readiness label logic
- when `role === 'host'` and `callReadiness === 'host-not-configured'`, render one extra setup line such as `Configure LiveKit in Settings to enable room calls.`
- do not add a new modal flow, button wiring, or call-flow redesign in this task

**Step 4: Run test to verify it passes**

Run:

```bash
npm --prefix webview-ui test
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add webview-ui/src/collab/CollabPanel.tsx webview-ui/test/collabPanel.test.ts
git commit -s -m "feat: add host livekit setup prompt"
```

## Verification Commands

Run the focused regression set after Task 5:

```bash
node --import tsx src/configPersistence.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
npm --prefix webview-ui test
npm run build
```

Expected:
- All targeted extension and webview tests pass.
- Full build passes.
- Host settings save updates `~/.pixel-agents/config.json`, and an active host room republishes `liveKitCallStatus` with `readiness: 'host-ready'` after valid LiveKit values are saved.

Plan complete and saved to `docs/plans/2026-04-08-livekit-host-setup-ui.md`. Two execution options:

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

Which approach?
