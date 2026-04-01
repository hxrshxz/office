// ============================================================
// Shared Types — Office AI Agent Workspace
// All agents build against these interfaces
// ============================================================

// ── Isometric Coordinates ──────────────────────────────────

export interface IsoPoint {
  x: number;
  y: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface TileCoord {
  col: number;
  row: number;
}

// ── Agent & Character Types ────────────────────────────────

export type AgentState =
  | 'idle'
  | 'walking'
  | 'typing'
  | 'reading'
  | 'waiting'
  | 'errored'
  | 'finished';

export type AgentSource = 'opencode' | 'simulated';

export interface Agent {
  id: string;
  name: string;
  source: AgentSource;
  state: AgentState;
  parentId: string | null;
  currentTask: string | null;
  toolInUse: string | null;
  tokenUsage: TokenUsage;
  costCents: number;
  position: TileCoord;
  targetPosition: TileCoord | null;
  characterSpriteId: string;
  createdAt: number;
  lastActivityAt: number;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  contextWindow: number;
  contextUsed: number;
}

// ── Room & Furniture ───────────────────────────────────────

export type FurnitureType =
  | 'desk'
  | 'chair'
  | 'plant'
  | 'whiteboard'
  | 'screen'
  | 'bookshelf'
  | 'vending_machine'
  | 'couch'
  | 'table'
  | 'lamp'
  | 'wall'
  | 'door';

export interface FurnitureItem {
  id: string;
  type: FurnitureType;
  position: TileCoord;
  width: number;
  height: number;
  walkable: boolean;
  seatPosition?: TileCoord; // where an agent sits/stands to use this
  spriteKey: string;
  rotation: 0 | 90 | 180 | 270;
}

export interface Room {
  id: string;
  name: string;
  offsetCol: number;
  offsetRow: number;
  widthTiles: number;
  heightTiles: number;
  floorColor: string;
  wallColor: string;
  furniture: FurnitureItem[];
  walkabilityGrid: boolean[][]; // true = walkable
}

export interface OfficeLayout {
  id: string;
  name: string;
  totalCols: number;
  totalRows: number;
  rooms: Room[];
}

// ── OpenCode SSE Events ────────────────────────────────────

export type OpenCodeEventType =
  | 'session.created'
  | 'session.updated'
  | 'session.deleted'
  | 'message.created'
  | 'message.updated'
  | 'message.deleted'
  | 'part.created'
  | 'part.updated'
  | 'part.deleted';

export interface OpenCodeEvent {
  type: OpenCodeEventType;
  data: unknown;
  timestamp: number;
}

export interface OpenCodeSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface OpenCodeMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
}

export interface OpenCodePart {
  id: string;
  messageId: string;
  sessionId: string;
  type: 'text' | 'tool-invocation' | 'tool-result';
  toolName?: string;
  state?: 'pending' | 'running' | 'completed' | 'failed';
  content?: string;
}

// ── UI State ───────────────────────────────────────────────

export interface InspectorData {
  agentId: string;
  agent: Agent;
  activityLog: ActivityLogEntry[];
}

export interface ActivityLogEntry {
  id: string;
  agentId: string;
  timestamp: number;
  type: 'tool_call' | 'message' | 'state_change' | 'error';
  toolName?: string;
  description: string;
  duration?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  agentId: string;
}

export interface Notification {
  id: string;
  type: 'attention' | 'finished' | 'error';
  agentId: string;
  message: string;
  timestamp: number;
  read: boolean;
}

// ── Camera ─────────────────────────────────────────────────

export interface CameraState {
  offsetX: number;
  offsetY: number;
  zoom: number;
}

// ── Config ─────────────────────────────────────────────────

export interface AppConfig {
  openCodeUrl: string;
  apiKeys: Record<string, string>;
  soundEnabled: boolean;
  desktopNotifications: boolean;
}
