import type { AgentState } from '../../types.js';
import { getPromptDeliveryMode, getRuntimeAdapterById } from '../registry/runtimeRegistry.js';

export type PromptDeliverySource = 'typed' | 'voice' | 'remote-user';

export async function deliverPromptToAgent(
  agent: AgentState,
  prompt: string,
  source: PromptDeliverySource,
): Promise<void> {
  const runtime = getRuntimeAdapterById(agent.runtimeId);
  const promptTransport = getPromptDeliveryMode(agent.runtimeId, !!agent.terminalRef);
  if (promptTransport === 'terminal' && agent.terminalRef) {
    if (source !== 'remote-user') {
      agent.terminalRef?.show();
    }
    agent.terminalRef?.sendText(prompt);
    return;
  }

  if (runtime.sendPrompt && agent.runtimeSession?.id) {
    await runtime.sendPrompt(agent, prompt);
    return;
  }

  throw new Error(`Unsupported runtime for prompt delivery: ${agent.runtimeId}`);
}
