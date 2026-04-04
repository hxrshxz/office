import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

import {
  getProjectDirPath,
  launchNewTerminal,
  launchRuntimeTerminal,
  persistAgents,
  removeAgent,
  restoreAgents,
  sendExistingAgents,
  sendLayout,
} from './agentManager.js';
import type { LoadedAssets } from './assetLoader.js';
import {
  loadCharacterSprites,
  loadDefaultLayout,
  loadFloorTiles,
  loadFurnitureAssets,
  loadWallTiles,
  mergeLoadedAssets,
  sendAssetsToWebview,
  sendCharacterSpritesToWebview,
  sendFloorTilesToWebview,
  sendWallTilesToWebview,
} from './assetLoader.js';
import { readConfig, writeConfig } from './configPersistence.js';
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
import type { OpenCodeOfficeEvent } from './openCodeActivitySource.js';
import { OpenCodeActivitySource } from './openCodeActivitySource.js';
import { getOpenCodeLaunchFailureMessage } from './runtimeAdapter.js';
import type { AgentState, OpenCodeActivityTransport } from './types.js';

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

  constructor(private readonly context: vscode.ExtensionContext) {}

  private get extensionUri(): vscode.Uri {
    return this.context.extensionUri;
  }

  private get webview(): vscode.Webview | undefined {
    return this.webviewView?.webview;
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
      this.webview,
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
      this.webview,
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
        const agent = this.agents.get(message.id);
        if (agent?.terminalRef && message.text) {
          agent.terminalRef.show();
          agent.terminalRef.sendText(message.text);
        }
      } else if (message.type === 'closeAgent') {
        const agent = this.agents.get(message.id);
        if (agent) {
          if (agent.terminalRef) {
            agent.terminalRef.dispose();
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
            webviewView.webview.postMessage({ type: 'agentClosed', id: message.id });
          }
        }
      } else if (message.type === 'saveAgentSeats') {
        // Store seat assignments in a separate key (never touched by persistAgents)
        console.log(`[Pixel Agents] saveAgentSeats:`, JSON.stringify(message.seats));
        this.context.workspaceState.update(WORKSPACE_KEY_AGENT_SEATS, message.seats);
      } else if (message.type === 'saveLayout') {
        this.layoutWatcher?.markOwnWrite();
        writeLayoutToFile(message.layout as Record<string, unknown>);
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
            this.webview?.postMessage({ type: 'agentClosed', id });
          }
        }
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
            this.webview,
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
        this.webview?.postMessage({
          type: 'settingsLoaded',
          soundEnabled,
          lastSeenVersion,
          extensionVersion,
          watchAllSessions,
          alwaysShowLabels,
          subagentDisplay,
          externalAssetDirectories: config.externalAssetDirectories,
        });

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
            this.webview,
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
              this.webview,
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
                    this.webview,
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
            this.webview,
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
          webviewView.webview.postMessage({ type: 'agentClosed', id });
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

  dispose() {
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
