/**
 * Tests for room routes — verifies the Hono router dispatches to
 * the correct Durable Object stubs with the right internal paths.
 *
 * Since we can't run actual Durable Objects outside of Wrangler, we mock
 * the DurableObjectNamespace to capture calls and return canned responses.
 *
 * Note: forwardPost() in rooms.ts creates `new Request(url, { body: stream })`
 * which requires `duplex: 'half'` in Node.js but not in Cloudflare Workers.
 * We patch the global Request constructor to auto-set duplex for streaming bodies.
 */

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { rooms } from './rooms.js';

// Patch global Request to support streaming bodies in Node.js (Cloudflare Workers doesn't need this)
const OriginalRequest = globalThis.Request;
beforeAll(() => {
  globalThis.Request = class PatchedRequest extends OriginalRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      if (init?.body && !('duplex' in (init as Record<string, unknown>))) {
        (init as Record<string, unknown>).duplex = 'half';
      }
      super(input, init);
    }
  } as typeof Request;
});
afterAll(() => {
  globalThis.Request = OriginalRequest;
});

/** Tracks what the mock DO stub received. */
interface CapturedFetch {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

/** Create a mock DurableObjectNamespace that records stub.fetch() calls. */
function createMockROOMS(stubResponse?: Response) {
  const captured: CapturedFetch[] = [];

  const defaultResponse = Response.json({
    roomId: 'room-test1234',
    role: 'host',
    sessionId: 'sess-001',
  });

  const mockStub = {
    fetch: vi.fn(async (request: Request) => {
      const body = request.body ? await request.text() : null;
      const headers: Record<string, string> = {};
      request.headers.forEach((value, key) => {
        headers[key] = value;
      });
      captured.push({
        url: request.url,
        method: request.method,
        headers,
        body,
      });
      return stubResponse ?? defaultResponse.clone();
    }),
  };

  const mockNamespace = {
    idFromName: vi.fn((name: string) => ({ name })),
    get: vi.fn(() => mockStub),
  };

  return { namespace: mockNamespace, stub: mockStub, captured };
}

interface TestEnv {
  ROOMS: ReturnType<typeof createMockROOMS>['namespace'];
  JWT_SECRET: string;
  LIVEKIT_API_KEY: string;
  LIVEKIT_API_SECRET: string;
  LIVEKIT_SERVER_URL: string;
  ADMIN_SECRET: string;
  ENVIRONMENT: string;
}

function createTestApp() {
  const app = new Hono<{ Bindings: TestEnv }>();
  app.use('*', cors());
  app.route('/rooms', rooms as unknown as Hono<{ Bindings: TestEnv }>);
  return app;
}

function createEnv(rooms: ReturnType<typeof createMockROOMS>['namespace']): TestEnv {
  return {
    ROOMS: rooms,
    JWT_SECRET: 'test-jwt-secret',
    LIVEKIT_API_KEY: 'lk-key',
    LIVEKIT_API_SECRET: 'lk-secret',
    LIVEKIT_SERVER_URL: 'wss://lk.example.com',
    ADMIN_SECRET: 'admin-secret',
    ENVIRONMENT: 'test',
  };
}

describe('Room routes', () => {
  let mock: ReturnType<typeof createMockROOMS>;
  let app: ReturnType<typeof createTestApp>;
  let env: TestEnv;

  beforeEach(() => {
    mock = createMockROOMS();
    app = createTestApp();
    env = createEnv(mock.namespace);
  });

  describe('POST /rooms/__new__', () => {
    it('creates a room and returns roomId + sessionId', async () => {
      const res = await app.fetch(
        new Request('http://localhost/rooms/__new__', { method: 'POST' }),
        env,
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { roomId: string; sessionId: string; role: string };
      expect(body.roomId).toBeDefined();
      expect(body.sessionId).toBeDefined();
      expect(body.role).toBe('host');
    });

    it('generates a room- prefixed ID (not __new__)', async () => {
      await app.fetch(new Request('http://localhost/rooms/__new__', { method: 'POST' }), env);
      const calledName = mock.namespace.idFromName.mock.calls[0][0] as string;
      expect(calledName).toMatch(/^room-[a-f0-9]{8}$/);
      expect(calledName).not.toBe('__new__');
    });

    it('forwards to DO /create with POST method', async () => {
      await app.fetch(new Request('http://localhost/rooms/__new__', { method: 'POST' }), env);
      expect(mock.captured).toHaveLength(1);
      expect(mock.captured[0].url).toBe('https://do/create');
      expect(mock.captured[0].method).toBe('POST');
    });

    it('sets x-room-id header on the forwarded request', async () => {
      await app.fetch(new Request('http://localhost/rooms/__new__', { method: 'POST' }), env);
      expect(mock.captured[0].headers['x-room-id']).toMatch(/^room-[a-f0-9]{8}$/);
    });
  });

  describe('POST /rooms/:roomId (specific ID)', () => {
    it('uses the provided room ID', async () => {
      await app.fetch(
        new Request('http://localhost/rooms/my-custom-room', { method: 'POST' }),
        env,
      );
      expect(mock.namespace.idFromName).toHaveBeenCalledWith('my-custom-room');
      expect(mock.captured[0].headers['x-room-id']).toBe('my-custom-room');
    });
  });

  describe('POST /rooms/:roomId/join', () => {
    it('joins a room and returns response from DO', async () => {
      const joinResponse = Response.json({
        roomId: 'room-abc',
        role: 'guest',
        sessionId: 'sess-002',
      });
      mock = createMockROOMS(joinResponse);
      env = createEnv(mock.namespace);

      const res = await app.fetch(
        new Request('http://localhost/rooms/room-abc/join', { method: 'POST' }),
        env,
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { roomId: string; role: string; sessionId: string };
      expect(body.roomId).toBe('room-abc');
      expect(body.role).toBe('guest');
      expect(body.sessionId).toBe('sess-002');
    });

    it('forwards to DO /join with correct room ID', async () => {
      await app.fetch(new Request('http://localhost/rooms/room-xyz/join', { method: 'POST' }), env);
      expect(mock.captured[0].url).toBe('https://do/join');
      expect(mock.captured[0].headers['x-room-id']).toBe('room-xyz');
    });

    it('forwards hosted room auth metadata to the DO join path', async () => {
      const joinBody = JSON.stringify({
        roomAuth: {
          roomId: 'room-xyz',
          expiresAt: '2026-04-08T12:00:00.000Z',
          signature: 'signed-invite',
        },
      });

      await app.fetch(
        new Request('http://localhost/rooms/room-xyz/join', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: joinBody,
        }),
        env,
      );

      expect(mock.captured[0].body).toBe(joinBody);
    });
  });

  describe('POST /rooms/:roomId/snapshot', () => {
    it('forwards snapshot with session ID and body', async () => {
      const snapshotBody = JSON.stringify({ agents: [], layout: null });
      mock = createMockROOMS(new Response(null, { status: 204 }));
      env = createEnv(mock.namespace);

      const res = await app.fetch(
        new Request('http://localhost/rooms/room-s1/snapshot', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-collab-session-id': 'sess-host',
          },
          body: snapshotBody,
        }),
        env,
      );
      expect(res.status).toBe(204);
      expect(mock.captured[0].url).toBe('https://do/snapshot');
      expect(mock.captured[0].headers['x-collab-session-id']).toBe('sess-host');
      expect(mock.captured[0].body).toBe(snapshotBody);
    });
  });

  describe('POST /rooms/:roomId/event', () => {
    it('forwards event to DO /event', async () => {
      mock = createMockROOMS(new Response(null, { status: 204 }));
      env = createEnv(mock.namespace);

      await app.fetch(
        new Request('http://localhost/rooms/room-e1/event', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-collab-session-id': 'sess-1',
          },
          body: JSON.stringify({ type: 'agentToolStart', toolId: 't1' }),
        }),
        env,
      );
      expect(mock.captured[0].url).toBe('https://do/event');
      expect(mock.captured[0].headers['x-room-id']).toBe('room-e1');
    });
  });

  describe('POST /rooms/:roomId/chat', () => {
    it('forwards chat message to DO /chat', async () => {
      mock = createMockROOMS(Response.json({ type: 'chatMessage', text: 'hi' }));
      env = createEnv(mock.namespace);

      const res = await app.fetch(
        new Request('http://localhost/rooms/room-c1/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-collab-session-id': 'sess-1',
          },
          body: JSON.stringify({ channel: 'global', text: 'hello' }),
        }),
        env,
      );
      expect(res.status).toBe(200);
      expect(mock.captured[0].url).toBe('https://do/chat');
    });
  });

  describe('POST /rooms/:roomId/shared-prompt', () => {
    it('forwards shared prompt to DO /shared-prompt', async () => {
      mock = createMockROOMS(new Response(null, { status: 204 }));
      env = createEnv(mock.namespace);

      await app.fetch(
        new Request('http://localhost/rooms/room-sp/shared-prompt', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-collab-session-id': 'sess-1',
          },
          body: JSON.stringify({ agentId: 1, text: 'do stuff', source: 'typed' }),
        }),
        env,
      );
      expect(mock.captured[0].url).toBe('https://do/shared-prompt');
    });
  });

  describe('POST /rooms/:roomId/livekit-token', () => {
    it('forwards LiveKit token request to DO /livekit-token', async () => {
      mock = createMockROOMS(Response.json({ token: 'jwt-tok', serverUrl: 'wss://lk.test' }));
      env = createEnv(mock.namespace);

      const res = await app.fetch(
        new Request('http://localhost/rooms/room-lk/livekit-token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-collab-session-id': 'sess-1',
          },
          body: JSON.stringify({
            roomId: 'room-lk',
            callScope: 'room',
            participantIdentity: 'user-1',
          }),
        }),
        env,
      );
      expect(res.status).toBe(200);
      expect(mock.captured[0].url).toBe('https://do/livekit-token');
    });
  });

  describe('route forwarding preserves headers', () => {
    it('passes through x-collab-session-id on all forwarding routes', async () => {
      mock = createMockROOMS(new Response(null, { status: 204 }));
      env = createEnv(mock.namespace);

      const routes = [
        '/rooms/r1/snapshot',
        '/rooms/r1/event',
        '/rooms/r1/chat',
        '/rooms/r1/shared-prompt',
        '/rooms/r1/call/join',
        '/rooms/r1/call/leave',
        '/rooms/r1/call/signal',
        '/rooms/r1/livekit-token',
        '/rooms/r1/livekit-token-request',
        '/rooms/r1/livekit-token-response',
      ];

      for (const route of routes) {
        await app.fetch(
          new Request(`http://localhost${route}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-collab-session-id': 'sess-fwd',
            },
            body: JSON.stringify({}),
          }),
          env,
        );
      }

      expect(mock.captured.length).toBe(routes.length);
      for (const cap of mock.captured) {
        expect(cap.headers['x-collab-session-id']).toBe('sess-fwd');
      }
    });

    it('preserves the host session header on livekit token responses', async () => {
      mock = createMockROOMS(new Response(null, { status: 204 }));
      env = createEnv(mock.namespace);

      await app.fetch(
        new Request('http://localhost/rooms/r1/livekit-token-response', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-collab-session-id': 'sess-host',
          },
          body: JSON.stringify({
            type: 'liveKitTokenResponse',
            roomId: 'r1',
            requestId: 'req-1',
            ok: false,
            error: 'denied',
          }),
        }),
        env,
      );

      expect(mock.captured[0].url).toBe('https://do/livekit-token-response');
      expect(mock.captured[0].headers['x-collab-session-id']).toBe('sess-host');
    });
  });
});
