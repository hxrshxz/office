// ── Demo Engine: Simulated Agent Activity ──────────────────

import { useAgentStore, useActivityStore } from '../stores';
import type { Agent, AgentState, ActivityLogEntry } from '../types';
import {
  DEMO_TASKS,
  DEMO_TOOLS,
  DEMO_AGENT_NAMES,
  DEMO_SUBAGENT_NAMES,
  DEMO_LOG_DESCRIPTIONS,
  pickRandom,
  demoId,
  randInt,
} from './demoTasks';

// ── State ──────────────────────────────────────────────────

let timers: ReturnType<typeof setTimeout>[] = [];
let intervals: ReturnType<typeof setInterval>[] = [];
let running = false;
let agentCounter = 0;

// ── Helpers ────────────────────────────────────────────────

function getAgentStore() {
  return useAgentStore.getState();
}

function getActivityStore() {
  return useActivityStore.getState();
}

function addLogEntry(
  agentId: string,
  type: ActivityLogEntry['type'],
  description: string,
  toolName?: string,
  duration?: number,
) {
  getActivityStore().addEntry({
    id: demoId(),
    agentId,
    timestamp: Date.now(),
    type,
    toolName,
    description,
    duration,
  });
}

function randomPosition() {
  return { col: randInt(2, 10), row: randInt(2, 8) };
}

function deskPosition() {
  return { col: randInt(3, 9), row: randInt(3, 7) };
}

function createAgent(
  name: string,
  parentId: string | null = null,
): Agent {
  agentCounter++;
  return {
    id: demoId(),
    name,
    source: 'simulated',
    state: 'idle',
    parentId,
    currentTask: null,
    toolInUse: null,
    tokenUsage: {
      inputTokens: 0,
      outputTokens: 0,
      contextWindow: 128000,
      contextUsed: 0,
    },
    costCents: 0,
    position: randomPosition(),
    targetPosition: null,
    characterSpriteId: `sprite-${agentCounter % 4}`,
    createdAt: Date.now(),
    lastActivityAt: Date.now(),
  };
}

// ── Agent Lifecycle ────────────────────────────────────────

function scheduleTimeout(fn: () => void, ms: number) {
  const t = setTimeout(() => {
    if (!running) return;
    fn();
  }, ms);
  timers.push(t);
  return t;
}

function updateAgent(id: string, updates: Partial<Agent>) {
  const store = getAgentStore();
  if (store.agents[id]) {
    store.updateAgent(id, { ...updates, lastActivityAt: Date.now() });
  }
}

function transitionTo(id: string, state: AgentState, extras?: Partial<Agent>) {
  updateAgent(id, { state, ...extras });
}

function incrementTokens(id: string) {
  const agent = getAgentStore().agents[id];
  if (!agent) return;

  const inputAdd = randInt(200, 1500);
  const outputAdd = randInt(50, 600);
  const newInput = agent.tokenUsage.inputTokens + inputAdd;
  const newOutput = agent.tokenUsage.outputTokens + outputAdd;
  const contextUsed = Math.min(newInput + newOutput, agent.tokenUsage.contextWindow);

  // Cost: ~$3/1M input, ~$15/1M output (Claude-like pricing)
  const costAdd = (inputAdd * 0.3 + outputAdd * 1.5) / 100000;

  updateAgent(id, {
    tokenUsage: {
      ...agent.tokenUsage,
      inputTokens: newInput,
      outputTokens: newOutput,
      contextUsed,
    },
    costCents: Math.round((agent.costCents + costAdd) * 100) / 100,
  });
}

function runAgentCycle(agentId: string, isSubagent = false) {
  if (!running) return;

  const task = pickRandom(DEMO_TASKS);
  let elapsed = 0;

  // Phase 1: idle (2s)
  transitionTo(agentId, 'idle', { currentTask: task });
  addLogEntry(agentId, 'state_change', `Assigned: ${task}`);
  elapsed += 2000;

  // Phase 2: walking to desk (2s)
  scheduleTimeout(() => {
    const desk = deskPosition();
    transitionTo(agentId, 'walking', { targetPosition: desk });
    addLogEntry(agentId, 'state_change', 'Walking to workstation');
  }, elapsed);
  elapsed += 2000;

  // Phase 3: typing (5-10s)
  const typingDuration1 = randInt(5000, 10000);
  scheduleTimeout(() => {
    const tool = pickRandom(DEMO_TOOLS);
    transitionTo(agentId, 'typing', {
      targetPosition: null,
      toolInUse: tool,
    });
    addLogEntry(agentId, 'tool_call', pickRandom(DEMO_LOG_DESCRIPTIONS.tool_call), tool, randInt(500, 3000));
    incrementTokens(agentId);
  }, elapsed);
  elapsed += typingDuration1;

  // Phase 4: reading (3-5s)
  const readingDuration = randInt(3000, 5000);
  scheduleTimeout(() => {
    transitionTo(agentId, 'reading', { toolInUse: 'Read' });
    addLogEntry(agentId, 'message', pickRandom(DEMO_LOG_DESCRIPTIONS.message));
    incrementTokens(agentId);
  }, elapsed);
  elapsed += readingDuration;

  // Phase 5: typing again (5-10s)
  const typingDuration2 = randInt(5000, 10000);
  scheduleTimeout(() => {
    const tool = pickRandom(DEMO_TOOLS);
    transitionTo(agentId, 'typing', { toolInUse: tool });
    addLogEntry(agentId, 'tool_call', pickRandom(DEMO_LOG_DESCRIPTIONS.tool_call), tool, randInt(800, 4000));
    incrementTokens(agentId);
  }, elapsed);
  elapsed += typingDuration2;

  // Phase 6: spawn a subagent (only if main agent)
  if (!isSubagent && running) {
    scheduleTimeout(() => {
      if (!running) return;
      const subName = pickRandom(DEMO_SUBAGENT_NAMES);
      const subagent = createAgent(subName, agentId);
      getAgentStore().addAgent(subagent);
      addLogEntry(agentId, 'state_change', `Spawned sub-agent: ${subName}`);
      transitionTo(agentId, 'waiting', { toolInUse: null });

      // Subagent runs its own mini-cycle
      runAgentCycle(subagent.id, true);
    }, elapsed);
    elapsed += randInt(8000, 15000);
  }

  // Phase 7: more typing
  scheduleTimeout(() => {
    const tool = pickRandom(DEMO_TOOLS);
    transitionTo(agentId, 'typing', { toolInUse: tool });
    addLogEntry(agentId, 'tool_call', pickRandom(DEMO_LOG_DESCRIPTIONS.tool_call), tool, randInt(300, 2000));
    incrementTokens(agentId);
  }, elapsed);
  elapsed += randInt(4000, 7000);

  // Phase 8: finished
  scheduleTimeout(() => {
    transitionTo(agentId, 'finished', {
      toolInUse: null,
      currentTask: null,
    });
    addLogEntry(agentId, 'state_change', 'Task completed successfully');

    // Loop: start a new cycle after a short break (only for main agents)
    if (!isSubagent && running) {
      scheduleTimeout(() => {
        if (!running) return;
        // Remove the old agent and spawn a fresh one
        getAgentStore().removeAgent(agentId);
        const newName = pickRandom(DEMO_AGENT_NAMES);
        const newAgent = createAgent(newName);
        getAgentStore().addAgent(newAgent);
        runAgentCycle(newAgent.id, false);
      }, randInt(3000, 6000));
    } else if (isSubagent) {
      // Remove subagent after finishing
      scheduleTimeout(() => {
        getAgentStore().removeAgent(agentId);
      }, 2000);
    }
  }, elapsed);
}

// ── Token ticker: simulates background cost accrual ────────

function startTokenTicker() {
  const interval = setInterval(() => {
    if (!running) return;
    const agents = Object.values(getAgentStore().agents);
    for (const agent of agents) {
      if (agent.source === 'simulated' && (agent.state === 'typing' || agent.state === 'reading')) {
        incrementTokens(agent.id);
      }
    }
  }, 3000);
  intervals.push(interval);
}

// ── Public API ─────────────────────────────────────────────

export function startDemo() {
  if (running) return;
  running = true;
  agentCounter = 0;

  // Spawn 3-4 initial agents staggered over 2 seconds
  const count = randInt(3, 4);
  for (let i = 0; i < count; i++) {
    const name = DEMO_AGENT_NAMES[i % DEMO_AGENT_NAMES.length];
    const agent = createAgent(name);

    scheduleTimeout(() => {
      if (!running) return;
      getAgentStore().addAgent(agent);
      addLogEntry(agent.id, 'state_change', `${name} has entered the office`);
      runAgentCycle(agent.id, false);
    }, i * 500);
  }

  startTokenTicker();
}

export function stopDemo() {
  running = false;

  // Clear all timers
  for (const t of timers) clearTimeout(t);
  for (const i of intervals) clearInterval(i);
  timers = [];
  intervals = [];

  // Remove all simulated agents
  const store = getAgentStore();
  const agents = Object.values(store.agents);
  for (const agent of agents) {
    if (agent.source === 'simulated') {
      store.removeAgent(agent.id);
    }
  }
}

export function isDemoRunning() {
  return running;
}
