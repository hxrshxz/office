import { useCallback, useEffect, useState } from 'react';

import { vscode } from '../vscodeApi.js';

export interface CallState {
  inCall: boolean;
  callUrl: string | null;
  roomName: string | null;
  error: string | null;
  readiness: RoomCallReadiness;
}

export type RoomCallReadiness =
  | 'unknown'
  | 'host-ready'
  | 'host-not-configured'
  | 'guest-can-join-via-host'
  | 'waiting-for-host';

type LiveKitCallStatusMessage = {
  type: 'liveKitCallStatus';
  status?: string;
  error?: string;
  url?: string;
  roomName?: string;
  readiness?: RoomCallReadiness;
};

export const initialLiveKitCallViewState: CallState = {
  inCall: false,
  callUrl: null,
  roomName: null,
  error: null,
  readiness: 'unknown',
};

export function applyLiveKitCallStatusMessage(
  state: CallState,
  message: LiveKitCallStatusMessage,
): CallState {
  if (message.type !== 'liveKitCallStatus') {
    return state;
  }
  if (message.status === 'joined') {
    return {
      inCall: true,
      callUrl: typeof message.url === 'string' ? message.url : null,
      roomName: typeof message.roomName === 'string' ? message.roomName : null,
      error: null,
      readiness: state.readiness,
    };
  }
  if (message.status === 'left') {
    return {
      inCall: false,
      callUrl: null,
      roomName: null,
      error: null,
      readiness: 'unknown',
    };
  }
  if (message.status === 'error') {
    return {
      inCall: false,
      callUrl: null,
      roomName: null,
      error: typeof message.error === 'string' ? message.error : 'Call failed',
      readiness: state.readiness,
    };
  }
  if (message.status === 'ready') {
    return {
      ...state,
      roomName: typeof message.roomName === 'string' ? message.roomName : state.roomName,
      error: null,
      readiness: message.readiness ?? state.readiness,
    };
  }
  return state;
}

export function useCallState() {
  const [state, setState] = useState(initialLiveKitCallViewState);

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      const msg = e.data;
      if (msg.type === 'liveKitCallStatus') {
        setState((current) =>
          applyLiveKitCallStatusMessage(current, msg as LiveKitCallStatusMessage),
        );
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  const joinCall = useCallback((roomName?: string) => {
    setState((current) => ({ ...current, error: null }));
    vscode.postMessage({
      type: 'joinLiveKitCall',
      ...(typeof roomName === 'string' && roomName.trim() ? { roomName: roomName.trim() } : {}),
    });
  }, []);

  const leaveCall = useCallback(() => {
    vscode.postMessage({ type: 'leaveLiveKitCall' });
  }, []);

  return {
    inCall: state.inCall,
    callUrl: state.callUrl,
    roomName: state.roomName,
    error: state.error,
    readiness: state.readiness,
    joinCall,
    leaveCall,
  };
}
