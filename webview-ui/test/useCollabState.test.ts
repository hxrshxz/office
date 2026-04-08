import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveJoinRoomRequest } from '../src/collab/useCollabState.ts';

test('resolveJoinRoomRequest extracts signed hosted invite data from pasted invite text', () => {
  assert.deepEqual(
    resolveJoinRoomRequest(
      [
        'Pixel Agents collaboration invite',
        'Room: team-sync-demo',
        'Backend: http://127.0.0.1:8787',
        'Expires: 2026-04-08T12:00:00.000Z',
        'Signature: sig',
      ].join('\n'),
    ),
    {
      roomId: 'team-sync-demo',
      backendUrl: 'http://127.0.0.1:8787',
      roomAuth: {
        roomId: 'team-sync-demo',
        expiresAt: '2026-04-08T12:00:00.000Z',
        signature: 'sig',
      },
    },
  );
});

test('resolveJoinRoomRequest keeps plain room codes working', () => {
  assert.deepEqual(resolveJoinRoomRequest(' team-sync-demo '), {
    roomId: 'team-sync-demo',
  });
});

test('resolveJoinRoomRequest requires a room when parsing invite text', () => {
  assert.equal(
    resolveJoinRoomRequest('Pixel Agents collaboration invite\nBackend: http://127.0.0.1:8787'),
    null,
  );
});

test('resolveJoinRoomRequest requires complete hosted auth when invite text includes auth lines', () => {
  assert.equal(
    resolveJoinRoomRequest(
      'Pixel Agents collaboration invite\nRoom: team-sync-demo\nBackend: http://127.0.0.1:8787\nSignature: sig',
    ),
    null,
  );
});
