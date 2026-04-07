import assert from 'node:assert/strict';
import Module from 'node:module';

import type { LiveKitTokenRequestMessage, LiveKitTokenResponseMessage } from '../collab/types.js';

type ModuleWithLoad = typeof Module & {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
};

async function run(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

async function main(): Promise<void> {
  const request = {
    type: 'liveKitTokenRequest',
    roomId: 'room-host',
    callScope: 'room',
    participantIdentity: 'guest-1',
    participantName: 'Guest User',
    requestId: 'req-1',
  } satisfies LiveKitTokenRequestMessage;
  void request;

  const responseMessage = {
    type: 'liveKitTokenResponse',
    roomId: 'room-host',
    requestId: 'req-1',
    ok: true,
    token: 'jwt',
    serverUrl: 'wss://livekit.test',
    roomName: 'room-host',
    expiresAt: '2026-04-08T12:00:00.000Z',
    issuedBy: { kind: 'host-extension' },
  } satisfies LiveKitTokenResponseMessage;
  void responseMessage;

  const managedResponseMessage = {
    type: 'liveKitTokenResponse',
    roomId: 'room-host',
    requestId: 'req-managed',
    ok: true,
    token: 'jwt',
    serverUrl: 'wss://livekit.test',
    roomName: 'room-host',
    expiresAt: '2026-04-08T12:00:00.000Z',
    issuedBy: { kind: 'collab-backend' },
  } satisfies LiveKitTokenResponseMessage;
  void managedResponseMessage;

  const moduleWithLoad = Module as ModuleWithLoad;
  const originalLoad = moduleWithLoad._load;

  moduleWithLoad._load = function patchedLoad(request, parent, isMain) {
    if (request === '../configPersistence.js') {
      return {
        readConfig() {
          return {
            livekit: {
              apiKey: 'api-key',
              apiSecret: 'api-secret',
              serverUrl: 'wss://livekit.test',
            },
          };
        },
      };
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const { generateToken } = await import('./tokenService.js');

    await run('returns host-issued token metadata for guest join requests', async () => {
      const response = await generateToken({
        roomName: 'room-host',
        participantIdentity: 'guest-1',
        participantName: 'Guest User',
      });

      assert.equal(response.roomName, 'room-host');
      assert.equal(response.serverUrl, 'wss://livekit.test');
      assert.equal(response.issuedBy.kind, 'host-extension');
      assert.equal(typeof response.token, 'string');
      assert.ok(response.expiresAt);
    });
  } finally {
    moduleWithLoad._load = originalLoad;
  }
}

void main();
