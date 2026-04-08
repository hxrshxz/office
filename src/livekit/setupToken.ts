export interface ResolvedSetupTokenConfig {
  collab?: {
    mode?: 'local' | 'internet';
    backendUrl?: string;
    invite?: {
      roomId: string;
      expiresAt: string;
      signature: string;
    };
  };
  livekit?: {
    serverUrl: string;
    source: 'hosted';
  };
}

const SETUP_TOKEN_PREFIX = 'pa_setup_v2_';

function normalizeString(value: unknown): string {
  if (typeof value !== 'string') {
    throw new Error('Invalid setup token');
  }
  const normalized = value.trim();
  if (!normalized) {
    throw new Error('Invalid setup token');
  }
  return normalized;
}

export function parseSetupToken(token: string): ResolvedSetupTokenConfig {
  const normalizedToken = token.trim();
  if (normalizedToken.startsWith('pa_setup_v1_')) {
    throw new Error('Unsupported setup token version');
  }
  if (!normalizedToken.startsWith(SETUP_TOKEN_PREFIX)) {
    throw new Error('Invalid setup token');
  }

  const encodedPayload = normalizedToken.slice(SETUP_TOKEN_PREFIX.length);
  if (!encodedPayload) {
    throw new Error('Invalid setup token');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as unknown;
  } catch {
    throw new Error('Invalid setup token');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid setup token');
  }

  const payload = parsed as {
    collab?: {
      mode?: unknown;
      backendUrl?: unknown;
      invite?: { roomId?: unknown; expiresAt?: unknown; signature?: unknown };
    };
    livekit?: { serverUrl?: unknown; source?: unknown; apiKey?: unknown; apiSecret?: unknown };
  };

  let collabMode: 'local' | 'internet' | undefined;
  if (payload.collab?.mode === 'internet' || payload.collab?.mode === 'local') {
    collabMode = payload.collab.mode;
  }

  const collab: ResolvedSetupTokenConfig['collab'] = payload.collab
    ? {
        ...(collabMode ? { mode: collabMode } : {}),
        ...(payload.collab.backendUrl !== undefined
          ? { backendUrl: normalizeString(payload.collab.backendUrl) }
          : {}),
        ...(payload.collab.invite
          ? {
              invite: {
                roomId: normalizeString(payload.collab.invite.roomId),
                expiresAt: normalizeString(payload.collab.invite.expiresAt),
                signature: normalizeString(payload.collab.invite.signature),
              },
            }
          : {}),
      }
    : undefined;

  const livekit = payload.livekit
    ? {
        serverUrl: normalizeString(payload.livekit.serverUrl),
        source:
          payload.livekit.source === 'hosted'
            ? 'hosted'
            : (normalizeString(payload.livekit.source) as 'hosted'),
      }
    : undefined;

  return {
    ...(collab && Object.keys(collab).length > 0 ? { collab } : {}),
    ...(livekit ? { livekit } : {}),
  };
}
