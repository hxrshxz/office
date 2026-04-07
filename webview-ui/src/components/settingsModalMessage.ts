import type { CollabConfig } from '../collab/types.js';

export function buildCollabSettingsMessage(
  _current: CollabConfig,
  next: CollabConfig,
): {
  type: 'saveSettings';
  settings: { collab: CollabConfig };
} {
  return {
    type: 'saveSettings',
    settings: {
      collab: next,
    },
  };
}
