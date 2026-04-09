import assert from 'node:assert/strict';

import { buildOpenCodeAttachCommand as buildOpenCodeAttachCommandFromShim } from './openCodeSession.js';
import { sendOpenCodeSessionPrompt as sendOpenCodeSessionPromptFromShim } from './openCodeSession.js';
import {
  buildOpenCodeAttachCommand,
  extractOpenCodeSessionId,
  sendOpenCodeSessionPrompt,
} from './runtimes/opencode/openCodeSession.js';

assert.equal(
  buildOpenCodeAttachCommand('http://127.0.0.1:4096', 'session-123', '/tmp/project with spaces'),
  'opencode attach http://127.0.0.1:4096 --session session-123 --dir "/tmp/project with spaces"',
);
assert.equal(
  buildOpenCodeAttachCommandFromShim(
    'http://127.0.0.1:4096',
    'session-123',
    '/tmp/project with spaces',
  ),
  buildOpenCodeAttachCommand('http://127.0.0.1:4096', 'session-123', '/tmp/project with spaces'),
);
assert.equal(typeof sendOpenCodeSessionPromptFromShim, 'function');
assert.equal(sendOpenCodeSessionPromptFromShim, sendOpenCodeSessionPrompt);

assert.equal(extractOpenCodeSessionId({ id: 'session-123' }), 'session-123');
assert.equal(extractOpenCodeSessionId({ data: { id: 'session-456' } }), 'session-456');
assert.throws(() => extractOpenCodeSessionId({ data: { id: 42 } }), /session id/i);

async function main(): Promise<void> {
  const originalFetch = globalThis.fetch;

  let sentRequest:
    | {
        url: string;
        method: string | undefined;
        body: string;
      }
    | undefined;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    sentRequest = {
      url,
      method: init?.method,
      body: typeof init?.body === 'string' ? init.body : '',
    };
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      async json() {
        return {};
      },
    } as Response;
  }) as typeof fetch;

  try {
    await sendOpenCodeSessionPrompt('http://127.0.0.1:4096', 'session-123', 'ship it');
    assert.deepEqual(sentRequest, {
      url: 'http://127.0.0.1:4096/session/session-123/message',
      method: 'POST',
      body: JSON.stringify({ parts: [{ type: 'text', text: 'ship it' }] }),
    });

    globalThis.fetch = (async () => {
      return {
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        async json() {
          return {};
        },
      } as Response;
    }) as typeof fetch;

    await assert.rejects(
      sendOpenCodeSessionPrompt('http://127.0.0.1:4096', 'session-123', 'ship it'),
      /OpenCode request failed: 500 Internal Server Error/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log('openCodeSession test passed');
}

void main();
