import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

import {
  buildCollabAgentSnapshots,
  getProjectDirPath,
  launchNewTerminal,
  launchRuntimeTerminal,
  persistAgents,
  removeAgent,
  restoreAgents,
  sendExistingAgents,
  sendLayout,
} from './agentManager.js';
import {
  loadCharacterSprites,
  loadDefaultLayout,
  type LoadedAssets,
  loadFloorTiles,
  loadFurnitureAssets,
  loadWallTiles,
  mergeLoadedAssets,
  sendAssetsToWebview,
  sendCharacterSpritesToWebview,
  sendFloorTilesToWebview,
  sendWallTilesToWebview,
} from './assetLoader.js';
import type { CallScope, CallState } from './call/types.js';
import type { SendChatMessage } from './chat/types.js';
import {
  type CollabRoomJoinRequest,
  type CollabRoomSession,
  type CollabRoomSnapshot,
  createRoomClient,
  type RoomClient,
  RoomStatePublisher,
} from './collab/index.js';
import { buildInviteMetadata } from './collab/inviteMetadata.js';
import { startCollabServer } from './collab/server.js';
import { DEFAULT_COLLAB_BACKEND_URL, readConfig, writeConfig } from './configPersistence.js';
import {
  GLOBAL_KEY_ALWAYS_SHOW_LABELS,
  GLOBAL_KEY_LAST_SEEN_VERSION,
  GLOBAL_KEY_SOUND_ENABLED,
  GLOBAL_KEY_SUBAGENT_DISPLAY,
  GLOBAL_KEY_WATCH_ALL_SESSIONS,
  LAYOUT_REVISION_KEY,
  MESSAGE_ASSET_BOOTSTRAP_FAILED,
  MESSAGE_EXTERNAL_ASSET_PARTIAL_WARNING_SUFFIX,
  MESSAGE_EXTERNAL_ASSET_UNREADABLE_WARNING_SUFFIX,
  MESSAGE_OPEN_AGENT,
  MESSAGE_OPEN_AGENT_LEGACY,
  OPENCODE_ACTIVITY_ATTACH_RETRY_DELAY_MS,
  WORKSPACE_KEY_AGENT_SEATS,
} from './constants.js';
import {
  dismissedJsonlFiles,
  ensureProjectScan,
  isTrackedProjectDir,
  startExternalSessionScanning,
  startStaleExternalAgentCheck,
} from './fileWatcher.js';
import type { LayoutWatcher } from './layoutPersistence.js';
import { readLayoutFromFile, watchLayoutFile, writeLayoutToFile } from './layoutPersistence.js';
import {
  createLaunchSession,
  disposeLaunchSession,
  startCallServer,
  stopCallServer,
} from './livekit/callServer.js';
import { parseSetupToken } from './livekit/setupToken.js';
import { generateToken, getLiveKitConfig } from './livekit/tokenService.js';
import type {
  CallServerInfo,
  LiveKitLaunchStatusUpdate,
  LiveKitTokenResponse,
} from './livekit/types.js';
import type { OpenCodeOfficeEvent } from './openCodeActivitySource.js';
import { OpenCodeActivitySource } from './openCodeActivitySource.js';
import { deliverPromptToAgent } from './promptDelivery.js';
import { getOpenCodeLaunchFailureMessage } from './runtimeAdapter.js';
import { getSpeechBridgeConfigState, HandyBridgeRuntime } from './speech/index.js';
import type { AgentState, OpenCodeActivityTransport, SettingsLoadedMessage } from './types.js';

function normalizeConfiguredString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

export class PixelAgentsViewProvider implements vscode.WebviewViewProvider {
  nextAgentId = { current: 1 };
  nextTerminalIndex = { current: 1 };
  agents = new Map<number, AgentState>();
  webviewView: vscode.WebviewView | undefined;

  // Per-agent timers
  fileWatchers = new Map<number, fs.FSWatcher>();
  pollingTimers = new Map<number, ReturnType<typeof setInterval>>();
  waitingTimers = new Map<number, ReturnType<typeof setTimeout>>();
  jsonlPollTimers = new Map<number, ReturnType<typeof setInterval>>();
  permissionTimers = new Map<number, ReturnType<typeof setTimeout>>();

  // /clear detection: project-level scan for new JSONL files
  activeAgentId = { current: null as number | null };
  knownJsonlFiles = new Set<string>();
  projectScanTimer = { current: null as ReturnType<typeof setInterval> | null };

  // External session detection (VS Code extension panel, etc.)
  externalScanTimer: ReturnType<typeof setInterval> | null = null;
  staleCheckTimer: ReturnType<typeof setInterval> | null = null;

  // Global session scanning (opt-in "Watch All Sessions" toggle)
  watchAllSessions = { current: false };
  globalDismissedFiles = new Set<string>();

  // Bundled default layout (loaded from assets/default-layout.json)
  defaultLayout: Record<string, unknown> | null = null;

  // Root path of bundled assets (set once on first load)
  private assetsRoot: string | null = null;

  // Cross-window layout sync
  layoutWatcher: LayoutWatcher | null = null;

  // Backend-only scaffold for OpenCode activity transport.
  openCodeActivitySources = new Map<number, OpenCodeActivitySource>();
  openCodeActivityRetryTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private roomClient: RoomClient = createRoomClient();
  private roomStatePublisher = new RoomStatePublisher(this.roomClient, () =>
    this.buildCollabRoomSnapshot(),
  );
  private collabRoomSession: CollabRoomSession | null = null;
  private localCollabServer: {
    host: string;
    port: number;
    stop: () => Promise<void>;
  } | null = null;
  private localCollabServerStartPromise: Promise<void> | null = null;
  private localCollabServerState: {
    status: 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
    backendUrl: string | null;
    errorMessage?: string;
  } = {
    status: 'stopped',
    backendUrl: null,
  };
  private callState: CallState = {
    joined: false,
    scope: 'global',
    muted: false,
    deafened: false,
  };
  private chatSubscription: { dispose(): void } | null = null;
  private callSignalSubscription: { dispose(): void } | null = null;
  private roomSnapshotSubscription: { dispose(): void } | null = null;
  private roomEventSubscription: { dispose(): void } | null = null;
  private speechBridgeRuntime: HandyBridgeRuntime | null = null;
  private liveKitConfigSource: 'setup-token' | 'manual' | null = null;

  constructor(private readonly context: vscode.ExtensionContext) {}

  private get extensionUri(): vscode.Uri {
    return this.context.extensionUri;
  }

  private get webview(): vscode.Webview | undefined {
    return this.webviewView?.webview;
  }

  private get roomAwareWebview(): vscode.Webview | undefined {
    const webview = this.webview;
    if (!webview) {
      return undefined;
    }
    return {
      ...webview,
      postMessage: async (message: Record<string, unknown>) => {
        if (this.isOfficeEventMessage(message)) {
          await this.emitTranscriptOfficeEvent(message as unknown as OpenCodeOfficeEvent);
        }
        if (
          (message.type === 'agentCreated' || message.type === 'agentClosed') &&
          typeof message.id === 'number'
        ) {
          await this.publishCollabSnapshot();
        }
        return webview.postMessage(message);
      },
    } as vscode.Webview;
  }

  private isOfficeEventMessage(message: Record<string, unknown>): boolean {
    if (typeof message.type !== 'string' || typeof message.id !== 'number') {
      return false;
    }
    return new Set([
      'agentStatus',
      'agentToolsClear',
      'agentToolStart',
      'agentToolDone',
      'agentToolPermission',
      'agentToolPermissionClear',
      'subagentToolStart',
      'subagentToolDone',
      'subagentClear',
      'subagentToolPermission',
      'agentIdle',
    ]).has(message.type);
  }

  private buildCollabRoomSnapshot(): CollabRoomSnapshot {
    return {
      agents: buildCollabAgentSnapshots(this.agents),
      layout: readLayoutFromFile(),
    };
  }

  private async publishCollabSnapshot(): Promise<void> {
    if (this.collabRoomSession?.role !== 'host') {
      return;
    }
    await this.roomStatePublisher.publishSnapshot();
  }

  private getConfiguredCollabMode(): 'local' | 'internet' {
    return readConfig().collab?.mode === 'internet' ? 'internet' : 'local';
  }

  private getConfiguredCollabBackendUrl(): string | undefined {
    const backendUrl = readConfig().collab?.backendUrl?.trim();
    return backendUrl && backendUrl.length > 0 ? backendUrl : undefined;
  }

  private getEffectiveCollabBackendUrl(): string | undefined {
    if (this.getConfiguredCollabMode() === 'internet') {
      return this.getConfiguredCollabBackendUrl() ?? DEFAULT_COLLAB_BACKEND_URL;
    }
    return this.localCollabServerState.status === 'running'
      ? (this.localCollabServerState.backendUrl ?? undefined)
      : undefined;
  }

  private async recreateRoomClient(): Promise<void> {
    const activeSession = this.collabRoomSession;
    this.roomSnapshotSubscription?.dispose();
    this.roomSnapshotSubscription = null;
    this.roomEventSubscription?.dispose();
    this.roomEventSubscription = null;
    this.chatSubscription?.dispose();
    this.chatSubscription = null;
    this.callSignalSubscription?.dispose();
    this.callSignalSubscription = null;
    this.roomClient.dispose();
    this.roomClient = createRoomClient({ backendUrl: this.getEffectiveCollabBackendUrl() });
    this.roomStatePublisher = new RoomStatePublisher(this.roomClient, () =>
      this.buildCollabRoomSnapshot(),
    );
    if (!activeSession) {
      return;
    }
    await this.clearCollabRoomState();
    try {
      this.collabRoomSession =
        activeSession.role === 'host'
          ? await this.roomClient.createRoom({ roomId: activeSession.roomId })
          : await this.roomClient.joinRoom(activeSession.roomId);
      if (this.collabRoomSession.role === 'host') {
        this.registerHostCollabHandlers();
      }
      this.subscribeToRoomChat();
      this.subscribeToRoomState();
      this.postCollabRoomState();
      if (this.collabRoomSession.role === 'host') {
        await this.publishCollabSnapshot();
        await this.publishRoomCallReadiness();
      } else {
        this.postLiveKitCallReadiness('waiting-for-host', this.collabRoomSession.roomId);
      }
    } catch {
      await this.clearCollabRoomState();
    }
  }

  private postLocalCollabServerStatus(): void {
    this.webview?.postMessage({
      type: 'localCollabServerStatus',
      status: this.localCollabServerState.status,
      backendUrl: this.localCollabServerState.backendUrl,
      ...(this.localCollabServerState.errorMessage
        ? { errorMessage: this.localCollabServerState.errorMessage }
        : {}),
    });
  }

  private buildSanitizedLiveKitSettings(): SettingsLoadedMessage['livekit'] {
    const config = readConfig().livekit;
    if (!config?.serverUrl) {
      return { configured: false };
    }
    if (config.source !== 'setup-token' && (!config.apiKey || !config.apiSecret)) {
      return { configured: false };
    }
    return {
      configured: true,
      source: config.source ?? this.liveKitConfigSource ?? 'manual',
      serverUrl: config.serverUrl,
    };
  }

  private async clearCollabRoomState(): Promise<void> {
    this.collabRoomSession = null;
    this.webview?.postMessage({ type: 'collabRoomLeft' });
  }

  private async startLocalCollabServer(): Promise<void> {
    if (this.localCollabServerStartPromise) {
      await this.localCollabServerStartPromise;
      return;
    }
    if (this.localCollabServer) {
      this.localCollabServerState = {
        status: 'running',
        backendUrl: this.localCollabServerState.backendUrl,
      };
      await this.recreateRoomClient();
      this.postLocalCollabServerStatus();
      return;
    }
    this.localCollabServerStartPromise = (async () => {
      this.localCollabServerState = {
        status: 'starting',
        backendUrl: null,
      };
      this.postLocalCollabServerStatus();
      try {
        this.localCollabServer = await startCollabServer({ host: '127.0.0.1', port: 8787 });
        this.localCollabServerState = {
          status: 'running',
          backendUrl: `http://${this.localCollabServer.host}:${this.localCollabServer.port}`,
        };
        await this.recreateRoomClient();
      } catch (error) {
        this.localCollabServer = null;
        this.localCollabServerState = {
          status: 'error',
          backendUrl: null,
          errorMessage:
            error instanceof Error ? error.message : 'Failed to start collaboration server.',
        };
      } finally {
        this.postLocalCollabServerStatus();
        this.localCollabServerStartPromise = null;
      }
    })();
    await this.localCollabServerStartPromise;
  }

  private async stopLocalCollabServer(): Promise<void> {
    if (!this.localCollabServer) {
      this.localCollabServerState = {
        status: 'stopped',
        backendUrl: null,
      };
      await this.recreateRoomClient();
      this.postLocalCollabServerStatus();
      return;
    }
    this.localCollabServerState = {
      status: 'stopping',
      backendUrl: this.localCollabServerState.backendUrl,
    };
    this.postLocalCollabServerStatus();
    await this.localCollabServer.stop();
    this.localCollabServer = null;
    this.localCollabServerState = {
      status: 'stopped',
      backendUrl: null,
    };
    await this.recreateRoomClient();
    this.postLocalCollabServerStatus();
  }

  private postCollabRoomState(): void {
    if (!this.collabRoomSession) {
      return;
    }
    this.webview?.postMessage({
      type: 'collabRoomState',
      roomId: this.collabRoomSession.roomId,
      role: this.collabRoomSession.role,
      invite: buildInviteMetadata({
        roomId: this.collabRoomSession.roomId,
        mode: this.getConfiguredCollabMode(),
        backendUrl: this.getEffectiveCollabBackendUrl(),
      }),
    });
  }

  private subscribeToRoomState(): void {
    this.roomSnapshotSubscription?.dispose();
    this.roomSnapshotSubscription = this.roomClient.subscribeToRoomSnapshots((message) => {
      void this.webview?.postMessage({
        type: 'collabRoomSnapshot',
        roomId: message.roomId,
        participants: message.participants,
        snapshot: message.snapshot,
      });
    });
    this.roomEventSubscription?.dispose();
    this.roomEventSubscription = this.roomClient.subscribeToRoomEvents((message) => {
      if (message.event.type === 'liveKitCallReadiness') {
        const readiness =
          message.event.readiness === 'host-ready' ? 'guest-can-join-via-host' : 'waiting-for-host';
        void this.webview?.postMessage({
          type: 'liveKitCallStatus',
          status: 'ready',
          readiness,
          roomName: message.roomId,
        });
      }
      void this.webview?.postMessage({
        type: 'collabRoomEvent',
        roomId: message.roomId,
        event: message.event,
      });
    });
  }

  private async createCollabRoom(): Promise<void> {
    this.collabRoomSession = await this.roomClient.createRoom();
    this.registerHostCollabHandlers();
    this.subscribeToRoomChat();
    this.subscribeToRoomState();
    this.postCollabRoomState();
    await this.publishCollabSnapshot();
    await this.publishRoomCallReadiness();
  }

  private async joinCollabRoom(request: string | CollabRoomJoinRequest): Promise<void> {
    const roomId = typeof request === 'string' ? request : request.roomId;
    this.collabRoomSession = await this.roomClient.joinRoom(request);
    this.subscribeToRoomChat();
    this.subscribeToRoomState();
    this.postCollabRoomState();
    this.postLiveKitCallReadiness('waiting-for-host', roomId);
  }

  private registerHostCollabHandlers(): void {
    this.roomClient.registerHostPromptHandler((agentId, text, source) =>
      this.deliverPrompt(agentId, text, source),
    );
    this.roomClient.registerLiveKitTokenRequestHandler(async (request) => {
      try {
        const token = await generateToken({
          roomName: request.roomId,
          participantIdentity: request.participantIdentity,
          participantName: request.participantName,
        });
        return {
          type: 'liveKitTokenResponse',
          roomId: request.roomId,
          requestId: request.requestId,
          ok: true,
          token: token.token,
          serverUrl: token.serverUrl,
          roomName: token.roomName,
          expiresAt: token.expiresAt,
          issuedBy: token.issuedBy,
        };
      } catch (error) {
        return {
          type: 'liveKitTokenResponse',
          roomId: request.roomId,
          requestId: request.requestId,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    });
  }

  private async publishRoomCallReadiness(): Promise<void> {
    if (!this.collabRoomSession || this.collabRoomSession.role !== 'host') {
      return;
    }
    const readiness = getLiveKitConfig() ? 'host-ready' : 'host-not-configured';
    this.postLiveKitCallReadiness(readiness, this.collabRoomSession.roomId);
    await this.roomStatePublisher.publishEvent({
      type: 'liveKitCallReadiness',
      readiness,
    });
  }

  private postLiveKitCallReadiness(
    readiness:
      | 'host-ready'
      | 'host-not-configured'
      | 'guest-can-join-via-host'
      | 'waiting-for-host',
    roomName: string,
  ): void {
    this.webview?.postMessage({
      type: 'liveKitCallStatus',
      status: 'ready',
      readiness,
      roomName,
    });
  }

  private subscribeToRoomChat(): void {
    this.chatSubscription?.dispose();
    this.chatSubscription = this.roomClient.subscribeToChat((message) => {
      void this.webview?.postMessage(message);
    });
  }

  private subscribeToCallSignals(): void {
    this.callSignalSubscription?.dispose();
    this.callSignalSubscription = this.roomClient.subscribeToCallSignals((signal) => {
      void this.webview?.postMessage({
        type: 'callSignal',
        scope: signal.scope,
        roomId: signal.roomId,
        payload: signal.payload,
      });
    });
  }

  private async sendChatMessage(message: SendChatMessage): Promise<void> {
    const text = message.text.trim();
    if (!text) {
      return;
    }
    await this.roomClient.sendChatMessage(message.channel, text);
  }

  private async emitTranscriptOfficeEvent(event: OpenCodeOfficeEvent): Promise<void> {
    if (this.collabRoomSession?.role !== 'host') {
      return;
    }
    await this.roomStatePublisher.publishEvent(event);
  }

  private postCallState(): void {
    this.webview?.postMessage({
      type: 'callState',
      joined: this.callState.joined,
      scope: this.callState.scope,
      roomId: this.callState.roomId,
      muted: this.callState.muted,
      deafened: this.callState.deafened,
    });
  }

  private async joinCall(scope: CallScope): Promise<void> {
    const roomId = scope === 'room' ? this.collabRoomSession?.roomId : undefined;
    await this.roomClient.joinCall({ scope, roomId });
    this.subscribeToCallSignals();
    this.callState = {
      ...this.callState,
      joined: true,
      scope,
      roomId,
    };
    this.postCallState();
  }

  private async leaveCall(): Promise<void> {
    await this.roomClient.leaveCall({
      scope: this.callState.scope,
      roomId: this.callState.scope === 'room' ? this.callState.roomId : undefined,
    });
    this.callSignalSubscription?.dispose();
    this.callSignalSubscription = null;
    this.callState = {
      ...this.callState,
      joined: false,
    };
    this.postCallState();
  }

  private async sendCallSignal(scope: CallScope, payload: Record<string, unknown>): Promise<void> {
    if (!this.callState.joined) {
      return;
    }
    await this.roomClient.sendCallSignal({
      scope,
      roomId: scope === 'room' ? this.collabRoomSession?.roomId : undefined,
      payload,
    });
  }

  private persistAgents = (): void => {
    persistAgents(this.agents, this.context);
  };

  private hasTranscriptBackedAgents(): boolean {
    for (const agent of this.agents.values()) {
      if (agent.jsonlFile) {
        return true;
      }
    }
    return false;
  }

  private getOpenSessionsFolderPath(): string {
    if (this.hasTranscriptBackedAgents()) {
      return getProjectDirPath();
    }
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
  }

  private getOpenCodeActivityTransport(): OpenCodeActivityTransport | null {
    return {
      async subscribe(serverUrl, sessionId, projectDir, onEvent, onError, onComplete) {
        const controller = new AbortController();
        try {
          const response = await fetch(`${serverUrl}/event`, {
            signal: controller.signal,
          });
          if (!response.ok || !response.body) {
            controller.abort();
            return null;
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let failed = false;

          const consumeBufferedEvents = (): void => {
            let boundaryMatch = buffer.match(/\r?\n\r?\n/);
            while (boundaryMatch && boundaryMatch.index !== undefined) {
              const boundaryStart = boundaryMatch.index;
              const boundaryLength = boundaryMatch[0].length;
              const rawEvent = buffer.slice(0, boundaryStart);
              buffer = buffer.slice(boundaryStart + boundaryLength);
              for (const line of rawEvent.split(/\r?\n/)) {
                if (!line.startsWith('data:')) {
                  continue;
                }
                const payload = line.slice(5).trim();
                if (!payload) {
                  continue;
                }
                try {
                  onEvent(JSON.parse(payload));
                } catch {
                  // Ignore malformed events for the coarse milestone.
                }
              }
              boundaryMatch = buffer.match(/\r?\n\r?\n/);
            }
          };

          void (async () => {
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) {
                  break;
                }

                buffer += decoder.decode(value, { stream: true });
                consumeBufferedEvents();
              }
              buffer += decoder.decode();
              consumeBufferedEvents();
            } catch {
              // Dispose-driven aborts and transport failures should not break the extension host.
              if (!controller.signal.aborted) {
                failed = true;
                console.log(`[OpenCode SSE] connection error`);
                onError?.(new Error('OpenCode activity stream disconnected'));
              }
            } finally {
              reader.releaseLock();
              if (!controller.signal.aborted && !failed) {
                onComplete?.();
              }
            }
          })();

          return {
            dispose() {
              controller.abort();
            },
          };
        } catch {
          controller.abort();
          return null;
        }
      },
    };
  }

  private handleNormalizedOfficeEvent(event: OpenCodeOfficeEvent): void {
    if (event.type === 'liveKitCallReadiness') {
      return;
    }
    const agent = this.agents.get(event.id);
    if (agent) {
      if (event.type === 'agentToolsClear') {
        agent.activeToolIds.clear();
        agent.activeToolStatuses.clear();
        agent.activeToolNames.clear();
        agent.activeSubagentToolIds.clear();
        agent.activeSubagentToolNames.clear();
        agent.activeSubagentTaskLabels.clear();
      } else if (event.type === 'agentToolStart') {
        agent.activeToolIds.add(event.toolId);
        agent.activeToolStatuses.set(event.toolId, event.status);
        if (event.toolName) {
          agent.activeToolNames.set(event.toolId, event.toolName);
        }
      } else if (event.type === 'agentToolDone') {
        agent.activeToolIds.delete(event.toolId);
        agent.activeToolStatuses.delete(event.toolId);
        agent.activeToolNames.delete(event.toolId);
      } else if (event.type === 'subagentToolStart') {
        let subagentToolIds = agent.activeSubagentToolIds.get(event.parentToolId);
        if (!subagentToolIds) {
          subagentToolIds = new Set();
          agent.activeSubagentToolIds.set(event.parentToolId, subagentToolIds);
        }
        subagentToolIds.add(event.toolId);

        let subagentToolNames = agent.activeSubagentToolNames.get(event.parentToolId);
        if (!subagentToolNames) {
          subagentToolNames = new Map();
          agent.activeSubagentToolNames.set(event.parentToolId, subagentToolNames);
        }
        subagentToolNames.set(event.toolId, event.toolName ?? event.status);
        if (event.taskLabel) {
          agent.activeSubagentTaskLabels.set(event.parentToolId, event.taskLabel);
        }
      } else if (event.type === 'subagentToolDone') {
        const subagentToolIds = agent.activeSubagentToolIds.get(event.parentToolId);
        subagentToolIds?.delete(event.toolId);
        const subagentToolNames = agent.activeSubagentToolNames.get(event.parentToolId);
        subagentToolNames?.delete(event.toolId);
      } else if (event.type === 'subagentClear') {
        agent.activeSubagentToolIds.delete(event.parentToolId);
        agent.activeSubagentToolNames.delete(event.parentToolId);
        agent.activeSubagentTaskLabels.delete(event.parentToolId);
      } else if (event.type === 'agentToolPermission') {
        agent.permissionSent = true;
      } else if (event.type === 'agentToolPermissionClear') {
        agent.permissionSent = false;
      } else if (event.type === 'agentStatus') {
        agent.status = event.status;
        agent.statusDetail = event.detail;
        agent.isWaiting = event.status === 'waiting';
        if (event.status !== 'waiting') {
          agent.permissionSent = false;
        }
      }
    }
    this.webview?.postMessage(event);
    if (this.collabRoomSession?.role === 'host') {
      void this.roomStatePublisher.publishEvent(event);
    }
  }

  private async deliverPrompt(
    agentId: number,
    text: string,
    source: 'typed' | 'voice' | 'remote-user',
    sharedPromptSender?: (
      agentId: number,
      text: string,
      source: 'typed' | 'voice' | 'remote-user',
    ) => Promise<void>,
  ): Promise<void> {
    const agent = this.agents.get(agentId);
    if (!text) {
      return;
    }

    try {
      if (sharedPromptSender) {
        await sharedPromptSender(agentId, text, source);
        return;
      }
      if (!agent) {
        return;
      }
      await deliverPromptToAgent(agent, text, source);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      if (agent) {
        agent.status = 'error';
        agent.statusDetail = detail;
        agent.isWaiting = false;
        agent.permissionSent = false;
      }
      this.webview?.postMessage({ type: 'agentStatus', id: agentId, status: 'error', detail });
    }
  }

  private postSpeechBridgeError(stage: 'transcribe', error: unknown): void {
    this.webview?.postMessage({
      type: 'speechBridgeError',
      stage,
      message: error instanceof Error ? error.message : String(error),
    });
  }

  private resetSpeechBridgeRuntime(): HandyBridgeRuntime {
    this.speechBridgeRuntime?.dispose();
    const runtime = new HandyBridgeRuntime(getSpeechBridgeConfigState(readConfig()));
    this.speechBridgeRuntime = runtime;
    return runtime;
  }

  private getSpeechBridgeRuntime(): HandyBridgeRuntime {
    return this.speechBridgeRuntime ?? this.resetSpeechBridgeRuntime();
  }

  private async requestSpeechTranscription(): Promise<void> {
    try {
      const client = await this.getSpeechBridgeRuntime().ensureReady();
      const transcript = await client.transcribeOnce();
      this.webview?.postMessage({
        type: 'speechBridgeTranscript',
        transcript,
      });
    } catch (error) {
      this.postSpeechBridgeError('transcribe', error);
    }
  }

  private async attachOpenCodeActivitySource(agent: AgentState): Promise<void> {
    this.clearOpenCodeActivityAttachRetry(agent.id);
    if (this.agents.get(agent.id) !== agent) {
      return;
    }
    if (agent.runtimeId !== 'opencode' || !agent.openCodeSessionId || !agent.openCodeServerUrl) {
      return;
    }
    if (this.openCodeActivitySources.has(agent.id)) {
      return;
    }

    const transport = this.getOpenCodeActivityTransport();
    if (!transport) {
      return;
    }

    const source = new OpenCodeActivitySource({
      agentId: agent.id,
      sessionId: agent.openCodeSessionId,
      serverUrl: agent.openCodeServerUrl,
      projectDir: agent.projectDir,
      transport,
      onEvent: (event) => {
        this.handleNormalizedOfficeEvent(event);
      },
      onTerminalFailure: () => {
        if (this.openCodeActivitySources.get(agent.id) === source) {
          this.openCodeActivitySources.delete(agent.id);
        }
        if (agent.terminalRef) {
          this.scheduleOpenCodeActivityAttachRetry(agent);
        }
      },
    });

    this.openCodeActivitySources.set(agent.id, source);

    const connected = await source.connect();
    if (connected) {
      return;
    }
  }

  private async attachOpenCodeActivitySources(): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const [, agent] of this.agents) {
      tasks.push(this.attachOpenCodeActivitySource(agent));
    }
    await Promise.all(tasks);
  }

  private scheduleOpenCodeActivityAttachRetry(agent: AgentState): void {
    this.clearOpenCodeActivityAttachRetry(agent.id);
    const timer = setTimeout(() => {
      this.openCodeActivityRetryTimers.delete(agent.id);
      if (this.agents.get(agent.id) !== agent) {
        return;
      }
      void this.attachOpenCodeActivitySource(agent);
    }, OPENCODE_ACTIVITY_ATTACH_RETRY_DELAY_MS);
    this.openCodeActivityRetryTimers.set(agent.id, timer);
  }

  private clearOpenCodeActivityAttachRetry(agentId: number): void {
    const timer = this.openCodeActivityRetryTimers.get(agentId);
    if (!timer) {
      return;
    }
    clearTimeout(timer);
    this.openCodeActivityRetryTimers.delete(agentId);
  }

  private disposeOpenCodeActivitySource(agentId: number): void {
    this.clearOpenCodeActivityAttachRetry(agentId);
    const source = this.openCodeActivitySources.get(agentId);
    if (!source) {
      return;
    }
    source.dispose();
    this.openCodeActivitySources.delete(agentId);
  }

  private async createRuntimeBackedAgent(
    runtimeId: 'opencode',
    folderPath?: string,
    bypassPermissions?: boolean,
  ): Promise<void> {
    const createdAgentId = this.nextAgentId.current;
    await launchRuntimeTerminal(
      runtimeId,
      this.nextAgentId,
      this.nextTerminalIndex,
      this.agents,
      this.activeAgentId,
      this.knownJsonlFiles,
      this.fileWatchers,
      this.pollingTimers,
      this.waitingTimers,
      this.permissionTimers,
      this.jsonlPollTimers,
      this.projectScanTimer,
      this.roomAwareWebview,
      this.persistAgents,
      folderPath,
      bypassPermissions,
      async (createdAgent) => {
        await this.attachOpenCodeActivitySource(createdAgent);
      },
    );

    const createdAgent = this.agents.get(createdAgentId);
    if (!createdAgent) {
      return;
    }
    await this.publishCollabSnapshot();
  }

  async createOpenCodeAgent(folderPath?: string, bypassPermissions = false): Promise<void> {
    await this.createRuntimeBackedAgent('opencode', folderPath, bypassPermissions);
  }

  async createOpenCodeAgentForCommand(
    folderPath?: string,
    bypassPermissions = false,
  ): Promise<void> {
    try {
      await this.createOpenCodeAgent(folderPath, bypassPermissions);
    } catch (error) {
      this.showOpenCodeLaunchFailure(error);
      console.error('[Pixel Agents] OpenCode launch failed:', error);
    }
  }

  private showOpenCodeLaunchFailure(error: unknown): void {
    const failure = getOpenCodeLaunchFailureMessage(error);
    if (failure.severity === 'error') {
      void vscode.window.showErrorMessage(failure.message);
      return;
    }
    void vscode.window.showWarningMessage(failure.message);
  }

  private showAssetBootstrapFailure(error: unknown): void {
    console.error('[Extension] ❌ Error loading assets:', error);
    this.webview?.postMessage({
      type: 'bootstrapFailed',
      message: MESSAGE_ASSET_BOOTSTRAP_FAILED,
    });
    void vscode.window.showErrorMessage(MESSAGE_ASSET_BOOTSTRAP_FAILED);
  }

  private requireBundledBootstrapAsset<T>(
    asset: T | null,
    usingBundledAssets: boolean,
    assetName: string,
  ): T | null {
    if (usingBundledAssets && asset === null) {
      throw new Error(`Missing bundled bootstrap asset: ${assetName}`);
    }
    return asset;
  }

  private showExternalAssetDirectoryWarning(dir: string, partial: boolean): void {
    const suffix = partial
      ? MESSAGE_EXTERNAL_ASSET_PARTIAL_WARNING_SUFFIX
      : MESSAGE_EXTERNAL_ASSET_UNREADABLE_WARNING_SUFFIX;
    void vscode.window.showWarningMessage(
      `Pixel Agents: Some assets in external directory \`${dir}${suffix}`,
    );
  }

  private maybeWarnAboutExternalAssetIssues(dir: string, assets: LoadedAssets | null): void {
    if (!assets) {
      this.showExternalAssetDirectoryWarning(dir, false);
      return;
    }
    if ((assets.warnings?.length ?? 0) > 0) {
      this.showExternalAssetDirectoryWarning(dir, true);
    }
  }

  async createLegacyClaudeAgentForCommand(
    folderPath?: string,
    bypassPermissions?: boolean,
  ): Promise<void> {
    await this.createLegacyClaudeAgent(folderPath, bypassPermissions);
  }

  private async createLegacyClaudeAgent(
    folderPath?: string,
    bypassPermissions?: boolean,
  ): Promise<void> {
    await launchNewTerminal(
      this.nextAgentId,
      this.nextTerminalIndex,
      this.agents,
      this.activeAgentId,
      this.knownJsonlFiles,
      this.fileWatchers,
      this.pollingTimers,
      this.waitingTimers,
      this.permissionTimers,
      this.jsonlPollTimers,
      this.projectScanTimer,
      this.roomAwareWebview,
      this.persistAgents,
      folderPath,
      bypassPermissions,
    );
  }

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this.webviewView = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = getWebviewContent(webviewView.webview, this.extensionUri);

    webviewView.webview.onDidReceiveMessage(async (message) => {
      if (message.type === MESSAGE_OPEN_AGENT) {
        try {
          await this.createOpenCodeAgent(
            message.folderPath as string | undefined,
            message.bypassPermissions as boolean | undefined,
          );
        } catch (error) {
          this.showOpenCodeLaunchFailure(error);
          console.error('[Pixel Agents] OpenCode launch failed:', error);
        }
      } else if (message.type === MESSAGE_OPEN_AGENT_LEGACY) {
        await this.createLegacyClaudeAgent(
          message.folderPath as string | undefined,
          message.bypassPermissions as boolean | undefined,
        );
      } else if (message.type === 'focusAgent') {
        const agent = this.agents.get(message.id);
        if (agent) {
          if (agent.terminalRef) {
            agent.terminalRef.show();
          }
          // External agents (extension panel) have no terminal to focus
        }
      } else if (message.type === 'sendInput') {
        const source =
          message.source === 'voice' || message.source === 'remote-user'
            ? (message.source as 'voice' | 'remote-user')
            : 'typed';
        if (message.viaCollabHost === true && this.collabRoomSession?.role === 'guest') {
          await this.deliverPrompt(
            message.id as number,
            message.text as string,
            source === 'typed' ? 'remote-user' : source,
            async (agentId, text, forwardedSource) =>
              this.roomClient.sendSharedPrompt(agentId, text, forwardedSource),
          );
        } else {
          await this.deliverPrompt(message.id as number, message.text as string, source);
        }
      } else if (message.type === 'sendChatMessage') {
        await this.sendChatMessage(message as SendChatMessage);
      } else if (message.type === 'requestSpeechTranscription') {
        await this.requestSpeechTranscription();
      } else if (message.type === 'closeAgent') {
        const agent = this.agents.get(message.id);
        if (agent) {
          if (agent.terminalRef) {
            agent.terminalRef.dispose();
            removeAgent(
              message.id,
              this.agents,
              this.fileWatchers,
              this.pollingTimers,
              this.waitingTimers,
              this.permissionTimers,
              this.jsonlPollTimers,
              this.persistAgents,
            );
            this.disposeOpenCodeActivitySource(message.id);
            await this.roomAwareWebview?.postMessage({ type: 'agentClosed', id: message.id });
          } else {
            // External agent — remove from tracking and dismiss the file
            // so the external scanner doesn't re-adopt it
            dismissedJsonlFiles.set(agent.jsonlFile, Date.now());
            removeAgent(
              message.id,
              this.agents,
              this.fileWatchers,
              this.pollingTimers,
              this.waitingTimers,
              this.permissionTimers,
              this.jsonlPollTimers,
              this.persistAgents,
            );
            this.disposeOpenCodeActivitySource(message.id);
            this.roomAwareWebview?.postMessage({ type: 'agentClosed', id: message.id });
          }
        }
      } else if (message.type === 'saveAgentSeats') {
        // Store seat assignments in a separate key (never touched by persistAgents)
        console.log(`[Pixel Agents] saveAgentSeats:`, JSON.stringify(message.seats));
        this.context.workspaceState.update(WORKSPACE_KEY_AGENT_SEATS, message.seats);
      } else if (message.type === 'saveLayout') {
        this.layoutWatcher?.markOwnWrite();
        writeLayoutToFile(message.layout as Record<string, unknown>);
        await this.publishCollabSnapshot();
      } else if (message.type === 'setSoundEnabled') {
        this.context.globalState.update(GLOBAL_KEY_SOUND_ENABLED, message.enabled);
      } else if (message.type === 'setLastSeenVersion') {
        this.context.globalState.update(GLOBAL_KEY_LAST_SEEN_VERSION, message.version as string);
      } else if (message.type === 'setAlwaysShowLabels') {
        this.context.globalState.update(GLOBAL_KEY_ALWAYS_SHOW_LABELS, message.enabled);
      } else if (message.type === 'setSubagentDisplay') {
        const mode = message.mode as string;
        this.context.globalState.update(GLOBAL_KEY_SUBAGENT_DISPLAY, mode);
        this.webview?.postMessage({
          type: 'settingsLoaded',
          subagentDisplay: mode,
        });
      } else if (message.type === 'setWatchAllSessions') {
        const enabled = message.enabled as boolean;
        this.context.globalState.update(GLOBAL_KEY_WATCH_ALL_SESSIONS, enabled);
        this.watchAllSessions.current = enabled;
        if (enabled) {
          // Clear only toggle-specific dismissals so global agents can be re-adopted
          for (const file of this.globalDismissedFiles) {
            dismissedJsonlFiles.delete(file);
          }
          this.globalDismissedFiles.clear();
        } else {
          // Remove all external agents not from the current workspace folders
          const workspaceDirs = new Set<string>();
          for (const folder of vscode.workspace.workspaceFolders ?? []) {
            const dir = getProjectDirPath(folder.uri.fsPath);
            if (dir) workspaceDirs.add(dir);
          }
          const toRemove: number[] = [];
          for (const [id, agent] of this.agents) {
            if (agent.isExternal && !workspaceDirs.has(agent.projectDir)) {
              toRemove.push(id);
            }
          }
          for (const id of toRemove) {
            const agent = this.agents.get(id);
            if (agent) {
              dismissedJsonlFiles.set(agent.jsonlFile, Date.now());
              this.globalDismissedFiles.add(agent.jsonlFile);
              this.knownJsonlFiles.delete(agent.jsonlFile);
            }
            removeAgent(
              id,
              this.agents,
              this.fileWatchers,
              this.pollingTimers,
              this.waitingTimers,
              this.permissionTimers,
              this.jsonlPollTimers,
              this.persistAgents,
            );
            this.disposeOpenCodeActivitySource(id);
            this.roomAwareWebview?.postMessage({ type: 'agentClosed', id });
          }
        }
      } else if (message.type === 'saveSettings') {
        const config = readConfig();
        let setupTokenResult: 'success' | 'error' | undefined;
        const nextCollab =
          message.settings && typeof message.settings === 'object' && 'collab' in message.settings
            ? (message.settings.collab as
                | { mode?: 'local' | 'internet'; backendUrl?: string }
                | undefined)
            : undefined;
        const setupToken =
          message.settings &&
          typeof message.settings === 'object' &&
          'setupToken' in message.settings
            ? (message.settings.setupToken as string | undefined)
            : undefined;
        const nextLiveKit =
          message.settings && typeof message.settings === 'object' && 'livekit' in message.settings
            ? (message.settings.livekit as
                | {
                    manual?: { apiKey?: string; apiSecret?: string; serverUrl?: string };
                  }
                | undefined)
            : undefined;
        try {
          if (setupToken) {
            const resolvedConfig = parseSetupToken(setupToken);
            this.liveKitConfigSource = resolvedConfig.livekit ? 'setup-token' : null;
            writeConfig({
              ...config,
              ...(resolvedConfig.collab ? { collab: resolvedConfig.collab } : {}),
              ...(resolvedConfig.livekit
                ? {
                    livekit: {
                      ...resolvedConfig.livekit,
                      source: 'setup-token',
                    },
                  }
                : {}),
            });
            setupTokenResult = 'success';
          } else {
            const manualLiveKit = nextLiveKit?.manual;
            const normalizedManualLiveKit = manualLiveKit
              ? {
                  apiKey: normalizeConfiguredString(manualLiveKit.apiKey),
                  apiSecret: normalizeConfiguredString(manualLiveKit.apiSecret),
                  serverUrl: normalizeConfiguredString(manualLiveKit.serverUrl),
                }
              : undefined;
            const hasCompleteManualLiveKitConfig = Boolean(
              normalizedManualLiveKit?.apiKey &&
              normalizedManualLiveKit.apiSecret &&
              normalizedManualLiveKit.serverUrl,
            );
            if (hasCompleteManualLiveKitConfig) {
              this.liveKitConfigSource = 'manual';
            }
            writeConfig({
              ...config,
              ...(nextCollab
                ? {
                    collab: {
                      ...(nextCollab.mode ? { mode: nextCollab.mode } : {}),
                      ...(nextCollab.backendUrl ? { backendUrl: nextCollab.backendUrl } : {}),
                    },
                  }
                : {}),
              ...(hasCompleteManualLiveKitConfig
                ? {
                    livekit: {
                      ...normalizedManualLiveKit,
                      source: 'manual',
                    },
                  }
                : {}),
            });
          }
        } catch (error) {
          setupTokenResult = 'error';
          void vscode.window.showErrorMessage(
            error instanceof Error ? error.message : 'Invalid setup token',
          );
        }
        await this.recreateRoomClient();
        await this.publishRoomCallReadiness();
        this.webview?.postMessage({
          type: 'settingsLoaded',
          collab: {
            ...readConfig().collab,
            ...(setupTokenResult ? { setupTokenResult } : {}),
          },
          livekit: this.buildSanitizedLiveKitSettings(),
          capabilities: {
            collab: {
              rooms: true,
              chat: true,
              call: true,
            },
          },
        });
        this.postLocalCollabServerStatus();
      } else if (message.type === 'startLocalCollabServer') {
        await this.startLocalCollabServer();
      } else if (message.type === 'stopLocalCollabServer') {
        await this.stopLocalCollabServer();
      } else if (message.type === 'webviewReady') {
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        try {
          await restoreAgents(
            this.context,
            this.nextAgentId,
            this.nextTerminalIndex,
            this.agents,
            this.knownJsonlFiles,
            this.fileWatchers,
            this.pollingTimers,
            this.waitingTimers,
            this.permissionTimers,
            this.jsonlPollTimers,
            this.projectScanTimer,
            this.activeAgentId,
            this.roomAwareWebview,
            this.persistAgents,
          );
        } catch (error) {
          console.error('[Pixel Agents] restoreAgents failed during webviewReady:', error);
        }
        // Send persisted settings to webview
        const soundEnabled = this.context.globalState.get<boolean>(GLOBAL_KEY_SOUND_ENABLED, true);
        const lastSeenVersion = this.context.globalState.get<string>(
          GLOBAL_KEY_LAST_SEEN_VERSION,
          '',
        );
        const extensionVersion =
          (this.context.extension.packageJSON as { version?: string }).version ?? '';
        const watchAllSessions = this.context.globalState.get<boolean>(
          GLOBAL_KEY_WATCH_ALL_SESSIONS,
          false,
        );
        const alwaysShowLabels = this.context.globalState.get<boolean>(
          GLOBAL_KEY_ALWAYS_SHOW_LABELS,
          false,
        );
        // Migration: force default to 'info' for all users
        let subagentDisplay = this.context.globalState.get<string>(
          GLOBAL_KEY_SUBAGENT_DISPLAY,
          'info',
        );
        if (subagentDisplay !== 'info') {
          await this.context.globalState.update(GLOBAL_KEY_SUBAGENT_DISPLAY, 'info');
          subagentDisplay = 'info'; // use the migrated value
        }
        this.watchAllSessions.current = watchAllSessions;
        const config = readConfig();
        this.liveKitConfigSource = config.livekit?.source ?? null;
        const speechBridge = await this.resetSpeechBridgeRuntime().getBootstrapState();
        const settingsLoaded: SettingsLoadedMessage = {
          type: 'settingsLoaded',
          soundEnabled,
          lastSeenVersion,
          extensionVersion,
          watchAllSessions,
          alwaysShowLabels,
          subagentDisplay,
          externalAssetDirectories: config.externalAssetDirectories,
          collab: config.collab,
          livekit: this.buildSanitizedLiveKitSettings(),
          speechBridge,
          capabilities: {
            collab: {
              rooms: true,
              chat: true,
              call: true,
            },
          },
        };
        this.webview?.postMessage(settingsLoaded);
        this.postLocalCollabServerStatus();

        // Send workspace folders to webview (only when multi-root)
        const wsFolders = vscode.workspace.workspaceFolders;
        if (wsFolders && wsFolders.length > 1) {
          this.webview?.postMessage({
            type: 'workspaceFolders',
            folders: wsFolders.map((f) => ({ name: f.name, path: f.uri.fsPath })),
          });
        }

        if (this.hasTranscriptBackedAgents()) {
          const projectDir = getProjectDirPath();
          const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
          console.log('[Extension] workspaceRoot:', workspaceRoot);
          console.log('[Extension] projectDir:', projectDir);
          ensureProjectScan(
            projectDir,
            this.knownJsonlFiles,
            this.projectScanTimer,
            this.activeAgentId,
            this.nextAgentId,
            this.agents,
            this.fileWatchers,
            this.pollingTimers,
            this.waitingTimers,
            this.permissionTimers,
            this.roomAwareWebview,
            this.persistAgents,
          );

          // Start external session scanning (detects VS Code extension panel sessions)
          if (!this.externalScanTimer) {
            this.externalScanTimer = startExternalSessionScanning(
              projectDir,
              this.knownJsonlFiles,
              this.nextAgentId,
              this.agents,
              this.fileWatchers,
              this.pollingTimers,
              this.waitingTimers,
              this.permissionTimers,
              this.jsonlPollTimers,
              this.roomAwareWebview,
              this.persistAgents,
              this.watchAllSessions,
            );

            // In multi-root workspaces, also scan project dirs for all other folders
            // so agents running in any workspace folder are discovered
            if (wsFolders && wsFolders.length > 1) {
              for (const folder of wsFolders) {
                const folderProjectDir = getProjectDirPath(folder.uri.fsPath);
                if (folderProjectDir && folderProjectDir !== projectDir) {
                  console.log(
                    `[Pixel Agents] Registering additional project dir: ${folderProjectDir}`,
                  );
                  ensureProjectScan(
                    folderProjectDir,
                    this.knownJsonlFiles,
                    this.projectScanTimer,
                    this.activeAgentId,
                    this.nextAgentId,
                    this.agents,
                    this.fileWatchers,
                    this.pollingTimers,
                    this.waitingTimers,
                    this.permissionTimers,
                    this.roomAwareWebview,
                    this.persistAgents,
                  );
                }
              }
            }
          }
        }
        if (!this.staleCheckTimer) {
          this.staleCheckTimer = startStaleExternalAgentCheck(
            this.agents,
            this.knownJsonlFiles,
            this.fileWatchers,
            this.pollingTimers,
            this.waitingTimers,
            this.permissionTimers,
            this.jsonlPollTimers,
            this.roomAwareWebview,
            this.persistAgents,
          );
        }

        // Load furniture assets BEFORE sending layout
        (async () => {
          try {
            console.log('[Extension] Loading furniture assets...');
            const extensionPath = this.extensionUri.fsPath;
            console.log('[Extension] extensionPath:', extensionPath);

            // Check bundled location first: extensionPath/dist/assets/
            const bundledAssetsDir = path.join(extensionPath, 'dist', 'assets');
            let assetsRoot: string | null = null;
            let usingBundledAssets = false;
            if (fs.existsSync(bundledAssetsDir)) {
              console.log('[Extension] Found bundled assets at dist/');
              assetsRoot = path.join(extensionPath, 'dist');
              usingBundledAssets = true;
            } else if (workspaceRoot) {
              // Fall back to workspace root (development or external assets)
              console.log('[Extension] Trying workspace for assets...');
              assetsRoot = workspaceRoot;
            }

            if (!assetsRoot) {
              console.log('[Extension] ⚠️  No assets directory found');
              if (this.webview) {
                sendLayout(this.context, this.webview, this.defaultLayout);
                this.startLayoutWatcher();
              }
              return;
            }

            console.log('[Extension] Using assetsRoot:', assetsRoot);
            this.assetsRoot = assetsRoot;

            // Load bundled default layout
            this.defaultLayout = this.requireBundledBootstrapAsset(
              loadDefaultLayout(assetsRoot),
              usingBundledAssets,
              'default layout',
            );

            // Load character sprites
            const charSprites = this.requireBundledBootstrapAsset(
              await loadCharacterSprites(assetsRoot),
              usingBundledAssets,
              'character sprites',
            );
            if (charSprites && this.webview) {
              console.log('[Extension] Character sprites loaded, sending to webview');
              sendCharacterSpritesToWebview(this.webview, charSprites);
            }

            // Load floor tiles
            const floorTiles = this.requireBundledBootstrapAsset(
              await loadFloorTiles(assetsRoot),
              usingBundledAssets,
              'floor tiles',
            );
            if (floorTiles && this.webview) {
              console.log('[Extension] Floor tiles loaded, sending to webview');
              sendFloorTilesToWebview(this.webview, floorTiles);
            }

            // Load wall tiles
            const wallTiles = this.requireBundledBootstrapAsset(
              await loadWallTiles(assetsRoot),
              usingBundledAssets,
              'wall tiles',
            );
            if (wallTiles && this.webview) {
              console.log('[Extension] Wall tiles loaded, sending to webview');
              sendWallTilesToWebview(this.webview, wallTiles);
            }

            const assets = this.requireBundledBootstrapAsset(
              await this.loadAllFurnitureAssets(),
              usingBundledAssets,
              'furniture assets',
            );
            if (assets && this.webview) {
              console.log('[Extension] ✅ Assets loaded, sending to webview');
              sendAssetsToWebview(this.webview, assets);
            }
          } catch (err) {
            this.showAssetBootstrapFailure(err);
          }
          // Always send saved layout (or null for default)
          if (this.webview) {
            console.log('[Extension] Sending saved layout');
            sendLayout(this.context, this.webview, this.defaultLayout);
            this.startLayoutWatcher();
          }
        })();
        sendExistingAgents(this.agents, this.context, this.webview);
        await this.attachOpenCodeActivitySources();
      } else if (message.type === 'collabCreateRoom') {
        await this.createCollabRoom();
      } else if (message.type === 'collabJoinRoom') {
        const roomAuth =
          (message.roomAuth as CollabRoomJoinRequest['roomAuth'] | undefined) ?? undefined;
        await this.joinCollabRoom(
          roomAuth
            ? {
                roomId: message.roomId as string,
                roomAuth,
              }
            : (message.roomId as string),
        );
      } else if (message.type === 'callJoin') {
        await this.joinCall(message.scope === 'room' ? 'room' : 'global');
      } else if (message.type === 'callLeave') {
        await this.leaveCall();
      } else if (message.type === 'callSignal') {
        await this.sendCallSignal(
          message.scope === 'room' ? 'room' : 'global',
          (message.payload as Record<string, unknown>) ?? {},
        );
      } else if (message.type === 'joinLiveKitCall') {
        await this.handleJoinLiveKitCall(
          message.roomName as string,
          message.participantIdentity as string,
          message.participantName as string | undefined,
        );
      } else if (message.type === 'leaveLiveKitCall') {
        await this.handleLeaveLiveKitCall();
      } else if (message.type === 'requestDiagnostics') {
        // Send connection diagnostics for all agents to the Debug View
        const diagnostics: Array<Record<string, unknown>> = [];
        for (const [, agent] of this.agents) {
          let jsonlExists = false;
          let fileSize = 0;
          try {
            const stat = fs.statSync(agent.jsonlFile);
            jsonlExists = true;
            fileSize = stat.size;
          } catch {
            /* file doesn't exist */
          }
          const activitySource = this.openCodeActivitySources.get(agent.id);
          diagnostics.push({
            id: agent.id,
            projectDir: agent.projectDir,
            projectDirExists: fs.existsSync(agent.projectDir),
            jsonlFile: agent.jsonlFile,
            jsonlExists,
            fileSize,
            fileOffset: agent.fileOffset,
            lastDataAt: agent.lastDataAt,
            linesProcessed: agent.linesProcessed,
            openCodeSessionId: agent.openCodeSessionId,
            openCodeServerUrl: agent.openCodeServerUrl,
            sseConnected: !!activitySource,
            status: agent.status,
            statusDetail: agent.statusDetail,
          });
        }
        this.webview?.postMessage({ type: 'agentDiagnostics', agents: diagnostics });
      } else if (message.type === 'openSessionsFolder') {
        const projectDir = this.getOpenSessionsFolderPath();
        if (projectDir && fs.existsSync(projectDir)) {
          vscode.env.openExternal(vscode.Uri.file(projectDir));
        }
      } else if (message.type === 'exportLayout') {
        const layout = readLayoutFromFile();
        if (!layout) {
          vscode.window.showWarningMessage('Pixel Agents: No saved layout to export.');
          return;
        }
        const uri = await vscode.window.showSaveDialog({
          filters: { 'JSON Files': ['json'] },
          defaultUri: vscode.Uri.file(path.join(os.homedir(), 'pixel-agents-layout.json')),
        });
        if (uri) {
          fs.writeFileSync(uri.fsPath, JSON.stringify(layout, null, 2), 'utf-8');
          vscode.window.showInformationMessage('Pixel Agents: Layout exported successfully.');
        }
      } else if (message.type === 'addExternalAssetDirectory') {
        const uris = await vscode.window.showOpenDialog({
          canSelectFolders: true,
          canSelectFiles: false,
          canSelectMany: false,
          openLabel: 'Select Asset Directory',
        });
        if (!uris || uris.length === 0) return;
        const newPath = uris[0].fsPath;
        const cfg = readConfig();
        if (!cfg.externalAssetDirectories.includes(newPath)) {
          cfg.externalAssetDirectories.push(newPath);
          writeConfig(cfg);
        }
        await this.reloadAndSendFurniture();
        this.webview?.postMessage({
          type: 'externalAssetDirectoriesUpdated',
          dirs: cfg.externalAssetDirectories,
        });
      } else if (message.type === 'removeExternalAssetDirectory') {
        const cfg = readConfig();
        cfg.externalAssetDirectories = cfg.externalAssetDirectories.filter(
          (d) => d !== (message.path as string),
        );
        writeConfig(cfg);
        await this.reloadAndSendFurniture();
        this.webview?.postMessage({
          type: 'externalAssetDirectoriesUpdated',
          dirs: cfg.externalAssetDirectories,
        });
      } else if (message.type === 'importLayout') {
        const uris = await vscode.window.showOpenDialog({
          filters: { 'JSON Files': ['json'] },
          canSelectMany: false,
        });
        if (!uris || uris.length === 0) return;
        try {
          const raw = fs.readFileSync(uris[0].fsPath, 'utf-8');
          const imported = JSON.parse(raw) as Record<string, unknown>;
          if (imported.version !== 1 || !Array.isArray(imported.tiles)) {
            vscode.window.showErrorMessage('Pixel Agents: Invalid layout file.');
            return;
          }
          this.layoutWatcher?.markOwnWrite();
          writeLayoutToFile(imported);
          this.webview?.postMessage({ type: 'layoutLoaded', layout: imported });
          vscode.window.showInformationMessage('Pixel Agents: Layout imported successfully.');
        } catch {
          vscode.window.showErrorMessage('Pixel Agents: Failed to read or parse layout file.');
        }
      }
    });

    vscode.window.onDidChangeActiveTerminal((terminal) => {
      this.activeAgentId.current = null;
      if (!terminal) return;
      for (const [id, agent] of this.agents) {
        if (agent.terminalRef && agent.terminalRef === terminal) {
          this.activeAgentId.current = id;
          webviewView.webview.postMessage({ type: 'agentSelected', id });
          break;
        }
      }
    });

    vscode.window.onDidCloseTerminal((closed) => {
      for (const [id, agent] of this.agents) {
        if (agent.terminalRef && agent.terminalRef === closed) {
          if (this.activeAgentId.current === id) {
            this.activeAgentId.current = null;
          }
          // Dismiss JSONL so external scanner doesn't re-adopt it
          dismissedJsonlFiles.set(agent.jsonlFile, Date.now());
          removeAgent(
            id,
            this.agents,
            this.fileWatchers,
            this.pollingTimers,
            this.waitingTimers,
            this.permissionTimers,
            this.jsonlPollTimers,
            this.persistAgents,
          );
          this.disposeOpenCodeActivitySource(id);
          this.roomAwareWebview?.postMessage({ type: 'agentClosed', id });
        }
      }
    });
  }

  /** Export current saved layout as a versioned default-layout-{N}.json (dev utility) */
  exportDefaultLayout(): void {
    const layout = readLayoutFromFile();
    if (!layout) {
      vscode.window.showWarningMessage('Pixel Agents: No saved layout found.');
      return;
    }
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) {
      vscode.window.showErrorMessage('Pixel Agents: No workspace folder found.');
      return;
    }
    const assetsDir = path.join(workspaceRoot, 'webview-ui', 'public', 'assets');

    // Find the next revision number
    let maxRevision = 0;
    if (fs.existsSync(assetsDir)) {
      for (const file of fs.readdirSync(assetsDir)) {
        const match = /^default-layout-(\d+)\.json$/.exec(file);
        if (match) {
          maxRevision = Math.max(maxRevision, parseInt(match[1], 10));
        }
      }
    }
    const nextRevision = maxRevision + 1;
    layout[LAYOUT_REVISION_KEY] = nextRevision;

    const targetPath = path.join(assetsDir, `default-layout-${nextRevision}.json`);
    const json = JSON.stringify(layout, null, 2);
    fs.writeFileSync(targetPath, json, 'utf-8');
    vscode.window.showInformationMessage(
      `Pixel Agents: Default layout exported as revision ${nextRevision} to ${targetPath}`,
    );
  }

  private async loadAllFurnitureAssets(): Promise<LoadedAssets | null> {
    if (!this.assetsRoot) return null;
    let assets = await loadFurnitureAssets(this.assetsRoot);
    const config = readConfig();
    for (const extraDir of config.externalAssetDirectories) {
      console.log('[Extension] Loading external assets from:', extraDir);
      const extra = await loadFurnitureAssets(extraDir);
      this.maybeWarnAboutExternalAssetIssues(extraDir, extra);
      if (extra) {
        assets = assets ? mergeLoadedAssets(assets, extra) : extra;
      }
    }
    return assets;
  }

  private async reloadAndSendFurniture(): Promise<void> {
    if (!this.assetsRoot || !this.webview) return;
    try {
      const assets = await this.loadAllFurnitureAssets();
      if (assets) {
        sendAssetsToWebview(this.webview, assets);
      }
    } catch (err) {
      console.error('[Extension] Error reloading furniture assets:', err);
    }
  }

  private startLayoutWatcher(): void {
    if (this.layoutWatcher) return;
    this.layoutWatcher = watchLayoutFile((layout) => {
      console.log('[Pixel Agents] External layout change — pushing to webview');
      this.webview?.postMessage({ type: 'layoutLoaded', layout });
    });
  }

  private async handleJoinLiveKitCall(
    roomName: string | undefined,
    participantIdentity: string | undefined,
    participantName?: string,
  ): Promise<void> {
    try {
      const resolvedRoomName = roomName?.trim() || this.collabRoomSession?.roomId || 'pixel-agents';
      const resolvedParticipantIdentity =
        participantIdentity?.trim() || `pixel-agent-${crypto.randomUUID()}`;
      const resolvedParticipantName = participantName?.trim() || undefined;
      const collabRoomId = this.collabRoomSession?.roomId;
      const shouldUseManagedRoomToken =
        !!this.collabRoomSession &&
        !!collabRoomId &&
        (!roomName?.trim() || roomName.trim() === collabRoomId);

      // 1. Resolve a LiveKit token.
      let tokenResponse: LiveKitTokenResponse;
      try {
        tokenResponse = shouldUseManagedRoomToken
          ? await this.roomClient.requestLiveKitToken({
              roomId: collabRoomId ?? resolvedRoomName,
              callScope: 'room',
              participantIdentity: resolvedParticipantIdentity,
              participantName: resolvedParticipantName,
            })
          : await generateToken({
              roomName: resolvedRoomName,
              participantIdentity: resolvedParticipantIdentity,
              participantName: resolvedParticipantName,
            });
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        this.webview?.postMessage({
          type: 'liveKitCallStatus',
          status: 'error',
          error: detail,
        });
        return;
      }

      // 2. Start the local HTTP server for the companion page
      const extensionPath = this.extensionUri.fsPath;
      let serverInfo: CallServerInfo;
      try {
        serverInfo = await startCallServer(extensionPath);
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        this.webview?.postMessage({
          type: 'liveKitCallStatus',
          status: 'error',
          error: `Failed to start call server: ${detail}`,
        });
        return;
      }

      // 3. Open the companion page in the default browser with token params
      const launchId = createLaunchSession(
        {
          token: tokenResponse.token,
          serverUrl: tokenResponse.serverUrl,
          roomName: tokenResponse.roomName,
        },
        (update) => this.postLiveKitLaunchStatus(update, tokenResponse, serverInfo),
      );
      const params = new URLSearchParams({ launchId });
      const callUrl = `${serverInfo.url}?${params.toString()}`;
      const didOpenBrowser = await vscode.env.openExternal(vscode.Uri.parse(callUrl));
      if (!didOpenBrowser) {
        disposeLaunchSession(launchId);
        this.webview?.postMessage({
          type: 'liveKitCallStatus',
          status: 'error',
          error: 'Failed to open LiveKit call in your browser.',
        });
        return;
      }

      // 4. Report success to the webview
      this.webview?.postMessage({
        type: 'liveKitCallStatus',
        status: 'waiting-for-launch',
        url: callUrl,
        roomName: tokenResponse.roomName,
        serverUrl: tokenResponse.serverUrl,
        port: serverInfo.port,
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      this.webview?.postMessage({
        type: 'liveKitCallStatus',
        status: 'error',
        error: detail,
      });
    }
  }

  private postLiveKitLaunchStatus(
    update: LiveKitLaunchStatusUpdate,
    tokenResponse: LiveKitTokenResponse,
    serverInfo: CallServerInfo,
  ): void {
    if (update.status === 'connected' || update.status === 'launch-error') {
      disposeLaunchSession(update.launchId);
    }
    this.webview?.postMessage({
      type: 'liveKitCallStatus',
      status: update.status === 'connected' ? 'joined' : update.status,
      roomName: tokenResponse.roomName,
      serverUrl: tokenResponse.serverUrl,
      port: serverInfo.port,
      ...(typeof update.error === 'string' ? { error: update.error } : {}),
    });
  }

  private async handleLeaveLiveKitCall(): Promise<void> {
    try {
      await stopCallServer();
      this.webview?.postMessage({
        type: 'liveKitCallStatus',
        status: 'left',
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      this.webview?.postMessage({
        type: 'liveKitCallStatus',
        status: 'error',
        error: `Failed to stop call server: ${detail}`,
      });
    }
  }

  dispose() {
    this.chatSubscription?.dispose();
    this.chatSubscription = null;
    this.callSignalSubscription?.dispose();
    this.callSignalSubscription = null;
    this.roomSnapshotSubscription?.dispose();
    this.roomSnapshotSubscription = null;
    this.roomEventSubscription?.dispose();
    this.roomEventSubscription = null;
    this.layoutWatcher?.dispose();
    this.layoutWatcher = null;
    for (const id of [...this.agents.keys()]) {
      removeAgent(
        id,
        this.agents,
        this.fileWatchers,
        this.pollingTimers,
        this.waitingTimers,
        this.permissionTimers,
        this.jsonlPollTimers,
        this.persistAgents,
      );
      this.disposeOpenCodeActivitySource(id);
    }
    if (this.projectScanTimer.current) {
      clearInterval(this.projectScanTimer.current);
      this.projectScanTimer.current = null;
    }
    if (this.externalScanTimer) {
      clearInterval(this.externalScanTimer);
      this.externalScanTimer = null;
    }
    if (this.staleCheckTimer) {
      clearInterval(this.staleCheckTimer);
      this.staleCheckTimer = null;
    }
    this.speechBridgeRuntime?.dispose();
    this.speechBridgeRuntime = null;
    void stopCallServer();
    void this.localCollabServer?.stop();
    this.localCollabServer = null;
    this.roomClient.dispose();
  }
}

export function getWebviewContent(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const distPath = vscode.Uri.joinPath(extensionUri, 'dist', 'webview');
  const indexPath = vscode.Uri.joinPath(distPath, 'index.html').fsPath;

  let html = fs.readFileSync(indexPath, 'utf-8');

  html = html.replace(/(href|src)="\.\/([^"]+)"/g, (_match, attr, filePath) => {
    const fileUri = vscode.Uri.joinPath(distPath, filePath);
    const webviewUri = webview.asWebviewUri(fileUri);
    return `${attr}="${webviewUri}"`;
  });

  return html;
}
