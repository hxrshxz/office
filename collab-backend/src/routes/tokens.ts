/**
 * Token routes — admin-only endpoint for issuing setup tokens.
 */

import { Hono } from 'hono';

import type { Env } from '../types.js';

interface SetupTokenRequestBody {
  backendUrl?: string;
}

interface SetupTokenPayload {
  version: 1;
  livekit: {
    apiKey: string;
    apiSecret: string;
    serverUrl: string;
  } | null;
  collab: {
    mode: 'internet';
    backendUrl: string;
  };
}

function base64UrlEncodeString(input: string): string {
  return btoa(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const tokens = new Hono<{ Bindings: Env }>();

// POST /api/setup-token/issue → mint a pa_setup_v1_ token (admin auth required)
tokens.post('/setup-token/issue', async (c) => {
  const authHeader = c.req.header('authorization');
  const adminSecret = c.env.ADMIN_SECRET;

  if (!adminSecret) {
    return c.json({ error: 'Admin secret not configured' }, 500);
  }

  if (!authHeader || authHeader !== `Bearer ${adminSecret}`) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const body = await c.req.json<SetupTokenRequestBody>().catch(() => ({}) as SetupTokenRequestBody);

  const workerUrl = new URL(c.req.url);
  const derivedBackendUrl = `${workerUrl.protocol}//${workerUrl.host}`;

  const livekitApiKey = c.env.LIVEKIT_API_KEY;
  const livekitApiSecret = c.env.LIVEKIT_API_SECRET;
  const livekitServerUrl = c.env.LIVEKIT_SERVER_URL;

  const hasLiveKit = Boolean(livekitApiKey && livekitApiSecret && livekitServerUrl);

  const payload: SetupTokenPayload = {
    version: 1,
    livekit: hasLiveKit
      ? {
          apiKey: livekitApiKey,
          apiSecret: livekitApiSecret,
          serverUrl: livekitServerUrl,
        }
      : null,
    collab: {
      mode: 'internet',
      backendUrl: body.backendUrl ?? derivedBackendUrl,
    },
  };

  const encoded = base64UrlEncodeString(JSON.stringify(payload));
  const token = `pa_setup_v1_${encoded}`;

  return c.json({ token });
});

export { tokens };
