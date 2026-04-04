import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getBootstrapViewState } from '../src/bootstrapState.ts';
import { applyBootstrapMessage } from '../src/hooks/useExtensionMessages.ts';
import type { ToolActivity } from '../src/office/types.ts';

import { upsertToolActivity } from '../src/hooks/toolActivity.ts';

test('upsertToolActivity updates repeated tool lifecycle status in place', () => {
  const initial: ToolActivity[] = [{ toolId: 'call-parent', status: 'pending', done: false }];

  const updated = upsertToolActivity(initial, 'call-parent', 'running');

  assert.deepEqual(updated, [{ toolId: 'call-parent', status: 'running', done: false }]);
  assert.notEqual(updated, initial);
});

test('upsertToolActivity preserves permission state when status changes', () => {
  const initial: ToolActivity[] = [
    { toolId: 'call-parent', status: 'pending', done: false, permissionWait: true },
  ];

  const updated = upsertToolActivity(initial, 'call-parent', 'running');

  assert.deepEqual(updated, [
    { toolId: 'call-parent', status: 'running', done: false, permissionWait: true },
  ]);
});

test('layoutLoaded does not clear an existing fatal bootstrap error', () => {
  const state = { layoutReady: false, bootstrapError: 'Bundled assets failed to load.' };

  const updated = applyBootstrapMessage(state, { type: 'layoutLoaded' });

  assert.deepEqual(updated, {
    layoutReady: true,
    bootstrapError: 'Bundled assets failed to load.',
  });
});

test('fatal bootstrap errors stay blocking after layout becomes ready', () => {
  assert.equal(
    getBootstrapViewState({
      layoutReady: true,
      bootstrapError: 'Bundled assets failed to load.',
    }),
    'failure',
  );
});
