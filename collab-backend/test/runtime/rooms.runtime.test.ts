import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

import type { CollabRoomSnapshot, HostedCollabRoomAuth } from '../../src/types.js';
import { RoomDO } from '../../src/room.js';

async function signInvite(
  adminSecret: string,
  roomId: string,
  backendUrl: string,
  expiresAt: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(adminSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const payload = `${roomId}:${backendUrl}:${expiresAt}`;
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  let binary = '';
  for (const byte of new Uint8Array(signature)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createSignedRoomAuth(
  roomId: string,
  backendUrl: string,
): Promise<HostedCollabRoomAuth> {
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  return {
    roomId,
    expiresAt,
    signature: await signInvite(env.ADMIN_SECRET, roomId, backendUrl, expiresAt),
  };
}

async function createRoom(roomId: string): Promise<{ sessionId: string }> {
  const response = await SELF.fetch(`http://example.com/rooms/${roomId}`, {
    method: 'POST',
  });

  expect(response.status).toBe(200);
  return (await response.json()) as { sessionId: string };
}

async function joinRoom(roomId: string, roomAuth: HostedCollabRoomAuth): Promise<Response> {
  return SELF.fetch(`http://example.com/rooms/${roomId}/join`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({ roomAuth }),
  });
}

function waitForSocketMessage(socket: WebSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      socket.removeEventListener('message', handleMessage);
      socket.removeEventListener('error', handleError);
      socket.removeEventListener('close', handleClose);
    };

    const handleMessage = (event: MessageEvent): void => {
      cleanup();
      resolve(event.data);
    };

    const handleError = (): void => {
      cleanup();
      reject(new Error('WebSocket errored before snapshot replay'));
    };

    const handleClose = (): void => {
      cleanup();
      reject(new Error('WebSocket closed before snapshot replay'));
    };

    socket.addEventListener('message', handleMessage);
    socket.addEventListener('error', handleError);
    socket.addEventListener('close', handleClose);
  });
}

describe('rooms runtime', () => {
  it('accepts a real signed join invite through Worker + Durable Object routing', async () => {
    const roomId = `runtime-join-${crypto.randomUUID()}`;
    await createRoom(roomId);
    const roomAuth = await createSignedRoomAuth(roomId, 'http://example.com');

    const response = await joinRoom(roomId, roomAuth);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      roomId,
      role: 'guest',
      sessionId: expect.any(String),
    });
  });

  it('rejects guest snapshot writes on the real room state path', async () => {
    const roomId = `runtime-auth-${crypto.randomUUID()}`;
    await createRoom(roomId);
    const roomAuth = await createSignedRoomAuth(roomId, 'http://example.com');
    const joinResponse = await joinRoom(roomId, roomAuth);
    const guestSession = (await joinResponse.json()) as { sessionId: string };

    const response = await SELF.fetch(`http://example.com/rooms/${roomId}/snapshot`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-collab-session-id': guestSession.sessionId,
      },
      body: JSON.stringify({ agents: [], layout: null } satisfies CollabRoomSnapshot),
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: 'Host authority required' });
  });

  it('keeps the latest snapshot in the Durable Object for replay to later connections', async () => {
    const roomId = `runtime-snapshot-${crypto.randomUUID()}`;
    const host = await createRoom(roomId);
    const snapshot: CollabRoomSnapshot = {
      agents: [
        {
          id: 1,
          runtimeId: 'agent-1',
          status: 'active',
          isExternal: false,
          isWaiting: false,
          permissionSent: false,
          activeToolIds: ['tool-1'],
          activeSubagentToolIds: {},
        },
      ],
      layout: { version: 1, label: 'snapshot' },
    };

    const publishResponse = await SELF.fetch(`http://example.com/rooms/${roomId}/snapshot`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-collab-session-id': host.sessionId,
      },
      body: JSON.stringify(snapshot),
    });

    expect(publishResponse.status).toBe(204);

    const durableObjectId = env.ROOMS.idFromName(roomId);
    const stub = env.ROOMS.get(durableObjectId) as DurableObjectStub<RoomDO>;

    await runInDurableObject(stub, async (instance: RoomDO) => {
      expect((instance as unknown as { snapshot: CollabRoomSnapshot | null }).snapshot).toEqual(
        snapshot,
      );
    });

    const roomAuth = await createSignedRoomAuth(roomId, 'http://example.com');
    const guestJoinResponse = await joinRoom(roomId, roomAuth);
    const guest = (await guestJoinResponse.json()) as { sessionId: string };

    const wsResponse = await SELF.fetch(
      `http://example.com/rooms/${roomId}/ws?sessionId=${guest.sessionId}`,
      {
        headers: {
          Upgrade: 'websocket',
        },
      },
    );

    expect(wsResponse.status).toBe(101);
    expect(wsResponse.webSocket).not.toBeNull();

    const socket = wsResponse.webSocket as WebSocket;
    socket.accept();

    const message = JSON.parse(await waitForSocketMessage(socket)) as {
      type: string;
      roomId: string;
      snapshot: CollabRoomSnapshot;
    };

    expect(message).toMatchObject({
      type: 'roomSnapshot',
      roomId,
      snapshot,
    });

    socket.close();
  });
});
