# Launchable Multi-User Collaboration Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Ship the smallest end-to-end multi-user path so a host and guest on different machines can connect through one tiny in-repo backend, share a room ID, and reuse that same ID for LiveKit room naming.

**Architecture:** Keep the existing extension/webview collaboration contract and fill the missing backend gap with a single-process Node HTTP + WebSocket server that matches the already-implemented `BackendRoomClient` routes. Read the backend URL from shared config with env override, and centralize room ID normalization so the generated/shared room ID is safe to paste, stable across machines, and directly reusable as the LiveKit `roomName`.

**Tech Stack:** TypeScript, VS Code extension host, existing collab room client, Node `http`, WebSocket transport, existing node-based test files, LiveKit token service.

---

### Task 1: Add the Tiny In-Repo Collab Backend

**Files:**
- Create: `src/collab/backendServer.ts`
- Test: `src/collab/backendServer.test.ts`
- Modify: `package.json`

**Step 1: Write the failing test**

Add a focused server test that boots the backend on an ephemeral port and covers the existing room-client contract:

```ts
const server = await startCollabBackendServer({ host: '127.0.0.1', port: 0 });
const baseUrl = server.baseUrl;

const hostSession = await postJson(`${baseUrl}/rooms/__new__`);
assert.equal(hostSession.role, 'host');

const guestSession = await postJson(`${baseUrl}/rooms/${hostSession.roomId}/join`);
assert.equal(guestSession.role, 'guest');

await postJson(`${baseUrl}/rooms/${hostSession.roomId}/snapshot`, { agents: [], layout: null });
await postJson(`${baseUrl}/rooms/${hostSession.roomId}/event`, { type: 'agentStatus', id: 1, status: 'waiting' });
```

Also assert that a WebSocket client connected to `/rooms/<roomId>/ws` receives `roomSnapshot`, `roomEvent`, `chatMessage`, `callSignal`, and `sharedPrompt` messages.

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/collab/backendServer.test.ts
```

Expected:
- FAIL because no backend server exists yet.

**Step 3: Write minimal implementation**

Implement the smallest server that matches `src/collab/roomClient.ts` exactly:
- `POST /rooms/__new__`
- `POST /rooms/:roomId/join`
- `POST /rooms/:roomId/snapshot`
- `POST /rooms/:roomId/event`
- `POST /rooms/:roomId/shared-prompt`
- `POST /rooms/:roomId/chat`
- `POST /rooms/:roomId/call/join`
- `POST /rooms/:roomId/call/leave`
- `POST /rooms/:roomId/call/signal`
- `GET /health`
- `GET /rooms/:roomId/ws`

Keep state in memory only:
- room session metadata
- latest snapshot
- participants
- connected sockets

Do not add persistence, auth, or a database.

Add one launch script in `package.json`, for example:

```json
{
  "scripts": {
    "collab:server": "node --import tsx src/collab/backendServer.ts"
  }
}
```

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/collab/backendServer.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/collab/backendServer.ts src/collab/backendServer.test.ts package.json
git commit -s -m "feat: add in-memory collab backend server"
```

### Task 2: Add Clean Backend URL Configuration Handling

**Files:**
- Modify: `src/configPersistence.ts`
- Test: `src/configPersistence.test.ts`
- Modify: `src/collab/roomClient.ts`
- Test: `src/collab/roomClient.test.ts`

**Step 1: Write the failing test**

Add config parsing and transport-selection tests for a new config shape:

```ts
const config = readConfigFromJson({
  externalAssetDirectories: [],
  collab: { backendUrl: 'http://10.0.0.5:8787' },
});

assert.equal(config.collab?.backendUrl, 'http://10.0.0.5:8787');
assert.deepEqual(createRoomClient({ fetch }).getTransportInfo(), {
  kind: 'websocket',
  backendUrl: 'http://10.0.0.5:8787',
});
```

Also add one precedence test:
- `PIXEL_AGENTS_COLLAB_URL` wins over config
- config wins over in-process fallback

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/configPersistence.test.ts
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- FAIL because `collab.backendUrl` is not persisted/read yet.

**Step 3: Write minimal implementation**

Extend config persistence with:

```ts
export interface PixelAgentsCollabConfig {
  backendUrl?: string;
}
```

Add `collab?: PixelAgentsCollabConfig` to `PixelAgentsConfig`, normalize `backendUrl`, and update `createRoomClient()` default resolution to:
1. explicit `options.backendUrl`
2. `process.env.PIXEL_AGENTS_COLLAB_URL`
3. `readConfig().collab?.backendUrl`
4. in-process fallback

Do not add any new UI in this task.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/configPersistence.test.ts
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/configPersistence.ts src/configPersistence.test.ts src/collab/roomClient.ts src/collab/roomClient.test.ts
git commit -s -m "feat: add config-backed collab backend url"
```

### Task 3: Make Shared Room IDs Safe and Reusable for LiveKit

**Files:**
- Create: `src/collab/roomIds.ts`
- Test: `src/collab/roomIds.test.ts`
- Modify: `src/collab/backendServer.ts`
- Modify: `src/PixelAgentsViewProvider.ts`
- Test: `src/PixelAgentsViewProvider.test.ts`

**Step 1: Write the failing test**

Add a small room-ID helper test:

```ts
assert.equal(normalizeSharedRoomId(' Team Sync / Demo '), 'team-sync-demo');
assert.match(createSharedRoomId(), /^[a-z0-9-]{8,64}$/);
```

Add a provider regression test proving the current shared room ID is reused for LiveKit when the toolbar call join does not pass explicit metadata:

```ts
await emit({ type: 'collabCreateRoom', roomId: 'team-sync-demo' });
await emit({ type: 'joinLiveKitCall' });
assert.equal(liveKitJoinRequests[0]?.roomName, 'team-sync-demo');
```

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/collab/roomIds.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL because there is no shared room ID helper and no guaranteed normalization contract.

**Step 3: Write minimal implementation**

Create one tiny helper module that:
- generates host room IDs in a LiveKit-safe format
- trims/lowercases
- converts whitespace and separators to `-`
- strips characters we do not want in URLs or room names

Use it in two places only:
- backend room creation for generated/default room IDs
- `handleJoinLiveKitCall()` before token generation when using a shared room ID fallback

Do not redesign the collab UI.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/collab/roomIds.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/collab/roomIds.ts src/collab/roomIds.test.ts src/collab/backendServer.ts src/PixelAgentsViewProvider.ts src/PixelAgentsViewProvider.test.ts
git commit -s -m "feat: reuse shared room ids for livekit rooms"
```

### Task 4: Add a Real Local Host/Guest Integration Smoke

**Files:**
- Modify: `src/collab/backendServer.test.ts`
- Modify: `src/collab/roomClient.test.ts`

**Step 1: Write the failing test**

Add one end-to-end node test that uses the real backend server plus two real `RoomClient` instances:

```ts
const server = await startCollabBackendServer({ host: '127.0.0.1', port: 0 });
const host = createRoomClient({ backendUrl: server.baseUrl, fetch, webSocketFactory });
const guest = createRoomClient({ backendUrl: server.baseUrl, fetch, webSocketFactory });

const hostSession = await host.createRoom();
await guest.joinRoom(hostSession.roomId);

await host.publishSnapshot({ agents: [], layout: { version: 1 } });
await host.publishEvent({ type: 'agentStatus', id: 1, status: 'waiting' });

assert.deepEqual(receivedGuestSnapshot.snapshot.layout, { version: 1 });
assert.equal(receivedGuestEvent.event.type, 'agentStatus');
```

Also assert that `guest.sendSharedPrompt()` reaches the host prompt handler.

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/collab/backendServer.test.ts
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- FAIL until the backend and socket fan-out match the client assumptions exactly.

**Step 3: Write minimal implementation**

Fix only the gaps exposed by the integration test:
- late guest snapshot replay
- room event fan-out
- shared prompt delivery to host
- room-scoped call signal fan-out

Do not add retries, auth, persistence, or multi-process coordination.

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/collab/backendServer.test.ts
node --import tsx src/collab/roomClient.test.ts
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add src/collab/backendServer.test.ts src/collab/roomClient.test.ts src/collab/backendServer.ts src/collab/roomClient.ts
git commit -s -m "test: add launchable collab integration smoke"
```

### Task 5: Document the Exact Host/Guest Run Flow and Verification Commands

**Files:**
- Modify: `README.md`
- Create: `docs/collab-launch.md`
- Modify: `package.json`

**Step 1: Write the failing test**

Add one provider-facing regression test that locks the intended launchable flow:
- backend transport is selected from config
- a host-created room ID is visible and shareable
- `joinLiveKitCall` without explicit room metadata uses that same room ID

Use the existing `src/PixelAgentsViewProvider.test.ts` harness instead of adding UI automation.

**Step 2: Run test to verify it fails**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
```

Expected:
- FAIL until the config-backed collab flow and room-name reuse are fully wired.

**Step 3: Write minimal implementation and docs**

Document the exact flow in `docs/collab-launch.md` and summarize it in `README.md`:

```md
## Host
1. Run `npm run collab:server -- --host 0.0.0.0 --port 8787`
2. Set `~/.pixel-agents/config.json` to `{ "collab": { "backendUrl": "http://HOST_IP:8787" } }`
3. Start Pixel Agents and click `Create Room`
4. Copy the shown room ID and send it to the guest

## Guest
1. Set `~/.pixel-agents/config.json` to `{ "collab": { "backendUrl": "http://HOST_IP:8787" } }`
2. Start Pixel Agents and paste the host room ID into `Join Room`
3. Confirm mirrored agents and shared layout appear

## Optional LiveKit Call
1. Configure `livekit.apiKey`, `livekit.apiSecret`, and `livekit.serverUrl`
2. Click `Join Call`
3. Pixel Agents reuses the shared room ID as the LiveKit `roomName`
```

Add exact verification commands to the doc:

```bash
node --import tsx src/configPersistence.test.ts
node --import tsx src/collab/backendServer.test.ts
node --import tsx src/collab/roomClient.test.ts
node --import tsx src/PixelAgentsViewProvider.test.ts
npm run build
curl http://127.0.0.1:8787/health
```

**Step 4: Run test to verify it passes**

Run:

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
node --import tsx src/configPersistence.test.ts
node --import tsx src/collab/backendServer.test.ts
node --import tsx src/collab/roomClient.test.ts
npm run build
```

Expected:
- PASS

**Step 5: Commit**

```bash
git add README.md docs/collab-launch.md package.json src/PixelAgentsViewProvider.test.ts
git commit -s -m "docs: add launchable multi-user collab runbook"
```
