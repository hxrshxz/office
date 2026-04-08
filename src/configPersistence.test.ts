import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { readConfig, readConfigFromJson, writeConfig } from './configPersistence.js';

async function main(): Promise<void> {
  const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-agents-config-'));
  const originalHome = process.env.HOME;
  const originalUserProfile = process.env.USERPROFILE;

  process.env.HOME = tempHome;
  process.env.USERPROFILE = tempHome;
  try {
    writeConfig({
      externalAssetDirectories: [],
      speech: {
        enabled: true,
        bridgeUrl: 'http://127.0.0.1:4100',
      },
    });

    assert.deepEqual(readConfig().speech, {
      enabled: true,
      bridgeUrl: 'http://127.0.0.1:4100',
    });

    writeConfig({
      externalAssetDirectories: [],
      speech: {
        enabled: false,
        bridgeUrl: '   ',
      },
    });

    assert.deepEqual(readConfig().speech, {
      enabled: false,
    });

    writeConfig({
      externalAssetDirectories: [],
      collab: {
        backendUrl: '  https://collab.example.test/base  ',
      },
    });

    assert.deepEqual(readConfig().collab, {
      backendUrl: 'https://collab.example.test/base',
    });

    const parsedConfig = readConfigFromJson({
      externalAssetDirectories: [],
      collab: {
        mode: 'internet',
        backendUrl: 'https://collab.example.test',
      },
    });

    assert.deepEqual(parsedConfig.collab, {
      mode: 'internet',
      backendUrl: 'https://collab.example.test',
    });

    const parsedLiveKitConfig = readConfigFromJson({
      externalAssetDirectories: [],
      livekit: {
        apiKey: '  API123  ',
        apiSecret: '  secret-123  ',
        serverUrl: '  wss://livekit.example.test  ',
        source: 'setup-token',
      },
    });

    assert.deepEqual(parsedLiveKitConfig.livekit, {
      apiKey: 'API123',
      apiSecret: 'secret-123',
      serverUrl: 'wss://livekit.example.test',
      source: 'setup-token',
    });

    assert.deepEqual(
      readConfigFromJson({
        externalAssetDirectories: [],
        collab: { mode: 'internet', backendUrl: ' https://collab.example.test ' },
        livekit: {
          apiKey: ' lk-api ',
          apiSecret: ' lk-secret ',
          serverUrl: ' wss://livekit.example.test ',
          source: 'setup-token',
        },
      }),
      {
        externalAssetDirectories: [],
        collab: { mode: 'internet', backendUrl: 'https://collab.example.test' },
        livekit: {
          apiKey: 'lk-api',
          apiSecret: 'lk-secret',
          serverUrl: 'wss://livekit.example.test',
          source: 'setup-token',
        },
      },
    );

    assert.deepEqual(
      readConfigFromJson({
        externalAssetDirectories: [],
        livekit: {
          apiKey: ' ',
          apiSecret: ' ',
          serverUrl: ' ',
        },
      }).livekit,
      {},
    );

    console.log('configPersistence test passed');
  } finally {
    if (originalHome === undefined) {
      delete process.env.HOME;
    } else {
      process.env.HOME = originalHome;
    }
    if (originalUserProfile === undefined) {
      delete process.env.USERPROFILE;
    } else {
      process.env.USERPROFILE = originalUserProfile;
    }
    fs.rmSync(tempHome, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
