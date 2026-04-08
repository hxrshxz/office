import assert from 'node:assert/strict';

import { parseSetupToken } from './setupToken.js';

function createSetupToken(payload: {
  collab?: { mode?: 'local' | 'internet'; backendUrl?: string };
  livekit: { apiKey: string; apiSecret: string; serverUrl: string };
}): string {
  return `pa_setup_v1_${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`;
}

function main(): void {
  const validToken = createSetupToken({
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

  const resolved = parseSetupToken(validToken);

  assert.deepEqual(resolved, {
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

  assert.throws(() => parseSetupToken('bad-token'), /Invalid setup token/);

  console.log('setupToken test passed');
}

main();
