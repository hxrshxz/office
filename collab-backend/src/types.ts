export interface Env {
  ROOMS: DurableObjectNamespace;
  JWT_SECRET: string;
  LIVEKIT_API_KEY: string;
  LIVEKIT_API_SECRET: string;
  LIVEKIT_SERVER_URL: string;
  ADMIN_SECRET: string;
  ENVIRONMENT: string;
  MAX_REQUEST_BYTES?: string;
  RATE_LIMIT_MAX_REQUESTS?: string;
  RATE_LIMIT_WINDOW_MS?: string;
}

export interface RoomSession {
  sessionId: string;
  role: 'host' | 'guest';
  label: string;
  joinedAt: number;
}

export interface CollabParticipant {
  id: string;
  label: string;
  role: 'host' | 'guest';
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

export interface SharedPromptEnvelope {
  agentId: number;
  text: string;
  source: 'typed' | 'voice' | 'remote-user';
}

export interface ChatMessage {
  type: 'chatMessage';
  channel: 'global' | 'room';
  text: string;
  authorId: string;
  authorLabel: string;
  roomId?: string;
}

export interface JoinCallOptions {
  scope: 'global' | 'room';
  roomId?: string;
}

export interface SignalingEnvelope {
  scope: 'global' | 'room';
  roomId?: string;
  [key: string]: unknown;
}

export interface LiveKitTokenRequestMessage {
  type: 'liveKitTokenRequest';
  roomId: string;
  callScope: 'room';
  participantIdentity: string;
  participantName?: string;
  requestId: string;
}

export interface LiveKitTokenSuccessResponseMessage {
  type: 'liveKitTokenResponse';
  roomId: string;
  requestId: string;
  ok: true;
  token: string;
  serverUrl: string;
  roomName: string;
  expiresAt: string;
  issuedBy: { kind: 'host-extension' | 'collab-backend' | 'hosted-service' };
}

export interface LiveKitTokenErrorResponseMessage {
  type: 'liveKitTokenResponse';
  roomId: string;
  requestId: string;
  ok: false;
  error: string;
  issuedBy?: { kind: 'host-extension' | 'collab-backend' | 'hosted-service' };
}

export type LiveKitTokenResponseMessage =
  | LiveKitTokenSuccessResponseMessage
  | LiveKitTokenErrorResponseMessage;

export interface ManagedLiveKitTokenRequest {
  roomId: string;
  callScope: 'room';
  participantIdentity: string;
  participantName?: string;
}

export interface ManagedLiveKitTokenResponse {
  token: string;
  serverUrl: string;
  roomName: string;
  expiresAt: string;
  issuedBy: { kind: 'host-extension' | 'collab-backend' | 'hosted-service' };
}

export interface OfficeEvent {
  [key: string]: unknown;
}

export interface CollabRoomSession {
  roomId: string;
  role: 'host' | 'guest';
  sessionId?: string;
}

export interface HostedCollabRoomAuth {
  roomId: string;
  expiresAt: string;
  signature: string;
}

export interface PersistedPendingTokenRequest {
  sessionId: string;
  expiresAt: number;
}

export interface PersistedRoomState {
  roomId: string;
  hostSessionId: string | null;
  httpSessions: RoomSession[];
  snapshot: CollabRoomSnapshot | null;
  pendingTokenRequests: Record<string, PersistedPendingTokenRequest>;
}
