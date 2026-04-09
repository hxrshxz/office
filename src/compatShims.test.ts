import assert from 'node:assert/strict';
import Module from 'node:module';

async function main(): Promise<void> {
  const moduleInternals = Module as typeof Module & {
    _load: (request: string, parent: NodeModule | null, isMain: boolean) => unknown;
  };
  const originalLoad = moduleInternals._load;

  moduleInternals._load = function patchedLoad(
    request: string,
    parent: NodeModule | null,
    isMain: boolean,
  ) {
    if (request === 'vscode') {
      return {
        window: {
          activeTerminal: undefined,
          terminals: [],
        },
      };
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const fileWatcherShim = require('./fileWatcher.js') as typeof import('./fileWatcher.js');
    const fileWatcherImpl =
      require('./runtimes/claudeCode/fileWatcher.js') as typeof import('./runtimes/claudeCode/fileWatcher.js');
    const promptDeliveryShim =
      require('./promptDelivery.js') as typeof import('./promptDelivery.js');
    const promptDeliveryImpl =
      require('./runtimes/shared/promptDelivery.js') as typeof import('./runtimes/shared/promptDelivery.js');
    const transcriptParserShim =
      require('./transcriptParser.js') as typeof import('./transcriptParser.js');
    const transcriptParserImpl =
      require('./runtimes/claudeCode/transcriptParser.js') as typeof import('./runtimes/claudeCode/transcriptParser.js');
    const timerManagerShim = require('./timerManager.js') as typeof import('./timerManager.js');
    const timerManagerImpl =
      require('./runtimes/shared/timerManager.js') as typeof import('./runtimes/shared/timerManager.js');

    assert.equal(fileWatcherShim.dismissedJsonlFiles, fileWatcherImpl.dismissedJsonlFiles);
    assert.equal(fileWatcherShim.ensureProjectScan, fileWatcherImpl.ensureProjectScan);
    assert.equal(fileWatcherShim.isTrackedProjectDir, fileWatcherImpl.isTrackedProjectDir);
    assert.equal(fileWatcherShim.readNewLines, fileWatcherImpl.readNewLines);
    assert.equal(fileWatcherShim.reassignAgentToFile, fileWatcherImpl.reassignAgentToFile);
    assert.equal(
      fileWatcherShim.startExternalSessionScanning,
      fileWatcherImpl.startExternalSessionScanning,
    );
    assert.equal(fileWatcherShim.startFileWatching, fileWatcherImpl.startFileWatching);
    assert.equal(
      fileWatcherShim.startStaleExternalAgentCheck,
      fileWatcherImpl.startStaleExternalAgentCheck,
    );

    assert.equal(promptDeliveryShim.deliverPromptToAgent, promptDeliveryImpl.deliverPromptToAgent);

    assert.equal(
      transcriptParserShim.PERMISSION_EXEMPT_TOOLS,
      transcriptParserImpl.PERMISSION_EXEMPT_TOOLS,
    );
    assert.equal(transcriptParserShim.formatToolStatus, transcriptParserImpl.formatToolStatus);
    assert.equal(
      transcriptParserShim.processTranscriptLine,
      transcriptParserImpl.processTranscriptLine,
    );

    assert.equal(timerManagerShim.cancelPermissionTimer, timerManagerImpl.cancelPermissionTimer);
    assert.equal(timerManagerShim.cancelWaitingTimer, timerManagerImpl.cancelWaitingTimer);
    assert.equal(timerManagerShim.clearAgentActivity, timerManagerImpl.clearAgentActivity);
    assert.equal(timerManagerShim.startPermissionTimer, timerManagerImpl.startPermissionTimer);
    assert.equal(timerManagerShim.startWaitingTimer, timerManagerImpl.startWaitingTimer);
  } finally {
    moduleInternals._load = originalLoad;
  }

  console.log('compatShims test passed');
}

void main();
