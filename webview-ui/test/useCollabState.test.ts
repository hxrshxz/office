import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveJoinRoomRequest } from '../src/collab/useCollabState.ts';

test('resolveJoinRoomRequest extracts room and backend from pasted invite text', () => {
  assert.deepEqual(
    resolveJoinRoomRequest(
      'Pixel Agents collaboration invite\nRoom: team-sync-demo\nBackend: http://127.0.0.1:8787',
    ),
    {
      roomId: 'team-sync-demo',
      backendUrl: 'http://127.0.0.1:8787',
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
