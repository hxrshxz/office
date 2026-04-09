import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CLAUDE_TERMINAL_NAME_PREFIX } from '../../constants.js';
import type { RuntimeAdapter, RuntimeLaunchOptions } from '../contracts/runtimeAdapter.js';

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
  supportsWatchAllSessions: true,
  promptTransport: 'terminal',
  restoreTerminalSessionBySendingCommand: true,
  transcript: {
    fileExtension: '.jsonl',
    getTranscriptFile(projectDir: string, sessionId: string): string {
      return path.join(projectDir, `${sessionId}.jsonl`);
    },
    getGlobalProjectsRoot(): string {
      return getClaudeProjectsRoot();
    },
    resolveExistingProjectDir(projectDir: string): string {
      return resolveClaudeProjectDir(projectDir);
    },
  },
  getProjectDir(cwd: string): string {
    const dirName = getClaudeProjectDirName(cwd);
    return path.join(getClaudeProjectsRoot(), dirName);
  },
  buildLaunchCommand(sessionId: string, options?: RuntimeLaunchOptions): string {
    return options?.bypassPermissions
      ? `claude --session-id ${sessionId} --dangerously-skip-permissions`
      : `claude --session-id ${sessionId}`;
  },
};
