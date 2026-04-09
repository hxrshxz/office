import { claudeCodeRuntimeAdapter } from '../claudeCode/adapter.js';
import type { PromptTransport, RuntimeAdapter } from '../contracts/runtimeAdapter.js';
import { getOpenCodeLaunchFailureMessage, openCodeRuntimeAdapter } from '../opencode/adapter.js';

export { getOpenCodeLaunchFailureMessage };

export async function resolveRestoreSession(
  runtimeId: string,
  cwd: string,
  sessionId: string,
  serverUrl?: string,
): Promise<{ command: string; serverUrl?: string }> {
  const runtime = getRuntimeAdapterById(runtimeId);
  if (!runtime.resolveRestoreSession) {
    return {
      command:
        runtime.reopenSessionCommand?.(cwd, sessionId, serverUrl) ??
        runtime.buildLaunchCommand(sessionId),
      serverUrl,
    };
  }

  return runtime.resolveRestoreSession(cwd, sessionId, serverUrl);
}

export async function resolveRestoreSessionCommand(
  runtimeId: string,
  cwd: string,
  sessionId: string,
  serverUrl?: string,
): Promise<string> {
  return (await resolveRestoreSession(runtimeId, cwd, sessionId, serverUrl)).command;
}

export function getDefaultRuntimeAdapter(): RuntimeAdapter {
  return claudeCodeRuntimeAdapter;
}

export function getTranscriptRuntimeAdapter(): RuntimeAdapter {
  return claudeCodeRuntimeAdapter;
}

export function runtimeSupportsTranscript(runtimeId: string | undefined): boolean {
  return Boolean(getRuntimeAdapterById(runtimeId).transcript);
}

export function getRuntimeActivityManager(
  runtimeId: string,
  options: { onEvent: (event: import('../../types.js').OfficeEvent) => void },
) {
  return getRuntimeAdapterById(runtimeId).createActivityManager?.(options) ?? null;
}

// Lazy-loaded to avoid pulling the vscode dependency (transitive via
// fileWatcher.ts) into the static import chain. Tests that don't call
// getTranscriptFileWatcher() never trigger this require.
let _claudeWatcher:
  | typeof import('../claudeCode/transcriptWatcher.js').claudeCodeTranscriptWatcher
  | undefined;

export function getTranscriptFileWatcher(runtimeId?: string) {
  const adapter = getRuntimeAdapterById(runtimeId);
  if (!adapter.transcript) return undefined;
  if (!_claudeWatcher) {
    _claudeWatcher = (
      require('../claudeCode/transcriptWatcher.js') as typeof import('../claudeCode/transcriptWatcher.js')
    ).claudeCodeTranscriptWatcher;
  }
  return _claudeWatcher;
}

export function getRuntimeAdapterById(runtimeId?: string): RuntimeAdapter {
  if (!runtimeId || runtimeId === claudeCodeRuntimeAdapter.id) {
    return claudeCodeRuntimeAdapter;
  }
  if (runtimeId === openCodeRuntimeAdapter.id) {
    return openCodeRuntimeAdapter;
  }
  throw new Error(`Unknown runtime adapter: ${runtimeId}`);
}

export function getPromptDeliveryMode(
  runtimeId: string | undefined,
  hasTerminal: boolean,
): PromptTransport {
  if (hasTerminal) {
    return 'terminal';
  }
  return getRuntimeAdapterById(runtimeId).promptTransport;
}

export { claudeCodeRuntimeAdapter, openCodeRuntimeAdapter };
