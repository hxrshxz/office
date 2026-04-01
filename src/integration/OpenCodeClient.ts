import type { OpenCodeEvent, OpenCodeEventType } from '../types';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export type EventCallback = (event: OpenCodeEvent) => void;
export type ConnectionStateCallback = (state: ConnectionState) => void;

/**
 * OpenCodeClient — SSE client that connects to an OpenCode server.
 *
 * Subscribes to the `GET /event` endpoint for server-sent events, parses them
 * into typed OpenCodeEvent objects, and dispatches to registered callbacks.
 * Handles reconnection with exponential backoff (1s → 2s → 4s → 8s → max 30s).
 */
export class OpenCodeClient {
  private eventSource: EventSource | null = null;
  private url: string = '';
  private connectionState: ConnectionState = 'disconnected';
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;

  private readonly baseDelay = 1000;    // 1s initial backoff
  private readonly maxDelay = 30000;    // 30s max backoff

  private eventListeners: EventCallback[] = [];
  private stateListeners: ConnectionStateCallback[] = [];

  // ── Public API ─────────────────────────────────────────────

  /** Connect to an OpenCode server at the given URL. */
  connect(url: string): void {
    // Clean up any existing connection
    this.disconnect();

    this.url = url;
    this.reconnectAttempt = 0;
    this.doConnect();
  }

  /** Disconnect from the server and stop reconnection. */
  disconnect(): void {
    this.clearReconnectTimer();

    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }

    this.setConnectionState('disconnected');
  }

  /** Register a callback for incoming events. Returns an unsubscribe function. */
  onEvent(callback: EventCallback): () => void {
    this.eventListeners.push(callback);
    return () => {
      this.eventListeners = this.eventListeners.filter((cb) => cb !== callback);
    };
  }

  /** Register a callback for connection state changes. Returns an unsubscribe function. */
  onStateChange(callback: ConnectionStateCallback): () => void {
    this.stateListeners.push(callback);
    // Immediately notify of current state
    callback(this.connectionState);
    return () => {
      this.stateListeners = this.stateListeners.filter((cb) => cb !== callback);
    };
  }

  /** Get the current connection state. */
  getConnectionState(): ConnectionState {
    return this.connectionState;
  }

  // ── Private ────────────────────────────────────────────────

  private doConnect(): void {
    if (!this.url) return;

    this.setConnectionState('connecting');

    const eventUrl = `${this.url.replace(/\/$/, '')}/event`;

    try {
      this.eventSource = new EventSource(eventUrl);

      this.eventSource.onopen = () => {
        this.reconnectAttempt = 0;
        this.setConnectionState('connected');
      };

      this.eventSource.onmessage = (messageEvent) => {
        this.handleMessage(messageEvent);
      };

      this.eventSource.onerror = () => {
        this.eventSource?.close();
        this.eventSource = null;
        this.setConnectionState('error');
        this.scheduleReconnect();
      };
    } catch {
      this.setConnectionState('error');
      this.scheduleReconnect();
    }
  }

  private handleMessage(messageEvent: MessageEvent): void {
    try {
      const raw = JSON.parse(messageEvent.data);

      // OpenCode SSE events come as { type: string, properties: {...} }
      // We normalize to our OpenCodeEvent shape
      const event: OpenCodeEvent = {
        type: raw.type as OpenCodeEventType,
        data: raw.properties ?? raw.data ?? raw,
        timestamp: Date.now(),
      };

      for (const listener of this.eventListeners) {
        try {
          listener(event);
        } catch (listenerError) {
          console.error('[OpenCodeClient] Event listener error:', listenerError);
        }
      }
    } catch (parseError) {
      // Non-JSON message or unexpected format — skip silently
      console.warn('[OpenCodeClient] Failed to parse event:', parseError);
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();

    const delay = Math.min(
      this.baseDelay * Math.pow(2, this.reconnectAttempt),
      this.maxDelay,
    );
    this.reconnectAttempt++;

    console.info(
      `[OpenCodeClient] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempt})`,
    );

    this.reconnectTimer = setTimeout(() => {
      this.doConnect();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setConnectionState(state: ConnectionState): void {
    if (this.connectionState === state) return;
    this.connectionState = state;
    for (const listener of this.stateListeners) {
      listener(state);
    }
  }
}
