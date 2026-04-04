import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import type * as vscode from 'vscode';

import { LAYOUT_FILE_DIR, LAYOUT_FILE_NAME, WORKSPACE_KEY_LAYOUT } from './constants.js';
import { migrateAndLoadLayout } from './layoutPersistence.js';

type WorkspaceStateStub = {
  getCalls: string[];
  updateCalls: Array<{ key: string; value: unknown }>;
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void>;
};

function createContextStub(layoutFromState?: Record<string, unknown>): vscode.ExtensionContext {
  const workspaceState: WorkspaceStateStub = {
    getCalls: [],
    updateCalls: [],
    get<T>(key: string): T | undefined {
      this.getCalls.push(key);
      return key === WORKSPACE_KEY_LAYOUT ? (layoutFromState as T | undefined) : undefined;
    },
    update(key: string, value: unknown): Thenable<void> {
      this.updateCalls.push({ key, value });
      return Promise.resolve();
    },
  };

  return {
    workspaceState,
  } as unknown as vscode.ExtensionContext;
}

async function main(): Promise<void> {
  const originalHome = process.env.HOME;
  const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-agents-layout-persistence-'));
  process.env.HOME = tempHome;

  try {
    const layoutDir = path.join(tempHome, LAYOUT_FILE_DIR);
    fs.mkdirSync(layoutDir, { recursive: true });

    const layoutFile = path.join(layoutDir, LAYOUT_FILE_NAME);
    const malformedLayout = '{"version": 1, "tiles": [}';
    fs.writeFileSync(layoutFile, malformedLayout, 'utf-8');

    const fallbackLayout = {
      version: 1,
      cols: 1,
      rows: 1,
      tiles: [0],
    } satisfies Record<string, unknown>;
    const workspaceLayout = {
      version: 1,
      cols: 2,
      rows: 1,
      tiles: [0, 0],
    } satisfies Record<string, unknown>;

    const context = createContextStub(workspaceLayout);
    const result = migrateAndLoadLayout(context, fallbackLayout);

    assert.deepEqual(result, {
      layout: fallbackLayout,
      wasReset: false,
    });
    assert.equal(fs.readFileSync(layoutFile, 'utf-8'), malformedLayout);

    const state = context.workspaceState as unknown as WorkspaceStateStub;
    assert.deepEqual(state.getCalls, []);
    assert.deepEqual(state.updateCalls, []);

    console.log('layoutPersistence test passed');
  } finally {
    if (originalHome === undefined) {
      delete process.env.HOME;
    } else {
      process.env.HOME = originalHome;
    }
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
