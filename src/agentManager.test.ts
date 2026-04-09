import assert from 'node:assert/strict';
import Module from 'node:module';

import type * as vscode from 'vscode';

import type { RuntimeAdapter } from './runtimes/contracts/runtimeAdapter.js';
import type { AgentState, PersistedAgent } from './types.js';

type CreateTerminalOptions = {
  name: string;
  cwd?: string;
};

type TerminalStub = {
  name: string;
  sentTexts: string[];
  showCount: number;
  disposed: boolean;
  show(): void;
  sendText(text: string): void;
  dispose(): void;
};

type VscodeStub = {
  window: {
    terminals: TerminalStub[];
    createTerminal(options: CreateTerminalOptions): TerminalStub;
  };
  workspace: {
    workspaceFolders: Array<{ uri: { fsPath: string } }> | undefined;
  };
};

type RuntimeAdapterModuleStub = {
  getDefaultRuntimeAdapter(): RuntimeAdapter;
  getTranscriptRuntimeAdapter(): RuntimeAdapter;
  getRuntimeAdapterById(runtimeId?: string): RuntimeAdapter;
  resolveRestoreSessionCommand(
    runtimeId: string,
    cwd: string,
    sessionId: string,
    serverUrl?: string,
  ): Promise<string | null>;
  resolveRestoreSession(
    runtimeId: string,
    cwd: string,
    sessionId: string,
    serverUrl?: string,
  ): Promise<{ command: string | null; serverUrl?: string }>;
};

type ModuleWithLoad = typeof Module & {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
};

function createTerminalStub(name: string): TerminalStub {
  return {
    name,
    sentTexts: [],
    showCount: 0,
    disposed: false,
    show() {
      this.showCount += 1;
    },
    sendText(text: string) {
      this.sentTexts.push(text);
    },
    dispose() {
      this.disposed = true;
    },
  };
}

const createdTerminals: TerminalStub[] = [];
let defaultRuntimeAdapter: RuntimeAdapter;
let launchSessionImpl: NonNullable<RuntimeAdapter['launchSession']> = async () => {
  throw new Error('launchSessionImpl not configured');
};
let resolveRestoreSessionImpl: RuntimeAdapterModuleStub['resolveRestoreSession'] = async (
  runtimeId,
  cwd,
  sessionId,
  serverUrl,
) => {
  const runtime = runtimeAdapterStubModule.getRuntimeAdapterById(runtimeId);
  return {
    command: runtime.reopenSessionCommand?.(cwd, sessionId, serverUrl) ?? null,
    serverUrl,
  };
};
const vscodeStub: VscodeStub = {
  window: {
    terminals: createdTerminals,
    createTerminal(options) {
      const terminal = createTerminalStub(options.name);
      createdTerminals.push(terminal);
      return terminal;
    },
  },
  workspace: {
    workspaceFolders: undefined,
  },
};

const openCodeRuntimeAdapterStub: RuntimeAdapter = {
  id: 'opencode',
  displayName: 'OpenCode',
  terminalNamePrefix: 'OpenCode',
  supportsWatchAllSessions: false,
  promptTransport: 'api',
  restoreSessionFailureDetail: 'OpenCode session could not be reattached',
  keepsTerminalSessionWithoutTranscript: true,
  restoreTerminalSessionBySendingCommand: false,
  getProjectDir(cwd: string): string {
    return cwd;
  },
  buildLaunchCommand(sessionId: string): string {
    return `opencode --session ${sessionId}`;
  },
  async launchSession(cwd: string, sessionId: string, options) {
    return await launchSessionImpl(cwd, sessionId, options);
  },
  reopenSessionCommand(cwd: string, sessionId: string, serverUrl?: string): string {
    return `opencode attach ${serverUrl ?? ''} --session ${sessionId} --dir "${cwd}"`;
  },
};

const claudeRuntimeAdapterStub: RuntimeAdapter = {
  id: 'claude-code',
  displayName: 'Claude Code',
  terminalNamePrefix: 'Claude Code',
  supportsWatchAllSessions: true,
  promptTransport: 'terminal',
  restoreTerminalSessionBySendingCommand: true,
  transcript: {
    fileExtension: '.jsonl',
    getTranscriptFile(projectDir: string, sessionId: string): string {
      return `${projectDir}/${sessionId}.jsonl`;
    },
    getGlobalProjectsRoot(): string {
      return '';
    },
    resolveExistingProjectDir(projectDir: string): string {
      return projectDir;
    },
  },
  getProjectDir(cwd: string): string {
    return cwd;
  },
  buildLaunchCommand(sessionId: string): string {
    return `claude --session-id ${sessionId}`;
  },
};

const runtimeAdapterStubModule: RuntimeAdapterModuleStub = {
  getDefaultRuntimeAdapter() {
    return defaultRuntimeAdapter;
  },
  getTranscriptRuntimeAdapter() {
    return claudeRuntimeAdapterStub;
  },
  getRuntimeAdapterById(runtimeId?: string) {
    return runtimeId === 'opencode' ? openCodeRuntimeAdapterStub : claudeRuntimeAdapterStub;
  },
  async resolveRestoreSession(
    runtimeId: string,
    cwd: string,
    sessionId: string,
    serverUrl?: string,
  ) {
    return await resolveRestoreSessionImpl(runtimeId, cwd, sessionId, serverUrl);
  },
  async resolveRestoreSessionCommand(
    runtimeId: string,
    cwd: string,
    sessionId: string,
    serverUrl?: string,
  ) {
    const result = await resolveRestoreSessionImpl(runtimeId, cwd, sessionId, serverUrl);
    return result.command;
  },
};

const moduleWithLoad = Module as ModuleWithLoad;
const originalLoad = moduleWithLoad._load;
moduleWithLoad._load = function patchedLoad(request, parent, isMain) {
  if (request === 'vscode') {
    return vscodeStub;
  }
  if (request === './runtimes/registry/runtimeRegistry.js') {
    return runtimeAdapterStubModule;
  }
  return originalLoad.call(this, request, parent, isMain);
};

function createLaunchState() {
  const agents = new Map<number, AgentState>();
  let persistCalls = 0;
  return {
    nextAgentIdRef: { current: 1 },
    nextTerminalIndexRef: { current: 1 },
    agents,
    activeAgentIdRef: { current: null as number | null },
    knownJsonlFiles: new Set<string>(),
    fileWatchers: new Map(),
    pollingTimers: new Map(),
    waitingTimers: new Map(),
    permissionTimers: new Map(),
    jsonlPollTimers: new Map(),
    projectScanTimerRef: { current: null as ReturnType<typeof setInterval> | null },
    webview: undefined,
    persistAgents() {
      persistCalls += 1;
    },
    getPersistCalls() {
      return persistCalls;
    },
  };
}

function createClaudeTranscriptState(
  overrides?: Partial<AgentState['claudeCode']>,
): NonNullable<AgentState['claudeCode']> {
  return {
    fileOffset: 0,
    lineBuffer: '',
    hadToolsInTurn: false,
    lastDataAt: 0,
    linesProcessed: 0,
    seenUnknownRecordTypes: new Set(),
    ...overrides,
  };
}

function createExtensionContextStub(persistedAgents: unknown[]): vscode.ExtensionContext {
  return {
    workspaceState: {
      get<T>(_key: string, defaultValue: T): T {
        return (persistedAgents as T) ?? defaultValue;
      },
    },
  } as vscode.ExtensionContext;
}

function captureSetTimeout(timeoutMs: number) {
  const originalSetTimeout = globalThis.setTimeout;
  let callback: (() => void) | null = null;

  globalThis.setTimeout = ((handler: Parameters<typeof setTimeout>[0], timeout?: number) => {
    if (timeout === timeoutMs && typeof handler === 'function') {
      callback = handler;
    }
    return 1 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;

  return {
    callback() {
      return callback;
    },
    restore() {
      globalThis.setTimeout = originalSetTimeout;
    },
  };
}

function createPersistedOpenCodeAgent(
  id: number,
  terminalName: string,
  sessionId = 'session-123',
): PersistedAgent {
  return {
    id,
    runtimeId: 'opencode',
    terminalName,
    projectDir: '/tmp/project',
    runtimeSession: {
      id: sessionId,
      serverUrl: 'http://127.0.0.1:4096',
    },
  };
}

function createLegacyPersistedOpenCodeAgent(
  id: number,
  terminalName: string,
  sessionId = 'session-123',
): PersistedAgent & { openCodeSessionId: string; openCodeServerUrl: string } {
  return {
    id,
    runtimeId: 'opencode',
    terminalName,
    projectDir: '/tmp/project',
    openCodeSessionId: sessionId,
    openCodeServerUrl: 'http://127.0.0.1:4096',
  };
}

function createPersistedClaudeAgent(
  id: number,
  terminalName: string,
  sessionId = 'session-123',
): PersistedAgent {
  return {
    id,
    runtimeId: 'claude-code',
    terminalName,
    transcriptFile: `/tmp/project/${sessionId}.jsonl`,
    projectDir: '/tmp/project',
    runtimeSession: {
      id: sessionId,
    },
  };
}

function createWebviewStub(messages: Array<Record<string, unknown>>): vscode.Webview {
  return {
    postMessage(message: Record<string, unknown>) {
      messages.push(message);
      return Promise.resolve(true);
    },
  } as unknown as vscode.Webview;
}

async function run(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    createdTerminals.length = 0;
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

async function main(): Promise<void> {
  try {
    assert.equal(
      runtimeAdapterStubModule.getRuntimeAdapterById('claude-code').supportsWatchAllSessions,
      true,
    );
    defaultRuntimeAdapter = claudeRuntimeAdapterStub;
    const {
      getProjectDirPath,
      launchRuntimeTerminal,
      restoreAgents,
      sendCurrentAgentStatuses,
      sendExistingAgents,
    } = await import('./agentManager.js');
    moduleWithLoad._load = originalLoad;

    await run(
      'uses the Claude transcript runtime for watcher project directories even when OpenCode is default',
      async () => {
        const originalClaudeGetProjectDir = claudeRuntimeAdapterStub.getProjectDir;
        defaultRuntimeAdapter = openCodeRuntimeAdapterStub;
        claudeRuntimeAdapterStub.getProjectDir = () => '/tmp/claude-project-dir';

        try {
          assert.equal(getProjectDirPath('/tmp/project'), '/tmp/claude-project-dir');
        } finally {
          defaultRuntimeAdapter = claudeRuntimeAdapterStub;
          claudeRuntimeAdapterStub.getProjectDir = originalClaudeGetProjectDir;
        }
      },
    );

    await run('does not create a terminal when OpenCode session startup fails', async () => {
      const state = createLaunchState();
      launchSessionImpl = async () => {
        throw new Error('session startup failed');
      };

      await assert.rejects(
        launchRuntimeTerminal(
          'opencode',
          state.nextAgentIdRef,
          state.nextTerminalIndexRef,
          state.agents,
          state.activeAgentIdRef,
          state.knownJsonlFiles,
          state.fileWatchers,
          state.pollingTimers,
          state.waitingTimers,
          state.permissionTimers,
          state.jsonlPollTimers,
          state.projectScanTimerRef,
          state.webview,
          state.persistAgents,
          '/tmp/project',
        ),
        /session startup failed/,
      );
      assert.equal(createdTerminals.length, 0);
      assert.equal(state.agents.size, 0);
      assert.equal(state.getPersistCalls(), 0);
    });

    await run('creates the terminal only after OpenCode session startup succeeds', async () => {
      const state = createLaunchState();
      const originalCreateTerminal = vscodeStub.window.createTerminal;
      let launchFinished = false;

      launchSessionImpl = async () => {
        launchFinished = true;
        return {
          sessionId: 'session-123',
          serverUrl: 'http://127.0.0.1:4096',
        };
      };

      vscodeStub.window.createTerminal = (options) => {
        assert.equal(launchFinished, true);
        return originalCreateTerminal(options);
      };

      try {
        await launchRuntimeTerminal(
          'opencode',
          state.nextAgentIdRef,
          state.nextTerminalIndexRef,
          state.agents,
          state.activeAgentIdRef,
          state.knownJsonlFiles,
          state.fileWatchers,
          state.pollingTimers,
          state.waitingTimers,
          state.permissionTimers,
          state.jsonlPollTimers,
          state.projectScanTimerRef,
          state.webview,
          state.persistAgents,
          '/tmp/project',
        );

        assert.equal(createdTerminals.length, 1);
        assert.deepEqual(createdTerminals[0].sentTexts, [
          'opencode attach http://127.0.0.1:4096 --session session-123 --dir "/tmp/project"',
        ]);
        assert.equal(createdTerminals[0].showCount, 1);
        assert.equal(state.agents.size, 1);
        assert.equal(state.getPersistCalls(), 1);
      } finally {
        vscodeStub.window.createTerminal = originalCreateTerminal;
      }
    });

    await run('reattaches a restored OpenCode session when the live terminal is gone', async () => {
      const state = createLaunchState();
      resolveRestoreSessionImpl = async () => ({
        command: 'opencode attach http://127.0.0.1:5001 --session session-123 --dir "/tmp/project"',
        serverUrl: 'http://127.0.0.1:5001',
      });

      await restoreAgents(
        createExtensionContextStub([createPersistedOpenCodeAgent(14, 'OpenCode #14')]),
        state.nextAgentIdRef,
        state.nextTerminalIndexRef,
        state.agents,
        state.knownJsonlFiles,
        state.fileWatchers,
        state.pollingTimers,
        state.waitingTimers,
        state.permissionTimers,
        state.jsonlPollTimers,
        state.projectScanTimerRef,
        state.activeAgentIdRef,
        state.webview,
        state.persistAgents,
      );

      assert.equal(createdTerminals.length, 1);
      assert.equal(createdTerminals[0].name, 'OpenCode #14');
      assert.deepEqual(createdTerminals[0].sentTexts, [
        'opencode attach http://127.0.0.1:5001 --session session-123 --dir "/tmp/project"',
      ]);
      assert.equal(createdTerminals[0].showCount, 1);
      assert.equal(state.agents.get(14)?.terminalRef, createdTerminals[0]);
      assert.equal(state.agents.get(14)?.runtimeSession?.serverUrl, 'http://127.0.0.1:5001');
    });

    await run(
      'restores legacy persisted OpenCode session metadata when the live terminal is gone',
      async () => {
        const state = createLaunchState();
        resolveRestoreSessionImpl = async () => ({
          command:
            'opencode attach http://127.0.0.1:5001 --session session-123 --dir "/tmp/project"',
          serverUrl: 'http://127.0.0.1:5001',
        });

        await restoreAgents(
          createExtensionContextStub([createLegacyPersistedOpenCodeAgent(16, 'OpenCode #16')]),
          state.nextAgentIdRef,
          state.nextTerminalIndexRef,
          state.agents,
          state.knownJsonlFiles,
          state.fileWatchers,
          state.pollingTimers,
          state.waitingTimers,
          state.permissionTimers,
          state.jsonlPollTimers,
          state.projectScanTimerRef,
          state.activeAgentIdRef,
          state.webview,
          state.persistAgents,
        );

        assert.equal(createdTerminals.length, 1);
        assert.equal(createdTerminals[0].name, 'OpenCode #16');
        assert.deepEqual(createdTerminals[0].sentTexts, [
          'opencode attach http://127.0.0.1:5001 --session session-123 --dir "/tmp/project"',
        ]);
        assert.equal(state.agents.get(16)?.runtimeSession?.id, 'session-123');
        assert.equal(state.agents.get(16)?.runtimeSession?.serverUrl, 'http://127.0.0.1:5001');
      },
    );

    await run(
      'restores a degraded OpenCode agent when reattach cannot be resolved and no live terminal exists',
      async () => {
        const state = createLaunchState();
        const webviewMessages: Array<Record<string, unknown>> = [];
        resolveRestoreSessionImpl = async () => ({ command: null, serverUrl: undefined });

        await restoreAgents(
          createExtensionContextStub([createPersistedOpenCodeAgent(15, 'OpenCode #15')]),
          state.nextAgentIdRef,
          state.nextTerminalIndexRef,
          state.agents,
          state.knownJsonlFiles,
          state.fileWatchers,
          state.pollingTimers,
          state.waitingTimers,
          state.permissionTimers,
          state.jsonlPollTimers,
          state.projectScanTimerRef,
          state.activeAgentIdRef,
          createWebviewStub(webviewMessages),
          state.persistAgents,
        );

        assert.equal(createdTerminals.length, 0);
        assert.equal(state.agents.get(15)?.terminalRef, undefined);
        assert.equal(state.agents.get(15)?.status, 'error');
        assert.equal(
          state.agents.get(15)?.statusDetail,
          'OpenCode session could not be reattached',
        );
        assert.deepEqual(webviewMessages, []);
      },
    );

    await run('skips restoring Claude agents when the persisted terminal is missing', async () => {
      const state = createLaunchState();

      await restoreAgents(
        createExtensionContextStub([createPersistedClaudeAgent(17, 'Claude Code #17')]),
        state.nextAgentIdRef,
        state.nextTerminalIndexRef,
        state.agents,
        state.knownJsonlFiles,
        state.fileWatchers,
        state.pollingTimers,
        state.waitingTimers,
        state.permissionTimers,
        state.jsonlPollTimers,
        state.projectScanTimerRef,
        state.activeAgentIdRef,
        state.webview,
        state.persistAgents,
      );

      assert.equal(createdTerminals.length, 0);
      assert.equal(state.agents.has(17), false);
      assert.equal(state.getPersistCalls(), 1);
    });

    await run(
      'keeps restored OpenCode agents with no transcript path when no persisted session can be resolved',
      async () => {
        const state = createLaunchState();
        const terminal = createTerminalStub('OpenCode #7');
        const timeoutCapture = captureSetTimeout(10_000);
        createdTerminals.push(terminal);
        resolveRestoreSessionImpl = async () => ({ command: null, serverUrl: undefined });

        try {
          await restoreAgents(
            createExtensionContextStub([createPersistedOpenCodeAgent(7, terminal.name)]),
            state.nextAgentIdRef,
            state.nextTerminalIndexRef,
            state.agents,
            state.knownJsonlFiles,
            state.fileWatchers,
            state.pollingTimers,
            state.waitingTimers,
            state.permissionTimers,
            state.jsonlPollTimers,
            state.projectScanTimerRef,
            state.activeAgentIdRef,
            state.webview,
            state.persistAgents,
          );

          const cleanup = timeoutCapture.callback();
          assert.equal(cleanup, null);

          assert.equal(state.agents.has(7), true);
          assert.equal(terminal.disposed, false);
          assert.deepEqual(terminal.sentTexts, []);
        } finally {
          timeoutCapture.restore();
        }
      },
    );

    await run(
      'preserves restored OpenCode session metadata without injecting a fresh attach command',
      async () => {
        const state = createLaunchState();
        const terminal = createTerminalStub('OpenCode #8');
        createdTerminals.push(terminal);
        resolveRestoreSessionImpl = async () => ({
          command:
            'opencode attach http://127.0.0.1:4096 --session session-123 --dir "/tmp/project"',
          serverUrl: 'http://127.0.0.1:4096',
        });

        await restoreAgents(
          createExtensionContextStub([createPersistedOpenCodeAgent(8, terminal.name)]),
          state.nextAgentIdRef,
          state.nextTerminalIndexRef,
          state.agents,
          state.knownJsonlFiles,
          state.fileWatchers,
          state.pollingTimers,
          state.waitingTimers,
          state.permissionTimers,
          state.jsonlPollTimers,
          state.projectScanTimerRef,
          state.activeAgentIdRef,
          state.webview,
          state.persistAgents,
        );

        assert.deepEqual(terminal.sentTexts, []);
        assert.equal(state.agents.get(8)?.runtimeSession?.serverUrl, 'http://127.0.0.1:4096');
      },
    );

    await run(
      'does not inject a fresh attach command into restored OpenCode terminals without transcripts',
      async () => {
        const state = createLaunchState();
        const terminal = createTerminalStub('OpenCode #13');
        createdTerminals.push(terminal);
        resolveRestoreSessionImpl = async () => ({
          command:
            'opencode attach http://127.0.0.1:4096 --session session-123 --dir "/tmp/project"',
          serverUrl: 'http://127.0.0.1:5001',
        });

        await restoreAgents(
          createExtensionContextStub([createPersistedOpenCodeAgent(13, terminal.name)]),
          state.nextAgentIdRef,
          state.nextTerminalIndexRef,
          state.agents,
          state.knownJsonlFiles,
          state.fileWatchers,
          state.pollingTimers,
          state.waitingTimers,
          state.permissionTimers,
          state.jsonlPollTimers,
          state.projectScanTimerRef,
          state.activeAgentIdRef,
          state.webview,
          state.persistAgents,
        );

        assert.deepEqual(terminal.sentTexts, []);
        assert.equal(state.agents.get(13)?.runtimeSession?.serverUrl, 'http://127.0.0.1:5001');
      },
    );

    await run(
      'degrades a restored OpenCode reattach failure locally and continues restoring other agents',
      async () => {
        const state = createLaunchState();
        const failedTerminal = createTerminalStub('OpenCode #10');
        const restoredTerminal = createTerminalStub('OpenCode #11');
        const timeoutCapture = captureSetTimeout(10_000);
        createdTerminals.push(failedTerminal, restoredTerminal);
        resolveRestoreSessionImpl = async (_runtimeId, _cwd, sessionId) => {
          if (sessionId === 'session-fail') {
            throw new Error('reattach failed');
          }
          return {
            command:
              'opencode attach http://127.0.0.1:4096 --session session-ok --dir "/tmp/project"',
            serverUrl: 'http://127.0.0.1:4096',
          };
        };

        try {
          await restoreAgents(
            createExtensionContextStub([
              createPersistedOpenCodeAgent(10, failedTerminal.name, 'session-fail'),
              createPersistedOpenCodeAgent(11, restoredTerminal.name, 'session-ok'),
            ]),
            state.nextAgentIdRef,
            state.nextTerminalIndexRef,
            state.agents,
            state.knownJsonlFiles,
            state.fileWatchers,
            state.pollingTimers,
            state.waitingTimers,
            state.permissionTimers,
            state.jsonlPollTimers,
            state.projectScanTimerRef,
            state.activeAgentIdRef,
            state.webview,
            state.persistAgents,
          );

          const cleanup = timeoutCapture.callback();
          assert.equal(cleanup, null);

          assert.equal(state.agents.get(10)?.status, 'error');
          assert.equal(state.agents.get(10)?.statusDetail, 'reattach failed');
          assert.deepEqual(failedTerminal.sentTexts, []);
          assert.equal(failedTerminal.disposed, false);

          assert.equal(state.agents.get(11)?.status, 'active');
          assert.deepEqual(restoredTerminal.sentTexts, []);
          assert.equal(restoredTerminal.disposed, false);
          assert.equal(state.agents.get(11)?.runtimeSession?.serverUrl, 'http://127.0.0.1:4096');
        } finally {
          timeoutCapture.restore();
        }
      },
    );

    await run(
      'keeps restored OpenCode agents after reattach when no activity appears',
      async () => {
        const state = createLaunchState();
        const terminal = createTerminalStub('OpenCode #8');
        const timeoutCapture = captureSetTimeout(10_000);
        const webviewMessages: Array<{ type: string; id: number }> = [];
        createdTerminals.push(terminal);
        resolveRestoreSessionImpl = async () => ({
          command:
            'opencode attach http://127.0.0.1:4096 --session session-123 --dir "/tmp/project"',
          serverUrl: 'http://127.0.0.1:4096',
        });

        try {
          await restoreAgents(
            createExtensionContextStub([createPersistedOpenCodeAgent(8, terminal.name)]),
            state.nextAgentIdRef,
            state.nextTerminalIndexRef,
            state.agents,
            state.knownJsonlFiles,
            state.fileWatchers,
            state.pollingTimers,
            state.waitingTimers,
            state.permissionTimers,
            state.jsonlPollTimers,
            state.projectScanTimerRef,
            state.activeAgentIdRef,
            {
              postMessage(message: { type: string; id: number }) {
                webviewMessages.push(message);
                return Promise.resolve(true);
              },
            } as unknown as vscode.Webview,
            state.persistAgents,
          );

          const cleanup = timeoutCapture.callback();
          assert.equal(cleanup, null);

          assert.equal(state.agents.has(8), true);
          assert.equal(terminal.disposed, false);
          assert.deepEqual(terminal.sentTexts, []);
          assert.deepEqual(webviewMessages, []);
        } finally {
          timeoutCapture.restore();
        }
      },
    );

    await run('updates restored OpenCode agents to the resolved live server URL', async () => {
      const state = createLaunchState();
      const terminal = createTerminalStub('OpenCode #9');
      createdTerminals.push(terminal);
      resolveRestoreSessionImpl = async () => ({
        command: 'opencode attach http://127.0.0.1:5001 --session session-123 --dir "/tmp/project"',
        serverUrl: 'http://127.0.0.1:5001',
      });

      await restoreAgents(
        createExtensionContextStub([createPersistedOpenCodeAgent(9, terminal.name)]),
        state.nextAgentIdRef,
        state.nextTerminalIndexRef,
        state.agents,
        state.knownJsonlFiles,
        state.fileWatchers,
        state.pollingTimers,
        state.waitingTimers,
        state.permissionTimers,
        state.jsonlPollTimers,
        state.projectScanTimerRef,
        state.activeAgentIdRef,
        state.webview,
        state.persistAgents,
      );

      assert.deepEqual(terminal.sentTexts, []);
      assert.equal(state.agents.get(9)?.runtimeSession?.serverUrl, 'http://127.0.0.1:5001');
    });

    await run(
      'does not reattach an OpenCode agent that is already tracked before webview restore',
      async () => {
        const state = createLaunchState();
        const terminal = createTerminalStub('OpenCode #12');
        createdTerminals.push(terminal);
        resolveRestoreSessionImpl = async () => ({
          command:
            'opencode attach http://127.0.0.1:4096 --session session-123 --dir "/tmp/project"',
          serverUrl: 'http://127.0.0.1:4096',
        });

        state.agents.set(12, {
          id: 12,
          runtimeId: 'opencode',
          terminalRef: terminal as unknown as vscode.Terminal,
          isExternal: false,
          projectDir: '/tmp/project',
          runtimeSession: {
            id: 'session-123',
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
          isWaiting: false,
          permissionSent: false,
        });

        await restoreAgents(
          createExtensionContextStub([createPersistedOpenCodeAgent(12, terminal.name)]),
          state.nextAgentIdRef,
          state.nextTerminalIndexRef,
          state.agents,
          state.knownJsonlFiles,
          state.fileWatchers,
          state.pollingTimers,
          state.waitingTimers,
          state.permissionTimers,
          state.jsonlPollTimers,
          state.projectScanTimerRef,
          state.activeAgentIdRef,
          state.webview,
          state.persistAgents,
        );

        assert.deepEqual(terminal.sentTexts, []);
        assert.equal(state.agents.size, 1);
        assert.equal(state.agents.get(12)?.terminalRef, terminal);
      },
    );

    await run('replays coarse error status from backend agent state', async () => {
      const messages: Array<Record<string, unknown>> = [];
      const agents = new Map<number, AgentState>();
      agents.set(4, {
        id: 4,
        runtimeId: 'opencode',
        isExternal: false,
        projectDir: '/tmp/project',
        runtimeSession: {
          id: 'session-4',
          serverUrl: 'http://127.0.0.1:4096',
        },
        activeToolIds: new Set(),
        activeToolStatuses: new Map(),
        activeToolNames: new Map(),
        activeSubagentToolIds: new Map(),
        activeSubagentToolNames: new Map(),
        activeSubagentTaskLabels: new Map(),
        backgroundAgentToolIds: new Set(),
        status: 'error',
        statusDetail: 'transport failed',
        isWaiting: false,
        permissionSent: false,
      });

      sendCurrentAgentStatuses(agents, createWebviewStub(messages));

      assert.deepEqual(messages, [
        {
          type: 'agentStatus',
          id: 4,
          status: 'error',
          detail: 'transport failed',
        },
      ]);
    });

    await run(
      'replays active tool, permission, and subagent state after existingAgents',
      async () => {
        const messages: Array<Record<string, unknown>> = [];
        const agents = new Map<number, AgentState>();
        agents.set(6, {
          id: 6,
          runtimeId: 'opencode',
          isExternal: false,
          projectDir: '/tmp/project',
          runtimeSession: {
            id: 'session-6',
            serverUrl: 'http://127.0.0.1:4096',
          },
          activeToolIds: new Set(['call-parent']),
          activeToolStatuses: new Map([['call-parent', 'running']]),
          activeToolNames: new Map([['call-parent', 'Task']]),
          activeSubagentToolIds: new Map([['call-parent', new Set(['sub-call-1'])]]),
          activeSubagentToolNames: new Map([['call-parent', new Map([['sub-call-1', 'Bash']])]]),
          activeSubagentTaskLabels: new Map([['call-parent', 'Phase 2 child task']]),
          backgroundAgentToolIds: new Set(),
          status: 'active',
          isWaiting: false,
          permissionSent: true,
        });

        sendExistingAgents(agents, createExtensionContextStub([]), createWebviewStub(messages));

        assert.deepEqual(messages, [
          {
            type: 'existingAgents',
            agents: [6],
            agentMeta: [],
            folderNames: {},
            externalAgents: {},
          },
          {
            type: 'agentToolStart',
            id: 6,
            toolId: 'call-parent',
            status: 'running',
            toolName: 'Task',
            taskLabel: 'Phase 2 child task',
          },
          {
            type: 'subagentToolStart',
            id: 6,
            parentToolId: 'call-parent',
            toolId: 'sub-call-1',
            status: 'Bash',
            taskLabel: 'Phase 2 child task',
          },
          {
            type: 'agentToolPermission',
            id: 6,
          },
          {
            type: 'subagentToolPermission',
            id: 6,
            parentToolId: 'call-parent',
          },
          {
            type: 'agentStatus',
            id: 6,
            status: 'active',
            detail: undefined,
          },
        ]);
      },
    );

    await run(
      'replays subagent task label even before any child tool status is known',
      async () => {
        const messages: Array<Record<string, unknown>> = [];
        const agents = new Map<number, AgentState>();
        agents.set(10, {
          id: 10,
          runtimeId: 'opencode',
          isExternal: false,
          projectDir: '/tmp/project',
          runtimeSession: {
            id: 'session-10',
            serverUrl: 'http://127.0.0.1:4096',
          },
          activeToolIds: new Set(['call-parent']),
          activeToolStatuses: new Map([['call-parent', 'running']]),
          activeToolNames: new Map([['call-parent', 'Task']]),
          activeSubagentToolIds: new Map([['call-parent', new Set(['sub-call-1'])]]),
          activeSubagentToolNames: new Map(),
          activeSubagentTaskLabels: new Map([['call-parent', 'Phase 2 child task']]),
          backgroundAgentToolIds: new Set(),
          status: 'active',
          isWaiting: false,
          permissionSent: false,
        });

        sendCurrentAgentStatuses(agents, createWebviewStub(messages));

        assert.deepEqual(messages, [
          {
            type: 'agentToolStart',
            id: 10,
            toolId: 'call-parent',
            status: 'running',
            toolName: 'Task',
            taskLabel: 'Phase 2 child task',
          },
          {
            type: 'subagentToolStart',
            id: 10,
            parentToolId: 'call-parent',
            toolId: 'sub-call-1',
            status: 'Task',
            taskLabel: 'Phase 2 child task',
          },
          {
            type: 'agentStatus',
            id: 10,
            status: 'active',
            detail: undefined,
          },
        ]);
      },
    );

    await run(
      'replays subagent permission when child-session IDs survive without subagent names',
      async () => {
        const messages: Array<Record<string, unknown>> = [];
        const agents = new Map<number, AgentState>();
        agents.set(9, {
          id: 9,
          runtimeId: 'opencode',
          isExternal: false,
          projectDir: '/tmp/project',
          runtimeSession: {
            id: 'session-9',
            serverUrl: 'http://127.0.0.1:4096',
          },
          activeToolIds: new Set(['call-parent']),
          activeToolStatuses: new Map([['call-parent', 'running']]),
          activeToolNames: new Map([['call-parent', 'Task']]),
          activeSubagentToolIds: new Map([['call-parent', new Set(['sub-call-1'])]]),
          activeSubagentToolNames: new Map(),
          activeSubagentTaskLabels: new Map([['call-parent', 'Phase 2 child task']]),
          backgroundAgentToolIds: new Set(),
          status: 'active',
          isWaiting: false,
          permissionSent: true,
        });

        sendCurrentAgentStatuses(agents, createWebviewStub(messages));

        assert.deepEqual(messages, [
          {
            type: 'agentToolStart',
            id: 9,
            toolId: 'call-parent',
            status: 'running',
            toolName: 'Task',
            taskLabel: 'Phase 2 child task',
          },
          {
            type: 'subagentToolStart',
            id: 9,
            parentToolId: 'call-parent',
            toolId: 'sub-call-1',
            status: 'Task',
            taskLabel: 'Phase 2 child task',
          },
          {
            type: 'agentToolPermission',
            id: 9,
          },
          {
            type: 'subagentToolPermission',
            id: 9,
            parentToolId: 'call-parent',
          },
          {
            type: 'agentStatus',
            id: 9,
            status: 'active',
            detail: undefined,
          },
        ]);
      },
    );

    console.log('agentManager test passed');
  } finally {
    moduleWithLoad._load = originalLoad;
  }
}

main().catch((error: unknown) => {
  throw error;
});
