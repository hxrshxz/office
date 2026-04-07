import type { JoinCallOptions, SignalingEnvelope } from '../call/types.js';
import type { ChatChannel, ChatMessage } from '../chat/types.js';
import type { OfficeEvent } from '../types.js';

export type LocalCollabServerStatus = 'stopped' | 'starting' | 'running' | 'stopping' | 'error';

export interface StartLocalCollabServerMessage {
  type: 'startLocalCollabServer';
}

export interface StopLocalCollabServerMessage {
  type: 'stopLocalCollabServer';
}

export interface LocalCollabServerStatusMessage {
  type: 'localCollabServerStatus';
  status: LocalCollabServerStatus;
  backendUrl: string | null;
  errorMessage?: string;
}

export type CollabRoomRole = 'host' | 'guest';

export interface CollabRoomSession {
  roomId: string;
  role: CollabRoomRole;
  sessionId?: string;
}

export interface CollabParticipant {
  id: string;
  label: string;
  role: CollabRoomRole;
}

export interface CollabRoomState {
  session: CollabRoomSession;
  snapshot: CollabRoomSnapshot | null;
  events: OfficeEvent[];
  participants: CollabParticipant[];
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

export interface CollabRoomSnapshotMessage {
  roomId: string;
  participants: CollabParticipant[];
  snapshot: CollabRoomSnapshot;
}

export interface CollabRoomEventMessage {
  roomId: string;
  event: OfficeEvent;
}

export interface CreateRoomOptions {
  roomId?: string;
}

export type SharedPromptSource = 'typed' | 'voice' | 'remote-user';

export interface SharedPromptEnvelope {
  agentId: number;
  text: string;
  source: SharedPromptSource;
}

export interface InProcessCollaborationTransportInfo {
  kind: 'in-process';
}

export interface WebSocketCollaborationTransportInfo {
  kind: 'websocket';
  backendUrl: string;
}

export type CollaborationTransportInfo =
  | InProcessCollaborationTransportInfo
  | WebSocketCollaborationTransportInfo;

export interface CollaborationWebSocket {
  readyState: number;
  onopen: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  send(data: string): void;
  close(): void;
}

export type CollaborationWebSocketFactory = (url: string) => CollaborationWebSocket;

export interface CreateRoomClientOptions {
  backendUrl?: string;
  fetch?: typeof globalThis.fetch;
  webSocketFactory?: CollaborationWebSocketFactory | null;
}

export interface RoomClient {
  createRoom(options?: CreateRoomOptions): Promise<CollabRoomSession>;
  joinRoom(roomId: string): Promise<CollabRoomSession>;
  getTransportInfo(): CollaborationTransportInfo;
  publishSnapshot(snapshot: CollabRoomSnapshot): Promise<void>;
  publishEvent(event: OfficeEvent): Promise<void>;
  registerHostPromptHandler(
    handler: (agentId: number, text: string, source: SharedPromptSource) => Promise<void>,
  ): void;
  sendSharedPrompt(agentId: number, text: string, source: SharedPromptSource): Promise<void>;
  sendChatMessage(channel: ChatChannel, text: string): Promise<ChatMessage>;
  subscribeToChat(listener: (message: ChatMessage) => void): { dispose(): void };
  joinCall(options: JoinCallOptions): Promise<void>;
  leaveCall(options: JoinCallOptions): Promise<void>;
  sendCallSignal(signal: SignalingEnvelope): Promise<void>;
  subscribeToCallSignals(listener: (signal: SignalingEnvelope) => void): { dispose(): void };
  subscribeToRoomSnapshots(listener: (message: CollabRoomSnapshotMessage) => void): {
    dispose(): void;
  };
  subscribeToRoomEvents(listener: (message: CollabRoomEventMessage) => void): { dispose(): void };
  getRoomState(roomId: string): CollabRoomState | null;
  dispose(): void;
}
