import type {
  OpenCodeEvent,
  Agent,
  OpenCodeSession,
  OpenCodePart,
  OpenCodeMessage,
  ActivityLogEntry,
} from '../types';
import { useAgentStore, useActivityStore } from '../stores';
import { defaultLayout } from '../data/defaultLayout';
import { getAvailableSeats } from '../data/defaultLayout';

let seatIndex = 0;

/**
 * Maps an incoming OpenCode SSE event to the appropriate Zustand store actions.
 *
 * Event mapping:
 * - session.created  → addAgent (new agent appears in the office)
 * - session.deleted  → removeAgent (agent leaves)
 * - part.created / part.updated with tool info → updateAgent state
 * - message.created  → activity log entry
 */
export function mapEventToStore(event: OpenCodeEvent): void {
  switch (event.type) {
    case 'session.created':
      handleSessionCreated(event.data as OpenCodeSession);
      break;

    case 'session.deleted':
      handleSessionDeleted(event.data as { id: string });
      break;

    case 'part.created':
    case 'part.updated':
      handlePartUpdate(event.data as OpenCodePart);
      break;

    case 'message.created':
      handleMessageCreated(event.data as OpenCodeMessage);
      break;

    default:
      // session.updated, message.updated, message.deleted, part.deleted
      // handled as no-ops for now
      break;
  }
}

// ── Handlers ───────────────────────────────────────────────────

function handleSessionCreated(session: OpenCodeSession): void {
  const store = useAgentStore.getState();

  // Don't add duplicates
  if (store.getAgent(session.id)) return;

  // Assign the agent to an available seat
  const seats = getAvailableSeats(defaultLayout);
  const seat = seats[seatIndex % seats.length];
  seatIndex++;

  const agent: Agent = {
    id: session.id,
    name: session.title || `Agent ${session.id.slice(0, 6)}`,
    source: 'opencode',
    state: 'idle',
    parentId: null,
    currentTask: null,
    toolInUse: null,
    tokenUsage: {
      inputTokens: 0,
      outputTokens: 0,
      contextWindow: 0,
      contextUsed: 0,
    },
    costCents: 0,
    position: seat
      ? { col: seat.position.col, row: seat.position.row }
      : { col: 3, row: 5 },
    targetPosition: null,
    characterSpriteId: `char-${seatIndex % 6}`,
    createdAt: session.createdAt || Date.now(),
    lastActivityAt: Date.now(),
  };

  store.addAgent(agent);
}

function handleSessionDeleted(data: { id: string }): void {
  useAgentStore.getState().removeAgent(data.id);
}

function handlePartUpdate(part: OpenCodePart): void {
  const store = useAgentStore.getState();

  // Find the agent for this session
  const agentId = part.sessionId;
  const agent = store.getAgent(agentId);
  if (!agent) return;

  if (part.type === 'tool-invocation') {
    // Agent is using a tool
    store.updateAgent(agentId, {
      state: part.state === 'running' ? 'typing' : (part.state === 'completed' ? 'idle' : agent.state),
      toolInUse: part.state === 'running' ? (part.toolName ?? null) : null,
      lastActivityAt: Date.now(),
    });

    // Log the tool call as an activity
    if (part.state === 'running' && part.toolName) {
      const entry: ActivityLogEntry = {
        id: part.id,
        agentId,
        timestamp: Date.now(),
        type: 'tool_call',
        toolName: part.toolName,
        description: `Using ${part.toolName}`,
      };
      useActivityStore.getState().addEntry(entry);
    }
  } else if (part.type === 'text') {
    // Agent is generating text — show as typing
    store.updateAgent(agentId, {
      state: 'typing',
      lastActivityAt: Date.now(),
    });
  } else if (part.type === 'tool-result') {
    // Tool completed — back to idle
    store.updateAgent(agentId, {
      state: 'idle',
      toolInUse: null,
      lastActivityAt: Date.now(),
    });
  }
}

function handleMessageCreated(message: OpenCodeMessage): void {
  const entry: ActivityLogEntry = {
    id: message.id,
    agentId: message.sessionId,
    timestamp: message.createdAt || Date.now(),
    type: 'message',
    description:
      message.role === 'user'
        ? `User: ${truncate(message.content, 80)}`
        : `Assistant: ${truncate(message.content, 80)}`,
  };

  useActivityStore.getState().addEntry(entry);

  // If the assistant is responding, mark agent as typing
  if (message.role === 'assistant') {
    const store = useAgentStore.getState();
    if (store.getAgent(message.sessionId)) {
      store.updateAgent(message.sessionId, {
        state: 'typing',
        lastActivityAt: Date.now(),
      });
    }
  }
}

// ── Utility ────────────────────────────────────────────────────

function truncate(str: string, maxLen: number): string {
  if (!str) return '';
  return str.length > maxLen ? str.slice(0, maxLen) + '...' : str;
}
