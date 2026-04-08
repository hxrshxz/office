# Setup-Token Onboarding Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a one-time setup-token onboarding flow that lets users paste a token in the collaboration UI, resolve it locally in the extension, persist only the resolved collaboration/LiveKit config, and demote raw manual LiveKit entry to an advanced self-hosted fallback.

**Architecture:** Keep token redemption entirely inside the VS Code extension. Introduce a strict setup-token parser that resolves to the existing persisted `collab` and `livekit` config shape, then update the provider/webview contract so the token is handled transiently and never written to disk. Make `CollabPanel` the primary onboarding entry point and reduce `SettingsModal` to an advanced/self-hosted editor that no longer depends on the extension sending raw secrets back to the webview.

**Tech Stack:** TypeScript, VS Code extension host, React webview UI, existing config persistence, existing provider/webview message contracts, Node test runner with `tsx`, existing webview node tests.

---

### Task 1: Define the Setup-Token Resolution Contract

**Files:**
- Create: `src/livekit/setupToken.ts`
- Create: `src/livekit/setupToken.test.ts`
- Modify: `src/configPersistence.ts`
- Test: `src/configPersistence.test.ts`

**Step 1: Write the failing test**

Add a focused parser test that locks the accepted token payload and the resolved persisted config shape:

```ts
const resolved = parseSetupToken(validToken);

assert.deepEqual(resolved, {
  collab: {
    mode: 'internet',
    backendUrl: 'https://collab.example.test',
  },
  livekit: {
    apiKey: 'lk-api',
    apiSecret: 'lk-secret',
    serverUrl: 'wss://livekit.example.test',
  },
});
```

Add one invalid-token case that proves malformed tokens are rejected, and one config-persistence assertion that proves only resolved fields survive normalization:

```ts
assert.throws(() => parseSetupToken('bad-token'), /Invalid setup token/);

assert.deepEqual(
  readConfigFromJson({
    externalAssetDirectories: [],
    collab: { mode: 'internet', backendUrl: ' https://collab.example.test ' },
    livekit: { apiKey: ' lk-api ', apiSecret: ' lk-secret ', serverUrl: ' wss://livekit.example.test ' },
  }),
  {
    externalAssetDirectories: [],
    collab: { mode: 'internet', backendUrl: 'https://collab.example.test' },
    livekit: { apiKey: 'lk-api', apiSecret: 'lk-secret', serverUrl: 'wss://livekit.example.test' },
  },
);
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/livekit/setupToken.test.ts
node --import tsx src/configPersistence.test.ts
```

Expected:
- FAIL because no setup-token parser exists yet.
- FAIL because the new resolved-config contract is not documented in tests yet.

**Step 3: Write minimal implementation**

In `src/livekit/setupToken.ts`, add a single strict parser that:
- trims the pasted token
- validates the expected token prefix/version
- decodes the payload
- requires the resolved output to match the existing persisted config seams
- returns only:

```ts
interface ResolvedSetupTokenConfig {
  collab?: {
    mode?: 'local' | 'internet';
    backendUrl?: string;
  };
  livekit: {
    apiKey: string;
    apiSecret: string;
    serverUrl: string;
  };
}
```

In `src/configPersistence.ts`, keep persistence unchanged except for any normalization needed by the resolved values. Do not add a persisted `setupToken` field.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/livekit/setupToken.test.ts
node --import tsx src/configPersistence.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/livekit/setupToken.ts src/livekit/setupToken.test.ts src/configPersistence.ts src/configPersistence.test.ts
git commit -s -m "feat: add setup token resolution contract"
```

### Task 2: Redeem the Token in the Extension and Persist Only Resolved Config

**Files:**
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `src/types.ts`
- Modify: `src/configPersistence.ts`
- Modify: `src/PixelAgentsViewProvider.test.ts`

**Step 1: Write the failing test**

Add one provider test that proves a pasted setup token is redeemed locally and only the resolved config is written:

```ts
await emit({
  type: 'saveSettings',
  settings: {
    collab: { setupToken: validToken },
  },
});

assert.deepEqual(persistedConfig.collab, {
  mode: 'internet',
  backendUrl: 'https://collab.example.test',
});
assert.deepEqual(persistedConfig.livekit, {
  apiKey: 'lk-api',
  apiSecret: 'lk-secret',
  serverUrl: 'wss://livekit.example.test',
});
assert.equal(JSON.stringify(persistedConfig).includes('setupToken'), false);
```

Add one assertion that the post-save bootstrap message no longer returns raw LiveKit secrets to the webview:

```ts
assert.deepEqual(lastSettingsLoaded.livekit, {
  configured: true,
  source: 'setup-token',
  serverUrl: 'wss://livekit.example.test',
});
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL because the provider cannot redeem a transient setup token yet.
- FAIL because `settingsLoaded` still exposes the old raw LiveKit shape.

**Step 3: Write minimal implementation**

In `src/types.ts`, make the webview-to-extension settings contract accept a transient setup-token input and make the extension-to-webview settings contract sanitized:

```ts
collab?: {
  mode?: 'local' | 'internet';
  backendUrl?: string;
  setupToken?: string;
};

livekit?: {
  configured?: boolean;
  source?: 'setup-token' | 'manual';
  serverUrl?: string;
};
```

In `src/PixelAgentsViewProvider.ts`:
- resolve `collab.setupToken` through `parseSetupToken()` before writing config
- merge the resolved `collab` and `livekit` values into `writeConfig()`
- never persist the raw token
- keep room-client recreation and call-readiness refresh after redemption
- send only sanitized LiveKit status back to the webview

Keep this task narrow: do not redesign call join logic yet.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/PixelAgentsViewProvider.ts src/types.ts src/configPersistence.ts src/PixelAgentsViewProvider.test.ts src/livekit/setupToken.ts
git commit -s -m "feat: redeem setup tokens locally in the extension"
```

### Task 3: Make CollabPanel the Primary Onboarding Entry Point

**Files:**
- Modify: `webview-ui/src/collab/CollabPanel.tsx`
- Modify: `webview-ui/src/collab/useCollabState.ts`
- Modify: `webview-ui/src/hooks/useExtensionMessages.ts`
- Modify: `webview-ui/src/App.tsx`
- Test: `webview-ui/test/collabPanel.test.ts`
- Test: `webview-ui/test/useExtensionMessages.test.ts`

**Step 1: Write the failing test**

Add one panel test that proves the disconnected collaboration view offers the new primary action instead of sending users straight to raw LiveKit settings:

```ts
const viewText = collectText(
  CollabPanel({
    isOpen: true,
    inRoom: false,
    callReadiness: 'host-not-configured',
    // ...other required props
  }),
);

assert.match(viewText, /Paste Setup Token/);
assert.doesNotMatch(viewText, /Configure LiveKit in Settings/);
```

Add one interaction test that proves submitting a token from the panel posts a transient settings save:

```ts
assert.deepEqual(postedMessages[0], {
  type: 'saveSettings',
  settings: {
    collab: { setupToken: 'pa_setup_example' },
  },
});
```

Add one hook test that proves the success/error state is driven by the sanitized `settingsLoaded` response rather than raw secrets.

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
```

Expected:
- FAIL because the panel has no setup-token onboarding controls.
- FAIL because the webview state still assumes raw LiveKit config values.

**Step 3: Write minimal implementation**

In `webview-ui/src/collab/CollabPanel.tsx`, add the smallest inline onboarding UI that fits the current pixel-panel layout:
- `Paste Setup Token` primary button or expanded input state
- token text input/textarea
- `Apply Token` action
- compact success/error copy driven by provider responses

In `webview-ui/src/collab/useCollabState.ts` and `webview-ui/src/App.tsx`, thread the new submit/cancel state without creating a second onboarding surface.

In `webview-ui/src/hooks/useExtensionMessages.ts`, replace any direct dependence on `apiKey`/`apiSecret` with a sanitized readiness model such as `configured/source/serverUrl`.

Do not add a new wizard or a second modal in this task.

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
git commit -s -m "feat: add setup token onboarding to collab panel"
```

### Task 4: Demote Manual LiveKit Entry to Advanced Self-Hosted Settings

**Files:**
- Modify: `webview-ui/src/components/SettingsModal.tsx`
- Modify: `webview-ui/src/components/settingsModalMessage.ts`
- Test: `webview-ui/test/settingsModal.test.ts`

**Step 1: Write the failing test**

Add one settings-modal test that proves the primary raw LiveKit labels are no longer shown as first-class onboarding copy:

```ts
assert.match(markup, /Advanced Self-Hosted/);
assert.doesNotMatch(markup, /LiveKit API Key<\/span>/);
```

Add one message-builder test that proves manual/self-hosted edits still save through the existing settings path:

```ts
assert.deepEqual(
  buildSettingsMessage(
    { mode: 'internet', backendUrl: 'https://collab.example.test' },
    { manual: { apiKey: 'API123', apiSecret: 'secret-123', serverUrl: 'wss://livekit.example.test' } },
  ),
  {
    type: 'saveSettings',
    settings: {
      collab: { mode: 'internet', backendUrl: 'https://collab.example.test' },
      livekit: { manual: { apiKey: 'API123', apiSecret: 'secret-123', serverUrl: 'wss://livekit.example.test' } },
    },
  },
);
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx/esm --test webview-ui/test/settingsModal.test.ts
```

Expected:
- FAIL because Settings still presents raw LiveKit fields as the main path.
- FAIL because the message builder has no explicit advanced/manual shape.

**Step 3: Write minimal implementation**

In `webview-ui/src/components/SettingsModal.tsx`:
- rename the LiveKit area to `Advanced Self-Hosted`
- collapse or visually subordinate manual fields under that heading
- show sanitized current status (`Configured via setup token`, `Manual config`, `Not configured`) instead of echoing secrets
- keep manual save support for self-hosted users

In `webview-ui/src/components/settingsModalMessage.ts`, give the outbound shape an explicit advanced/manual branch so the UI does not imply that raw secrets are the default onboarding path.

Do not move setup-token onboarding into Settings; keep Settings as fallback only.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx/esm --test webview-ui/test/settingsModal.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add webview-ui/src/components/SettingsModal.tsx webview-ui/src/components/settingsModalMessage.ts webview-ui/test/settingsModal.test.ts
git commit -s -m "feat: demote manual livekit settings to advanced fallback"
```

### Task 5: Run Full Verification and Document the Intended Checks

**Files:**
- Modify: `docs/plans/2026-04-08-setup-token-onboarding.md`

**Step 1: Write the failing test**

There is no new code in this task. Instead, treat missing verification coverage as the failure to fix before completion: the feature is not done until the focused extension tests, focused webview tests, lint, and build all run cleanly.

**Step 2: Run test to verify it fails**

Run the focused commands first while work is in progress:

```bash
node --import tsx src/livekit/setupToken.test.ts
node --import tsx src/configPersistence.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
node --import tsx/esm --test webview-ui/test/settingsModal.test.ts
```

Expected:
- PASS only after Tasks 1-4 are complete.

**Step 3: Write minimal implementation**

After the focused tests pass, run the repo-level safety checks that cover the touched areas:

```bash
npm run lint
npm run lint:webview
npm run test:webview
npm run build
```

If any of these fail, fix only the onboarding-related breakage. Do not refactor unrelated collab or LiveKit code during verification.

**Step 4: Run test to verify it passes**

Expected:
- `npm run lint` PASS
- `npm run lint:webview` PASS
- `npm run test:webview` PASS
- `npm run build` PASS

**Step 5: Commit**

```bash
git add src/livekit/setupToken.ts src/livekit/setupToken.test.ts src/PixelAgentsViewProvider.ts src/types.ts src/PixelAgentsViewProvider.test.ts src/configPersistence.ts src/configPersistence.test.ts webview-ui/src/collab/CollabPanel.tsx webview-ui/src/collab/useCollabState.ts webview-ui/src/hooks/useExtensionMessages.ts webview-ui/src/App.tsx webview-ui/src/components/SettingsModal.tsx webview-ui/src/components/settingsModalMessage.ts webview-ui/test/collabPanel.test.ts webview-ui/test/useExtensionMessages.test.ts webview-ui/test/settingsModal.test.ts docs/plans/2026-04-08-setup-token-onboarding.md
git commit -s -m "feat: add setup token onboarding flow"
```
