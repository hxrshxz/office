import { spawn } from 'node:child_process';

import { HandyBridgeClient } from './handyBridgeClient.js';
import type {
  SpeechBridgeBootstrapState,
  SpeechBridgeClient,
  SpeechBridgeConfigState,
} from './types.js';

export const DEFAULT_HANDY_BRIDGE_URL = 'http://127.0.0.1:4100';

const DEFAULT_STARTUP_TIMEOUT_MS = 10_000;
const DEFAULT_POLL_INTERVAL_MS = 250;

type RuntimeChildProcess = {
  kill(): boolean;
  exitCode: number | null;
  once(event: 'exit', listener: (code: number | null, signal: NodeJS.Signals | null) => void): void;
};

type RuntimeDependencies = {
  clientFactory?: (bridgeUrl: string) => SpeechBridgeClient;
  spawnProcess?: (command: string) => RuntimeChildProcess;
  startupTimeoutMs?: number;
  pollIntervalMs?: number;
  wait?: (ms: number) => Promise<void>;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createNotConfiguredState(config: SpeechBridgeConfigState): SpeechBridgeBootstrapState {
  return {
    ...config,
    status: config.enabled ? 'notConfigured' : 'disabled',
    launched: false,
  };
}

export class HandyBridgeRuntime {
  private readonly clientFactory: (bridgeUrl: string) => SpeechBridgeClient;
  private readonly spawnProcess: (command: string) => RuntimeChildProcess;
  private readonly startupTimeoutMs: number;
  private readonly pollIntervalMs: number;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly resolvedBridgeUrl?: string;

  private bootstrapPromise: Promise<SpeechBridgeBootstrapState> | null = null;
  private childProcess: RuntimeChildProcess | null = null;
  private launched = false;
  private cachedState: SpeechBridgeBootstrapState;

  constructor(
    private readonly config: SpeechBridgeConfigState,
    dependencies: RuntimeDependencies = {},
  ) {
    this.clientFactory =
      dependencies.clientFactory ?? ((bridgeUrl) => new HandyBridgeClient(bridgeUrl));
    this.spawnProcess =
      dependencies.spawnProcess ??
      ((command) =>
        spawn(command, {
          shell: true,
          stdio: 'ignore',
        }));
    this.startupTimeoutMs = dependencies.startupTimeoutMs ?? DEFAULT_STARTUP_TIMEOUT_MS;
    this.pollIntervalMs = dependencies.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.wait = dependencies.wait ?? sleep;
    this.resolvedBridgeUrl =
      config.bridgeUrl ?? (config.launchCommand ? DEFAULT_HANDY_BRIDGE_URL : undefined);
    this.cachedState = this.getInitialState();
  }

  private getInitialState(): SpeechBridgeBootstrapState {
    if (!this.config.enabled) {
      return createNotConfiguredState(this.config);
    }
    if (!this.resolvedBridgeUrl) {
      return createNotConfiguredState(this.config);
    }
    return {
      ...this.config,
      resolvedBridgeUrl: this.resolvedBridgeUrl,
      status: 'configured',
      launched: false,
    };
  }

  private buildState(
    status: SpeechBridgeBootstrapState['status'],
    overrides: Partial<SpeechBridgeBootstrapState> = {},
  ): SpeechBridgeBootstrapState {
    return {
      ...this.config,
      ...(this.resolvedBridgeUrl ? { resolvedBridgeUrl: this.resolvedBridgeUrl } : {}),
      status,
      launched: this.launched,
      ...overrides,
    };
  }

  private async checkHealth(): Promise<boolean> {
    if (!this.resolvedBridgeUrl) {
      return false;
    }
    const health = await this.clientFactory(this.resolvedBridgeUrl).health();
    if (health.ok) {
      this.cachedState = this.buildState('ready');
      return true;
    }
    this.cachedState = this.buildState('configured', {
      ...(health.error ? { error: health.error } : {}),
    });
    return false;
  }

  private async waitForHealth(): Promise<void> {
    const deadline = Date.now() + this.startupTimeoutMs;
    while (Date.now() <= deadline) {
      if (await this.checkHealth()) {
        return;
      }
      await this.wait(this.pollIntervalMs);
    }
    throw new Error(
      this.cachedState.error ??
        `Timed out waiting for Handy bridge at ${this.resolvedBridgeUrl ?? DEFAULT_HANDY_BRIDGE_URL}`,
    );
  }

  private launchProcess(): void {
    if (!this.config.launchCommand) {
      return;
    }
    if (this.childProcess && this.childProcess.exitCode === null) {
      return;
    }
    this.childProcess = this.spawnProcess(this.config.launchCommand);
    this.launched = true;
    this.childProcess.once('exit', (code) => {
      if (code === 0 || this.cachedState.status === 'error') {
        return;
      }
      this.cachedState = this.buildState('error', {
        error: `Handy bridge process exited with code ${code ?? 'unknown'}.`,
      });
    });
  }

  private async bootstrap(): Promise<SpeechBridgeBootstrapState> {
    if (!this.config.enabled || !this.resolvedBridgeUrl) {
      this.cachedState = createNotConfiguredState(this.config);
      return this.cachedState;
    }

    if (await this.checkHealth()) {
      return this.cachedState;
    }

    if (!this.config.launchCommand || !this.config.autoConnect) {
      return this.cachedState;
    }

    try {
      this.launchProcess();
      await this.waitForHealth();
      return this.cachedState;
    } catch (error) {
      this.cachedState = this.buildState('error', {
        launched: false,
        error: getErrorMessage(error),
      });
      this.launched = false;
      return this.cachedState;
    }
  }

  async getBootstrapState(): Promise<SpeechBridgeBootstrapState> {
    if (!this.bootstrapPromise) {
      this.bootstrapPromise = this.bootstrap();
    }
    this.cachedState = await this.bootstrapPromise;
    return this.cachedState;
  }

  async ensureReady(): Promise<SpeechBridgeClient> {
    const state = await this.getBootstrapState();
    if (state.status !== 'ready' && state.status !== 'configured') {
      throw new Error(state.error ?? 'Speech bridge is not ready.');
    }
    if (!state.resolvedBridgeUrl) {
      throw new Error(state.error ?? 'Speech bridge is not ready.');
    }
    return this.clientFactory(state.resolvedBridgeUrl);
  }

  dispose(): void {
    if (!this.launched || !this.childProcess || this.childProcess.exitCode !== null) {
      return;
    }
    this.childProcess.kill();
  }
}
