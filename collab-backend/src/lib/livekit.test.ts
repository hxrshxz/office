/**
 * Tests for LiveKit JWT token generation.
 */

import { describe, it, expect } from 'vitest';
import { generateLiveKitToken } from './livekit.js';

/** Decode a base64url string to a UTF-8 string. */
function base64UrlDecode(input: string): string {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return atob(base64);
}

/** Parse the header and payload from a JWT without verifying the signature. */
function parseJwt(token: string): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
} {
  const parts = token.split('.');
  return {
    header: JSON.parse(base64UrlDecode(parts[0])) as Record<string, unknown>,
    payload: JSON.parse(base64UrlDecode(parts[1])) as Record<string, unknown>,
  };
}

describe('generateLiveKitToken', () => {
  const API_KEY = 'test-api-key';
  const API_SECRET = 'test-api-secret-value';
  const ROOM_NAME = 'test-room-123';
  const PARTICIPANT_ID = 'user-abc';
  const PARTICIPANT_NAME = 'Alice';
  const SERVER_URL = 'wss://lk.example.com';

  it('produces a valid 3-part JWT string', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const parts = result.token.split('.');
    expect(parts).toHaveLength(3);
    // Each part should be non-empty base64url
    for (const part of parts) {
      expect(part.length).toBeGreaterThan(0);
      expect(part).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it('sets the correct JWT header (alg=HS256, typ=JWT)', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { header } = parseJwt(result.token);
    expect(header).toEqual({ alg: 'HS256', typ: 'JWT' });
  });

  it('sets iss to the API key', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload } = parseJwt(result.token);
    expect(payload.iss).toBe(API_KEY);
  });

  it('sets sub to the participant identity', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload } = parseJwt(result.token);
    expect(payload.sub).toBe(PARTICIPANT_ID);
  });

  it('uses participantName when provided, falls back to identity', async () => {
    const withName = await generateLiveKitToken(
      API_KEY,
      API_SECRET,
      ROOM_NAME,
      PARTICIPANT_ID,
      PARTICIPANT_NAME,
    );
    const { payload: p1 } = parseJwt(withName.token);
    expect(p1.name).toBe(PARTICIPANT_NAME);

    const withoutName = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload: p2 } = parseJwt(withoutName.token);
    expect(p2.name).toBe(PARTICIPANT_ID);
  });

  it('has correct expiry (6 hours from iat)', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload } = parseJwt(result.token);
    const iat = payload.iat as number;
    const exp = payload.exp as number;
    expect(exp - iat).toBe(6 * 60 * 60);
  });

  it('sets nbf equal to iat (token is valid immediately)', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload } = parseJwt(result.token);
    expect(payload.nbf).toBe(payload.iat);
  });

  it('contains a jti claim (unique token ID)', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload } = parseJwt(result.token);
    expect(payload.jti).toBeDefined();
    expect(typeof payload.jti).toBe('string');
    expect((payload.jti as string).length).toBeGreaterThan(0);
  });

  it('grants room join with correct room name', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload } = parseJwt(result.token);
    const video = payload.video as Record<string, unknown>;
    expect(video.room).toBe(ROOM_NAME);
    expect(video.roomJoin).toBe(true);
  });

  it('grants audio publish (microphone source)', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload } = parseJwt(result.token);
    const video = payload.video as Record<string, unknown>;
    expect(video.canPublish).toBe(true);
    const sources = video.canPublishSources as number[];
    // MICROPHONE = 1
    expect(sources).toContain(1);
  });

  it('grants screen share publish (screen + screen audio sources)', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload } = parseJwt(result.token);
    const video = payload.video as Record<string, unknown>;
    const sources = video.canPublishSources as number[];
    // SCREEN_SHARE = 3, SCREEN_SHARE_AUDIO = 4
    expect(sources).toContain(3);
    expect(sources).toContain(4);
  });

  it('grants subscribe and data publish', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload } = parseJwt(result.token);
    const video = payload.video as Record<string, unknown>;
    expect(video.canSubscribe).toBe(true);
    expect(video.canPublishData).toBe(true);
  });

  it('returns correct response envelope fields', async () => {
    const result = await generateLiveKitToken(
      API_KEY,
      API_SECRET,
      ROOM_NAME,
      PARTICIPANT_ID,
      PARTICIPANT_NAME,
      SERVER_URL,
    );
    expect(result.serverUrl).toBe(SERVER_URL);
    expect(result.roomName).toBe(ROOM_NAME);
    expect(result.issuedBy).toEqual({ kind: 'collab-backend' });
    // expiresAt should be a valid ISO date string
    expect(() => new Date(result.expiresAt)).not.toThrow();
    const expiresDate = new Date(result.expiresAt);
    expect(expiresDate.getTime()).toBeGreaterThan(Date.now());
  });

  it('defaults serverUrl to empty string when not provided', async () => {
    const result = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    expect(result.serverUrl).toBe('');
  });

  it('generates unique jti for each call', async () => {
    const r1 = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const r2 = await generateLiveKitToken(API_KEY, API_SECRET, ROOM_NAME, PARTICIPANT_ID);
    const { payload: p1 } = parseJwt(r1.token);
    const { payload: p2 } = parseJwt(r2.token);
    expect(p1.jti).not.toBe(p2.jti);
  });

  it('produces different signatures for different secrets', async () => {
    const r1 = await generateLiveKitToken(API_KEY, 'secret-one', ROOM_NAME, PARTICIPANT_ID);
    const r2 = await generateLiveKitToken(API_KEY, 'secret-two', ROOM_NAME, PARTICIPANT_ID);
    const sig1 = r1.token.split('.')[2];
    const sig2 = r2.token.split('.')[2];
    expect(sig1).not.toBe(sig2);
  });
});
