import type { CollabConfig } from '../collab/types.js';

export interface LiveKitSettings {
  apiKey?: string;
  apiSecret?: string;
  serverUrl?: string;
}

export function buildSettingsMessage(
  collab: CollabConfig,
  livekit: LiveKitSettings,
): {
  type: 'saveSettings';
  settings: { collab: CollabConfig; livekit: LiveKitSettings };
} {
  return {
    type: 'saveSettings',
    settings: {
      collab,
      livekit,
    },
  };
}
