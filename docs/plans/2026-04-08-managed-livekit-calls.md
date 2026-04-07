# Managed LiveKit Calls Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make room-scoped LiveKit calls default to backend-issued tokens from the in-repo collaboration backend, while preserving the current direct/manual custom-room path as an advanced fallback.

**Architecture:** Keep `src/livekit/tokenService.ts` as the only signer for LiveKit JWTs, but move default room-call issuance ownership into `src/collab/server.ts` so the collaboration backend becomes the issuer entry point for both host and guest room calls. Update `PixelAgentsViewProvider` to prefer the managed backend path whenever the user is in a collaboration room, and only fall back to the existing direct/manual path when there is no room context or the user explicitly targets a custom room.

**Tech Stack:** TypeScript, VS Code extension host, in-repo collab HTTP/WebSocket backend, LiveKit server SDK, React webview UI, Node test runner with `tsx`.

---

### Task 1: Add the Managed Room-Token Backend Contract

**Files:**
- Modify: `src/collab/server.ts`
- Modify: `src/collab/types.ts`
- Modify: `src/livekit/types.ts`
- Modify: `src/livekit/tokenService.ts`
- Test: `src/collab/server.test.ts`
- Test: `src/livekit/tokenService.test.ts`

**Step 1: Write the failing test**

Extend the existing backend test so the room backend, not the provider, owns the default room-token issuance path:

```ts
const response = await postJsonWithHeaders(
  `${backendUrl}/rooms/${created.roomId}/livekit-token`,
  { 'x-collab-session-id': created.sessionId ?? '' },
  {
    roomId: created.roomId,
    callScope: 'room',
    participantIdentity: 'host-user',
    participantName: 'Host User',
  },
);

assert.equal(response.roomName, created.roomId);
assert.equal(response.serverUrl, 'wss://livekit.test');
assert.equal(response.issuedBy.kind, 'collab-backend');
```

Extend the token-service test to lock the signer metadata split:

```ts
const token = await generateToken({
  roomName: 'room-host',
  participantIdentity: 'guest-1',
  participantName: 'Guest User',
});

assert.equal(token.roomName, 'room-host');
assert.equal(token.issuedBy.kind, 'host-extension');
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/collab/server.test.ts
node --import tsx src/livekit/tokenService.test.ts
```

Expected:
- FAIL because the collab backend does not yet expose a managed room-token endpoint.
- FAIL because the issuer metadata does not yet distinguish backend-issued responses from signer output.

**Step 3: Write minimal implementation**

In `src/collab/types.ts`, add a narrow managed-token request/response contract for the backend-owned default path:

```ts
export interface ManagedLiveKitTokenRequest {
  roomId: string;
  callScope: 'room';
  participantIdentity: string;
  participantName?: string;
}
```

In `src/livekit/types.ts`, extend the issuer union so backend-issued room responses can be represented explicitly:

```ts
export interface LiveKitTokenIssuer {
  kind: 'host-extension' | 'collab-backend' | 'hosted-service';
}
```

In `src/livekit/tokenService.ts`, keep `generateToken()` as the signer and return signer metadata only. Do not move config loading or secret handling.

In `src/collab/server.ts`:
- add `POST /rooms/:roomId/livekit-token`
- require a valid room session
- allow only `callScope: 'room'`
- call `generateToken()` with `roomName = roomId`
- return the existing token payload with `issuedBy: { kind: 'collab-backend' }`
- keep the older guest request/response relay endpoints untouched in this task

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/collab/server.test.ts
node --import tsx src/livekit/tokenService.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/collab/server.ts src/collab/server.test.ts src/collab/types.ts src/livekit/types.ts src/livekit/tokenService.ts src/livekit/tokenService.test.ts
git commit -s -m "feat: add managed livekit room token endpoint"
```

### Task 2: Prefer the Direct Managed Room Path in the Room Client

**Files:**
- Modify: `src/collab/roomClient.ts`
- Modify: `src/collab/types.ts`
- Test: `src/collab/roomClient.test.ts`

**Step 1: Write the failing test**

Add one room-client test that proves a room-scoped token request uses the backend-managed endpoint first:

```ts
const token = await client.requestLiveKitToken({
  roomId: 'backend-room',
  callScope: 'room',
  participantIdentity: 'guest-1',
});

assert.equal(calls.at(-1)?.url, 'ws://collab.test/rooms/backend-room/livekit-token');
assert.equal(token.issuedBy.kind, 'collab-backend');
```

Add one fallback test that proves the relay path is preserved when the managed endpoint is unavailable:

```ts
await assert.rejects(
  () => client.requestLiveKitToken({ roomId: 'backend-room', callScope: 'room', participantIdentity: 'guest-1' }),
  /request failed/i,
);

assert.ok(calls.some((call) => call.url.endsWith('/livekit-token-request')));
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- FAIL because `requestLiveKitToken()` only knows the relay path today.

**Step 3: Write minimal implementation**

In `src/collab/roomClient.ts`:
- change `requestLiveKitToken()` so room-scoped requests try `POST /rooms/:roomId/livekit-token` first
- if the backend returns a managed token, resolve immediately
- if the managed endpoint is missing, unavailable, or explicitly unsupported, fall back to the current `/livekit-token-request` relay flow
- keep rejection behavior for disposal, room leave, and unmatched pending relay responses

Do not redesign websocket plumbing. Keep the relay code as the compatibility fallback only.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/collab/roomClient.ts src/collab/roomClient.test.ts src/collab/types.ts
git commit -s -m "feat: prefer managed livekit tokens in room client"
```

### Task 3: Make the Provider Choose Managed Room Issuance by Default

**Files:**
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`
- Modify: `src/types.ts`

**Step 1: Write the failing test**

Adjust the current room-call tests so managed room issuance is the default for both host and guest in a collab room:

```ts
await hostWebview.emit({ type: 'joinLiveKitCall' });
assert.deepEqual(liveKitJoinRequests, []);
assert.ok(openedExternalPaths[0]?.includes('token=host-managed-token'));
```

```ts
await guestWebview.emit({ type: 'joinLiveKitCall', participantIdentity: 'guest-user' });

assert.deepEqual(relayedTokenRequests, []);
assert.deepEqual(liveKitJoinRequests, []);
assert.ok(openedExternalPaths[0]?.includes('token=guest-managed-token'));
```

Keep one fallback test proving the advanced/manual path still signs locally when the user explicitly supplies a custom room:

```ts
await guestWebview.emit({ type: 'joinLiveKitCall', roomName: 'manual-room' });
assert.deepEqual(liveKitJoinRequests, [{ roomName: 'manual-room', participantIdentity: 'guest-user' }]);
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL because room hosts still sign locally through `generateToken()`.
- FAIL because room guests still use the relay path instead of the managed backend path.

**Step 3: Write minimal implementation**

In `src/PixelAgentsViewProvider.ts`:
- treat “in a collab room and joining that room’s call” as the managed default path
- request tokens through `this.roomClient.requestLiveKitToken()` for both host and guest room joins
- keep the existing direct `generateToken()` path for non-room usage and explicit custom-room joins
- remove provider ownership of default room-token minting; keep only the minimal fallback wiring still needed by the relay path
- preserve current browser companion launch behavior and error reporting

In `src/types.ts`, only add or adjust message fields if the provider needs to distinguish managed-default readiness from manual fallback. Do not expand the message surface otherwise.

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
git commit -s -m "feat: default room calls to managed livekit issuance"
```

### Task 4: Update Readiness and Copy Only Where the Managed Default Changes User Meaning

**Files:**
- Modify: `src/PixelAgentsViewProvider.ts`
- Modify: `webview-ui/src/call/useCallState.ts`
- Modify: `webview-ui/src/collab/CollabPanel.tsx`
- Test: `src/PixelAgentsViewProvider.test.ts`
- Create if needed: `webview-ui/src/call/useCallState.test.ts`

**Step 1: Write the failing test**

Only add a new UI-facing test if the current readiness labels become misleading after Task 3. Keep it tiny and pure:

```ts
assert.deepEqual(
  applyLiveKitCallStatusMessage(initialLiveKitCallViewState, {
    type: 'liveKitCallStatus',
    status: 'ready',
    readiness: 'host-ready',
    roomName: 'room-host',
  }).readiness,
  'host-ready',
);
```

Extend the provider test to verify the readiness message still matches the new default path:

```ts
assert.ok(
  webview.postedMessages.some(
    (message) => message.type === 'liveKitCallStatus' && message.readiness === 'host-ready',
  ),
);
```

**Step 2: Run test to verify it fails**

Run only the tests you added:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx webview-ui/src/call/useCallState.test.ts
```

Expected:
- FAIL only if the managed-default change requires readiness/copy updates.

**Step 3: Write minimal implementation**

If the current labels already describe the new behavior, make no UI copy change.

If they do not, make the narrowest possible update:
- keep the existing readiness states when possible
- update `CollabPanel.tsx` strings so room users understand that the host room can launch calls without manual token setup on the guest side
- update `useCallState.ts` only if a new readiness value is strictly necessary

Do not redesign the collaboration panel or add new controls.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx webview-ui/src/call/useCallState.test.ts
```

Expected:
- PASS, or skip this task entirely if no readiness/copy change was needed.

**Step 5: Commit**

```bash
git add src/PixelAgentsViewProvider.ts src/PixelAgentsViewProvider.test.ts webview-ui/src/call/useCallState.ts webview-ui/src/collab/CollabPanel.tsx webview-ui/src/call/useCallState.test.ts
git commit -s -m "docs: clarify managed livekit room readiness"
```

### Task 5: Verify the Managed Default Path End-to-End

**Files:**
- Verify only: `src/collab/server.test.ts`
- Verify only: `src/collab/roomClient.test.ts`
- Verify only: `src/livekit/tokenService.test.ts`
- Verify only: `src/PixelAgentsViewProvider.test.ts`
- Verify only: `webview-ui/src/call/useCallState.test.ts`

**Step 1: Run focused verification**

Run:

```bash
node --import tsx src/livekit/tokenService.test.ts
node --import tsx src/collab/server.test.ts
node --import tsx src/collab/roomClient.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx webview-ui/src/call/useCallState.test.ts
```

Expected:
- PASS for every touched test file.
- If Task 4 was skipped, skip the webview test command too.

**Step 2: Run repo-level verification for the touched stack**

Run:

```bash
npm run build
```

Expected:
- PASS

**Step 3: Final commit**

```bash
git status --short
```

Expected:
- Only the intended managed-call files remain changed.
