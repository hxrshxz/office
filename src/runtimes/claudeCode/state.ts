import type { AgentState, ClaudeCodeTranscriptState } from '../../types.js';

export function createClaudeCodeTranscriptState(): ClaudeCodeTranscriptState {
  return {
    fileOffset: 0,
    lineBuffer: '',
    hadToolsInTurn: false,
    lastDataAt: 0,
    linesProcessed: 0,
    seenUnknownRecordTypes: new Set(),
  };
}

export function getClaudeCodeTranscriptState(agent: AgentState): ClaudeCodeTranscriptState {
  if (!agent.claudeCode) {
    agent.claudeCode = createClaudeCodeTranscriptState();
  }
  return agent.claudeCode;
}

export function peekClaudeCodeTranscriptState(agent: AgentState): ClaudeCodeTranscriptState {
  return agent.claudeCode ?? createClaudeCodeTranscriptState();
}
