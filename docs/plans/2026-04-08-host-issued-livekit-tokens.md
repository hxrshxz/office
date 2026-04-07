# Host-Issued LiveKit Guest Tokens Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let a guest join a room-scoped LiveKit call without local LiveKit secrets by requesting a short-lived token through the collaboration room, while keeping the existing browser companion flow and preserving the manual/custom LiveKit path as an advanced fallback.

**Architecture:** Keep token minting in the host extension by reusing `src/livekit/tokenService.ts`, but move guest token acquisition onto the collaboration transport. Add a room-scoped request/response contract that the collab server can relay between guest and host, then have the provider translate those messages into host-issued token responses and browser-call launches. Keep the contract issuer-agnostic so a future hosted token service can answer the same request without changing the webview call flow.

**Tech Stack:** TypeScript, VS Code extension host, React webview UI, existing collab room client/server, LiveKit server SDK, Node test runner with `tsx`, existing webview node tests.

---

### Task 1: Add the Room-Scoped Host-Issued Token Contract

**Files:**
- Modify: `src/collab/types.ts`
- Modify: `src/livekit/types.ts`
- Test: `src/livekit/tokenService.test.ts`

**Step 1: Write the failing test**

Create a focused token-service test that locks the hosted-token response shape and future-compatible issuer metadata:

```ts
const response = await generateToken({
  roomName: 'room-host',
  participantIdentity: 'guest-1',
  participantName: 'Guest User',
});

assert.equal(response.roomName, 'room-host');
assert.equal(response.serverUrl, 'wss://livekit.test');
assert.equal(response.issuedBy.kind, 'host-extension');
assert.equal(typeof response.token, 'string');
assert.ok(response.expiresAt);
```

Add type-level contract assertions for the new collaboration envelopes:

```ts
const request = {
  type: 'liveKitTokenRequest',
  roomId: 'room-host',
  callScope: 'room',
  participantIdentity: 'guest-1',
  participantName: 'Guest User',
  requestId: 'req-1',
} satisfies LiveKitTokenRequestMessage;

const response = {
  type: 'liveKitTokenResponse',
  roomId: 'room-host',
  requestId: 'req-1',
  ok: true,
  token: 'jwt',
  serverUrl: 'wss://livekit.test',
  roomName: 'room-host',
  issuedBy: { kind: 'host-extension' },
} satisfies LiveKitTokenResponseMessage;
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/livekit/tokenService.test.ts
```

Expected:
- FAIL because the hosted-token metadata and collaboration token message types do not exist yet.

**Step 3: Write minimal implementation**

In `src/livekit/types.ts`, extend the current token types with explicit issuer metadata that can later represent a hosted service without changing guests:

```ts
export interface LiveKitTokenIssuer {
  kind: 'host-extension' | 'hosted-service';
}
```

In `src/collab/types.ts`, add exact room-scoped request/response payloads:
- guest -> host relay: `liveKitTokenRequest`
- host -> guest relay: `liveKitTokenResponse`
- include `requestId`, `roomId`, `callScope`, participant identity/name, success/failure payloads, and `issuedBy`
- keep the response contract generic enough that a later hosted issuer can answer it unchanged

In `src/livekit/tokenService.ts`, return the new metadata with the existing token minting path. Do not change how secrets are loaded.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/livekit/tokenService.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/collab/types.ts src/livekit/types.ts src/livekit/tokenService.ts src/livekit/tokenService.test.ts
git commit -s -m "feat: add host-issued livekit token contract"
```

### Task 2: Relay Token Requests Through the Collaboration Server and Clean Them Up

**Files:**
- Modify: `src/collab/server.ts`
- Test: `src/collab/server.test.ts`
- Modify: `src/collab/roomClient.ts`
- Test: `src/collab/roomClient.test.ts`

**Step 1: Write the failing test**

Add one backend relay test that proves a guest can request a room token and only the host websocket receives the request:

```ts
await postJsonWithHeaders(
  `${backendUrl}/rooms/${created.roomId}/livekit-token-request`,
  { 'x-collab-session-id': joined.sessionId ?? '' },
  {
    requestId: 'req-1',
    roomId: created.roomId,
    callScope: 'room',
    participantIdentity: 'guest-1',
  },
);

assert.deepEqual(await waitForMessage(hostSocket), {
  type: 'liveKitTokenRequest',
  request: { requestId: 'req-1', roomId: created.roomId, callScope: 'room', participantIdentity: 'guest-1' },
});
```

Add one response-path test that proves the host can answer and only the requesting guest receives the token response, and that session cleanup drops pending routing when the guest disconnects.

Add one room-client test that proves `requestLiveKitToken()` resolves from a relayed host response and rejects when the room session disappears.

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/collab/server.test.ts
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- FAIL because the collab backend has no token relay routes or websocket messages.
- FAIL because the room client cannot request or await LiveKit token responses.

**Step 3: Write minimal implementation**

In `src/collab/server.ts`:
- add backend message variants for `liveKitTokenRequest` and `liveKitTokenResponse`
- add POST routes for `/rooms/:roomId/livekit-token-request` and `/rooms/:roomId/livekit-token-response`
- route guest requests only to host sessions for that room
- route host responses only to the original requesting guest session
- track pending `requestId -> guest session` mappings per room and delete them on response, socket close, or session removal
- keep the relay room-scoped; do not add global call token issuance in this task

In `src/collab/roomClient.ts`:
- add a promise-based `requestLiveKitToken()` API on `RoomClient`
- send the request over the current transport
- resolve on the matching `requestId`
- reject on transport disposal, room leave, or backend error response

Keep the change narrow: do not redesign chat or call signaling transport.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/collab/server.test.ts
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/collab/server.ts src/collab/server.test.ts src/collab/roomClient.ts src/collab/roomClient.test.ts src/collab/types.ts
git commit -s -m "feat: relay livekit token requests through collab rooms"
```

### Task 3: Orchestrate Host and Guest Token Flow in the Provider

**Files:**
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`
- Modify: `src/types.ts`

**Step 1: Write the failing test**

Add one guest-flow provider test that proves clicking room call in a guest session requests a host-issued token instead of minting locally:

```ts
await emit({ type: 'joinLiveKitCall', roomName: 'room-host' });

assert.deepEqual(relayedTokenRequests, [
  {
    roomId: 'room-host',
    callScope: 'room',
    participantIdentity: 'guest-user',
  },
]);
assert.equal(liveKitJoinRequests.length, 0);
assert.ok(openedExternalPaths[0]?.includes('token=guest-token'));
```

Add one host-flow test that proves the provider listens for `liveKitTokenRequest`, mints through `generateToken()`, and answers with `liveKitTokenResponse`.

Add one fallback test that proves the existing manual/custom LiveKit path still works when there is no collab room or the user explicitly uses the advanced path.

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL because guests still call `generateToken()` locally.
- FAIL because the provider does not yet answer relayed token requests from guests.

**Step 3: Write minimal implementation**

In `src/PixelAgentsViewProvider.ts`:
- register a host-side collab handler for `liveKitTokenRequest`
- mint tokens with `generateToken()` only when this provider is the room host
- answer through the room client using the matching `requestId`
- change `handleJoinLiveKitCall()` so room guests request a token from the collab backend, then open the existing browser companion URL with the returned token
- keep the current direct local token path for host users and advanced/manual custom LiveKit usage
- surface token-request failures back through `liveKitCallStatus`

In `src/types.ts`, extend the webview message contract if needed for room call readiness or richer `liveKitCallStatus` payloads. Keep message additions minimal and explicit.

Do not build a hosted issuer in this task; only shape the provider code so a future non-host issuer can slot behind the same room-client request API.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/PixelAgentsViewProvider.ts src/PixelAgentsViewProvider.test.ts src/types.ts src/collab/types.ts
git commit -s -m "feat: route guest livekit joins through the host"
```

### Task 4: Add Minimal Room Call Readiness UI States

**Files:**
- Modify: `webview-ui/src/call/useCallState.ts`
- Test: `webview-ui/test/useCallState.test.ts`
- Modify: `webview-ui/src/collab/types.ts`
- Modify: `webview-ui/src/collab/useCollabState.ts`
- Modify: `webview-ui/src/collab/CollabPanel.tsx`
- Modify: `webview-ui/src/hooks/useExtensionMessages.ts`
- Test: `webview-ui/test/useExtensionMessages.test.ts`
- Test: `webview-ui/test/collabPanel.test.ts`

**Step 1: Write the failing test**

Add one reducer test for room readiness messages:

```ts
const updated = applyLiveKitCallStatusMessage(initialLiveKitCallViewState, {
  type: 'liveKitCallStatus',
  status: 'ready',
  readiness: 'guest-can-join-via-host',
  roomName: 'room-host',
});

assert.equal(updated.readiness, 'guest-can-join-via-host');
assert.equal(updated.error, null);
```

Add one `CollabPanel` test that covers these labels:
- host + LiveKit configured: `Host ready`
- host + missing config: `Host not configured`
- guest + host ready: `Join via host`
- guest + host missing config or absent: `Waiting for host`

Add one `useExtensionMessages` test that proves readiness updates are stored per room without breaking the existing joined/left/error states.

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx/esm --test webview-ui/test/useCallState.test.ts
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
```

Expected:
- FAIL because the webview only tracks joined/left/error and has no call-readiness model.
- FAIL because `CollabPanel` does not yet render room-scoped readiness text.

**Step 3: Write minimal implementation**

In `webview-ui/src/call/useCallState.ts`, extend the view state with a small readiness enum instead of a large new state machine:

```ts
type RoomCallReadiness =
  | 'unknown'
  | 'host-ready'
  | 'host-not-configured'
  | 'guest-can-join-via-host'
  | 'waiting-for-host';
```

In `webview-ui/src/hooks/useExtensionMessages.ts` and `webview-ui/src/collab/types.ts`, store the latest room-scoped readiness from extension messages.

In `webview-ui/src/collab/useCollabState.ts` and `webview-ui/src/collab/CollabPanel.tsx`, render only the minimal new labels and button enablement needed for the room call flow. Do not redesign the panel.

Keep the manual/custom LiveKit path available outside this room-readiness UI.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx/esm --test webview-ui/test/useCallState.test.ts
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add webview-ui/src/call/useCallState.ts webview-ui/test/useCallState.test.ts webview-ui/src/collab/types.ts webview-ui/src/collab/useCollabState.ts webview-ui/src/collab/CollabPanel.tsx webview-ui/src/hooks/useExtensionMessages.ts webview-ui/test/useExtensionMessages.test.ts webview-ui/test/collabPanel.test.ts
git commit -s -m "feat: show room call readiness for host-issued tokens"
```

### Task 5: Verify the End-to-End Host/Guest Flow

**Files:**
- Modify: `docs/plans/2026-04-08-host-issued-livekit-tokens.md`

**Step 1: Write the failing test**

There is no new code in this task. Instead, prepare the exact verification checklist before running commands:

```ts
const verificationChecklist = [
  'host provider mints and responds',
  'guest provider requests and opens companion URL',
  'server cleans up pending request routes',
  'webview shows room readiness states',
];
```

**Step 2: Run test to verify it fails**

Run the targeted suites before the implementation is complete and expect at least one failing command from the tasks above.

```bash
node --import tsx src/livekit/tokenService.test.ts
node --import tsx src/collab/server.test.ts
node --import tsx src/collab/roomClient.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx/esm --test webview-ui/test/useCallState.test.ts
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
```

Expected:
- FAIL until all prior tasks are implemented.

**Step 3: Write minimal implementation**

No additional implementation. If any verification fails after Tasks 1-4, fix only the broken task scope before rerunning the relevant command.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/livekit/tokenService.test.ts
node --import tsx src/collab/server.test.ts
node --import tsx src/collab/roomClient.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx/esm --test webview-ui/test/useCallState.test.ts
node --import tsx/esm --test webview-ui/test/useExtensionMessages.test.ts
node --import tsx/esm --test webview-ui/test/collabPanel.test.ts
npm run build
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add docs/plans/2026-04-08-host-issued-livekit-tokens.md
git commit -s -m "docs: add host-issued livekit token implementation plan"
```
