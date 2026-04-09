import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import Module from 'node:module';

import type {
  LocalCollabServerStatusMessage,
  StartLocalCollabServerMessage,
  StopLocalCollabServerMessage,
} from './collab/types.js';
import { OpenCodeActivityManager } from './runtimes/opencode/openCodeActivityManager.js';
import type { OpenCodeActivityTransport } from './runtimes/opencode/openCodeActivityTransport.js';
import { getRuntimeAdapterById } from './runtimes/registry/runtimeRegistry.js';
import { deliverPromptToAgent } from './runtimes/shared/promptDelivery.js';
import type { AgentState } from './types.js';

type Message = { type: string; [key: string]: unknown };

type WebviewStub = {
  options?: { enableScripts?: boolean };
  html: string;
  postedMessages: Message[];
  onDidReceiveMessage(handler: (message: Message) => Promise<void> | void): { dispose(): void };
  postMessage(message: Message): Thenable<boolean>;
  asWebviewUri(uri: { fsPath: string }): string;
};

type WebviewViewStub = {
  webview: WebviewStub;
};

type MementoStub = {
  get<T>(key: string, defaultValue?: T): T;
  update(key: string, value: unknown): Thenable<void>;
};

type ExtensionContextStub = {
  extensionUri: { fsPath: string };
  extension: { packageJSON: { version: string } };
  globalState: MementoStub;
  workspaceState: MementoStub;
};

type LoadedAssetsStub = {
  catalog: unknown[];
  sprites: Map<string, string[][]>;
  warnings?: string[];
};

type LoadedCharacterSpritesStub = {
  characters: unknown[];
};

type LoadedFloorTilesStub = {
  sprites: string[][][];
};

type LoadedWallTilesStub = {
  sets: string[][][][];
};

type ModuleWithLoad = typeof Module & {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
};

function createSetupToken(payload: {
  collab?: {
    mode?: 'local' | 'internet';
    backendUrl?: string;
    invite?: { roomId: string; expiresAt: string; signature: string };
  };
  livekit?: { serverUrl: string; source: 'hosted' } | null;
}): string {
  return `pa_setup_v2_${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`;
}

const validSetupToken = createSetupToken({
  collab: {
    mode: 'internet',
    backendUrl: 'https://collab.example.test',
    invite: {
      roomId: 'room-1234',
      expiresAt: '2026-04-08T12:00:00.000Z',
      signature: 'sig',
    },
  },
  livekit: {
    serverUrl: 'wss://livekit.example.test',
    source: 'hosted',
  },
});

const validSetupTokenWithoutLiveKit = createSetupToken({
  collab: {
    mode: 'internet',
    backendUrl: 'https://collab.example.test',
    invite: {
      roomId: 'room-5678',
      expiresAt: '2026-04-08T13:00:00.000Z',
      signature: 'sig-2',
    },
  },
  livekit: null,
});

function createMemento(): MementoStub {
  const store = new Map<string, unknown>();
  return {
    get<T>(key: string, defaultValue?: T): T {
      return (store.has(key) ? store.get(key) : defaultValue) as T;
    },
    async update(key: string, value: unknown): Promise<void> {
      store.set(key, value);
    },
  };
}

function createWebview(): {
  webview: WebviewStub;
  emit(message: Message): Promise<void>;
} {
  let messageHandler: ((message: Message) => Promise<void> | void) | undefined;
  const webview: WebviewStub = {
    html: '',
    postedMessages: [],
    onDidReceiveMessage(handler) {
      messageHandler = handler;
      return { dispose() {} };
    },
    postMessage(message) {
      webview.postedMessages.push(message);
      return Promise.resolve(true);
    },
    asWebviewUri(uri) {
      return `webview:${uri.fsPath}`;
    },
  };

  return {
    webview,
    async emit(message: Message): Promise<void> {
      assert.ok(messageHandler, 'message handler was not registered');
      await messageHandler(message);
    },
  };
}

function createAgent(id: number): AgentState {
  return {
    id,
    runtimeId: 'opencode',
    terminalRef: undefined,
    isExternal: false,
    projectDir: '/tmp/project',
    transcriptFile: '/tmp/project/session.jsonl',
    runtimeSession: {
      id: 'session-1',
      serverUrl: 'http://127.0.0.1:4096',
    },
    activeToolIds: new Set(),
    activeToolStatuses: new Map(),
    activeToolNames: new Map(),
    activeSubagentToolIds: new Map(),
    activeSubagentToolNames: new Map(),
    activeSubagentTaskLabels: new Map(),
    backgroundAgentToolIds: new Set(),
    status: 'active',
    statusDetail: undefined,
    isWaiting: false,
    permissionSent: false,
    folderName: undefined,
  };
}

function createPresenceFirstOpenCodeAgent(id: number): AgentState {
  return {
    ...createAgent(id),
    transcriptFile: undefined,
  };
}

function overrideOpenCodeActivityManager(activityTransport: OpenCodeActivityTransport): () => void {
  const runtimeAdapter = getRuntimeAdapterById('opencode');
  const originalCreateActivityManager = runtimeAdapter.createActivityManager;
  runtimeAdapter.createActivityManager = ({ onEvent }) =>
    new OpenCodeActivityManager({
      getTransport: () => activityTransport,
      onEvent,
    });
  return () => {
    runtimeAdapter.createActivityManager = originalCreateActivityManager;
  };
}

async function run(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    console.log(`START ${name}`);
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

async function main(): Promise<void> {
  assert.equal(getRuntimeAdapterById('claude-code').supportsWatchAllSessions, true);
  assert.equal(typeof deliverPromptToAgent, 'function');
  const moduleWithLoad = Module as ModuleWithLoad;
  const originalLoad = moduleWithLoad._load;
  const originalFetch = globalThis.fetch;
  const tempExtensionDir = fs.mkdtempSync('/tmp/pixel-agents-provider-test-');
  const workspaceRoot = `${tempExtensionDir}/workspace`;
  const transcriptRoot = `${tempExtensionDir}/transcripts`;
  const distDir = `${tempExtensionDir}/dist/webview`;
  fs.mkdirSync(workspaceRoot, { recursive: true });
  fs.mkdirSync(transcriptRoot, { recursive: true });
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(`${distDir}/index.html`, '<html><script src="./main.js"></script></html>');

  let releaseRestore: (() => void) | null = null;
  const existingAgentSnapshots: number[][] = [];
  const launchNewTerminalCalls: Array<{ folderPath?: string; bypassPermissions?: boolean }> = [];
  const launchRuntimeTerminalCalls: Array<{
    runtimeId: string;
    folderPath?: string;
    bypassPermissions?: boolean;
  }> = [];
  const deliveredPrompts: Array<{
    runtimeId: string;
    hasTerminal: boolean;
    prompt: string;
    source: string;
    sessionId?: string;
    serverUrl?: string;
  }> = [];
  const getProjectDirPathCalls: string[] = [];
  const openedExternalPaths: string[] = [];
  let openExternalResult = true;
  const warningMessages: string[] = [];
  const errorMessages: string[] = [];
  const openCodeSubscribeCalls: Array<{ serverUrl: string; sessionId: string }> = [];
  let subscribeBeforeLaunchResolved = false;
  let launchRuntimeTerminalResolved = false;
  let launchRuntimeTerminalError: Error | null = null;
  let restoreAgentFactory: (id: number) => AgentState = createAgent;
  let openDialogResult: Array<{ fsPath: string }> | undefined;
  let persistedConfig: {
    externalAssetDirectories: string[];
    collab?: {
      mode?: 'local' | 'internet';
      backendUrl?: string;
    };
    livekit?: {
      apiKey?: string;
      apiSecret?: string;
      serverUrl?: string;
      source?: 'setup-token' | 'manual';
    };
    speech?: {
      enabled?: boolean;
      bridgeUrl?: string;
      launchCommand?: string;
      autoConnect?: boolean;
    };
  } = {
    externalAssetDirectories: [] as string[],
    collab: undefined,
    livekit: undefined,
    speech: undefined,
  };
  let loadDefaultLayoutImpl: (assetsRoot: string) => Record<string, unknown> | null = () => null;
  let loadCharacterSpritesImpl: () => Promise<LoadedCharacterSpritesStub | null> = async () => null;
  let loadFloorTilesImpl: () => Promise<LoadedFloorTilesStub | null> = async () => null;
  let loadFurnitureAssetsImpl: (
    workspaceRoot: string,
  ) => Promise<LoadedAssetsStub | null> = async () => null;
  let loadWallTilesImpl: () => Promise<LoadedWallTilesStub | null> = async () => null;
  let sendAssetsToWebviewCalls: LoadedAssetsStub[] = [];
  let speechBridgeTranscript = 'Bridge transcript';
  let speechBridgeError: Error | null = null;
  let liveKitGenerateTokenError: Error | null = null;
  let liveKitConfigured = true;
  let liveKitJoinRequests: Array<{
    roomName: string;
    participantIdentity: string;
    participantName?: string;
  }> = [];
  let relayedTokenRequests: Array<{
    roomId: string;
    callScope: 'room';
    participantIdentity: string;
    participantName?: string;
  }> = [];
  let managedTokenRequests: Array<{
    roomId: string;
    callScope: 'room';
    participantIdentity: string;
    participantName?: string;
  }> = [];
  let liveKitServerStartCalls = 0;
  let liveKitServerStopCalls = 0;
  let nextLaunchSessionId = 1;
  let collabServerStartCalls = 0;
  let collabServerStopCalls = 0;
  let useRealCollabServer = false;
  let startCollabServerImpl = async () => {
    collabServerStartCalls += 1;
    return {
      host: '127.0.0.1',
      port: 8787,
      stop: async () => {
        collabServerStopCalls += 1;
      },
    };
  };
  let sendExistingAgentsImpl: (agents: Map<number, AgentState>) => void = (agents) => {
    existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
  };

  const _startLocalCollabServerMessage: StartLocalCollabServerMessage = {
    type: 'startLocalCollabServer',
  };
  const _stopLocalCollabServerMessage: StopLocalCollabServerMessage = {
    type: 'stopLocalCollabServer',
  };
  const _localCollabServerStatusMessage: LocalCollabServerStatusMessage = {
    type: 'localCollabServerStatus',
    status: 'stopped',
    backendUrl: null,
  };
  void _startLocalCollabServerMessage;
  void _stopLocalCollabServerMessage;
  void _localCollabServerStatusMessage;

  moduleWithLoad._load = function patchedLoad(request, parent, isMain) {
    if (request === 'vscode') {
      return {
        Uri: {
          joinPath(base: { fsPath: string }, ...parts: string[]) {
            return { fsPath: [base.fsPath, ...parts].join('/') };
          },
          file(fsPath: string) {
            return { fsPath };
          },
          parse(value: string) {
            return { fsPath: value };
          },
        },
        window: {
          onDidChangeActiveTerminal: () => ({ dispose() {} }),
          onDidCloseTerminal: () => ({ dispose() {} }),
          showWarningMessage: async (message: string) => {
            warningMessages.push(message);
            return undefined;
          },
          showSaveDialog: async () => undefined,
          showInformationMessage: async () => undefined,
          showOpenDialog: async () => openDialogResult,
          showErrorMessage: async (message: string) => {
            errorMessages.push(message);
            return undefined;
          },
        },
        env: {
          openExternal: async (uri: { fsPath: string }) => {
            openedExternalPaths.push(uri.fsPath);
            return openExternalResult;
          },
        },
        workspace: {
          workspaceFolders: [{ uri: { fsPath: workspaceRoot }, name: 'project' }],
        },
      };
    }

    if (request === './agentManager.js') {
      return {
        buildCollabAgentSnapshots(agents: Map<number, AgentState>) {
          return [...agents.values()]
            .map((agent) => ({
              id: agent.id,
              runtimeId: agent.runtimeId,
              status: agent.status,
              statusDetail: agent.statusDetail,
              isExternal: agent.isExternal,
              isWaiting: agent.isWaiting,
              permissionSent: agent.permissionSent,
              folderName: agent.folderName,
              activeToolIds: [...agent.activeToolIds].sort(),
              activeSubagentToolIds: Object.fromEntries(
                [...agent.activeSubagentToolIds.entries()].map(([parentToolId, toolIds]) => [
                  parentToolId,
                  [...toolIds].sort(),
                ]),
              ),
            }))
            .sort((left, right) => left.id - right.id);
        },
        getProjectDirPath(folderPath?: string) {
          getProjectDirPathCalls.push(folderPath ?? '__default__');
          return folderPath
            ? `${transcriptRoot}/${folderPath.replace(/[^a-zA-Z0-9-]/g, '-')}`
            : transcriptRoot;
        },
        launchNewTerminal: async (
          _nextAgentId: unknown,
          _nextTerminalIndex: unknown,
          _agents: unknown,
          _activeAgentId: unknown,
          _knownJsonlFiles: unknown,
          _fileWatchers: unknown,
          _pollingTimers: unknown,
          _waitingTimers: unknown,
          _permissionTimers: unknown,
          _jsonlPollTimers: unknown,
          _projectScanTimer: unknown,
          _webview: unknown,
          _persistAgents: unknown,
          folderPath?: string,
          bypassPermissions?: boolean,
        ) => {
          launchNewTerminalCalls.push({ folderPath, bypassPermissions });
        },
        launchRuntimeTerminal: async (
          runtimeId: string,
          nextAgentId: { current: number },
          _nextTerminalIndex: unknown,
          agents: Map<number, AgentState>,
          _activeAgentId: unknown,
          _knownJsonlFiles: unknown,
          _fileWatchers: unknown,
          _pollingTimers: unknown,
          _waitingTimers: unknown,
          _permissionTimers: unknown,
          _jsonlPollTimers: unknown,
          _projectScanTimer: unknown,
          _webview: unknown,
          _persistAgents: unknown,
          folderPath?: string,
          bypassPermissions?: boolean,
          onAgentCreated?: (agent: AgentState) => Promise<void> | void,
        ) => {
          launchRuntimeTerminalCalls.push({ runtimeId, folderPath, bypassPermissions });
          if (launchRuntimeTerminalError) {
            throw launchRuntimeTerminalError;
          }
          if (runtimeId === 'opencode') {
            const id = nextAgentId.current++;
            const agent = {
              ...createAgent(id),
              projectDir: folderPath ?? '/tmp/project',
            };
            agents.set(id, agent);
            if (onAgentCreated) {
              await onAgentCreated(agent);
            }
          }
          launchRuntimeTerminalResolved = true;
        },
        persistAgents: () => {},
        removeAgent: () => {},
        restoreAgents: async (
          _context: unknown,
          _nextAgentId: unknown,
          _nextTerminalIndex: unknown,
          agents: Map<number, AgentState>,
        ) => {
          if (agents.has(7)) {
            return;
          }
          await new Promise<void>((resolve) => {
            releaseRestore = resolve;
          });
          agents.set(7, restoreAgentFactory(7));
        },
        sendExistingAgents(agents: Map<number, AgentState>) {
          sendExistingAgentsImpl(agents);
        },
        sendLayout: () => {},
      };
    }

    if (request === './assetLoader.js') {
      return {
        loadCharacterSprites: async () => loadCharacterSpritesImpl(),
        loadDefaultLayout: (assetsRoot: string) => loadDefaultLayoutImpl(assetsRoot),
        loadFloorTiles: async () => loadFloorTilesImpl(),
        loadFurnitureAssets: async (workspaceRoot: string) =>
          loadFurnitureAssetsImpl(workspaceRoot),
        loadWallTiles: async () => loadWallTilesImpl(),
        mergeLoadedAssets: (assets: unknown) => assets,
        sendAssetsToWebview: (_webview: unknown, assets: LoadedAssetsStub) => {
          sendAssetsToWebviewCalls.push(assets);
        },
        sendCharacterSpritesToWebview: () => {},
        sendFloorTilesToWebview: () => {},
        sendWallTilesToWebview: () => {},
      };
    }

    if (request === './configPersistence.js') {
      return {
        DEFAULT_COLLAB_BACKEND_URL: 'https://pixel-agents-collab.hxrshxz.workers.dev',
        readConfig() {
          return {
            externalAssetDirectories: [...persistedConfig.externalAssetDirectories],
            ...(persistedConfig.collab ? { collab: { ...persistedConfig.collab } } : {}),
            ...(persistedConfig.livekit ? { livekit: { ...persistedConfig.livekit } } : {}),
            ...(persistedConfig.speech ? { speech: { ...persistedConfig.speech } } : {}),
          };
        },
        writeConfig: (config: {
          externalAssetDirectories: string[];
          collab?: {
            mode?: 'local' | 'internet';
            backendUrl?: string;
          };
          livekit?: {
            apiKey?: string;
            apiSecret?: string;
            serverUrl?: string;
            source?: 'setup-token' | 'manual';
          };
          speech?: {
            enabled?: boolean;
            bridgeUrl?: string;
            launchCommand?: string;
            autoConnect?: boolean;
          };
        }) => {
          persistedConfig = {
            externalAssetDirectories: [...config.externalAssetDirectories],
            collab: config.collab ? { ...config.collab } : undefined,
            livekit: config.livekit ? { ...config.livekit } : undefined,
            speech: config.speech ? { ...config.speech } : undefined,
          };
        },
      };
    }

    if (request === './collab/server.js') {
      if (useRealCollabServer) {
        return originalLoad.call(this, request, parent, isMain);
      }
      return {
        startCollabServer: async () => startCollabServerImpl(),
      };
    }

    if (request === './collab/index.js') {
      const actual = originalLoad.call(this, request, parent, isMain) as {
        createRoomClient: (...args: unknown[]) => {
          requestLiveKitToken?: (request: {
            roomId: string;
            callScope: 'room';
            participantIdentity: string;
            participantName?: string;
          }) => Promise<unknown>;
        };
        RoomStatePublisher: unknown;
      } & Record<string, unknown>;

      return {
        ...actual,
        createRoomClient: (...args: unknown[]) => {
          const client = actual.createRoomClient(...args);
          const originalRequestLiveKitToken = client.requestLiveKitToken?.bind(client);
          if (originalRequestLiveKitToken) {
            client.requestLiveKitToken = async (request) => {
              managedTokenRequests.push(request);
              if (request.roomId === 'room-host') {
                return {
                  type: 'liveKitTokenResponse',
                  roomId: request.roomId,
                  requestId: `managed-${request.participantIdentity}`,
                  ok: true,
                  token:
                    request.participantIdentity === 'guest-user'
                      ? 'guest-managed-token'
                      : 'host-managed-token',
                  serverUrl: 'wss://livekit.test',
                  roomName: request.roomId,
                  expiresAt: new Date('2026-04-08T12:00:00.000Z').toISOString(),
                  issuedBy: { kind: 'collab-backend' as const },
                };
              }
              relayedTokenRequests.push(request);
              return await originalRequestLiveKitToken(request);
            };
          }
          return client;
        },
      };
    }

    if (request === './speech/index.js') {
      return {
        DEFAULT_HANDY_BRIDGE_URL: 'http://127.0.0.1:4100',
        HandyBridgeClient: class {
          constructor(_bridgeUrl: string) {}

          async transcribeOnce(): Promise<string> {
            if (speechBridgeError) {
              throw speechBridgeError;
            }
            return speechBridgeTranscript;
          }
        },
        HandyBridgeRuntime: class {
          constructor(
            private readonly config: {
              enabled?: boolean;
              bridgeUrl?: string;
              launchCommand?: string;
              autoConnect?: boolean;
            },
          ) {}

          async getBootstrapState(): Promise<Record<string, unknown>> {
            const resolvedBridgeUrl =
              this.config.bridgeUrl ??
              (this.config.launchCommand ? 'http://127.0.0.1:4100' : undefined);
            return {
              configured: Boolean(resolvedBridgeUrl || this.config.launchCommand),
              enabled: this.config.enabled === true,
              autoConnect: this.config.autoConnect === true,
              ...(this.config.bridgeUrl ? { bridgeUrl: this.config.bridgeUrl } : {}),
              launchCommand: this.config.launchCommand,
              resolvedBridgeUrl,
              status: resolvedBridgeUrl ? 'configured' : 'notConfigured',
              launched: false,
            };
          }

          async ensureReady(): Promise<{ transcribeOnce(): Promise<string> }> {
            const resolvedBridgeUrl =
              this.config.bridgeUrl ??
              (this.config.launchCommand ? 'http://127.0.0.1:4100' : undefined);
            if (!resolvedBridgeUrl || this.config.enabled !== true) {
              throw new Error('Speech bridge is not ready.');
            }
            return {
              async transcribeOnce(): Promise<string> {
                if (speechBridgeError) {
                  throw speechBridgeError;
                }
                return speechBridgeTranscript;
              },
            };
          }

          dispose(): void {}
        },
        getSpeechBridgeConfigState(config?: {
          speech?: {
            enabled?: boolean;
            bridgeUrl?: string;
            launchCommand?: string;
            autoConnect?: boolean;
          };
        }) {
          const bridgeUrl = config?.speech?.bridgeUrl?.trim();
          const launchCommand = config?.speech?.launchCommand?.trim();
          return {
            configured: Boolean(bridgeUrl || launchCommand),
            enabled: config?.speech?.enabled === true,
            autoConnect: config?.speech?.autoConnect === true,
            bridgeUrl: bridgeUrl && bridgeUrl.length > 0 ? bridgeUrl : undefined,
            launchCommand: launchCommand && launchCommand.length > 0 ? launchCommand : undefined,
          };
        },
      };
    }

    if (request === './livekit/tokenService.js') {
      return {
        getLiveKitConfig: () =>
          liveKitConfigured
            ? persistedConfig.livekit?.apiKey &&
              persistedConfig.livekit?.apiSecret &&
              persistedConfig.livekit?.serverUrl
              ? { ...persistedConfig.livekit }
              : { apiKey: 'api-key', apiSecret: 'api-secret', serverUrl: 'wss://livekit.test' }
            : null,
        generateToken: async (request: {
          roomName: string;
          participantIdentity: string;
          participantName?: string;
        }) => {
          if (liveKitGenerateTokenError) {
            throw liveKitGenerateTokenError;
          }
          if (!request.roomName || !request.participantIdentity) {
            throw new Error('roomName and participantIdentity are required');
          }
          liveKitJoinRequests.push(request);
          return {
            token: 'livekit-token',
            serverUrl: 'wss://livekit.test',
            roomName: request.roomName,
            expiresAt: new Date('2026-04-08T12:00:00.000Z').toISOString(),
            issuedBy: { kind: 'host-extension' as const },
          };
        },
      };
    }

    if (request === './livekit/callServer.js') {
      return {
        startCallServer: async () => {
          liveKitServerStartCalls += 1;
          return {
            port: 4545,
            url: 'http://127.0.0.1:4545',
          };
        },
        createLaunchSession: () => `launch-${nextLaunchSessionId++}`,
        disposeLaunchSession: () => {},
        stopCallServer: async () => {
          liveKitServerStopCalls += 1;
        },
      };
    }

    if (request === './runtimes/claudeCode/fileWatcher.js') {
      return {
        dismissedJsonlFiles: new Map<string, number>(),
        ensureProjectScan: () => {},
        isTrackedProjectDir: () => false,
        startExternalSessionScanning: () => null,
        startStaleExternalAgentCheck: () => null,
      };
    }

    if (request === '../claudeCode/transcriptWatcher.js') {
      return {
        claudeCodeTranscriptWatcher: {
          dismissedFiles: new Map<string, number>(),
          startFileWatching: () => {},
          readNewLines: () => {},
          ensureProjectScan: () => {},
          startExternalSessionScanning: () => null,
          startStaleExternalAgentCheck: () => null,
          isTrackedProjectDir: () => false,
          reassignAgentToFile: () => {},
        },
      };
    }

    if (request === './layoutPersistence.js') {
      return {
        readLayoutFromFile: () => null,
        watchLayoutFile: () => ({ dispose() {} }),
        writeLayoutToFile: () => {},
      };
    }

    if (request === './runtimes/shared/promptDelivery.js') {
      return {
        async deliverPromptToAgent(
          agent: AgentState,
          prompt: string,
          source: 'typed' | 'voice' | 'remote-user',
        ) {
          deliveredPrompts.push({
            runtimeId: agent.runtimeId,
            hasTerminal: !!agent.terminalRef,
            prompt,
            source,
            sessionId: agent.runtimeSession?.id,
            serverUrl: agent.runtimeSession?.serverUrl,
          });

          if (agent.terminalRef) {
            if (source !== 'remote-user') {
              agent.terminalRef.show();
            }
            agent.terminalRef.sendText(prompt);
            return;
          }

          const response = await fetch(
            `${agent.runtimeSession?.serverUrl}/session/${agent.runtimeSession?.id}/message`,
            {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ parts: [{ type: 'text', text: prompt }] }),
            },
          );

          if (!response.ok) {
            throw new Error(`OpenCode request failed: ${response.status} ${response.statusText}`);
          }
        },
      };
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const { PixelAgentsViewProvider } = await import('./PixelAgentsViewProvider.js');

    await run('waits for async restore before sending existing agents', async () => {
      restoreAgentFactory = createAgent;
      getProjectDirPathCalls.length = 0;
      existingAgentSnapshots.length = 0;
      releaseRestore = null;
      sendExistingAgentsImpl = (agents) => {
        existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
      };

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      const readyPromise = emit({ type: 'webviewReady' });
      await Promise.resolve();

      assert.equal(existingAgentSnapshots.length, 0);
      assert.ok(releaseRestore, 'restore should have started');

      const restore = releaseRestore as (() => void) | null;
      assert.ok(restore, 'restore resolver should be captured');
      restore();
      await readyPromise;
      await Promise.resolve();

      assert.deepEqual(existingAgentSnapshots, [[7]]);
    });

    await run(
      'does not start transcript project scanning on webviewReady in OpenCode presence-first mode',
      async () => {
        restoreAgentFactory = createPresenceFirstOpenCodeAgent;
        getProjectDirPathCalls.length = 0;
        existingAgentSnapshots.length = 0;
        releaseRestore = null;
        sendExistingAgentsImpl = (agents) => {
          existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
        };

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        const readyPromise = emit({ type: 'webviewReady' });
        await Promise.resolve();

        const restore = releaseRestore as (() => void) | null;
        assert.ok(restore, 'restore resolver should be captured');
        restore();
        await readyPromise;

        assert.deepEqual(getProjectDirPathCalls, []);

        provider.dispose();
      },
    );

    restoreAgentFactory = createAgent;

    await run('attaches live OpenCode activity transport for restored agents', async () => {
      existingAgentSnapshots.length = 0;
      releaseRestore = null;
      sendExistingAgentsImpl = (agents) => {
        existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
      };

      const fetchCalls: string[] = [];
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        fetchCalls.push(url);

        const encoder = new TextEncoder();
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('data: {"type":"session.waiting"}\n\n'));
            controller.close();
          },
        });

        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          body,
        } as Response;
      }) as typeof fetch;

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      const readyPromise = emit({ type: 'webviewReady' });
      await Promise.resolve();

      const restore = releaseRestore as (() => void) | null;
      assert.ok(restore, 'restore resolver should be captured');
      restore();
      await readyPromise;
      await Promise.resolve();
      await Promise.resolve();

      assert.ok(fetchCalls.length >= 1);
      assert.ok(fetchCalls.every((url) => url === 'http://127.0.0.1:4096/event'));
      assert.ok(
        webview.postedMessages.some(
          (message) =>
            message.type === 'agentStatus' && message.id === 7 && message.status === 'waiting',
        ),
      );

      provider.dispose();
      globalThis.fetch = originalFetch;
    });

    await run(
      'attaches live OpenCode activity transport using the workspace-scoped SSE endpoint',
      async () => {
        existingAgentSnapshots.length = 0;
        releaseRestore = null;
        sendExistingAgentsImpl = (agents) => {
          existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
        };

        const fetchCalls: string[] = [];
        globalThis.fetch = (async (input: string | URL | Request) => {
          const url =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          fetchCalls.push(url);

          const encoder = new TextEncoder();
          const body = new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  'data: {"type":"session.waiting","properties":{"sessionID":"session-1"}}\n\n',
                ),
              );
              controller.close();
            },
          });

          return {
            ok: true,
            status: 200,
            statusText: 'OK',
            body,
          } as Response;
        }) as typeof fetch;

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        const readyPromise = emit({ type: 'webviewReady' });
        await Promise.resolve();

        const restore = releaseRestore as (() => void) | null;
        assert.ok(restore, 'restore resolver should be captured');
        restore();
        await readyPromise;
        await Promise.resolve();
        await Promise.resolve();

        assert.ok(fetchCalls.length >= 1);
        assert.ok(fetchCalls.every((url) => url === 'http://127.0.0.1:4096/event'));
        assert.ok(
          webview.postedMessages.some(
            (message) =>
              message.type === 'agentStatus' && message.id === 7 && message.status === 'waiting',
          ),
        );

        provider.dispose();
        globalThis.fetch = originalFetch;
      },
    );

    await run('parses CRLF-delimited SSE frames from OpenCode activity transport', async () => {
      existingAgentSnapshots.length = 0;
      releaseRestore = null;
      sendExistingAgentsImpl = (agents) => {
        existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
      };

      globalThis.fetch = (async () => {
        const encoder = new TextEncoder();
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('data: {"type":"session.waiting"}\r\n\r\n'));
            controller.close();
          },
        });

        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          body,
        } as Response;
      }) as typeof fetch;

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      const readyPromise = emit({ type: 'webviewReady' });
      await Promise.resolve();

      const restore = releaseRestore as (() => void) | null;
      assert.ok(restore, 'restore resolver should be captured');
      restore();
      await readyPromise;
      await Promise.resolve();
      await Promise.resolve();

      assert.ok(
        webview.postedMessages.some(
          (message) =>
            message.type === 'agentStatus' && message.id === 7 && message.status === 'waiting',
        ),
      );

      provider.dispose();
      globalThis.fetch = originalFetch;
    });

    await run('routes openAgent through the OpenCode runtime path', async () => {
      launchNewTerminalCalls.length = 0;
      launchRuntimeTerminalCalls.length = 0;
      deliveredPrompts.length = 0;
      launchRuntimeTerminalError = null;
      warningMessages.length = 0;
      errorMessages.length = 0;
      sendExistingAgentsImpl = (agents) => {
        existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
      };

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      await emit({
        type: 'openAgent',
        folderPath: '/tmp/alternate',
        bypassPermissions: true,
      });

      assert.deepEqual(launchNewTerminalCalls, []);
      assert.deepEqual(launchRuntimeTerminalCalls, [
        {
          runtimeId: 'opencode',
          folderPath: '/tmp/alternate',
          bypassPermissions: true,
        },
      ]);
    });

    await run(
      'delivers typed prompts to terminal-backed agents through the unified seam',
      async () => {
        deliveredPrompts.length = 0;

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        const shownTexts: string[] = [];
        const terminalAgent = createAgent(40);
        terminalAgent.runtimeId = 'claude-code';
        terminalAgent.terminalRef = {
          show() {
            shownTexts.push('show');
          },
          sendText(text: string) {
            shownTexts.push(text);
          },
        } as AgentState['terminalRef'];
        provider.agents.set(40, terminalAgent);

        await emit({ type: 'sendInput', id: 40, text: 'terminal prompt' });

        assert.deepEqual(deliveredPrompts, [
          {
            runtimeId: 'claude-code',
            hasTerminal: true,
            prompt: 'terminal prompt',
            source: 'typed',
            sessionId: 'session-1',
            serverUrl: 'http://127.0.0.1:4096',
          },
        ]);
        assert.deepEqual(shownTexts, ['show', 'terminal prompt']);

        provider.dispose();
      },
    );

    await run(
      'delivers prompts to OpenCode agents through the session message endpoint',
      async () => {
        deliveredPrompts.length = 0;
        const fetchCalls: Array<{ url: string; method: string | undefined; body: string }> = [];
        globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
          const url =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          fetchCalls.push({
            url,
            method: init?.method,
            body: typeof init?.body === 'string' ? init.body : '',
          });
          return {
            ok: true,
            status: 200,
            statusText: 'OK',
            async json() {
              return {};
            },
          } as Response;
        }) as typeof fetch;

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        const openCodeAgent = createPresenceFirstOpenCodeAgent(41);
        provider.agents.set(41, openCodeAgent);

        await emit({ type: 'sendInput', id: 41, text: 'remote prompt' });

        assert.deepEqual(deliveredPrompts, [
          {
            runtimeId: 'opencode',
            hasTerminal: false,
            prompt: 'remote prompt',
            source: 'typed',
            sessionId: 'session-1',
            serverUrl: 'http://127.0.0.1:4096',
          },
        ]);
        assert.deepEqual(fetchCalls, [
          {
            url: 'http://127.0.0.1:4096/session/session-1/message',
            method: 'POST',
            body: JSON.stringify({ parts: [{ type: 'text', text: 'remote prompt' }] }),
          },
        ]);

        provider.dispose();
        globalThis.fetch = originalFetch;
      },
    );

    await run('passes voice-origin prompts through the shared delivery seam', async () => {
      deliveredPrompts.length = 0;

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      const openCodeAgent = createPresenceFirstOpenCodeAgent(42);
      provider.agents.set(42, openCodeAgent);

      await emit({ type: 'sendInput', id: 42, text: 'voice prompt', source: 'voice' });

      assert.deepEqual(deliveredPrompts, [
        {
          runtimeId: 'opencode',
          hasTerminal: false,
          prompt: 'voice prompt',
          source: 'voice',
          sessionId: 'session-1',
          serverUrl: 'http://127.0.0.1:4096',
        },
      ]);

      provider.dispose();
    });

    await run('creates an in-process collab room and publishes the current snapshot', async () => {
      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);
      provider.agents.set(70, createAgent(70));

      await emit({ type: 'collabCreateRoom' });

      assert.ok(
        webview.postedMessages.some(
          (message) =>
            message.type === 'collabRoomState' &&
            message.roomId === 'room-host' &&
            message.role === 'host',
        ),
      );
      assert.ok(
        webview.postedMessages.some(
          (message) =>
            message.type === 'collabRoomSnapshot' &&
            message.roomId === 'room-host' &&
            Array.isArray(message.participants),
        ),
      );

      provider.dispose();
    });

    await run('starts and stops the local collab backend from the webview', async () => {
      startCollabServerImpl = async () => {
        collabServerStartCalls += 1;
        return {
          host: '127.0.0.1',
          port: 8787,
          stop: async () => {
            collabServerStopCalls += 1;
          },
        };
      };
      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      await emit({ type: 'startLocalCollabServer' });

      assert.deepEqual(webview.postedMessages[webview.postedMessages.length - 1], {
        type: 'localCollabServerStatus',
        status: 'running',
        backendUrl: 'http://127.0.0.1:8787',
      });
      assert.equal(collabServerStartCalls, 1);

      await emit({ type: 'stopLocalCollabServer' });

      assert.deepEqual(webview.postedMessages[webview.postedMessages.length - 1], {
        type: 'localCollabServerStatus',
        status: 'stopped',
        backendUrl: null,
      });
      assert.equal(collabServerStopCalls, 1);

      provider.dispose();
    });

    await run(
      'does not start the local collab backend twice while startup is in flight',
      async () => {
        collabServerStartCalls = 0;
        collabServerStopCalls = 0;
        let resolveStart:
          | ((value: { host: string; port: number; stop: () => Promise<void> }) => void)
          | null = null;
        startCollabServerImpl = async () => {
          collabServerStartCalls += 1;
          return await new Promise<{ host: string; port: number; stop: () => Promise<void> }>(
            (resolve) => {
              resolveStart = resolve;
            },
          );
        };

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        const firstStart = emit({ type: 'startLocalCollabServer' });
        const secondStart = emit({ type: 'startLocalCollabServer' });
        await Promise.resolve();

        assert.equal(collabServerStartCalls, 1);
        const startResolver = resolveStart as
          | ((value: { host: string; port: number; stop: () => Promise<void> }) => void)
          | null;
        if (!startResolver) {
          throw new Error('start resolver should be captured');
        }

        startResolver({
          host: '127.0.0.1',
          port: 8787,
          stop: async () => {
            collabServerStopCalls += 1;
          },
        });
        await Promise.all([firstStart, secondStart]);

        assert.deepEqual(webview.postedMessages[webview.postedMessages.length - 1], {
          type: 'localCollabServerStatus',
          status: 'running',
          backendUrl: 'http://127.0.0.1:8787',
        });

        provider.dispose();
        startCollabServerImpl = async () => {
          collabServerStartCalls += 1;
          return {
            host: '127.0.0.1',
            port: 8787,
            stop: async () => {
              collabServerStopCalls += 1;
            },
          };
        };
      },
    );

    await run('joins an in-process collab room as a guest', async () => {
      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      await emit({ type: 'collabJoinRoom', roomId: 'room-host' });

      assert.ok(
        webview.postedMessages.some(
          (message) =>
            message.type === 'collabRoomState' &&
            message.roomId === 'room-host' &&
            message.role === 'guest',
        ),
      );
      assert.ok(
        webview.postedMessages.some(
          (message) =>
            message.type === 'collabRoomSnapshot' &&
            message.roomId === 'room-host' &&
            Array.isArray(message.participants) &&
            typeof message.snapshot === 'object' &&
            message.snapshot !== null,
        ),
      );

      provider.dispose();
    });

    await run('builds invite metadata from the stable room identity', async () => {
      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      await emit({ type: 'collabCreateRoom' });

      const roomState = webview.postedMessages.find(
        (message) => message.type === 'collabRoomState',
      ) as Message | undefined;
      const invite = roomState?.invite as
        | { roomId?: string; inviteCode?: string; shareText?: string }
        | undefined;
      assert.equal(invite?.roomId, roomState?.roomId);
      assert.equal(invite?.inviteCode, roomState?.roomId);
      assert.match(
        invite?.shareText ?? '',
        /no collaboration backend is configured for this room yet/i,
      );

      provider.dispose();
    });

    await run('rebuilds the active collab room when the backend settings change', async () => {
      useRealCollabServer = true;
      const { startCollabServer } = await import('./collab/server.js');
      const server = await startCollabServer({ port: 0 });
      try {
        const backendUrl = `http://127.0.0.1:${server.port}`;
        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);
        provider.agents.set(70, createAgent(70));

        await emit({ type: 'collabCreateRoom' });
        webview.postedMessages.length = 0;

        await emit({
          type: 'saveSettings',
          settings: {
            collab: {
              mode: 'internet',
              backendUrl,
            },
          },
        });

        const roomState = webview.postedMessages.find(
          (message) => message.type === 'collabRoomState',
        ) as Message | undefined;
        assert.equal(roomState?.roomId, 'room-host');
        assert.equal(roomState?.role, 'host');
        assert.deepEqual(roomState?.invite, {
          roomId: 'room-host',
          inviteCode: 'room-host',
          shareTarget: 'room',
          backendUrl,
          shareText: `Pixel Agents collaboration invite\nRoom: room-host\nBackend: ${backendUrl}`,
        });
        assert.ok(
          webview.postedMessages.some(
            (message) =>
              message.type === 'collabRoomSnapshot' &&
              message.roomId === 'room-host' &&
              typeof message.snapshot === 'object' &&
              message.snapshot !== null,
          ),
        );

        provider.dispose();
      } finally {
        useRealCollabServer = false;
        await server.stop();
      }
    });

    await run('redeems a setup token and returns sanitized livekit status', async () => {
      persistedConfig = {
        externalAssetDirectories: [],
        collab: undefined,
        livekit: undefined,
        speech: undefined,
      };

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      await emit({
        type: 'saveSettings',
        settings: {
          setupToken: validSetupToken,
        },
      });

      const settingsLoaded = webview.postedMessages.find(
        (message) => message.type === 'settingsLoaded',
      );

      assert.deepEqual(persistedConfig.collab, {
        mode: 'internet',
        backendUrl: 'https://collab.example.test',
        invite: {
          roomId: 'room-1234',
          expiresAt: '2026-04-08T12:00:00.000Z',
          signature: 'sig',
        },
      });
      assert.deepEqual(persistedConfig.livekit, {
        serverUrl: 'wss://livekit.example.test',
        source: 'setup-token',
      });
      assert.equal(JSON.stringify(persistedConfig).includes('setupToken'), false);
      assert.deepEqual(settingsLoaded?.livekit, {
        configured: true,
        source: 'setup-token',
        serverUrl: 'wss://livekit.example.test',
      });

      provider.dispose();
    });

    await run('redeems a setup token without hosted livekit metadata', async () => {
      persistedConfig = {
        externalAssetDirectories: [],
        collab: undefined,
        livekit: undefined,
        speech: undefined,
      };

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      await emit({
        type: 'saveSettings',
        settings: {
          setupToken: validSetupTokenWithoutLiveKit,
        },
      });

      const settingsLoaded = webview.postedMessages.find(
        (message) => message.type === 'settingsLoaded',
      );

      assert.deepEqual(persistedConfig.collab, {
        mode: 'internet',
        backendUrl: 'https://collab.example.test',
        invite: {
          roomId: 'room-5678',
          expiresAt: '2026-04-08T13:00:00.000Z',
          signature: 'sig-2',
        },
      });
      assert.equal(persistedConfig.livekit, undefined);
      assert.equal(
        (settingsLoaded as { collab?: { setupTokenResult?: string } } | undefined)?.collab
          ?.setupTokenResult,
        'success',
      );
      assert.deepEqual(settingsLoaded?.livekit, { configured: false });

      provider.dispose();
    });

    await run(
      'reports setup-token apply failure without clearing the previous persisted livekit config',
      async () => {
        persistedConfig = {
          externalAssetDirectories: [],
          collab: {
            mode: 'internet',
            backendUrl: 'https://collab.example.test',
          },
          livekit: {
            apiKey: 'lk-api',
            apiSecret: 'lk-secret',
            serverUrl: 'wss://livekit.example.test',
          },
          speech: undefined,
        };

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);
        releaseRestore = null;
        const readyPromise = emit({ type: 'webviewReady' });
        await Promise.resolve();
        const restore = releaseRestore as (() => void) | null;
        assert.ok(restore, 'restore resolver should be captured');
        restore();
        await readyPromise;
        webview.postedMessages.length = 0;

        await emit({
          type: 'saveSettings',
          settings: {
            setupToken: 'pa_setup_v1_invalid',
          },
        });

        const settingsLoadedMessages = webview.postedMessages.filter(
          (message) => message.type === 'settingsLoaded',
        );
        const settingsLoaded = settingsLoadedMessages[settingsLoadedMessages.length - 1];

        assert.deepEqual(persistedConfig.livekit, {
          apiKey: 'lk-api',
          apiSecret: 'lk-secret',
          serverUrl: 'wss://livekit.example.test',
        });
        assert.deepEqual(settingsLoaded?.livekit, {
          configured: true,
          source: 'manual',
          serverUrl: 'wss://livekit.example.test',
        });
        assert.equal(
          (settingsLoaded as { collab?: { setupTokenResult?: string } } | undefined)?.collab
            ?.setupTokenResult,
          'error',
        );
        assert.match(
          errorMessages[errorMessages.length - 1] ?? '',
          /(unsupported setup token version|invalid setup token)/i,
        );

        provider.dispose();
      },
    );

    await run(
      'preserves setup-token livekit config when advanced settings save sends incomplete manual fields',
      async () => {
        persistedConfig = {
          externalAssetDirectories: [],
          collab: undefined,
          livekit: undefined,
          speech: undefined,
        };

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        await emit({
          type: 'saveSettings',
          settings: {
            setupToken: validSetupToken,
          },
        });

        await emit({
          type: 'saveSettings',
          settings: {
            collab: {
              mode: 'local',
              backendUrl: 'http://127.0.0.1:8787',
            },
            livekit: {
              manual: {
                apiKey: '',
                apiSecret: '',
                serverUrl: 'wss://livekit.example.test',
              },
            },
          },
        });

        const settingsLoadedMessages = webview.postedMessages.filter(
          (message) => message.type === 'settingsLoaded',
        );
        const settingsLoaded = settingsLoadedMessages[settingsLoadedMessages.length - 1];

        assert.deepEqual(persistedConfig.collab, {
          mode: 'local',
          backendUrl: 'http://127.0.0.1:8787',
        });
        assert.deepEqual(persistedConfig.livekit, {
          serverUrl: 'wss://livekit.example.test',
          source: 'setup-token',
        });
        assert.deepEqual(settingsLoaded?.livekit, {
          configured: true,
          source: 'setup-token',
          serverUrl: 'wss://livekit.example.test',
        });

        provider.dispose();
      },
    );

    await run(
      'restores setup-token livekit source when bootstrapping from persisted config',
      async () => {
        persistedConfig = {
          externalAssetDirectories: [],
          collab: {
            mode: 'internet',
            backendUrl: 'https://collab.example.test',
          },
          livekit: {
            apiKey: 'lk-api',
            apiSecret: 'lk-secret',
            serverUrl: 'wss://livekit.example.test',
            source: 'setup-token',
          },
          speech: undefined,
        };

        const globalState = createMemento();
        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState,
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        await emit({
          type: 'saveSettings',
          settings: {
            setupToken: validSetupToken,
          },
        });

        const reloadedWebview = createWebview();
        const reloadedProvider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState,
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        reloadedProvider.resolveWebviewView({ webview: reloadedWebview.webview } as any);
        releaseRestore = null;
        const readyPromise = reloadedWebview.emit({ type: 'webviewReady' });
        await Promise.resolve();
        const restore = releaseRestore as (() => void) | null;
        assert.ok(restore, 'restore resolver should be captured');
        restore();
        await readyPromise;

        const settingsLoaded = reloadedWebview.webview.postedMessages.find(
          (message) => message.type === 'settingsLoaded',
        );

        assert.deepEqual(settingsLoaded?.livekit, {
          configured: true,
          source: 'setup-token',
          serverUrl: 'wss://livekit.example.test',
        });
        assert.equal(JSON.stringify(persistedConfig).includes('setupToken'), false);

        provider.dispose();
        reloadedProvider.dispose();
      },
    );

    await run('republishes host call readiness after livekit settings are saved', async () => {
      persistedConfig = {
        externalAssetDirectories: [],
        collab: undefined,
        livekit: undefined,
        speech: undefined,
      };

      const hostWebview = createWebview();
      const hostProvider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      hostProvider.resolveWebviewView({ webview: hostWebview.webview } as any);

      await hostWebview.emit({ type: 'collabCreateRoom' });
      hostWebview.webview.postedMessages.length = 0;

      await hostWebview.emit({
        type: 'saveSettings',
        settings: {
          livekit: {
            apiKey: 'API123',
            apiSecret: 'secret-123',
            serverUrl: 'wss://livekit.example.test',
          },
        },
      });

      assert.ok(
        hostWebview.webview.postedMessages.some(
          (message) => message.type === 'liveKitCallStatus' && message.readiness === 'host-ready',
        ),
      );

      hostProvider.dispose();
    });

    await run(
      'forwards room snapshot and event messages to the webview on guest join',
      async () => {
        console.log('STEP host createWebview');
        const hostWebview = createWebview();
        console.log('STEP host provider construct');
        const hostProvider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        console.log('STEP host resolve');
        hostProvider.resolveWebviewView({ webview: hostWebview.webview } as any);
        console.log('STEP host set agent');
        hostProvider.agents.set(88, createPresenceFirstOpenCodeAgent(88));
        console.log('STEP host create room emit');
        await hostWebview.emit({ type: 'collabCreateRoom' });

        console.log('STEP guest createWebview');
        const { webview, emit } = createWebview();
        console.log('STEP guest provider construct');
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        console.log('STEP guest resolve');
        provider.resolveWebviewView({ webview } as any);

        console.log('STEP guest join room emit');
        await emit({ type: 'collabJoinRoom', roomId: 'room-host' });
        console.log('STEP host post agentStatus via wrapped webview');
        await (
          hostProvider as unknown as {
            roomAwareWebview?: { postMessage(message: Message): Promise<boolean> };
          }
        ).roomAwareWebview?.postMessage({
          type: 'agentStatus',
          id: 88,
          status: 'waiting',
        });
        console.log('STEP assertions');

        assert.ok(
          webview.postedMessages.some(
            (message) =>
              message.type === 'collabRoomSnapshot' &&
              message.roomId === 'room-host' &&
              Array.isArray(message.participants) &&
              typeof message.snapshot === 'object' &&
              message.snapshot !== null,
          ),
        );
        console.log('STEP snapshot assertion passed');
        assert.ok(
          webview.postedMessages.some(
            (message) =>
              message.type === 'collabRoomEvent' &&
              message.roomId === 'room-host' &&
              JSON.stringify(message.event) ===
                JSON.stringify({ type: 'agentStatus', id: 88, status: 'waiting' }),
          ),
        );
        console.log('STEP event assertion passed');

        console.log('STEP guest dispose');
        provider.dispose();
        console.log('STEP host dispose');
        hostProvider.dispose();
        console.log('STEP disposes complete');
      },
    );

    await run(
      'host collab bootstrap is delivered through the room snapshot subscription path',
      async () => {
        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);
        provider.agents.set(89, createPresenceFirstOpenCodeAgent(89));

        await emit({ type: 'collabCreateRoom' });

        const roomSnapshots = webview.postedMessages.filter(
          (message) => message.type === 'collabRoomSnapshot',
        );
        assert.equal(roomSnapshots.length, 1);
        assert.deepEqual(roomSnapshots[0], {
          type: 'collabRoomSnapshot',
          roomId: 'room-host',
          participants: [{ id: 'host-user', label: 'Host User', role: 'host' }],
          snapshot: {
            agents: [
              {
                id: 89,
                runtimeId: 'opencode',
                status: 'active',
                statusDetail: undefined,
                isExternal: false,
                isWaiting: false,
                permissionSent: false,
                folderName: undefined,
                activeToolIds: [],
                activeSubagentToolIds: {},
              },
            ],
            layout: null,
          },
        });

        provider.dispose();
      },
    );

    await run('advertises the easy collab panel with local mode by default', async () => {
      persistedConfig = {
        externalAssetDirectories: [],
        collab: undefined,
        speech: undefined,
      };
      releaseRestore = null;
      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      const readyPromise = emit({ type: 'webviewReady' });
      await Promise.resolve();

      const restore = releaseRestore as (() => void) | null;
      assert.ok(restore, 'restore resolver should be captured');
      restore();
      await readyPromise;

      const settingsLoaded = webview.postedMessages.find(
        (message) => message.type === 'settingsLoaded',
      );
      assert.deepEqual(settingsLoaded?.capabilities, {
        collab: {
          rooms: true,
          chat: true,
          call: true,
        },
      });
      assert.deepEqual(settingsLoaded?.collab, undefined);

      provider.dispose();
    });

    await run('forwards guest shared prompts to the host room agent path', async () => {
      deliveredPrompts.length = 0;

      const hostWebview = createWebview();
      const hostProvider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      hostProvider.resolveWebviewView({ webview: hostWebview.webview } as any);
      hostProvider.agents.set(71, createPresenceFirstOpenCodeAgent(71));
      await hostWebview.emit({ type: 'collabCreateRoom' });

      const guestWebview = createWebview();
      const guestProvider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      guestProvider.resolveWebviewView({ webview: guestWebview.webview } as any);
      await guestWebview.emit({ type: 'collabJoinRoom', roomId: 'room-host' });
      await guestWebview.emit({
        type: 'sendInput',
        id: 71,
        text: 'shared prompt',
        source: 'typed',
        viaCollabHost: true,
      });

      assert.deepEqual(deliveredPrompts, [
        {
          runtimeId: 'opencode',
          hasTerminal: false,
          prompt: 'shared prompt',
          source: 'remote-user',
          sessionId: 'session-1',
          serverUrl: 'http://127.0.0.1:4096',
        },
      ]);

      guestProvider.dispose();
      hostProvider.dispose();
    });

    await run('relays room chat messages between collab participants', async () => {
      const hostWebview = createWebview();
      const hostProvider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      hostProvider.resolveWebviewView({ webview: hostWebview.webview } as any);
      await hostWebview.emit({ type: 'collabCreateRoom' });

      const guestWebview = createWebview();
      const guestProvider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      guestProvider.resolveWebviewView({ webview: guestWebview.webview } as any);
      await guestWebview.emit({ type: 'collabJoinRoom', roomId: 'room-host' });

      await guestWebview.emit({ type: 'sendChatMessage', channel: 'room', text: 'hello room' });

      assert.ok(
        hostWebview.webview.postedMessages.some(
          (message) =>
            message.type === 'chatMessage' &&
            message.channel === 'room' &&
            message.roomId === 'room-host' &&
            message.text === 'hello room',
        ),
      );

      guestProvider.dispose();
      hostProvider.dispose();
    });

    await run('publishes room call state changes and signals in-process', async () => {
      const hostWebview = createWebview();
      const hostProvider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      hostProvider.resolveWebviewView({ webview: hostWebview.webview } as any);
      await hostWebview.emit({ type: 'collabCreateRoom' });
      await hostWebview.emit({ type: 'callJoin', scope: 'room' });

      const guestWebview = createWebview();
      const guestProvider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      guestProvider.resolveWebviewView({ webview: guestWebview.webview } as any);
      await guestWebview.emit({ type: 'collabJoinRoom', roomId: 'room-host' });
      await guestWebview.emit({ type: 'callJoin', scope: 'room' });
      await guestWebview.emit({
        type: 'callSignal',
        scope: 'room',
        payload: { type: 'offer', sdp: 'fake-offer' },
      });

      assert.ok(
        hostWebview.webview.postedMessages.some(
          (message) =>
            message.type === 'callState' &&
            message.joined === true &&
            message.scope === 'room' &&
            message.roomId === 'room-host',
        ),
      );
      assert.ok(
        hostWebview.webview.postedMessages.some(
          (message) =>
            message.type === 'callSignal' &&
            message.scope === 'room' &&
            message.roomId === 'room-host' &&
            JSON.stringify(message.payload) ===
              JSON.stringify({ type: 'offer', sdp: 'fake-offer' }),
        ),
      );

      await guestWebview.emit({ type: 'callLeave' });

      assert.ok(
        guestWebview.webview.postedMessages.some(
          (message) =>
            message.type === 'callState' &&
            message.joined === false &&
            message.scope === 'room' &&
            message.roomId === 'room-host',
        ),
      );

      guestProvider.dispose();
      hostProvider.dispose();
    });

    await run(
      'accepts the toolbar LiveKit join request without explicit room metadata',
      async () => {
        liveKitGenerateTokenError = null;
        liveKitJoinRequests = [];
        managedTokenRequests = [];
        liveKitServerStartCalls = 0;
        liveKitServerStopCalls = 0;
        nextLaunchSessionId = 1;
        openedExternalPaths.length = 0;
        openExternalResult = true;

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        await emit({ type: 'joinLiveKitCall' });

        assert.equal(liveKitJoinRequests.length, 1);
        assert.equal(typeof liveKitJoinRequests[0]?.roomName, 'string');
        assert.ok((liveKitJoinRequests[0]?.roomName ?? '').length > 0);
        assert.equal(typeof liveKitJoinRequests[0]?.participantIdentity, 'string');
        assert.ok((liveKitJoinRequests[0]?.participantIdentity ?? '').length > 0);
        assert.equal(liveKitServerStartCalls, 1);
        assert.equal(openedExternalPaths.length, 1);
        assert.doesNotMatch(openedExternalPaths[0] ?? '', /token=/);
        assert.match(openedExternalPaths[0] ?? '', /launchId=/);
        assert.ok(
          webview.postedMessages.some(
            (message) =>
              message.type === 'liveKitCallStatus' &&
              message.status === 'waiting-for-launch' &&
              message.roomName === liveKitJoinRequests[0]?.roomName &&
              message.url === openedExternalPaths[0],
          ),
        );

        await emit({ type: 'leaveLiveKitCall' });

        assert.equal(liveKitServerStopCalls, 1);
        assert.ok(
          webview.postedMessages.some(
            (message) => message.type === 'liveKitCallStatus' && message.status === 'left',
          ),
        );

        provider.dispose();
      },
    );

    await run('posts an error when opening the LiveKit companion page fails', async () => {
      liveKitGenerateTokenError = null;
      liveKitJoinRequests = [];
      managedTokenRequests = [];
      liveKitServerStartCalls = 0;
      liveKitServerStopCalls = 0;
      nextLaunchSessionId = 1;
      openedExternalPaths.length = 0;
      openExternalResult = false;

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      await emit({ type: 'joinLiveKitCall' });

      assert.equal(liveKitJoinRequests.length, 1);
      assert.equal(liveKitServerStartCalls, 1);
      assert.equal(openedExternalPaths.length, 1);
      assert.doesNotMatch(openedExternalPaths[0] ?? '', /token=/);
      assert.match(openedExternalPaths[0] ?? '', /launchId=/);
      assert.ok(
        webview.postedMessages.some(
          (message) =>
            message.type === 'liveKitCallStatus' &&
            message.status === 'error' &&
            message.error === 'Failed to open LiveKit call in your browser.',
        ),
      );
      assert.ok(
        !webview.postedMessages.some(
          (message) => message.type === 'liveKitCallStatus' && message.status === 'joined',
        ),
      );

      provider.dispose();
      openExternalResult = true;
    });

    await run('reuses the collab room id for LiveKit when available', async () => {
      liveKitGenerateTokenError = null;
      liveKitJoinRequests = [];
      relayedTokenRequests = [];
      managedTokenRequests = [];
      liveKitServerStartCalls = 0;
      nextLaunchSessionId = 1;
      openedExternalPaths.length = 0;
      openExternalResult = true;

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);
      await emit({ type: 'collabCreateRoom' });

      liveKitJoinRequests = [];
      managedTokenRequests = [];
      openedExternalPaths.length = 0;

      await emit({ type: 'joinLiveKitCall' });

      assert.equal(managedTokenRequests.length, 1);
      assert.equal(managedTokenRequests[0]?.roomId, 'room-host');
      assert.equal(managedTokenRequests[0]?.callScope, 'room');
      assert.equal(liveKitJoinRequests.length, 0);
      assert.equal(openedExternalPaths.length, 1);
      assert.doesNotMatch(openedExternalPaths[0] ?? '', /token=/);
      assert.match(openedExternalPaths[0] ?? '', /launchId=/);
      assert.ok(
        webview.postedMessages.some(
          (message) =>
            message.type === 'liveKitCallStatus' &&
            message.status === 'waiting-for-launch' &&
            message.roomName === 'room-host',
        ),
      );

      provider.dispose();
    });

    await run(
      'guest room calls request a host-issued livekit token instead of minting locally',
      async () => {
        liveKitGenerateTokenError = null;
        liveKitJoinRequests = [];
        relayedTokenRequests = [];
        managedTokenRequests = [];
        liveKitServerStartCalls = 0;
        nextLaunchSessionId = 1;
        openedExternalPaths.length = 0;
        openExternalResult = true;

        const hostWebview = createWebview();
        const hostProvider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        hostProvider.resolveWebviewView({ webview: hostWebview.webview } as any);
        await hostWebview.emit({ type: 'collabCreateRoom' });

        const guestWebview = createWebview();
        const guestProvider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        guestProvider.resolveWebviewView({ webview: guestWebview.webview } as any);
        await guestWebview.emit({ type: 'collabJoinRoom', roomId: 'room-host' });

        liveKitJoinRequests = [];
        relayedTokenRequests = [];
        managedTokenRequests = [];
        openedExternalPaths.length = 0;

        await guestWebview.emit({
          type: 'joinLiveKitCall',
          participantIdentity: 'guest-user',
          participantName: 'Guest User',
        });

        assert.deepEqual(relayedTokenRequests, []);
        assert.deepEqual(managedTokenRequests, [
          {
            roomId: 'room-host',
            callScope: 'room',
            participantIdentity: 'guest-user',
            participantName: 'Guest User',
          },
        ]);
        assert.deepEqual(liveKitJoinRequests, []);
        assert.doesNotMatch(openedExternalPaths[0] ?? '', /token=/);
        assert.match(openedExternalPaths[0] ?? '', /launchId=/);

        guestProvider.dispose();
        hostProvider.dispose();
      },
    );

    await run(
      'guest can still use the manual livekit path for an explicit custom room',
      async () => {
        liveKitGenerateTokenError = null;
        liveKitJoinRequests = [];
        relayedTokenRequests = [];
        managedTokenRequests = [];
        liveKitServerStartCalls = 0;
        openedExternalPaths.length = 0;
        openExternalResult = true;

        const hostWebview = createWebview();
        const hostProvider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        hostProvider.resolveWebviewView({ webview: hostWebview.webview } as any);
        await hostWebview.emit({ type: 'collabCreateRoom' });

        const guestWebview = createWebview();
        const guestProvider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        guestProvider.resolveWebviewView({ webview: guestWebview.webview } as any);
        await guestWebview.emit({ type: 'collabJoinRoom', roomId: 'room-host' });

        await guestWebview.emit({
          type: 'joinLiveKitCall',
          roomName: 'manual-room',
          participantIdentity: 'guest-user',
        });

        assert.deepEqual(managedTokenRequests, []);
        assert.deepEqual(relayedTokenRequests, []);
        assert.deepEqual(liveKitJoinRequests, [
          {
            roomName: 'manual-room',
            participantIdentity: 'guest-user',
            participantName: undefined,
          },
        ]);

        guestProvider.dispose();
        hostProvider.dispose();
      },
    );

    await run(
      'posts speechBridgeTranscript after a successful speech transcription request',
      async () => {
        persistedConfig = {
          externalAssetDirectories: [],
          speech: { enabled: true, bridgeUrl: 'http://127.0.0.1:4100' },
        };
        speechBridgeTranscript = 'Bridge transcript';
        speechBridgeError = null;

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        await emit({ type: 'requestSpeechTranscription' });

        assert.ok(
          webview.postedMessages.some(
            (message) =>
              message.type === 'speechBridgeTranscript' &&
              message.transcript === 'Bridge transcript',
          ),
        );

        provider.dispose();
      },
    );

    await run('bootstraps speech bridge settings from launch command config', async () => {
      persistedConfig = {
        externalAssetDirectories: [],
        speech: {
          enabled: true,
          launchCommand: 'handy-bridge --serve',
          autoConnect: true,
        },
      };
      releaseRestore = null;

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      const readyPromise = emit({ type: 'webviewReady' });
      await Promise.resolve();

      const restore = releaseRestore as (() => void) | null;
      assert.ok(restore, 'restore resolver should be captured');
      restore();
      await readyPromise;

      const settingsLoaded = webview.postedMessages.find(
        (message) => message.type === 'settingsLoaded',
      );
      assert.deepEqual(settingsLoaded?.speechBridge, {
        configured: true,
        enabled: true,
        autoConnect: true,
        launchCommand: 'handy-bridge --serve',
        resolvedBridgeUrl: 'http://127.0.0.1:4100',
        status: 'configured',
        launched: false,
      });

      provider.dispose();
    });

    await run('posts speechBridgeError after a failed speech transcription request', async () => {
      persistedConfig = {
        externalAssetDirectories: [],
        speech: { enabled: true, bridgeUrl: 'http://127.0.0.1:4100' },
      };
      speechBridgeError = new Error('Bridge offline');

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      await emit({ type: 'requestSpeechTranscription' });

      assert.ok(
        webview.postedMessages.some(
          (message) =>
            message.type === 'speechBridgeError' &&
            message.stage === 'transcribe' &&
            message.message === 'Bridge offline',
        ),
      );

      provider.dispose();
      speechBridgeError = null;
    });

    await run(
      'shows an actionable VS Code error when OpenCode is missing on the default launch path',
      async () => {
        launchNewTerminalCalls.length = 0;
        launchRuntimeTerminalCalls.length = 0;
        launchRuntimeTerminalError = new Error('spawn opencode ENOENT');
        warningMessages.length = 0;
        errorMessages.length = 0;

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        await emit({ type: 'openAgent' });

        assert.deepEqual(errorMessages, [
          'Pixel Agents: OpenCode CLI not found. Install `opencode` and make sure it is available on your PATH, then try again.',
        ]);
        assert.deepEqual(warningMessages, []);
        assert.equal(provider.agents.size, 0);
        assert.equal(
          webview.postedMessages.some((message) => message.type === 'agentCreated'),
          false,
        );

        launchRuntimeTerminalError = null;
      },
    );

    await run(
      'shows an actionable VS Code warning when OpenCode server startup fails on the default launch path',
      async () => {
        launchNewTerminalCalls.length = 0;
        launchRuntimeTerminalCalls.length = 0;
        launchRuntimeTerminalError = new Error(
          'Timed out waiting for OpenCode server at http://127.0.0.1:4123',
        );
        warningMessages.length = 0;
        errorMessages.length = 0;

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        await emit({ type: 'openAgent' });

        assert.deepEqual(warningMessages, [
          'Pixel Agents: OpenCode failed to start for this workspace. Run `opencode serve` in the folder to inspect the startup error, then try again.',
        ]);
        assert.deepEqual(errorMessages, []);
        assert.equal(provider.agents.size, 0);
        assert.equal(
          webview.postedMessages.some((message) => message.type === 'agentCreated'),
          false,
        );

        launchRuntimeTerminalError = null;
      },
    );

    await run(
      'shows the same actionable OpenCode warning for the explicit command-palette provider entrypoint',
      async () => {
        launchNewTerminalCalls.length = 0;
        launchRuntimeTerminalCalls.length = 0;
        launchRuntimeTerminalError = new Error(
          'Timed out waiting for OpenCode server at http://127.0.0.1:4123',
        );
        warningMessages.length = 0;
        errorMessages.length = 0;

        const { webview } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        await (
          provider as unknown as {
            createOpenCodeAgentForCommand(): Promise<void>;
          }
        ).createOpenCodeAgentForCommand();

        assert.deepEqual(warningMessages, [
          'Pixel Agents: OpenCode failed to start for this workspace. Run `opencode serve` in the folder to inspect the startup error, then try again.',
        ]);
        assert.deepEqual(errorMessages, []);
        assert.equal(provider.agents.size, 0);
        assert.equal(
          webview.postedMessages.some((message) => message.type === 'agentCreated'),
          false,
        );

        launchRuntimeTerminalError = null;
      },
    );

    await run('shows an actionable VS Code error when bundled asset bootstrap fails', async () => {
      loadDefaultLayoutImpl = () => {
        throw new Error('broken bundled default layout');
      };
      loadFurnitureAssetsImpl = async () => null;
      releaseRestore = null;
      warningMessages.length = 0;
      errorMessages.length = 0;

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      const readyPromise = emit({ type: 'webviewReady' });
      await Promise.resolve();

      const restore = releaseRestore as (() => void) | null;
      assert.ok(restore, 'restore resolver should be captured');
      restore();
      await readyPromise;
      await Promise.resolve();

      assert.deepEqual(errorMessages, [
        'Pixel Agents: Failed to load bundled assets for the panel. Reinstall or rebuild the extension, then reload the window.',
      ]);
      assert.deepEqual(warningMessages, []);
      assert.equal(
        webview.postedMessages.some(
          (message) =>
            message.type === 'bootstrapFailed' &&
            message.message ===
              'Pixel Agents: Failed to load bundled assets for the panel. Reinstall or rebuild the extension, then reload the window.',
        ),
        true,
      );

      provider.dispose();
      loadDefaultLayoutImpl = () => null;
    });

    await run(
      'shows an actionable VS Code error when a required bundled asset is missing',
      async () => {
        const bundledAssetsDir = `${tempExtensionDir}/dist/assets`;
        fs.mkdirSync(bundledAssetsDir, { recursive: true });
        loadDefaultLayoutImpl = () => ({ version: 1, cols: 1, rows: 1, tiles: [] });
        loadCharacterSpritesImpl = async () => null;
        loadFloorTilesImpl = async () => ({ sprites: [] });
        loadWallTilesImpl = async () => ({ sets: [] });
        loadFurnitureAssetsImpl = async () => ({ catalog: [], sprites: new Map() });
        releaseRestore = null;
        warningMessages.length = 0;
        errorMessages.length = 0;

        try {
          const { webview, emit } = createWebview();
          const provider = new PixelAgentsViewProvider({
            extensionUri: { fsPath: tempExtensionDir },
            extension: { packageJSON: { version: '1.0.0' } },
            globalState: createMemento(),
            workspaceState: createMemento(),
          } as ExtensionContextStub as unknown as ConstructorParameters<
            typeof PixelAgentsViewProvider
          >[0]);

          provider.resolveWebviewView({ webview } as any);

          const readyPromise = emit({ type: 'webviewReady' });
          await Promise.resolve();

          const restore = releaseRestore as (() => void) | null;
          assert.ok(restore, 'restore resolver should be captured');
          restore();
          await readyPromise;
          await Promise.resolve();

          assert.deepEqual(errorMessages, [
            'Pixel Agents: Failed to load bundled assets for the panel. Reinstall or rebuild the extension, then reload the window.',
          ]);
          assert.deepEqual(warningMessages, []);
          assert.equal(
            webview.postedMessages.some(
              (message) =>
                message.type === 'bootstrapFailed' &&
                message.message ===
                  'Pixel Agents: Failed to load bundled assets for the panel. Reinstall or rebuild the extension, then reload the window.',
            ),
            true,
          );

          provider.dispose();
        } finally {
          fs.rmSync(bundledAssetsDir, { recursive: true, force: true });
          loadDefaultLayoutImpl = () => null;
          loadCharacterSpritesImpl = async () => null;
          loadFloorTilesImpl = async () => null;
          loadWallTilesImpl = async () => null;
          loadFurnitureAssetsImpl = async () => null;
        }
      },
    );

    await run(
      'shows an actionable VS Code warning when an external asset directory only loads partially',
      async () => {
        persistedConfig = { externalAssetDirectories: [], speech: undefined };
        openDialogResult = [{ fsPath: '/tmp/external-pack' }];
        sendAssetsToWebviewCalls = [];
        loadDefaultLayoutImpl = () => null;
        loadFurnitureAssetsImpl = async (workspaceRoot: string) => {
          if (workspaceRoot === tempExtensionDir) {
            return {
              catalog: [],
              sprites: new Map(),
            };
          }
          if (workspaceRoot === '/tmp/external-pack') {
            return {
              catalog: [],
              sprites: new Map(),
              warnings: ['manifest.json could not be parsed'],
            };
          }
          return null;
        };
        warningMessages.length = 0;
        errorMessages.length = 0;
        releaseRestore = null;

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);
        const readyPromise = emit({ type: 'webviewReady' });
        await Promise.resolve();

        const restore = releaseRestore as (() => void) | null;
        assert.ok(restore, 'restore resolver should be captured');
        restore();
        await readyPromise;
        await Promise.resolve();

        await emit({ type: 'addExternalAssetDirectory' });

        assert.deepEqual(warningMessages, [
          'Pixel Agents: Some assets in external directory `/tmp/external-pack` could not be loaded. Check manifest.json and PNG files in that folder, then reload the asset directory.',
        ]);
        assert.deepEqual(errorMessages, []);
        assert.deepEqual(persistedConfig.externalAssetDirectories, ['/tmp/external-pack']);
        assert.equal(sendAssetsToWebviewCalls.length, 1);

        provider.dispose();
        openDialogResult = undefined;
      },
    );

    await run('uses the same OpenCode runtime path for explicit provider entrypoints', async () => {
      launchNewTerminalCalls.length = 0;
      launchRuntimeTerminalCalls.length = 0;
      openCodeSubscribeCalls.length = 0;
      subscribeBeforeLaunchResolved = false;
      launchRuntimeTerminalResolved = false;
      sendExistingAgentsImpl = (agents) => {
        existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
      };

      const activityTransport: OpenCodeActivityTransport = {
        async subscribe(serverUrl, sessionId) {
          openCodeSubscribeCalls.push({ serverUrl, sessionId });
          subscribeBeforeLaunchResolved = !launchRuntimeTerminalResolved;
          return { dispose() {} };
        },
      };
      const originalCreateActivityManager = getRuntimeAdapterById('opencode').createActivityManager;
      getRuntimeAdapterById('opencode').createActivityManager = () => ({
        has: () => false,
        async attach(agent) {
          if (agent.runtimeSession?.serverUrl && agent.runtimeSession.id) {
            await activityTransport.subscribe(
              agent.runtimeSession.serverUrl,
              agent.runtimeSession.id,
              agent.projectDir,
              () => {},
            );
          }
        },
        async attachAll(agents) {
          await Promise.all([...agents].map((agent) => this.attach(agent)));
        },
        dispose() {},
        disposeAll() {},
      });

      try {
        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        await provider.createOpenCodeAgent('/tmp/command-path');

        assert.deepEqual(launchNewTerminalCalls, []);
        assert.deepEqual(launchRuntimeTerminalCalls, [
          {
            runtimeId: 'opencode',
            folderPath: '/tmp/command-path',
            bypassPermissions: false,
          },
        ]);
        assert.deepEqual(openCodeSubscribeCalls, [
          {
            serverUrl: 'http://127.0.0.1:4096',
            sessionId: 'session-1',
          },
        ]);
        assert.equal(subscribeBeforeLaunchResolved, true);
      } finally {
        getRuntimeAdapterById('opencode').createActivityManager = originalCreateActivityManager;
      }
    });

    await run('disposes runtime activity before removing a tracked agent', async () => {
      const steps: string[] = [];
      const originalCreateActivityManager = getRuntimeAdapterById('opencode').createActivityManager;
      getRuntimeAdapterById('opencode').createActivityManager = () => ({
        has: () => false,
        async attach() {},
        async attachAll() {},
        dispose(agentId: number) {
          steps.push(`disposeActivity:${agentId}`);
        },
        disposeAll() {},
      });

      try {
        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);
        const agent = createPresenceFirstOpenCodeAgent(88);
        provider.agents.set(88, agent);

        const removeTrackedAgent = (
          provider as unknown as { removeTrackedAgent(agentId: number): void }
        ).removeTrackedAgent.bind(provider);
        removeTrackedAgent(88);

        assert.deepEqual(steps, ['disposeActivity:88']);
        provider.dispose();
      } finally {
        getRuntimeAdapterById('opencode').createActivityManager = originalCreateActivityManager;
      }
    });

    await run('retries initial OpenCode activity attach failures for restored agents', async () => {
      existingAgentSnapshots.length = 0;
      releaseRestore = null;
      sendExistingAgentsImpl = (agents) => {
        existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
      };

      let attempts = 0;
      const activityTransport: OpenCodeActivityTransport = {
        async subscribe() {
          attempts += 1;
          if (attempts === 1) {
            return null;
          }
          return { dispose() {} };
        },
      };

      const restoreCreateActivityManager = overrideOpenCodeActivityManager(activityTransport);

      try {
        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        const readyPromise = emit({ type: 'webviewReady' });
        await Promise.resolve();

        const restore = releaseRestore as (() => void) | null;
        assert.ok(restore, 'restore resolver should be captured');
        restore();
        await readyPromise;

        assert.equal(attempts, 1);

        for (let i = 0; i < 5 && attempts < 2; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }

        assert.equal(attempts, 2);

        provider.dispose();
      } finally {
        restoreCreateActivityManager();
      }
    });

    await run(
      'does not leave a restored agent in error when the activity endpoint becomes ready on a later retry',
      async () => {
        existingAgentSnapshots.length = 0;
        releaseRestore = null;
        sendExistingAgentsImpl = (agents) => {
          existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
        };

        let attempts = 0;
        const activityTransport: OpenCodeActivityTransport = {
          async subscribe() {
            attempts += 1;
            if (attempts < 3) {
              return null;
            }
            return { dispose() {} };
          },
        };

        const restoreCreateActivityManager = overrideOpenCodeActivityManager(activityTransport);

        try {
          const { webview, emit } = createWebview();
          const provider = new PixelAgentsViewProvider({
            extensionUri: { fsPath: tempExtensionDir },
            extension: { packageJSON: { version: '1.0.0' } },
            globalState: createMemento(),
            workspaceState: createMemento(),
          } as ExtensionContextStub as unknown as ConstructorParameters<
            typeof PixelAgentsViewProvider
          >[0]);

          provider.resolveWebviewView({ webview } as any);

          const readyPromise = emit({ type: 'webviewReady' });
          await Promise.resolve();

          const restore = releaseRestore as (() => void) | null;
          assert.ok(restore, 'restore resolver should be captured');
          restore();
          await readyPromise;
          await Promise.resolve();
          await Promise.resolve();

          assert.equal(attempts, 1);

          for (let i = 0; i < 10 && attempts < 3; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 100));
          }

          assert.equal(attempts, 3);
          assert.equal(provider.agents.get(7)?.status, 'active');
          assert.equal(provider.agents.get(7)?.statusDetail, undefined);
          assert.equal(
            webview.postedMessages.some(
              (message) =>
                message.type === 'agentStatus' && message.id === 7 && message.status === 'error',
            ),
            false,
          );

          provider.dispose();
        } finally {
          restoreCreateActivityManager();
        }
      },
    );

    await run(
      'retries a later attach after an initial source dies for the same agent',
      async () => {
        let attempts = 0;
        const activityTransport: OpenCodeActivityTransport = {
          async subscribe() {
            attempts += 1;
            if (attempts <= 2) {
              return null;
            }
            return { dispose() {} };
          },
        };

        const restoreCreateActivityManager = overrideOpenCodeActivityManager(activityTransport);

        try {
          const { webview } = createWebview();
          const provider = new PixelAgentsViewProvider({
            extensionUri: { fsPath: tempExtensionDir },
            extension: { packageJSON: { version: '1.0.0' } },
            globalState: createMemento(),
            workspaceState: createMemento(),
          } as ExtensionContextStub as unknown as ConstructorParameters<
            typeof PixelAgentsViewProvider
          >[0]);
          provider.resolveWebviewView({ webview } as any);

          const agent = createAgent(21);
          provider.agents.set(agent.id, agent);

          const attachRuntimeActivitySource = (
            provider as unknown as {
              attachRuntimeActivitySource(agentState: AgentState): Promise<void>;
            }
          ).attachRuntimeActivitySource.bind(provider);

          await attachRuntimeActivitySource(agent);
          await new Promise((resolve) => setTimeout(resolve, 100));
          await new Promise((resolve) => setTimeout(resolve, 100));
          await attachRuntimeActivitySource(agent);

          assert.equal(attempts, 3);

          provider.dispose();
        } finally {
          restoreCreateActivityManager();
        }
      },
    );

    await run(
      'reattaches automatically after terminal failure so later activity can still attach',
      async () => {
        let attempts = 0;
        let emitActiveEvent: ((event: unknown) => void) | undefined;
        const activityTransport: OpenCodeActivityTransport = {
          async subscribe(_serverUrl, _sessionId, _projectDir, handleEvent) {
            attempts += 1;
            if (attempts <= 3) {
              return null;
            }
            emitActiveEvent = handleEvent;
            return { dispose() {} };
          },
        };

        const restoreCreateActivityManager = overrideOpenCodeActivityManager(activityTransport);

        try {
          const { webview } = createWebview();
          const provider = new PixelAgentsViewProvider({
            extensionUri: { fsPath: tempExtensionDir },
            extension: { packageJSON: { version: '1.0.0' } },
            globalState: createMemento(),
            workspaceState: createMemento(),
          } as ExtensionContextStub as unknown as ConstructorParameters<
            typeof PixelAgentsViewProvider
          >[0]);
          provider.resolveWebviewView({ webview } as any);

          const agent = createAgent(22);
          agent.terminalRef = { name: 'OpenCode #22' } as AgentState['terminalRef'];
          provider.agents.set(agent.id, agent);

          const attachRuntimeActivitySource = (
            provider as unknown as {
              attachRuntimeActivitySource(agentState: AgentState): Promise<void>;
            }
          ).attachRuntimeActivitySource.bind(provider);

          await attachRuntimeActivitySource(agent);
          for (let i = 0; i < 10 && attempts < 4; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 100));
          }

          assert.equal(attempts, 4);
          assert.ok(emitActiveEvent, 'expected provider to retry with a fresh source');

          emitActiveEvent?.({ type: 'session.waiting' });

          assert.ok(
            webview.postedMessages.some(
              (message) =>
                message.type === 'agentStatus' && message.id === 22 && message.status === 'waiting',
            ),
          );

          provider.dispose();
        } finally {
          restoreCreateActivityManager();
        }
      },
    );

    await run(
      'does not keep retrying forever after a restored no-terminal OpenCode session is proven dead',
      async () => {
        let attempts = 0;
        const activityTransport: OpenCodeActivityTransport = {
          async subscribe() {
            attempts += 1;
            return null;
          },
        };

        const restoreCreateActivityManager = overrideOpenCodeActivityManager(activityTransport);

        try {
          const { webview } = createWebview();
          const provider = new PixelAgentsViewProvider({
            extensionUri: { fsPath: tempExtensionDir },
            extension: { packageJSON: { version: '1.0.0' } },
            globalState: createMemento(),
            workspaceState: createMemento(),
          } as ExtensionContextStub as unknown as ConstructorParameters<
            typeof PixelAgentsViewProvider
          >[0]);
          provider.resolveWebviewView({ webview } as any);

          const agent = createPresenceFirstOpenCodeAgent(23);
          provider.agents.set(agent.id, agent);

          const attachRuntimeActivitySource = (
            provider as unknown as {
              attachRuntimeActivitySource(agentState: AgentState): Promise<void>;
            }
          ).attachRuntimeActivitySource.bind(provider);

          await attachRuntimeActivitySource(agent);

          for (let i = 0; i < 10 && attempts < 3; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 100));
          }

          assert.equal(attempts, 3);
          assert.equal(provider.agents.get(23)?.status, 'error');

          await new Promise((resolve) => setTimeout(resolve, 200));

          assert.equal(attempts, 3);

          provider.dispose();
        } finally {
          restoreCreateActivityManager();
        }
      },
    );

    await run('reconciles primary-session tool lifecycle into backend agent state', async () => {
      const { webview } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      provider.resolveWebviewView({ webview } as any);

      const agent = createAgent(30);
      provider.agents.set(agent.id, agent);

      const handleNormalizedOfficeEvent = (
        provider as unknown as { handleNormalizedOfficeEvent(event: Message): void }
      ).handleNormalizedOfficeEvent.bind(provider);

      handleNormalizedOfficeEvent({
        type: 'agentToolStart',
        id: 30,
        toolId: 'call-1',
        status: 'pending',
      });
      handleNormalizedOfficeEvent({
        type: 'agentToolStart',
        id: 30,
        toolId: 'call-1',
        status: 'running',
      });

      assert.deepEqual([...agent.activeToolIds], ['call-1']);
      assert.equal(agent.activeToolStatuses.get('call-1'), 'running');

      handleNormalizedOfficeEvent({ type: 'agentToolDone', id: 30, toolId: 'call-1' });

      assert.deepEqual([...agent.activeToolIds], []);
      assert.equal(agent.activeToolStatuses.has('call-1'), false);
      assert.equal(agent.activeToolNames.has('call-1'), false);

      handleNormalizedOfficeEvent({
        type: 'agentToolStart',
        id: 30,
        toolId: 'call-2',
        status: 'pending',
      });
      handleNormalizedOfficeEvent({ type: 'agentToolsClear', id: 30 });

      assert.deepEqual([...agent.activeToolIds], []);
      assert.equal(agent.activeToolStatuses.size, 0);
      assert.equal(agent.activeToolNames.size, 0);

      assert.deepEqual(webview.postedMessages.slice(-5), [
        { type: 'agentToolStart', id: 30, toolId: 'call-1', status: 'pending' },
        { type: 'agentToolStart', id: 30, toolId: 'call-1', status: 'running' },
        { type: 'agentToolDone', id: 30, toolId: 'call-1' },
        { type: 'agentToolStart', id: 30, toolId: 'call-2', status: 'pending' },
        { type: 'agentToolsClear', id: 30 },
      ]);

      provider.dispose();
    });

    await run(
      'reconciles explicit OpenCode permission and waiting events into backend agent state',
      async () => {
        const { webview } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        provider.resolveWebviewView({ webview } as any);

        const agent = createAgent(31);
        provider.agents.set(agent.id, agent);

        const handleNormalizedOfficeEvent = (
          provider as unknown as { handleNormalizedOfficeEvent(event: Message): void }
        ).handleNormalizedOfficeEvent.bind(provider);

        handleNormalizedOfficeEvent({
          type: 'agentToolStart',
          id: 31,
          toolId: 'call-approve',
          status: 'pending',
          toolName: 'bash',
        });
        handleNormalizedOfficeEvent({ type: 'agentToolPermission', id: 31 });

        assert.equal(agent.permissionSent, true);
        assert.equal(agent.isWaiting, false);
        assert.deepEqual([...agent.activeToolIds], ['call-approve']);

        handleNormalizedOfficeEvent({ type: 'agentToolPermissionClear', id: 31 });

        assert.equal(agent.permissionSent, false);
        assert.equal(agent.isWaiting, false);
        assert.deepEqual([...agent.activeToolIds], ['call-approve']);

        handleNormalizedOfficeEvent({ type: 'agentStatus', id: 31, status: 'waiting' });

        assert.equal(agent.permissionSent, false);
        assert.equal(agent.isWaiting, true);

        assert.deepEqual(webview.postedMessages.slice(-4), [
          {
            type: 'agentToolStart',
            id: 31,
            toolId: 'call-approve',
            status: 'pending',
            toolName: 'bash',
          },
          { type: 'agentToolPermission', id: 31 },
          { type: 'agentToolPermissionClear', id: 31 },
          { type: 'agentStatus', id: 31, status: 'waiting' },
        ]);

        provider.dispose();
      },
    );

    await run(
      'preserves active permission and subagent state until existingAgents replay on reload',
      async () => {
        existingAgentSnapshots.length = 0;
        releaseRestore = null;
        sendExistingAgentsImpl = (agents) => {
          existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
        };

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        const firstReady = emit({ type: 'webviewReady' });
        await Promise.resolve();
        const restore = releaseRestore as (() => void) | null;
        assert.ok(restore, 'restore resolver should be captured');
        restore();
        await firstReady;
        await Promise.resolve();

        const handleNormalizedOfficeEvent = (
          provider as unknown as { handleNormalizedOfficeEvent(event: Message): void }
        ).handleNormalizedOfficeEvent.bind(provider);
        handleNormalizedOfficeEvent({
          type: 'agentToolStart',
          id: 7,
          toolId: 'call-parent',
          status: 'running',
          toolName: 'Task',
        });
        handleNormalizedOfficeEvent({
          type: 'subagentToolStart',
          id: 7,
          parentToolId: 'call-parent',
          toolId: 'sub-call-1',
          status: 'Running Bash',
        });
        handleNormalizedOfficeEvent({ type: 'agentToolPermission', id: 7 });

        const agent = provider.agents.get(7);
        assert.ok(agent, 'restored agent should still be tracked before replay');
        agent.activeSubagentTaskLabels.set('call-parent', 'Phase 2 child task');

        let replayChecked = false;
        sendExistingAgentsImpl = (agents) => {
          existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
          const agent = agents.get(7);
          assert.ok(agent, 'restored agent should still be tracked');
          assert.deepEqual([...agent.activeToolIds], ['call-parent']);
          assert.equal(agent.permissionSent, true);
          assert.deepEqual(
            [...(agent.activeSubagentToolIds.get('call-parent') ?? [])],
            ['sub-call-1'],
          );
          assert.deepEqual(
            [...(agent.activeSubagentToolNames.get('call-parent')?.entries() ?? [])],
            [['sub-call-1', 'Running Bash']],
          );
          assert.equal(agent.activeSubagentTaskLabels.get('call-parent'), 'Phase 2 child task');
          replayChecked = true;
        };

        const secondReady = emit({ type: 'webviewReady' });
        await secondReady;

        assert.equal(replayChecked, true);

        provider.dispose();
      },
    );

    await run('reconciles child-session subagent lifecycle into backend agent state', async () => {
      const { webview } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      provider.resolveWebviewView({ webview } as any);

      const agent = createAgent(32);
      provider.agents.set(agent.id, agent);

      const handleNormalizedOfficeEvent = (
        provider as unknown as { handleNormalizedOfficeEvent(event: Message): void }
      ).handleNormalizedOfficeEvent.bind(provider);

      handleNormalizedOfficeEvent({
        type: 'agentToolStart',
        id: 32,
        toolId: 'call-task-1',
        status: 'running',
        toolName: 'task',
      });
      handleNormalizedOfficeEvent({
        type: 'subagentToolStart',
        id: 32,
        parentToolId: 'call-task-1',
        toolId: 'call-child-read-1',
        status: 'pending',
        toolName: 'read',
      });

      assert.deepEqual(
        [...(agent.activeSubagentToolIds.get('call-task-1') ?? [])],
        ['call-child-read-1'],
      );
      assert.deepEqual(
        [...(agent.activeSubagentToolNames.get('call-task-1')?.entries() ?? [])],
        [['call-child-read-1', 'read']],
      );

      handleNormalizedOfficeEvent({
        type: 'subagentToolDone',
        id: 32,
        parentToolId: 'call-task-1',
        toolId: 'call-child-read-1',
      });

      assert.deepEqual([...(agent.activeSubagentToolIds.get('call-task-1') ?? [])], []);
      assert.deepEqual(
        [...(agent.activeSubagentToolNames.get('call-task-1') ?? new Map()).entries()],
        [],
      );

      handleNormalizedOfficeEvent({
        type: 'subagentClear',
        id: 32,
        parentToolId: 'call-task-1',
      });

      assert.equal(agent.activeSubagentToolIds.has('call-task-1'), false);
      assert.equal(agent.activeSubagentToolNames.has('call-task-1'), false);

      assert.deepEqual(webview.postedMessages.slice(-4), [
        {
          type: 'agentToolStart',
          id: 32,
          toolId: 'call-task-1',
          status: 'running',
          toolName: 'task',
        },
        {
          type: 'subagentToolStart',
          id: 32,
          parentToolId: 'call-task-1',
          toolId: 'call-child-read-1',
          status: 'pending',
          toolName: 'read',
        },
        {
          type: 'subagentToolDone',
          id: 32,
          parentToolId: 'call-task-1',
          toolId: 'call-child-read-1',
        },
        {
          type: 'subagentClear',
          id: 32,
          parentToolId: 'call-task-1',
        },
      ]);

      provider.dispose();
    });

    await run(
      'restores active state for session.active while keeping replayable child-session permission state',
      async () => {
        const { webview } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        provider.resolveWebviewView({ webview } as any);

        const agent = createAgent(33);
        provider.agents.set(agent.id, agent);

        const handleNormalizedOfficeEvent = (
          provider as unknown as { handleNormalizedOfficeEvent(event: Message): void }
        ).handleNormalizedOfficeEvent.bind(provider);

        handleNormalizedOfficeEvent({
          type: 'agentToolStart',
          id: 33,
          toolId: 'call-parent',
          status: 'running',
          toolName: 'task',
        });
        handleNormalizedOfficeEvent({
          type: 'subagentToolStart',
          id: 33,
          parentToolId: 'call-parent',
          toolId: 'sub-call-1',
          status: 'Running Bash',
        });
        handleNormalizedOfficeEvent({ type: 'agentToolPermission', id: 33 });
        handleNormalizedOfficeEvent({ type: 'agentStatus', id: 33, status: 'waiting' });

        handleNormalizedOfficeEvent({
          type: 'subagentToolPermission',
          id: 33,
          parentToolId: 'call-parent',
        });
        handleNormalizedOfficeEvent({ type: 'agentToolPermissionClear', id: 33 });
        handleNormalizedOfficeEvent({ type: 'agentStatus', id: 33, status: 'active' });

        assert.equal(agent.status, 'active');
        assert.equal(agent.isWaiting, false);
        assert.equal(agent.permissionSent, false);
        assert.deepEqual([...agent.activeToolIds], ['call-parent']);
        assert.deepEqual(
          [...(agent.activeSubagentToolIds.get('call-parent') ?? [])],
          ['sub-call-1'],
        );
        assert.deepEqual(
          [...(agent.activeSubagentToolNames.get('call-parent')?.entries() ?? [])],
          [['sub-call-1', 'Running Bash']],
        );
        assert.equal(agent.activeSubagentTaskLabels.get('call-parent'), undefined);

        assert.deepEqual(webview.postedMessages.slice(-3), [
          {
            type: 'subagentToolPermission',
            id: 33,
            parentToolId: 'call-parent',
          },
          { type: 'agentToolPermissionClear', id: 33 },
          { type: 'agentStatus', id: 33, status: 'active' },
        ]);

        provider.dispose();
      },
    );

    await run(
      'clears child-session permission state without dropping replayable subagent state',
      async () => {
        const { webview } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        provider.resolveWebviewView({ webview } as any);

        const agent = createAgent(34);
        provider.agents.set(agent.id, agent);

        const handleNormalizedOfficeEvent = (
          provider as unknown as { handleNormalizedOfficeEvent(event: Message): void }
        ).handleNormalizedOfficeEvent.bind(provider);

        handleNormalizedOfficeEvent({
          type: 'agentToolStart',
          id: 34,
          toolId: 'call-parent',
          status: 'running',
          toolName: 'Task',
          taskLabel: 'Phase 2 child task',
        });
        handleNormalizedOfficeEvent({
          type: 'subagentToolStart',
          id: 34,
          parentToolId: 'call-parent',
          toolId: 'sub-call-1',
          status: 'pending',
          toolName: 'read',
          taskLabel: 'Phase 2 child task',
        });
        handleNormalizedOfficeEvent({ type: 'agentToolPermission', id: 34 });
        handleNormalizedOfficeEvent({
          type: 'subagentToolPermission',
          id: 34,
          parentToolId: 'call-parent',
        });
        handleNormalizedOfficeEvent({ type: 'agentToolPermissionClear', id: 34 });

        assert.equal(agent.permissionSent, false);
        assert.deepEqual([...agent.activeToolIds], ['call-parent']);
        assert.deepEqual(
          [...(agent.activeSubagentToolIds.get('call-parent') ?? [])],
          ['sub-call-1'],
        );
        assert.equal(agent.activeSubagentTaskLabels.get('call-parent'), 'Phase 2 child task');

        assert.deepEqual(webview.postedMessages.slice(-5), [
          {
            type: 'agentToolStart',
            id: 34,
            toolId: 'call-parent',
            status: 'running',
            toolName: 'Task',
            taskLabel: 'Phase 2 child task',
          },
          {
            type: 'subagentToolStart',
            id: 34,
            parentToolId: 'call-parent',
            toolId: 'sub-call-1',
            status: 'pending',
            toolName: 'read',
            taskLabel: 'Phase 2 child task',
          },
          { type: 'agentToolPermission', id: 34 },
          { type: 'subagentToolPermission', id: 34, parentToolId: 'call-parent' },
          { type: 'agentToolPermissionClear', id: 34 },
        ]);

        provider.dispose();
      },
    );

    await run('reconciles coarse error state into backend agent state', async () => {
      existingAgentSnapshots.length = 0;
      releaseRestore = null;
      sendExistingAgentsImpl = (agents) => {
        existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
      };

      let subscribeCalls = 0;
      const activityTransport: OpenCodeActivityTransport = {
        async subscribe(_serverUrl, _sessionId, _projectDir, onEvent) {
          subscribeCalls += 1;
          onEvent({ type: 'session.error', detail: 'transport failed' });
          return { dispose() {} };
        },
      };

      const restoreCreateActivityManager = overrideOpenCodeActivityManager(activityTransport);

      try {
        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        const readyPromise = emit({ type: 'webviewReady' });
        await Promise.resolve();

        const restore = releaseRestore as (() => void) | null;
        assert.ok(restore, 'restore resolver should be captured');
        restore();
        await readyPromise;
        await Promise.resolve();
        await Promise.resolve();

        assert.equal(subscribeCalls, 1);
        assert.equal(provider.agents.get(7)?.status, 'error');
        assert.equal(provider.agents.get(7)?.statusDetail, 'transport failed');
        assert.equal(provider.agents.get(7)?.isWaiting, false);

        provider.dispose();
      } finally {
        restoreCreateActivityManager();
      }
    });

    await run(
      'sends existing agents before attaching restored OpenCode activity streams',
      async () => {
        existingAgentSnapshots.length = 0;
        releaseRestore = null;
        let existingAgentsSent = false;
        sendExistingAgentsImpl = (agents) => {
          existingAgentsSent = true;
          existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
        };

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        const activityTransport: OpenCodeActivityTransport = {
          async subscribe() {
            assert.equal(existingAgentsSent, true);
            return { dispose() {} };
          },
        };

        const restoreCreateActivityManager = overrideOpenCodeActivityManager(activityTransport);

        try {
          provider.resolveWebviewView({ webview } as any);

          const readyPromise = emit({ type: 'webviewReady' });
          await Promise.resolve();

          const restore = releaseRestore as (() => void) | null;
          assert.ok(restore, 'restore resolver should be captured');
          restore();
          await readyPromise;

          assert.equal(existingAgentsSent, true);
          assert.deepEqual(existingAgentSnapshots, [[7]]);

          provider.dispose();
        } finally {
          restoreCreateActivityManager();
        }
      },
    );

    await run('includes OpenCode session metadata in diagnostics payloads', async () => {
      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);
      provider.agents.set(1, createAgent(1));

      await emit({ type: 'requestDiagnostics' });

      assert.deepEqual(webview.postedMessages.at(-1), {
        type: 'agentDiagnostics',
        agents: [
          {
            id: 1,
            projectDir: '/tmp/project',
            projectDirExists: false,
            jsonlFile: '/tmp/project/session.jsonl',
            jsonlExists: false,
            fileSize: 0,
            fileOffset: 0,
            lastDataAt: 0,
            linesProcessed: 0,
            runtimeSessionId: 'session-1',
            runtimeServerUrl: 'http://127.0.0.1:4096',
            activityConnected: false,
            status: 'active',
            statusDetail: undefined,
          },
        ],
      });

      provider.dispose();
    });

    await run('keeps openClaude on the legacy launch path', async () => {
      launchNewTerminalCalls.length = 0;
      launchRuntimeTerminalCalls.length = 0;
      sendExistingAgentsImpl = (agents) => {
        existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
      };

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);

      provider.resolveWebviewView({ webview } as any);

      await emit({
        type: 'openClaude',
        folderPath: '/tmp/legacy',
        bypassPermissions: true,
      });

      assert.deepEqual(launchRuntimeTerminalCalls, []);
      assert.deepEqual(launchNewTerminalCalls, [
        {
          folderPath: '/tmp/legacy',
          bypassPermissions: true,
        },
      ]);
    });

    await run(
      'does not route openSessionsFolder through the Claude transcript helper in OpenCode mode',
      async () => {
        getProjectDirPathCalls.length = 0;
        openedExternalPaths.length = 0;

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);

        provider.resolveWebviewView({ webview } as any);

        await emit({ type: 'openSessionsFolder' });

        assert.deepEqual(getProjectDirPathCalls, []);
        assert.deepEqual(openedExternalPaths, [workspaceRoot]);

        provider.dispose();
      },
    );

    console.log('PixelAgentsViewProvider test passed');
  } finally {
    globalThis.fetch = originalFetch;
    fs.rmSync(tempExtensionDir, { recursive: true, force: true });
    moduleWithLoad._load = originalLoad;
  }
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((error: unknown) => {
    throw error;
  });
