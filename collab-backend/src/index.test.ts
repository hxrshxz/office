import { describe, expect, it, vi } from 'vitest';

import app from './index.js';
import wranglerToml from '../wrangler.toml?raw';

interface CapturedFetch {
  url: string;
  method: string;
}

interface TestEnv {
  ROOMS: {
    idFromName: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
  };
  JWT_SECRET: string;
  LIVEKIT_API_KEY: string;
  LIVEKIT_API_SECRET: string;
  LIVEKIT_SERVER_URL: string;
  ADMIN_SECRET: string;
  ENVIRONMENT: string;
  MAX_REQUEST_BYTES: string;
  RATE_LIMIT_MAX_REQUESTS: string;
  RATE_LIMIT_WINDOW_MS: string;
}

function createMockROOMS() {
  const captured: CapturedFetch[] = [];

  const stub = {
    fetch: vi.fn(async (request: Request) => {
      captured.push({
        url: request.url,
        method: request.method,
      });
      return Response.json({ ok: true });
    }),
  };

  return {
    captured,
    namespace: {
      idFromName: vi.fn((name: string) => ({ name })),
      get: vi.fn(() => stub),
    },
    stub,
  };
}

function createEnv(
  rooms: ReturnType<typeof createMockROOMS>['namespace'],
  overrides: Partial<TestEnv> = {},
): TestEnv {
  return {
    ROOMS: rooms,
    JWT_SECRET: 'test-jwt-secret',
    LIVEKIT_API_KEY: 'lk-key',
    LIVEKIT_API_SECRET: 'lk-secret',
    LIVEKIT_SERVER_URL: 'wss://lk.example.com',
    ADMIN_SECRET: 'admin-secret',
    ENVIRONMENT: 'test',
    MAX_REQUEST_BYTES: '1024',
    RATE_LIMIT_MAX_REQUESTS: '5',
    RATE_LIMIT_WINDOW_MS: '60000',
    ...overrides,
  };
}

function createIpAddress(): string {
  return `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
}

describe('wrangler production config', () => {
  it('declares an explicit production environment shape', async () => {
    expect(wranglerToml).toContain('[env.production]');
    expect(wranglerToml).toContain('routes');
    expect(wranglerToml).toContain('LIVEKIT_SERVER_URL');
    expect(wranglerToml).toContain('ENVIRONMENT = "production"');
  });
});

describe('abuse controls', () => {
  it('rejects setup-token requests that exceed the configured body size', async () => {
    const mock = createMockROOMS();
    const env = createEnv(mock.namespace, { MAX_REQUEST_BYTES: '16' });

    const response = await app.fetch(
      new Request('http://localhost/api/setup-token/issue', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.ADMIN_SECRET}`,
          'Content-Type': 'application/json',
          'CF-Connecting-IP': createIpAddress(),
        },
        body: JSON.stringify({ backendUrl: 'https://collab.example.test' }),
      }),
      env,
    );

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ error: 'Request body too large' });
  });

  it('rate limits room creation requests per IP', async () => {
    const mock = createMockROOMS();
    const env = createEnv(mock.namespace, { RATE_LIMIT_MAX_REQUESTS: '2' });
    const ip = createIpAddress();

    const first = await app.fetch(
      new Request('http://localhost/rooms/__new__', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': ip },
      }),
      env,
    );
    const second = await app.fetch(
      new Request('http://localhost/rooms/__new__', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': ip },
      }),
      env,
    );
    const third = await app.fetch(
      new Request('http://localhost/rooms/__new__', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': ip },
      }),
      env,
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(mock.stub.fetch).toHaveBeenCalledTimes(2);
  });

  it('rate limits room join requests per IP', async () => {
    const mock = createMockROOMS();
    const env = createEnv(mock.namespace, { RATE_LIMIT_MAX_REQUESTS: '1' });
    const ip = createIpAddress();

    const first = await app.fetch(
      new Request('http://localhost/rooms/room-test/join', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': ip },
      }),
      env,
    );
    const second = await app.fetch(
      new Request('http://localhost/rooms/room-test/join', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': ip },
      }),
      env,
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(mock.stub.fetch).toHaveBeenCalledTimes(1);
  });

  it('rate limits setup-token issuance requests per IP', async () => {
    const mock = createMockROOMS();
    const env = createEnv(mock.namespace, { RATE_LIMIT_MAX_REQUESTS: '1' });
    const ip = createIpAddress();

    const first = await app.fetch(
      new Request('http://localhost/api/setup-token/issue', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.ADMIN_SECRET}`,
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
        },
        body: JSON.stringify({}),
      }),
      env,
    );
    const second = await app.fetch(
      new Request('http://localhost/api/setup-token/issue', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.ADMIN_SECRET}`,
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
        },
        body: JSON.stringify({}),
      }),
      env,
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
  });
});
