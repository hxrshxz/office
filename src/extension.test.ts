import assert from 'node:assert/strict';
import Module from 'node:module';

import { COMMAND_OPEN_OPENCODE_AGENT, VIEW_ID } from './constants.js';

type DisposableStub = { dispose(): void };

type ExtensionContextStub = {
  subscriptions: DisposableStub[];
};

type ModuleWithLoad = typeof Module & {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
};

async function main(): Promise<void> {
  const moduleWithLoad = Module as ModuleWithLoad;
  const originalLoad = moduleWithLoad._load;

  const registeredCommands = new Map<string, () => Promise<void> | void>();
  const executeCommandCalls: string[] = [];
  const webviewProviderRegistrations: string[] = [];
  const createOpenCodeAgentCalls: Array<{
    folderPath: string | undefined;
    bypassPermissions: boolean | undefined;
  }> = [];
  const createOpenCodeAgentForCommandCalls: Array<{
    folderPath: string | undefined;
    bypassPermissions: boolean | undefined;
  }> = [];
  let createOpenCodeAgentResolution: Promise<void> | null = null;
  let releaseCreateOpenCodeAgent: (() => void) | null = null;

  class PixelAgentsViewProviderStub {
    constructor(_context: unknown) {}

    async createOpenCodeAgent(folderPath?: string, bypassPermissions = false): Promise<void> {
      createOpenCodeAgentCalls.push({ folderPath, bypassPermissions });
      if (createOpenCodeAgentResolution) {
        await createOpenCodeAgentResolution;
      }
    }

    async createOpenCodeAgentForCommand(
      folderPath?: string,
      bypassPermissions = false,
    ): Promise<void> {
      createOpenCodeAgentForCommandCalls.push({ folderPath, bypassPermissions });
      if (createOpenCodeAgentResolution) {
        await createOpenCodeAgentResolution;
      }
    }

    dispose(): void {}
  }

  moduleWithLoad._load = function patchedLoad(request, parent, isMain) {
    if (request === 'vscode') {
      return {
        window: {
          registerWebviewViewProvider(viewId: string) {
            webviewProviderRegistrations.push(viewId);
            return { dispose() {} };
          },
        },
        commands: {
          registerCommand(command: string, handler: () => Promise<void> | void) {
            registeredCommands.set(command, handler);
            return { dispose() {} };
          },
          async executeCommand(command: string): Promise<void> {
            executeCommandCalls.push(command);
          },
        },
      };
    }

    if (request === './PixelAgentsViewProvider.js') {
      return {
        PixelAgentsViewProvider: PixelAgentsViewProviderStub,
      };
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const { activate } = await import('./extension.js');
    const context: ExtensionContextStub = { subscriptions: [] };

    activate(context as unknown as Parameters<typeof activate>[0]);

    assert.deepEqual(webviewProviderRegistrations, [VIEW_ID]);

    const handler = registeredCommands.get(COMMAND_OPEN_OPENCODE_AGENT);
    assert.ok(handler, 'OpenCode command should be registered');

    await handler();

    assert.deepEqual(createOpenCodeAgentCalls, []);
    assert.deepEqual(createOpenCodeAgentForCommandCalls, [
      {
        folderPath: undefined,
        bypassPermissions: false,
      },
    ]);
    assert.deepEqual(executeCommandCalls, [`${VIEW_ID}.focus`]);

    executeCommandCalls.length = 0;
    assert.deepEqual(createOpenCodeAgentCalls, []);
    createOpenCodeAgentCalls.length = 0;
    createOpenCodeAgentForCommandCalls.length = 0;
    createOpenCodeAgentResolution = new Promise<void>((resolve) => {
      releaseCreateOpenCodeAgent = resolve;
    });

    const commandPromise = handler();
    await Promise.resolve();

    assert.deepEqual(executeCommandCalls, [`${VIEW_ID}.focus`]);
    assert.deepEqual(createOpenCodeAgentCalls, []);
    assert.deepEqual(createOpenCodeAgentForCommandCalls, [
      {
        folderPath: undefined,
        bypassPermissions: false,
      },
    ]);

    if (!releaseCreateOpenCodeAgent) {
      throw new Error('createOpenCodeAgent resolver should be captured');
    }
    (releaseCreateOpenCodeAgent as () => void)();
    await commandPromise;
    createOpenCodeAgentResolution = null;
    releaseCreateOpenCodeAgent = null;

    console.log('extension test passed');
  } finally {
    moduleWithLoad._load = originalLoad;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
