/**
 * Tests for the setup token issuance endpoint.
 */

import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { cors } from 'hono/cors';

/**
 * We import the full app from index.ts so routes are mounted correctly
 * at their real paths (/api/setup-token/issue).
 *
 * Because index.ts re-exports RoomDO from room.ts, and room.ts imports
 * from 'cloudflare:workers' (unavailable outside Wrangler), we rebuild
 * a minimal app from the tokens route directly.
 */
import { tokens } from './tokens.js';

/** Minimal Env shape for test purposes. */
interface TestEnv {
  ROOMS?: unknown;
  JWT_SECRET?: string;
  LIVEKIT_API_KEY?: string;
  LIVEKIT_API_SECRET?: string;
  LIVEKIT_SERVER_URL?: string;
  ADMIN_SECRET?: string;
  ENVIRONMENT?: string;
}

/** Create a test Hono app with the tokens route mounted at /api. */
function createTestApp() {
  const app = new Hono<{ Bindings: TestEnv }>();
  app.use('*', cors());
  app.route('/api', tokens as unknown as Hono<{ Bindings: TestEnv }>);
  return app;
}

/** Helper: send a POST to /api/setup-token/issue. */
async function issueToken(
  app: ReturnType<typeof createTestApp>,
  options: {
    authHeader?: string;
    body?: Record<string, unknown>;
    env: TestEnv;
  },
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.authHeader !== undefined) {
    headers['Authorization'] = options.authHeader;
  }
  const req = new Request('http://localhost/api/setup-token/issue', {
    method: 'POST',
    headers,
    body: JSON.stringify(options.body ?? {}),
  });
  return app.fetch(req, options.env);
}

/** Decode base64url to a string. */
function base64UrlDecode(input: string): string {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return atob(base64);
}

describe('POST /api/setup-token/issue', () => {
  const ADMIN_SECRET = 'super-secret-admin-key';
  const VALID_AUTH = `Bearer ${ADMIN_SECRET}`;

  const fullEnv: TestEnv = {
    ADMIN_SECRET,
    LIVEKIT_API_KEY: 'lk-key',
    LIVEKIT_API_SECRET: 'lk-secret',
    LIVEKIT_SERVER_URL: 'wss://lk.example.com',
    ENVIRONMENT: 'test',
  };

  it('returns 401 when no authorization header is provided', async () => {
    const app = createTestApp();
    const res = await issueToken(app, { env: fullEnv });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('Unauthorized');
  });

  it('returns 401 when authorization header has wrong secret', async () => {
    const app = createTestApp();
    const res = await issueToken(app, {
      authHeader: 'Bearer wrong-secret',
      env: fullEnv,
    });
    expect(res.status).toBe(401);
  });

  it('returns 401 when authorization header uses wrong scheme', async () => {
    const app = createTestApp();
    const res = await issueToken(app, {
      authHeader: `Basic ${ADMIN_SECRET}`,
      env: fullEnv,
    });
    expect(res.status).toBe(401);
  });

  it('returns 500 when ADMIN_SECRET is not configured', async () => {
    const envNoAdmin: TestEnv = { ...fullEnv, ADMIN_SECRET: undefined };
    const app = createTestApp();
    const res = await issueToken(app, {
      authHeader: VALID_AUTH,
      env: envNoAdmin,
    });
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('Admin secret not configured');
  });

  it('returns 200 with a pa_setup_v2_ prefixed token on valid auth', async () => {
    const app = createTestApp();
    const res = await issueToken(app, {
      authHeader: VALID_AUTH,
      env: fullEnv,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token: string };
    expect(body.token).toBeDefined();
    expect(body.token.startsWith('pa_setup_v2_')).toBe(true);
  });

  it('token decodes to valid JSON with invite bootstrap data and no signing secret', async () => {
    const app = createTestApp();
    const res = await issueToken(app, {
      authHeader: VALID_AUTH,
      env: fullEnv,
    });
    const { token } = (await res.json()) as { token: string };
    const encoded = token.replace('pa_setup_v2_', '');
    const decoded = JSON.parse(base64UrlDecode(encoded)) as Record<string, unknown>;

    expect(decoded.version).toBe(2);
    expect(decoded.livekit).toBeDefined();
    expect(decoded.collab).toBeDefined();
    expect((decoded.livekit as { apiSecret?: string } | null)?.apiSecret).toBeUndefined();
  });

  it('token contains hosted LiveKit metadata when env vars are set', async () => {
    const app = createTestApp();
    const res = await issueToken(app, {
      authHeader: VALID_AUTH,
      env: fullEnv,
    });
    const { token } = (await res.json()) as { token: string };
    const decoded = JSON.parse(base64UrlDecode(token.replace('pa_setup_v2_', ''))) as {
      livekit: { serverUrl: string; source: string } | null;
    };

    expect(decoded.livekit).not.toBeNull();
    expect(decoded.livekit!.serverUrl).toBe('wss://lk.example.com');
    expect(decoded.livekit!.source).toBe('hosted');
  });

  it('token has livekit: null when LiveKit env vars are missing', async () => {
    const envNoLK: TestEnv = {
      ADMIN_SECRET,
      ENVIRONMENT: 'test',
    };
    const app = createTestApp();
    const res = await issueToken(app, {
      authHeader: VALID_AUTH,
      env: envNoLK,
    });
    const { token } = (await res.json()) as { token: string };
    const decoded = JSON.parse(base64UrlDecode(token.replace('pa_setup_v2_', ''))) as {
      livekit: unknown;
    };

    expect(decoded.livekit).toBeNull();
  });

  it('token includes the backend URL derived from the request', async () => {
    const app = createTestApp();
    const res = await issueToken(app, {
      authHeader: VALID_AUTH,
      env: fullEnv,
    });
    const { token } = (await res.json()) as { token: string };
    const decoded = JSON.parse(base64UrlDecode(token.replace('pa_setup_v2_', ''))) as {
      collab: {
        mode: string;
        backendUrl: string;
        invite: { roomId: string; expiresAt: string; signature: string };
      };
    };

    expect(decoded.collab.mode).toBe('internet');
    expect(decoded.collab.backendUrl).toBe('http://localhost');
    expect(decoded.collab.invite.roomId).toMatch(/^hosted-/);
    expect(decoded.collab.invite.signature.length).toBeGreaterThan(10);
    expect(decoded.collab.invite.expiresAt).toBeTruthy();
  });

  it('uses custom backendUrl from request body when provided', async () => {
    const app = createTestApp();
    const res = await issueToken(app, {
      authHeader: VALID_AUTH,
      body: { backendUrl: 'https://custom.example.com' },
      env: fullEnv,
    });
    const { token } = (await res.json()) as { token: string };
    const decoded = JSON.parse(base64UrlDecode(token.replace('pa_setup_v2_', ''))) as {
      collab: { mode: string; backendUrl: string };
    };

    expect(decoded.collab.backendUrl).toBe('https://custom.example.com');
  });
});
