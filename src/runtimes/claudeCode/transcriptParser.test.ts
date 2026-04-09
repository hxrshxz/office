import assert from 'node:assert/strict';

import { getRuntimeAdapterById } from '../../runtimeAdapter.js';
import {
  formatToolStatus as formatToolStatusFromShim,
  PERMISSION_EXEMPT_TOOLS as permissionExemptToolsFromShim,
  processTranscriptLine as processTranscriptLineFromShim,
} from '../../transcriptParser.js';
import type { AgentState } from '../../types.js';
import { formatToolStatus } from '../normalized/officeEvents.js';
import { PERMISSION_EXEMPT_TOOLS, processTranscriptLine } from './transcriptParser.js';

type Message = { type: string; [key: string]: unknown };

function createAgent(id: number): AgentState {
  return {
    id,
    runtimeId: 'claude-code',
    terminalRef: undefined,
    isExternal: false,
    projectDir: '/tmp/project',
    transcriptFile: '/tmp/project/session.jsonl',
    claudeCode: {
      fileOffset: 0,
      lineBuffer: '',
      hadToolsInTurn: false,
      lastDataAt: 0,
      linesProcessed: 0,
      seenUnknownRecordTypes: new Set(),
    },
    activeToolIds: new Set(),
    activeToolStatuses: new Map(),
    activeToolNames: new Map(),
    activeSubagentToolIds: new Map(),
    activeSubagentToolNames: new Map(),
    activeSubagentTaskLabels: new Map(),
    backgroundAgentToolIds: new Set(),
    status: 'active',
    statusDetail: undefined,
    isWaiting: false,
    permissionSent: false,
    folderName: undefined,
  };
}

async function main(): Promise<void> {
  assert.equal(permissionExemptToolsFromShim, PERMISSION_EXEMPT_TOOLS);
  assert.equal(formatToolStatusFromShim, formatToolStatus);
  assert.equal(processTranscriptLineFromShim, processTranscriptLine);
  assert.equal(formatToolStatus('Read', { file_path: '/tmp/example.txt' }), 'Reading example.txt');
  assert.equal(
    formatToolStatus('Task', { description: 'Investigate failure' }),
    'Subtask: Investigate failure',
  );

  const agents = new Map<number, AgentState>([[1, createAgent(1)]]);
  const waitingTimers = new Map<number, ReturnType<typeof setTimeout>>();
  const permissionTimers = new Map<number, ReturnType<typeof setTimeout>>();
  const messages: Message[] = [];
  const webview = {
    postMessage(message: Message) {
      messages.push(message);
      return Promise.resolve(true);
    },
  };

  processTranscriptLine(
    1,
    JSON.stringify({
      type: 'assistant',
      content: [
        { type: 'tool_use', id: 'tool-1', name: 'Read', input: { file_path: '/tmp/a.txt' } },
      ],
    }),
    agents,
    waitingTimers,
    permissionTimers,
    webview as never,
  );

  assert.deepEqual(messages[0], {
    type: 'agentStatus',
    id: 1,
    status: 'active',
  });
  assert.deepEqual(messages[1], {
    type: 'agentToolStart',
    id: 1,
    toolId: 'tool-1',
    status: 'Reading a.txt',
  });
  assert.equal(getRuntimeAdapterById('claude-code').supportsWatchAllSessions, true);
}

void main();
