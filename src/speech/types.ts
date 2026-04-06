// Handy remains a separate closed-source local bridge. This repo only owns the
// extension-side contract used to talk to that bridge.

export interface SpeechBridgeHealth {
  ok: boolean;
  sttAvailable: boolean;
  ttsAvailable: boolean;
  error?: string;
}

export interface SpeechBridgeConfigState {
  configured: boolean;
  enabled: boolean;
  autoConnect: boolean;
  bridgeUrl?: string;
  launchCommand?: string;
}

export type SpeechBridgeBootstrapStatus =
  | 'disabled'
  | 'notConfigured'
  | 'configured'
  | 'ready'
  | 'error';

export interface SpeechBridgeBootstrapState extends SpeechBridgeConfigState {
  resolvedBridgeUrl?: string;
  status: SpeechBridgeBootstrapStatus;
  launched: boolean;
  error?: string;
}

export interface SpeechBridgeClient {
  health(): Promise<SpeechBridgeHealth>;
  transcribeOnce(): Promise<string>;
  speak(text: string): Promise<void>;
  cancel(): Promise<void>;
}
