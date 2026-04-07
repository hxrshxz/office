import assert from 'node:assert/strict';
import { test } from 'node:test';

test('settings modal saves advanced collab mode and backend URL', async () => {
  const { buildCollabSettingsMessage } = await import('../src/components/settingsModalMessage.ts');

  assert.deepEqual(
    buildCollabSettingsMessage(
      { mode: 'local', backendUrl: '' },
      { mode: 'internet', backendUrl: 'https://collab.example.test' },
    ),
    {
      type: 'saveSettings',
      settings: {
        collab: {
          mode: 'internet',
          backendUrl: 'https://collab.example.test',
        },
      },
    },
  );
});
