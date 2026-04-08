import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CONFIG_FILE_NAME, LAYOUT_FILE_DIR } from './constants.js';

export const DEFAULT_COLLAB_BACKEND_URL = 'https://pixel-agents-collab.harshmastic.workers.dev';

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
  source?: 'setup-token' | 'manual';
}

export interface PixelAgentsCollabConfig {
  mode?: 'local' | 'internet';
  backendUrl?: string;
  invite?: {
    roomId?: string;
    expiresAt?: string;
    signature?: string;
  };
}

export interface PixelAgentsConfig {
  externalAssetDirectories: string[];
  speech?: PixelAgentsSpeechConfig;
  livekit?: PixelAgentsLiveKitConfig;
  collab?: PixelAgentsCollabConfig;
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

function normalizeCollabMode(value: unknown): PixelAgentsCollabConfig['mode'] | undefined {
  return value === 'internet' ? 'internet' : value === 'local' ? 'local' : undefined;
}

function getConfigFilePath(): string {
  return path.join(os.homedir(), LAYOUT_FILE_DIR, CONFIG_FILE_NAME);
}

export function readConfig(): PixelAgentsConfig {
  const filePath = getConfigFilePath();
  try {
    if (!fs.existsSync(filePath)) return { ...DEFAULT_CONFIG };
    const raw = fs.readFileSync(filePath, 'utf-8');
    return readConfigFromJson(JSON.parse(raw) as Partial<PixelAgentsConfig>);
  } catch (err) {
    console.error('[Pixel Agents] Failed to read config file:', err);
    return { ...DEFAULT_CONFIG };
  }
}

export function readConfigFromJson(parsed: Partial<PixelAgentsConfig>): PixelAgentsConfig {
  const bridgeUrl = normalizeConfiguredValue(parsed.speech?.bridgeUrl);
  const launchCommand = normalizeConfiguredValue(parsed.speech?.launchCommand);
  const parsedSpeech = parsed.speech;
  const hasSpeechConfig = parsedSpeech && typeof parsedSpeech === 'object';
  const parsedLiveKit = parsed.livekit;
  const hasLiveKitConfig = parsedLiveKit && typeof parsedLiveKit === 'object';
  const lkApiKey = normalizeConfiguredValue(parsedLiveKit?.apiKey);
  const lkApiSecret = normalizeConfiguredValue(parsedLiveKit?.apiSecret);
  const lkServerUrl = normalizeConfiguredValue(parsedLiveKit?.serverUrl);
  const lkSource = parsedLiveKit?.source === 'setup-token' ? 'setup-token' : 'manual';
  const parsedCollab = parsed.collab;
  const hasCollabConfig = parsedCollab && typeof parsedCollab === 'object';
  const collabMode = normalizeCollabMode(parsedCollab?.mode);
  const collabBackendUrl = normalizeConfiguredValue(parsedCollab?.backendUrl);
  const collabInviteRoomId = normalizeConfiguredValue(parsedCollab?.invite?.roomId);
  const collabInviteExpiresAt = normalizeConfiguredValue(parsedCollab?.invite?.expiresAt);
  const collabInviteSignature = normalizeConfiguredValue(parsedCollab?.invite?.signature);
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
            ...((lkServerUrl && lkSource === 'setup-token') ||
            (lkApiKey && lkApiSecret && lkServerUrl)
              ? { source: lkSource }
              : {}),
          },
        }
      : {}),
    ...(hasCollabConfig
      ? {
          collab: {
            ...(collabMode ? { mode: collabMode } : {}),
            ...(collabBackendUrl ? { backendUrl: collabBackendUrl } : {}),
            ...(collabInviteRoomId && collabInviteExpiresAt && collabInviteSignature
              ? {
                  invite: {
                    roomId: collabInviteRoomId,
                    expiresAt: collabInviteExpiresAt,
                    signature: collabInviteSignature,
                  },
                }
              : {}),
          },
        }
      : {}),
  };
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
