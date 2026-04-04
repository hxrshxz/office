import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import Module from 'node:module';

import type { AgentState, OpenCodeActivityTransport } from './types.js';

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
    jsonlFile: '/tmp/project/session.jsonl',
    openCodeSessionId: 'session-1',
    openCodeServerUrl: 'http://127.0.0.1:4096',
    fileOffset: 0,
    lineBuffer: '',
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
    hadToolsInTurn: false,
    lastDataAt: 0,
    linesProcessed: 0,
    seenUnknownRecordTypes: new Set(),
    folderName: undefined,
  };
}

function createPresenceFirstOpenCodeAgent(id: number): AgentState {
  return {
    ...createAgent(id),
    jsonlFile: '',
  };
}

async function run(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

async function main(): Promise<void> {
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
  const getProjectDirPathCalls: string[] = [];
  const openedExternalPaths: string[] = [];
  const warningMessages: string[] = [];
  const errorMessages: string[] = [];
  const openCodeSubscribeCalls: Array<{ serverUrl: string; sessionId: string }> = [];
  let subscribeBeforeLaunchResolved = false;
  let launchRuntimeTerminalResolved = false;
  let launchRuntimeTerminalError: Error | null = null;
  let restoreAgentFactory: (id: number) => AgentState = createAgent;
  let openDialogResult: Array<{ fsPath: string }> | undefined;
  let persistedConfig = { externalAssetDirectories: [] as string[] };
  let loadDefaultLayoutImpl: (assetsRoot: string) => Record<string, unknown> | null = () => null;
  let loadCharacterSpritesImpl: () => Promise<LoadedCharacterSpritesStub | null> = async () => null;
  let loadFloorTilesImpl: () => Promise<LoadedFloorTilesStub | null> = async () => null;
  let loadFurnitureAssetsImpl: (
    workspaceRoot: string,
  ) => Promise<LoadedAssetsStub | null> = async () => null;
  let loadWallTilesImpl: () => Promise<LoadedWallTilesStub | null> = async () => null;
  let sendAssetsToWebviewCalls: LoadedAssetsStub[] = [];
  let sendExistingAgentsImpl: (agents: Map<number, AgentState>) => void = (agents) => {
    existingAgentSnapshots.push([...agents.keys()].sort((a, b) => a - b));
  };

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
            return true;
          },
        },
        workspace: {
          workspaceFolders: [{ uri: { fsPath: workspaceRoot }, name: 'project' }],
        },
      };
    }

    if (request === './agentManager.js') {
      return {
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
        readConfig() {
          return {
            externalAssetDirectories: [...persistedConfig.externalAssetDirectories],
          };
        },
        writeConfig: (config: { externalAssetDirectories: string[] }) => {
          persistedConfig = {
            externalAssetDirectories: [...config.externalAssetDirectories],
          };
        },
      };
    }

    if (request === './fileWatcher.js') {
      return {
        dismissedJsonlFiles: new Map<string, number>(),
        ensureProjectScan: () => {},
        isTrackedProjectDir: () => false,
        startExternalSessionScanning: () => null,
        startStaleExternalAgentCheck: () => null,
      };
    }

    if (request === './layoutPersistence.js') {
      return {
        readLayoutFromFile: () => null,
        watchLayoutFile: () => ({ dispose() {} }),
        writeLayoutToFile: () => {},
      };
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const { PixelAgentsViewProvider } = await import('./PixelAgentsViewProvider.js');
    moduleWithLoad._load = originalLoad;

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

      await emit({ type: 'webviewReady' });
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

          await emit({ type: 'webviewReady' });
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
        persistedConfig = { externalAssetDirectories: [] };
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
        await emit({ type: 'webviewReady' });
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

      const { webview } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      const activityTransport: OpenCodeActivityTransport = {
        async subscribe(serverUrl, sessionId) {
          openCodeSubscribeCalls.push({ serverUrl, sessionId });
          subscribeBeforeLaunchResolved = !launchRuntimeTerminalResolved;
          return { dispose() {} };
        },
      };
      (
        provider as unknown as { getOpenCodeActivityTransport(): OpenCodeActivityTransport | null }
      ).getOpenCodeActivityTransport = () => activityTransport;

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

      const { webview, emit } = createWebview();
      const provider = new PixelAgentsViewProvider({
        extensionUri: { fsPath: tempExtensionDir },
        extension: { packageJSON: { version: '1.0.0' } },
        globalState: createMemento(),
        workspaceState: createMemento(),
      } as ExtensionContextStub as unknown as ConstructorParameters<
        typeof PixelAgentsViewProvider
      >[0]);
      (
        provider as unknown as { getOpenCodeActivityTransport(): OpenCodeActivityTransport | null }
      ).getOpenCodeActivityTransport = () => activityTransport;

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

        const { webview, emit } = createWebview();
        const provider = new PixelAgentsViewProvider({
          extensionUri: { fsPath: tempExtensionDir },
          extension: { packageJSON: { version: '1.0.0' } },
          globalState: createMemento(),
          workspaceState: createMemento(),
        } as ExtensionContextStub as unknown as ConstructorParameters<
          typeof PixelAgentsViewProvider
        >[0]);
        (
          provider as unknown as {
            getOpenCodeActivityTransport(): OpenCodeActivityTransport | null;
          }
        ).getOpenCodeActivityTransport = () => activityTransport;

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
      },
    );

    await run(
      'retries a later attach after an initial source dies for the same agent',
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

        const agent = createAgent(21);
        provider.agents.set(agent.id, agent);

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
        (
          provider as unknown as {
            getOpenCodeActivityTransport(): OpenCodeActivityTransport | null;
          }
        ).getOpenCodeActivityTransport = () => activityTransport;

        const attachOpenCodeActivitySource = (
          provider as unknown as {
            attachOpenCodeActivitySource(agentState: AgentState): Promise<void>;
          }
        ).attachOpenCodeActivitySource.bind(provider);

        await attachOpenCodeActivitySource(agent);
        await new Promise((resolve) => setTimeout(resolve, 100));
        await new Promise((resolve) => setTimeout(resolve, 100));
        await attachOpenCodeActivitySource(agent);

        assert.equal(attempts, 3);

        provider.dispose();
      },
    );

    await run(
      'reattaches automatically after terminal failure so later activity can still attach',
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

        const agent = createAgent(22);
        agent.terminalRef = { name: 'OpenCode #22' } as AgentState['terminalRef'];
        provider.agents.set(agent.id, agent);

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
        (
          provider as unknown as {
            getOpenCodeActivityTransport(): OpenCodeActivityTransport | null;
          }
        ).getOpenCodeActivityTransport = () => activityTransport;

        const attachOpenCodeActivitySource = (
          provider as unknown as {
            attachOpenCodeActivitySource(agentState: AgentState): Promise<void>;
          }
        ).attachOpenCodeActivitySource.bind(provider);

        await attachOpenCodeActivitySource(agent);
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
      },
    );

    await run(
      'does not keep retrying forever after a restored no-terminal OpenCode session is proven dead',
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

        const agent = createPresenceFirstOpenCodeAgent(23);
        provider.agents.set(agent.id, agent);

        let attempts = 0;
        const activityTransport: OpenCodeActivityTransport = {
          async subscribe() {
            attempts += 1;
            return null;
          },
        };
        (
          provider as unknown as {
            getOpenCodeActivityTransport(): OpenCodeActivityTransport | null;
          }
        ).getOpenCodeActivityTransport = () => activityTransport;

        const attachOpenCodeActivitySource = (
          provider as unknown as {
            attachOpenCodeActivitySource(agentState: AgentState): Promise<void>;
          }
        ).attachOpenCodeActivitySource.bind(provider);

        await attachOpenCodeActivitySource(agent);

        for (let i = 0; i < 10 && attempts < 3; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }

        assert.equal(attempts, 3);
        assert.equal(provider.agents.get(23)?.status, 'error');

        await new Promise((resolve) => setTimeout(resolve, 200));

        assert.equal(attempts, 3);

        provider.dispose();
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

      const fetchCalls: string[] = [];
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        fetchCalls.push(url);

        const encoder = new TextEncoder();
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode('data: {"type":"session.error","detail":"transport failed"}\n\n'),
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
      assert.ok(fetchCalls.every((url) => url === 'http://127.0.0.1:4096/session/session-1/event'));
      assert.equal(provider.agents.get(7)?.status, 'error');
      assert.equal(provider.agents.get(7)?.statusDetail, 'transport failed');
      assert.equal(provider.agents.get(7)?.isWaiting, false);

      provider.dispose();
      globalThis.fetch = originalFetch;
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
        (
          provider as unknown as {
            getOpenCodeActivityTransport(): OpenCodeActivityTransport | null;
          }
        ).getOpenCodeActivityTransport = () => activityTransport;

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
            openCodeSessionId: 'session-1',
            openCodeServerUrl: 'http://127.0.0.1:4096',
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
