import type { RoomCallReadiness } from '../call/useCallState.js';
import type { OfficeLayout } from '../office/types.js';

export type CollabRole = 'host' | 'guest';
export type EasyCollabPanelMode =
  | 'disconnected'
  | 'starting-local-room'
  | 'host-room'
  | 'join-ready'
  | 'guest-room';

export interface LocalCollabServerStatus {
  status: 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
  backendUrl: string | null;
  errorMessage?: string;
}

export interface CollabInviteMetadata {
  roomId: string;
  inviteCode: string;
  shareTarget: 'room';
  backendUrl?: string;
  shareText: string;
}

export interface CollabConfig {
  mode?: 'local' | 'internet';
  backendUrl?: string;
  setupTokenResult?: 'success' | 'error';
}

export interface HostedCollabRoomAuth {
  roomId: string;
  expiresAt: string;
  signature: string;
}

export interface CollabRoomJoinRequest {
  roomId: string;
  backendUrl?: string;
  roomAuth?: HostedCollabRoomAuth;
}

export interface CollabParticipant {
  id: string;
  label: string;
  role: CollabRole;
}

export interface CollabMirroredAgent {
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
  agents: CollabMirroredAgent[];
  layout: OfficeLayout | null;
}

export interface CollabState {
  roomsAvailable: boolean;
  roomId: string | null;
  role: CollabRole | null;
  participants: CollabParticipant[];
  mirroredAgents: CollabMirroredAgent[];
  sharedLayout: OfficeLayout | null;
  invite: CollabInviteMetadata | null;
  roomCallReadiness: Partial<Record<string, RoomCallReadiness>>;
  localServerStatus: LocalCollabServerStatus;
  config: CollabConfig;
}

export interface CollabRoomStateMessage {
  type: 'collabRoomState';
  roomId: string;
  role: CollabRole;
  invite?: CollabInviteMetadata;
}

export interface LocalCollabServerStatusMessage {
  type: 'localCollabServerStatus';
  status: LocalCollabServerStatus['status'];
  backendUrl: string | null;
  errorMessage?: string;
}

export interface CollabRoomSnapshotMessage {
  type: 'collabRoomSnapshot';
  roomId: string;
  participants: CollabParticipant[];
  snapshot: CollabRoomSnapshot;
}

export interface CollabRoomEventMessage {
  type: 'collabRoomEvent';
  roomId: string;
  event:
    | { type: 'agentStatus'; id: number; status: 'active' | 'waiting' | 'error'; detail?: string }
    | { type: 'agentToolsClear'; id: number }
    | {
        type: 'liveKitCallReadiness';
        readiness: RoomCallReadiness;
      }
    | {
        type: 'agentToolStart';
        id: number;
        toolId: string;
        status: string;
        toolName?: string;
        taskLabel?: string;
      }
    | { type: 'agentToolDone'; id: number; toolId: string; toolName?: string; taskLabel?: string }
    | { type: 'agentToolPermission'; id: number }
    | { type: 'agentToolPermissionClear'; id: number }
    | {
        type: 'subagentToolStart';
        id: number;
        parentToolId: string;
        toolId: string;
        status: string;
        toolName?: string;
        taskLabel?: string;
      }
    | {
        type: 'subagentToolDone';
        id: number;
        parentToolId: string;
        toolId: string;
        toolName?: string;
        taskLabel?: string;
      }
    | { type: 'subagentClear'; id: number; parentToolId: string; taskLabel?: string }
    | { type: 'subagentToolPermission'; id: number; parentToolId: string }
    | { type: 'agentIdle'; id: number };
}

export interface CollabRoomLeftMessage {
  type: 'collabRoomLeft';
}

export type CollabMessage =
  | CollabRoomLeftMessage
  | CollabRoomEventMessage
  | CollabRoomSnapshotMessage
  | CollabRoomStateMessage
  | LocalCollabServerStatusMessage;

export const initialCollabState: CollabState = {
  roomsAvailable: false,
  roomId: null,
  role: null,
  participants: [],
  mirroredAgents: [],
  sharedLayout: null,
  invite: null,
  roomCallReadiness: {},
  localServerStatus: {
    status: 'stopped',
    backendUrl: null,
  },
  config: {
    mode: 'local',
  },
};
