import assert from 'node:assert/strict';

import { OpenCodeActivitySource as OpenCodeActivitySourceFromShim } from './openCodeActivitySource.js';
import { isOfficeEventMessage } from './runtimes/normalized/officeEvents.js';
import type { OpenCodeOfficeEvent } from './runtimes/opencode/openCodeActivitySource.js';
import { OpenCodeActivitySource } from './runtimes/opencode/openCodeActivitySource.js';
import type { OpenCodeActivityTransport } from './runtimes/opencode/openCodeActivityTransport.js';

type TransportSubscriptionStub = {
  emit(event: unknown): void;
  fail(error?: Error): void;
  complete(): void;
  disposeCount: number;
};

function createTransportStub(available = true): {
  transport: OpenCodeActivityTransport;
  subscription: TransportSubscriptionStub;
  subscribeCalls: Array<{ serverUrl: string; sessionId: string }>;
  setAvailable(value: boolean): void;
} {
  const availability = { current: available };
  let onEvent: ((event: unknown) => void) | undefined;
  let onError: ((error?: Error) => void) | undefined;
  let onComplete: (() => void) | undefined;
  const subscribeCalls: Array<{ serverUrl: string; sessionId: string }> = [];
  const subscription: TransportSubscriptionStub = {
    emit(event: unknown): void {
      onEvent?.(event);
    },
    fail(error?: Error): void {
      onError?.(error);
    },
    complete(): void {
      onComplete?.();
    },
    disposeCount: 0,
  };

  return {
    transport: {
      async subscribe(
        serverUrl: string,
        sessionId: string,
        _projectDir: string,
        handleEvent: (event: unknown) => void,
        handleError?: (error?: Error) => void,
        handleComplete?: () => void,
      ) {
        subscribeCalls.push({ serverUrl, sessionId });
        if (!availability.current) {
          return null;
        }
        onEvent = handleEvent;
        onError = handleError;
        onComplete = handleComplete;
        return {
          dispose() {
            subscription.disposeCount += 1;
            onEvent = undefined;
            onError = undefined;
            onComplete = undefined;
          },
        };
      },
    } as unknown as OpenCodeActivityTransport,
    subscription,
    subscribeCalls,
    setAvailable(value: boolean): void {
      availability.current = value;
    },
  };
}

async function run(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

async function main(): Promise<void> {
  assert.equal(typeof OpenCodeActivitySource, 'function');
  assert.equal(OpenCodeActivitySourceFromShim, OpenCodeActivitySource);
  assert.equal(
    isOfficeEventMessage({
      type: 'agentToolStart',
      id: 7,
      toolId: 'call-read-1',
      status: 'pending',
    }),
    true,
  );
  assert.deepEqual(
    {
      type: 'agentToolStart',
      id: 7,
      toolId: 'call-read-1',
      status: 'pending',
      toolName: 'read',
    },
    {
      type: 'agentToolStart',
      id: 7,
      toolId: 'call-read-1',
      status: 'pending',
      toolName: 'read',
    },
  );

  await run('normalizes tool lifecycle events from message.part.updated payloads', async () => {
    const emitted: OpenCodeOfficeEvent[] = [];
    const { transport, subscription } = createTransportStub();
    const source = new OpenCodeActivitySource({
      agentId: 7,
      sessionId: 'session-123',
      serverUrl: 'http://127.0.0.1:4096',
      projectDir: '/tmp/project',
      transport,
      onEvent(event: OpenCodeOfficeEvent) {
        emitted.push(event);
      },
    });

    assert.equal(await source.connect(), true);

    subscription.emit({
      type: 'message.part.updated',
      properties: {
        sessionID: 'session-123',
        part: {
          id: 'part-call-read-1',
          sessionID: 'session-123',
          messageID: 'msg-call-read-1',
          type: 'tool',
          callID: 'call-read-1',
          tool: 'read',
          state: {
            status: 'pending',
            input: { filePath: '/tmp/example.txt' },
            raw: '{"filePath":"/tmp/example.txt"}',
          },
        },
      },
    });
    subscription.emit({
      type: 'message.part.updated',
      properties: {
        sessionID: 'session-123',
        part: {
          id: 'part-call-read-1',
          sessionID: 'session-123',
          messageID: 'msg-call-read-1',
          type: 'tool',
          callID: 'call-read-1',
          tool: 'read',
          state: {
            status: 'running',
            input: { filePath: '/tmp/example.txt' },
            time: { start: Date.now() },
          },
        },
      },
    });
    subscription.emit({
      type: 'message.part.updated',
      properties: {
        sessionID: 'session-123',
        part: {
          id: 'part-call-read-1',
          sessionID: 'session-123',
          messageID: 'msg-call-read-1',
          type: 'tool',
          callID: 'call-read-1',
          tool: 'read',
          state: {
            status: 'completed',
            input: { filePath: '/tmp/example.txt' },
            time: { start: Date.now(), end: Date.now() },
          },
        },
      },
    });
    subscription.emit({
      type: 'message.part.updated',
      properties: {
        sessionID: 'session-123',
        part: {
          id: 'part-call-bash-1',
          sessionID: 'session-123',
          messageID: 'msg-call-bash-1',
          type: 'tool',
          callID: 'call-bash-1',
          tool: 'bash',
          state: {
            status: 'error',
            input: { command: 'ls', description: 'list files' },
            error: 'command failed',
          },
        },
      },
    });

    assert.deepEqual(emitted, [
      {
        type: 'agentToolStart',
        id: 7,
        toolId: 'call-read-1',
        status: 'pending',
        toolName: 'read',
      },
      {
        type: 'agentToolStart',
        id: 7,
        toolId: 'call-read-1',
        status: 'running',
        toolName: 'read',
      },
      {
        type: 'agentToolDone',
        id: 7,
        toolId: 'call-read-1',
        toolName: 'read',
      },
      {
        type: 'agentToolDone',
        id: 7,
        toolId: 'call-bash-1',
        toolName: 'bash',
        taskLabel: 'list files',
      },
    ]);

    source.dispose();
  });

  await run('normalizes camelCase OpenCode tool events from live payloads', async () => {
    const emitted: OpenCodeOfficeEvent[] = [];
    const { transport, subscription } = createTransportStub();
    const source = new OpenCodeActivitySource({
      agentId: 7,
      sessionId: 'session-123',
      serverUrl: 'http://127.0.0.1:4096',
      projectDir: '/tmp/project',
      transport,
      onEvent(event: OpenCodeOfficeEvent) {
        emitted.push(event);
      },
    });

    assert.equal(await source.connect(), true);

    subscription.emit({
      type: 'message.part.updated',
      properties: {
        sessionId: 'session-123',
        part: {
          type: 'tool',
          callId: 'call-read-1',
          tool: 'read',
          state: {
            status: 'pending',
            input: { filePath: '/tmp/example.txt' },
          },
        },
      },
    });

    assert.deepEqual(emitted, [
      {
        type: 'agentToolStart',
        id: 7,
        toolId: 'call-read-1',
        status: 'pending',
        toolName: 'read',
      },
    ]);

    source.dispose();
  });

  await run(
    'session.idle clears stale waiting and error status by restoring active state',
    async () => {
      const emitted: OpenCodeOfficeEvent[] = [];
      const { transport, subscription } = createTransportStub();
      const source = new OpenCodeActivitySource({
        agentId: 7,
        sessionId: 'session-123',
        serverUrl: 'http://127.0.0.1:4096',
        projectDir: '/tmp/project',
        transport,
        onEvent(event: OpenCodeOfficeEvent) {
          emitted.push(event);
        },
      });

      assert.equal(await source.connect(), true);

      subscription.emit({ type: 'session.waiting' });
      subscription.emit({ type: 'session.idle' });
      subscription.emit({ type: 'session.error', detail: 'transport failed' });
      subscription.emit({ type: 'session.idle' });

      assert.deepEqual(emitted, [
        { type: 'agentStatus', id: 7, status: 'waiting' },
        { type: 'agentIdle', id: 7 },
        { type: 'agentStatus', id: 7, status: 'error', detail: 'transport failed' },
        { type: 'agentIdle', id: 7 },
      ]);

      source.dispose();
    },
  );

  await run(
    'maps explicit OpenCode permission signals without inferring permission from inactivity',
    async () => {
      const emitted: OpenCodeOfficeEvent[] = [];
      const { transport, subscription } = createTransportStub();
      const source = new OpenCodeActivitySource({
        agentId: 8,
        sessionId: 'session-permission',
        serverUrl: 'http://127.0.0.1:4096',
        projectDir: '/tmp/project',
        transport,
        onEvent(event: OpenCodeOfficeEvent) {
          emitted.push(event);
        },
      });

      assert.equal(await source.connect(), true);

      subscription.emit({
        type: 'message.part.updated',
        properties: {
          sessionID: 'session-permission',
          part: {
            id: 'part-call-bash-approve',
            sessionID: 'session-permission',
            messageID: 'msg-call-bash-approve',
            type: 'tool',
            callID: 'call-bash-approve',
            tool: 'bash',
            state: {
              status: 'pending',
            },
          },
        },
      });
      subscription.emit({
        type: 'session.waiting',
        properties: {
          sessionID: 'session-permission',
          reason: 'permission',
        },
      });
      subscription.emit({
        type: 'session.active',
        properties: {
          sessionID: 'session-permission',
        },
      });
      subscription.emit({
        type: 'message.part.updated',
        properties: {
          sessionID: 'session-permission',
          part: {
            id: 'part-call-bash-approve',
            sessionID: 'session-permission',
            messageID: 'msg-call-bash-approve',
            type: 'tool',
            callID: 'call-bash-approve',
            tool: 'bash',
            state: {
              status: 'running',
            },
          },
        },
      });
      subscription.emit({
        type: 'session.waiting',
        properties: {
          sessionID: 'session-permission',
        },
      });

      assert.deepEqual(emitted, [
        {
          type: 'agentToolStart',
          id: 8,
          toolId: 'call-bash-approve',
          status: 'pending',
          toolName: 'bash',
        },
        { type: 'agentToolPermission', id: 8 },
        { type: 'agentToolPermissionClear', id: 8 },
        { type: 'agentStatus', id: 8, status: 'active' },
        {
          type: 'agentToolStart',
          id: 8,
          toolId: 'call-bash-approve',
          status: 'running',
          toolName: 'bash',
        },
        { type: 'agentStatus', id: 8, status: 'waiting' },
      ]);

      source.dispose();
    },
  );

  await run(
    'maps explicit child-session permission waits into subagent permission events',
    async () => {
      const emitted: Array<Record<string, unknown>> = [];
      const { transport, subscription } = createTransportStub();
      const source = new OpenCodeActivitySource({
        agentId: 13,
        sessionId: 'session-parent',
        serverUrl: 'http://127.0.0.1:4096',
        projectDir: '/tmp/project',
        transport,
        onEvent(event: OpenCodeOfficeEvent) {
          emitted.push(event as unknown as Record<string, unknown>);
        },
      });

      assert.equal(await source.connect(), true);

      subscription.emit({
        type: 'message.part.updated',
        properties: {
          sessionID: 'session-parent',
          part: {
            id: 'part-call-task-2',
            sessionID: 'session-parent',
            messageID: 'msg-call-task-2',
            type: 'tool',
            callID: 'call-task-2',
            tool: 'task',
            state: {
              status: 'running',
              input: { description: 'Review failing child permission flow' },
              metadata: {
                sessionId: 'session-child-2',
              },
            },
          },
        },
      });
      subscription.emit({
        type: 'session.created',
        properties: {
          sessionID: 'session-child-2',
          info: {
            id: 'session-child-2',
            parentID: 'session-parent',
          },
        },
      });
      subscription.emit({
        type: 'session.waiting',
        properties: {
          sessionID: 'session-child-2',
          reason: 'permission',
        },
      });

      assert.deepEqual(emitted, [
        {
          type: 'agentToolStart',
          id: 13,
          toolId: 'call-task-2',
          status: 'running',
          toolName: 'task',
          taskLabel: 'Review failing child permission flow',
        },
        { type: 'agentToolPermission', id: 13 },
        {
          type: 'subagentToolPermission',
          id: 13,
          parentToolId: 'call-task-2',
        },
      ]);

      source.dispose();
    },
  );

  await run(
    'clears child-session permission waits when the child session becomes active again',
    async () => {
      const emitted: Array<Record<string, unknown>> = [];
      const { transport, subscription } = createTransportStub();
      const source = new OpenCodeActivitySource({
        agentId: 14,
        sessionId: 'session-parent-clear',
        serverUrl: 'http://127.0.0.1:4096',
        projectDir: '/tmp/project',
        transport,
        onEvent(event: OpenCodeOfficeEvent) {
          emitted.push(event as unknown as Record<string, unknown>);
        },
      });

      assert.equal(await source.connect(), true);

      subscription.emit({
        type: 'message.part.updated',
        properties: {
          sessionID: 'session-parent-clear',
          part: {
            id: 'part-call-task-clear',
            sessionID: 'session-parent-clear',
            messageID: 'msg-call-task-clear',
            type: 'tool',
            callID: 'call-task-clear',
            tool: 'task',
            state: {
              status: 'running',
              input: { description: 'Clear permission bubble after approval' },
              metadata: {
                sessionId: 'session-child-clear',
              },
            },
          },
        },
      });
      subscription.emit({
        type: 'session.created',
        properties: {
          sessionID: 'session-child-clear',
          info: {
            id: 'session-child-clear',
            parentID: 'session-parent-clear',
          },
        },
      });
      subscription.emit({
        type: 'session.waiting',
        properties: {
          sessionID: 'session-child-clear',
          reason: 'permission',
        },
      });
      subscription.emit({
        type: 'session.active',
        properties: {
          sessionID: 'session-child-clear',
        },
      });

      assert.deepEqual(emitted, [
        {
          type: 'agentToolStart',
          id: 14,
          toolId: 'call-task-clear',
          status: 'running',
          toolName: 'task',
          taskLabel: 'Clear permission bubble after approval',
        },
        { type: 'agentToolPermission', id: 14 },
        {
          type: 'subagentToolPermission',
          id: 14,
          parentToolId: 'call-task-clear',
        },
        { type: 'agentToolPermissionClear', id: 14 },
      ]);

      source.dispose();
    },
  );

  await run(
    'maps child session identity into subagent tool lifecycle and clear events',
    async () => {
      const emitted: OpenCodeOfficeEvent[] = [];
      const { transport, subscription } = createTransportStub();
      const source = new OpenCodeActivitySource({
        agentId: 11,
        sessionId: 'session-parent',
        serverUrl: 'http://127.0.0.1:4096',
        projectDir: '/tmp/project',
        transport,
        onEvent(event: OpenCodeOfficeEvent) {
          emitted.push(event);
        },
      });

      assert.equal(await source.connect(), true);

      subscription.emit({
        type: 'message.part.updated',
        properties: {
          sessionID: 'session-parent',
          part: {
            id: 'part-call-task-1',
            sessionID: 'session-parent',
            messageID: 'msg-call-task-1',
            type: 'tool',
            callID: 'call-task-1',
            tool: 'task',
            state: {
              status: 'running',
              input: { description: 'Inspect auth flow' },
              metadata: {
                sessionId: 'session-child-1',
              },
              time: { start: Date.now() },
            },
          },
        },
      });
      subscription.emit({
        type: 'session.created',
        properties: {
          sessionID: 'session-child-1',
          info: {
            id: 'session-child-1',
            parentID: 'session-parent',
          },
        },
      });
      subscription.emit({
        type: 'message.part.updated',
        properties: {
          sessionID: 'session-child-1',
          part: {
            id: 'part-child-read-1',
            sessionID: 'session-child-1',
            messageID: 'msg-child-read-1',
            type: 'tool',
            callID: 'call-child-read-1',
            tool: 'read',
            state: {
              status: 'pending',
              input: { filePath: '/tmp/child.txt' },
              raw: '{"filePath":"/tmp/child.txt"}',
            },
          },
        },
      });
      subscription.emit({
        type: 'message.part.updated',
        properties: {
          sessionID: 'session-child-1',
          part: {
            id: 'part-child-read-1',
            sessionID: 'session-child-1',
            messageID: 'msg-child-read-1',
            type: 'tool',
            callID: 'call-child-read-1',
            tool: 'read',
            state: {
              status: 'completed',
              input: { filePath: '/tmp/child.txt' },
              time: { start: Date.now(), end: Date.now() },
            },
          },
        },
      });
      subscription.emit({
        type: 'session.idle',
        properties: {
          sessionID: 'session-child-1',
        },
      });

      assert.deepEqual(emitted, [
        {
          type: 'agentToolStart',
          id: 11,
          toolId: 'call-task-1',
          status: 'running',
          toolName: 'task',
          taskLabel: 'Inspect auth flow',
        },
        {
          type: 'subagentToolStart',
          id: 11,
          parentToolId: 'call-task-1',
          toolId: 'call-child-read-1',
          status: 'pending',
          toolName: 'read',
          taskLabel: 'Inspect auth flow',
        },
        {
          type: 'subagentToolDone',
          id: 11,
          parentToolId: 'call-task-1',
          toolId: 'call-child-read-1',
          toolName: 'read',
          taskLabel: 'Inspect auth flow',
        },
        {
          type: 'subagentClear',
          id: 11,
          parentToolId: 'call-task-1',
          taskLabel: 'Inspect auth flow',
        },
      ]);

      source.dispose();
    },
  );

  await run('connects to transport and emits coarse normalized office events', async () => {
    const emitted: OpenCodeOfficeEvent[] = [];
    const { transport, subscription, subscribeCalls } = createTransportStub();
    const source = new OpenCodeActivitySource({
      agentId: 7,
      sessionId: 'session-123',
      serverUrl: 'http://127.0.0.1:4096',
      projectDir: '/tmp/project',
      transport,
      onEvent(event: OpenCodeOfficeEvent) {
        emitted.push(event);
      },
    });

    assert.equal(await source.connect(), true);
    assert.deepEqual(subscribeCalls, [
      { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-123' },
    ]);

    subscription.emit({ type: 'session.active' });
    subscription.emit({ type: 'session.idle' });
    subscription.emit({ type: 'session.error', detail: 'transport failed' });
    subscription.emit({ type: 'session.waiting' });
    subscription.emit({ type: 'session.unknown' });

    assert.deepEqual(emitted, [
      { type: 'agentStatus', id: 7, status: 'active' },
      { type: 'agentIdle', id: 7 },
      { type: 'agentStatus', id: 7, status: 'error', detail: 'transport failed' },
      { type: 'agentStatus', id: 7, status: 'waiting' },
    ]);

    source.dispose();
    assert.equal(subscription.disposeCount, 1);
  });

  await run(
    'retries initial attach misses and degrades to local error when transport stays unavailable',
    async () => {
      const emitted: OpenCodeOfficeEvent[] = [];
      const { transport, subscribeCalls } = createTransportStub(false);
      const source = new OpenCodeActivitySource({
        agentId: 9,
        sessionId: 'session-456',
        serverUrl: 'http://127.0.0.1:4096',
        projectDir: '/tmp/project',
        transport,
        onEvent(event: OpenCodeOfficeEvent) {
          emitted.push(event);
        },
      });

      assert.equal(await source.connect(), false);
      for (let i = 0; i < 10 && subscribeCalls.length < 3; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      for (let i = 0; i < 5 && emitted.length < 2; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      assert.deepEqual(subscribeCalls, [
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-456' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-456' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-456' },
      ]);
      assert.deepEqual(emitted, [
        { type: 'agentToolsClear', id: 9 },
        {
          type: 'agentStatus',
          id: 9,
          status: 'error',
          detail: 'OpenCode activity stream disconnected',
        },
      ]);

      source.dispose();
    },
  );

  await run('does not exhaust attach retries in the same tick during startup lag', async () => {
    const emitted: OpenCodeOfficeEvent[] = [];
    let attempts = 0;
    const subscribeCalls: Array<{ serverUrl: string; sessionId: string }> = [];
    const transport: OpenCodeActivityTransport = {
      async subscribe(serverUrl, sessionId, _projectDir, _handleEvent) {
        attempts += 1;
        subscribeCalls.push({ serverUrl, sessionId });
        if (attempts < 3) {
          return null;
        }
        return {
          dispose() {},
        };
      },
    };
    const source = new OpenCodeActivitySource({
      agentId: 10,
      sessionId: 'session-startup-lag',
      serverUrl: 'http://127.0.0.1:4096',
      projectDir: '/tmp/project',
      transport,
      onEvent(event: OpenCodeOfficeEvent) {
        emitted.push(event);
      },
    });

    assert.equal(await source.connect(), false);
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(attempts, 1);
    assert.deepEqual(subscribeCalls, [
      { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-startup-lag' },
    ]);
    assert.deepEqual(emitted, []);

    source.dispose();
  });

  await run(
    'reconnects after stream completion and degrades to local error after reconnect failure',
    async () => {
      const emitted: OpenCodeOfficeEvent[] = [];
      const { transport, subscription, subscribeCalls, setAvailable } = createTransportStub();
      const source = new OpenCodeActivitySource({
        agentId: 12,
        sessionId: 'session-789',
        serverUrl: 'http://127.0.0.1:4096',
        projectDir: '/tmp/project',
        transport,
        onEvent(event: OpenCodeOfficeEvent) {
          emitted.push(event);
        },
      });

      assert.equal(await source.connect(), true);

      subscription.complete();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.deepEqual(subscribeCalls, [
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-789' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-789' },
      ]);

      setAvailable(false);
      subscription.fail(new Error('connection dropped'));
      for (let i = 0; i < 10 && subscribeCalls.length < 5; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      assert.deepEqual(subscribeCalls, [
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-789' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-789' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-789' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-789' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-789' },
      ]);
      assert.deepEqual(emitted, [
        { type: 'agentToolsClear', id: 12 },
        { type: 'agentStatus', id: 12, status: 'error', detail: 'connection dropped' },
      ]);

      source.dispose();
    },
  );

  await run('reattaches after clean turn-bounded completion following idle or error', async () => {
    const emitted: OpenCodeOfficeEvent[] = [];
    const { transport, subscription, subscribeCalls } = createTransportStub();
    const source = new OpenCodeActivitySource({
      agentId: 15,
      sessionId: 'session-999',
      serverUrl: 'http://127.0.0.1:4096',
      projectDir: '/tmp/project',
      transport,
      onEvent(event: OpenCodeOfficeEvent) {
        emitted.push(event);
      },
    });

    assert.equal(await source.connect(), true);

    subscription.emit({ type: 'session.idle' });
    subscription.complete();
    for (let i = 0; i < 5 && subscribeCalls.length < 2; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    subscription.emit({ type: 'session.error', detail: 'turn failed' });
    subscription.complete();
    for (let i = 0; i < 5 && subscribeCalls.length < 3; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    subscription.emit({ type: 'session.waiting' });

    assert.deepEqual(subscribeCalls, [
      { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-999' },
      { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-999' },
      { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-999' },
    ]);
    assert.deepEqual(emitted, [
      { type: 'agentIdle', id: 15 },
      { type: 'agentStatus', id: 15, status: 'error', detail: 'turn failed' },
      { type: 'agentStatus', id: 15, status: 'waiting' },
    ]);

    source.dispose();
  });

  await run(
    'does not degrade to terminal failure when event readiness is slightly delayed after clean completion',
    async () => {
      const emitted: OpenCodeOfficeEvent[] = [];
      let attempts = 0;
      let terminalFailures = 0;
      let activeSubscription: TransportSubscriptionStub | null = null;
      const subscribeCalls: Array<{ serverUrl: string; sessionId: string }> = [];
      const transport: OpenCodeActivityTransport = {
        async subscribe(
          serverUrl,
          sessionId,
          _projectDir,
          handleEvent,
          handleError,
          handleComplete,
        ) {
          attempts += 1;
          subscribeCalls.push({ serverUrl, sessionId });
          if (attempts >= 2 && attempts <= 4) {
            return null;
          }

          const subscription: TransportSubscriptionStub = {
            emit(event: unknown): void {
              handleEvent(event);
            },
            fail(error?: Error): void {
              handleError?.(error);
            },
            complete(): void {
              handleComplete?.();
            },
            disposeCount: 0,
          };
          activeSubscription = subscription;
          return {
            dispose() {
              subscription.disposeCount += 1;
            },
          };
        },
      };
      const source = new OpenCodeActivitySource({
        agentId: 16,
        sessionId: 'session-slight-delay',
        serverUrl: 'http://127.0.0.1:4096',
        projectDir: '/tmp/project',
        transport,
        onEvent(event: OpenCodeOfficeEvent) {
          emitted.push(event);
        },
        onTerminalFailure() {
          terminalFailures += 1;
        },
      });

      assert.equal(await source.connect(), true);
      const initialSubscription = activeSubscription as TransportSubscriptionStub | null;
      assert.ok(initialSubscription, 'expected initial subscription to exist');
      initialSubscription.complete();

      for (let i = 0; i < 10 && attempts < 5; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      assert.equal(attempts, 5);
      assert.equal(terminalFailures, 0);
      assert.deepEqual(emitted, []);
      assert.deepEqual(subscribeCalls, [
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-slight-delay' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-slight-delay' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-slight-delay' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-slight-delay' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-slight-delay' },
      ]);

      source.dispose();
    },
  );

  await run(
    'does not let a same-attempt completion overwrite stream failure retry policy',
    async () => {
      const emitted: OpenCodeOfficeEvent[] = [];
      let attempts = 0;
      let terminalFailures = 0;
      let failActiveSubscription: (() => void) | undefined;
      const subscribeCalls: Array<{ serverUrl: string; sessionId: string }> = [];
      const transport: OpenCodeActivityTransport = {
        async subscribe(
          serverUrl,
          sessionId,
          _projectDir,
          _handleEvent,
          handleError,
          handleComplete,
        ) {
          attempts += 1;
          subscribeCalls.push({ serverUrl, sessionId });

          if (attempts === 1) {
            failActiveSubscription = () => {
              handleError?.(new Error('stream dropped'));
              handleComplete?.();
            };
            return {
              dispose() {},
            };
          }

          return null;
        },
      };
      const source = new OpenCodeActivitySource({
        agentId: 18,
        sessionId: 'session-dual-disconnect',
        serverUrl: 'http://127.0.0.1:4096',
        projectDir: '/tmp/project',
        transport,
        onEvent(event: OpenCodeOfficeEvent) {
          emitted.push(event);
        },
        onTerminalFailure() {
          terminalFailures += 1;
        },
      });

      assert.equal(await source.connect(), true);
      failActiveSubscription?.();

      for (let i = 0; i < 10 && attempts < 4; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      assert.equal(attempts, 4);
      assert.equal(terminalFailures, 1);
      assert.deepEqual(subscribeCalls, [
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-dual-disconnect' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-dual-disconnect' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-dual-disconnect' },
        { serverUrl: 'http://127.0.0.1:4096', sessionId: 'session-dual-disconnect' },
      ]);
      assert.deepEqual(emitted, [
        { type: 'agentToolsClear', id: 18 },
        { type: 'agentStatus', id: 18, status: 'error', detail: 'stream dropped' },
      ]);

      source.dispose();
    },
  );

  await run('normalizes session.status busy/idle/retry events', async () => {
    const emitted: OpenCodeOfficeEvent[] = [];
    const { transport, subscription } = createTransportStub();
    const source = new OpenCodeActivitySource({
      agentId: 7,
      sessionId: 'session-123',
      serverUrl: 'http://127.0.0.1:4096',
      projectDir: '/tmp/project',
      transport,
      onEvent(event: OpenCodeOfficeEvent) {
        emitted.push(event);
      },
    });

    assert.equal(await source.connect(), true);

    subscription.emit({
      type: 'session.status',
      properties: {
        sessionID: 'session-123',
        status: { type: 'busy' },
      },
    });

    subscription.emit({
      type: 'session.status',
      properties: {
        sessionID: 'session-123',
        status: { type: 'idle' },
      },
    });

    subscription.emit({
      type: 'session.status',
      properties: {
        sessionID: 'session-123',
        status: { type: 'retry', attempt: 1, message: 'retrying', next: 5000 },
      },
    });

    assert.deepEqual(emitted, [
      { type: 'agentStatus', id: 7, status: 'active' },
      { type: 'agentIdle', id: 7 },
      { type: 'agentStatus', id: 7, status: 'waiting' },
    ]);

    source.dispose();
  });

  await run('session.status idle clears child session mapping', async () => {
    const emitted: OpenCodeOfficeEvent[] = [];
    const { transport, subscription } = createTransportStub();
    const source = new OpenCodeActivitySource({
      agentId: 7,
      sessionId: 'session-parent',
      serverUrl: 'http://127.0.0.1:4096',
      projectDir: '/tmp/project',
      transport,
      onEvent(event: OpenCodeOfficeEvent) {
        emitted.push(event);
      },
    });

    assert.equal(await source.connect(), true);

    subscription.emit({
      type: 'message.part.updated',
      properties: {
        sessionID: 'session-parent',
        part: {
          type: 'tool',
          callID: 'call-task-1',
          tool: 'task',
          state: {
            status: 'pending',
            input: { description: 'Subtask: explore code' },
            metadata: { sessionId: 'session-child-1' },
          },
        },
      },
    });

    emitted.length = 0;

    subscription.emit({
      type: 'session.status',
      properties: {
        sessionID: 'session-child-1',
        status: { type: 'idle' },
      },
    });

    assert.deepEqual(emitted, [
      {
        type: 'subagentClear',
        id: 7,
        parentToolId: 'call-task-1',
        taskLabel: 'Subtask: explore code',
      },
    ]);

    source.dispose();
  });

  console.log('openCodeActivitySource test passed');
}

main().catch((error: unknown) => {
  throw error;
});
