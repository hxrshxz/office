import assert from 'node:assert/strict';

import { parseSetupToken } from './setupToken.js';

function createSetupToken(version: 1 | 2, payload: unknown): string {
  return `pa_setup_v${version}_${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`;
}

function main(): void {
  const v1TokenWithApiSecret = createSetupToken(1, {
    collab: {
      mode: 'internet',
      backendUrl: 'https://collab.example.test',
    },
    livekit: {
      apiKey: 'lk-api',
      apiSecret: 'lk-secret',
      serverUrl: 'wss://livekit.example.test',
    },
  });

  assert.throws(() => parseSetupToken(v1TokenWithApiSecret), /Unsupported setup token version/);

  const validToken = createSetupToken(2, {
    collab: {
      mode: 'internet',
      backendUrl: 'https://collab.example.test',
      invite: {
        roomId: 'room-1234',
        expiresAt: '2026-04-08T12:00:00.000Z',
        signature: 'sig',
      },
    },
    livekit: {
      serverUrl: 'wss://livekit.example.test',
      source: 'hosted',
    },
  });

  const resolved = parseSetupToken(validToken);

  assert.deepEqual(resolved, {
    collab: {
      mode: 'internet',
      backendUrl: 'https://collab.example.test',
      invite: {
        roomId: 'room-1234',
        expiresAt: '2026-04-08T12:00:00.000Z',
        signature: 'sig',
      },
    },
    livekit: {
      serverUrl: 'wss://livekit.example.test',
      source: 'hosted',
    },
  });

  const validTokenWithoutLiveKit = createSetupToken(2, {
    collab: {
      mode: 'internet',
      backendUrl: 'https://collab.example.test',
      invite: {
        roomId: 'room-5678',
        expiresAt: '2026-04-08T13:00:00.000Z',
        signature: 'sig-2',
      },
    },
    livekit: null,
  });

  assert.deepEqual(parseSetupToken(validTokenWithoutLiveKit), {
    collab: {
      mode: 'internet',
      backendUrl: 'https://collab.example.test',
      invite: {
        roomId: 'room-5678',
        expiresAt: '2026-04-08T13:00:00.000Z',
        signature: 'sig-2',
      },
    },
  });

  assert.throws(() => parseSetupToken('bad-token'), /Invalid setup token/);

  console.log('setupToken test passed');
}

main();
