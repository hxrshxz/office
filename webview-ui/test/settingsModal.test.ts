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
      {
        manual: {
          apiKey: 'API123',
          apiSecret: 'secret-123',
          serverUrl: 'wss://livekit.example.test',
        },
      },
    ),
    {
      type: 'saveSettings',
      settings: {
        collab: {
          mode: 'local',
          backendUrl: '',
        },
        livekit: {
          manual: {
            apiKey: 'API123',
            apiSecret: 'secret-123',
            serverUrl: 'wss://livekit.example.test',
          },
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
      {
        manual: {
          apiKey: 'API123',
          apiSecret: 'secret-123',
          serverUrl: 'wss://livekit.example.test',
        },
      },
    ),
    {
      type: 'saveSettings',
      settings: {
        collab: {
          mode: 'internet',
          backendUrl: 'https://collab.example.test',
        },
        livekit: {
          manual: {
            apiKey: 'API123',
            apiSecret: 'secret-123',
            serverUrl: 'wss://livekit.example.test',
          },
        },
      },
    },
  );
});

test('settings modal message builder does not include setup tokens in shared collab config payloads', async () => {
  const { buildSettingsMessage } = await import('../src/components/settingsModalMessage.ts');

  assert.deepEqual(
    buildSettingsMessage(
      {
        mode: 'internet',
        backendUrl: 'https://collab.example.test',
      },
      {
        manual: {
          apiKey: 'API123',
          apiSecret: 'secret-123',
          serverUrl: 'wss://livekit.example.test',
        },
      },
    ).settings.collab,
    {
      mode: 'internet',
      backendUrl: 'https://collab.example.test',
    },
  );
});

test('settings modal renders advanced self-hosted status instead of first-class raw livekit copy', () => {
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
      livekitConfig: {
        configured: true,
        source: 'setup-token',
        serverUrl: 'wss://livekit.example.test',
      },
      watchAllSessions: false,
      onToggleWatchAllSessions: () => {},
      subagentDisplay: 'info',
      onSubagentDisplayChange: () => {},
    }),
  );

  assert.match(markup, /Advanced Self-Hosted/);
  assert.doesNotMatch(markup, /LiveKit API Key<\/span>/);
});
