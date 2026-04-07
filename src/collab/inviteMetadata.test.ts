import assert from 'node:assert/strict';

import { buildInviteMetadata, parseInviteInput } from './inviteMetadata.js';

async function main(): Promise<void> {
  assert.deepEqual(
    buildInviteMetadata({
      roomId: 'team-sync-demo',
      mode: 'internet',
      backendUrl: 'http://127.0.0.1:8787',
    }),
    {
      roomId: 'team-sync-demo',
      inviteCode: 'team-sync-demo',
      shareTarget: 'room',
      backendUrl: 'http://127.0.0.1:8787',
      shareText:
        'Pixel Agents collaboration invite\nRoom: team-sync-demo\nBackend: http://127.0.0.1:8787',
    },
  );

  assert.deepEqual(
    buildInviteMetadata({
      roomId: 'desk-checkin',
      mode: 'local',
      backendUrl: 'http://127.0.0.1:8787',
    }),
    {
      roomId: 'desk-checkin',
      inviteCode: 'desk-checkin',
      shareTarget: 'room',
      backendUrl: 'http://127.0.0.1:8787',
      shareText:
        'Pixel Agents collaboration invite\nRoom: desk-checkin\nBackend: http://127.0.0.1:8787\nNote: local mode only works for guests who can reach this backend from the same machine or network.',
    },
  );

  assert.deepEqual(
    buildInviteMetadata({
      roomId: 'solo-only',
      mode: 'local',
    }),
    {
      roomId: 'solo-only',
      inviteCode: 'solo-only',
      shareTarget: 'room',
      shareText:
        'Pixel Agents collaboration invite\nRoom: solo-only\nNote: no collaboration backend is configured for this room yet, so this invite only works in the current VS Code session.',
    },
  );

  assert.deepEqual(
    parseInviteInput(
      'Pixel Agents collaboration invite\nRoom: team-sync-demo\nBackend: http://127.0.0.1:8787',
    ),
    {
      roomId: 'team-sync-demo',
      backendUrl: 'http://127.0.0.1:8787',
    },
  );

  assert.deepEqual(parseInviteInput('team-sync-demo'), {
    roomId: 'team-sync-demo',
  });

  assert.equal(
    parseInviteInput('Pixel Agents collaboration invite\nBackend: http://127.0.0.1:8787'),
    null,
  );

  console.log('inviteMetadata test passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
