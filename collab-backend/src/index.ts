/**
 * Pixel Agents Collaboration Backend — Cloudflare Worker entry point.
 *
 * Mounts room routes at /rooms and token routes at /api.
 * Exports the RoomDO Durable Object class for Wrangler.
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';

import type { Env } from './types.js';
import { rooms } from './routes/rooms.js';
import { tokens } from './routes/tokens.js';

export { RoomDO } from './room.js';

const DEFAULT_MAX_REQUEST_BYTES = 32 * 1024;
const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 30;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60 * 1000;

const SIZE_LIMITED_PATHS = new Set(['/rooms/__new__', '/api/setup-token/issue']);

const RATE_LIMITED_PATHS = new Set(['/rooms/__new__', '/api/setup-token/issue']);

const RATE_LIMITED_ROOM_SUFFIXES = new Set(['/join']);

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const rateLimitState = new Map<string, RateLimitEntry>();

const app = new Hono<{ Bindings: Env }>();

app.use('*', cors());

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function needsSizeLimit(pathname: string, method: string): boolean {
  return method === 'POST' && SIZE_LIMITED_PATHS.has(pathname);
}

function needsRateLimit(pathname: string, method: string): boolean {
  if (method !== 'POST') {
    return false;
  }
  if (RATE_LIMITED_PATHS.has(pathname)) {
    return true;
  }
  return (
    pathname.startsWith('/rooms/') &&
    [...RATE_LIMITED_ROOM_SUFFIXES].some((suffix) => pathname.endsWith(suffix))
  );
}

function getClientIp(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

function consumeRateLimit(ip: string, pathname: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const key = `${ip}:${pathname}`;
  const entry = rateLimitState.get(key);

  if (!entry || entry.resetAt <= now) {
    rateLimitState.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (entry.count >= limit) {
    return false;
  }

  entry.count += 1;
  return true;
}

async function isRequestTooLarge(request: Request, maxBytes: number): Promise<boolean> {
  const contentLength = request.headers.get('content-length');
  const declaredLength = contentLength ? Number.parseInt(contentLength, 10) : Number.NaN;
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return true;
  }

  const body = await request.clone().arrayBuffer();
  return body.byteLength > maxBytes;
}

app.use('*', async (c, next) => {
  const pathname = new URL(c.req.url).pathname;
  const method = c.req.method;

  if (method === 'OPTIONS' || pathname === '/health') {
    await next();
    return;
  }

  if (needsSizeLimit(pathname, method)) {
    const maxRequestBytes = parsePositiveInt(c.env.MAX_REQUEST_BYTES, DEFAULT_MAX_REQUEST_BYTES);
    if (await isRequestTooLarge(c.req.raw, maxRequestBytes)) {
      return c.json({ error: 'Request body too large' }, 413);
    }
  }

  if (needsRateLimit(pathname, method)) {
    const limit = parsePositiveInt(c.env.RATE_LIMIT_MAX_REQUESTS, DEFAULT_RATE_LIMIT_MAX_REQUESTS);
    const windowMs = parsePositiveInt(c.env.RATE_LIMIT_WINDOW_MS, DEFAULT_RATE_LIMIT_WINDOW_MS);
    if (!consumeRateLimit(getClientIp(c.req.raw), pathname, limit, windowMs)) {
      return c.json({ error: 'Too many requests' }, 429);
    }
  }

  await next();
});

app.get('/health', (c) => {
  return c.json({ status: 'ok', environment: c.env.ENVIRONMENT });
});

app.route('/rooms', rooms);
app.route('/api', tokens);

export default app;
