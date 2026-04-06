import { sendOpenCodeSessionPrompt } from './openCodeSession.js';
import { getPromptDeliveryMode } from './runtimeAdapter.js';
import type { AgentState } from './types.js';

export type PromptDeliverySource = 'typed' | 'voice' | 'remote-user';

export async function deliverPromptToAgent(
  agent: AgentState,
  prompt: string,
  source: PromptDeliverySource,
): Promise<void> {
  const deliveryMode = getPromptDeliveryMode(agent.runtimeId, !!agent.terminalRef);

  if (deliveryMode === 'terminal') {
    if (source !== 'remote-user') {
      agent.terminalRef?.show();
    }
    agent.terminalRef?.sendText(prompt);
    return;
  }

  if (deliveryMode === 'opencode' && agent.openCodeServerUrl && agent.openCodeSessionId) {
    await sendOpenCodeSessionPrompt(agent.openCodeServerUrl, agent.openCodeSessionId, prompt);
    return;
  }

  throw new Error(`Unsupported runtime for prompt delivery: ${agent.runtimeId}`);
}
