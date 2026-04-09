import { OPENCODE_TERMINAL_NAME_PREFIX } from '../../constants.js';
import type { OfficeEvent } from '../../types.js';
import type {
  RuntimeAdapter,
  RuntimeLaunchFailureMessage,
  RuntimeLaunchOptions,
  RuntimeSessionRestoreResult,
} from '../contracts/runtimeAdapter.js';
import { OpenCodeActivityManager } from './openCodeActivityManager.js';
import { createOpenCodeActivityTransport } from './openCodeActivityTransport.js';
import { ensureOpenCodeServer, fetchJson, isOpenCodeServerHealthy } from './openCodeServer.js';
import { buildOpenCodeAttachCommand, extractOpenCodeSessionId } from './openCodeSession.js';

export const openCodeRuntimeAdapter: RuntimeAdapter = {
  id: 'opencode',
  displayName: 'OpenCode',
  terminalNamePrefix: OPENCODE_TERMINAL_NAME_PREFIX,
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
    return buildOpenCodeAttachCommand(serverUrl, sessionId, cwd);
  },
  async resolveRestoreSession(
    cwd: string,
    sessionId: string,
    serverUrl?: string,
  ): Promise<RuntimeSessionRestoreResult> {
    if (serverUrl && (await isOpenCodeServerHealthy(serverUrl))) {
      return {
        command:
          openCodeRuntimeAdapter.reopenSessionCommand?.(cwd, sessionId, serverUrl) ??
          openCodeRuntimeAdapter.buildLaunchCommand(sessionId),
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
  },
  createActivityManager(options: { onEvent: (event: OfficeEvent) => void }) {
    return new OpenCodeActivityManager({
      getTransport: () => createOpenCodeActivityTransport(),
      onEvent: options.onEvent,
    });
  },
  async sendPrompt(agent, prompt: string): Promise<void> {
    if (!agent.runtimeSession?.serverUrl || !agent.runtimeSession.id) {
      throw new Error('Missing OpenCode session metadata for prompt delivery');
    }
    const sessionModule = await import('./openCodeSession.js');
    await sessionModule.sendOpenCodeSessionPrompt(
      agent.runtimeSession.serverUrl,
      agent.runtimeSession.id,
      prompt,
    );
  },
};

export function getOpenCodeLaunchFailureMessage(error: unknown): RuntimeLaunchFailureMessage {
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
