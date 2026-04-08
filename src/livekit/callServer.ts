/**
 * Local HTTP server that serves the call-ui companion page.
 *
 * When the user clicks "Join Call" in the webview, the extension:
 * 1. Generates a LiveKit JWT token
 * 2. Starts this server (if not already running)
 * 3. Opens the companion page in the default browser with token params
 *
 * The companion page is a standalone React app built by Vite into dist/call-ui/.
 */

import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';

import type {
  CallServerInfo,
  LiveKitLaunchSessionPayload,
  LiveKitLaunchStatusUpdate,
} from './types.js';

/** MIME types for serving static files */
const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const DEFAULT_MIME = 'application/octet-stream';

let server: http.Server | null = null;
let serverPort: number | null = null;
const launchSessions = new Map<
  string,
  {
    payload: LiveKitLaunchSessionPayload | null;
    onStatus?: (update: LiveKitLaunchStatusUpdate) => void;
  }
>();

function writeJson(
  res: http.ServerResponse,
  statusCode: number,
  body: Record<string, unknown>,
): void {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function matchLaunchRoute(
  pathname: string,
): { launchId: string; kind: 'payload' | 'status' } | null {
  const payloadMatch = /^\/api\/launch\/([^/]+)$/.exec(pathname);
  if (payloadMatch) {
    return { launchId: decodeURIComponent(payloadMatch[1] ?? ''), kind: 'payload' };
  }
  const statusMatch = /^\/api\/launch\/([^/]+)\/status$/.exec(pathname);
  if (statusMatch) {
    return { launchId: decodeURIComponent(statusMatch[1] ?? ''), kind: 'status' };
  }
  return null;
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>);
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Resolve the directory where the built call-ui files live.
 * In production this is dist/call-ui/ next to the bundled extension.
 * During development it falls back to the project root's call-ui/dist/.
 */
function getCallUiDir(extensionPath: string): string {
  // Production: dist/call-ui/ (copied by build step)
  const prodDir = path.join(extensionPath, 'dist', 'call-ui');
  if (fs.existsSync(path.join(prodDir, 'index.html'))) {
    return prodDir;
  }

  // Dev fallback: call-ui/dist/ in project root
  const devDir = path.join(extensionPath, 'call-ui', 'dist');
  if (fs.existsSync(path.join(devDir, 'index.html'))) {
    return devDir;
  }

  return prodDir; // will 404 but that's debuggable
}

/**
 * Serve a static file from the call-ui directory.
 */
function serveFile(callUiDir: string, urlPath: string, res: http.ServerResponse): void {
  // Default to index.html for SPA routing
  let filePath = urlPath === '/' ? '/index.html' : urlPath;

  // Security: prevent directory traversal
  filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(callUiDir, filePath);

  // Must stay within callUiDir
  if (!fullPath.startsWith(callUiDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      // SPA fallback: serve index.html for unknown routes
      if (err.code === 'ENOENT') {
        const indexPath = path.join(callUiDir, 'index.html');
        fs.readFile(indexPath, (indexErr, indexData) => {
          if (indexErr) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(indexData);
        });
        return;
      }
      res.writeHead(500);
      res.end('Internal Server Error');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? DEFAULT_MIME;
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

async function handleLaunchApi(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  pathname: string,
): Promise<boolean> {
  const route = matchLaunchRoute(pathname);
  if (!route) {
    return false;
  }

  const session = launchSessions.get(route.launchId);
  if (!session) {
    writeJson(res, 404, { error: 'Launch session not found' });
    return true;
  }

  if (route.kind === 'payload') {
    if (req.method !== 'GET') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return true;
    }
    if (!session.payload) {
      writeJson(res, 404, { error: 'Launch session already consumed' });
      return true;
    }
    const payload = session.payload;
    session.payload = null;
    writeJson(res, 200, {
      token: payload.token,
      serverUrl: payload.serverUrl,
      roomName: payload.roomName,
    });
    return true;
  }

  if (req.method !== 'POST') {
    res.writeHead(405);
    res.end('Method Not Allowed');
    return true;
  }

  try {
    const body = await readJsonBody(req);
    const status = body.status;
    const error = body.error;
    if (
      status !== 'waiting-for-launch' &&
      status !== 'connecting' &&
      status !== 'connected' &&
      status !== 'launch-error'
    ) {
      writeJson(res, 400, { error: 'Invalid launch status' });
      return true;
    }
    session.onStatus?.({
      launchId: route.launchId,
      status,
      ...(typeof error === 'string' ? { error } : {}),
    });
    writeJson(res, 204, {});
  } catch {
    writeJson(res, 400, { error: 'Invalid JSON body' });
  }
  return true;
}

/**
 * Start the local HTTP server for the call-ui companion page.
 * Returns the server info with port and base URL.
 *
 * If the server is already running, returns the existing info.
 *
 * @param extensionPath - The root path of the extension (used to find dist/call-ui/)
 * @param preferredPort - Port to try first (0 = auto-assign)
 */
export function startCallServer(extensionPath: string, preferredPort = 0): Promise<CallServerInfo> {
  // Return existing server if already running
  if (server && serverPort !== null) {
    return Promise.resolve({
      port: serverPort,
      url: `http://localhost:${serverPort}`,
    });
  }

  const callUiDir = getCallUiDir(extensionPath);

  return new Promise((resolve, reject) => {
    const httpServer = http.createServer((req, res) => {
      // CORS headers for local development
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const urlPath = new URL(req.url ?? '/', `http://localhost`).pathname;
      void handleLaunchApi(req, res, urlPath).then((handled) => {
        if (!handled) {
          serveFile(callUiDir, urlPath, res);
        }
      });
    });

    httpServer.on('error', (err) => {
      reject(err);
    });

    httpServer.listen(preferredPort, '127.0.0.1', () => {
      const addr = httpServer.address();
      if (!addr || typeof addr === 'string') {
        httpServer.close();
        reject(new Error('Failed to get server address'));
        return;
      }

      server = httpServer;
      serverPort = addr.port;

      console.log(`[Pixel Agents] Call UI server listening on http://127.0.0.1:${serverPort}`);

      resolve({
        port: serverPort,
        url: `http://localhost:${serverPort}`,
      });
    });
  });
}

/**
 * Stop the local call server if running.
 */
export function stopCallServer(): Promise<void> {
  return new Promise((resolve) => {
    if (!server) {
      launchSessions.clear();
      resolve();
      return;
    }
    server.close(() => {
      server = null;
      serverPort = null;
      launchSessions.clear();
      resolve();
    });
  });
}

export function createLaunchSession(
  payload: LiveKitLaunchSessionPayload,
  onStatus?: (update: LiveKitLaunchStatusUpdate) => void,
): string {
  if (!server || serverPort === null) {
    throw new Error('Call server is not running');
  }
  const launchId = crypto.randomUUID();
  launchSessions.set(launchId, { payload, onStatus });
  return launchId;
}

export function disposeLaunchSession(launchId: string): void {
  launchSessions.delete(launchId);
}

/**
 * Check if the call server is currently running.
 */
export function isCallServerRunning(): boolean {
  return server !== null && serverPort !== null;
}

/**
 * Get the current call server info, or null if not running.
 */
export function getCallServerInfo(): CallServerInfo | null {
  if (!server || serverPort === null) {
    return null;
  }
  return {
    port: serverPort,
    url: `http://localhost:${serverPort}`,
  };
}
