import type { CollabConfig } from '../collab/types.js';

export interface LiveKitSettings {
  configured?: boolean;
  source?: 'setup-token' | 'manual';
  serverUrl?: string;
  manual?: {
    apiKey?: string;
    apiSecret?: string;
    serverUrl?: string;
  };
}

export function buildSettingsMessage(
  collab: CollabConfig,
  livekit: LiveKitSettings,
): {
  type: 'saveSettings';
  settings: {
    collab: Pick<CollabConfig, 'mode' | 'backendUrl'>;
    livekit: { manual?: NonNullable<LiveKitSettings['manual']> };
  };
} {
  return {
    type: 'saveSettings',
    settings: {
      collab: {
        ...(collab.mode ? { mode: collab.mode } : {}),
        ...(typeof collab.backendUrl === 'string' ? { backendUrl: collab.backendUrl } : {}),
      },
      livekit: livekit.manual ? { manual: livekit.manual } : {},
    },
  };
}
