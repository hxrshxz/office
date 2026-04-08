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

const app = new Hono<{ Bindings: Env }>();

app.use('*', cors());

app.get('/health', (c) => {
  return c.json({ status: 'ok', environment: c.env.ENVIRONMENT });
});

app.route('/rooms', rooms);
app.route('/api', tokens);

export default app;
