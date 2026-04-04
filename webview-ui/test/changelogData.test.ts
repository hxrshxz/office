import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toMajorMinor } from '../src/changelogData.ts';

test('toMajorMinor preserves prerelease versions for RC-specific UI behavior', () => {
  assert.equal(toMajorMinor('1.2.1-rc.1'), '1.2.1-rc.1');
});

test('toMajorMinor still collapses stable patch versions to major.minor', () => {
  assert.equal(toMajorMinor('1.2.1'), '1.2');
});
