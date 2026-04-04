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
