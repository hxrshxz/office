/**
 * LiveKit JWT token generation using Web Crypto API.
 *
 * Generates JWT access tokens compatible with LiveKit server.
 * Uses HMAC-SHA256 signing via the Web Crypto API (no Node.js dependencies).
 */

import type { ManagedLiveKitTokenResponse } from '../types.js';

/** Token TTL: 6 hours in seconds */
const TOKEN_TTL_SECONDS = 6 * 60 * 60;

function base64UrlEncode(data: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < data.length; i++) {
    binary += String.fromCharCode(data[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function textToUint8Array(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

interface LiveKitGrants {
  room: string;
  roomJoin: boolean;
  canPublish: boolean;
  canPublishSources: number[];
  canSubscribe: boolean;
  canPublishData: boolean;
}

interface LiveKitClaims {
  iss: string;
  sub: string;
  name: string;
  nbf: number;
  exp: number;
  iat: number;
  jti: string;
  video: LiveKitGrants;
}

/**
 * LiveKit TrackSource enum values (matching the protobuf definition):
 * MICROPHONE = 1, SCREEN_SHARE = 3, SCREEN_SHARE_AUDIO = 4
 */
const TRACK_SOURCE_MICROPHONE = 1;
const TRACK_SOURCE_SCREEN_SHARE = 3;
const TRACK_SOURCE_SCREEN_SHARE_AUDIO = 4;

async function signJwt(payload: LiveKitClaims, secret: string): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(textToUint8Array(JSON.stringify(header)));
  const encodedPayload = base64UrlEncode(textToUint8Array(JSON.stringify(payload)));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const key = await crypto.subtle.importKey(
    'raw',
    textToUint8Array(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signature = await crypto.subtle.sign('HMAC', key, textToUint8Array(signingInput));
  const encodedSignature = base64UrlEncode(new Uint8Array(signature));

  return `${signingInput}.${encodedSignature}`;
}

export async function generateLiveKitToken(
  apiKey: string,
  apiSecret: string,
  roomName: string,
  participantIdentity: string,
  participantName?: string,
  serverUrl?: string,
): Promise<ManagedLiveKitTokenResponse> {
  const now = Math.floor(Date.now() / 1000);
  const jti = crypto.randomUUID();

  const claims: LiveKitClaims = {
    iss: apiKey,
    sub: participantIdentity,
    name: participantName ?? participantIdentity,
    nbf: now,
    exp: now + TOKEN_TTL_SECONDS,
    iat: now,
    jti,
    video: {
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canPublishSources: [
        TRACK_SOURCE_MICROPHONE,
        TRACK_SOURCE_SCREEN_SHARE,
        TRACK_SOURCE_SCREEN_SHARE_AUDIO,
      ],
      canSubscribe: true,
      canPublishData: true,
    },
  };

  const token = await signJwt(claims, apiSecret);
  const expiresAt = new Date((now + TOKEN_TTL_SECONDS) * 1000).toISOString();

  return {
    token,
    serverUrl: serverUrl ?? '',
    roomName,
    expiresAt,
    issuedBy: { kind: 'collab-backend' },
  };
}
