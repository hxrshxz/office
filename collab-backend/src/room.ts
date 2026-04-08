/**
 * RoomDO — Durable Object managing a single collaboration room.
 *
 * Uses the WebSocket Hibernation API so idle rooms consume no CPU.
 * HTTP requests are forwarded from the Worker; WebSocket connections
 * stream real-time broadcasts to connected clients.
 */

import { DurableObject } from 'cloudflare:workers';

import { generateLiveKitToken } from './lib/livekit.js';
import type {
  ChatMessage,
  CollabParticipant,
  CollabRoomSnapshot,
  Env,
  HostedCollabRoomAuth,
  JoinCallOptions,
  LiveKitTokenRequestMessage,
  LiveKitTokenResponseMessage,
  ManagedLiveKitTokenRequest,
  OfficeEvent,
  PersistedPendingTokenRequest,
  PersistedRoomState,
  RoomSession,
  SharedPromptEnvelope,
  SignalingEnvelope,
} from './types.js';

const MAX_EVENTS = 1000;
const CLEANUP_ALARM_MS = 5 * 60 * 1000;
const HOST_LABEL = 'Host User';
const GUEST_LABEL = 'Guest User';
const GLOBAL_CALL_KEY = 'global';
const ROOM_CALL_KEY_PREFIX = 'room:';
const PERSISTED_ROOM_STATE_KEY = 'room-state';
const PENDING_TOKEN_REQUEST_TTL_MS = 5 * 60 * 1000;

function textToUint8Array(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

async function verifyInvite(
  adminSecret: string,
  backendUrl: string,
  roomAuth: HostedCollabRoomAuth,
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    textToUint8Array(adminSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const payload = `${roomAuth.roomId}:${backendUrl}:${roomAuth.expiresAt}`;
  const signature = await crypto.subtle.sign('HMAC', key, textToUint8Array(payload));
  let binary = '';
  for (const byte of new Uint8Array(signature)) {
    binary += String.fromCharCode(byte);
  }
  const expected = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return expected === roomAuth.signature;
}

interface WebSocketMeta {
  sessionId: string;
  role: 'host' | 'guest';
  label: string;
}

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

function getCallKey(options: JoinCallOptions): string {
  return options.scope === 'global'
    ? GLOBAL_CALL_KEY
    : `${ROOM_CALL_KEY_PREFIX}${options.roomId ?? ''}`;
}

export class RoomDO extends DurableObject<Env> {
  private sessions: Map<WebSocket, RoomSession> = new Map();
  private httpSessions: Map<string, RoomSession> = new Map();
  private snapshot: CollabRoomSnapshot | null = null;
  private events: OfficeEvent[] = [];
  private callParticipants: Map<string, Set<string>> = new Map();
  private pendingTokenRequests: Map<string, string> = new Map();
  private roomId: string = '';
  private hostSessionId: string | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.restoreWebSockets();
    void this.ctx.blockConcurrencyWhile(async () => {
      await this.restorePersistedState();
    });
  }

  private restoreWebSockets(): void {
    for (const ws of this.ctx.getWebSockets()) {
      const meta = ws.deserializeAttachment() as WebSocketMeta | null;
      if (meta) {
        this.sessions.set(ws, {
          sessionId: meta.sessionId,
          role: meta.role,
          label: meta.label,
          joinedAt: Date.now(),
        });
      }
    }
  }

  private async restorePersistedState(): Promise<void> {
    const persisted = await this.ctx.storage.get<PersistedRoomState>(PERSISTED_ROOM_STATE_KEY);
    if (!persisted) {
      return;
    }

    this.roomId = persisted.roomId;
    this.hostSessionId = persisted.hostSessionId;
    this.snapshot = persisted.snapshot;
    this.httpSessions = new Map(
      persisted.httpSessions.map((session) => [session.sessionId, session]),
    );

    const now = Date.now();
    this.pendingTokenRequests = new Map();
    for (const [requestId, request] of Object.entries(persisted.pendingTokenRequests)) {
      if (request.expiresAt > now) {
        this.pendingTokenRequests.set(requestId, request.sessionId);
      }
    }

    if (Object.keys(persisted.pendingTokenRequests).length !== this.pendingTokenRequests.size) {
      await this.persistState();
    }
  }

  private serializePendingTokenRequests(now: number): Record<string, PersistedPendingTokenRequest> {
    const pending: Record<string, PersistedPendingTokenRequest> = {};
    for (const [requestId, sessionId] of this.pendingTokenRequests) {
      pending[requestId] = {
        sessionId,
        expiresAt: now + PENDING_TOKEN_REQUEST_TTL_MS,
      };
    }
    return pending;
  }

  private async persistState(): Promise<void> {
    const now = Date.now();
    const persisted: PersistedRoomState = {
      roomId: this.roomId,
      hostSessionId: this.hostSessionId,
      httpSessions: Array.from(this.httpSessions.values()),
      snapshot: this.snapshot,
      pendingTokenRequests: this.serializePendingTokenRequests(now),
    };
    await this.ctx.storage.put(PERSISTED_ROOM_STATE_KEY, persisted);
  }

  private async clearPersistedState(): Promise<void> {
    await this.ctx.storage.delete(PERSISTED_ROOM_STATE_KEY);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    this.roomId = request.headers.get('x-room-id') ?? this.roomId;

    if (request.method === 'GET' && path === '/ws') {
      return this.handleWebSocketUpgrade(request);
    }

    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }

    switch (path) {
      case '/create':
        return this.handleCreate(request);
      case '/join':
        return this.handleJoin(request);
      case '/snapshot':
        return this.handleSnapshot(request);
      case '/event':
        return this.handleEvent(request);
      case '/chat':
        return this.handleChat(request);
      case '/shared-prompt':
        return this.handleSharedPrompt(request);
      case '/call/join':
        return this.handleCallJoin(request);
      case '/call/leave':
        return this.handleCallLeave(request);
      case '/call/signal':
        return this.handleCallSignal(request);
      case '/livekit-token':
        return this.handleLiveKitToken(request);
      case '/livekit-token-request':
        return this.handleLiveKitTokenRequest(request);
      case '/livekit-token-response':
        return this.handleLiveKitTokenResponse(request);
      default:
        return Response.json({ error: 'Not found' }, { status: 404 });
    }
  }

  private handleWebSocketUpgrade(request: Request): Response {
    const url = new URL(request.url);
    const sessionId = url.searchParams.get('sessionId');
    if (!sessionId) {
      return Response.json({ error: 'Missing sessionId query parameter' }, { status: 400 });
    }

    const session = this.findSession(sessionId);
    if (!session) {
      return Response.json({ error: 'Unknown session' }, { status: 403 });
    }

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];

    const meta: WebSocketMeta = {
      sessionId: session.sessionId,
      role: session.role,
      label: session.label,
    };

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(meta);

    this.sessions.set(server, {
      sessionId: session.sessionId,
      role: session.role,
      label: session.label,
      joinedAt: session.joinedAt,
    });

    if (this.snapshot) {
      this.sendToSocket(server, {
        type: 'roomSnapshot',
        roomId: this.roomId,
        participants: this.getParticipants(),
        snapshot: this.snapshot,
      });
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleCreate(request: Request): Promise<Response> {
    const roomId = request.headers.get('x-room-id') ?? '';
    if (this.hostSessionId) {
      return Response.json({ error: 'Room already exists' }, { status: 409 });
    }
    this.roomId = roomId;
    const sessionId = crypto.randomUUID();
    const session: RoomSession = {
      sessionId,
      role: 'host',
      label: HOST_LABEL,
      joinedAt: Date.now(),
    };
    this.httpSessions.set(sessionId, session);
    this.hostSessionId = sessionId;
    await this.persistState();
    return Response.json({
      roomId,
      role: 'host',
      sessionId,
    });
  }

  private async handleJoin(request: Request): Promise<Response> {
    const roomId = request.headers.get('x-room-id') ?? this.roomId;
    const roomAuth = (await request.json().catch(() => null)) as {
      roomAuth?: HostedCollabRoomAuth;
    } | null;
    this.roomId = roomId;
    if (!this.hostSessionId) {
      return Response.json({ error: 'Room not found' }, { status: 404 });
    }
    if (!roomAuth?.roomAuth || roomAuth.roomAuth.roomId !== roomId) {
      return Response.json({ error: 'Missing room auth' }, { status: 401 });
    }
    if (Date.parse(roomAuth.roomAuth.expiresAt) <= Date.now()) {
      return Response.json({ error: 'Room auth expired' }, { status: 401 });
    }
    const requestUrl = new URL(request.url);
    const backendUrl =
      request.headers.get('x-backend-url') ??
      `${requestUrl.protocol}//${request.headers.get('host') ?? requestUrl.host}`;
    if (!(await verifyInvite(this.env.ADMIN_SECRET, backendUrl, roomAuth.roomAuth))) {
      return Response.json({ error: 'Invalid room auth' }, { status: 403 });
    }
    const sessionId = crypto.randomUUID();
    const session: RoomSession = {
      sessionId,
      role: 'guest',
      label: GUEST_LABEL,
      joinedAt: Date.now(),
    };
    this.httpSessions.set(sessionId, session);
    await this.persistState();

    if (this.snapshot) {
      this.broadcast({
        type: 'roomSnapshot',
        roomId: this.roomId,
        participants: this.getParticipants(),
        snapshot: this.snapshot,
      });
    }

    return Response.json({
      roomId,
      role: 'guest',
      sessionId,
    });
  }

  private async handleSnapshot(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }
    if (session.sessionId !== this.hostSessionId) {
      return Response.json({ error: 'Host authority required' }, { status: 403 });
    }

    const snapshot = (await request.json()) as CollabRoomSnapshot;
    if (!snapshot) {
      return Response.json({ error: 'Missing snapshot payload' }, { status: 400 });
    }

    this.snapshot = snapshot;
    await this.persistState();
    this.broadcast(
      {
        type: 'roomSnapshot',
        roomId: this.roomId,
        participants: this.getParticipants(),
        snapshot,
      },
      { excludeSessionId: session.sessionId },
    );

    return new Response(null, { status: 204 });
  }

  private async handleEvent(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }
    if (session.sessionId !== this.hostSessionId) {
      return Response.json({ error: 'Host authority required' }, { status: 403 });
    }

    const event = (await request.json()) as OfficeEvent;
    if (!event) {
      return Response.json({ error: 'Missing event payload' }, { status: 400 });
    }

    this.events.push(event);
    if (this.events.length > MAX_EVENTS) {
      this.events = this.events.slice(this.events.length - MAX_EVENTS);
    }

    this.broadcast(
      {
        type: 'roomEvent',
        roomId: this.roomId,
        event,
      },
      { excludeSessionId: session.sessionId },
    );

    return new Response(null, { status: 204 });
  }

  private async handleChat(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }

    const body = (await request.json()) as { channel: 'global' | 'room'; text: string };
    if (!body) {
      return Response.json({ error: 'Missing chat payload' }, { status: 400 });
    }

    const participant = this.sessionToParticipant(session);
    const message: ChatMessage = {
      type: 'chatMessage',
      channel: body.channel,
      text: body.text,
      authorId: participant.id,
      authorLabel: participant.label,
      ...(body.channel === 'room' ? { roomId: this.roomId } : {}),
    };

    this.broadcast({ type: 'chatMessage', message }, { excludeSessionId: session.sessionId });

    return Response.json(message);
  }

  private async handleSharedPrompt(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }

    const prompt = (await request.json()) as SharedPromptEnvelope;
    if (!prompt) {
      return Response.json({ error: 'Missing shared prompt payload' }, { status: 400 });
    }

    const hostSessionIds = this.getHostSessionIds();
    this.broadcast({ type: 'sharedPrompt', prompt }, { onlySessionIds: hostSessionIds });

    return new Response(null, { status: 204 });
  }

  private async handleCallJoin(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }

    const options = (await request.json()) as JoinCallOptions;
    if (!options) {
      return Response.json({ error: 'Missing call join payload' }, { status: 400 });
    }
    if (options.scope === 'room' && options.roomId !== this.roomId) {
      return Response.json(
        { error: 'Call join payload must target the active room' },
        { status: 400 },
      );
    }

    const key = getCallKey(options);
    let members = this.callParticipants.get(key);
    if (!members) {
      members = new Set();
      this.callParticipants.set(key, members);
    }
    members.add(session.sessionId);

    return new Response(null, { status: 204 });
  }

  private async handleCallLeave(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }

    const options = (await request.json()) as JoinCallOptions;
    if (!options) {
      return Response.json({ error: 'Missing call leave payload' }, { status: 400 });
    }
    if (options.scope === 'room' && options.roomId !== this.roomId) {
      return Response.json(
        { error: 'Call leave payload must target the active room' },
        { status: 400 },
      );
    }

    this.callParticipants.get(getCallKey(options))?.delete(session.sessionId);

    return new Response(null, { status: 204 });
  }

  private async handleCallSignal(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }

    const signal = (await request.json()) as SignalingEnvelope;
    if (!signal) {
      return Response.json({ error: 'Missing call signal payload' }, { status: 400 });
    }
    if (signal.scope === 'room' && signal.roomId !== this.roomId) {
      return Response.json(
        { error: 'Call signal payload must target the active room' },
        { status: 400 },
      );
    }

    const joinedSessionIds = this.callParticipants.get(getCallKey(signal)) ?? new Set<string>();
    this.broadcast(
      { type: 'callSignal', signal },
      { excludeSessionId: session.sessionId, onlySessionIds: joinedSessionIds },
    );

    return new Response(null, { status: 204 });
  }

  private async handleLiveKitToken(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }

    const tokenRequest = (await request.json()) as ManagedLiveKitTokenRequest;
    if (!tokenRequest) {
      return Response.json({ error: 'Missing LiveKit token request payload' }, { status: 400 });
    }

    if (tokenRequest.callScope !== 'room' || tokenRequest.roomId !== this.roomId) {
      return Response.json(
        { error: 'Managed LiveKit tokens only support room-scoped calls' },
        { status: 400 },
      );
    }

    const apiKey = this.env.LIVEKIT_API_KEY;
    const apiSecret = this.env.LIVEKIT_API_SECRET;
    const serverUrl = this.env.LIVEKIT_SERVER_URL;

    if (!apiKey || !apiSecret || !serverUrl) {
      return Response.json({ error: 'LiveKit not configured on this backend' }, { status: 404 });
    }

    try {
      const tokenResponse = await generateLiveKitToken(
        apiKey,
        apiSecret,
        this.roomId,
        tokenRequest.participantIdentity,
        tokenRequest.participantName,
        serverUrl,
      );
      return Response.json({
        ...tokenResponse,
        issuedBy: { kind: 'collab-backend' as const },
      });
    } catch (error) {
      return Response.json(
        { error: error instanceof Error ? error.message : 'Failed to issue LiveKit token' },
        { status: 500 },
      );
    }
  }

  private async handleLiveKitTokenRequest(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }

    const tokenRequest = (await request.json()) as LiveKitTokenRequestMessage;
    if (!tokenRequest) {
      return Response.json({ error: 'Missing LiveKit token request payload' }, { status: 400 });
    }
    if (tokenRequest.roomId !== this.roomId || tokenRequest.callScope !== 'room') {
      return Response.json(
        { error: 'LiveKit token request must target the active room' },
        { status: 400 },
      );
    }

    this.pendingTokenRequests.set(tokenRequest.requestId, session.sessionId);
    await this.persistState();
    const hostSessionIds = this.getHostSessionIds();
    this.broadcast(
      { type: 'liveKitTokenRequest', request: tokenRequest },
      { onlySessionIds: hostSessionIds },
    );

    return new Response(null, { status: 204 });
  }

  private async handleLiveKitTokenResponse(request: Request): Promise<Response> {
    const session = this.requireSession(request);
    if (!session) {
      return Response.json({ error: 'Unknown collaboration session' }, { status: 403 });
    }
    if (session.sessionId !== this.hostSessionId) {
      return Response.json({ error: 'Host authority required' }, { status: 403 });
    }

    const tokenResponse = (await request.json()) as LiveKitTokenResponseMessage;
    if (!tokenResponse) {
      return Response.json({ error: 'Missing LiveKit token response payload' }, { status: 400 });
    }

    const targetSessionId = this.pendingTokenRequests.get(tokenResponse.requestId);
    if (!targetSessionId || !this.findSession(targetSessionId)) {
      return Response.json({ error: 'LiveKit token request not found' }, { status: 404 });
    }

    this.pendingTokenRequests.delete(tokenResponse.requestId);
    await this.persistState();
    this.broadcast(
      { type: 'liveKitTokenResponse', response: tokenResponse },
      { onlySessionIds: new Set([targetSessionId]) },
    );

    return new Response(null, { status: 204 });
  }

  webSocketMessage(_ws: WebSocket, message: string | ArrayBuffer): void {
    void _ws;
    void message;
  }

  webSocketClose(ws: WebSocket, _code: number, _reason: string, _wasClean: boolean): void {
    const session = this.sessions.get(ws);
    this.sessions.delete(ws);

    if (session) {
      this.removeSessionPresence(session.sessionId);
      void this.persistState();

      if (this.getAllSessionIds().size === 0) {
        this.ctx.storage.setAlarm(Date.now() + CLEANUP_ALARM_MS);
      } else if (this.snapshot) {
        this.broadcast({
          type: 'roomSnapshot',
          roomId: this.roomId,
          participants: this.getParticipants(),
          snapshot: this.snapshot,
        });
      }
    }
  }

  webSocketError(ws: WebSocket, _error: unknown): void {
    this.webSocketClose(ws, 1006, 'error', false);
  }

  async alarm(): Promise<void> {
    if (this.getAllSessionIds().size === 0) {
      this.snapshot = null;
      this.events = [];
      this.callParticipants.clear();
      this.pendingTokenRequests.clear();
      this.httpSessions.clear();
      this.hostSessionId = null;
      await this.clearPersistedState();
    }
  }

  private findSession(sessionId: string): RoomSession | null {
    for (const [, session] of this.sessions) {
      if (session.sessionId === sessionId) {
        return session;
      }
    }
    return this.httpSessions.get(sessionId) ?? null;
  }

  private requireSession(request: Request): RoomSession | null {
    const sessionId = request.headers.get('x-collab-session-id');
    if (!sessionId) {
      return null;
    }
    return this.findSession(sessionId);
  }

  private getAllSessionIds(): Set<string> {
    const ids = new Set<string>();
    for (const [, session] of this.sessions) {
      ids.add(session.sessionId);
    }
    for (const [id] of this.httpSessions) {
      ids.add(id);
    }
    return ids;
  }

  private getHostSessionIds(): Set<string> {
    const ids = new Set<string>();
    for (const [, session] of this.sessions) {
      if (session.role === 'host') {
        ids.add(session.sessionId);
      }
    }
    for (const [, session] of this.httpSessions) {
      if (session.role === 'host') {
        ids.add(session.sessionId);
      }
    }
    return ids;
  }

  private sessionToParticipant(session: RoomSession): CollabParticipant {
    return {
      id: `${session.role}-${session.sessionId}`,
      label: session.label,
      role: session.role,
    };
  }

  private getParticipants(): CollabParticipant[] {
    const seen = new Set<string>();
    const participants: CollabParticipant[] = [];

    for (const [, session] of this.sessions) {
      if (!seen.has(session.sessionId)) {
        seen.add(session.sessionId);
        participants.push(this.sessionToParticipant(session));
      }
    }
    for (const [, session] of this.httpSessions) {
      if (!seen.has(session.sessionId)) {
        seen.add(session.sessionId);
        participants.push(this.sessionToParticipant(session));
      }
    }

    return participants;
  }

  private removeSessionPresence(sessionId: string): void {
    this.httpSessions.delete(sessionId);
    for (const [callKey, participants] of this.callParticipants) {
      participants.delete(sessionId);
      if (participants.size === 0) {
        this.callParticipants.delete(callKey);
      }
    }
    for (const [requestId, pendingSessionId] of this.pendingTokenRequests) {
      if (pendingSessionId === sessionId) {
        this.pendingTokenRequests.delete(requestId);
      }
    }
  }

  private sendToSocket(ws: WebSocket, message: BackendSocketMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // Socket may have closed between readyState check and send
    }
  }

  private broadcast(
    message: BackendSocketMessage,
    options?: {
      excludeSessionId?: string;
      onlySessionIds?: Set<string> | Iterable<string>;
    },
  ): void {
    const allowed = options?.onlySessionIds ? new Set(options.onlySessionIds) : null;

    for (const [ws, session] of this.sessions) {
      if (options?.excludeSessionId === session.sessionId) {
        continue;
      }
      if (allowed && !allowed.has(session.sessionId)) {
        continue;
      }
      this.sendToSocket(ws, message);
    }
  }
}
