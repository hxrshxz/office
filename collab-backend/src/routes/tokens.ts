/**
 * Token routes — admin-only endpoint for issuing setup tokens.
 */

import { Hono } from 'hono';

import type { Env } from '../types.js';

const SETUP_TOKEN_TTL_MS = 15 * 60 * 1000;

interface SetupTokenRequestBody {
  backendUrl?: string;
}

interface SetupTokenPayload {
  version: 2;
  livekit: {
    source: 'hosted';
    serverUrl: string;
  } | null;
  collab: {
    mode: 'internet';
    backendUrl: string;
    invite: {
      roomId: string;
      expiresAt: string;
      signature: string;
    };
  };
}

function base64UrlEncodeString(input: string): string {
  return btoa(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function textToUint8Array(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

async function signInvite(
  adminSecret: string,
  roomId: string,
  backendUrl: string,
  expiresAt: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    textToUint8Array(adminSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const payload = `${roomId}:${backendUrl}:${expiresAt}`;
  const signature = await crypto.subtle.sign('HMAC', key, textToUint8Array(payload));
  let binary = '';
  for (const byte of new Uint8Array(signature)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const tokens = new Hono<{ Bindings: Env }>();

// POST /api/setup-token/issue → mint a pa_setup_v2_ token (admin auth required)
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
  const backendUrl = body.backendUrl ?? derivedBackendUrl;
  const roomId = `hosted-${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + SETUP_TOKEN_TTL_MS).toISOString();
  const signature = await signInvite(adminSecret, roomId, backendUrl, expiresAt);

  const payload: SetupTokenPayload = {
    version: 2,
    livekit: hasLiveKit
      ? {
          source: 'hosted',
          serverUrl: livekitServerUrl,
        }
      : null,
    collab: {
      mode: 'internet',
      backendUrl,
      invite: {
        roomId,
        expiresAt,
        signature,
      },
    },
  };

  const encoded = base64UrlEncodeString(JSON.stringify(payload));
  const token = `pa_setup_v2_${encoded}`;

  return c.json({ token });
});

export { tokens };
