export interface ResolvedSetupTokenConfig {
  collab?: {
    mode?: 'local' | 'internet';
    backendUrl?: string;
  };
  livekit: {
    apiKey: string;
    apiSecret: string;
    serverUrl: string;
  };
}

const SETUP_TOKEN_PREFIX = 'pa_setup_v1_';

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
    collab?: { mode?: unknown; backendUrl?: unknown };
    livekit?: { apiKey?: unknown; apiSecret?: unknown; serverUrl?: unknown };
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
      }
    : undefined;

  return {
    ...(collab && Object.keys(collab).length > 0 ? { collab } : {}),
    livekit: {
      apiKey: normalizeString(payload.livekit?.apiKey),
      apiSecret: normalizeString(payload.livekit?.apiSecret),
      serverUrl: normalizeString(payload.livekit?.serverUrl),
    },
  };
}
