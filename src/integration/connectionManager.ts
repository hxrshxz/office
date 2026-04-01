import { OpenCodeClient, type ConnectionState } from './OpenCodeClient';
import { mapEventToStore } from './eventMapper';
import { useConfigStore } from '../stores';

/**
 * ConnectionManager — Manages the lifecycle of the OpenCode SSE connection.
 *
 * Reads the server URL from the config store, creates an OpenCodeClient,
 * wires events through the event mapper, and exposes connect/disconnect controls
 * and connection status.
 */
class ConnectionManagerImpl {
  private client: OpenCodeClient;
  private unsubConfig: (() => void) | null = null;
  private unsubEvents: (() => void) | null = null;
  private currentUrl: string = '';
  private stateListeners: ((state: ConnectionState) => void)[] = [];

  constructor() {
    this.client = new OpenCodeClient();

    // Forward state changes
    this.client.onStateChange((state) => {
      for (const listener of this.stateListeners) {
        listener(state);
      }
    });
  }

  /**
   * Start the connection manager.
   * Reads the URL from the config store and connects.
   * Also subscribes to config changes so URL updates trigger reconnection.
   */
  start(): void {
    // Wire events to store
    this.unsubEvents = this.client.onEvent((event) => {
      mapEventToStore(event);
    });

    // Read initial URL and connect
    const url = useConfigStore.getState().openCodeUrl;
    this.connectToUrl(url);

    // Watch for URL changes in config
    this.unsubConfig = useConfigStore.subscribe((state) => {
      if (state.openCodeUrl !== this.currentUrl) {
        this.connectToUrl(state.openCodeUrl);
      }
    });
  }

  /**
   * Stop the connection manager.
   * Disconnects the client and removes all subscriptions.
   */
  stop(): void {
    this.client.disconnect();
    this.currentUrl = '';

    if (this.unsubConfig) {
      this.unsubConfig();
      this.unsubConfig = null;
    }

    if (this.unsubEvents) {
      this.unsubEvents();
      this.unsubEvents = null;
    }
  }

  /** Get the current connection state. */
  getConnectionState(): ConnectionState {
    return this.client.getConnectionState();
  }

  /** Register a listener for connection state changes. Returns unsubscribe function. */
  onStateChange(callback: (state: ConnectionState) => void): () => void {
    this.stateListeners.push(callback);
    // Immediately notify of current state
    callback(this.client.getConnectionState());
    return () => {
      this.stateListeners = this.stateListeners.filter((cb) => cb !== callback);
    };
  }

  /** Force a reconnection attempt. */
  reconnect(): void {
    const url = useConfigStore.getState().openCodeUrl;
    this.connectToUrl(url);
  }

  // ── Private ────────────────────────────────────────────────

  private connectToUrl(url: string): void {
    if (!url) {
      this.client.disconnect();
      this.currentUrl = '';
      return;
    }

    this.currentUrl = url;
    this.client.connect(url);
  }
}

/** Singleton connection manager instance. */
export const connectionManager = new ConnectionManagerImpl();

export type { ConnectionState };
