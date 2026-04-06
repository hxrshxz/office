import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CONFIG_FILE_NAME, LAYOUT_FILE_DIR } from './constants.js';

export interface PixelAgentsSpeechConfig {
  enabled?: boolean;
  bridgeUrl?: string;
  launchCommand?: string;
  autoConnect?: boolean;
}

export interface PixelAgentsLiveKitConfig {
  apiKey?: string;
  apiSecret?: string;
  serverUrl?: string;
}

export interface PixelAgentsConfig {
  externalAssetDirectories: string[];
  speech?: PixelAgentsSpeechConfig;
  livekit?: PixelAgentsLiveKitConfig;
}

const DEFAULT_CONFIG: PixelAgentsConfig = {
  externalAssetDirectories: [],
};

function normalizeConfiguredValue(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function getConfigFilePath(): string {
  return path.join(os.homedir(), LAYOUT_FILE_DIR, CONFIG_FILE_NAME);
}

export function readConfig(): PixelAgentsConfig {
  const filePath = getConfigFilePath();
  try {
    if (!fs.existsSync(filePath)) return { ...DEFAULT_CONFIG };
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PixelAgentsConfig>;
    const bridgeUrl = normalizeConfiguredValue(parsed.speech?.bridgeUrl);
    const launchCommand = normalizeConfiguredValue(parsed.speech?.launchCommand);
    const parsedSpeech = parsed.speech;
    const hasSpeechConfig = parsedSpeech && typeof parsedSpeech === 'object';
    const parsedLiveKit = parsed.livekit;
    const hasLiveKitConfig = parsedLiveKit && typeof parsedLiveKit === 'object';
    const lkApiKey = normalizeConfiguredValue(parsedLiveKit?.apiKey);
    const lkApiSecret = normalizeConfiguredValue(parsedLiveKit?.apiSecret);
    const lkServerUrl = normalizeConfiguredValue(parsedLiveKit?.serverUrl);
    return {
      externalAssetDirectories: Array.isArray(parsed.externalAssetDirectories)
        ? parsed.externalAssetDirectories.filter((d): d is string => typeof d === 'string')
        : [],
      ...(hasSpeechConfig
        ? {
            speech: {
              enabled: parsedSpeech?.enabled === true,
              ...(bridgeUrl ? { bridgeUrl } : {}),
              ...(launchCommand ? { launchCommand } : {}),
              ...(parsedSpeech?.autoConnect === true ? { autoConnect: true } : {}),
            },
          }
        : {}),
      ...(hasLiveKitConfig
        ? {
            livekit: {
              ...(lkApiKey ? { apiKey: lkApiKey } : {}),
              ...(lkApiSecret ? { apiSecret: lkApiSecret } : {}),
              ...(lkServerUrl ? { serverUrl: lkServerUrl } : {}),
            },
          }
        : {}),
    };
  } catch (err) {
    console.error('[Pixel Agents] Failed to read config file:', err);
    return { ...DEFAULT_CONFIG };
  }
}

export function writeConfig(config: PixelAgentsConfig): void {
  const filePath = getConfigFilePath();
  const dir = path.dirname(filePath);
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const json = JSON.stringify(config, null, 2);
    const tmpPath = filePath + '.tmp';
    fs.writeFileSync(tmpPath, json, 'utf-8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error('[Pixel Agents] Failed to write config file:', err);
  }
}
