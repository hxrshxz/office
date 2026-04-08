import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  applyLiveKitCallStatusMessage,
  initialLiveKitCallViewState,
} from '../src/call/useCallState.ts';

test('liveKitCallStatus joined updates the toolbar call state', () => {
  const updated = applyLiveKitCallStatusMessage(initialLiveKitCallViewState, {
    type: 'liveKitCallStatus',
    status: 'joined',
    url: 'http://127.0.0.1:4545?roomName=room-host',
    roomName: 'pixel-agents-global',
  });

  assert.deepEqual(updated, {
    inCall: true,
    callUrl: 'http://127.0.0.1:4545?roomName=room-host',
    roomName: 'pixel-agents-global',
    error: null,
    readiness: 'unknown',
    callStatus: 'joined',
  });
});

test('liveKitCallStatus left clears the toolbar call state', () => {
  const updated = applyLiveKitCallStatusMessage(
    {
      inCall: true,
      callUrl: 'http://127.0.0.1:4545',
      roomName: 'room-host',
      error: 'old error',
      readiness: 'guest-can-join-via-host',
      callStatus: 'joined',
    },
    {
      type: 'liveKitCallStatus',
      status: 'left',
    },
  );

  assert.deepEqual(updated, {
    inCall: false,
    callUrl: null,
    roomName: null,
    error: null,
    readiness: 'unknown',
    callStatus: 'idle',
  });
});

test('liveKitCallStatus error surfaces the backend failure', () => {
  const updated = applyLiveKitCallStatusMessage(initialLiveKitCallViewState, {
    type: 'liveKitCallStatus',
    status: 'error',
    error: 'Call failed',
  });

  assert.deepEqual(updated, {
    inCall: false,
    callUrl: null,
    roomName: null,
    error: 'Call failed',
    readiness: 'unknown',
    callStatus: 'error',
  });
});

test('liveKitCallStatus ready stores room readiness without clearing room context', () => {
  const updated = applyLiveKitCallStatusMessage(initialLiveKitCallViewState, {
    type: 'liveKitCallStatus',
    status: 'ready',
    readiness: 'guest-can-join-via-host',
    roomName: 'room-host',
  });

  assert.equal(updated.readiness, 'guest-can-join-via-host');
  assert.equal(updated.roomName, 'room-host');
  assert.equal(updated.error, null);
  assert.equal(updated.callStatus, 'idle');
});

test('liveKitCallStatus waiting-for-launch preserves call URL and marks launch pending', () => {
  const updated = applyLiveKitCallStatusMessage(initialLiveKitCallViewState, {
    type: 'liveKitCallStatus',
    status: 'waiting-for-launch',
    url: 'http://127.0.0.1:4545/call?launchId=abc',
    roomName: 'room-host',
  });

  assert.equal(updated.callStatus, 'waiting-for-launch');
  assert.equal(updated.callUrl, 'http://127.0.0.1:4545/call?launchId=abc');
  assert.equal(updated.roomName, 'room-host');
  assert.equal(updated.error, null);
});

test('liveKitCallStatus launch-error surfaces companion launch failures', () => {
  const updated = applyLiveKitCallStatusMessage(initialLiveKitCallViewState, {
    type: 'liveKitCallStatus',
    status: 'launch-error',
    error: 'Browser companion failed',
  });

  assert.equal(updated.inCall, false);
  assert.equal(updated.callStatus, 'error');
  assert.equal(updated.error, 'Browser companion failed');
});
