import type * as vscode from 'vscode';

import type { CallScope } from './call/types.js';
import type { CollabInviteMetadata } from './collab/inviteMetadata.js';
import type { CollabRoomRole } from './collab/types.js';
import type { SpeechBridgeBootstrapState } from './speech/types.js';

export interface AgentState {
  id: number;
  runtimeId: string;
  /** Terminal reference — undefined for extension panel sessions */
  terminalRef?: vscode.Terminal;
  /** Whether this agent was detected from an external source (VS Code extension panel, etc.) */
  isExternal: boolean;
  projectDir: string;
  /** Transcript file path — undefined for non-transcript runtimes (e.g. OpenCode). */
  transcriptFile?: string;
  runtimeSession?: RuntimeSessionState;
  claudeCode?: ClaudeCodeTranscriptState;
  activeToolIds: Set<string>;
  activeToolStatuses: Map<string, string>;
  activeToolNames: Map<string, string>;
  activeSubagentToolIds: Map<string, Set<string>>; // parentToolId → active sub-tool IDs
  activeSubagentToolNames: Map<string, Map<string, string>>; // parentToolId → (subToolId → toolName)
  activeSubagentTaskLabels: Map<string, string>; // parentToolId → sub-agent label for replay
  /** Tool IDs for run_in_background Agent calls (stay alive until queue-operation) */
  backgroundAgentToolIds: Set<string>;
  status: AgentStatusValue;
  statusDetail?: string;
  isWaiting: boolean;
  permissionSent: boolean;
  /** Workspace folder name (only set for multi-root workspaces) */
  folderName?: string;
}

export interface ClaudeCodeTranscriptState {
  fileOffset: number;
  lineBuffer: string;
  hadToolsInTurn: boolean;
  /** Timestamp of last JSONL data received (ms since epoch) */
  lastDataAt: number;
  /** Total JSONL lines processed for this agent */
  linesProcessed: number;
  /** Set of record.type values we've already warned about (prevents log spam) */
  seenUnknownRecordTypes: Set<string>;
}

export type AgentStatusValue = 'active' | 'waiting' | 'error';

export interface NormalizedOfficeEvent {
  type: 'agentStatus';
  id: number;
  status: AgentStatusValue;
  detail?: string;
}

export interface AgentToolsClearEvent {
  type: 'agentToolsClear';
  id: number;
}

export interface AgentToolStartEvent {
  type: 'agentToolStart';
  id: number;
  toolId: string;
  status: string;
  toolName?: string;
  taskLabel?: string;
}

export interface AgentIdleEvent {
  type: 'agentIdle';
  id: number;
}

export interface AgentToolDoneEvent {
  type: 'agentToolDone';
  id: number;
  toolId: string;
  toolName?: string;
  taskLabel?: string;
}

export interface AgentToolPermissionEvent {
  type: 'agentToolPermission';
  id: number;
}

export interface AgentToolPermissionClearEvent {
  type: 'agentToolPermissionClear';
  id: number;
}

export interface SubagentToolStartEvent {
  type: 'subagentToolStart';
  id: number;
  parentToolId: string;
  toolId: string;
  status: string;
  toolName?: string;
  taskLabel?: string;
}

export interface SubagentToolDoneEvent {
  type: 'subagentToolDone';
  id: number;
  parentToolId: string;
  toolId: string;
  toolName?: string;
  taskLabel?: string;
}

export interface SubagentClearEvent {
  type: 'subagentClear';
  id: number;
  parentToolId: string;
  taskLabel?: string;
}

export interface SubagentToolPermissionEvent {
  type: 'subagentToolPermission';
  id: number;
  parentToolId: string;
}

export type RoomCallReadiness =
  | 'unknown'
  | 'host-ready'
  | 'host-not-configured'
  | 'guest-can-join-via-host'
  | 'waiting-for-host';

export interface LiveKitCallReadinessEvent {
  type: 'liveKitCallReadiness';
  readiness: RoomCallReadiness;
}

export type OfficeEvent =
  | NormalizedOfficeEvent
  | AgentToolsClearEvent
  | AgentToolStartEvent
  | AgentToolDoneEvent
  | AgentToolPermissionEvent
  | AgentToolPermissionClearEvent
  | SubagentToolStartEvent
  | SubagentToolDoneEvent
  | SubagentClearEvent
  | SubagentToolPermissionEvent
  | AgentIdleEvent
  | LiveKitCallReadinessEvent;

export interface RuntimeSessionState {
  id: string;
  serverUrl?: string;
}

export interface SettingsLoadedMessage {
  type: 'settingsLoaded';
  soundEnabled?: boolean;
  lastSeenVersion?: string;
  extensionVersion?: string;
  watchAllSessions?: boolean;
  alwaysShowLabels?: boolean;
  subagentDisplay?: string;
  externalAssetDirectories?: string[];
  collab?: {
    mode?: 'local' | 'internet';
    backendUrl?: string;
    setupTokenResult?: 'success' | 'error';
  };
  livekit?: {
    configured?: boolean;
    source?: 'setup-token' | 'manual';
    serverUrl?: string;
  };
  speechBridge?: SpeechBridgeBootstrapState;
  capabilities?: {
    collab?: {
      rooms?: boolean;
      chat?: boolean;
      call?: boolean;
    };
  };
}

export interface CollabRoomStateMessage {
  type: 'collabRoomState';
  roomId: string;
  role: CollabRoomRole;
  invite?: CollabInviteMetadata;
}

export interface CollabRoomSnapshotMessage {
  type: 'collabRoomSnapshot';
  roomId: string;
  participants: Array<{ id: string; label: string; role: CollabRoomRole }>;
  snapshot: Record<string, unknown>;
}

export interface CollabRoomEventMessage {
  type: 'collabRoomEvent';
  roomId: string;
  event: OfficeEvent;
}

export interface CallStateMessage {
  type: 'callState';
  joined: boolean;
  scope: CallScope;
  roomId?: string;
  muted: boolean;
  deafened: boolean;
}

export interface CallUnavailableMessage {
  type: 'callUnavailable';
  reason: string;
}

export interface PersistedAgent {
  id: number;
  runtimeId?: string;
  /** Terminal name — empty string for extension panel sessions */
  terminalName: string;
  /** Whether this agent was detected from an external source */
  isExternal?: boolean;
  /** Transcript file path — undefined for non-transcript runtimes. */
  transcriptFile?: string;
  /** @deprecated Legacy field — read during deserialization for backward compat. */
  jsonlFile?: string;
  projectDir: string;
  runtimeSession?: RuntimeSessionState;
  openCodeSessionId?: string;
  openCodeServerUrl?: string;
  /** Workspace folder name (only set for multi-root workspaces) */
  folderName?: string;
}
