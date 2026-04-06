import type { SpeechBridgeClient, SpeechBridgeHealth } from './types.js';

const HEALTH_PATH = '/health';
const TRANSCRIBE_ONCE_PATH = '/transcribe-once';
const SPEAK_PATH = '/speak';
const CANCEL_PATH = '/cancel';
const JSON_CONTENT_TYPE = 'application/json';
const POST_METHOD = 'POST';

type JsonObject = Record<string, unknown>;

async function readJsonResponse(response: Response): Promise<JsonObject> {
  if (!response.ok) {
    throw new Error(`Bridge request failed: ${response.status}`);
  }
  return (await response.json()) as JsonObject;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class HandyBridgeClient implements SpeechBridgeClient {
  constructor(private readonly bridgeUrl: string) {}

  private getUrl(endpoint: string): string {
    return new URL(endpoint, this.bridgeUrl).toString();
  }

  private async postJson(endpoint: string, body?: JsonObject): Promise<JsonObject> {
    const response = await fetch(this.getUrl(endpoint), {
      method: POST_METHOD,
      headers: { 'Content-Type': JSON_CONTENT_TYPE },
      body: body ? JSON.stringify(body) : undefined,
    });
    return readJsonResponse(response);
  }

  async health(): Promise<SpeechBridgeHealth> {
    try {
      const response = await fetch(this.getUrl(HEALTH_PATH));
      const payload = await readJsonResponse(response);
      return {
        ok: payload.ok === true,
        sttAvailable: payload.sttAvailable === true,
        ttsAvailable: payload.ttsAvailable === true,
        ...(typeof payload.error === 'string' ? { error: payload.error } : {}),
      };
    } catch (error) {
      return {
        ok: false,
        sttAvailable: false,
        ttsAvailable: false,
        error: getErrorMessage(error),
      };
    }
  }

  async transcribeOnce(): Promise<string> {
    const payload = await this.postJson(TRANSCRIBE_ONCE_PATH);
    return typeof payload.text === 'string' ? payload.text : '';
  }

  async speak(text: string): Promise<void> {
    await this.postJson(SPEAK_PATH, { text });
  }

  async cancel(): Promise<void> {
    await this.postJson(CANCEL_PATH);
  }
}
