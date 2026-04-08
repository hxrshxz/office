# Release Hardening Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Remove the current public-release blockers in hosted collaboration, Cloudflare deployment, browser call launch, packaging, and release docs so the repo can ship a safe public release.

**Architecture:** Keep the existing extension, webview, and Cloudflare collab backend structure, but harden the current trust boundaries instead of redesigning the product. The critical path is: stop distributing signing secrets, require authenticated room/session joins, enforce host authority on room mutations, validate the real Durable Object runtime, then make packaging produce and verify a releasable VSIX including the browser companion.

**Tech Stack:** VS Code extension host, React webview, Cloudflare Workers + Durable Objects, LiveKit, TypeScript, Vitest, existing Node `tsx` tests, GitHub Actions, VSCE packaging.

---

## Current Blockers To Fix

- `src/livekit/setupToken.ts` still parses `pa_setup_v1_` tokens that contain `livekit.apiSecret`, and `collab-backend/src/routes/tokens.ts` still issues those secrets in setup tokens.
- `src/collab/server.ts` and `collab-backend/src/room.ts` allow any joined session to publish snapshots/events and otherwise act without host-only enforcement.
- `collab-backend/wrangler.toml` only has a development-shaped config and no production environment, release domain, or abuse-control plan.
- `call-ui/src/CallPage.tsx` still reads `token` directly from the browser URL.
- CI and publish workflows install root + `webview-ui` only; `call-ui` is built from root scripts but not installed in CI/publish parity, and the release workflow does not verify the packaged VSIX contents.

---

## Verification Commands

**Focused during implementation:**

```bash
node --import tsx src/livekit/setupToken.test.ts
node --import tsx src/collab/server.test.ts
node --import tsx src/collab/roomClient.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
cd collab-backend && npm test && npm run check-types
cd call-ui && npm test && npm run build
```

**New runtime/package checks to add and keep green:**

```bash
cd collab-backend && npm run test:runtime
npx @vscode/vsce package --out artifacts/pixel-agents.vsix
unzip -l artifacts/pixel-agents.vsix | rg 'extension/dist/call-ui/index.html|extension/dist/assets|extension/package.json'
```

**Full pre-release gate:**

```bash
npm ci
npm --prefix webview-ui ci
npm --prefix call-ui ci
npm --prefix collab-backend ci
npm run release-check
cd collab-backend && npm run test:runtime
npx @vscode/vsce package --out artifacts/pixel-agents.vsix
```

---

### Task 1: Replace Setup-Token v1 and Add Signed Hosted Room Auth

**Files:**
- Modify: `src/livekit/setupToken.ts`
- Modify: `src/livekit/setupToken.test.ts`
- Modify: `src/collab/types.ts`
- Modify: `src/collab/roomClient.ts`
- Modify: `src/collab/roomClient.test.ts`
- Modify: `collab-backend/src/types.ts`
- Modify: `collab-backend/src/routes/tokens.ts`
- Modify: `collab-backend/src/routes/tokens.test.ts`
- Modify: `webview-ui/src/collab/useCollabState.ts`
- Test: `webview-ui/test/useCollabState.test.ts`

**Step 1: Write the failing tests**

Add focused tests that lock the new public contract:

```ts
assert.throws(() => parseSetupToken(v1TokenWithApiSecret), /Unsupported setup token version/);

const resolved = parseSetupToken(v2Token);
assert.deepEqual(resolved, {
  collab: {
    mode: 'internet',
    backendUrl: 'https://collab.example.test',
    invite: {
      roomId: 'room-1234',
      expiresAt: '2026-04-08T12:00:00.000Z',
      signature: 'sig',
    },
  },
  livekit: {
    serverUrl: 'wss://livekit.example.test',
    source: 'hosted',
  },
});
```

Add a room-client test that proves joining a hosted room requires signed invite metadata and does not fall back to open room IDs.

**Step 2: Run tests to verify they fail**

Run:

```bash
node --import tsx src/livekit/setupToken.test.ts
node --import tsx src/collab/roomClient.test.ts
cd collab-backend && npm test -- src/routes/tokens.test.ts
node --import tsx/esm --test webview-ui/test/useCollabState.test.ts
```

Expected:
- FAIL because setup-token v1 is still the only format.
- FAIL because hosted room join still accepts open room semantics.

**Step 3: Write the minimal implementation**

Implement `setup-token v2` as a public bootstrap token that contains:
- hosted collab backend URL
- signed invite payload for one room or room-creation bootstrap
- optional hosted LiveKit metadata (`serverUrl` only)
- no `apiSecret`, no reusable LiveKit signing credentials, no client-side room-authority secret

In `collab-backend/src/routes/tokens.ts`, replace raw-secret token issuance with v2 issuance signed by backend-side secrets. In `src/livekit/setupToken.ts`, only accept the new resolved shape. In `src/collab/types.ts` and `src/collab/roomClient.ts`, add the explicit signed-invite / room-auth request shape the backend will enforce.

**Step 4: Run tests to verify they pass**

Run the same commands from Step 2.

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/livekit/setupToken.ts src/livekit/setupToken.test.ts src/collab/types.ts src/collab/roomClient.ts src/collab/roomClient.test.ts collab-backend/src/types.ts collab-backend/src/routes/tokens.ts collab-backend/src/routes/tokens.test.ts webview-ui/src/collab/useCollabState.ts webview-ui/test/useCollabState.test.ts
git commit -s -m "fix(collab): replace setup-token v1 with signed hosted auth"
```

---

### Task 2: Enforce Host Authority in Both Hosted and Local Collaboration Paths

**Files:**
- Modify: `collab-backend/src/room.ts`
- Modify: `collab-backend/src/routes/rooms.ts`
- Modify: `collab-backend/src/routes/rooms.test.ts`
- Modify: `src/collab/server.ts`
- Modify: `src/collab/server.test.ts`
- Modify: `src/collab/types.ts`
- Modify: `src/collab/roomClient.ts`
- Modify: `src/collab/roomClient.test.ts`

**Step 1: Write the failing tests**

Add backend and local-server tests that lock the authority matrix:

```ts
assert.equal(guestPublishSnapshot.status, 403);
assert.equal(guestPublishEvent.status, 403);
assert.equal(guestTokenResponse.status, 403);
assert.equal(hostSharedPromptRelay.status, 204);
assert.equal(guestSharedPromptRelay.status, 204);
```

Also add one test that proves host identity is established once per room and cannot be replaced by a guest reconnect.

**Step 2: Run tests to verify they fail**

Run:

```bash
node --import tsx src/collab/server.test.ts
node --import tsx src/collab/roomClient.test.ts
cd collab-backend && npm test -- src/routes/rooms.test.ts
```

Expected:
- FAIL because both backends still accept guest-authored room-state mutations.

**Step 3: Write the minimal implementation**

In both `src/collab/server.ts` and `collab-backend/src/room.ts`, enforce:
- only the room host may publish snapshots and room events
- only the room host may answer LiveKit token requests
- guest sessions may send shared prompts, chat, call join/leave, and call signaling only for their own authenticated session
- room creation binds a single host authority record; joining requires backend-issued auth metadata instead of open room/session semantics
- cleanup removes stale pending auth/token routes when a session closes

Keep the transport shape intact where possible so `BackendRoomClient` remains compatible after the auth fields are added.

**Step 4: Run tests to verify they pass**

Run the same commands from Step 2.

Expected:
- PASS

**Step 5: Commit**

```bash
git add collab-backend/src/room.ts collab-backend/src/routes/rooms.ts collab-backend/src/routes/rooms.test.ts src/collab/server.ts src/collab/server.test.ts src/collab/types.ts src/collab/roomClient.ts src/collab/roomClient.test.ts
git commit -s -m "fix(collab): enforce host authority for room state"
```

---

### Task 3: Harden the Cloudflare Backend for Production and Real Durable Object Runtime

**Files:**
- Modify: `collab-backend/wrangler.toml`
- Modify: `collab-backend/package.json`
- Modify: `collab-backend/src/index.ts`
- Modify: `collab-backend/src/room.ts`
- Modify: `collab-backend/src/lib/livekit.ts`
- Modify: `collab-backend/src/types.ts`
- Modify: `collab-backend/vitest.config.ts`
- Create: `collab-backend/test/runtime/rooms.runtime.test.ts`
- Create: `collab-backend/scripts/test-runtime.mjs`
- Modify: `collab-backend/.dev.vars.example`

**Step 1: Write the failing runtime and config tests**

Add tests that prove the deployed shape is production-safe:

```ts
expect(wranglerToml).toContain('[env.production]');
expect(wranglerToml).toContain('routes');
expect(wranglerToml).toContain('LIVEKIT_SERVER_URL');
```

Add runtime tests that hit `wrangler dev` and assert:
- signed invite join works
- unauthorized guest snapshot/event writes are rejected
- rate limits apply to room create/join/token issue paths
- latest room snapshot survives DO handoff / reconnect if the DO restarts during an active room

**Step 2: Run tests to verify they fail**

Run:

```bash
cd collab-backend && npm test
cd collab-backend && npm run test:runtime
```

Expected:
- FAIL because production env shape, runtime abuse controls, and persistent room-state guarantees are not implemented yet.

**Step 3: Write the minimal implementation**

In `collab-backend/wrangler.toml`, add a real `production` environment with the final worker name/domain shape and required secrets/config. In `collab-backend/src/index.ts`, add request-size limits and a minimal rate-limit layer for room creation, join, and token issuance. Use DO-backed persistence in `collab-backend/src/room.ts` for the latest room snapshot and active room auth metadata because the current in-memory-only state is not safe for an internet-hosted room after DO recycle.

Persist only what is necessary for reconnect safety:
- latest `snapshot`
- host authority / signed invite session metadata
- pending token-routing metadata with expiry

Do not persist the full event buffer unless the runtime tests prove it is necessary.

**Step 4: Run tests to verify they pass**

Run the same commands from Step 2.

Expected:
- PASS

**Step 5: Commit**

```bash
git add collab-backend/wrangler.toml collab-backend/package.json collab-backend/src/index.ts collab-backend/src/room.ts collab-backend/src/lib/livekit.ts collab-backend/src/types.ts collab-backend/vitest.config.ts collab-backend/test/runtime/rooms.runtime.test.ts collab-backend/scripts/test-runtime.mjs collab-backend/.dev.vars.example
git commit -s -m "fix(collab-backend): harden production runtime and abuse controls"
```

---

### Task 4: Remove Browser URL Tokens and Make Companion Handshake/Status Correct

**Files:**
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `src/livekit/callServer.ts`
- Modify: `src/livekit/types.ts`
- Modify: `src/PixelAgentsViewProvider.test.ts`
- Modify: `call-ui/src/CallPage.tsx`
- Create: `call-ui/src/launchSession.ts`
- Create: `call-ui/test/launchSession.test.ts`
- Modify: `call-ui/package.json`

**Step 1: Write the failing tests**

Add one extension test and one call-ui test that lock the new browser launch contract:

```ts
assert.doesNotMatch(openedUrl, /token=/);
assert.match(openedUrl, /launchId=/);
```

```ts
const payload = await fetchLaunchSession('http://127.0.0.1:9999', 'launch-1');
assert.equal(payload.token, 'jwt');
assert.equal(payload.serverUrl, 'wss://livekit.test');
assert.equal(payload.roomName, 'room-host');
```

Add UI-state assertions for `waiting-for-launch`, `connecting`, `connected`, and `launch-error` so the companion does not report success before the handshake completes.

**Step 2: Run tests to verify they fail**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
cd call-ui && npm test
```

Expected:
- FAIL because `call-ui/src/CallPage.tsx` still reads `token` from `window.location.search`.

**Step 3: Write the minimal implementation**

Change the extension launch flow so `src/livekit/callServer.ts` stores one-time launch sessions server-side and serves them through localhost fetch endpoints. `src/PixelAgentsViewProvider.ts` should open the browser with a short-lived `launchId`, not the LiveKit token itself. In `call-ui/src/CallPage.tsx`, fetch the launch payload first, then connect to LiveKit and drive status from the real handshake and room callbacks.

Keep the browser companion small: do not redesign the page, only replace the URL-secret flow and fix the connection/status sequencing.

**Step 4: Run tests to verify they pass**

Run the same commands from Step 2.

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/PixelAgentsViewProvider.ts src/livekit/callServer.ts src/livekit/types.ts src/PixelAgentsViewProvider.test.ts call-ui/src/CallPage.tsx call-ui/src/launchSession.ts call-ui/test/launchSession.test.ts call-ui/package.json
git commit -s -m "fix(call-ui): remove browser URL tokens and add launch handshake"
```

---

### Task 5: Restore Call-UI Packaging Parity and Verify Release Artifacts

**Files:**
- Modify: `package.json`
- Modify: `.github/workflows/ci.yml`
- Modify: `.github/workflows/publish-extension.yml`
- Modify: `esbuild.js`
- Modify: `call-ui/package.json`
- Create: `scripts/verify-vsix.mjs`
- Modify: `CHANGELOG.md`

**Step 1: Write the failing packaging checks**

Add one script-driven assertion that fails if the packaged VSIX is missing the call companion:

```js
assert(archiveEntries.includes('extension/dist/call-ui/index.html'));
assert(archiveEntries.includes('extension/dist/call-ui/assets/'));
```

Also add CI expectations that `call-ui` is installed and built in the same way locally, in CI, and in publish.

**Step 2: Run checks to verify they fail**

Run:

```bash
npm ci
npm --prefix webview-ui ci
npm --prefix call-ui ci
npm run package
npx @vscode/vsce package --out artifacts/pixel-agents.vsix
node scripts/verify-vsix.mjs artifacts/pixel-agents.vsix
```

Expected:
- FAIL until CI/publish parity and artifact verification are wired in.

**Step 3: Write the minimal implementation**

Update root scripts and GitHub workflows so `call-ui` gets `npm ci` anywhere `webview-ui` does, and so the publish job packages once, verifies once, then publishes the verified VSIX. Make `esbuild.js` or the package script fail hard if `call-ui/dist/index.html` is missing instead of only logging a soft message.

Decide release channel correctness here:
- if this ships publicly as stable, drop the `-rc` suffix in `package.json` and document the stable release in `CHANGELOG.md`
- if any blocker from Tasks 1-4 is intentionally deferred, keep the RC suffix and do not publish as public stable

**Step 4: Run checks to verify they pass**

Run the same commands from Step 2 plus:

```bash
PIXEL_E2E_LIVE_OPENCODE=1 npm run release-check
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add package.json .github/workflows/ci.yml .github/workflows/publish-extension.yml esbuild.js call-ui/package.json scripts/verify-vsix.mjs CHANGELOG.md
git commit -s -m "build(release): verify call-ui parity and VSIX artifacts"
```

---

### Task 6: Update Public Docs and Add a Release Checklist That Matches the Hardened Flow

**Files:**
- Modify: `README.md`
- Modify: `CONTRIBUTING.md`
- Create: `docs/release-checklist.md`
- Modify: `collab-backend/.dev.vars.example`
- Modify: `collab-backend/wrangler.toml`

**Step 1: Write the failing documentation checklist**

Treat missing public-release docs as the failure:
- README still tells users to place raw LiveKit secrets in local config for shared calls
- no public checklist exists for hosted collab deployment, token issuance, runtime smoke, and VSIX verification

Create the checklist skeleton first:

```md
- [ ] setup-token v2 issues no signing secrets
- [ ] hosted room join requires signed invite / auth
- [ ] host-only room state mutations verified in local and Cloudflare backends
- [ ] browser companion launches with launchId, not token URL params
- [ ] call-ui included in VSIX and verified
```

**Step 2: Run the final release checks before docs land**

Run:

```bash
npm run release-check
cd collab-backend && npm run test:runtime
npx @vscode/vsce package --out artifacts/pixel-agents.vsix
node scripts/verify-vsix.mjs artifacts/pixel-agents.vsix
```

Expected:
- PASS only after Tasks 1-5 are complete.

**Step 3: Write the minimal implementation**

Update public docs to describe the hardened behavior that actually ships:
- hosted collab uses signed invites / room auth
- setup-token v2 bootstraps hosted access without distributing LiveKit signing secrets
- browser companion uses localhost launch handshake instead of URL tokens
- Cloudflare backend deployment and required secrets/config live in one checklist
- contributor/release docs use the same verification commands as CI/publish

Do not add speculative future roadmap material here.

**Step 4: Re-run the final release checks**

Run the same commands from Step 2.

Expected:
- PASS

**Step 5: Commit**

```bash
git add README.md CONTRIBUTING.md docs/release-checklist.md collab-backend/.dev.vars.example collab-backend/wrangler.toml
git commit -s -m "docs(release): add public release checklist and hosted collab guidance"
```

---

## Implementation Order

1. Task 1: setup-token v2 and signed room auth contract
2. Task 2: host authority enforcement in hosted and local backends
3. Task 3: Cloudflare production config, abuse controls, persistence, and real DO runtime tests
4. Task 4: browser companion launch handshake and status correctness
5. Task 5: call-ui packaging parity, VSIX verification, and release-channel decision
6. Task 6: docs and final release checklist

## Not In Critical Path

- Redesigning the collaboration UX beyond the auth/signing changes above
- Persisting the full room event log if snapshot persistence is sufficient in real DO runtime tests
- Adding new moderation, analytics, or telemetry systems
- Refactoring healthy extension/webview code outside the touched release blockers

Plan complete and saved to `docs/plans/2026-04-08-release-hardening.md`. Two execution options:

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

Which approach?
