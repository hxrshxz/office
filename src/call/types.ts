export type CallScope = 'room' | 'global';

export interface CallState {
  joined: boolean;
  scope: CallScope;
  roomId?: string;
  muted: boolean;
  deafened: boolean;
}

export interface CallSignalMessage {
  type: 'callSignal';
  scope: CallScope;
  roomId?: string;
  payload: Record<string, unknown>;
}

export interface CallUnavailableMessage {
  type: 'callUnavailable';
  reason: string;
}

export interface CallStateMessage extends CallState {
  type: 'callState';
}

export interface JoinCallOptions {
  scope: CallScope;
  roomId?: string;
}

export interface SignalingEnvelope {
  scope: CallScope;
  roomId?: string;
  payload: Record<string, unknown>;
}

export interface SignalingClient {
  joinCall(options: JoinCallOptions): Promise<void>;
  leaveCall(): Promise<void>;
  sendSignal(signal: SignalingEnvelope): Promise<void>;
  dispose(): void;
}
