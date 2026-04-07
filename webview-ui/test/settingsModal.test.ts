import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';

import React from 'react';

import { SettingsModal } from '../src/components/SettingsModal.tsx';

test('settings modal saves collab and livekit settings together', async () => {
  const { buildSettingsMessage } = await import('../src/components/settingsModalMessage.ts');

  assert.deepEqual(
    buildSettingsMessage(
      { mode: 'local', backendUrl: '' },
      { apiKey: 'API123', apiSecret: 'secret-123', serverUrl: 'wss://livekit.example.test' },
    ),
    {
      type: 'saveSettings',
      settings: {
        collab: {
          mode: 'local',
          backendUrl: '',
        },
        livekit: {
          apiKey: 'API123',
          apiSecret: 'secret-123',
          serverUrl: 'wss://livekit.example.test',
        },
      },
    },
  );
});

test('settings modal message builder preserves internet backend alongside livekit values', async () => {
  const { buildSettingsMessage } = await import('../src/components/settingsModalMessage.ts');

  assert.deepEqual(
    buildSettingsMessage(
      { mode: 'internet', backendUrl: 'https://collab.example.test' },
      { apiKey: 'API123', apiSecret: 'secret-123', serverUrl: 'wss://livekit.example.test' },
    ),
    {
      type: 'saveSettings',
      settings: {
        collab: {
          mode: 'internet',
          backendUrl: 'https://collab.example.test',
        },
        livekit: {
          apiKey: 'API123',
          apiSecret: 'secret-123',
          serverUrl: 'wss://livekit.example.test',
        },
      },
    },
  );
});

test('settings modal renders livekit fields when open', () => {
  const markup = renderToStaticMarkup(
    React.createElement(SettingsModal, {
      isOpen: true,
      onClose: () => {},
      isDebugMode: false,
      onToggleDebugMode: () => {},
      alwaysShowOverlay: false,
      onToggleAlwaysShowOverlay: () => {},
      externalAssetDirectories: [],
      collabConfig: { mode: 'local', backendUrl: '' },
      watchAllSessions: false,
      onToggleWatchAllSessions: () => {},
      subagentDisplay: 'info',
      onSubagentDisplayChange: () => {},
    }),
  );

  assert.match(markup, /LiveKit API Key/);
  assert.match(markup, /LiveKit API Secret/);
  assert.match(markup, /LiveKit Server URL/);
});
