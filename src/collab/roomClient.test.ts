import assert from 'node:assert/strict';

import { createRoomClient } from './roomClient.js';
import type {
  CollaborationWebSocket,
  CollaborationWebSocketFactory,
  CollabRoomEventMessage,
  CollabRoomJoinRequest,
  CollabRoomSession,
  CollabRoomSnapshotMessage,
} from './types.js';

type FetchCall = {
  url: string;
  method: string | undefined;
  body: string;
};

type MockResponseInit = {
  ok?: boolean;
  status?: number;
  json?: unknown;
};

class MockWebSocket implements CollaborationWebSocket {
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sentMessages: string[] = [];
  closed = false;

  send(data: string): void {
    this.sentMessages.push(data);
  }

  close(): void {
    this.closed = true;
    this.onclose?.();
  }

  emitMessage(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
}

function createResponse(init?: MockResponseInit): Response {
  const body = init?.json === undefined ? '' : JSON.stringify(init.json);
  return new Response(body, {
    status: init?.status ?? (init?.ok === false ? 500 : 200),
    headers: { 'content-type': 'application/json' },
  });
}

function createFetchStub(handler: (call: FetchCall) => Response | Promise<Response>): {
  fetch: typeof globalThis.fetch;
  calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const call = {
      url,
      method: init?.method,
      body: typeof init?.body === 'string' ? init.body : '',
    };
    calls.push(call);
    return await handler(call);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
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
  const originalCollabUrl = process.env.PIXEL_AGENTS_COLLAB_URL;

  try {
    await run('defaults to in-process transport without a backend URL', async () => {
      delete process.env.PIXEL_AGENTS_COLLAB_URL;
      const client = createRoomClient({ fetch: undefined, webSocketFactory: null });

      assert.deepEqual(client.getTransportInfo(), { kind: 'in-process' });
      client.dispose();
    });

    await run('recreates transport selection after the backend URL changes', async () => {
      const firstClient = createRoomClient({ backendUrl: undefined, fetch: undefined });

      assert.equal(firstClient.getTransportInfo().kind, 'in-process');

      const { fetch } = createFetchStub(async () => createResponse({ json: {} }));
      const secondClient = createRoomClient({
        backendUrl: 'http://127.0.0.1:8787',
        fetch,
      });

      assert.deepEqual(secondClient.getTransportInfo(), {
        kind: 'websocket',
        backendUrl: 'http://127.0.0.1:8787',
      });

      firstClient.dispose();
      secondClient.dispose();
    });

    await run(
      'falls back to in-process transport when backend URL lacks fetch support',
      async () => {
        const client = createRoomClient({
          backendUrl: 'ws://collab.test',
          fetch: undefined,
          webSocketFactory: null,
        });

        assert.deepEqual(client.getTransportInfo(), { kind: 'in-process' });
        client.dispose();
      },
    );

    await run('selects backend transport when a backend URL and fetch are available', async () => {
      const { fetch } = createFetchStub(async (call) => {
        if (call.url.endsWith('/rooms/__new__')) {
          return createResponse({
            json: { roomId: 'backend-room', role: 'host' satisfies CollabRoomSession['role'] },
          });
        }
        return createResponse({});
      });

      const sockets: MockWebSocket[] = [];
      const webSocketFactory: CollaborationWebSocketFactory = (url) => {
        assert.equal(url, 'ws://collab.test/rooms/backend-room/ws');
        const socket = new MockWebSocket();
        sockets.push(socket);
        return socket;
      };

      const client = createRoomClient({
        backendUrl: 'ws://collab.test',
        fetch,
        webSocketFactory,
      });

      assert.deepEqual(client.getTransportInfo(), {
        kind: 'websocket',
        backendUrl: 'ws://collab.test',
      });

      await client.createRoom();
      assert.equal(sockets.length, 1);
      client.dispose();
    });

    await run('uses one configured HTTP base URL for fetch and websocket endpoints', async () => {
      const { fetch, calls } = createFetchStub(async (call) => {
        if (call.url.endsWith('/rooms/__new__')) {
          return createResponse({
            json: { roomId: 'backend-room', role: 'host' satisfies CollabRoomSession['role'] },
          });
        }
        return createResponse({ json: {} });
      });

      const sockets: MockWebSocket[] = [];
      const webSocketFactory: CollaborationWebSocketFactory = (url) => {
        assert.equal(url, 'ws://collab.test/rooms/backend-room/ws');
        const socket = new MockWebSocket();
        sockets.push(socket);
        return socket;
      };

      const client = createRoomClient({
        backendUrl: 'http://collab.test',
        fetch,
        webSocketFactory,
      });

      await client.createRoom();

      assert.equal(calls[0]?.url, 'http://collab.test/rooms/__new__');
      assert.equal(sockets.length, 1);
      client.dispose();
    });

    await run(
      'preserves host-authoritative room APIs through the backend transport seam',
      async () => {
        const { fetch, calls } = createFetchStub(async (call) => {
          if (call.url.endsWith('/rooms/__new__')) {
            return createResponse({
              json: { roomId: 'backend-room', role: 'host' satisfies CollabRoomSession['role'] },
            });
          }
          if (call.url.endsWith('/join')) {
            return createResponse({
              json: { roomId: 'backend-room', role: 'guest' satisfies CollabRoomSession['role'] },
            });
          }
          if (call.url.endsWith('/chat')) {
            const payload = JSON.parse(call.body) as { channel: 'room' | 'global'; text: string };
            return createResponse({
              json: {
                type: 'chatMessage',
                channel: payload.channel,
                text: payload.text,
                roomId: payload.channel === 'room' ? 'backend-room' : undefined,
                authorId: 'guest-user',
                authorLabel: 'Guest User',
              },
            });
          }
          return createResponse({ json: {} });
        });

        const sockets: MockWebSocket[] = [];
        const webSocketFactory: CollaborationWebSocketFactory = () => {
          const socket = new MockWebSocket();
          sockets.push(socket);
          return socket;
        };

        const hostClient = createRoomClient({
          backendUrl: 'ws://collab.test',
          fetch,
          webSocketFactory,
        });
        await hostClient.createRoom();
        await hostClient.publishSnapshot({ agents: [], layout: { version: 1 } });
        await hostClient.publishEvent({ type: 'agentStatus', id: 1, status: 'waiting' });
        hostClient.registerHostPromptHandler(async () => {});

        const guestClient = createRoomClient({
          backendUrl: 'ws://collab.test',
          fetch,
          webSocketFactory,
        });
        await guestClient.joinRoom('backend-room');

        const receivedChatMessages: string[] = [];
        const receivedSignals: Array<Record<string, unknown>> = [];
        guestClient.subscribeToChat((message) => {
          receivedChatMessages.push(message.text);
        });
        await guestClient.joinCall({ scope: 'room', roomId: 'backend-room' });
        guestClient.subscribeToCallSignals((signal) => {
          receivedSignals.push(signal.payload);
        });

        await guestClient.sendSharedPrompt(7, 'remote prompt', 'remote-user');
        await guestClient.sendChatMessage('room', 'hello room');
        await guestClient.sendCallSignal({
          scope: 'room',
          roomId: 'backend-room',
          payload: { type: 'offer', sdp: 'fake-offer' },
        });

        const guestSocket = sockets.at(-1);
        assert.ok(guestSocket, 'guest websocket should be created');
        guestSocket.emitMessage({
          type: 'chatMessage',
          message: {
            type: 'chatMessage',
            channel: 'room',
            roomId: 'backend-room',
            text: 'hello from backend',
            authorId: 'host-user',
            authorLabel: 'Host User',
          },
        });
        guestSocket.emitMessage({
          type: 'callSignal',
          signal: {
            scope: 'room',
            roomId: 'backend-room',
            payload: { type: 'answer', sdp: 'fake-answer' },
          },
        });

        assert.ok(
          calls.some(
            (call) =>
              call.url === 'ws://collab.test/rooms/backend-room/snapshot' &&
              JSON.stringify(JSON.parse(call.body)) ===
                JSON.stringify({ agents: [], layout: { version: 1 } }),
          ),
        );
        assert.ok(
          calls.some(
            (call) =>
              call.url === 'ws://collab.test/rooms/backend-room/event' &&
              JSON.stringify(JSON.parse(call.body)) ===
                JSON.stringify({ type: 'agentStatus', id: 1, status: 'waiting' }),
          ),
        );
        assert.ok(
          calls.some(
            (call) =>
              call.url === 'ws://collab.test/rooms/backend-room/shared-prompt' &&
              JSON.stringify(JSON.parse(call.body)) ===
                JSON.stringify({ agentId: 7, text: 'remote prompt', source: 'remote-user' }),
          ),
        );
        assert.ok(
          calls.some(
            (call) =>
              call.url === 'ws://collab.test/rooms/backend-room/call/join' &&
              JSON.stringify(JSON.parse(call.body)) ===
                JSON.stringify({ scope: 'room', roomId: 'backend-room' }),
          ),
        );
        assert.ok(
          calls.some(
            (call) =>
              call.url === 'ws://collab.test/rooms/backend-room/call/signal' &&
              JSON.stringify(JSON.parse(call.body)) ===
                JSON.stringify({
                  scope: 'room',
                  roomId: 'backend-room',
                  payload: { type: 'offer', sdp: 'fake-offer' },
                }),
          ),
        );
        assert.deepEqual(receivedChatMessages, ['hello from backend']);
        assert.deepEqual(receivedSignals, [{ type: 'answer', sdp: 'fake-answer' }]);

        guestClient.dispose();
        hostClient.dispose();
      },
    );

    await run('backend transport keeps guest room-state writes host-only', async () => {
      const { fetch } = createFetchStub(async (call) => {
        if (call.url.endsWith('/join')) {
          return createResponse({
            json: {
              roomId: 'backend-room',
              role: 'guest' satisfies CollabRoomSession['role'],
              sessionId: 'guest-session',
            },
          });
        }
        if (call.url.endsWith('/snapshot') || call.url.endsWith('/event')) {
          return createResponse({
            ok: false,
            status: 403,
            json: { error: 'Host authority required' },
          });
        }
        if (
          call.url.endsWith('/shared-prompt') ||
          call.url.endsWith('/chat') ||
          call.url.endsWith('/call/join') ||
          call.url.endsWith('/call/signal')
        ) {
          return createResponse({ json: {} });
        }
        throw new Error(`Unexpected fetch call: ${call.url}`);
      });

      const client = createRoomClient({
        backendUrl: 'ws://collab.test',
        fetch,
        webSocketFactory: () => new MockWebSocket(),
      });
      await client.joinRoom('backend-room');

      await assert.rejects(
        () => client.publishSnapshot({ agents: [], layout: { version: 1 } }),
        /403/,
      );
      await assert.rejects(
        () => client.publishEvent({ type: 'agentStatus', id: 1, status: 'waiting' }),
        /403/,
      );

      await assert.doesNotReject(() => client.sendSharedPrompt(7, 'remote prompt', 'remote-user'));
      await assert.doesNotReject(() => client.sendChatMessage('room', 'hello room'));
      await assert.doesNotReject(() => client.joinCall({ scope: 'room', roomId: 'backend-room' }));
      await assert.doesNotReject(() =>
        client.sendCallSignal({
          scope: 'room',
          roomId: 'backend-room',
          payload: { type: 'offer', sdp: 'fake-offer' },
        }),
      );

      client.dispose();
    });

    await run('in-process guest receives host snapshot updates and room events', async () => {
      delete process.env.PIXEL_AGENTS_COLLAB_URL;

      const hostClient = createRoomClient({ fetch: undefined, webSocketFactory: null });
      await hostClient.createRoom();

      const guestClient = createRoomClient({ fetch: undefined, webSocketFactory: null });
      await guestClient.joinRoom('room-host');

      const snapshots: CollabRoomSnapshotMessage[] = [];
      const events: CollabRoomEventMessage[] = [];
      guestClient.subscribeToRoomSnapshots((snapshot) => {
        snapshots.push(snapshot);
      });
      guestClient.subscribeToRoomEvents((event) => {
        events.push(event);
      });

      await hostClient.publishSnapshot({ agents: [], layout: { version: 1 } });
      await hostClient.publishEvent({ type: 'agentStatus', id: 1, status: 'waiting' });

      assert.deepEqual(snapshots, [
        {
          roomId: 'room-host',
          participants: [
            { id: 'host-user', label: 'Host User', role: 'host' },
            { id: 'guest-user', label: 'Guest User', role: 'guest' },
          ],
          snapshot: { agents: [], layout: { version: 1 } },
        },
      ]);
      assert.deepEqual(events, [
        {
          roomId: 'room-host',
          event: { type: 'agentStatus', id: 1, status: 'waiting' },
        },
      ]);

      guestClient.dispose();
      hostClient.dispose();
    });

    await run(
      'in-process guest cannot publish host-only room state or answer token requests',
      async () => {
        delete process.env.PIXEL_AGENTS_COLLAB_URL;

        const hostClient = createRoomClient({ fetch: undefined, webSocketFactory: null });
        await hostClient.createRoom();
        hostClient.registerHostPromptHandler(async () => {});
        hostClient.registerLiveKitTokenRequestHandler(async (request) => ({
          type: 'liveKitTokenResponse',
          roomId: request.roomId,
          requestId: request.requestId,
          ok: true,
          token: 'host-token',
          serverUrl: 'wss://livekit.test',
          roomName: request.roomId,
          expiresAt: '2026-04-08T12:00:00.000Z',
          issuedBy: { kind: 'host-extension' },
        }));

        const guestClient = createRoomClient({ fetch: undefined, webSocketFactory: null });
        await guestClient.joinRoom('room-host');

        await assert.rejects(
          () => guestClient.publishSnapshot({ agents: [], layout: { version: 1 } }),
          /host/i,
        );
        await assert.rejects(
          () => guestClient.publishEvent({ type: 'agentStatus', id: 1, status: 'waiting' }),
          /host/i,
        );
        await assert.rejects(
          () =>
            guestClient.sendLiveKitTokenResponse({
              type: 'liveKitTokenResponse',
              roomId: 'room-host',
              requestId: 'guest-response',
              ok: false,
              error: 'forbidden',
            }),
          /host/i,
        );

        await assert.doesNotReject(() => guestClient.sendSharedPrompt(7, 'remote prompt', 'typed'));
        await assert.doesNotReject(() => guestClient.sendChatMessage('room', 'hello room'));
        await assert.doesNotReject(() =>
          guestClient.joinCall({ scope: 'room', roomId: 'room-host' }),
        );
        await assert.doesNotReject(() =>
          guestClient.sendCallSignal({
            scope: 'room',
            roomId: 'room-host',
            payload: { type: 'offer', sdp: 'fake-offer' },
          }),
        );

        guestClient.dispose();
        hostClient.dispose();
      },
    );

    await run('delivers backend shared prompts to the host prompt handler', async () => {
      const { fetch } = createFetchStub(async (call) => {
        if (call.url.endsWith('/rooms/__new__')) {
          return createResponse({
            json: { roomId: 'backend-room', role: 'host' satisfies CollabRoomSession['role'] },
          });
        }
        return createResponse({ json: {} });
      });

      const sockets: MockWebSocket[] = [];
      const webSocketFactory: CollaborationWebSocketFactory = () => {
        const socket = new MockWebSocket();
        sockets.push(socket);
        return socket;
      };

      const client = createRoomClient({
        backendUrl: 'ws://collab.test',
        fetch,
        webSocketFactory,
      });
      await client.createRoom();

      const deliveredPrompts: Array<{ agentId: number; text: string; source: string }> = [];
      client.registerHostPromptHandler(async (agentId, text, source) => {
        deliveredPrompts.push({ agentId, text, source });
      });

      const socket = sockets.at(0);
      assert.ok(socket, 'host websocket should be created');
      socket.emitMessage({
        type: 'sharedPrompt',
        prompt: {
          agentId: 7,
          text: 'remote prompt',
          source: 'remote-user',
        },
      });

      assert.deepEqual(deliveredPrompts, [
        {
          agentId: 7,
          text: 'remote prompt',
          source: 'remote-user',
        },
      ]);

      client.dispose();
    });

    await run('backend websocket room snapshot reaches subscribers', async () => {
      const { fetch } = createFetchStub(async (call) => {
        if (call.url.endsWith('/join')) {
          return createResponse({
            json: { roomId: 'backend-room', role: 'guest' satisfies CollabRoomSession['role'] },
          });
        }
        return createResponse({ json: {} });
      });

      const sockets: MockWebSocket[] = [];
      const webSocketFactory: CollaborationWebSocketFactory = () => {
        const socket = new MockWebSocket();
        sockets.push(socket);
        return socket;
      };

      const client = createRoomClient({
        backendUrl: 'ws://collab.test',
        fetch,
        webSocketFactory,
      });
      await client.joinRoom('backend-room');

      const snapshots: CollabRoomSnapshotMessage[] = [];
      (
        client as typeof client & {
          subscribeToRoomSnapshots: (listener: (snapshot: CollabRoomSnapshotMessage) => void) => {
            dispose(): void;
          };
        }
      ).subscribeToRoomSnapshots((snapshot) => {
        snapshots.push(snapshot);
      });

      const socket = sockets.at(0);
      assert.ok(socket, 'guest websocket should be created');
      socket.emitMessage({
        type: 'roomSnapshot',
        roomId: 'backend-room',
        participants: [
          { id: 'host-user', label: 'Host User', role: 'host' },
          { id: 'guest-user', label: 'Guest User', role: 'guest' },
        ],
        snapshot: {
          agents: [],
          layout: { version: 1 },
        },
      });

      assert.deepEqual(snapshots, [
        {
          roomId: 'backend-room',
          participants: [
            { id: 'host-user', label: 'Host User', role: 'host' },
            { id: 'guest-user', label: 'Guest User', role: 'guest' },
          ],
          snapshot: {
            agents: [],
            layout: { version: 1 },
          },
        },
      ]);

      client.dispose();
    });

    await run(
      'hosted backend join sends signed invite metadata and does not use open room semantics',
      async () => {
        const { fetch, calls } = createFetchStub(async (call) => {
          if (call.url.endsWith('/join')) {
            return createResponse({
              json: {
                roomId: 'backend-room',
                role: 'guest' satisfies CollabRoomSession['role'],
                sessionId: 'guest-session',
              },
            });
          }
          return createResponse({ json: {} });
        });

        const client = createRoomClient({
          backendUrl: 'ws://collab.test',
          fetch,
          webSocketFactory: () => new MockWebSocket(),
        });

        const joinRequest: CollabRoomJoinRequest = {
          roomId: 'backend-room',
          roomAuth: {
            roomId: 'backend-room',
            expiresAt: '2026-04-08T12:00:00.000Z',
            signature: 'signed-invite',
          },
        };

        await client.joinRoom(joinRequest);

        assert.equal(calls.length, 1);
        assert.equal(calls[0]?.url, 'ws://collab.test/rooms/backend-room/join');
        assert.deepEqual(JSON.parse(calls[0]?.body ?? '{}'), {
          roomAuth: {
            roomId: 'backend-room',
            expiresAt: '2026-04-08T12:00:00.000Z',
            signature: 'signed-invite',
          },
        });

        client.dispose();
      },
    );

    await run('late subscriber gets cached backend room snapshot replay', async () => {
      const { fetch } = createFetchStub(async (call) => {
        if (call.url.endsWith('/join')) {
          return createResponse({
            json: { roomId: 'backend-room', role: 'guest' satisfies CollabRoomSession['role'] },
          });
        }
        return createResponse({ json: {} });
      });

      const sockets: MockWebSocket[] = [];
      const webSocketFactory: CollaborationWebSocketFactory = () => {
        const socket = new MockWebSocket();
        sockets.push(socket);
        return socket;
      };

      const client = createRoomClient({
        backendUrl: 'ws://collab.test',
        fetch,
        webSocketFactory,
      });
      await client.joinRoom('backend-room');

      const socket = sockets.at(0);
      assert.ok(socket, 'guest websocket should be created');
      socket.emitMessage({
        type: 'roomSnapshot',
        roomId: 'backend-room',
        participants: [{ id: 'host-user', label: 'Host User', role: 'host' }],
        snapshot: {
          agents: [
            {
              id: 9,
              runtimeId: 'opencode',
              status: 'waiting',
              isExternal: false,
              isWaiting: true,
              permissionSent: false,
              activeToolIds: ['tool-1'],
              activeSubagentToolIds: {},
            },
          ],
          layout: null,
        },
      });

      const snapshots: CollabRoomSnapshotMessage[] = [];
      (
        client as typeof client & {
          subscribeToRoomSnapshots: (listener: (snapshot: CollabRoomSnapshotMessage) => void) => {
            dispose(): void;
          };
        }
      ).subscribeToRoomSnapshots((snapshot) => {
        snapshots.push(snapshot);
      });

      assert.deepEqual(snapshots, [
        {
          roomId: 'backend-room',
          participants: [{ id: 'host-user', label: 'Host User', role: 'host' }],
          snapshot: {
            agents: [
              {
                id: 9,
                runtimeId: 'opencode',
                status: 'waiting',
                isExternal: false,
                isWaiting: true,
                permissionSent: false,
                activeToolIds: ['tool-1'],
                activeSubagentToolIds: {},
              },
            ],
            layout: null,
          },
        },
      ]);

      client.dispose();
    });

    await run('host-published backend room snapshot is cached for late subscribers', async () => {
      const { fetch } = createFetchStub(async (call) => {
        if (call.url.endsWith('/rooms/__new__')) {
          return createResponse({
            json: { roomId: 'backend-room', role: 'host' satisfies CollabRoomSession['role'] },
          });
        }
        return createResponse({ json: {} });
      });

      const sockets: MockWebSocket[] = [];
      const webSocketFactory: CollaborationWebSocketFactory = () => {
        const socket = new MockWebSocket();
        sockets.push(socket);
        return socket;
      };

      const client = createRoomClient({
        backendUrl: 'ws://collab.test',
        fetch,
        webSocketFactory,
      });
      await client.createRoom();
      assert.equal(sockets.length, 1);

      await client.publishSnapshot({
        agents: [
          {
            id: 4,
            runtimeId: 'opencode',
            status: 'active',
            isExternal: false,
            isWaiting: false,
            permissionSent: false,
            activeToolIds: [],
            activeSubagentToolIds: {},
          },
        ],
        layout: { version: 1 },
      });

      const snapshots: CollabRoomSnapshotMessage[] = [];
      (
        client as typeof client & {
          subscribeToRoomSnapshots: (listener: (snapshot: CollabRoomSnapshotMessage) => void) => {
            dispose(): void;
          };
        }
      ).subscribeToRoomSnapshots((snapshot) => {
        snapshots.push(snapshot);
      });

      assert.deepEqual(snapshots, [
        {
          roomId: 'backend-room',
          participants: [],
          snapshot: {
            agents: [
              {
                id: 4,
                runtimeId: 'opencode',
                status: 'active',
                isExternal: false,
                isWaiting: false,
                permissionSent: false,
                activeToolIds: [],
                activeSubagentToolIds: {},
              },
            ],
            layout: { version: 1 },
          },
        },
      ]);

      client.dispose();
    });

    await run('backend websocket room event reaches subscribers', async () => {
      const { fetch } = createFetchStub(async (call) => {
        if (call.url.endsWith('/join')) {
          return createResponse({
            json: { roomId: 'backend-room', role: 'guest' satisfies CollabRoomSession['role'] },
          });
        }
        return createResponse({ json: {} });
      });

      const sockets: MockWebSocket[] = [];
      const webSocketFactory: CollaborationWebSocketFactory = () => {
        const socket = new MockWebSocket();
        sockets.push(socket);
        return socket;
      };

      const client = createRoomClient({
        backendUrl: 'ws://collab.test',
        fetch,
        webSocketFactory,
      });
      await client.joinRoom('backend-room');

      const events: CollabRoomEventMessage[] = [];
      (
        client as typeof client & {
          subscribeToRoomEvents: (listener: (event: CollabRoomEventMessage) => void) => {
            dispose(): void;
          };
        }
      ).subscribeToRoomEvents((event) => {
        events.push(event);
      });

      const socket = sockets.at(0);
      assert.ok(socket, 'guest websocket should be created');
      socket.emitMessage({
        type: 'roomEvent',
        roomId: 'backend-room',
        event: { type: 'agentStatus', id: 9, status: 'waiting' },
      });

      assert.deepEqual(events, [
        {
          roomId: 'backend-room',
          event: { type: 'agentStatus', id: 9, status: 'waiting' },
        },
      ]);

      client.dispose();
    });

    await run('prefers the managed room token endpoint before the relay flow', async () => {
      const { fetch, calls } = createFetchStub(async (call) => {
        if (call.url.endsWith('/join')) {
          return createResponse({
            json: {
              roomId: 'backend-room',
              role: 'guest' satisfies CollabRoomSession['role'],
              sessionId: 'guest-session',
            },
          });
        }
        if (call.url.endsWith('/livekit-token')) {
          return createResponse({
            json: {
              token: 'managed-token',
              serverUrl: 'wss://livekit.test',
              roomName: 'backend-room',
              expiresAt: '2026-04-08T12:00:00.000Z',
              issuedBy: { kind: 'collab-backend' },
            },
          });
        }
        throw new Error(`Unexpected fetch call: ${call.url}`);
      });

      const client = createRoomClient({
        backendUrl: 'ws://collab.test',
        fetch,
        webSocketFactory: () => new MockWebSocket(),
      });
      await client.joinRoom('backend-room');

      const token = await client.requestLiveKitToken({
        roomId: 'backend-room',
        callScope: 'room',
        participantIdentity: 'guest-1',
      });

      assert.equal(calls.at(-1)?.url, 'ws://collab.test/rooms/backend-room/livekit-token');
      assert.equal(token.issuedBy.kind, 'collab-backend');

      client.dispose();
    });

    await run(
      'falls back to the relay livekit token flow when the managed endpoint is unavailable',
      async () => {
        const { fetch, calls } = createFetchStub(async (call) => {
          if (call.url.endsWith('/join')) {
            return createResponse({
              json: {
                roomId: 'backend-room',
                role: 'guest' satisfies CollabRoomSession['role'],
                sessionId: 'guest-session',
              },
            });
          }
          if (call.url.endsWith('/livekit-token')) {
            return createResponse({ ok: false, status: 404, json: { error: 'missing' } });
          }
          if (call.url.endsWith('/livekit-token-request')) {
            return createResponse({ ok: false, status: 502, json: { error: 'relay failed' } });
          }
          throw new Error(`Unexpected fetch call: ${call.url}`);
        });

        const client = createRoomClient({
          backendUrl: 'ws://collab.test',
          fetch,
          webSocketFactory: () => new MockWebSocket(),
        });
        await client.joinRoom('backend-room');

        await assert.rejects(
          () =>
            client.requestLiveKitToken({
              roomId: 'backend-room',
              callScope: 'room',
              participantIdentity: 'guest-1',
            }),
          /request failed/i,
        );

        assert.ok(calls.some((call) => call.url.endsWith('/livekit-token')));
        assert.ok(calls.some((call) => call.url.endsWith('/livekit-token-request')));

        client.dispose();
      },
    );

    await run(
      'requests a livekit token through the backend and resolves from the host response',
      async () => {
        const { fetch, calls } = createFetchStub(async (call) => {
          if (call.url.endsWith('/join')) {
            return createResponse({
              json: {
                roomId: 'backend-room',
                role: 'guest' satisfies CollabRoomSession['role'],
                sessionId: 'guest-session',
              },
            });
          }
          if (call.url.endsWith('/livekit-token')) {
            return createResponse({ ok: false, status: 404, json: { error: 'missing' } });
          }
          return createResponse({ json: {} });
        });

        const sockets: MockWebSocket[] = [];
        const webSocketFactory: CollaborationWebSocketFactory = () => {
          const socket = new MockWebSocket();
          sockets.push(socket);
          return socket;
        };

        const client = createRoomClient({
          backendUrl: 'ws://collab.test',
          fetch,
          webSocketFactory,
        });
        await client.joinRoom('backend-room');

        const requestPromise = (
          client as typeof client & {
            requestLiveKitToken: (request: {
              roomId: string;
              callScope: 'room';
              participantIdentity: string;
              participantName?: string;
            }) => Promise<{
              token: string;
              serverUrl: string;
              roomName: string;
              issuedBy: { kind: string };
            }>;
          }
        ).requestLiveKitToken({
          roomId: 'backend-room',
          callScope: 'room',
          participantIdentity: 'guest-1',
          participantName: 'Guest User',
        });

        await new Promise((resolve) => setTimeout(resolve, 0));

        assert.ok(
          calls.some(
            (call) =>
              call.url === 'ws://collab.test/rooms/backend-room/livekit-token-request' &&
              JSON.parse(call.body).participantIdentity === 'guest-1',
          ),
        );

        const socket = sockets.at(0);
        assert.ok(socket, 'guest websocket should be created');
        socket.emitMessage({
          type: 'liveKitTokenResponse',
          response: {
            type: 'liveKitTokenResponse',
            roomId: 'backend-room',
            requestId: JSON.parse(calls.at(-1)?.body ?? '{}').requestId,
            ok: true,
            token: 'guest-token',
            serverUrl: 'wss://livekit.test',
            roomName: 'backend-room',
            issuedBy: { kind: 'host-extension' },
          },
        });

        assert.deepEqual(await requestPromise, {
          type: 'liveKitTokenResponse',
          roomId: 'backend-room',
          requestId: JSON.parse(calls.at(-1)?.body ?? '{}').requestId,
          ok: true,
          token: 'guest-token',
          serverUrl: 'wss://livekit.test',
          roomName: 'backend-room',
          issuedBy: { kind: 'host-extension' },
        });

        client.dispose();
      },
    );

    await run(
      'rejects pending livekit token requests when the room session disappears',
      async () => {
        const { fetch } = createFetchStub(async (call) => {
          if (call.url.endsWith('/join')) {
            return createResponse({
              json: {
                roomId: 'backend-room',
                role: 'guest' satisfies CollabRoomSession['role'],
                sessionId: 'guest-session',
              },
            });
          }
          if (call.url.endsWith('/livekit-token')) {
            return createResponse({ ok: false, status: 404, json: { error: 'missing' } });
          }
          return createResponse({ json: {} });
        });

        const sockets: MockWebSocket[] = [];
        const webSocketFactory: CollaborationWebSocketFactory = () => {
          const socket = new MockWebSocket();
          sockets.push(socket);
          return socket;
        };

        const client = createRoomClient({
          backendUrl: 'ws://collab.test',
          fetch,
          webSocketFactory,
        });
        await client.joinRoom('backend-room');

        const requestPromise = (
          client as typeof client & {
            requestLiveKitToken: (request: {
              roomId: string;
              callScope: 'room';
              participantIdentity: string;
            }) => Promise<unknown>;
          }
        ).requestLiveKitToken({
          roomId: 'backend-room',
          callScope: 'room',
          participantIdentity: 'guest-1',
        });

        client.dispose();

        await assert.rejects(requestPromise, /session disappeared|disposed|left/i);
      },
    );
  } finally {
    if (originalCollabUrl === undefined) {
      delete process.env.PIXEL_AGENTS_COLLAB_URL;
    } else {
      process.env.PIXEL_AGENTS_COLLAB_URL = originalCollabUrl;
    }
  }
}

void main();
