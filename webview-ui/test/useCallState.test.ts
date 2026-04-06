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
    roomName: 'pixel-agents-global',
  });

  assert.deepEqual(updated, {
    inCall: true,
    callUrl: null,
    error: null,
  });
});

test('liveKitCallStatus left clears the toolbar call state', () => {
  const updated = applyLiveKitCallStatusMessage(
    { inCall: true, callUrl: 'http://127.0.0.1:4545', error: 'old error' },
    {
      type: 'liveKitCallStatus',
      status: 'left',
    },
  );

  assert.deepEqual(updated, {
    inCall: false,
    callUrl: null,
    error: null,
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
    error: 'Call failed',
  });
});
