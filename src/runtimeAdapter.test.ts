import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as http from 'node:http';

import * as os from 'os';
import * as path from 'path';

import {
  claudeCodeRuntimeAdapter,
  getDefaultRuntimeAdapter,
  getOpenCodeLaunchFailureMessage,
  getPromptDeliveryMode,
  getRuntimeAdapterById,
  getTranscriptRuntimeAdapter,
  openCodeRuntimeAdapter,
  resolveRestoreSession,
  resolveRestoreSessionCommand,
} from './runtimeAdapter.js';
import * as runtimeRegistry from './runtimes/registry/runtimeRegistry.js';
import { deliverPromptToAgent } from './runtimes/shared/promptDelivery.js';

const sessionId = 'session-123';
const cwd = '/tmp/My Project';

async function main(): Promise<void> {
  assert.equal(claudeCodeRuntimeAdapter, runtimeRegistry.claudeCodeRuntimeAdapter);
  assert.equal(getDefaultRuntimeAdapter, runtimeRegistry.getDefaultRuntimeAdapter);
  assert.equal(getOpenCodeLaunchFailureMessage, runtimeRegistry.getOpenCodeLaunchFailureMessage);
  assert.equal(getPromptDeliveryMode, runtimeRegistry.getPromptDeliveryMode);
  assert.equal(getTranscriptRuntimeAdapter, runtimeRegistry.getTranscriptRuntimeAdapter);
  assert.equal(getRuntimeAdapterById, runtimeRegistry.getRuntimeAdapterById);
  assert.equal(openCodeRuntimeAdapter, runtimeRegistry.openCodeRuntimeAdapter);
  assert.equal(resolveRestoreSession, runtimeRegistry.resolveRestoreSession);
  assert.equal(resolveRestoreSessionCommand, runtimeRegistry.resolveRestoreSessionCommand);
  assert.equal(getDefaultRuntimeAdapter().id, 'claude-code');

  const terminalSentTexts: string[] = [];
  let terminalShowCount = 0;
  const terminal = {
    show() {
      terminalShowCount += 1;
    },
    sendText(text: string) {
      terminalSentTexts.push(text);
    },
  } as unknown as import('vscode').Terminal;
  const originalOpenCodeSendPrompt = openCodeRuntimeAdapter.sendPrompt;
  let openCodeSendPromptCalls = 0;
  openCodeRuntimeAdapter.sendPrompt = async () => {
    openCodeSendPromptCalls += 1;
  };

  try {
    await deliverPromptToAgent(
      {
        id: 1,
        runtimeId: 'opencode',
        terminalRef: terminal,
        isExternal: false,
        projectDir: cwd,
        runtimeSession: {
          id: sessionId,
          serverUrl: 'http://127.0.0.1:4096',
        },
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
      },
      'terminal first prompt',
      'typed',
    );
  } finally {
    openCodeRuntimeAdapter.sendPrompt = originalOpenCodeSendPrompt;
  }

  assert.equal(openCodeSendPromptCalls, 0);
  assert.equal(terminalShowCount, 1);
  assert.deepEqual(terminalSentTexts, ['terminal first prompt']);

  assert.equal(
    claudeCodeRuntimeAdapter.buildLaunchCommand(sessionId),
    `claude --session-id ${sessionId}`,
  );
  assert.equal(
    claudeCodeRuntimeAdapter.buildLaunchCommand(sessionId, { bypassPermissions: true }),
    `claude --session-id ${sessionId} --dangerously-skip-permissions`,
  );
  assert.equal(
    claudeCodeRuntimeAdapter.getProjectDir(cwd),
    path.join(os.homedir(), '.claude', 'projects', '-tmp-My-Project'),
  );
  assert.equal(typeof claudeCodeRuntimeAdapter.transcript, 'object');
  assert.equal(
    claudeCodeRuntimeAdapter.transcript?.getTranscriptFile(
      path.join(os.homedir(), '.claude', 'projects', '-tmp-My-Project'),
      sessionId,
    ),
    path.join(os.homedir(), '.claude', 'projects', '-tmp-My-Project', `${sessionId}.jsonl`),
  );
  assert.equal(openCodeRuntimeAdapter.getProjectDir(cwd), cwd);
  assert.equal(openCodeRuntimeAdapter.transcript, undefined);
  assert.equal(
    openCodeRuntimeAdapter.reopenSessionCommand?.(
      '/tmp/My Project',
      sessionId,
      'http://127.0.0.1:4096',
    ),
    'opencode attach http://127.0.0.1:4096 --session session-123 --dir "/tmp/My Project"',
  );
  assert.equal(
    openCodeRuntimeAdapter.reopenSessionCommand?.('/tmp/My Project', sessionId),
    'opencode --session session-123',
  );
  assert.equal(
    getOpenCodeLaunchFailureMessage(new Error('spawn opencode ENOENT')).severity,
    'error',
  );
  assert.match(
    getOpenCodeLaunchFailureMessage(new Error('spawn opencode ENOENT')).message,
    /OpenCode CLI not found/,
  );
  assert.equal(
    getOpenCodeLaunchFailureMessage(
      new Error('Timed out waiting for OpenCode server at http://127.0.0.1:4096'),
    ).severity,
    'warning',
  );
  assert.match(
    getOpenCodeLaunchFailureMessage(
      new Error('Timed out waiting for OpenCode server at http://127.0.0.1:4096'),
    ).message,
    /OpenCode failed to start for this workspace/,
  );

  const healthServer = http.createServer((request, response) => {
    if (request.url === '/global/health') {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ healthy: true }));
      return;
    }

    response.statusCode = 404;
    response.end('not found');
  });

  const healthyServerUrl = await new Promise<string>((resolve, reject) => {
    healthServer.once('error', reject);
    healthServer.listen(0, '127.0.0.1', () => {
      const address = healthServer.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Could not determine test server address'));
        return;
      }
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });

  try {
    const openCodeResolveRestoreSession = (
      openCodeRuntimeAdapter as typeof openCodeRuntimeAdapter & {
        resolveRestoreSession?: (
          cwd: string,
          sessionId: string,
          serverUrl?: string,
        ) => Promise<{ command: string | null; serverUrl?: string }>;
      }
    ).resolveRestoreSession;
    assert.equal(typeof openCodeResolveRestoreSession, 'function');
    assert.deepEqual(await openCodeResolveRestoreSession?.(cwd, sessionId, healthyServerUrl), {
      command: `opencode attach ${healthyServerUrl} --session session-123 --dir "/tmp/My Project"`,
      serverUrl: healthyServerUrl,
    });

    assert.equal(
      await resolveRestoreSessionCommand('opencode', cwd, sessionId, healthyServerUrl),
      `opencode attach ${healthyServerUrl} --session session-123 --dir "/tmp/My Project"`,
    );
    const resolved = await resolveRestoreSession('opencode', cwd, sessionId, healthyServerUrl);
    assert.deepEqual(resolved, {
      command: `opencode attach ${healthyServerUrl} --session session-123 --dir "/tmp/My Project"`,
      serverUrl: healthyServerUrl,
    });

    const tempBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-agents-opencode-bin-'));
    const fakeOpenCodePath = path.join(tempBinDir, 'opencode');
    const tempProjectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-agents-opencode-project-'));
    fs.writeFileSync(fakeOpenCodePath, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const originalPath = process.env.PATH ?? '';
    process.env.PATH = `${tempBinDir}:${originalPath}`;
    const originalFetch = globalThis.fetch;
    let createdSessionBody = '';
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/global/health')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return { healthy: true };
          },
        } as Response;
      }
      if (url.endsWith('/session')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            createdSessionBody = typeof init?.body === 'string' ? init.body : '';
            return { id: sessionId };
          },
        } as Response;
      }

      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    try {
      const launched = await openCodeRuntimeAdapter.launchSession!(tempProjectDir, sessionId, {
        bypassPermissions: true,
      });
      assert.equal(launched?.sessionId, sessionId);
      assert.match(launched?.serverUrl ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
      assert.equal(createdSessionBody, JSON.stringify({ permission: 'allow' }));
    } finally {
      globalThis.fetch = originalFetch;
      process.env.PATH = originalPath;
      fs.rmSync(tempBinDir, { recursive: true, force: true });
      fs.rmSync(tempProjectDir, { recursive: true, force: true });
    }

    const concurrentBinDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'pixel-agents-opencode-concurrent-'),
    );
    const concurrentLogPath = path.join(concurrentBinDir, 'spawn.log');
    const concurrentOpenCodePath = path.join(concurrentBinDir, 'opencode');
    const concurrentProjectDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'pixel-agents-opencode-project-'),
    );
    fs.writeFileSync(
      concurrentOpenCodePath,
      `#!/bin/sh\nprintf 'spawn\n' >> "${concurrentLogPath}"\nexit 0\n`,
      { mode: 0o755 },
    );
    const concurrentOriginalPath = process.env.PATH ?? '';
    process.env.PATH = `${concurrentBinDir}:${concurrentOriginalPath}`;
    let healthChecks = 0;
    let createdSessions = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/global/health')) {
        healthChecks += 1;
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return { healthy: healthChecks > 2 };
          },
        } as Response;
      }
      if (url.endsWith('/session')) {
        createdSessions += 1;
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return { id: `${sessionId}-${createdSessions}` };
          },
        } as Response;
      }

      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    try {
      const [firstLaunch, secondLaunch] = await Promise.all([
        openCodeRuntimeAdapter.launchSession!(concurrentProjectDir, sessionId),
        openCodeRuntimeAdapter.launchSession!(concurrentProjectDir, sessionId),
      ]);
      assert.equal(firstLaunch.serverUrl, secondLaunch.serverUrl);
      assert.equal(
        fs.readFileSync(concurrentLogPath, 'utf8').trim().split('\n').length,
        1,
        'concurrent launches should reuse a single in-flight OpenCode server startup',
      );
    } finally {
      globalThis.fetch = originalFetch;
      process.env.PATH = concurrentOriginalPath;
      fs.rmSync(concurrentBinDir, { recursive: true, force: true });
      fs.rmSync(concurrentProjectDir, { recursive: true, force: true });
    }

    const originalDateNow = Date.now;
    const originalSetTimeout = globalThis.setTimeout;
    const launchFailureOriginalPath = process.env.PATH ?? '';
    let now = 0;
    globalThis.fetch = (async () => {
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        async json() {
          return { healthy: false };
        },
      } as Response;
    }) as typeof fetch;
    Date.now = () => {
      now += 1000;
      return now;
    };
    globalThis.setTimeout = ((handler: Parameters<typeof setTimeout>[0]) => {
      queueMicrotask(() => {
        if (typeof handler === 'function') {
          handler();
        }
      });
      return 1 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout;

    process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-agents-empty-path-'));
    let uncaught: Error | null = null;
    const onUncaughtException = (error: Error): void => {
      uncaught = error;
    };
    process.once('uncaughtException', onUncaughtException);

    try {
      await assert.rejects(
        openCodeRuntimeAdapter.launchSession!(tempProjectDir, sessionId),
        /spawn opencode ENOENT|Timed out waiting for OpenCode server/,
      );
      assert.equal(uncaught, null);
    } finally {
      Date.now = originalDateNow;
      globalThis.setTimeout = originalSetTimeout;
      globalThis.fetch = originalFetch;
      process.env.PATH = launchFailureOriginalPath;
      process.removeListener('uncaughtException', onUncaughtException);
    }
  } finally {
    await new Promise<void>((resolve, reject) => {
      healthServer.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  console.log('runtimeAdapter test passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
