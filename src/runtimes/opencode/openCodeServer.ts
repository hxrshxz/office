import * as net from 'net';

import { OPENCODE_SERVER_HOST, OPENCODE_SERVER_READY_TIMEOUT_MS } from '../../constants.js';

const openCodeServerUrls = new Map<string, string>();
const openCodeServerStarts = new Map<string, Promise<string>>();

async function getAvailablePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, OPENCODE_SERVER_HOST, () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Could not allocate OpenCode server port')));
        return;
      }
      const { port } = address;
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(port);
      });
    });
  });
}

export async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`OpenCode request failed: ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as unknown;
}

export async function isOpenCodeServerHealthy(serverUrl: string): Promise<boolean> {
  try {
    const health = (await fetchJson(`${serverUrl}/global/health`)) as { healthy?: boolean };
    return health.healthy === true;
  } catch {
    return false;
  }
}

async function waitForOpenCodeServer(serverUrl: string): Promise<void> {
  const deadline = Date.now() + OPENCODE_SERVER_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await isOpenCodeServerHealthy(serverUrl)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for OpenCode server at ${serverUrl}`);
}

export async function ensureOpenCodeServer(cwd: string): Promise<string> {
  const existing = openCodeServerUrls.get(cwd);
  if (existing && (await isOpenCodeServerHealthy(existing))) {
    return existing;
  }

  const inFlight = openCodeServerStarts.get(cwd);
  if (inFlight) {
    return await inFlight;
  }

  const startupPromise = (async (): Promise<string> => {
    const port = await getAvailablePort();
    const serverUrl = `http://${OPENCODE_SERVER_HOST}:${port}`;
    const childProcess = await import('child_process');
    const child = childProcess.spawn(
      'opencode',
      ['serve', '--hostname', OPENCODE_SERVER_HOST, '--port', String(port)],
      {
        cwd,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      },
    );
    const childErrorPromise = new Promise<never>((_resolve, reject) => {
      child.once('error', reject);
    });
    child.unref();

    openCodeServerUrls.set(cwd, serverUrl);
    try {
      await Promise.race([waitForOpenCodeServer(serverUrl), childErrorPromise]);
      return serverUrl;
    } catch (error) {
      openCodeServerUrls.delete(cwd);
      throw error;
    } finally {
      openCodeServerStarts.delete(cwd);
    }
  })();

  openCodeServerStarts.set(cwd, startupPromise);
  return await startupPromise;
}
