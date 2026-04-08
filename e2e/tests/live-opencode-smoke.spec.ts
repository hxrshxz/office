import { test, expect } from '@playwright/test';
import type { TestInfo } from '@playwright/test';
import { spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import path from 'path';

import { launchVSCode, waitForWorkbench } from '../helpers/launch';
import {
  clickAddAgent,
  ensureDebugViewOn,
  getPixelAgentsFrame,
  openPixelAgentsPanel,
} from '../helpers/webview';

const LIVE_ENV = 'PIXEL_E2E_LIVE_OPENCODE';
const LIVE_PROMPT = 'Use Bash to run pwd';
const OPENCODE_HOST = '127.0.0.1';
const LIVE_ENABLE_MESSAGE = `set ${LIVE_ENV}=1 to enable live OpenCode smoke`;

function extractOpenCodeSessionMetadata(debugText: string): {
  serverUrl: string;
  sessionId: string;
} {
  const sessionIdMatch = debugText.match(
    /OpenCode session:\s*(.+?)(?=\s*OpenCode server:|\s*SSE:|\s*Status detail:|$)/i,
  );
  const serverUrlMatch = debugText.match(
    /OpenCode server:\s*(.+?)(?=\s*SSE:|\s*Status detail:|\s*Tools:|$)/i,
  );

  if (!sessionIdMatch || !serverUrlMatch) {
    throw new Error(`Could not extract OpenCode session metadata from debug view:\n${debugText}`);
  }

  return {
    sessionId: sessionIdMatch[1].trim(),
    serverUrl: serverUrlMatch[1].trim(),
  };
}

async function postLivePrompt(serverUrl: string, sessionId: string, prompt: string): Promise<void> {
  const response = await fetch(`${serverUrl}/session/${sessionId}/message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ parts: [{ type: 'text', text: prompt }] }),
  });

  if (!response.ok) {
    throw new Error(`OpenCode message request failed: ${response.status} ${response.statusText}`);
  }
}

interface LivePreflightResult {
  details: string[];
  skipReason?: string;
}

async function attachText(testInfo: TestInfo, name: string, text: string): Promise<void> {
  await testInfo.attach(name, {
    body: Buffer.from(text, 'utf8'),
    contentType: 'text/plain',
  });
}

async function getAvailablePort(): Promise<number> {
  const server = http.createServer();
  return await new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, OPENCODE_HOST, () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Could not allocate an OpenCode preflight port')));
        return;
      }

      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(address.port);
      });
    });
  });
}

async function waitForHealthyOpenCodeServer(serverUrl: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  let lastError = 'health check did not complete';

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${serverUrl}/global/health`);
      if (!response.ok) {
        lastError = `health check returned ${response.status} ${response.statusText}`;
      } else {
        const payload = (await response.json()) as { healthy?: boolean };
        if (payload.healthy === true) {
          return;
        }
        lastError = 'health check reported healthy !== true';
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`Timed out waiting for OpenCode server at ${serverUrl}: ${lastError}`);
}

async function probeLocalOpenCodeServer(): Promise<string> {
  const port = await getAvailablePort();
  const serverUrl = `http://${OPENCODE_HOST}:${port}`;
  const child = spawn('opencode', ['serve', '--hostname', OPENCODE_HOST, '--port', String(port)], {
    stdio: 'ignore',
    windowsHide: true,
  });

  let childFailure: Error | undefined;
  child.once('error', (error) => {
    childFailure = error;
  });

  try {
    await Promise.race([
      waitForHealthyOpenCodeServer(serverUrl),
      new Promise<never>((_, reject) => {
        child.once('error', reject);
      }),
      new Promise<never>((_, reject) => {
        child.once('exit', (code, signal) => {
          reject(
            new Error(
              `OpenCode server exited during preflight (code=${code ?? 'null'}, signal=${signal ?? 'null'})`,
            ),
          );
        });
      }),
    ]);
    return serverUrl;
  } catch (error) {
    if (childFailure) {
      throw childFailure;
    }
    throw error;
  } finally {
    if (!child.killed) {
      child.kill();
    }
  }
}

async function runLivePreflight(
  env: NodeJS.ProcessEnv,
  probeServer: () => Promise<string> = probeLocalOpenCodeServer,
): Promise<LivePreflightResult> {
  if (env[LIVE_ENV] !== '1') {
    return {
      skipReason: LIVE_ENABLE_MESSAGE,
      details: [
        `Preflight skipped: ${LIVE_ENABLE_MESSAGE}`,
        `Current ${LIVE_ENV} value: ${env[LIVE_ENV] ?? '<unset>'}`,
      ],
    };
  }

  const serverUrl = await probeServer();
  return {
    details: [
      `Preflight passed: ${LIVE_ENV}=1`,
      `Verified OpenCode server health at ${serverUrl}/global/health`,
    ],
  };
}

async function readLiveDebugText(window: import('@playwright/test').Page): Promise<string> {
  if (window.isClosed()) {
    throw new Error('Pixel Agents webview closed before debug text could be read');
  }
  const frame = await getPixelAgentsFrame(window);
  return (await frame.locator('body').textContent()) ?? '';
}

test('live OpenCode preflight skips clearly when env is not enabled', async () => {
  const result = await runLivePreflight({ ...process.env, [LIVE_ENV]: undefined }, async () => {
    throw new Error('probe should not run when live smoke is disabled');
  });

  expect(result.skipReason).toBe(LIVE_ENABLE_MESSAGE);
  expect(result.details.join('\n')).toContain('Current PIXEL_E2E_LIVE_OPENCODE value: <unset>');
});

test('live OpenCode preflight fails clearly when enabled but server health is unavailable', async () => {
  await expect(
    runLivePreflight({ ...process.env, [LIVE_ENV]: '1' }, async () => {
      throw new Error('connect ECONNREFUSED 127.0.0.1');
    }),
  ).rejects.toThrow('connect ECONNREFUSED 127.0.0.1');
});

test('extractOpenCodeSessionMetadata reads session metadata from debug text', async () => {
  expect(
    extractOpenCodeSessionMetadata(
      ['Agent #1', 'OpenCode session: session-123', 'OpenCode server: http://127.0.0.1:4096'].join(
        '\n',
      ),
    ),
  ).toEqual({
    sessionId: 'session-123',
    serverUrl: 'http://127.0.0.1:4096',
  });
});

test('extractOpenCodeSessionMetadata reads session metadata from live textContent format', async () => {
  expect(
    extractOpenCodeSessionMetadata(
      [
        'Agent #1',
        'State: idle',
        'JSONL connected | Lines: 0 | Last data: just now',
        '/tmp/project/session.jsonl',
        'OpenCode session: session-123',
        'OpenCode server: http://127.0.0.1:4096',
        'SSE: connected',
      ].join(''),
    ),
  ).toEqual({
    sessionId: 'session-123',
    serverUrl: 'http://127.0.0.1:4096',
  });
});

test('live OpenCode smoke shows presence and one real activity update', async ({}, testInfo) => {
  test.setTimeout(180_000);

  const preflight = await runLivePreflight(process.env);
  await attachText(testInfo, 'live-preflight', preflight.details.join('\n'));
  test.skip(Boolean(preflight.skipReason), preflight.skipReason);

  const session = await launchVSCode(testInfo.title);
  const { window: appWindow } = session;
  const runVideo = appWindow.video();
  let finalDebugText = '';
  let finalFailureContext = '';

  try {
    await waitForWorkbench(appWindow);
    await openPixelAgentsPanel(appWindow);

    let frame = await getPixelAgentsFrame(appWindow);
    await clickAddAgent(frame);

    const terminalTab = appWindow.getByText(/OpenCode #\d+/);
    await expect(terminalTab.first()).toBeVisible({ timeout: 20_000 });

    await openPixelAgentsPanel(appWindow);
    frame = await getPixelAgentsFrame(appWindow);
    await ensureDebugViewOn(frame);

    await expect
      .poll(() => readLiveDebugText(appWindow), {
        timeout: 20_000,
        intervals: [250, 500, 1000],
      })
      .toContain('Agent #1');

    const initialDebugText = await readLiveDebugText(appWindow);
    const { serverUrl, sessionId } = extractOpenCodeSessionMetadata(initialDebugText);

    await postLivePrompt(serverUrl, sessionId, LIVE_PROMPT);

    await openPixelAgentsPanel(appWindow);
    frame = await getPixelAgentsFrame(appWindow);
    await ensureDebugViewOn(frame);

    await expect
      .poll(
        async () => {
          return await readLiveDebugText(appWindow);
        },
        {
          timeout: 60_000,
          intervals: [250, 500, 1000, 2000],
          message: 'Expected the live OpenCode smoke to show a real activity update',
        },
      )
      .toMatch(/SSE:\s*connected/i);

    await expect
      .poll(
        async () => {
          return await readLiveDebugText(appWindow);
        },
        {
          timeout: 60_000,
          intervals: [250, 500, 1000, 2000],
          message: 'Expected the live OpenCode smoke to show a real activity update',
        },
      )
      .toMatch(/Agent #1[\s\S]+(pending|running|completed|error|bash)/i);
    finalDebugText = await readLiveDebugText(appWindow);
  } catch (error) {
    finalFailureContext = [
      `Window closed: ${appWindow.isClosed()}`,
      `Error: ${error instanceof Error ? error.message : String(error)}`,
    ].join('\n');
    throw error;
  } finally {
    if (finalDebugText) {
      await attachText(testInfo, 'final-debug-view', finalDebugText);
    }
    if (finalFailureContext) {
      await attachText(testInfo, 'failure-context', finalFailureContext);
    }

    const screenshotPath = path.join(
      __dirname,
      '../../test-results/e2e',
      `live-opencode-smoke-final-${Date.now()}.png`,
    );
    try {
      fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
      await appWindow.screenshot({ path: screenshotPath });
      await testInfo.attach('final-screenshot', {
        path: screenshotPath,
        contentType: 'image/png',
      });
    } catch {
      // screenshot failure is non-fatal
    }

    await session.cleanup();

    if (runVideo) {
      try {
        const videoPath = testInfo.outputPath('run-video.webm');
        await runVideo.saveAs(videoPath);
        await testInfo.attach('run-video', {
          path: videoPath,
          contentType: 'video/webm',
        });
      } catch {
        // video attachment failure is non-fatal
      }
    }
  }
});
