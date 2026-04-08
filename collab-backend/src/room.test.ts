import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  CollabRoomSnapshot,
  Env,
  HostedCollabRoomAuth,
  LiveKitTokenResponseMessage,
} from './types.js';

class MockDurableObject<Bindings> {
  protected ctx: MockDurableObjectState;
  protected env: Bindings;

  constructor(ctx: MockDurableObjectState, env: Bindings) {
    this.ctx = ctx;
    this.env = env;
  }
}

vi.mock('cloudflare:workers', () => ({
  DurableObject: MockDurableObject,
}));

const { RoomDO } = await import('./room.js');

class MockDurableObjectStorage {
  private values = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    return this.values.get(key) as T | undefined;
  }

  async put<T>(key: string, value: T): Promise<void> {
    this.values.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.values.delete(key);
  }
}

class MockDurableObjectState {
  readonly storage = new MockDurableObjectStorage();

  private blockers: Promise<unknown>[] = [];
  private webSockets: WebSocket[] = [];

  alarmTime: number | null = null;

  getWebSockets(): WebSocket[] {
    return this.webSockets;
  }

  acceptWebSocket(ws: WebSocket): void {
    this.webSockets.push(ws);
  }

  setAlarm(time: number): void {
    this.alarmTime = time;
  }

  blockConcurrencyWhile<T>(callback: () => Promise<T> | T): Promise<T> {
    const blocker = Promise.resolve().then(callback);
    this.blockers.push(blocker);
    return blocker;
  }

  async waitForBlockers(): Promise<void> {
    await Promise.all(this.blockers);
  }
}

const ROOM_ID = 'room-persist-1';
const BACKEND_URL = 'https://backend.example.com';

function createEnv(): Env {
  return {
    ROOMS: {} as DurableObjectNamespace,
    JWT_SECRET: 'jwt-secret',
    LIVEKIT_API_KEY: 'lk-key',
    LIVEKIT_API_SECRET: 'lk-secret',
    LIVEKIT_SERVER_URL: 'wss://lk.example.com',
    ADMIN_SECRET: 'admin-secret',
    ENVIRONMENT: 'test',
  };
}

function createRoom(state: MockDurableObjectState, env = createEnv()): InstanceType<typeof RoomDO> {
  return new RoomDO(state as unknown as DurableObjectState, env);
}

async function createInvite(roomId: string, env: Env): Promise<HostedCollabRoomAuth> {
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const payload = `${roomId}:${BACKEND_URL}:${expiresAt}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.ADMIN_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signatureBuffer = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  let binary = '';
  for (const byte of new Uint8Array(signatureBuffer)) {
    binary += String.fromCharCode(byte);
  }

  return {
    roomId,
    expiresAt,
    signature: btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  };
}

async function post(
  room: InstanceType<typeof RoomDO>,
  path: string,
  options: {
    roomId?: string;
    sessionId?: string;
    body?: unknown;
    host?: string;
  } = {},
): Promise<Response> {
  const headers = new Headers();
  if (options.roomId) {
    headers.set('x-room-id', options.roomId);
  }
  if (options.sessionId) {
    headers.set('x-collab-session-id', options.sessionId);
  }
  if (options.host) {
    headers.set('host', options.host);
  }

  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(options.body);
  }

  return room.fetch(
    new Request(`${BACKEND_URL}${path}`, {
      method: 'POST',
      headers,
      body,
    }),
  );
}

describe('RoomDO persistence', () => {
  let env: Env;
  let state: MockDurableObjectState;

  beforeEach(() => {
    env = createEnv();
    state = new MockDurableObjectState();
  });

  it('restores the latest snapshot and host authority after a restart', async () => {
    const room = createRoom(state, env);
    await state.waitForBlockers();

    const createResponse = await post(room, '/create', { roomId: ROOM_ID });
    const createBody = (await createResponse.json()) as { sessionId: string };
    const snapshot: CollabRoomSnapshot = {
      agents: [
        {
          id: 7,
          runtimeId: 'runtime-7',
          status: 'active',
          isExternal: false,
          isWaiting: false,
          permissionSent: false,
          activeToolIds: ['tool-1'],
          activeSubagentToolIds: {},
        },
      ],
      layout: { cols: 1, rows: 1 },
    };

    const snapshotResponse = await post(room, '/snapshot', {
      roomId: ROOM_ID,
      sessionId: createBody.sessionId,
      body: snapshot,
    });
    expect(snapshotResponse.status).toBe(204);

    const restartedRoom = createRoom(state, env);
    await state.waitForBlockers();

    expect((restartedRoom as unknown as { snapshot: CollabRoomSnapshot | null }).snapshot).toEqual(
      snapshot,
    );

    const nextSnapshotResponse = await post(restartedRoom, '/snapshot', {
      roomId: ROOM_ID,
      sessionId: createBody.sessionId,
      body: { agents: [], layout: null },
    });
    expect(nextSnapshotResponse.status).toBe(204);
  });

  it('does not allow a persisted guest session to act as the host after a restart', async () => {
    const room = createRoom(state, env);
    await state.waitForBlockers();

    const hostCreateResponse = await post(room, '/create', { roomId: ROOM_ID });
    const hostSession = (await hostCreateResponse.json()) as { sessionId: string };
    const invite = await createInvite(ROOM_ID, env);

    const guestJoinResponse = await post(room, '/join', {
      roomId: ROOM_ID,
      host: 'backend.example.com',
      body: { roomAuth: invite },
    });
    const guestSession = (await guestJoinResponse.json()) as { sessionId: string };

    const restartedRoom = createRoom(state, env);
    await state.waitForBlockers();

    const guestSnapshotResponse = await post(restartedRoom, '/snapshot', {
      roomId: ROOM_ID,
      sessionId: guestSession.sessionId,
      body: { agents: [], layout: null },
    });
    expect(guestSnapshotResponse.status).toBe(403);

    const hostSnapshotResponse = await post(restartedRoom, '/snapshot', {
      roomId: ROOM_ID,
      sessionId: hostSession.sessionId,
      body: { agents: [], layout: null },
    });
    expect(hostSnapshotResponse.status).toBe(204);
  });

  it('restores pending token-routing metadata after a restart', async () => {
    const room = createRoom(state, env);
    await state.waitForBlockers();

    const hostCreateResponse = await post(room, '/create', { roomId: ROOM_ID });
    const hostSession = (await hostCreateResponse.json()) as { sessionId: string };
    const invite = await createInvite(ROOM_ID, env);
    const guestJoinResponse = await post(room, '/join', {
      roomId: ROOM_ID,
      host: 'backend.example.com',
      body: { roomAuth: invite },
    });
    const guestSession = (await guestJoinResponse.json()) as { sessionId: string };

    const tokenRequestResponse = await post(room, '/livekit-token-request', {
      roomId: ROOM_ID,
      sessionId: guestSession.sessionId,
      body: {
        type: 'liveKitTokenRequest',
        roomId: ROOM_ID,
        callScope: 'room',
        participantIdentity: 'guest-1',
        requestId: 'req-1',
      },
    });
    expect(tokenRequestResponse.status).toBe(204);

    const restartedRoom = createRoom(state, env);
    await state.waitForBlockers();

    const tokenResponse: LiveKitTokenResponseMessage = {
      type: 'liveKitTokenResponse',
      roomId: ROOM_ID,
      requestId: 'req-1',
      ok: false,
      error: 'denied',
    };
    const response = await post(restartedRoom, '/livekit-token-response', {
      roomId: ROOM_ID,
      sessionId: hostSession.sessionId,
      body: tokenResponse,
    });
    expect(response.status).toBe(204);
  });

  it('clears persisted room state when cleanup runs with no remaining sessions', async () => {
    const room = createRoom(state, env);
    await state.waitForBlockers();

    const createResponse = await post(room, '/create', { roomId: ROOM_ID });
    const createBody = (await createResponse.json()) as { sessionId: string };
    const snapshot: CollabRoomSnapshot = {
      agents: [],
      layout: { cols: 2, rows: 2 },
    };

    await post(room, '/snapshot', {
      roomId: ROOM_ID,
      sessionId: createBody.sessionId,
      body: snapshot,
    });

    (room as unknown as { removeSessionPresence(sessionId: string): void }).removeSessionPresence(
      createBody.sessionId,
    );

    await room.alarm();

    const restartedRoom = createRoom(state, env);
    await state.waitForBlockers();

    expect(
      (restartedRoom as unknown as { snapshot: CollabRoomSnapshot | null }).snapshot,
    ).toBeNull();

    const secondCreateResponse = await post(restartedRoom, '/create', { roomId: ROOM_ID });
    expect(secondCreateResponse.status).toBe(200);
  });
});
