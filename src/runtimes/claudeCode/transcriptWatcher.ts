/**
 * Transcript file watcher for Claude Code.
 * Bundles all file-watching functions so shared code can access them
 * through the registry instead of importing from Claude's fileWatcher directly.
 *
 * Separated from adapter.ts to avoid pulling the vscode dependency
 * (transitive via fileWatcher.ts) into the static import chain.
 */
import {
  dismissedJsonlFiles,
  ensureProjectScan,
  isTrackedProjectDir,
  readNewLines,
  reassignAgentToFile,
  startExternalSessionScanning,
  startFileWatching,
  startStaleExternalAgentCheck,
} from './fileWatcher.js';

export const claudeCodeTranscriptWatcher = {
  dismissedFiles: dismissedJsonlFiles,
  startFileWatching,
  readNewLines,
  ensureProjectScan,
  startExternalSessionScanning,
  startStaleExternalAgentCheck,
  isTrackedProjectDir,
  reassignAgentToFile,
};
