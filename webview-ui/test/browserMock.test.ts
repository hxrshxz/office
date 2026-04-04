import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildBrowserMockMessagePlan, type MockPayload } from '../src/browserMock.ts';

test('browser mock message plan includes a visible demo agent activity sequence', () => {
  const payload: MockPayload = {
    characters: [],
    floorSprites: [],
    wallSets: [],
    furnitureCatalog: [],
    furnitureSprites: {},
    layout: { version: 1, cols: 1, rows: 1, tiles: [0], furniture: [] },
  };

  const plan = buildBrowserMockMessagePlan(payload);

  assert.deepEqual(
    plan.map((step) => step.data),
    [
      { type: 'characterSpritesLoaded', characters: [] },
      { type: 'floorTilesLoaded', sprites: [] },
      { type: 'wallTilesLoaded', sets: [] },
      { type: 'furnitureAssetsLoaded', catalog: [], sprites: {} },
      { type: 'layoutLoaded', layout: payload.layout },
      {
        type: 'settingsLoaded',
        soundEnabled: false,
        extensionVersion: '1.2.0',
        lastSeenVersion: '1.1',
        alwaysShowLabels: true,
      },
      { type: 'agentCreated', id: 1, folderName: 'Demo Agent' },
      {
        type: 'agentToolStart',
        id: 1,
        toolId: 'demo-read-1',
        toolName: 'Read',
        status: 'Reading README.md',
      },
    ],
  );
  assert.ok(plan.every((step) => step.delayMs === 0));
});
