/**
 * LiveKit token generation service.
 *
 * Reads LiveKit credentials from ~/.pixel-agents/config.json and generates
 * JWT access tokens for participants to join rooms.
 */

import type { VideoGrant } from 'livekit-server-sdk';
import { AccessToken, TrackSource } from 'livekit-server-sdk';

import { readConfig } from '../configPersistence.js';
import type { LiveKitConfig, LiveKitTokenRequest, LiveKitTokenResponse } from './types.js';

/** Default token TTL in seconds (6 hours) */
const TOKEN_TTL_SECONDS = 6 * 60 * 60;

/**
 * Read LiveKit config from the shared config file.
 * Returns null if not configured.
 */
export function getLiveKitConfig(): LiveKitConfig | null {
  const config = readConfig();
  const lk = (config as unknown as Record<string, unknown>).livekit as
    | Partial<LiveKitConfig>
    | undefined;

  if (!lk) {
    return null;
  }

  const apiKey = typeof lk.apiKey === 'string' ? lk.apiKey.trim() : '';
  const apiSecret = typeof lk.apiSecret === 'string' ? lk.apiSecret.trim() : '';
  const serverUrl = typeof lk.serverUrl === 'string' ? lk.serverUrl.trim() : '';

  if (!apiKey || !apiSecret || !serverUrl) {
    return null;
  }

  return { apiKey, apiSecret, serverUrl };
}

/**
 * Generate a LiveKit JWT access token for the given participant and room.
 *
 * The token grants:
 * - Room join
 * - Audio publish
 * - Screen share publish
 * - Data publish
 * - Subscribe to all tracks
 *
 * Video (camera) is intentionally excluded — this is an audio + screen-share integration.
 */
export async function generateToken(request: LiveKitTokenRequest): Promise<LiveKitTokenResponse> {
  const config = getLiveKitConfig();
  if (!config) {
    throw new Error(
      'LiveKit is not configured. Add livekit.apiKey, livekit.apiSecret, and livekit.serverUrl to ~/.pixel-agents/config.json',
    );
  }

  const { apiKey, apiSecret, serverUrl } = config;

  const at = new AccessToken(apiKey, apiSecret, {
    identity: request.participantIdentity,
    name: request.participantName ?? request.participantIdentity,
    ttl: TOKEN_TTL_SECONDS,
  });

  const grant: VideoGrant = {
    room: request.roomName,
    roomJoin: true,
    canPublish: true,
    canPublishSources: [
      TrackSource.MICROPHONE,
      TrackSource.SCREEN_SHARE,
      TrackSource.SCREEN_SHARE_AUDIO,
    ],
    canSubscribe: true,
    canPublishData: true,
  };

  at.addGrant(grant);

  const token = await at.toJwt();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000).toISOString();

  return {
    token,
    serverUrl,
    roomName: request.roomName,
    expiresAt,
    issuedBy: { kind: 'host-extension' },
  };
}
