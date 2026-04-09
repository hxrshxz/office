export interface RuntimeLaunchOptions {
  bypassPermissions?: boolean;
}

import type { AgentState, OfficeEvent } from '../../types.js';

export interface RuntimeLaunchFailureMessage {
  severity: 'error' | 'warning';
  message: string;
}

export interface RuntimeSessionRestoreResult {
  command: string;
  serverUrl?: string;
}

export interface RuntimeTranscriptSupport {
  fileExtension: string;
  getTranscriptFile(projectDir: string, sessionId: string): string;
  getGlobalProjectsRoot(): string;
  resolveExistingProjectDir(projectDir: string): string;
}

export interface RuntimeActivityManager {
  has(agentId: number): boolean;
  attach(agent: AgentState): Promise<void>;
  attachAll(agents: Iterable<AgentState>): Promise<void>;
  dispose(agentId: number): void;
  disposeAll(): void;
}

export interface RuntimeAdapter {
  id: string;
  displayName: string;
  terminalNamePrefix: string;
  supportsWatchAllSessions: boolean;
  promptTransport: PromptTransport;
  restoreSessionFailureDetail?: string;
  transcript?: RuntimeTranscriptSupport;
  keepsTerminalSessionWithoutTranscript?: boolean;
  restoreTerminalSessionBySendingCommand?: boolean;
  getProjectDir(cwd: string): string;
  buildLaunchCommand(sessionId: string, options?: RuntimeLaunchOptions): string;
  launchSession?(
    cwd: string,
    sessionId: string,
    options?: RuntimeLaunchOptions,
  ): Promise<{ sessionId: string; serverUrl?: string }>;
  reopenSessionCommand?(cwd: string, sessionId: string, serverUrl?: string): string;
  resolveRestoreSession?(
    cwd: string,
    sessionId: string,
    serverUrl?: string,
  ): Promise<RuntimeSessionRestoreResult>;
  createActivityManager?(options: {
    onEvent: (event: OfficeEvent) => void;
  }): RuntimeActivityManager;
  sendPrompt?(agent: AgentState, prompt: string): Promise<void>;
}

export type PromptTransport = 'terminal' | 'api' | 'unsupported';
