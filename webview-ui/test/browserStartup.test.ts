import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';
import type { ViteDevServer } from 'vite';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function startDevServer(port: number): Promise<ViteDevServer> {
  const server = await createServer({
    configFile: path.resolve(root, 'vite.config.ts'),
    server: { port, strictPort: false },
    logLevel: 'silent',
  });
  await server.listen();
  return server;
}

function serverUrl(server: ViteDevServer): string {
  const addr = server.httpServer?.address();
  const port = typeof addr === 'object' && addr !== null ? addr.port : 5173;
  return `http://127.0.0.1:${port.toString()}`;
}

test('standalone browser demo mounts UI by the load event and renders the office after assets load', async () => {
  const server = await startDevServer(5176);
  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(serverUrl(server), { waitUntil: 'load' });

    const rootState = await page.evaluate(() => {
      const rootEl = document.getElementById('root');
      return {
        hasChildren: !!rootEl && rootEl.childElementCount > 0,
        htmlLength: rootEl?.innerHTML.length ?? 0,
      };
    });

    assert.equal(
      rootState.hasChildren,
      true,
      `root was empty at load: ${JSON.stringify(rootState)}`,
    );

    await page.waitForLoadState('networkidle');

    const canvasState = await page.evaluate(() => ({
      hasCanvas: !!document.querySelector('canvas'),
      bodyText: document.body.innerText,
    }));

    assert.equal(
      canvasState.hasCanvas,
      true,
      `office never rendered after assets loaded: ${JSON.stringify(canvasState)}`,
    );
  } finally {
    await browser.close();
    await server.close();
  }
});

test('debug view shows parent idle then running and subagent running from extension messages', async () => {
  const server = await startDevServer(5177);
  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.addInitScript(() => {
      (
        window as typeof window & {
          __PIXEL_AGENTS_TEST_ACTIVITY_PLAN__?: Array<{ delayMs: number; data: unknown }>;
        }
      ).__PIXEL_AGENTS_TEST_ACTIVITY_PLAN__ = [
        { delayMs: 0, data: { type: 'agentCreated', id: 1, folderName: 'Demo Agent' } },
        {
          delayMs: 1000,
          data: {
            type: 'agentToolStart',
            id: 1,
            toolId: 'parent-read-1',
            toolName: 'Read',
            status: 'Reading prompt',
          },
        },
        { delayMs: 1300, data: { type: 'agentToolDone', id: 1, toolId: 'parent-read-1' } },
        { delayMs: 1350, data: { type: 'agentToolsClear', id: 1 } },
        {
          delayMs: 1800,
          data: {
            type: 'agentToolStart',
            id: 1,
            toolId: 'parent-task-1',
            toolName: 'Task',
            status: 'Delegating work',
            taskLabel: 'Inspect parser state',
          },
        },
        {
          delayMs: 2200,
          data: {
            type: 'subagentToolStart',
            id: 1,
            parentToolId: 'parent-task-1',
            toolId: 'subagent-bash-1',
            status: 'Running Bash',
          },
        },
      ];
    });

    await page.goto(serverUrl(server), { waitUntil: 'load' });

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Debug View' }).click();

    await page.waitForSelector('[data-testid="debug-agent-1-state"]');
    await expectText(page, '[data-testid="debug-agent-1-state"]', 'idle');
    await expectText(page, '[data-testid="debug-agent-1-state"]', 'running');
    await page.waitForSelector('[data-testid="debug-subagent--1"]');
    await expectText(page, '[data-testid="debug-subagent--1-state"]', 'running');
  } finally {
    await browser.close();
    await server.close();
  }
});

test('restored waiting replay is applied to OfficeState after layout when replay arrives early', async () => {
  const server = await startDevServer(5178);
  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.addInitScript(() => {
      const originalDispatchEvent = window.dispatchEvent.bind(window);
      let injectedReplay = false;

      window.dispatchEvent = ((event: Event) => {
        if (
          !injectedReplay &&
          event instanceof MessageEvent &&
          event.data &&
          typeof event.data === 'object' &&
          'type' in event.data &&
          event.data.type === 'layoutLoaded'
        ) {
          injectedReplay = true;

          originalDispatchEvent(
            new MessageEvent('message', {
              data: {
                type: 'existingAgents',
                agents: [7],
                agentMeta: { 7: {} },
                folderNames: { 7: 'Restored Agent' },
              },
            }),
          );
          originalDispatchEvent(
            new MessageEvent('message', {
              data: {
                type: 'agentStatus',
                id: 7,
                status: 'waiting',
              },
            }),
          );
        }

        return originalDispatchEvent(event);
      }) as typeof window.dispatchEvent;
    });

    await page.goto(serverUrl(server), { waitUntil: 'load' });

    await page.waitForFunction(() => !!document.querySelector('canvas'));

    await page.waitForTimeout(250);

    const waitingBubblePixels = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (!(canvas instanceof HTMLCanvasElement)) {
        return -1;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return -1;
      }

      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;

      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === 0x44 && data[i + 1] === 0xbb && data[i + 2] === 0x66 && data[i + 3] > 0) {
          count += 1;
        }
      }

      return count;
    });

    assert.ok(
      waitingBubblePixels > 0,
      `expected restored waiting replay to render a waiting bubble, got ${waitingBubblePixels.toString()} matching pixels`,
    );
  } finally {
    await browser.close();
    await server.close();
  }
});

async function expectText(
  page: Awaited<ReturnType<typeof chromium.launch>> extends {
    newPage: (...args: never[]) => Promise<infer P>;
  }
    ? P
    : never,
  selector: string,
  expected: string,
): Promise<void> {
  await page.waitForFunction(
    ({ selector: sel, expected: text }) => {
      const node = document.querySelector(sel);
      return node?.textContent?.includes(text) ?? false;
    },
    { selector, expected },
  );
}
