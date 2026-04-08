import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import WebSocket, { WebSocketServer } from 'ws';

import type { JoinCallOptions, SignalingEnvelope } from '../call/types.js';
import type { ChatChannel, ChatMessage } from '../chat/types.js';
import { generateToken } from '../livekit/tokenService.js';
import type { OfficeEvent } from '../types.js';
import type {
  CollabParticipant,
  CollabRoomSession,
  CollabRoomSnapshot,
  LiveKitTokenRequestMessage,
  LiveKitTokenResponseMessage,
  ManagedLiveKitTokenRequest,
  SharedPromptEnvelope,
} from './types.js';

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 8787;
const SESSION_HEADER = 'x-collab-session-id';
const NEW_ROOM_KEY = '__new__';
const HOST_LABEL = 'Host User';
const GUEST_LABEL = 'Guest User';
const GLOBAL_CALL_KEY = 'global';
const ROOM_CALL_KEY_PREFIX = 'room:';

type BackendSocketMessage =
  | { type: 'chatMessage'; message: ChatMessage }
  | { type: 'callSignal'; signal: SignalingEnvelope }
  | { type: 'sharedPrompt'; prompt: SharedPromptEnvelope }
  | { type: 'liveKitTokenRequest'; request: LiveKitTokenRequestMessage }
  | { type: 'liveKitTokenResponse'; response: LiveKitTokenResponseMessage }
  | {
      type: 'roomSnapshot';
      roomId: string;
      participants: CollabParticipant[];
      snapshot: CollabRoomSnapshot;
    }
  | { type: 'roomEvent'; roomId: string; event: OfficeEvent };

interface CollabServerOptions {
  host?: string;
  port?: number;
  generateLiveKitToken?: typeof generateToken;
}

interface RoomSessionRecord {
  sessionId: string;
  roomId: string;
  role: 'host' | 'guest';
  participant: CollabParticipant;
}

interface RoomRecord {
  roomId: string;
  hostSessionId: string;
  snapshot: CollabRoomSnapshot | null;
  events: OfficeEvent[];
  sessions: Map<string, RoomSessionRecord>;
  sockets: Map<string, Set<WebSocket>>;
  callParticipants: Map<string, Set<string>>;
  pendingLiveKitTokenRequests: Map<string, string>;
}

interface StartedCollabServer {
  host: string;
  port: number;
  stop(): Promise<void>;
}

function createRoomId(): string {
  return `room-${crypto.randomUUID().slice(0, 8)}`;
}

function createSessionId(): string {
  return crypto.randomUUID();
}

function getCallKey(options: JoinCallOptions): string {
  return options.scope === 'global'
    ? GLOBAL_CALL_KEY
    : `${ROOM_CALL_KEY_PREFIX}${options.roomId ?? ''}`;
}

function sendJson(socket: WebSocket, message: BackendSocketMessage): void {
  if (socket.readyState !== WebSocket.OPEN) {
    return;
  }
  socket.send(JSON.stringify(message));
}

function broadcastToRoom(
  room: RoomRecord,
  message: BackendSocketMessage,
  options?: { excludeSessionId?: string; onlySessionIds?: Iterable<string> },
): void {
  const allowed = options?.onlySessionIds ? new Set(options.onlySessionIds) : null;
  for (const [sessionId, sockets] of room.sockets) {
    if (options?.excludeSessionId === sessionId) {
      continue;
    }
    if (allowed && !allowed.has(sessionId)) {
      continue;
    }
    for (const socket of sockets) {
      sendJson(socket, message);
    }
  }
}

function getParticipants(room: RoomRecord): CollabParticipant[] {
  return [...room.sessions.values()].map((session) => session.participant);
}

function getSessionId(request: IncomingMessage): string | null {
  const headerValue = request.headers[SESSION_HEADER];
  if (typeof headerValue === 'string' && headerValue.length > 0) {
    return headerValue;
  }
  const requestUrl = new URL(request.url ?? '/', 'http://localhost');
  return requestUrl.searchParams.get('sessionId');
}

async function readJsonBody<T>(request: IncomingMessage): Promise<T | undefined> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  if (chunks.length === 0) {
    return undefined;
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
}

function writeJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.statusCode = statusCode;
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(body));
}

function writeEmpty(response: ServerResponse, statusCode: number): void {
  response.statusCode = statusCode;
  response.end();
}

function writeNotFound(response: ServerResponse): void {
  writeJson(response, 404, { error: 'Not found' });
}

function createRoomSession(roomId: string, role: 'host' | 'guest'): RoomSessionRecord {
  const sessionId = createSessionId();
  return {
    sessionId,
    roomId,
    role,
    participant: {
      id: `${role}-${sessionId}`,
      label: role === 'host' ? HOST_LABEL : GUEST_LABEL,
      role,
    },
  };
}

function removeSessionPresence(room: RoomRecord, sessionId: string): void {
  room.sessions.delete(sessionId);
  for (const [callKey, participants] of room.callParticipants) {
    participants.delete(sessionId);
    if (participants.size === 0) {
      room.callParticipants.delete(callKey);
    }
  }
  for (const [requestId, pendingSessionId] of room.pendingLiveKitTokenRequests) {
    if (pendingSessionId === sessionId) {
      room.pendingLiveKitTokenRequests.delete(requestId);
    }
  }
}

function toClientSession(session: RoomSessionRecord): CollabRoomSession {
  return {
    roomId: session.roomId,
    role: session.role,
    sessionId: session.sessionId,
  };
}

function requireRoom(roomId: string, rooms: Map<string, RoomRecord>): RoomRecord | null {
  return rooms.get(roomId) ?? null;
}

function requireRoomSession(
  room: RoomRecord,
  request: IncomingMessage,
  response: ServerResponse,
): RoomSessionRecord | null {
  const sessionId = getSessionId(request);
  if (!sessionId) {
    writeJson(response, 401, { error: 'Missing collaboration session id' });
    return null;
  }
  const session = room.sessions.get(sessionId) ?? null;
  if (!session) {
    writeJson(response, 403, { error: 'Unknown collaboration session' });
    return null;
  }
  return session;
}

function requireHostRoomSession(
  room: RoomRecord,
  request: IncomingMessage,
  response: ServerResponse,
): RoomSessionRecord | null {
  const session = requireRoomSession(room, request, response);
  if (!session) {
    return null;
  }
  if (session.sessionId !== room.hostSessionId) {
    writeJson(response, 403, { error: 'Host authority required' });
    return null;
  }
  return session;
}

function isRoomScopedToCurrentRoom(
  roomId: string,
  options: { scope: 'global' | 'room'; roomId?: string },
): boolean {
  return options.scope !== 'room' || options.roomId === roomId;
}

export async function startCollabServer(
  options: CollabServerOptions = {},
): Promise<StartedCollabServer> {
  const rooms = new Map<string, RoomRecord>();
  const generateLiveKitToken = options.generateLiveKitToken ?? generateToken;

  const httpServer = createServer(async (request, response) => {
    if (request.method !== 'POST') {
      writeNotFound(response);
      return;
    }

    const url = new URL(request.url ?? '/', 'http://localhost');
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments[0] !== 'rooms') {
      writeNotFound(response);
      return;
    }

    if (segments.length === 2) {
      const requestedRoomId = segments[1];
      const roomId = requestedRoomId === NEW_ROOM_KEY ? createRoomId() : requestedRoomId;
      const existingRoom = rooms.get(roomId);
      if (existingRoom) {
        writeJson(response, 409, { error: 'Room already exists' });
        return;
      }
      const hostSession = createRoomSession(roomId, 'host');
      const room: RoomRecord = {
        roomId,
        hostSessionId: hostSession.sessionId,
        snapshot: null,
        events: [],
        sessions: new Map([[hostSession.sessionId, hostSession]]),
        sockets: new Map(),
        callParticipants: new Map(),
        pendingLiveKitTokenRequests: new Map(),
      };
      rooms.set(roomId, room);
      writeJson(response, 200, toClientSession(hostSession));
      return;
    }

    const roomId = segments[1];
    const room = requireRoom(roomId, rooms);
    if (!room) {
      writeJson(response, 404, { error: 'Room not found' });
      return;
    }

    if (segments.length === 3 && segments[2] === 'join') {
      const guestSession = createRoomSession(roomId, 'guest');
      room.sessions.set(guestSession.sessionId, guestSession);
      if (room.snapshot) {
        broadcastToRoom(room, {
          type: 'roomSnapshot',
          roomId,
          participants: getParticipants(room),
          snapshot: room.snapshot,
        });
      }
      writeJson(response, 200, toClientSession(guestSession));
      return;
    }

    const session = requireRoomSession(room, request, response);
    if (!session) {
      return;
    }

    if (segments.length === 3 && segments[2] === 'snapshot') {
      if (session.sessionId !== room.hostSessionId) {
        writeJson(response, 403, { error: 'Host authority required' });
        return;
      }
      const snapshot = await readJsonBody<CollabRoomSnapshot>(request);
      if (!snapshot) {
        writeJson(response, 400, { error: 'Missing snapshot payload' });
        return;
      }
      room.snapshot = snapshot;
      broadcastToRoom(
        room,
        {
          type: 'roomSnapshot',
          roomId,
          participants: getParticipants(room),
          snapshot,
        },
        { excludeSessionId: session.sessionId },
      );
      writeEmpty(response, 204);
      return;
    }

    if (segments.length === 3 && segments[2] === 'event') {
      if (session.sessionId !== room.hostSessionId) {
        writeJson(response, 403, { error: 'Host authority required' });
        return;
      }
      const event = await readJsonBody<OfficeEvent>(request);
      if (!event) {
        writeJson(response, 400, { error: 'Missing event payload' });
        return;
      }
      room.events.push(event);
      broadcastToRoom(
        room,
        {
          type: 'roomEvent',
          roomId,
          event,
        },
        { excludeSessionId: session.sessionId },
      );
      writeEmpty(response, 204);
      return;
    }

    if (segments.length === 3 && segments[2] === 'shared-prompt') {
      const prompt = await readJsonBody<SharedPromptEnvelope>(request);
      if (!prompt) {
        writeJson(response, 400, { error: 'Missing shared prompt payload' });
        return;
      }
      const hostSessionIds = [...room.sessions.values()]
        .filter((entry) => entry.role === 'host')
        .map((entry) => entry.sessionId);
      broadcastToRoom(room, { type: 'sharedPrompt', prompt }, { onlySessionIds: hostSessionIds });
      writeEmpty(response, 204);
      return;
    }

    if (segments.length === 3 && segments[2] === 'livekit-token') {
      const tokenRequest = await readJsonBody<ManagedLiveKitTokenRequest>(request);
      if (!tokenRequest) {
        writeJson(response, 400, { error: 'Missing LiveKit token request payload' });
        return;
      }
      if (tokenRequest.callScope !== 'room' || tokenRequest.roomId !== roomId) {
        writeJson(response, 400, {
          error: 'Managed LiveKit tokens only support room-scoped calls',
        });
        return;
      }
      try {
        const token = await generateLiveKitToken({
          roomName: roomId,
          participantIdentity: tokenRequest.participantIdentity,
          participantName: tokenRequest.participantName,
        });
        writeJson(response, 200, {
          ...token,
          issuedBy: { kind: 'collab-backend' },
        });
      } catch (error) {
        writeJson(response, 500, {
          error: error instanceof Error ? error.message : 'Failed to issue LiveKit token',
        });
      }
      return;
    }

    if (segments.length === 3 && segments[2] === 'livekit-token-request') {
      const tokenRequest = await readJsonBody<LiveKitTokenRequestMessage>(request);
      if (!tokenRequest) {
        writeJson(response, 400, { error: 'Missing LiveKit token request payload' });
        return;
      }
      if (tokenRequest.roomId !== roomId || tokenRequest.callScope !== 'room') {
        writeJson(response, 400, {
          error: 'LiveKit token request must target the active room',
        });
        return;
      }
      room.pendingLiveKitTokenRequests.set(tokenRequest.requestId, session.sessionId);
      const hostSessionIds = [...room.sessions.values()]
        .filter((entry) => entry.role === 'host')
        .map((entry) => entry.sessionId);
      broadcastToRoom(
        room,
        { type: 'liveKitTokenRequest', request: tokenRequest },
        { onlySessionIds: hostSessionIds },
      );
      writeEmpty(response, 204);
      return;
    }

    if (segments.length === 3 && segments[2] === 'livekit-token-response') {
      if (!requireHostRoomSession(room, request, response)) {
        return;
      }
      const tokenResponse = await readJsonBody<LiveKitTokenResponseMessage>(request);
      if (!tokenResponse) {
        writeJson(response, 400, { error: 'Missing LiveKit token response payload' });
        return;
      }
      const targetSessionId = room.pendingLiveKitTokenRequests.get(tokenResponse.requestId);
      if (!targetSessionId || !room.sessions.has(targetSessionId)) {
        writeJson(response, 404, { error: 'LiveKit token request not found' });
        return;
      }
      room.pendingLiveKitTokenRequests.delete(tokenResponse.requestId);
      broadcastToRoom(
        room,
        { type: 'liveKitTokenResponse', response: tokenResponse },
        { onlySessionIds: [targetSessionId] },
      );
      writeEmpty(response, 204);
      return;
    }

    if (segments.length === 3 && segments[2] === 'chat') {
      const body = await readJsonBody<{ channel: ChatChannel; text: string }>(request);
      if (!body) {
        writeJson(response, 400, { error: 'Missing chat payload' });
        return;
      }
      const message: ChatMessage = {
        type: 'chatMessage',
        channel: body.channel,
        text: body.text,
        authorId: session.participant.id,
        authorLabel: session.participant.label,
        ...(body.channel === 'room' ? { roomId } : {}),
      };
      broadcastToRoom(
        room,
        { type: 'chatMessage', message },
        { excludeSessionId: session.sessionId },
      );
      writeJson(response, 200, message);
      return;
    }

    if (segments.length === 4 && segments[2] === 'call' && segments[3] === 'join') {
      const options = await readJsonBody<JoinCallOptions>(request);
      if (!options) {
        writeJson(response, 400, { error: 'Missing call join payload' });
        return;
      }
      if (!isRoomScopedToCurrentRoom(roomId, options)) {
        writeJson(response, 400, { error: 'Call join payload must target the active room' });
        return;
      }
      const key = getCallKey(options);
      let members = room.callParticipants.get(key);
      if (!members) {
        members = new Set();
        room.callParticipants.set(key, members);
      }
      members.add(session.sessionId);
      writeEmpty(response, 204);
      return;
    }

    if (segments.length === 4 && segments[2] === 'call' && segments[3] === 'leave') {
      const options = await readJsonBody<JoinCallOptions>(request);
      if (!options) {
        writeJson(response, 400, { error: 'Missing call leave payload' });
        return;
      }
      if (!isRoomScopedToCurrentRoom(roomId, options)) {
        writeJson(response, 400, { error: 'Call leave payload must target the active room' });
        return;
      }
      room.callParticipants.get(getCallKey(options))?.delete(session.sessionId);
      writeEmpty(response, 204);
      return;
    }

    if (segments.length === 4 && segments[2] === 'call' && segments[3] === 'signal') {
      const signal = await readJsonBody<SignalingEnvelope>(request);
      if (!signal) {
        writeJson(response, 400, { error: 'Missing call signal payload' });
        return;
      }
      if (!isRoomScopedToCurrentRoom(roomId, signal)) {
        writeJson(response, 400, { error: 'Call signal payload must target the active room' });
        return;
      }
      const joinedSessionIds = room.callParticipants.get(getCallKey(signal)) ?? new Set<string>();
      broadcastToRoom(
        room,
        { type: 'callSignal', signal },
        { excludeSessionId: session.sessionId, onlySessionIds: joinedSessionIds },
      );
      writeEmpty(response, 204);
      return;
    }

    writeNotFound(response);
  });

  const wsServer = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length !== 3 || segments[0] !== 'rooms' || segments[2] !== 'ws') {
      socket.destroy();
      return;
    }
    const room = rooms.get(segments[1]);
    const sessionId = getSessionId(request);
    if (!room || !sessionId || !room.sessions.has(sessionId)) {
      socket.destroy();
      return;
    }

    wsServer.handleUpgrade(request, socket, head, (webSocket) => {
      wsServer.emit('connection', webSocket, request);
    });
  });

  wsServer.on('connection', (socket, request) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const roomId = url.pathname.split('/').filter(Boolean)[1] ?? '';
    const room = rooms.get(roomId);
    const sessionId = getSessionId(request);
    if (!room || !sessionId) {
      socket.close();
      return;
    }

    let sockets = room.sockets.get(sessionId);
    if (!sockets) {
      sockets = new Set();
      room.sockets.set(sessionId, sockets);
    }
    sockets.add(socket);

    if (room.snapshot) {
      sendJson(socket, {
        type: 'roomSnapshot',
        roomId,
        participants: getParticipants(room),
        snapshot: room.snapshot,
      });
    }

    socket.on('close', () => {
      const sessionSockets = room.sockets.get(sessionId);
      sessionSockets?.delete(socket);
      if (sessionSockets && sessionSockets.size === 0) {
        room.sockets.delete(sessionId);
        removeSessionPresence(room, sessionId);
        if (room.sessions.size === 0) {
          rooms.delete(roomId);
          return;
        }
        if (room.snapshot) {
          broadcastToRoom(room, {
            type: 'roomSnapshot',
            roomId,
            participants: getParticipants(room),
            snapshot: room.snapshot,
          });
        }
      }
    });
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(options.port ?? DEFAULT_PORT, options.host ?? DEFAULT_HOST, () => resolve());
  });

  const address = httpServer.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve collaboration server address');
  }

  return {
    host: address.address,
    port: address.port,
    stop: async () => {
      for (const client of wsServer.clients) {
        client.close();
      }
      httpServer.closeIdleConnections?.();
      await new Promise<void>((resolve, reject) => {
        wsServer.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
      await new Promise<void>((resolve, reject) => {
        httpServer.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
        httpServer.closeAllConnections?.();
      });
    },
  };
}

async function main(): Promise<void> {
  const host = process.env.PIXEL_AGENTS_COLLAB_HOST?.trim() || DEFAULT_HOST;
  const portValue = process.env.PIXEL_AGENTS_COLLAB_PORT?.trim();
  const port = portValue ? Number.parseInt(portValue, 10) : DEFAULT_PORT;
  const server = await startCollabServer({
    host,
    port: Number.isFinite(port) ? port : DEFAULT_PORT,
  });
  process.stdout.write(`[Pixel Agents] Collab server listening on http://${host}:${server.port}\n`);
}

if (process.argv[1]?.endsWith('/src/collab/server.ts')) {
  void main();
}
