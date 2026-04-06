import * as fs from 'fs';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';

import {
  CLAUDE_TERMINAL_NAME_PREFIX,
  OPENCODE_SERVER_HOST,
  OPENCODE_TERMINAL_NAME_PREFIX,
} from './constants.js';
import { buildOpenCodeAttachCommand, extractOpenCodeSessionId } from './openCodeSession.js';

export interface RuntimeLaunchOptions {
  bypassPermissions?: boolean;
}

export interface OpenCodeLaunchFailureMessage {
  severity: 'error' | 'warning';
  message: string;
}

export interface RuntimeAdapter {
  id: string;
  displayName: string;
  terminalNamePrefix: string;
  transcriptFileExtension: string;
  getProjectDir(cwd: string): string;
  getTranscriptFile(projectDir: string, sessionId: string): string;
  buildLaunchCommand(sessionId: string, options?: RuntimeLaunchOptions): string;
  getGlobalProjectsRoot(): string;
  resolveExistingProjectDir(projectDir: string): string;
  launchSession?(
    cwd: string,
    sessionId: string,
    options?: RuntimeLaunchOptions,
  ): Promise<{ sessionId: string; serverUrl?: string }>;
  reopenSessionCommand?(cwd: string, sessionId: string, serverUrl?: string): string;
}

export type PromptDeliveryMode = 'terminal' | 'opencode' | 'unsupported';

export async function resolveRestoreSession(
  runtimeId: string,
  cwd: string,
  sessionId: string,
  serverUrl?: string,
): Promise<{ command: string; serverUrl?: string }> {
  const runtime = getRuntimeAdapterById(runtimeId);
  if (runtime.id !== openCodeRuntimeAdapter.id) {
    return {
      command:
        runtime.reopenSessionCommand?.(cwd, sessionId, serverUrl) ??
        runtime.buildLaunchCommand(sessionId),
      serverUrl,
    };
  }

  if (serverUrl && (await isOpenCodeServerHealthy(serverUrl))) {
    return {
      command: openCodeRuntimeAdapter.reopenSessionCommand?.(cwd, sessionId, serverUrl) ?? '',
      serverUrl,
    };
  }

  const launchedServerUrl = await ensureOpenCodeServer(cwd);
  return {
    command:
      openCodeRuntimeAdapter.reopenSessionCommand?.(cwd, sessionId, launchedServerUrl) ??
      openCodeRuntimeAdapter.buildLaunchCommand(sessionId),
    serverUrl: launchedServerUrl,
  };
}

export async function resolveRestoreSessionCommand(
  runtimeId: string,
  cwd: string,
  sessionId: string,
  serverUrl?: string,
): Promise<string> {
  return (await resolveRestoreSession(runtimeId, cwd, sessionId, serverUrl)).command;
}

function getClaudeProjectsRoot(): string {
  return path.join(os.homedir(), '.claude', 'projects');
}

function getClaudeProjectDirName(cwd: string): string {
  return cwd.replace(/[^a-zA-Z0-9-]/g, '-');
}

function resolveClaudeProjectDir(projectDir: string): string {
  if (fs.existsSync(projectDir)) {
    return projectDir;
  }

  const projectsRoot = getClaudeProjectsRoot();
  try {
    if (!fs.existsSync(projectsRoot)) {
      return projectDir;
    }
    const candidates = fs.readdirSync(projectsRoot);
    const dirName = path.basename(projectDir).toLowerCase();
    const match = candidates.find((candidate) => candidate.toLowerCase() === dirName);
    if (!match) {
      return projectDir;
    }
    return path.join(projectsRoot, match);
  } catch {
    return projectDir;
  }
}

export const claudeCodeRuntimeAdapter: RuntimeAdapter = {
  id: 'claude-code',
  displayName: 'Claude Code',
  terminalNamePrefix: CLAUDE_TERMINAL_NAME_PREFIX,
  transcriptFileExtension: '.jsonl',
  getProjectDir(cwd: string): string {
    const dirName = getClaudeProjectDirName(cwd);
    return path.join(getClaudeProjectsRoot(), dirName);
  },
  getTranscriptFile(projectDir: string, sessionId: string): string {
    return path.join(projectDir, `${sessionId}.jsonl`);
  },
  buildLaunchCommand(sessionId: string, options?: RuntimeLaunchOptions): string {
    return options?.bypassPermissions
      ? `claude --session-id ${sessionId} --dangerously-skip-permissions`
      : `claude --session-id ${sessionId}`;
  },
  getGlobalProjectsRoot(): string {
    return getClaudeProjectsRoot();
  },
  resolveExistingProjectDir(projectDir: string): string {
    return resolveClaudeProjectDir(projectDir);
  },
};

const openCodeServerUrls = new Map<string, string>();
const openCodeServerStarts = new Map<string, Promise<string>>();

async function getAvailablePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, OPENCODE_SERVER_HOST, () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Could not allocate OpenCode server port')));
        return;
      }
      const { port } = address;
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(port);
      });
    });
  });
}

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`OpenCode request failed: ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as unknown;
}

async function isOpenCodeServerHealthy(serverUrl: string): Promise<boolean> {
  try {
    const health = (await fetchJson(`${serverUrl}/global/health`)) as { healthy?: boolean };
    return health.healthy === true;
  } catch {
    return false;
  }
}

async function waitForOpenCodeServer(serverUrl: string): Promise<void> {
  const { OPENCODE_SERVER_READY_TIMEOUT_MS } = await import('./constants.js');
  const deadline = Date.now() + OPENCODE_SERVER_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await isOpenCodeServerHealthy(serverUrl)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for OpenCode server at ${serverUrl}`);
}

async function ensureOpenCodeServer(cwd: string): Promise<string> {
  const existing = openCodeServerUrls.get(cwd);
  if (existing && (await isOpenCodeServerHealthy(existing))) {
    return existing;
  }

  const inFlight = openCodeServerStarts.get(cwd);
  if (inFlight) {
    return await inFlight;
  }

  const startupPromise = (async (): Promise<string> => {
    const port = await getAvailablePort();
    const serverUrl = `http://${OPENCODE_SERVER_HOST}:${port}`;
    const childProcess = await import('child_process');
    const child = childProcess.spawn(
      'opencode',
      ['serve', '--hostname', OPENCODE_SERVER_HOST, '--port', String(port)],
      {
        cwd,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      },
    );
    const childErrorPromise = new Promise<never>((_resolve, reject) => {
      child.once('error', reject);
    });
    child.unref();

    openCodeServerUrls.set(cwd, serverUrl);
    try {
      await Promise.race([waitForOpenCodeServer(serverUrl), childErrorPromise]);
      return serverUrl;
    } catch (error) {
      openCodeServerUrls.delete(cwd);
      throw error;
    } finally {
      openCodeServerStarts.delete(cwd);
    }
  })();

  openCodeServerStarts.set(cwd, startupPromise);
  return await startupPromise;
}

export const openCodeRuntimeAdapter: RuntimeAdapter = {
  id: 'opencode',
  displayName: 'OpenCode',
  terminalNamePrefix: OPENCODE_TERMINAL_NAME_PREFIX,
  transcriptFileExtension: '',
  getProjectDir(cwd: string): string {
    return cwd;
  },
  getTranscriptFile(): string {
    return '';
  },
  buildLaunchCommand(sessionId: string): string {
    return `opencode --session ${sessionId}`;
  },
  getGlobalProjectsRoot(): string {
    return '';
  },
  resolveExistingProjectDir(projectDir: string): string {
    return projectDir;
  },
  async launchSession(
    cwd: string,
    _sessionId: string,
    options?: RuntimeLaunchOptions,
  ): Promise<{ sessionId: string; serverUrl?: string }> {
    const serverUrl = await ensureOpenCodeServer(cwd);
    const payload = await fetchJson(`${serverUrl}/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(options?.bypassPermissions ? { permission: 'allow' } : {}),
    });
    return {
      sessionId: extractOpenCodeSessionId(payload),
      serverUrl,
    };
  },
  reopenSessionCommand(cwd: string, sessionId: string, serverUrl?: string): string {
    if (!serverUrl) {
      return this.buildLaunchCommand(sessionId);
    }
    return buildOpenCodeAttachCommand(serverUrl ?? '', sessionId, cwd);
  },
};

export function getOpenCodeLaunchFailureMessage(error: unknown): OpenCodeLaunchFailureMessage {
  const detail = error instanceof Error ? error.message : String(error);
  if (detail.includes('spawn opencode ENOENT')) {
    return {
      severity: 'error',
      message:
        'Pixel Agents: OpenCode CLI not found. Install `opencode` and make sure it is available on your PATH, then try again.',
    };
  }
  if (detail.includes('Timed out waiting for OpenCode server')) {
    return {
      severity: 'warning',
      message:
        'Pixel Agents: OpenCode failed to start for this workspace. Run `opencode serve` in the folder to inspect the startup error, then try again.',
    };
  }
  return {
    severity: 'warning',
    message:
      'Pixel Agents: OpenCode could not start. Check the VS Code developer console for details, then try again.',
  };
}

export function getDefaultRuntimeAdapter(): RuntimeAdapter {
  return claudeCodeRuntimeAdapter;
}

export function getTranscriptRuntimeAdapter(): RuntimeAdapter {
  return claudeCodeRuntimeAdapter;
}

export function getRuntimeAdapterById(runtimeId?: string): RuntimeAdapter {
  return runtimeId === openCodeRuntimeAdapter.id
    ? openCodeRuntimeAdapter
    : claudeCodeRuntimeAdapter;
}

export function getPromptDeliveryMode(
  runtimeId: string | undefined,
  hasTerminal: boolean,
): PromptDeliveryMode {
  if (hasTerminal) {
    return 'terminal';
  }
  if (runtimeId === openCodeRuntimeAdapter.id) {
    return 'opencode';
  }
  return 'unsupported';
}
