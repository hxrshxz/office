import type { PixelAgentsConfig } from '../configPersistence.js';
import { HandyBridgeClient } from './handyBridgeClient.js';
import { DEFAULT_HANDY_BRIDGE_URL, HandyBridgeRuntime } from './handyBridgeRuntime.js';
import type { SpeechBridgeConfigState } from './types.js';

type RuntimeSpeechConfig = {
  enabled?: boolean;
  bridgeUrl?: string;
  launchCommand?: string;
  autoConnect?: boolean;
};

function normalizeConfiguredValue(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

export function getSpeechBridgeConfigState(config?: PixelAgentsConfig): SpeechBridgeConfigState {
  const speech = config?.speech as RuntimeSpeechConfig | undefined;
  const bridgeUrl = normalizeConfiguredValue(speech?.bridgeUrl);
  const launchCommand = normalizeConfiguredValue(speech?.launchCommand);

  return {
    configured: Boolean(bridgeUrl || launchCommand),
    enabled: speech?.enabled === true,
    autoConnect: speech?.autoConnect === true,
    ...(bridgeUrl ? { bridgeUrl } : {}),
    ...(launchCommand ? { launchCommand } : {}),
  };
}

export { DEFAULT_HANDY_BRIDGE_URL, HandyBridgeClient, HandyBridgeRuntime };
export type * from './types.js';
