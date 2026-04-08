/**
 * Room HTTP routes — Hono sub-router that forwards requests to the RoomDO.
 */

import { Hono } from 'hono';

import type { Env } from '../types.js';

const NEW_ROOM_KEY = '__new__';

function createRoomId(): string {
  return `room-${crypto.randomUUID().slice(0, 8)}`;
}

function getDOStub(env: Env, roomId: string): DurableObjectStub {
  const id = env.ROOMS.idFromName(roomId);
  return env.ROOMS.get(id);
}

function forwardHeaders(request: Request, roomId: string, sessionId?: string): Headers {
  const headers = new Headers(request.headers);
  const requestUrl = new URL(request.url);
  headers.set('x-room-id', roomId);
  headers.set('x-backend-url', `${requestUrl.protocol}//${requestUrl.host}`);
  if (sessionId) {
    headers.set('x-collab-session-id', sessionId);
  }
  return headers;
}

async function readForwardBody(request: Request): Promise<ArrayBuffer | undefined> {
  if (!request.body) {
    return undefined;
  }
  return request.arrayBuffer();
}

async function forwardPost(
  stub: DurableObjectStub,
  internalPath: string,
  request: Request,
  roomId: string,
): Promise<Response> {
  const sessionId = request.headers.get('x-collab-session-id') ?? undefined;
  const body = await readForwardBody(request);
  return stub.fetch(
    new Request(`https://do${internalPath}`, {
      method: 'POST',
      headers: forwardHeaders(request, roomId, sessionId),
      body,
    }),
  );
}

const rooms = new Hono<{ Bindings: Env }>();

// POST /rooms/__new__ → create room with auto-generated ID
// POST /rooms/:roomId → create room with specific ID
rooms.post('/:roomId', async (c) => {
  const requestedRoomId = c.req.param('roomId');
  const roomId = requestedRoomId === NEW_ROOM_KEY ? createRoomId() : requestedRoomId;
  const stub = getDOStub(c.env, roomId);
  return stub.fetch(
    new Request('https://do/create', {
      method: 'POST',
      headers: forwardHeaders(c.req.raw, roomId),
    }),
  );
});

// POST /rooms/:roomId/join → join an existing room
rooms.post('/:roomId/join', async (c) => {
  const roomId = c.req.param('roomId');
  const stub = getDOStub(c.env, roomId);
  const body = await readForwardBody(c.req.raw);
  return stub.fetch(
    new Request('https://do/join', {
      method: 'POST',
      headers: forwardHeaders(c.req.raw, roomId),
      body,
    }),
  );
});

// POST /rooms/:roomId/snapshot → forward snapshot publish to DO
rooms.post('/:roomId/snapshot', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/snapshot', c.req.raw, roomId);
});

// POST /rooms/:roomId/event → forward event publish to DO
rooms.post('/:roomId/event', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/event', c.req.raw, roomId);
});

// POST /rooms/:roomId/chat → forward chat message to DO
rooms.post('/:roomId/chat', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/chat', c.req.raw, roomId);
});

// POST /rooms/:roomId/shared-prompt → forward to DO (host sessions only)
rooms.post('/:roomId/shared-prompt', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/shared-prompt', c.req.raw, roomId);
});

// POST /rooms/:roomId/call/join → forward call join to DO
rooms.post('/:roomId/call/join', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/call/join', c.req.raw, roomId);
});

// POST /rooms/:roomId/call/leave → forward call leave to DO
rooms.post('/:roomId/call/leave', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/call/leave', c.req.raw, roomId);
});

// POST /rooms/:roomId/call/signal → forward call signal to DO
rooms.post('/:roomId/call/signal', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/call/signal', c.req.raw, roomId);
});

// POST /rooms/:roomId/livekit-token → mint LiveKit JWT if configured
rooms.post('/:roomId/livekit-token', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/livekit-token', c.req.raw, roomId);
});

// POST /rooms/:roomId/livekit-token-request → relay token request to host
rooms.post('/:roomId/livekit-token-request', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/livekit-token-request', c.req.raw, roomId);
});

// POST /rooms/:roomId/livekit-token-response → relay token response to requester
rooms.post('/:roomId/livekit-token-response', async (c) => {
  const roomId = c.req.param('roomId');
  return forwardPost(getDOStub(c.env, roomId), '/livekit-token-response', c.req.raw, roomId);
});

// GET /rooms/:roomId/ws → WebSocket upgrade forwarded to DO
rooms.get('/:roomId/ws', async (c) => {
  const roomId = c.req.param('roomId');
  const stub = getDOStub(c.env, roomId);
  const url = new URL(c.req.url);
  const sessionId = url.searchParams.get('sessionId') ?? '';

  return stub.fetch(
    new Request(`https://do/ws?sessionId=${encodeURIComponent(sessionId)}`, {
      method: 'GET',
      headers: forwardHeaders(c.req.raw, roomId),
    }),
  );
});

export { rooms };
