# Cloudflare Collab Backend Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the local in-process collab server with a Cloudflare Workers + Durable Objects backend so users get hosted collaboration without running a local server.

**Architecture:** Cloudflare Worker (Hono router) handles stateless HTTP (room CRUD, setup-token issuance, LiveKit token minting). One Durable Object per room handles stateful WebSocket (broadcast, presence, chat relay, call signaling). D1 stores room directory. Extension's existing `BackendRoomClient` already speaks this protocol — it just needs a new default backend URL.

**Tech Stack:** Cloudflare Workers, Durable Objects (WebSocket Hibernation API), D1, Hono, TypeScript, Wrangler

---

## Verification Commands

**Focused (per task):**
```bash
cd collab-backend && npm test
cd collab-backend && npm run lint
cd collab-backend && npx wrangler dev --local  # smoke test
```

**Full (before final commit):**
```bash
cd collab-backend && npm test && npm run lint && npx tsc --noEmit
npm run build  # extension still builds
node --import tsx src/PixelAgentsViewProvider.test.ts
npm run test:webview
```

---

### Task 1: Scaffold the Cloudflare Workers project

**Files:**
- Create: `collab-backend/package.json`
- Create: `collab-backend/tsconfig.json`
- Create: `collab-backend/wrangler.toml`
- Create: `collab-backend/src/index.ts`
- Create: `collab-backend/src/types.ts`
- Create: `collab-backend/.dev.vars.example`
- Create: `collab-backend/.gitignore`

**Step 1: Create package.json**

```json
{
  "name": "pixel-agents-collab",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "wrangler dev",
    "deploy": "wrangler deploy",
    "test": "vitest run",
    "lint": "eslint src",
    "check-types": "tsc --noEmit"
  },
  "dependencies": {
    "hono": "^4.7.0"
  },
  "devDependencies": {
    "@cloudflare/workers-types": "^4.20250327.0",
    "typescript": "~5.8.0",
    "vitest": "^3.1.0",
    "wrangler": "^4.14.0",
    "@cloudflare/vitest-pool-workers": "^0.8.0",
    "eslint": "^9.0.0"
  }
}
```

**Step 2: Create wrangler.toml**

```toml
name = "pixel-agents-collab"
main = "src/index.ts"
compatibility_date = "2025-04-01"
compatibility_flags = ["nodejs_compat"]

[[durable_objects.bindings]]
name = "ROOMS"
class_name = "RoomDO"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["RoomDO"]

[vars]
ENVIRONMENT = "development"

# Secrets (set via wrangler secret put):
# JWT_SECRET
# LIVEKIT_API_KEY
# LIVEKIT_API_SECRET
# LIVEKIT_SERVER_URL
```

**Step 3: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "lib": ["ES2022"],
    "types": ["@cloudflare/workers-types/2023-07-01"],
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "outDir": "dist"
  },
  "include": ["src/**/*.ts"],
  "exclude": ["node_modules", "dist"]
}
```

**Step 4: Create src/types.ts**

```typescript
export interface Env {
  ROOMS: DurableObjectNamespace;
  JWT_SECRET: string;
  LIVEKIT_API_KEY: string;
  LIVEKIT_API_SECRET: string;
  LIVEKIT_SERVER_URL: string;
  ENVIRONMENT: string;
}

export interface RoomSession {
  sessionId: string;
  role: 'host' | 'guest';
  label: string;
  joinedAt: number;
}

export interface CollabAgentSnapshot {
  id: number;
  runtimeId: string;
  status: 'active' | 'waiting' | 'error';
  statusDetail?: string;
  isExternal: boolean;
  isWaiting: boolean;
  permissionSent: boolean;
  folderName?: string;
  activeToolIds: string[];
  activeSubagentToolIds: Record<string, string[]>;
}

export interface CollabRoomSnapshot {
  agents: CollabAgentSnapshot[];
  layout: Record<string, unknown> | null;
}
```

**Step 5: Create src/index.ts (minimal health endpoint)**

```typescript
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './types.js';

const app = new Hono<{ Bindings: Env }>();

app.use('*', cors());

app.get('/health', (c) => c.json({ status: 'ok' }));

export default app;
```

**Step 6: Create .dev.vars.example and .gitignore**

`.dev.vars.example`:
```
JWT_SECRET=dev-secret-change-me
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
LIVEKIT_SERVER_URL=
```

`.gitignore`:
```
node_modules/
dist/
.dev.vars
.wrangler/
```

**Step 7: Install dependencies and verify**

```bash
cd collab-backend && npm install && npx tsc --noEmit
```

**Step 8: Commit**

```bash
git add collab-backend/
git commit -s -m "feat(collab-backend): scaffold Cloudflare Workers project"
```

---

### Task 2: Implement the RoomDO Durable Object

**Files:**
- Create: `collab-backend/src/room.ts`
- Create: `collab-backend/src/room.test.ts`
- Modify: `collab-backend/src/index.ts` (export RoomDO)

The RoomDO is the core: one instance per room, manages WebSocket connections, broadcasts events, handles snapshot storage, chat relay, call signaling, and LiveKit token relay. Uses the WebSocket Hibernation API so idle rooms don't incur duration charges.

**Step 1: Write the RoomDO test**

Create `collab-backend/src/room.test.ts` testing:
- Room creation returns host session
- Guest join returns guest session with snapshot
- Snapshot publish broadcasts to other sessions
- Event publish broadcasts to other sessions
- Chat message broadcasts to other sessions
- Room cleanup when last session disconnects
- LiveKit token generation when secrets are configured

Use `@cloudflare/vitest-pool-workers` or plain vitest with mock WebSocket pairs. If the pool-workers setup is too complex, test the pure logic helpers extracted from the DO and do integration testing via `wrangler dev`.

**Step 2: Implement the RoomDO**

Create `collab-backend/src/room.ts`:

The DO must handle these WebSocket message types (matching the existing collab server protocol):
- `join` — register session, send current snapshot
- `snapshot` — store and broadcast to others
- `event` — broadcast to others
- `chat` — broadcast to others with timestamp
- `shared-prompt` — relay to host sessions only
- `call-join` / `call-leave` / `call-signal` — relay within call channel
- `livekit-token-request` — relay to host or mint directly if secrets available
- `livekit-token-response` — relay back to requesting session

State per room (in-memory, restored from WebSocket attachments after hibernation):
- `sessions: Map<WebSocket, RoomSession>` — connected participants
- `snapshot: CollabRoomSnapshot | null` — latest full state
- `callParticipants: Map<string, Set<string>>` — channel → session IDs
- `pendingTokenRequests: Map<string, string>` — requestId → sessionId

Key implementation notes:
- Use `this.ctx.acceptWebSocket(server)` for hibernation support
- Use `ws.serializeAttachment({ sessionId, role, label })` to persist per-connection metadata
- Restore sessions in constructor via `this.ctx.getWebSockets()` + `deserializeAttachment()`
- Set an alarm for cleanup 5 minutes after last disconnect
- The DO does NOT need HTTP fetch handlers for most operations — everything goes through WebSocket messages
- Exception: the initial WebSocket upgrade comes via `fetch()` with upgrade header

**Step 3: Export from index.ts**

Add to `collab-backend/src/index.ts`:
```typescript
export { RoomDO } from './room.js';
```

**Step 4: Verify**

```bash
cd collab-backend && npx tsc --noEmit
```

**Step 5: Commit**

```bash
git add collab-backend/src/room.ts collab-backend/src/room.test.ts collab-backend/src/index.ts
git commit -s -m "feat(collab-backend): implement RoomDO with WebSocket hibernation"
```

---

### Task 3: Implement HTTP API routes

**Files:**
- Create: `collab-backend/src/routes/rooms.ts`
- Create: `collab-backend/src/routes/tokens.ts`
- Create: `collab-backend/src/lib/livekit.ts`
- Modify: `collab-backend/src/index.ts` (mount routes)

**Step 1: Create room routes**

`collab-backend/src/routes/rooms.ts` — endpoints that match the existing collab server API:

```
POST /rooms/__new__        → create room with auto ID, return { roomId, sessionId, role: 'host' }
POST /rooms/:roomId        → create room with specific ID (409 if exists)
POST /rooms/:roomId/join   → join existing room, return { sessionId, role: 'guest' }
GET  /rooms/:roomId/ws     → WebSocket upgrade, forward to RoomDO
```

Room creation: generate `roomId` via `crypto.randomUUID()`, get DO stub via `env.ROOMS.getByName(roomId)`, forward the create request. The DO stores the room state.

WebSocket upgrade: validate `?sessionId=` param, get DO stub, forward raw request.

All other room operations (snapshot, event, chat, call, prompts) go through the WebSocket — no separate HTTP endpoints needed. This simplifies the API vs the current server which has both HTTP and WS paths.

However, the current `BackendRoomClient` uses HTTP POST for mutations and WS for receiving broadcasts. To maintain compatibility, also support:
```
POST /rooms/:roomId/snapshot       → forward to DO via internal fetch
POST /rooms/:roomId/event          → forward to DO via internal fetch  
POST /rooms/:roomId/chat           → forward to DO via internal fetch
POST /rooms/:roomId/shared-prompt  → forward to DO via internal fetch
POST /rooms/:roomId/call/join      → forward to DO via internal fetch
POST /rooms/:roomId/call/leave     → forward to DO via internal fetch
POST /rooms/:roomId/call/signal    → forward to DO via internal fetch
POST /rooms/:roomId/livekit-token  → forward to DO via internal fetch
POST /rooms/:roomId/livekit-token-request  → forward to DO via internal fetch
POST /rooms/:roomId/livekit-token-response → forward to DO via internal fetch
```

Each HTTP POST is forwarded to the room's DO via `stub.fetch()`. The DO processes it and broadcasts to connected WebSockets. This maintains full backward compatibility with the existing `BackendRoomClient`.

**Step 2: Create LiveKit token helper**

`collab-backend/src/lib/livekit.ts`:
- `generateLiveKitToken(env, roomId, participantId)` — signs a JWT for LiveKit
- Uses `crypto.subtle` for HMAC-SHA256 signing (Workers-compatible)
- Grants: room join, audio publish, screen share, data publish, subscribe
- TTL: 6 hours
- Returns `{ token, serverUrl }`

Note: The LiveKit server SDK uses Node.js `jsonwebtoken` which doesn't work in Workers. We must implement JWT signing manually using Web Crypto API, or use a Workers-compatible JWT library like `jose`.

**Step 3: Create setup token route**

`collab-backend/src/routes/tokens.ts`:
```
POST /api/setup-token/issue    → mint a setup token (requires admin auth)
```

This is the missing token issuance endpoint. It:
- Validates an admin secret header
- Builds a `pa_setup_v1_<base64url(JSON)>` token containing LiveKit creds + collab backend URL
- Returns the token string

The admin secret is stored as a Wrangler secret (`ADMIN_SECRET`). This is a simple bearer-token check — not a full auth system.

**Step 4: Mount routes in index.ts**

```typescript
import { roomRoutes } from './routes/rooms.js';
import { tokenRoutes } from './routes/tokens.js';

app.route('/rooms', roomRoutes);
app.route('/api', tokenRoutes);
```

**Step 5: Verify**

```bash
cd collab-backend && npx tsc --noEmit
```

**Step 6: Commit**

```bash
git add collab-backend/src/routes/ collab-backend/src/lib/ collab-backend/src/index.ts
git commit -s -m "feat(collab-backend): add HTTP room routes and token endpoints"
```

---

### Task 4: Add vitest config and integration tests

**Files:**
- Create: `collab-backend/vitest.config.ts`
- Create: `collab-backend/src/lib/livekit.test.ts`
- Create: `collab-backend/src/routes/rooms.test.ts`
- Create: `collab-backend/src/routes/tokens.test.ts`

**Step 1: Create vitest config**

Use `@cloudflare/vitest-pool-workers` if possible for full DO/D1 emulation. If it's too heavy for the initial setup, use plain vitest with manual mocks and test pure helpers first.

**Step 2: Write tests**

- `livekit.test.ts`: test JWT generation produces valid tokens with correct claims
- `rooms.test.ts`: test room creation returns 201 + roomId, join returns session, 404 for unknown room
- `tokens.test.ts`: test setup-token issuance produces valid `pa_setup_v1_` tokens, rejects without admin auth

**Step 3: Run tests**

```bash
cd collab-backend && npm test
```

**Step 4: Commit**

```bash
git add collab-backend/vitest.config.ts collab-backend/src/**/*.test.ts
git commit -s -m "test(collab-backend): add integration tests for routes and helpers"
```

---

### Task 5: Wire the extension to use the Cloudflare backend as default

**Files:**
- Modify: `src/configPersistence.ts` — update default collab backend URL
- Modify: `src/PixelAgentsViewProvider.ts` — use Cloudflare backend URL for internet mode
- Modify: `src/PixelAgentsViewProvider.test.ts` — update tests for new default
- Modify: `webview-ui/src/components/SettingsModal.tsx` — show backend URL status

**Step 1: Add the deployed Cloudflare backend URL as the default internet-mode backend**

In `src/configPersistence.ts` or a new constants location, set:
```typescript
export const DEFAULT_COLLAB_BACKEND_URL = 'https://pixel-agents-collab.<subdomain>.workers.dev';
```

The exact URL comes from `wrangler deploy` output. Use a placeholder during development; update after first deploy.

**Step 2: Update provider to use the default backend for internet mode**

In `getConfiguredCollabMode()` / `recreateRoomClient()`:
- When mode is `'internet'` and no custom `backendUrl` is configured, use the default Cloudflare URL
- When mode is `'local'`, keep the existing local server behavior

**Step 3: Update setup-token issuance to include the Cloudflare backend URL**

The `/api/setup-token/issue` endpoint should embed the Cloudflare backend URL in the issued token's `collab.backendUrl` field so tokens are self-contained.

**Step 4: Test**

```bash
node --import tsx src/PixelAgentsViewProvider.test.ts
npm run build
```

**Step 5: Commit**

```bash
git add src/configPersistence.ts src/PixelAgentsViewProvider.ts src/PixelAgentsViewProvider.test.ts
git commit -s -m "feat: wire extension to use Cloudflare collab backend for internet mode"
```

---

### Task 6: Deploy and smoke test

**Step 1: Deploy to Cloudflare**

```bash
cd collab-backend
npx wrangler login          # if not already logged in
npx wrangler deploy
```

Note the deployed URL from the output.

**Step 2: Set secrets**

```bash
npx wrangler secret put JWT_SECRET
npx wrangler secret put LIVEKIT_API_KEY      # if you have LiveKit creds
npx wrangler secret put LIVEKIT_API_SECRET   # if you have LiveKit creds
npx wrangler secret put LIVEKIT_SERVER_URL   # if you have LiveKit creds
npx wrangler secret put ADMIN_SECRET
```

**Step 3: Smoke test the deployed backend**

```bash
# Health check
curl https://pixel-agents-collab.<subdomain>.workers.dev/health

# Create a room
curl -X POST https://pixel-agents-collab.<subdomain>.workers.dev/rooms/__new__

# Issue a setup token (with admin auth)
curl -X POST https://pixel-agents-collab.<subdomain>.workers.dev/api/setup-token/issue \
  -H "Authorization: Bearer <admin-secret>" \
  -H "Content-Type: application/json"
```

**Step 4: Update the default backend URL in the extension**

Replace the placeholder URL in `src/configPersistence.ts` with the actual deployed URL.

**Step 5: Rebuild and test the extension**

```bash
npm run build
node --import tsx src/PixelAgentsViewProvider.test.ts
npm run test:webview
```

**Step 6: Commit**

```bash
git add src/configPersistence.ts collab-backend/
git commit -s -m "feat: deploy Cloudflare collab backend and update default URL"
```

---

## Summary

| Task | What | Output |
|------|------|--------|
| 1 | Scaffold Workers project | `collab-backend/` with Hono, wrangler, types |
| 2 | RoomDO Durable Object | WebSocket rooms with hibernation, broadcast, relay |
| 3 | HTTP routes + tokens | Room CRUD, setup-token issue, LiveKit token mint |
| 4 | Tests | vitest integration tests for routes and helpers |
| 5 | Wire extension | Default internet-mode backend URL, provider changes |
| 6 | Deploy + smoke test | Live on Cloudflare, extension uses it |
