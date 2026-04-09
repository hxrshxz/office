import { OPENCODE_ACTIVITY_ATTACH_RETRY_DELAY_MS } from '../../constants.js';
import type { AgentState } from '../../types.js';
import type { OpenCodeOfficeEvent } from './openCodeActivitySource.js';
import { OpenCodeActivitySource } from './openCodeActivitySource.js';
import type { OpenCodeActivityTransport } from './openCodeActivityTransport.js';

type OpenCodeActivityManagerOptions = {
  getTransport: () => OpenCodeActivityTransport | null;
  onEvent: (event: OpenCodeOfficeEvent) => void;
};

export class OpenCodeActivityManager {
  private readonly sources = new Map<number, OpenCodeActivitySource>();
  private readonly retryTimers = new Map<number, ReturnType<typeof setTimeout>>();

  constructor(private readonly options: OpenCodeActivityManagerOptions) {}

  has(agentId: number): boolean {
    return this.sources.has(agentId);
  }

  async attach(agent: AgentState): Promise<void> {
    this.clearAttachRetry(agent.id);
    if (
      agent.runtimeId !== 'opencode' ||
      !agent.runtimeSession?.id ||
      !agent.runtimeSession.serverUrl
    ) {
      return;
    }
    if (this.sources.has(agent.id)) {
      return;
    }

    const transport = this.options.getTransport();
    if (!transport) {
      return;
    }

    const source = new OpenCodeActivitySource({
      agentId: agent.id,
      sessionId: agent.runtimeSession.id,
      serverUrl: agent.runtimeSession.serverUrl,
      projectDir: agent.projectDir,
      transport,
      onEvent: this.options.onEvent,
      onTerminalFailure: () => {
        if (this.sources.get(agent.id) === source) {
          this.sources.delete(agent.id);
        }
        if (agent.terminalRef) {
          this.scheduleAttachRetry(agent);
        }
      },
    });

    this.sources.set(agent.id, source);
    await source.connect();
  }

  async attachAll(agents: Iterable<AgentState>): Promise<void> {
    await Promise.all([...agents].map((agent) => this.attach(agent)));
  }

  dispose(agentId: number): void {
    this.clearAttachRetry(agentId);
    const source = this.sources.get(agentId);
    if (!source) {
      return;
    }
    source.dispose();
    this.sources.delete(agentId);
  }

  disposeAll(): void {
    for (const agentId of [...this.sources.keys()]) {
      this.dispose(agentId);
    }
    for (const agentId of [...this.retryTimers.keys()]) {
      this.clearAttachRetry(agentId);
    }
  }

  private scheduleAttachRetry(agent: AgentState): void {
    this.clearAttachRetry(agent.id);
    const timer = setTimeout(() => {
      this.retryTimers.delete(agent.id);
      void this.attach(agent);
    }, OPENCODE_ACTIVITY_ATTACH_RETRY_DELAY_MS);
    this.retryTimers.set(agent.id, timer);
  }

  private clearAttachRetry(agentId: number): void {
    const timer = this.retryTimers.get(agentId);
    if (!timer) {
      return;
    }
    clearTimeout(timer);
    this.retryTimers.delete(agentId);
  }
}
