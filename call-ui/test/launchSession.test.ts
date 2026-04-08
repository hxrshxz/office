import assert from 'node:assert/strict';

import { fetchLaunchSession, nextLaunchStatus, type LaunchStatus } from '../src/launchSession.ts';

async function run(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

async function main(): Promise<void> {
  const originalFetch = globalThis.fetch;

  try {
    await run('fetchLaunchSession loads the one-time launch payload', async () => {
      globalThis.fetch = async (input) => {
        assert.equal(String(input), 'http://127.0.0.1:9999/api/launch/launch-1');
        return new Response(
          JSON.stringify({
            token: 'jwt',
            serverUrl: 'wss://livekit.test',
            roomName: 'room-host',
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      };

      const payload = await fetchLaunchSession('http://127.0.0.1:9999', 'launch-1');

      assert.equal(payload.token, 'jwt');
      assert.equal(payload.serverUrl, 'wss://livekit.test');
      assert.equal(payload.roomName, 'room-host');
    });

    await run(
      'fetchLaunchSession reuses the same in-flight request for duplicate launch loads',
      async () => {
        let fetchCount = 0;
        globalThis.fetch = async () => {
          fetchCount += 1;
          return new Response(
            JSON.stringify({
              token: 'jwt-dup',
              serverUrl: 'wss://livekit.test',
              roomName: 'room-dup',
            }),
            {
              status: 200,
              headers: { 'content-type': 'application/json' },
            },
          );
        };

        const [first, second] = await Promise.all([
          fetchLaunchSession('http://127.0.0.1:9999', 'launch-dup'),
          fetchLaunchSession('http://127.0.0.1:9999', 'launch-dup'),
        ]);

        assert.equal(fetchCount, 1);
        assert.deepEqual(first, second);
      },
    );

    await run('nextLaunchStatus tracks the companion handshake states', () => {
      let status: LaunchStatus = 'waiting-for-launch';
      status = nextLaunchStatus(status, 'launch-payload-loaded');
      assert.equal(status, 'connecting');

      status = nextLaunchStatus(status, 'room-connected');
      assert.equal(status, 'connected');

      status = nextLaunchStatus('waiting-for-launch', 'launch-failed');
      assert.equal(status, 'launch-error');
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
}

void main();
