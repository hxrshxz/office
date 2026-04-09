export interface OpenCodeActivitySubscription {
  dispose(): void;
}

export interface OpenCodeActivityTransport {
  subscribe(
    serverUrl: string,
    sessionId: string,
    projectDir: string,
    onEvent: (event: unknown) => void,
    onError?: (error?: Error) => void,
    onComplete?: () => void,
  ): Promise<OpenCodeActivitySubscription | null>;
}

export function createOpenCodeActivityTransport(): OpenCodeActivityTransport {
  return {
    async subscribe(serverUrl, _sessionId, _projectDir, onEvent, onError, onComplete) {
      const controller = new AbortController();
      try {
        const response = await fetch(`${serverUrl}/event`, {
          signal: controller.signal,
        });
        if (!response.ok || !response.body) {
          controller.abort();
          return null;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let failed = false;

        const consumeBufferedEvents = (): void => {
          let boundaryMatch = buffer.match(/\r?\n\r?\n/);
          while (boundaryMatch && boundaryMatch.index !== undefined) {
            const boundaryStart = boundaryMatch.index;
            const boundaryLength = boundaryMatch[0].length;
            const rawEvent = buffer.slice(0, boundaryStart);
            buffer = buffer.slice(boundaryStart + boundaryLength);
            for (const line of rawEvent.split(/\r?\n/)) {
              if (!line.startsWith('data:')) {
                continue;
              }
              const payload = line.slice(5).trim();
              if (!payload) {
                continue;
              }
              try {
                onEvent(JSON.parse(payload));
              } catch {
                // Ignore malformed events.
              }
            }
            boundaryMatch = buffer.match(/\r?\n\r?\n/);
          }
        };

        void (async () => {
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                break;
              }

              buffer += decoder.decode(value, { stream: true });
              consumeBufferedEvents();
            }
            buffer += decoder.decode();
            consumeBufferedEvents();
          } catch {
            if (!controller.signal.aborted) {
              failed = true;
              console.log('[OpenCode SSE] connection error');
              onError?.(new Error('OpenCode activity stream disconnected'));
            }
          } finally {
            reader.releaseLock();
            if (!controller.signal.aborted && !failed) {
              onComplete?.();
            }
          }
        })();

        return {
          dispose() {
            controller.abort();
          },
        };
      } catch {
        controller.abort();
        return null;
      }
    },
  };
}
