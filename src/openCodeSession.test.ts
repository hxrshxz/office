import assert from 'node:assert/strict';

import { buildOpenCodeAttachCommand, extractOpenCodeSessionId } from './openCodeSession.js';

assert.equal(
  buildOpenCodeAttachCommand('http://127.0.0.1:4096', 'session-123', '/tmp/project with spaces'),
  'opencode attach http://127.0.0.1:4096 --session session-123 --dir "/tmp/project with spaces"',
);

assert.equal(extractOpenCodeSessionId({ id: 'session-123' }), 'session-123');
assert.equal(extractOpenCodeSessionId({ data: { id: 'session-456' } }), 'session-456');
assert.throws(() => extractOpenCodeSessionId({ data: { id: 42 } }), /session id/i);

console.log('openCodeSession test passed');
