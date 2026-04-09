import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

import {
  JSONL_POLL_INTERVAL_MS,
  TERMINAL_NAME_PREFIX,
  WORKSPACE_KEY_AGENT_SEATS,
  WORKSPACE_KEY_AGENTS,
} from './constants.js';
import { migrateAndLoadLayout } from './layoutPersistence.js';
import {
  createClaudeCodeTranscriptState,
  getClaudeCodeTranscriptState,
} from './runtimes/claudeCode/state.js';
import {
  getDefaultRuntimeAdapter,
  getRuntimeAdapterById,
  getTranscriptFileWatcher,
  getTranscriptRuntimeAdapter,
  resolveRestoreSession,
  runtimeSupportsTranscript,
} from './runtimes/registry/runtimeRegistry.js';
import { cancelPermissionTimer, cancelWaitingTimer } from './runtimes/shared/timerManager.js';
import type { AgentState, PersistedAgent } from './types.js';

export function buildCollabAgentSnapshots(agents: Map<number, AgentState>) {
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
}

export function getProjectDirPath(cwd?: string): string {
  return getProjectDirPathForRuntime(getTranscriptRuntimeAdapter().id, cwd);
}

export function getProjectDirPathForRuntime(runtimeId: string, cwd?: string): string {
  const runtime = getRuntimeAdapterById(runtimeId);
  const transcript = runtime.transcript;
  const workspacePath = cwd || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || os.homedir();
  const projectDir = runtime.getProjectDir(workspacePath);
  const resolvedProjectDir = transcript?.resolveExistingProjectDir(projectDir) ?? projectDir;
  console.log(
    `[Pixel Agents] Project dir (${runtime.id}): ${workspacePath} → ${path.basename(projectDir)}`,
  );

  if (resolvedProjectDir !== projectDir) {
    console.log(
      `[Pixel Agents] Project dir not found, using case-insensitive match: ${path.basename(projectDir)} → ${path.basename(resolvedProjectDir)}`,
    );
    return resolvedProjectDir;
  }

  if (!fs.existsSync(projectDir)) {
    try {
      const projectsRoot = transcript?.getGlobalProjectsRoot();
      if (!projectsRoot) {
        return resolvedProjectDir;
      }
      if (fs.existsSync(projectsRoot)) {
        const candidates = fs.readdirSync(projectsRoot);
        console.warn(
          `[Pixel Agents] Project dir does not exist: ${projectDir}. ` +
            `Available dirs (${candidates.length}): ${candidates.slice(0, 5).join(', ')}${candidates.length > 5 ? '...' : ''}`,
        );
      }
    } catch {
      // Ignore scan errors
    }
  }

  return resolvedProjectDir;
}

export async function launchNewTerminal(
  nextAgentIdRef: { current: number },
  nextTerminalIndexRef: { current: number },
  agents: Map<number, AgentState>,
  activeAgentIdRef: { current: number | null },
  knownJsonlFiles: Set<string>,
  fileWatchers: Map<number, fs.FSWatcher>,
  pollingTimers: Map<number, ReturnType<typeof setInterval>>,
  waitingTimers: Map<number, ReturnType<typeof setTimeout>>,
  permissionTimers: Map<number, ReturnType<typeof setTimeout>>,
  jsonlPollTimers: Map<number, ReturnType<typeof setInterval>>,
  projectScanTimerRef: { current: ReturnType<typeof setInterval> | null },
  webview: vscode.Webview | undefined,
  persistAgents: () => void,
  folderPath?: string,
  bypassPermissions?: boolean,
): Promise<void> {
  await launchRuntimeTerminal(
    getDefaultRuntimeAdapter().id,
    nextAgentIdRef,
    nextTerminalIndexRef,
    agents,
    activeAgentIdRef,
    knownJsonlFiles,
    fileWatchers,
    pollingTimers,
    waitingTimers,
    permissionTimers,
    jsonlPollTimers,
    projectScanTimerRef,
    webview,
    persistAgents,
    folderPath,
    bypassPermissions,
  );
}

export async function launchRuntimeTerminal(
  runtimeId: string,
  nextAgentIdRef: { current: number },
  nextTerminalIndexRef: { current: number },
  agents: Map<number, AgentState>,
  activeAgentIdRef: { current: number | null },
  knownJsonlFiles: Set<string>,
  fileWatchers: Map<number, fs.FSWatcher>,
  pollingTimers: Map<number, ReturnType<typeof setInterval>>,
  waitingTimers: Map<number, ReturnType<typeof setTimeout>>,
  permissionTimers: Map<number, ReturnType<typeof setTimeout>>,
  jsonlPollTimers: Map<number, ReturnType<typeof setInterval>>,
  projectScanTimerRef: { current: ReturnType<typeof setInterval> | null },
  webview: vscode.Webview | undefined,
  persistAgents: () => void,
  folderPath?: string,
  bypassPermissions?: boolean,
  onAgentCreated?: (agent: AgentState) => Promise<void> | void,
): Promise<void> {
  const runtime = getRuntimeAdapterById(runtimeId);
  const folders = vscode.workspace.workspaceFolders;
  const cwd = folderPath || folders?.[0]?.uri.fsPath || os.homedir();
  const isMultiRoot = !!(folders && folders.length > 1);

  const requestedSessionId = crypto.randomUUID();
  const launchedSession = runtime.launchSession
    ? await runtime.launchSession(cwd, requestedSessionId, { bypassPermissions })
    : { sessionId: requestedSessionId };
  const sessionId = launchedSession.sessionId;
  const idx = nextTerminalIndexRef.current++;
  const terminal = vscode.window.createTerminal({
    name: `${runtime.terminalNamePrefix || TERMINAL_NAME_PREFIX} #${idx}`,
    cwd,
  });
  terminal.show();
  const launchCommand = runtime.reopenSessionCommand
    ? runtime.reopenSessionCommand(cwd, sessionId, launchedSession.serverUrl)
    : runtime.buildLaunchCommand(sessionId, { bypassPermissions });
  terminal.sendText(launchCommand);

  const projectDir = getProjectDirPathForRuntime(runtime.id, cwd);

  // Pre-register expected JSONL file so project scan won't treat it as a /clear file
  const expectedFile = runtime.transcript?.getTranscriptFile(projectDir, sessionId);
  if (expectedFile) {
    knownJsonlFiles.add(expectedFile);
  }

  // Create agent immediately (before JSONL file exists)
  const id = nextAgentIdRef.current++;
  const folderName = isMultiRoot && cwd ? path.basename(cwd) : undefined;
  const claudeCode = runtime.id === 'claude-code' ? createClaudeCodeTranscriptState() : undefined;
  const agent: AgentState = {
    id,
    runtimeId: runtime.id,
    terminalRef: terminal,
    isExternal: false,
    projectDir,
    transcriptFile: expectedFile,
    runtimeSession: { id: sessionId, serverUrl: launchedSession.serverUrl },
    claudeCode,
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
    folderName,
  };

  agents.set(id, agent);
  activeAgentIdRef.current = id;
  persistAgents();
  console.log(`[Pixel Agents] Agent ${id}: created for terminal ${terminal.name}`);
  webview?.postMessage({ type: 'agentCreated', id, folderName });
  await onAgentCreated?.(agent);

  if (expectedFile) {
    getTranscriptFileWatcher(runtime.id)?.ensureProjectScan(
      projectDir,
      knownJsonlFiles,
      projectScanTimerRef,
      activeAgentIdRef,
      nextAgentIdRef,
      agents,
      fileWatchers,
      pollingTimers,
      waitingTimers,
      permissionTimers,
      webview,
      persistAgents,
    );
  }

  if (!expectedFile) {
    return;
  }

  // Poll for the specific JSONL file to appear
  let pollCount = 0;
  console.log(`[Pixel Agents] Agent ${id}: waiting for JSONL at ${agent.transcriptFile}`);
  const pollTimer = setInterval(() => {
    pollCount++;
    try {
      if (fs.existsSync(agent.transcriptFile!)) {
        console.log(
          `[Pixel Agents] Agent ${id}: found JSONL file ${path.basename(agent.transcriptFile!)} (after ${pollCount}s)`,
        );
        clearInterval(pollTimer);
        jsonlPollTimers.delete(id);
        getTranscriptFileWatcher(agent.runtimeId)?.startFileWatching(
          id,
          agent.transcriptFile!,
          agents,
          fileWatchers,
          pollingTimers,
          waitingTimers,
          permissionTimers,
          webview,
        );
        getTranscriptFileWatcher(agent.runtimeId)?.readNewLines(
          id,
          agents,
          waitingTimers,
          permissionTimers,
          webview,
        );
      } else if (pollCount === 10) {
        // After 10s of polling, warn with path details to help diagnose path encoding mismatches
        const dirExists = fs.existsSync(projectDir);
        let dirContents = '';
        if (dirExists) {
          try {
            const files = fs.readdirSync(projectDir).filter((f) => f.endsWith('.jsonl'));
            dirContents =
              files.length > 0
                ? `Dir has ${files.length} JSONL file(s): ${files.slice(0, 3).join(', ')}${files.length > 3 ? '...' : ''}`
                : 'Dir exists but has no JSONL files';
          } catch {
            dirContents = 'Dir exists but unreadable';
          }
        } else {
          dirContents = 'Dir does not exist';
        }
        console.warn(
          `[Pixel Agents] Agent ${id}: JSONL file not found after 10s. ` +
            `Expected: ${agent.transcriptFile}. ${dirContents}`,
        );
      }
    } catch {
      /* file may not exist yet */
    }
  }, JSONL_POLL_INTERVAL_MS);
  jsonlPollTimers.set(id, pollTimer);
}

export function removeAgent(
  agentId: number,
  agents: Map<number, AgentState>,
  fileWatchers: Map<number, fs.FSWatcher>,
  pollingTimers: Map<number, ReturnType<typeof setInterval>>,
  waitingTimers: Map<number, ReturnType<typeof setTimeout>>,
  permissionTimers: Map<number, ReturnType<typeof setTimeout>>,
  jsonlPollTimers: Map<number, ReturnType<typeof setInterval>>,
  persistAgents: () => void,
): void {
  const agent = agents.get(agentId);
  if (!agent) return;

  // Stop JSONL poll timer
  const jpTimer = jsonlPollTimers.get(agentId);
  if (jpTimer) {
    clearInterval(jpTimer);
  }
  jsonlPollTimers.delete(agentId);

  // Stop file watching
  fileWatchers.get(agentId)?.close();
  fileWatchers.delete(agentId);
  const pt = pollingTimers.get(agentId);
  if (pt) {
    clearInterval(pt);
  }
  pollingTimers.delete(agentId);

  // Cancel timers
  cancelWaitingTimer(agentId, waitingTimers);
  cancelPermissionTimer(agentId, permissionTimers);

  // Remove from maps
  agents.delete(agentId);
  persistAgents();
}

export function persistAgents(
  agents: Map<number, AgentState>,
  context: vscode.ExtensionContext,
): void {
  const persisted: PersistedAgent[] = [];
  for (const agent of agents.values()) {
    persisted.push({
      id: agent.id,
      runtimeId: agent.runtimeId,
      terminalName: agent.terminalRef?.name ?? '',
      isExternal: agent.isExternal || undefined,
      transcriptFile: agent.transcriptFile,
      projectDir: agent.projectDir,
      runtimeSession: agent.runtimeSession,
      folderName: agent.folderName,
    });
  }
  context.workspaceState.update(WORKSPACE_KEY_AGENTS, persisted);
}

export async function restoreAgents(
  context: vscode.ExtensionContext,
  nextAgentIdRef: { current: number },
  nextTerminalIndexRef: { current: number },
  agents: Map<number, AgentState>,
  knownJsonlFiles: Set<string>,
  fileWatchers: Map<number, fs.FSWatcher>,
  pollingTimers: Map<number, ReturnType<typeof setInterval>>,
  waitingTimers: Map<number, ReturnType<typeof setTimeout>>,
  permissionTimers: Map<number, ReturnType<typeof setTimeout>>,
  jsonlPollTimers: Map<number, ReturnType<typeof setInterval>>,
  projectScanTimerRef: { current: ReturnType<typeof setInterval> | null },
  activeAgentIdRef: { current: number | null },
  webview: vscode.Webview | undefined,
  doPersist: () => void,
): Promise<void> {
  const persisted = context.workspaceState.get<PersistedAgent[]>(WORKSPACE_KEY_AGENTS, []);
  if (persisted.length === 0) return;

  const liveTerminals = vscode.window.terminals;
  let maxId = 0;
  let maxIdx = 0;
  let restoredProjectDir: string | null = null;

  for (const p of persisted) {
    if (agents.has(p.id)) {
      continue;
    }

    const runtime = getRuntimeAdapterById(p.runtimeId);
    // Backward-compat: read legacy `jsonlFile` field when `transcriptFile` is absent
    const transcriptFile = p.transcriptFile ?? p.jsonlFile;
    const persistedRuntimeSession =
      p.runtimeSession ??
      (p.openCodeSessionId
        ? {
            id: p.openCodeSessionId,
            serverUrl: p.openCodeServerUrl,
          }
        : undefined);
    const restoreFailureDetail =
      runtime.restoreSessionFailureDetail ?? 'Session could not be reattached';
    let terminal: vscode.Terminal | undefined;
    const isExternal = p.isExternal ?? false;
    let degradedRestore = false;
    let restoredSession:
      | {
          command: string | null;
          serverUrl?: string;
        }
      | undefined;

    if (isExternal) {
      // External agents — restore if transcript file still exists on disk
      try {
        if (!transcriptFile || !fs.existsSync(transcriptFile)) continue;
      } catch {
        continue;
      }
    } else {
      // Terminal agents — find matching terminal by name
      terminal = liveTerminals.find((t) => t.name === p.terminalName);
      if (!terminal) {
        if (!runtime.keepsTerminalSessionWithoutTranscript) {
          continue;
        }
        if (!persistedRuntimeSession?.id) {
          continue;
        }

        try {
          restoredSession = await resolveRestoreSession(
            runtime.id,
            p.projectDir,
            persistedRuntimeSession.id,
            persistedRuntimeSession.serverUrl,
          );
        } catch (error) {
          const detail = error instanceof Error ? error.message : restoreFailureDetail;
          console.error(`[Pixel Agents] Restored ${runtime.displayName} agent ${p.id}: ${detail}`);
          restoredSession = { command: null, serverUrl: persistedRuntimeSession.serverUrl };
        }

        if (!restoredSession.command) {
          degradedRestore = true;
          console.warn(
            `[Pixel Agents] Restored ${runtime.displayName} agent ${p.id}: ${restoreFailureDetail}`,
          );
        }

        if (restoredSession.command) {
          terminal = vscode.window.createTerminal({
            name: p.terminalName,
            cwd: p.projectDir,
          });
          terminal.show();
          terminal.sendText(restoredSession.command);
          console.log(
            `[Pixel Agents] Restored ${runtime.displayName} agent ${p.id}: reattached terminal`,
          );
        }
      }
    }

    const agent: AgentState = {
      id: p.id,
      runtimeId: p.runtimeId ?? runtime.id,
      terminalRef: terminal,
      isExternal,
      projectDir: p.projectDir,
      transcriptFile,
      runtimeSession: persistedRuntimeSession,
      claudeCode: transcriptFile ? createClaudeCodeTranscriptState() : undefined,
      activeToolIds: new Set(),
      activeToolStatuses: new Map(),
      activeToolNames: new Map(),
      activeSubagentToolIds: new Map(),
      activeSubagentToolNames: new Map(),
      activeSubagentTaskLabels: new Map(),
      backgroundAgentToolIds: new Set(),
      status: degradedRestore ? 'error' : 'active',
      statusDetail: degradedRestore ? restoreFailureDetail : undefined,
      isWaiting: false,
      permissionSent: false,
      folderName: p.folderName,
    };

    agents.set(p.id, agent);
    if (transcriptFile) {
      knownJsonlFiles.add(transcriptFile);
    }
    if (isExternal) {
      console.log(
        `[Pixel Agents] Restored external agent ${p.id} → ${path.basename(transcriptFile ?? '')}`,
      );
    } else {
      console.log(`[Pixel Agents] Restored agent ${p.id} → terminal "${p.terminalName}"`);
    }

    if (p.id > maxId) maxId = p.id;
    // Extract terminal index from name like "Claude Code #3"
    const match = p.terminalName.match(/#(\d+)$/);
    if (match) {
      const idx = parseInt(match[1], 10);
      if (idx > maxIdx) maxIdx = idx;
    }

    restoredProjectDir = transcriptFile ? p.projectDir : restoredProjectDir;

    if (!transcriptFile) {
      if (terminal && persistedRuntimeSession?.id) {
        try {
          const resolvedSession =
            restoredSession ??
            (await resolveRestoreSession(
              runtime.id,
              p.projectDir,
              persistedRuntimeSession.id,
              persistedRuntimeSession.serverUrl,
            ));
          if (resolvedSession.serverUrl) {
            agent.runtimeSession = {
              id: agent.runtimeSession?.id ?? persistedRuntimeSession.id,
              serverUrl: resolvedSession.serverUrl,
            };
          }
          const reopenCommand = resolvedSession.command;
          if (reopenCommand && runtime.restoreTerminalSessionBySendingCommand !== false) {
            terminal.sendText(reopenCommand);
          } else if (runtime.restoreTerminalSessionBySendingCommand === false) {
            console.log(
              restoredSession
                ? `[Pixel Agents] Restored ${runtime.displayName} agent ${p.id}: reattached missing terminal from persisted session metadata`
                : `[Pixel Agents] Restored ${runtime.displayName} agent ${p.id}: preserving restored session metadata without injecting attach`,
            );
          }
        } catch (error) {
          if (runtime.restoreTerminalSessionBySendingCommand === false) {
            const detail =
              error instanceof Error ? error.message : `${runtime.displayName} reattach failed`;
            agent.status = 'error';
            agent.statusDetail = detail;
            console.error(
              `[Pixel Agents] Restored ${runtime.displayName} agent ${p.id}: ${detail}`,
            );
          } else {
            throw error;
          }
        }
      }
      continue;
    }

    // Start file watching if transcript file exists, skipping to end of file
    try {
      if (fs.existsSync(transcriptFile!)) {
        const stat = fs.statSync(transcriptFile!);
        getClaudeCodeTranscriptState(agent).fileOffset = stat.size;
        getTranscriptFileWatcher(agent.runtimeId)?.startFileWatching(
          p.id,
          transcriptFile!,
          agents,
          fileWatchers,
          pollingTimers,
          waitingTimers,
          permissionTimers,
          webview,
        );
      } else {
        // Poll for the file to appear
        const pollTimer = setInterval(() => {
          try {
            if (agent.transcriptFile && fs.existsSync(agent.transcriptFile)) {
              console.log(`[Pixel Agents] Restored agent ${p.id}: found JSONL file`);
              clearInterval(pollTimer);
              jsonlPollTimers.delete(p.id);
              const stat = fs.statSync(agent.transcriptFile);
              getClaudeCodeTranscriptState(agent).fileOffset = stat.size;
              getTranscriptFileWatcher(agent.runtimeId)?.startFileWatching(
                p.id,
                agent.transcriptFile,
                agents,
                fileWatchers,
                pollingTimers,
                waitingTimers,
                permissionTimers,
                webview,
              );
            }
          } catch {
            /* file may not exist yet */
          }
        }, JSONL_POLL_INTERVAL_MS);
        jsonlPollTimers.set(p.id, pollTimer);
      }
    } catch {
      /* ignore errors during restore */
    }
  }

  // After a short delay, remove restored terminal agents that never received data.
  // These are dead terminals restored by VS Code (e.g., after /clear or restart)
  // where Claude is no longer running.
  const restoredTerminalIds = [...agents.entries()]
    .filter(
      ([, a]) =>
        !a.isExternal &&
        a.terminalRef &&
        !(
          getRuntimeAdapterById(a.runtimeId).keepsTerminalSessionWithoutTranscript &&
          !a.transcriptFile
        ) &&
        runtimeSupportsTranscript(a.runtimeId),
    )
    .map(([id]) => id);
  if (restoredTerminalIds.length > 0) {
    setTimeout(() => {
      for (const id of restoredTerminalIds) {
        const agent = agents.get(id);
        if (
          agent &&
          !agent.isExternal &&
          getClaudeCodeTranscriptState(agent).linesProcessed === 0
        ) {
          console.log(`[Pixel Agents] Removing restored terminal agent ${id}: no data received`);
          agent.terminalRef?.dispose();
          removeAgent(
            id,
            agents,
            fileWatchers,
            pollingTimers,
            waitingTimers,
            permissionTimers,
            jsonlPollTimers,
            doPersist,
          );
          webview?.postMessage({ type: 'agentClosed', id });
        }
      }
    }, 10_000); // 10 seconds grace period
  }

  // Advance counters past restored IDs
  if (maxId >= nextAgentIdRef.current) {
    nextAgentIdRef.current = maxId + 1;
  }
  if (maxIdx >= nextTerminalIndexRef.current) {
    nextTerminalIndexRef.current = maxIdx + 1;
  }

  // Re-persist cleaned-up list (removes entries whose terminals are gone)
  doPersist();

  // Start project scan for /clear detection
  if (restoredProjectDir) {
    getTranscriptFileWatcher()?.ensureProjectScan(
      restoredProjectDir,
      knownJsonlFiles,
      projectScanTimerRef,
      activeAgentIdRef,
      nextAgentIdRef,
      agents,
      fileWatchers,
      pollingTimers,
      waitingTimers,
      permissionTimers,
      webview,
      doPersist,
    );
  }
}

export function sendExistingAgents(
  agents: Map<number, AgentState>,
  context: vscode.ExtensionContext,
  webview: vscode.Webview | undefined,
): void {
  if (!webview) return;
  const agentIds: number[] = [];
  for (const id of agents.keys()) {
    agentIds.push(id);
  }
  agentIds.sort((a, b) => a - b);

  // Include persisted palette/seatId from separate key
  const agentMeta = context.workspaceState.get<
    Record<string, { palette?: number; seatId?: string }>
  >(WORKSPACE_KEY_AGENT_SEATS, {});

  // Include folderName and isExternal per agent
  const folderNames: Record<number, string> = {};
  const externalAgents: Record<number, boolean> = {};
  for (const [id, agent] of agents) {
    if (agent.folderName) {
      folderNames[id] = agent.folderName;
    }
    if (agent.isExternal) {
      externalAgents[id] = true;
    }
  }
  console.log(
    `[Pixel Agents] sendExistingAgents: agents=${JSON.stringify(agentIds)}, meta=${JSON.stringify(agentMeta)}`,
  );

  webview.postMessage({
    type: 'existingAgents',
    agents: agentIds,
    agentMeta,
    folderNames,
    externalAgents,
  });

  sendCurrentAgentStatuses(agents, webview);
}

export function sendCurrentAgentStatuses(
  agents: Map<number, AgentState>,
  webview: vscode.Webview | undefined,
): void {
  if (!webview) return;
  for (const [agentId, agent] of agents) {
    // Re-send active tools
    for (const [toolId, status] of agent.activeToolStatuses) {
      const taskLabel = agent.activeSubagentTaskLabels.get(toolId);
      webview.postMessage({
        type: 'agentToolStart',
        id: agentId,
        toolId,
        status,
        ...(agent.activeToolNames.has(toolId)
          ? { toolName: agent.activeToolNames.get(toolId) }
          : {}),
        ...(taskLabel ? { taskLabel } : {}),
      });
    }
    for (const [parentToolId, subagentToolIds] of agent.activeSubagentToolIds) {
      const subagentToolNames = agent.activeSubagentToolNames.get(parentToolId);
      const taskLabel = agent.activeSubagentTaskLabels.get(parentToolId);
      for (const toolId of subagentToolIds) {
        webview.postMessage({
          type: 'subagentToolStart',
          id: agentId,
          parentToolId,
          toolId,
          status: subagentToolNames?.get(toolId) ?? 'Task',
          ...(taskLabel ? { taskLabel } : {}),
        });
      }
    }
    if (agent.permissionSent) {
      webview.postMessage({
        type: 'agentToolPermission',
        id: agentId,
      });
      for (const [parentToolId, subagentToolIds] of agent.activeSubagentToolIds) {
        if (subagentToolIds.size === 0) {
          continue;
        }
        webview.postMessage({
          type: 'subagentToolPermission',
          id: agentId,
          parentToolId,
        });
      }
    }
    webview.postMessage({
      type: 'agentStatus',
      id: agentId,
      status: agent.status,
      detail: agent.statusDetail,
    });
  }
}

export function sendLayout(
  context: vscode.ExtensionContext,
  webview: vscode.Webview | undefined,
  defaultLayout?: Record<string, unknown> | null,
): void {
  if (!webview) return;
  const result = migrateAndLoadLayout(context, defaultLayout);
  webview.postMessage({
    type: 'layoutLoaded',
    layout: result?.layout ?? null,
    wasReset: result?.wasReset ?? false,
  });
}
