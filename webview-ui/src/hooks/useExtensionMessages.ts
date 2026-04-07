import { useEffect, useRef, useState } from 'react';

import type { CollabMessage, CollabState } from '../collab/types.js';
import { initialCollabState } from '../collab/types.js';
import { playDoneSound, setSoundEnabled } from '../notificationSound.js';
import type { OfficeState } from '../office/engine/officeState.js';
import { setFloorSprites } from '../office/floorTiles.js';
import { buildDynamicCatalog } from '../office/layout/furnitureCatalog.js';
import { migrateLayoutColors } from '../office/layout/layoutSerializer.js';
import { setCharacterTemplates } from '../office/sprites/spriteData.js';
import { extractToolName } from '../office/toolUtils.js';
import type { OfficeLayout, ToolActivity } from '../office/types.js';
import { setWallSprites } from '../office/wallTiles.js';
import { vscode } from '../vscodeApi.js';
import { upsertToolActivity } from './toolActivity.js';

export { applyChatMessage } from '../chat/chatState.js';

export interface SubagentCharacter {
  id: number;
  parentAgentId: number;
  parentToolId: string;
  label: string;
}

export interface FurnitureAsset {
  id: string;
  name: string;
  label: string;
  category: string;
  file: string;
  width: number;
  height: number;
  footprintW: number;
  footprintH: number;
  isDesk: boolean;
  canPlaceOnWalls: boolean;
  groupId?: string;
  canPlaceOnSurfaces?: boolean;
  backgroundTiles?: number;
  orientation?: string;
  state?: string;
  mirrorSide?: boolean;
  rotationScheme?: string;
  animationGroup?: string;
  frame?: number;
}

export interface WorkspaceFolder {
  name: string;
  path: string;
}

export interface ExtensionMessageState {
  agents: number[];
  selectedAgent: number | null;
  agentTools: Record<number, ToolActivity[]>;
  agentStatuses: Record<number, string>;
  subagentTools: Record<number, Record<string, ToolActivity[]>>;
  subagentCharacters: SubagentCharacter[];
  subagentMeta: SubagentCharacter[];
  layoutReady: boolean;
  layoutWasReset: boolean;
  bootstrapError: string | null;
  loadedAssets?: { catalog: FurnitureAsset[]; sprites: Record<string, string[][]> };
  workspaceFolders: WorkspaceFolder[];
  externalAssetDirectories: string[];
  lastSeenVersion: string;
  extensionVersion: string;
  watchAllSessions: boolean;
  setWatchAllSessions: (v: boolean) => void;
  alwaysShowLabels: boolean;
  subagentDisplay: string;
  voicePromptAvailable: boolean;
  collabRoomRole: 'host' | 'guest' | null;
  collabState: CollabState;
}

export interface BootstrapMessageState {
  layoutReady: boolean;
  bootstrapError: string | null;
  voicePromptAvailable?: boolean;
}

type SpeechBridgeSettings = {
  [key: string]: unknown;
  configured?: boolean;
  enabled?: boolean;
  autoConnect?: boolean;
  status?: string;
};

export interface PromptDeliveryMessage {
  type: 'sendInput';
  id: number;
  text: string;
  source: 'typed' | 'voice';
  viaCollabHost?: boolean;
}

type DeferredReplayMessage = {
  type:
    | 'agentStatus'
    | 'agentToolPermission'
    | 'agentToolPermissionClear'
    | 'agentToolStart'
    | 'subagentToolPermission'
    | 'subagentToolStart';
  [key: string]: unknown;
};

export function buildPromptDeliveryMessage(
  agentId: number,
  text: string,
  source: 'typed' | 'voice',
  collabRoomRole: 'host' | 'guest' | null,
): PromptDeliveryMessage {
  return {
    type: 'sendInput',
    id: agentId,
    text,
    source,
    ...(collabRoomRole === 'guest' ? { viaCollabHost: true } : {}),
  };
}

export function applyCollabMessage(state: CollabState, msg: CollabMessage): CollabState {
  if (msg.type === 'collabRoomState') {
    return {
      ...state,
      roomId: msg.roomId,
      role: msg.role,
      invite: msg.invite ?? null,
      participants: [],
      mirroredAgents: [],
      sharedLayout: null,
    };
  }

  if (msg.type === 'localCollabServerStatus') {
    return {
      ...state,
      localServerStatus: {
        status: msg.status,
        backendUrl: msg.backendUrl,
        ...(msg.errorMessage ? { errorMessage: msg.errorMessage } : {}),
      },
    };
  }

  if (msg.type === 'collabRoomSnapshot') {
    if (state.roomId !== null && state.roomId !== msg.roomId) {
      return state;
    }
    return {
      ...state,
      roomId: msg.roomId,
      participants: msg.participants,
      mirroredAgents: msg.snapshot.agents,
      sharedLayout: msg.snapshot.layout,
    };
  }

  if (msg.type === 'collabRoomEvent') {
    if (state.roomId !== null && state.roomId !== msg.roomId) {
      return state;
    }

    const mirroredAgents = state.mirroredAgents.map((agent) => {
      if (agent.id !== msg.event.id) {
        return agent;
      }

      if (msg.event.type === 'agentStatus') {
        return {
          ...agent,
          status: msg.event.status,
          ...(msg.event.detail === undefined ? {} : { statusDetail: msg.event.detail }),
          isWaiting: msg.event.status === 'waiting',
          permissionSent: msg.event.status === 'waiting' ? agent.permissionSent : false,
        };
      }

      if (msg.event.type === 'agentToolStart') {
        return {
          ...agent,
          activeToolIds: agent.activeToolIds.includes(msg.event.toolId)
            ? agent.activeToolIds
            : [...agent.activeToolIds, msg.event.toolId],
        };
      }

      if (msg.event.type === 'agentToolDone') {
        const toolId = msg.event.toolId;
        return {
          ...agent,
          activeToolIds: agent.activeToolIds.filter((activeToolId) => activeToolId !== toolId),
        };
      }

      if (msg.event.type === 'agentToolsClear') {
        return {
          ...agent,
          activeToolIds: [],
          activeSubagentToolIds: {},
          permissionSent: false,
        };
      }

      if (msg.event.type === 'agentToolPermission') {
        return {
          ...agent,
          permissionSent: true,
        };
      }

      if (msg.event.type === 'agentToolPermissionClear') {
        return {
          ...agent,
          permissionSent: false,
        };
      }

      if (msg.event.type === 'subagentToolStart') {
        const parentToolIds = agent.activeSubagentToolIds[msg.event.parentToolId] ?? [];
        return {
          ...agent,
          activeSubagentToolIds: {
            ...agent.activeSubagentToolIds,
            [msg.event.parentToolId]: parentToolIds.includes(msg.event.toolId)
              ? parentToolIds
              : [...parentToolIds, msg.event.toolId],
          },
        };
      }

      if (msg.event.type === 'subagentToolDone') {
        const { parentToolId, toolId } = msg.event;
        const parentToolIds = agent.activeSubagentToolIds[parentToolId] ?? [];
        return {
          ...agent,
          activeSubagentToolIds: {
            ...agent.activeSubagentToolIds,
            [parentToolId]: parentToolIds.filter((activeToolId) => activeToolId !== toolId),
          },
        };
      }

      if (msg.event.type === 'subagentClear') {
        const nextSubagentToolIds = { ...agent.activeSubagentToolIds };
        delete nextSubagentToolIds[msg.event.parentToolId];
        return {
          ...agent,
          activeSubagentToolIds: nextSubagentToolIds,
        };
      }

      return agent;
    });

    return {
      ...state,
      mirroredAgents,
    };
  }

  if (msg.type === 'collabRoomLeft') {
    return {
      ...state,
      roomId: null,
      role: null,
      invite: null,
      participants: [],
      mirroredAgents: [],
      sharedLayout: null,
    };
  }

  return state;
}

function isDeferredReplayMessage(msg: unknown): msg is DeferredReplayMessage {
  if (!msg || typeof msg !== 'object' || !('type' in msg)) {
    return false;
  }

  return (
    msg.type === 'agentStatus' ||
    msg.type === 'agentToolPermission' ||
    msg.type === 'agentToolPermissionClear' ||
    msg.type === 'agentToolStart' ||
    msg.type === 'subagentToolPermission' ||
    msg.type === 'subagentToolStart'
  );
}

export function applyBootstrapMessage(
  state: BootstrapMessageState,
  msg: { type: string; message?: unknown; speechBridge?: SpeechBridgeSettings },
): BootstrapMessageState {
  if (msg.type === 'bootstrapFailed') {
    return {
      ...state,
      bootstrapError:
        typeof msg.message === 'string' ? msg.message : 'Pixel Agents failed to load.',
    };
  }

  if (msg.type === 'layoutLoaded') {
    return {
      ...state,
      layoutReady: true,
      bootstrapError: state.layoutReady ? null : state.bootstrapError,
    };
  }

  if (msg.type === 'settingsLoaded') {
    return {
      ...state,
      voicePromptAvailable:
        msg.speechBridge?.configured === true &&
        msg.speechBridge?.enabled === true &&
        msg.speechBridge?.status !== 'error',
    };
  }

  return state;
}

function saveAgentSeats(os: OfficeState): void {
  const seats: Record<number, { palette: number; hueShift: number; seatId: string | null }> = {};
  for (const ch of os.characters.values()) {
    if (ch.isSubagent) continue;
    seats[ch.id] = { palette: ch.palette, hueShift: ch.hueShift, seatId: ch.seatId };
  }
  vscode.postMessage({ type: 'saveAgentSeats', seats });
}

export function useExtensionMessages(
  getOfficeState: () => OfficeState,
  onLayoutLoaded?: (layout: OfficeLayout) => void,
  isEditDirty?: () => boolean,
): ExtensionMessageState {
  const [agents, setAgents] = useState<number[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<number | null>(null);
  const [agentTools, setAgentTools] = useState<Record<number, ToolActivity[]>>({});
  const [agentStatuses, setAgentStatuses] = useState<Record<number, string>>({});
  const [subagentTools, setSubagentTools] = useState<
    Record<number, Record<string, ToolActivity[]>>
  >({});
  const [subagentCharacters, setSubagentCharacters] = useState<SubagentCharacter[]>([]);
  const [subagentMeta, setSubagentMeta] = useState<SubagentCharacter[]>([]);
  const [layoutReady, setLayoutReady] = useState(false);
  const [layoutWasReset, setLayoutWasReset] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [loadedAssets, setLoadedAssets] = useState<
    { catalog: FurnitureAsset[]; sprites: Record<string, string[][]> } | undefined
  >();
  const [workspaceFolders, setWorkspaceFolders] = useState<WorkspaceFolder[]>([]);
  const [externalAssetDirectories, setExternalAssetDirectories] = useState<string[]>([]);
  const [lastSeenVersion, setLastSeenVersion] = useState('');
  const [extensionVersion, setExtensionVersion] = useState('');
  const [watchAllSessions, setWatchAllSessions] = useState(false);
  const [alwaysShowLabels, setAlwaysShowLabels] = useState(false);
  const [subagentDisplay, setSubagentDisplay] = useState('info');
  const [voicePromptAvailable, setVoicePromptAvailable] = useState(false);
  const [collabRoomRole, setCollabRoomRole] = useState<'host' | 'guest' | null>(null);
  const [collabState, setCollabState] = useState(initialCollabState);
  const subagentDisplayRef = useRef(subagentDisplay);
  subagentDisplayRef.current = subagentDisplay;

  // Track whether initial layout has been loaded (ref to avoid re-render)
  const layoutReadyRef = useRef(false);
  const bootstrapErrorRef = useRef<string | null>(null);

  useEffect(() => {
    // Buffer agents from existingAgents until layout is loaded
    let pendingAgents: Array<{
      id: number;
      palette?: number;
      hueShift?: number;
      seatId?: string;
      folderName?: string;
    }> = [];
    let pendingReplayMessages: DeferredReplayMessage[] = [];

    const handler = (e: MessageEvent) => {
      const msg = e.data;
      const os = getOfficeState();

      if (!layoutReadyRef.current && isDeferredReplayMessage(msg)) {
        pendingReplayMessages.push(msg);
        return;
      }

      if (msg.type === 'layoutLoaded') {
        const bootstrapState = applyBootstrapMessage(
          {
            layoutReady: layoutReadyRef.current,
            bootstrapError: bootstrapErrorRef.current,
          },
          msg as { type: string; message?: unknown },
        );
        bootstrapErrorRef.current = bootstrapState.bootstrapError;
        setBootstrapError(bootstrapState.bootstrapError);
        // Skip external layout updates while editor has unsaved changes
        if (layoutReadyRef.current && isEditDirty?.()) {
          console.log('[Webview] Skipping external layout update — editor has unsaved changes');
          return;
        }
        const rawLayout = msg.layout as OfficeLayout | null;
        const layout = rawLayout && rawLayout.version === 1 ? migrateLayoutColors(rawLayout) : null;
        if (layout) {
          os.rebuildFromLayout(layout);
          onLayoutLoaded?.(layout);
        } else {
          // Default layout — snapshot whatever OfficeState built
          onLayoutLoaded?.(os.getLayout());
        }
        // Add buffered agents now that layout (and seats) are correct
        for (const p of pendingAgents) {
          os.addAgent(p.id, p.palette, p.hueShift, p.seatId, true, p.folderName);
        }
        pendingAgents = [];
        layoutReadyRef.current = true;
        setLayoutReady(true);
        const replayMessages = pendingReplayMessages;
        pendingReplayMessages = [];
        for (const replayMsg of replayMessages) {
          handler({ data: replayMsg } as MessageEvent);
        }
        if (msg.wasReset) {
          setLayoutWasReset(true);
        }
        if (os.characters.size > 0) {
          saveAgentSeats(os);
        }
      } else if (msg.type === 'bootstrapFailed') {
        const bootstrapState = applyBootstrapMessage(
          {
            layoutReady: layoutReadyRef.current,
            bootstrapError: bootstrapErrorRef.current,
          },
          msg as { type: string; message?: unknown },
        );
        bootstrapErrorRef.current = bootstrapState.bootstrapError;
        setBootstrapError(bootstrapState.bootstrapError);
      } else if (msg.type === 'agentCreated') {
        const id = msg.id as number;
        const folderName = msg.folderName as string | undefined;
        setAgents((prev) => (prev.includes(id) ? prev : [...prev, id]));
        setSelectedAgent(id);
        os.addAgent(id, undefined, undefined, undefined, undefined, folderName);
        saveAgentSeats(os);
      } else if (msg.type === 'agentClosed') {
        const id = msg.id as number;
        setAgents((prev) => prev.filter((a) => a !== id));
        setSelectedAgent((prev) => (prev === id ? null : prev));
        setAgentTools((prev) => {
          if (!(id in prev)) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        setAgentStatuses((prev) => {
          if (!(id in prev)) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        setSubagentTools((prev) => {
          if (!(id in prev)) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        // Remove all sub-agent characters belonging to this agent
        os.removeAllSubagents(id);
        setSubagentCharacters((prev) => prev.filter((s) => s.parentAgentId !== id));
        os.removeAgent(id);
      } else if (msg.type === 'existingAgents') {
        const incoming = msg.agents as number[];
        const meta = (msg.agentMeta || {}) as Record<
          number,
          { palette?: number; hueShift?: number; seatId?: string }
        >;
        const folderNames = (msg.folderNames || {}) as Record<number, string>;
        // Buffer agents — they'll be added in layoutLoaded after seats are built
        for (const id of incoming) {
          const m = meta[id];
          pendingAgents.push({
            id,
            palette: m?.palette,
            hueShift: m?.hueShift,
            seatId: m?.seatId,
            folderName: folderNames[id],
          });
        }
        setAgents((prev) => {
          const ids = new Set(prev);
          const merged = [...prev];
          for (const id of incoming) {
            if (!ids.has(id)) {
              merged.push(id);
            }
          }
          return merged.sort((a, b) => a - b);
        });
      } else if (msg.type === 'agentToolStart') {
        const id = msg.id as number;
        const toolId = msg.toolId as string;
        const status = msg.status as string;
        const taskLabel = msg.taskLabel as string | undefined;
        const toolNameFromEvent =
          typeof msg.toolName === 'string' && msg.toolName.length > 0
            ? (msg.toolName as string)
            : undefined;
        setAgentTools((prev) => {
          const list = prev[id] || [];
          const nextList = upsertToolActivity(list, toolId, status);
          if (nextList === list) return prev;
          return { ...prev, [id]: nextList };
        });
        const toolName = toolNameFromEvent ?? extractToolName(status);
        os.setAgentTool(id, toolName);
        os.setAgentActive(id, true);
        os.clearPermissionBubble(id);
        if ((toolNameFromEvent === 'task' || toolNameFromEvent === 'Task') && taskLabel) {
          const label = taskLabel;
          const subId = os.registerSubagent(id, toolId);
          setSubagentMeta((prev) => {
            if (prev.some((s) => s.id === subId)) return prev;
            return [...prev, { id: subId, parentAgentId: id, parentToolId: toolId, label }];
          });
          if (subagentDisplayRef.current === 'spawn') {
            os.createSubagentCharacter(subId, id);
            setSubagentCharacters((prev) => {
              if (prev.some((s) => s.id === subId)) return prev;
              return [...prev, { id: subId, parentAgentId: id, parentToolId: toolId, label }];
            });
          }
        } else if (status.startsWith('Subtask:')) {
          const label = status.slice('Subtask:'.length).trim();
          const subId = os.registerSubagent(id, toolId);
          setSubagentMeta((prev) => {
            if (prev.some((s) => s.id === subId)) return prev;
            return [...prev, { id: subId, parentAgentId: id, parentToolId: toolId, label }];
          });
          if (subagentDisplayRef.current === 'spawn') {
            os.createSubagentCharacter(subId, id);
            setSubagentCharacters((prev) => {
              if (prev.some((s) => s.id === subId)) return prev;
              return [...prev, { id: subId, parentAgentId: id, parentToolId: toolId, label }];
            });
          }
        }
      } else if (msg.type === 'agentToolDone') {
        const id = msg.id as number;
        const toolId = msg.toolId as string;
        setAgentTools((prev) => {
          const list = prev[id];
          if (!list) return prev;
          return {
            ...prev,
            [id]: list.map((t) => (t.toolId === toolId ? { ...t, done: true } : t)),
          };
        });
      } else if (msg.type === 'agentToolsClear') {
        const id = msg.id as number;
        setAgentTools((prev) => {
          const list = prev[id];
          if (!list || list.length === 0) return prev;
          return {
            ...prev,
            [id]: list.map((t) => ({ ...t, done: true })),
          };
        });
        setSubagentTools((prev) => {
          const subs = prev[id];
          if (!subs) return prev;
          const next: Record<string, ToolActivity[]> = {};
          for (const [key, list] of Object.entries(subs)) {
            next[key] = list.map((t) => ({ ...t, done: true }));
          }
          return { ...prev, [id]: next };
        });
        // Remove all sub-agent characters belonging to this agent
        os.removeAllSubagents(id);
        setSubagentCharacters((prev) => prev.filter((s) => s.parentAgentId !== id));
        os.setAgentTool(id, null);
        os.clearPermissionBubble(id);
      } else if (msg.type === 'agentIdle') {
        const id = msg.id as number;
        os.setAgentActive(id, false);
      } else if (msg.type === 'agentSelected') {
        const id = msg.id as number;
        setSelectedAgent(id);
      } else if (msg.type === 'agentStatus') {
        const id = msg.id as number;
        const status = msg.status as string;
        setAgentStatuses((prev) => {
          if (status === 'active') {
            if (!(id in prev)) return prev;
            const next = { ...prev };
            delete next[id];
            return next;
          }
          return { ...prev, [id]: status };
        });
        os.setAgentActive(id, status === 'active');
        if (status === 'waiting') {
          os.showWaitingBubble(id);
          playDoneSound();
        }
      } else if (msg.type === 'agentToolPermission') {
        const id = msg.id as number;
        setAgentTools((prev) => {
          const list = prev[id];
          if (!list) return prev;
          return {
            ...prev,
            [id]: list.map((t) => (t.done ? t : { ...t, permissionWait: true })),
          };
        });
        os.showPermissionBubble(id);
      } else if (msg.type === 'subagentToolPermission') {
        const id = msg.id as number;
        const parentToolId = msg.parentToolId as string;
        // Show permission bubble on the sub-agent character
        const subId = os.getSubagentId(id, parentToolId);
        if (subId !== null) {
          os.showPermissionBubble(subId);
        }
      } else if (msg.type === 'agentToolPermissionClear') {
        const id = msg.id as number;
        setAgentTools((prev) => {
          const list = prev[id];
          if (!list) return prev;
          const hasPermission = list.some((t) => t.permissionWait);
          if (!hasPermission) return prev;
          return {
            ...prev,
            [id]: list.map((t) => (t.permissionWait ? { ...t, permissionWait: false } : t)),
          };
        });
        os.clearPermissionBubble(id);
        // Also clear permission bubbles on all sub-agent characters of this parent
        for (const [subId, meta] of os.subagentMeta) {
          if (meta.parentAgentId === id) {
            os.clearPermissionBubble(subId);
          }
        }
      } else if (msg.type === 'subagentToolStart') {
        const id = msg.id as number;
        const parentToolId = msg.parentToolId as string;
        const toolId = msg.toolId as string;
        const status = msg.status as string;
        setSubagentTools((prev) => {
          const agentSubs = prev[id] || {};
          const list = agentSubs[parentToolId] || [];
          const nextList = upsertToolActivity(list, toolId, status);
          if (nextList === list) return prev;
          return {
            ...prev,
            [id]: { ...agentSubs, [parentToolId]: nextList },
          };
        });
        // Update sub-agent character's tool and active state
        const subId = os.getSubagentId(id, parentToolId);
        if (subId !== null) {
          const subToolName = extractToolName(status);
          os.setAgentTool(subId, subToolName);
          os.setAgentActive(subId, true);
        }
      } else if (msg.type === 'subagentToolDone') {
        const id = msg.id as number;
        const parentToolId = msg.parentToolId as string;
        const toolId = msg.toolId as string;
        setSubagentTools((prev) => {
          const agentSubs = prev[id];
          if (!agentSubs) return prev;
          const list = agentSubs[parentToolId];
          if (!list) return prev;
          return {
            ...prev,
            [id]: {
              ...agentSubs,
              [parentToolId]: list.map((t) => (t.toolId === toolId ? { ...t, done: true } : t)),
            },
          };
        });
      } else if (msg.type === 'subagentClear') {
        const id = msg.id as number;
        const parentToolId = msg.parentToolId as string;
        setSubagentTools((prev) => {
          const agentSubs = prev[id];
          if (!agentSubs || !(parentToolId in agentSubs)) return prev;
          const next = { ...agentSubs };
          delete next[parentToolId];
          if (Object.keys(next).length === 0) {
            const outer = { ...prev };
            delete outer[id];
            return outer;
          }
          return { ...prev, [id]: next };
        });
        // Remove sub-agent character
        os.removeSubagent(id, parentToolId);
        setSubagentCharacters((prev) =>
          prev.filter((s) => !(s.parentAgentId === id && s.parentToolId === parentToolId)),
        );
        setSubagentMeta((prev) =>
          prev.filter((s) => !(s.parentAgentId === id && s.parentToolId === parentToolId)),
        );
      } else if (msg.type === 'characterSpritesLoaded') {
        const characters = msg.characters as Array<{
          down: string[][][];
          up: string[][][];
          right: string[][][];
        }>;
        console.log(`[Webview] Received ${characters.length} pre-colored character sprites`);
        setCharacterTemplates(characters);
      } else if (msg.type === 'floorTilesLoaded') {
        const sprites = msg.sprites as string[][][];
        console.log(`[Webview] Received ${sprites.length} floor tile patterns`);
        setFloorSprites(sprites);
      } else if (msg.type === 'wallTilesLoaded') {
        const sets = msg.sets as string[][][][];
        console.log(`[Webview] Received ${sets.length} wall tile set(s)`);
        setWallSprites(sets);
      } else if (msg.type === 'workspaceFolders') {
        const folders = msg.folders as WorkspaceFolder[];
        setWorkspaceFolders(folders);
      } else if (msg.type === 'settingsLoaded') {
        const soundOn = msg.soundEnabled as boolean;
        setSoundEnabled(soundOn);
        setVoicePromptAvailable(
          msg.speechBridge?.configured === true &&
            msg.speechBridge?.enabled === true &&
            msg.speechBridge?.status !== 'error',
        );
        if (typeof msg.watchAllSessions === 'boolean') {
          setWatchAllSessions(msg.watchAllSessions as boolean);
        }
        if (typeof msg.alwaysShowLabels === 'boolean') {
          setAlwaysShowLabels(msg.alwaysShowLabels as boolean);
        }
        if (typeof msg.subagentDisplay === 'string') {
          setSubagentDisplay(msg.subagentDisplay as string);
        }
        if (Array.isArray(msg.externalAssetDirectories)) {
          setExternalAssetDirectories(msg.externalAssetDirectories as string[]);
        }
        if (typeof msg.lastSeenVersion === 'string') {
          setLastSeenVersion(msg.lastSeenVersion as string);
        }
        if (typeof msg.extensionVersion === 'string') {
          setExtensionVersion(msg.extensionVersion as string);
        }
        setCollabState((prev) => ({
          ...prev,
          config: msg.collab ?? prev.config,
          roomsAvailable: msg.capabilities?.collab?.rooms === true,
        }));
      } else if (msg.type === 'localCollabServerStatus') {
        setCollabState((prev) => applyCollabMessage(prev, msg as CollabMessage));
      } else if (msg.type === 'collabRoomState') {
        setCollabRoomRole(msg.role === 'host' || msg.role === 'guest' ? msg.role : null);
        setCollabState((prev) => applyCollabMessage(prev, msg as CollabMessage));
      } else if (msg.type === 'collabRoomSnapshot') {
        setCollabState((prev) => applyCollabMessage(prev, msg as CollabMessage));
      } else if (msg.type === 'collabRoomEvent') {
        setCollabState((prev) => applyCollabMessage(prev, msg as CollabMessage));
      } else if (msg.type === 'collabRoomLeft') {
        setCollabRoomRole(null);
        setCollabState((prev) => applyCollabMessage(prev, msg as CollabMessage));
      } else if (msg.type === 'externalAssetDirectoriesUpdated') {
        if (Array.isArray(msg.dirs)) {
          setExternalAssetDirectories(msg.dirs as string[]);
        }
      } else if (msg.type === 'furnitureAssetsLoaded') {
        try {
          const catalog = msg.catalog as FurnitureAsset[];
          const sprites = msg.sprites as Record<string, string[][]>;
          console.log(`📦 Webview: Loaded ${catalog.length} furniture assets`);
          // Build dynamic catalog immediately so getCatalogEntry() works when layoutLoaded arrives next
          buildDynamicCatalog({ catalog, sprites });
          setLoadedAssets({ catalog, sprites });
        } catch (err) {
          console.error(`❌ Webview: Error processing furnitureAssetsLoaded:`, err);
        }
      }
    };
    window.addEventListener('message', handler);
    vscode.postMessage({ type: 'webviewReady' });
    return () => window.removeEventListener('message', handler);
  }, [getOfficeState]);

  return {
    agents,
    selectedAgent,
    agentTools,
    agentStatuses,
    subagentTools,
    subagentCharacters,
    subagentMeta,
    layoutReady,
    layoutWasReset,
    bootstrapError,
    loadedAssets,
    workspaceFolders,
    externalAssetDirectories,
    lastSeenVersion,
    extensionVersion,
    watchAllSessions,
    setWatchAllSessions,
    alwaysShowLabels,
    subagentDisplay,
    voicePromptAvailable,
    collabRoomRole,
    collabState,
  };
}
