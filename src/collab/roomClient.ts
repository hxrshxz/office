import type { JoinCallOptions, SignalingEnvelope } from '../call/types.js';
import type { ChatChannel, ChatMessage } from '../chat/types.js';
import { readConfig } from '../configPersistence.js';
import type { OfficeEvent } from '../types.js';
import type {
  CollaborationTransportInfo,
  CollaborationWebSocket,
  CollabRoomEventMessage,
  CollabRoomJoinRequest,
  CollabRoomSession,
  CollabRoomSnapshot,
  CollabRoomSnapshotMessage,
  CollabRoomState,
  CreateRoomClientOptions,
  CreateRoomOptions,
  LiveKitTokenRequestMessage,
  LiveKitTokenResponseMessage,
  LiveKitTokenSuccessResponseMessage,
  ManagedLiveKitTokenRequest,
  ManagedLiveKitTokenResponse,
  RequestLiveKitTokenOptions,
  RoomClient,
  SharedPromptEnvelope,
  SharedPromptSource,
} from './types.js';

const GLOBAL_CALL_CHANNEL_KEY = 'global';
const ROOM_CALL_CHANNEL_PREFIX = 'room:';

const hostRooms = new Map<
  string,
  CollabRoomState & {
    hostPromptHandler?: (
      agentId: number,
      text: string,
      source: SharedPromptSource,
    ) => Promise<void>;
    liveKitTokenRequestHandler?: (
      request: LiveKitTokenRequestMessage,
    ) => Promise<LiveKitTokenResponseMessage>;
  }
>();
const roomListeners = new Map<string, Set<(message: ChatMessage) => void>>();
const roomSnapshotListeners = new Map<string, Set<(message: CollabRoomSnapshotMessage) => void>>();
const roomEventListeners = new Map<string, Set<(message: CollabRoomEventMessage) => void>>();
const globalCallListeners = new Map<string, (signal: SignalingEnvelope) => void>();
const roomCallListeners = new Map<string, Map<string, (signal: SignalingEnvelope) => void>>();

const NEW_ROOM_KEY = '__new__';

type BackendSocketMessage =
  | { type: 'chatMessage'; message: ChatMessage }
  | { type: 'callSignal'; signal: SignalingEnvelope }
  | { type: 'sharedPrompt'; prompt: SharedPromptEnvelope }
  | { type: 'liveKitTokenRequest'; request: LiveKitTokenRequestMessage }
  | { type: 'liveKitTokenResponse'; response: LiveKitTokenResponseMessage }
  | ({ type: 'roomSnapshot' } & CollabRoomSnapshotMessage)
  | ({ type: 'roomEvent' } & CollabRoomEventMessage);

function getDefaultBackendUrl(): string | undefined {
  const value = process.env.PIXEL_AGENTS_COLLAB_URL?.trim();
  if (value && value.length > 0) {
    return value;
  }
  const collabConfig = readConfig().collab;
  if (collabConfig?.mode !== 'internet') {
    return undefined;
  }
  return collabConfig.backendUrl;
}

function getDefaultFetch(): typeof globalThis.fetch | undefined {
  return typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined;
}

function getDefaultWebSocketFactory(): ((url: string) => CollaborationWebSocket) | null {
  if (typeof WebSocket !== 'function') {
    return null;
  }
  return (url) => new WebSocket(url) as unknown as CollaborationWebSocket;
}

async function postJson<TResponse>(
  fetchImpl: typeof globalThis.fetch,
  url: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<TResponse> {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`Collaboration request failed: ${response.status}`);
  }
  if (response.status === 204) {
    return undefined as TResponse;
  }
  return (await response.json()) as TResponse;
}

function normalizeBackendUrl(rawUrl: string): string {
  return rawUrl.endsWith('/') ? rawUrl.slice(0, -1) : rawUrl;
}

function toWebSocketUrl(httpOrWsUrl: string, pathName: string, sessionId?: string): string {
  const url = new URL(pathName, normalizeBackendUrl(httpOrWsUrl) + '/');
  if (url.protocol === 'http:') {
    url.protocol = 'ws:';
  } else if (url.protocol === 'https:') {
    url.protocol = 'wss:';
  }
  if (sessionId) {
    url.searchParams.set('sessionId', sessionId);
  }
  return url.toString();
}

function shouldFallbackToRelay(error: unknown): boolean {
  if (error instanceof Error && /fetch/i.test(error.name)) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /Collaboration request failed: (404|405|501|502|503)/.test(message);
}

class InProcessRoomClient implements RoomClient {
  private session: CollabRoomSession | null = null;
  private readonly participantId = crypto.randomUUID();
  private currentCallChannelKey: string | null = null;

  private requireSession(): CollabRoomSession {
    if (!this.session) {
      throw new Error('Collaboration session required');
    }
    return this.session;
  }

  private requireHostSession(): CollabRoomSession {
    const session = this.requireSession();
    if (session.role !== 'host') {
      throw new Error('Host authority required');
    }
    return session;
  }

  getTransportInfo() {
    return { kind: 'in-process' as const };
  }

  async createRoom(options?: CreateRoomOptions): Promise<CollabRoomSession> {
    this.session = {
      roomId: options?.roomId ?? 'room-host',
      role: 'host',
    };
    hostRooms.set(this.session.roomId, {
      session: this.session,
      snapshot: null,
      events: [],
      participants: [{ id: 'host-user', label: 'Host User', role: 'host' }],
    });
    return this.session;
  }

  async joinRoom(request: string | CollabRoomJoinRequest): Promise<CollabRoomSession> {
    const roomId = typeof request === 'string' ? request : request.roomId;
    this.session = {
      roomId,
      role: 'guest',
    };
    const room = hostRooms.get(roomId);
    if (room) {
      room.participants = [
        ...room.participants.filter((participant) => participant.id !== 'guest-user'),
        { id: 'guest-user', label: 'Guest User', role: 'guest' },
      ];
    }
    return this.session;
  }

  async publishSnapshot(snapshot: CollabRoomSnapshot): Promise<void> {
    const session = this.requireHostSession();
    const room = hostRooms.get(session.roomId);
    if (room) {
      room.snapshot = snapshot;
      const message: CollabRoomSnapshotMessage = {
        roomId: session.roomId,
        participants: room.participants,
        snapshot,
      };
      for (const listener of roomSnapshotListeners.get(session.roomId) ?? []) {
        listener(message);
      }
    }
  }

  async publishEvent(event: OfficeEvent): Promise<void> {
    const session = this.requireHostSession();
    const room = hostRooms.get(session.roomId);
    if (room) {
      room.events.push(event);
      const message: CollabRoomEventMessage = {
        roomId: session.roomId,
        event,
      };
      for (const listener of roomEventListeners.get(session.roomId) ?? []) {
        listener(message);
      }
    }
  }

  registerHostPromptHandler(
    handler: (agentId: number, text: string, source: SharedPromptSource) => Promise<void>,
  ): void {
    if (!this.session || this.session.role !== 'host') {
      return;
    }
    const room = hostRooms.get(this.session.roomId);
    if (room) {
      room.hostPromptHandler = handler;
    }
  }

  registerLiveKitTokenRequestHandler(
    handler: (request: LiveKitTokenRequestMessage) => Promise<LiveKitTokenResponseMessage>,
  ): void {
    if (!this.session || this.session.role !== 'host') {
      return;
    }
    const room = hostRooms.get(this.session.roomId);
    if (room) {
      room.liveKitTokenRequestHandler = handler;
    }
  }

  async sendLiveKitTokenResponse(_response: LiveKitTokenResponseMessage): Promise<void> {
    this.requireHostSession();
  }

  async requestLiveKitToken(
    request: RequestLiveKitTokenOptions,
  ): Promise<LiveKitTokenSuccessResponseMessage> {
    if (!this.session) {
      throw new Error('LiveKit token unavailable without an active collaboration session');
    }
    const room = hostRooms.get(this.session.roomId);
    if (!room?.liveKitTokenRequestHandler) {
      throw new Error('LiveKit token unavailable without a host issuer');
    }
    const response = await room.liveKitTokenRequestHandler({
      type: 'liveKitTokenRequest',
      roomId: request.roomId,
      callScope: request.callScope,
      participantIdentity: request.participantIdentity,
      participantName: request.participantName,
      requestId: crypto.randomUUID(),
    });
    if (!response.ok) {
      throw new Error(response.error);
    }
    return response;
  }

  async sendSharedPrompt(agentId: number, text: string, source: SharedPromptSource): Promise<void> {
    if (!this.session) {
      throw new Error(`Shared agent unavailable for prompt delivery: ${agentId}`);
    }
    const room = hostRooms.get(this.session.roomId);
    if (!room?.hostPromptHandler) {
      throw new Error(`Shared agent unavailable for prompt delivery: ${agentId}`);
    }
    await room.hostPromptHandler(agentId, text, source);
  }

  async sendChatMessage(channel: ChatChannel, text: string): Promise<ChatMessage> {
    if (!this.session) {
      throw new Error('Chat unavailable without an active collaboration session');
    }
    const message: ChatMessage = {
      type: 'chatMessage',
      channel,
      text,
      authorId: this.session.role === 'host' ? 'host-user' : 'guest-user',
      authorLabel: this.session.role === 'host' ? 'Host User' : 'Guest User',
      ...(channel === 'room' ? { roomId: this.session.roomId } : {}),
    };
    if (channel === 'global') {
      for (const listeners of roomListeners.values()) {
        for (const listener of listeners) {
          listener(message);
        }
      }
      return message;
    }
    const listeners = roomListeners.get(this.session.roomId);
    for (const listener of listeners ?? []) {
      listener(message);
    }
    return message;
  }

  subscribeToChat(listener: (message: ChatMessage) => void): { dispose(): void } {
    if (!this.session) {
      return { dispose() {} };
    }
    let listeners = roomListeners.get(this.session.roomId);
    if (!listeners) {
      listeners = new Set();
      roomListeners.set(this.session.roomId, listeners);
    }
    listeners.add(listener);
    return {
      dispose() {
        listeners?.delete(listener);
      },
    };
  }

  async joinCall(options: JoinCallOptions): Promise<void> {
    const session = this.requireSession();
    if (options.scope === 'room' && options.roomId !== session.roomId) {
      throw new Error('Call join must target the active room');
    }
    this.currentCallChannelKey = this.getCallChannelKey(options);
  }

  async leaveCall(options: JoinCallOptions): Promise<void> {
    const session = this.requireSession();
    if (options.scope === 'room' && options.roomId !== session.roomId) {
      throw new Error('Call leave must target the active room');
    }
    const targetKey = this.getCallChannelKey(options);
    if (this.currentCallChannelKey === targetKey) {
      this.unregisterCurrentCallListener();
      this.currentCallChannelKey = null;
    }
  }

  async sendCallSignal(signal: SignalingEnvelope): Promise<void> {
    const session = this.requireSession();
    if (signal.scope === 'room' && signal.roomId !== session.roomId) {
      throw new Error('Call signal must target the active room');
    }
    const channel = this.getCallChannel(signal);
    if (!channel) {
      return;
    }
    for (const [participantId, listener] of channel) {
      if (participantId !== this.participantId) {
        listener(signal);
      }
    }
  }

  subscribeToCallSignals(listener: (signal: SignalingEnvelope) => void): { dispose(): void } {
    if (!this.currentCallChannelKey) {
      return { dispose() {} };
    }
    const channel = this.ensureCallChannel(this.currentCallChannelKey);
    channel.set(this.participantId, listener);
    return {
      dispose: () => {
        const currentChannel = this.getCallChannelByKey(this.currentCallChannelKey);
        currentChannel?.delete(this.participantId);
        if (currentChannel && currentChannel.size === 0) {
          this.deleteCallChannel(this.currentCallChannelKey);
        }
      },
    };
  }

  subscribeToRoomSnapshots(listener: (message: CollabRoomSnapshotMessage) => void): {
    dispose(): void;
  } {
    if (!this.session) {
      return { dispose() {} };
    }
    let listeners = roomSnapshotListeners.get(this.session.roomId);
    if (!listeners) {
      listeners = new Set();
      roomSnapshotListeners.set(this.session.roomId, listeners);
    }
    listeners.add(listener);
    const room = hostRooms.get(this.session.roomId);
    if (room?.snapshot) {
      listener({
        roomId: this.session.roomId,
        participants: room.participants,
        snapshot: room.snapshot,
      });
    }
    return {
      dispose: () => {
        listeners?.delete(listener);
        if (listeners && listeners.size === 0) {
          roomSnapshotListeners.delete(this.session?.roomId ?? '');
        }
      },
    };
  }

  subscribeToRoomEvents(listener: (message: CollabRoomEventMessage) => void): { dispose(): void } {
    if (!this.session) {
      return { dispose() {} };
    }
    let listeners = roomEventListeners.get(this.session.roomId);
    if (!listeners) {
      listeners = new Set();
      roomEventListeners.set(this.session.roomId, listeners);
    }
    listeners.add(listener);
    return {
      dispose: () => {
        listeners?.delete(listener);
        if (listeners && listeners.size === 0) {
          roomEventListeners.delete(this.session?.roomId ?? '');
        }
      },
    };
  }

  getRoomState(roomId: string): CollabRoomState | null {
    return hostRooms.get(roomId) ?? null;
  }

  dispose(): void {
    this.unregisterCurrentCallListener();
    this.currentCallChannelKey = null;
    this.session = null;
  }

  private getCallChannelKey(options: JoinCallOptions): string {
    if (options.scope === 'global') {
      return GLOBAL_CALL_CHANNEL_KEY;
    }
    return `${ROOM_CALL_CHANNEL_PREFIX}${options.roomId ?? this.session?.roomId ?? ''}`;
  }

  private getCallChannel(
    signal: SignalingEnvelope,
  ): Map<string, (signal: SignalingEnvelope) => void> | null {
    return this.getCallChannelByKey(this.getCallChannelKey(signal));
  }

  private getCallChannelByKey(
    key: string | null,
  ): Map<string, (signal: SignalingEnvelope) => void> | null {
    if (!key) {
      return null;
    }
    if (key === GLOBAL_CALL_CHANNEL_KEY) {
      return globalCallListeners;
    }
    return roomCallListeners.get(key) ?? null;
  }

  private ensureCallChannel(key: string): Map<string, (signal: SignalingEnvelope) => void> {
    if (key === GLOBAL_CALL_CHANNEL_KEY) {
      return globalCallListeners;
    }
    let channel = roomCallListeners.get(key);
    if (!channel) {
      channel = new Map();
      roomCallListeners.set(key, channel);
    }
    return channel;
  }

  private deleteCallChannel(key: string | null): void {
    if (!key || key === GLOBAL_CALL_CHANNEL_KEY) {
      return;
    }
    roomCallListeners.delete(key);
  }

  private unregisterCurrentCallListener(): void {
    const channel = this.getCallChannelByKey(this.currentCallChannelKey);
    channel?.delete(this.participantId);
    if (channel && channel.size === 0) {
      this.deleteCallChannel(this.currentCallChannelKey);
    }
  }
}

class BackendRoomClient implements RoomClient {
  private session: CollabRoomSession | null = null;
  private socket: CollaborationWebSocket | null = null;
  private chatListeners = new Set<(message: ChatMessage) => void>();
  private callSignalListeners = new Set<(signal: SignalingEnvelope) => void>();
  private roomSnapshotListeners = new Set<(message: CollabRoomSnapshotMessage) => void>();
  private roomEventListeners = new Set<(message: CollabRoomEventMessage) => void>();
  private hostPromptHandler:
    | ((agentId: number, text: string, source: SharedPromptSource) => Promise<void>)
    | null = null;
  private liveKitTokenRequestHandler:
    | ((request: LiveKitTokenRequestMessage) => Promise<LiveKitTokenResponseMessage>)
    | null = null;
  private latestRoomSnapshot: CollabRoomSnapshotMessage | null = null;
  private pendingLiveKitTokenRequests = new Map<
    string,
    {
      resolve: (response: LiveKitTokenSuccessResponseMessage) => void;
      reject: (error: Error) => void;
    }
  >();

  constructor(
    private readonly backendUrl: string,
    private readonly fetchImpl: typeof globalThis.fetch,
    private readonly webSocketFactory: ((url: string) => CollaborationWebSocket) | null,
  ) {
    this.backendUrl = normalizeBackendUrl(backendUrl);
  }

  getTransportInfo(): CollaborationTransportInfo {
    return { kind: 'websocket', backendUrl: this.backendUrl };
  }

  async createRoom(options?: CreateRoomOptions): Promise<CollabRoomSession> {
    this.session = await postJson<CollabRoomSession>(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${options?.roomId ?? NEW_ROOM_KEY}`,
    );
    this.connectSocket();
    return this.session;
  }

  async joinRoom(request: string | CollabRoomJoinRequest): Promise<CollabRoomSession> {
    const joinRequest: CollabRoomJoinRequest =
      typeof request === 'string' ? { roomId: request } : request;
    this.session = await postJson<CollabRoomSession>(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${joinRequest.roomId}/join`,
      joinRequest.roomAuth ? { roomAuth: joinRequest.roomAuth } : undefined,
    );
    this.connectSocket();
    return this.session;
  }

  async publishSnapshot(snapshot: CollabRoomSnapshot): Promise<void> {
    if (!this.session) {
      return;
    }
    await postJson(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${this.session.roomId}/snapshot`,
      snapshot,
      this.getSessionHeaders(),
    );
    this.latestRoomSnapshot = {
      roomId: this.session.roomId,
      participants: this.latestRoomSnapshot?.participants ?? [],
      snapshot,
    };
    for (const listener of this.roomSnapshotListeners) {
      listener(this.latestRoomSnapshot);
    }
  }

  async publishEvent(event: OfficeEvent): Promise<void> {
    if (!this.session) {
      return;
    }
    await postJson(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${this.session.roomId}/event`,
      event,
      this.getSessionHeaders(),
    );
  }

  registerHostPromptHandler(
    handler: (agentId: number, text: string, source: SharedPromptSource) => Promise<void>,
  ): void {
    this.hostPromptHandler = handler;
  }

  registerLiveKitTokenRequestHandler(
    handler: (request: LiveKitTokenRequestMessage) => Promise<LiveKitTokenResponseMessage>,
  ): void {
    this.liveKitTokenRequestHandler = handler;
  }

  async sendLiveKitTokenResponse(response: LiveKitTokenResponseMessage): Promise<void> {
    if (!this.session) {
      return;
    }
    await postJson(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${this.session.roomId}/livekit-token-response`,
      response,
      this.getSessionHeaders(),
    );
  }

  async requestLiveKitToken(
    request: RequestLiveKitTokenOptions,
  ): Promise<LiveKitTokenSuccessResponseMessage> {
    if (!this.session) {
      throw new Error('LiveKit token unavailable without an active collaboration session');
    }

    try {
      const managedToken = await postJson<ManagedLiveKitTokenResponse>(
        this.fetchImpl,
        `${this.backendUrl}/rooms/${this.session.roomId}/livekit-token`,
        {
          roomId: request.roomId,
          callScope: request.callScope,
          participantIdentity: request.participantIdentity,
          participantName: request.participantName,
        } satisfies ManagedLiveKitTokenRequest,
        this.getSessionHeaders(),
      );
      return {
        type: 'liveKitTokenResponse',
        roomId: request.roomId,
        requestId: crypto.randomUUID(),
        ok: true,
        token: managedToken.token,
        serverUrl: managedToken.serverUrl,
        roomName: managedToken.roomName,
        expiresAt: managedToken.expiresAt,
        issuedBy: managedToken.issuedBy,
      };
    } catch (error) {
      if (!shouldFallbackToRelay(error)) {
        throw error;
      }
    }

    const requestId = crypto.randomUUID();
    const responsePromise = new Promise<LiveKitTokenSuccessResponseMessage>((resolve, reject) => {
      this.pendingLiveKitTokenRequests.set(requestId, { resolve, reject });
    });
    const session = this.session;
    if (!session) {
      this.pendingLiveKitTokenRequests.delete(requestId);
      throw new Error('LiveKit token request failed because the collaboration session disappeared');
    }

    try {
      await postJson(
        this.fetchImpl,
        `${this.backendUrl}/rooms/${session.roomId}/livekit-token-request`,
        {
          type: 'liveKitTokenRequest',
          roomId: request.roomId,
          callScope: request.callScope,
          participantIdentity: request.participantIdentity,
          participantName: request.participantName,
          requestId,
        },
        this.getSessionHeaders(),
      );
    } catch (error) {
      this.pendingLiveKitTokenRequests.delete(requestId);
      throw error;
    }

    return await responsePromise;
  }

  async sendSharedPrompt(agentId: number, text: string, source: SharedPromptSource): Promise<void> {
    if (!this.session) {
      throw new Error(`Shared agent unavailable for prompt delivery: ${agentId}`);
    }
    await postJson(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${this.session.roomId}/shared-prompt`,
      {
        agentId,
        text,
        source,
      },
      this.getSessionHeaders(),
    );
  }

  async sendChatMessage(channel: ChatChannel, text: string): Promise<ChatMessage> {
    if (!this.session) {
      throw new Error('Chat unavailable without an active collaboration session');
    }
    return await postJson<ChatMessage>(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${this.session.roomId}/chat`,
      { channel, text },
      this.getSessionHeaders(),
    );
  }

  subscribeToChat(listener: (message: ChatMessage) => void): { dispose(): void } {
    this.chatListeners.add(listener);
    return {
      dispose: () => {
        this.chatListeners.delete(listener);
      },
    };
  }

  async joinCall(options: JoinCallOptions): Promise<void> {
    if (!this.session) {
      return;
    }
    await postJson(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${this.session.roomId}/call/join`,
      options,
      this.getSessionHeaders(),
    );
  }

  async leaveCall(options: JoinCallOptions): Promise<void> {
    if (!this.session) {
      return;
    }
    await postJson(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${this.session.roomId}/call/leave`,
      options,
      this.getSessionHeaders(),
    );
  }

  async sendCallSignal(signal: SignalingEnvelope): Promise<void> {
    if (!this.session) {
      return;
    }
    await postJson(
      this.fetchImpl,
      `${this.backendUrl}/rooms/${this.session.roomId}/call/signal`,
      signal,
      this.getSessionHeaders(),
    );
  }

  subscribeToCallSignals(listener: (signal: SignalingEnvelope) => void): { dispose(): void } {
    this.callSignalListeners.add(listener);
    return {
      dispose: () => {
        this.callSignalListeners.delete(listener);
      },
    };
  }

  subscribeToRoomSnapshots(listener: (message: CollabRoomSnapshotMessage) => void): {
    dispose(): void;
  } {
    this.roomSnapshotListeners.add(listener);
    if (this.latestRoomSnapshot) {
      listener(this.latestRoomSnapshot);
    }
    return {
      dispose: () => {
        this.roomSnapshotListeners.delete(listener);
      },
    };
  }

  subscribeToRoomEvents(listener: (message: CollabRoomEventMessage) => void): { dispose(): void } {
    this.roomEventListeners.add(listener);
    return {
      dispose: () => {
        this.roomEventListeners.delete(listener);
      },
    };
  }

  getRoomState(_roomId: string): CollabRoomState | null {
    return null;
  }

  dispose(): void {
    this.rejectPendingLiveKitTokenRequests('LiveKit token request session disappeared');
    this.socket?.close();
    this.socket = null;
    this.session = null;
    this.latestRoomSnapshot = null;
  }

  private connectSocket(): void {
    if (!this.session || !this.webSocketFactory) {
      return;
    }
    this.socket?.close();
    this.socket = this.webSocketFactory(
      toWebSocketUrl(this.backendUrl, `/rooms/${this.session.roomId}/ws`, this.session.sessionId),
    );
    this.socket.onclose = () => {
      this.rejectPendingLiveKitTokenRequests('LiveKit token request session disappeared');
    };
    this.socket.onmessage = (event) => {
      let message: BackendSocketMessage | null = null;
      try {
        message = JSON.parse(event.data) as BackendSocketMessage;
      } catch {
        return;
      }
      if (message.type === 'chatMessage') {
        for (const listener of this.chatListeners) {
          listener(message.message);
        }
        return;
      }
      if (message.type === 'callSignal') {
        for (const listener of this.callSignalListeners) {
          listener(message.signal);
        }
        return;
      }
      if (message.type === 'roomSnapshot') {
        this.latestRoomSnapshot = {
          roomId: message.roomId,
          participants: message.participants,
          snapshot: message.snapshot,
        };
        for (const listener of this.roomSnapshotListeners) {
          listener(this.latestRoomSnapshot);
        }
        return;
      }
      if (message.type === 'roomEvent') {
        const roomEvent = {
          roomId: message.roomId,
          event: message.event,
        };
        for (const listener of this.roomEventListeners) {
          listener(roomEvent);
        }
        return;
      }
      if (message.type === 'liveKitTokenRequest') {
        void this.handleLiveKitTokenRequest(message.request);
        return;
      }
      if (message.type === 'liveKitTokenResponse') {
        const pending = this.pendingLiveKitTokenRequests.get(message.response.requestId);
        if (!pending) {
          return;
        }
        this.pendingLiveKitTokenRequests.delete(message.response.requestId);
        if (!message.response.ok) {
          pending.reject(new Error(message.response.error));
          return;
        }
        pending.resolve(message.response);
        return;
      }
      if (message.type === 'sharedPrompt') {
        void this.hostPromptHandler?.(
          message.prompt.agentId,
          message.prompt.text,
          message.prompt.source,
        );
      }
    };
  }

  private getSessionHeaders(): Record<string, string> | undefined {
    if (!this.session?.sessionId) {
      return undefined;
    }
    return { 'x-collab-session-id': this.session.sessionId };
  }

  private rejectPendingLiveKitTokenRequests(reason: string): void {
    for (const [requestId, pending] of this.pendingLiveKitTokenRequests) {
      this.pendingLiveKitTokenRequests.delete(requestId);
      pending.reject(new Error(reason));
    }
  }

  private async handleLiveKitTokenRequest(request: LiveKitTokenRequestMessage): Promise<void> {
    if (!this.liveKitTokenRequestHandler) {
      return;
    }
    const response = await this.liveKitTokenRequestHandler(request);
    await this.sendLiveKitTokenResponse(response);
  }
}

export function createRoomClient(options: CreateRoomClientOptions = {}): RoomClient {
  const backendUrl = options.backendUrl ?? getDefaultBackendUrl();
  const fetchImpl =
    options.fetch !== undefined
      ? options.fetch
      : options.backendUrl !== undefined
        ? undefined
        : getDefaultFetch();
  const webSocketFactory = options.webSocketFactory ?? getDefaultWebSocketFactory();

  if (backendUrl && fetchImpl) {
    return new BackendRoomClient(backendUrl, fetchImpl, webSocketFactory);
  }

  return new InProcessRoomClient();
}
