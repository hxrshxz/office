import assert from 'node:assert/strict';

import WebSocket from 'ws';

import { startCollabServer } from './server.js';

type SocketMessage =
  | { type: 'chatMessage'; message: { text: string; roomId?: string } }
  | { type: 'callSignal'; signal: { payload: Record<string, unknown> } }
  | { type: 'sharedPrompt'; prompt: { agentId: number; text: string; source: string } }
  | {
      type: 'liveKitTokenRequest';
      request: {
        requestId: string;
        roomId: string;
        callScope: 'room';
        participantIdentity: string;
        participantName?: string;
      };
    }
  | {
      type: 'liveKitTokenResponse';
      response:
        | {
            type: 'liveKitTokenResponse';
            roomId: string;
            requestId: string;
            ok: true;
            token: string;
            serverUrl: string;
            roomName: string;
            issuedBy: { kind: string };
          }
        | {
            type: 'liveKitTokenResponse';
            roomId: string;
            requestId: string;
            ok: false;
            error: string;
          };
    }
  | {
      type: 'roomSnapshot';
      roomId: string;
      participants: Array<{ id: string; label: string; role: 'host' | 'guest' }>;
      snapshot: Record<string, unknown>;
    }
  | { type: 'roomEvent'; roomId: string; event: { type: string; id: number; status?: string } };

const SOCKET_WAIT_TIMEOUT_MS = 5000;

function createBackendUrl(port: number): string {
  return `http://127.0.0.1:${port}`;
}

async function postJson<TResponse>(url: string, body?: unknown): Promise<TResponse> {
  return await postJsonWithHeaders<TResponse>(url, undefined, body);
}

async function postJsonWithHeaders<TResponse>(
  url: string,
  headers?: Record<string, string>,
  body?: unknown,
): Promise<TResponse> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.ok, true, `expected 2xx from ${url}, got ${response.status}`);
  if (response.status === 204) {
    return undefined as TResponse;
  }
  return (await response.json()) as TResponse;
}

async function waitForOpen(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.OPEN) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('Timed out waiting for websocket open')),
      SOCKET_WAIT_TIMEOUT_MS,
    );
    socket.once('open', () => resolve());
    socket.once('error', reject);
    socket.once('open', () => clearTimeout(timeout));
    socket.once('error', () => clearTimeout(timeout));
  });
}

async function waitForMessage(socket: WebSocket): Promise<SocketMessage> {
  return await new Promise<SocketMessage>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('Timed out waiting for websocket message')),
      SOCKET_WAIT_TIMEOUT_MS,
    );
    socket.once('message', (data) => {
      try {
        clearTimeout(timeout);
        resolve(JSON.parse(data.toString()) as SocketMessage);
      } catch (error) {
        clearTimeout(timeout);
        reject(error);
      }
    });
    socket.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

async function waitForClose(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.CLOSED) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('Timed out waiting for websocket close')),
      SOCKET_WAIT_TIMEOUT_MS,
    );
    socket.once('close', () => resolve());
    socket.once('error', reject);
    socket.once('close', () => clearTimeout(timeout));
    socket.once('error', () => clearTimeout(timeout));
  });
}

async function run(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

async function main(): Promise<void> {
  await run('creates rooms, joins guests, and replays latest snapshot over websocket', async () => {
    const server = await startCollabServer({ port: 0 });
    try {
      const backendUrl = createBackendUrl(server.port);
      const created = await postJson<{
        roomId: string;
        role: 'host' | 'guest';
        sessionId?: string;
      }>(`${backendUrl}/rooms/__new__`);
      assert.equal(created.role, 'host');
      assert.ok(created.sessionId);

      await postJsonWithHeaders(
        `${backendUrl}/rooms/${created.roomId}/snapshot`,
        { 'x-collab-session-id': created.sessionId ?? '' },
        {
          agents: [
            {
              id: 1,
              runtimeId: 'opencode',
              status: 'active',
              isExternal: false,
              isWaiting: false,
              permissionSent: false,
              activeToolIds: ['tool-1'],
              activeSubagentToolIds: {},
            },
          ],
          layout: { version: 1 },
        },
      );

      const joined = await postJson<{ roomId: string; role: 'host' | 'guest'; sessionId?: string }>(
        `${backendUrl}/rooms/${created.roomId}/join`,
      );
      assert.equal(joined.role, 'guest');
      assert.ok(joined.sessionId);
      assert.notEqual(joined.sessionId, created.sessionId);

      const socket = new WebSocket(
        `${backendUrl.replace('http://', 'ws://')}/rooms/${created.roomId}/ws?sessionId=${joined.sessionId}`,
      );
      const replayPromise = waitForMessage(socket);
      await waitForOpen(socket);
      const replay = await replayPromise;

      assert.equal(replay.type, 'roomSnapshot');
      if (replay.type !== 'roomSnapshot') {
        throw new Error('expected room snapshot replay');
      }
      assert.equal(replay.roomId, created.roomId);
      assert.equal(replay.participants.length, 2);
      assert.equal(new Set(replay.participants.map((participant) => participant.id)).size, 2);
      assert.deepEqual(replay.snapshot, {
        agents: [
          {
            id: 1,
            runtimeId: 'opencode',
            status: 'active',
            isExternal: false,
            isWaiting: false,
            permissionSent: false,
            activeToolIds: ['tool-1'],
            activeSubagentToolIds: {},
          },
        ],
        layout: { version: 1 },
      });

      socket.terminate();
      await waitForClose(socket);
    } finally {
      await server.stop();
    }
  });

  await run(
    'relays shared prompts, chat, call signaling, and room events to websocket subscribers',
    async () => {
      const server = await startCollabServer({ port: 0 });
      try {
        const backendUrl = createBackendUrl(server.port);
        const created = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/__new__`);
        const joined = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/${created.roomId}/join`);
        assert.ok(created.sessionId);
        assert.ok(joined.sessionId);

        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/snapshot`,
          { 'x-collab-session-id': created.sessionId ?? '' },
          {
            agents: [],
            layout: { version: 1 },
          },
        );

        const hostSocket = new WebSocket(
          `${backendUrl.replace('http://', 'ws://')}/rooms/${created.roomId}/ws?sessionId=${created.sessionId}`,
        );
        const guestSocket = new WebSocket(
          `${backendUrl.replace('http://', 'ws://')}/rooms/${created.roomId}/ws?sessionId=${joined.sessionId}`,
        );
        const hostReplayPromise = waitForMessage(hostSocket);
        const guestReplayPromise = waitForMessage(guestSocket);
        await waitForOpen(hostSocket);
        await waitForOpen(guestSocket);

        await hostReplayPromise;
        await guestReplayPromise;

        const sharedPromptPromise = waitForMessage(hostSocket);
        const roomEventPromise = waitForMessage(guestSocket);
        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/shared-prompt`,
          { 'x-collab-session-id': joined.sessionId ?? '' },
          {
            agentId: 7,
            text: 'remote prompt',
            source: 'remote-user',
          },
        );
        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/event`,
          { 'x-collab-session-id': created.sessionId ?? '' },
          {
            type: 'agentStatus',
            id: 7,
            status: 'waiting',
          },
        );

        const sharedPrompt = await sharedPromptPromise;
        assert.deepEqual(sharedPrompt, {
          type: 'sharedPrompt',
          prompt: {
            agentId: 7,
            text: 'remote prompt',
            source: 'remote-user',
          },
        });

        const roomEvent = await roomEventPromise;
        assert.deepEqual(roomEvent, {
          type: 'roomEvent',
          roomId: created.roomId,
          event: {
            type: 'agentStatus',
            id: 7,
            status: 'waiting',
          },
        });

        const chatPromise = waitForMessage(hostSocket);
        const postedChatResponse = await postJsonWithHeaders<{
          type: 'chatMessage';
          channel: 'room' | 'global';
          text: string;
          authorId: string;
          authorLabel: string;
          roomId?: string;
        }>(
          `${backendUrl}/rooms/${created.roomId}/chat`,
          { 'x-collab-session-id': joined.sessionId ?? '' },
          {
            channel: 'room',
            text: 'hello room',
          },
        );
        assert.equal(postedChatResponse.type, 'chatMessage');
        assert.equal(postedChatResponse.text, 'hello room');
        assert.equal(postedChatResponse.roomId, created.roomId);
        assert.notEqual(postedChatResponse.authorId, created.sessionId);
        assert.deepEqual(await chatPromise, {
          type: 'chatMessage',
          message: {
            type: 'chatMessage',
            channel: 'room',
            text: 'hello room',
            roomId: created.roomId,
            authorId: postedChatResponse.authorId,
            authorLabel: 'Guest User',
          },
        });

        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/call/join`,
          { 'x-collab-session-id': created.sessionId ?? '' },
          {
            scope: 'room',
            roomId: created.roomId,
          },
        );
        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/call/join`,
          { 'x-collab-session-id': joined.sessionId ?? '' },
          {
            scope: 'room',
            roomId: created.roomId,
          },
        );
        const callSignalPromise = waitForMessage(hostSocket);
        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/call/signal`,
          { 'x-collab-session-id': joined.sessionId ?? '' },
          {
            scope: 'room',
            roomId: created.roomId,
            payload: { type: 'offer', sdp: 'fake-offer' },
          },
        );
        assert.deepEqual(await callSignalPromise, {
          type: 'callSignal',
          signal: {
            scope: 'room',
            roomId: created.roomId,
            payload: { type: 'offer', sdp: 'fake-offer' },
          },
        });

        hostSocket.terminate();
        guestSocket.terminate();
        await Promise.all([waitForClose(hostSocket), waitForClose(guestSocket)]);
      } finally {
        await server.stop();
      }
    },
  );

  await run('removes disconnected sessions from room presence and call membership', async () => {
    const server = await startCollabServer({ port: 0 });
    try {
      const backendUrl = createBackendUrl(server.port);
      const created = await postJson<{
        roomId: string;
        role: 'host' | 'guest';
        sessionId?: string;
      }>(`${backendUrl}/rooms/__new__`);
      const joined = await postJson<{
        roomId: string;
        role: 'host' | 'guest';
        sessionId?: string;
      }>(`${backendUrl}/rooms/${created.roomId}/join`);
      assert.ok(created.sessionId);
      assert.ok(joined.sessionId);

      await postJsonWithHeaders(
        `${backendUrl}/rooms/${created.roomId}/snapshot`,
        { 'x-collab-session-id': created.sessionId ?? '' },
        {
          agents: [],
          layout: { version: 1 },
        },
      );

      const guestSocket = new WebSocket(
        `${backendUrl.replace('http://', 'ws://')}/rooms/${created.roomId}/ws?sessionId=${joined.sessionId}`,
      );
      await waitForOpen(guestSocket);

      await postJsonWithHeaders(
        `${backendUrl}/rooms/${created.roomId}/call/join`,
        { 'x-collab-session-id': joined.sessionId ?? '' },
        {
          scope: 'room',
          roomId: created.roomId,
        },
      );

      guestSocket.close();
      await waitForClose(guestSocket);

      const staleSessionResponse = await fetch(`${backendUrl}/rooms/${created.roomId}/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-collab-session-id': joined.sessionId ?? '',
        },
        body: JSON.stringify({ channel: 'room', text: 'still here?' }),
      });
      assert.equal(staleSessionResponse.status, 403);
    } finally {
      await server.stop();
    }
  });

  await run(
    'issues managed livekit room tokens from the collab backend for valid room sessions',
    async () => {
      const server = await startCollabServer({
        port: 0,
        generateLiveKitToken: async ({ roomName, participantIdentity }) => ({
          token: `${roomName}:${participantIdentity}`,
          serverUrl: 'wss://livekit.test',
          roomName,
          expiresAt: '2026-04-08T12:00:00.000Z',
          issuedBy: { kind: 'host-extension' },
        }),
      });
      try {
        const backendUrl = createBackendUrl(server.port);
        const created = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/__new__`);
        assert.ok(created.sessionId);

        const response = await postJsonWithHeaders<{
          token: string;
          serverUrl: string;
          roomName: string;
          expiresAt: string;
          issuedBy: { kind: string };
        }>(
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
        assert.equal(typeof response.token, 'string');
        assert.ok(response.expiresAt);
      } finally {
        await server.stop();
      }
    },
  );

  await run('relays guest livekit token requests only to host sockets', async () => {
    const server = await startCollabServer({ port: 0 });
    try {
      const backendUrl = createBackendUrl(server.port);
      const created = await postJson<{
        roomId: string;
        role: 'host' | 'guest';
        sessionId?: string;
      }>(`${backendUrl}/rooms/__new__`);
      const joined = await postJson<{ roomId: string; role: 'host' | 'guest'; sessionId?: string }>(
        `${backendUrl}/rooms/${created.roomId}/join`,
      );
      assert.ok(created.sessionId);
      assert.ok(joined.sessionId);

      await postJsonWithHeaders(
        `${backendUrl}/rooms/${created.roomId}/snapshot`,
        { 'x-collab-session-id': created.sessionId ?? '' },
        { agents: [], layout: { version: 1 } },
      );

      const hostSocket = new WebSocket(
        `${backendUrl.replace('http://', 'ws://')}/rooms/${created.roomId}/ws?sessionId=${created.sessionId}`,
      );
      const guestSocket = new WebSocket(
        `${backendUrl.replace('http://', 'ws://')}/rooms/${created.roomId}/ws?sessionId=${joined.sessionId}`,
      );
      const hostReplayPromise = waitForMessage(hostSocket);
      const guestReplayPromise = waitForMessage(guestSocket);
      await waitForOpen(hostSocket);
      await waitForOpen(guestSocket);
      await hostReplayPromise;
      await guestReplayPromise;

      const hostRequestPromise = waitForMessage(hostSocket);
      await postJsonWithHeaders(
        `${backendUrl}/rooms/${created.roomId}/livekit-token-request`,
        { 'x-collab-session-id': joined.sessionId ?? '' },
        {
          requestId: 'req-1',
          roomId: created.roomId,
          callScope: 'room',
          participantIdentity: 'guest-1',
          participantName: 'Guest User',
        },
      );

      assert.deepEqual(await hostRequestPromise, {
        type: 'liveKitTokenRequest',
        request: {
          requestId: 'req-1',
          roomId: created.roomId,
          callScope: 'room',
          participantIdentity: 'guest-1',
          participantName: 'Guest User',
        },
      });

      hostSocket.terminate();
      guestSocket.terminate();
      await Promise.all([waitForClose(hostSocket), waitForClose(guestSocket)]);
    } finally {
      await server.stop();
    }
  });

  await run('rejects relay livekit token requests that target a different room', async () => {
    const server = await startCollabServer({ port: 0 });
    try {
      const backendUrl = createBackendUrl(server.port);
      const created = await postJson<{
        roomId: string;
        role: 'host' | 'guest';
        sessionId?: string;
      }>(`${backendUrl}/rooms/__new__`);
      const joined = await postJson<{ roomId: string; role: 'host' | 'guest'; sessionId?: string }>(
        `${backendUrl}/rooms/${created.roomId}/join`,
      );
      assert.ok(joined.sessionId);

      const response = await fetch(`${backendUrl}/rooms/${created.roomId}/livekit-token-request`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-collab-session-id': joined.sessionId ?? '',
        },
        body: JSON.stringify({
          requestId: 'req-mismatch',
          roomId: 'another-room',
          callScope: 'room',
          participantIdentity: 'guest-1',
        }),
      });

      assert.equal(response.status, 400);
    } finally {
      await server.stop();
    }
  });

  await run(
    'routes host livekit token responses only to the requesting guest and cleans stale requests',
    async () => {
      const server = await startCollabServer({ port: 0 });
      try {
        const backendUrl = createBackendUrl(server.port);
        const created = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/__new__`);
        const firstGuest = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/${created.roomId}/join`);
        const secondGuest = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/${created.roomId}/join`);
        assert.ok(created.sessionId);
        assert.ok(firstGuest.sessionId);
        assert.ok(secondGuest.sessionId);

        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/snapshot`,
          { 'x-collab-session-id': created.sessionId ?? '' },
          { agents: [], layout: { version: 1 } },
        );

        const hostSocket = new WebSocket(
          `${backendUrl.replace('http://', 'ws://')}/rooms/${created.roomId}/ws?sessionId=${created.sessionId}`,
        );
        const firstGuestSocket = new WebSocket(
          `${backendUrl.replace('http://', 'ws://')}/rooms/${created.roomId}/ws?sessionId=${firstGuest.sessionId}`,
        );
        const secondGuestSocket = new WebSocket(
          `${backendUrl.replace('http://', 'ws://')}/rooms/${created.roomId}/ws?sessionId=${secondGuest.sessionId}`,
        );
        const hostReplayPromise = waitForMessage(hostSocket);
        const firstGuestReplayPromise = waitForMessage(firstGuestSocket);
        const secondGuestReplayPromise = waitForMessage(secondGuestSocket);
        await Promise.all([
          waitForOpen(hostSocket),
          waitForOpen(firstGuestSocket),
          waitForOpen(secondGuestSocket),
        ]);
        await Promise.all([hostReplayPromise, firstGuestReplayPromise, secondGuestReplayPromise]);

        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/livekit-token-request`,
          { 'x-collab-session-id': firstGuest.sessionId ?? '' },
          {
            requestId: 'req-1',
            roomId: created.roomId,
            callScope: 'room',
            participantIdentity: 'guest-1',
          },
        );

        const guestResponsePromise = waitForMessage(firstGuestSocket);
        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/livekit-token-response`,
          { 'x-collab-session-id': created.sessionId ?? '' },
          {
            type: 'liveKitTokenResponse',
            roomId: created.roomId,
            requestId: 'req-1',
            ok: true,
            token: 'guest-token',
            serverUrl: 'wss://livekit.test',
            roomName: created.roomId,
            issuedBy: { kind: 'host-extension' },
          },
        );

        assert.deepEqual(await guestResponsePromise, {
          type: 'liveKitTokenResponse',
          response: {
            type: 'liveKitTokenResponse',
            roomId: created.roomId,
            requestId: 'req-1',
            ok: true,
            token: 'guest-token',
            serverUrl: 'wss://livekit.test',
            roomName: created.roomId,
            issuedBy: { kind: 'host-extension' },
          },
        });

        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/livekit-token-request`,
          { 'x-collab-session-id': secondGuest.sessionId ?? '' },
          {
            requestId: 'req-stale',
            roomId: created.roomId,
            callScope: 'room',
            participantIdentity: 'guest-2',
          },
        );

        secondGuestSocket.close();
        await waitForClose(secondGuestSocket);

        const staleResponse = await fetch(
          `${backendUrl}/rooms/${created.roomId}/livekit-token-response`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-collab-session-id': created.sessionId ?? '',
            },
            body: JSON.stringify({
              type: 'liveKitTokenResponse',
              roomId: created.roomId,
              requestId: 'req-stale',
              ok: false,
              error: 'guest went away',
            }),
          },
        );
        assert.equal(staleResponse.status, 404);

        hostSocket.terminate();
        firstGuestSocket.terminate();
        await Promise.all([waitForClose(hostSocket), waitForClose(firstGuestSocket)]);
      } finally {
        await server.stop();
      }
    },
  );

  await run(
    'rejects guest-authored room mutations and host token responses on the local server',
    async () => {
      const server = await startCollabServer({ port: 0 });
      try {
        const backendUrl = createBackendUrl(server.port);
        const created = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/__new__`);
        const joined = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/${created.roomId}/join`);
        assert.ok(created.sessionId);
        assert.ok(joined.sessionId);

        const guestSnapshotResponse = await fetch(
          `${backendUrl}/rooms/${created.roomId}/snapshot`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-collab-session-id': joined.sessionId ?? '',
            },
            body: JSON.stringify({ agents: [], layout: { version: 1 } }),
          },
        );
        assert.equal(guestSnapshotResponse.status, 403);

        const guestEventResponse = await fetch(`${backendUrl}/rooms/${created.roomId}/event`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-collab-session-id': joined.sessionId ?? '',
          },
          body: JSON.stringify({ type: 'agentStatus', id: 1, status: 'waiting' }),
        });
        assert.equal(guestEventResponse.status, 403);

        await postJsonWithHeaders(
          `${backendUrl}/rooms/${created.roomId}/livekit-token-request`,
          { 'x-collab-session-id': joined.sessionId ?? '' },
          {
            requestId: 'req-guest-response',
            roomId: created.roomId,
            callScope: 'room',
            participantIdentity: 'guest-1',
          },
        );

        const guestTokenResponse = await fetch(
          `${backendUrl}/rooms/${created.roomId}/livekit-token-response`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-collab-session-id': joined.sessionId ?? '',
            },
            body: JSON.stringify({
              type: 'liveKitTokenResponse',
              roomId: created.roomId,
              requestId: 'req-guest-response',
              ok: false,
              error: 'nope',
            }),
          },
        );
        assert.equal(guestTokenResponse.status, 403);
      } finally {
        await server.stop();
      }
    },
  );

  await run(
    'keeps the original host authority when a second create path targets the same room',
    async () => {
      const server = await startCollabServer({ port: 0 });
      try {
        const backendUrl = createBackendUrl(server.port);
        const created = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/room-fixed-host`);
        assert.equal(created.role, 'host');
        assert.ok(created.sessionId);

        const duplicateCreate = await fetch(`${backendUrl}/rooms/room-fixed-host`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
        });
        assert.equal(duplicateCreate.status, 409);

        const joined = await postJson<{
          roomId: string;
          role: 'host' | 'guest';
          sessionId?: string;
        }>(`${backendUrl}/rooms/room-fixed-host/join`);
        assert.equal(joined.role, 'guest');
        assert.ok(joined.sessionId);

        await postJsonWithHeaders(
          `${backendUrl}/rooms/room-fixed-host/snapshot`,
          { 'x-collab-session-id': created.sessionId ?? '' },
          { agents: [], layout: { version: 1 } },
        );

        const guestPromotedSnapshot = await fetch(`${backendUrl}/rooms/room-fixed-host/snapshot`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-collab-session-id': joined.sessionId ?? '',
          },
          body: JSON.stringify({ agents: [{ id: 1 }], layout: { version: 2 } }),
        });
        assert.equal(guestPromotedSnapshot.status, 403);
      } finally {
        await server.stop();
      }
    },
  );
}

void main();
