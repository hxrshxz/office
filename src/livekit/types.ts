/**
 * LiveKit integration types for Pixel Agents.
 *
 * Config values (apiKey, apiSecret, serverUrl) are stored in
 * ~/.pixel-agents/config.json under the `livekit` key.
 */

export interface LiveKitConfig {
  /** LiveKit API key (starts with "API...") */
  apiKey: string;
  /** LiveKit API secret */
  apiSecret: string;
  /** LiveKit server WebSocket URL, e.g. "wss://my-app.livekit.cloud" */
  serverUrl: string;
}

export interface LiveKitTokenRequest {
  /** Room name to join */
  roomName: string;
  /** Participant identity (unique per user) */
  participantIdentity: string;
  /** Optional display name */
  participantName?: string;
}

export interface LiveKitTokenIssuer {
  kind: 'host-extension' | 'collab-backend' | 'hosted-service';
}

export interface LiveKitTokenResponse {
  /** Signed JWT token */
  token: string;
  /** LiveKit server URL to connect to */
  serverUrl: string;
  /** Room name encoded in the token */
  roomName: string;
  /** ISO timestamp when the token expires */
  expiresAt: string;
  /** Describes who issued the token */
  issuedBy: LiveKitTokenIssuer;
}

export interface LiveKitLaunchSessionPayload {
  /** Signed JWT token */
  token: string;
  /** LiveKit server URL to connect to */
  serverUrl: string;
  /** Room name encoded in the token */
  roomName: string;
}

export type LiveKitLaunchStatus =
  | 'waiting-for-launch'
  | 'connecting'
  | 'connected'
  | 'launch-error';

export interface LiveKitLaunchStatusUpdate {
  launchId: string;
  status: LiveKitLaunchStatus;
  error?: string;
}

export interface CallServerInfo {
  /** Local HTTP port the call-ui companion page is served on */
  port: number;
  /** Full URL to open in the browser */
  url: string;
}
