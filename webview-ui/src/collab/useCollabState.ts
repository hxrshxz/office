import { useCallback, useEffect, useState } from 'react';

import type { LiveKitSettings } from '../components/settingsModalMessage.js';
import type {
  CollabMirroredAgent,
  CollabParticipant,
  CollabState,
  EasyCollabPanelMode,
} from './types.js';

interface UseCollabStateOptions {
  collabState: CollabState;
  localAgents: CollabMirroredAgent[];
  livekitConfig?: LiveKitSettings;
  onCreateRoom: () => void;
  onJoinRoom: (request: {
    roomId: string;
    backendUrl?: string;
    roomAuth?: {
      roomId: string;
      expiresAt: string;
      signature: string;
    };
  }) => void;
  onSubmitSetupToken: (token: string) => void;
}

const ROOM_LINE_PREFIX = 'Room:';
const BACKEND_LINE_PREFIX = 'Backend:';
const EXPIRES_LINE_PREFIX = 'Expires:';
const SIGNATURE_LINE_PREFIX = 'Signature:';

export function resolveJoinRoomRequest(input: string): {
  roomId: string;
  backendUrl?: string;
  roomAuth?: {
    roomId: string;
    expiresAt: string;
    signature: string;
  };
} | null {
  const trimmedInput = input.trim();
  if (!trimmedInput) {
    return null;
  }

  const inviteLines = trimmedInput.split(/\r?\n/).map((line) => line.trim());
  const roomLine = inviteLines.find((line) => line.startsWith(ROOM_LINE_PREFIX));
  const backendLine = inviteLines.find((line) => line.startsWith(BACKEND_LINE_PREFIX));
  const expiresLine = inviteLines.find((line) => line.startsWith(EXPIRES_LINE_PREFIX));
  const signatureLine = inviteLines.find((line) => line.startsWith(SIGNATURE_LINE_PREFIX));

  if (!roomLine) {
    return trimmedInput.includes('\n') ? null : { roomId: trimmedInput };
  }

  const roomId = roomLine.slice(ROOM_LINE_PREFIX.length).trim();
  if (!roomId) {
    return null;
  }

  const backendUrl = backendLine?.slice(BACKEND_LINE_PREFIX.length).trim();
  const expiresAt = expiresLine?.slice(EXPIRES_LINE_PREFIX.length).trim();
  const signature = signatureLine?.slice(SIGNATURE_LINE_PREFIX.length).trim();
  const hasHostedAuthFields = expiresLine !== undefined || signatureLine !== undefined;
  if (hasHostedAuthFields && (!expiresAt || !signature)) {
    return null;
  }
  return {
    roomId,
    ...(backendUrl ? { backendUrl } : {}),
    ...(expiresAt && signature
      ? {
          roomAuth: {
            roomId,
            expiresAt,
            signature,
          },
        }
      : {}),
  };
}

export function useCollabState({
  collabState,
  localAgents,
  livekitConfig,
  onCreateRoom,
  onJoinRoom,
  onSubmitSetupToken,
}: UseCollabStateOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [joinRoomId, setJoinRoomId] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [setupTokenStatus, setSetupTokenStatus] = useState<
    'idle' | 'submitting' | 'success' | 'error'
  >('idle');

  useEffect(() => {
    if (collabState.roomId) {
      setIsOpen(true);
    }
  }, [collabState.roomId]);

  useEffect(() => {
    if (setupTokenStatus !== 'submitting') {
      return;
    }
    setSetupTokenStatus(
      collabState.config.setupTokenResult === 'error'
        ? 'error'
        : collabState.config.setupTokenResult === 'success' ||
            (livekitConfig?.configured === true && livekitConfig.source === 'setup-token')
          ? 'success'
          : 'error',
    );
  }, [collabState.config.setupTokenResult, livekitConfig, setupTokenStatus]);

  const participants: CollabParticipant[] =
    collabState.participants.length > 0
      ? collabState.participants
      : collabState.role
        ? [{ id: 'self', label: 'You', role: collabState.role }]
        : [];

  const displayedAgents = collabState.role === 'guest' ? collabState.mirroredAgents : localAgents;
  const callReadiness = collabState.roomId
    ? (collabState.roomCallReadiness[collabState.roomId] ?? 'unknown')
    : 'unknown';
  const panelMode: EasyCollabPanelMode = collabState.roomId
    ? collabState.role === 'guest'
      ? 'guest-room'
      : 'host-room'
    : collabState.localServerStatus.status === 'starting'
      ? 'starting-local-room'
      : joinRoomId.trim().length > 0
        ? 'join-ready'
        : 'disconnected';

  const handleCreateRoom = useCallback(() => {
    setIsOpen(true);
    onCreateRoom();
  }, [onCreateRoom]);

  const handleJoinRoom = useCallback(() => {
    const joinRequest = resolveJoinRoomRequest(joinRoomId);
    if (!joinRequest) {
      return;
    }
    setIsOpen(true);
    onJoinRoom(joinRequest);
  }, [joinRoomId, onJoinRoom]);

  const toggleOpen = useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  const handleSubmitSetupToken = useCallback(() => {
    const trimmedToken = setupToken.trim();
    if (!trimmedToken) {
      return;
    }
    setSetupTokenStatus('submitting');
    onSubmitSetupToken(trimmedToken);
  }, [onSubmitSetupToken, setupToken]);

  const handleCancelSetupToken = useCallback(() => {
    setSetupToken('');
    setSetupTokenStatus('idle');
  }, []);

  return {
    displayedAgents,
    inRoom: collabState.roomId !== null,
    isGuest: collabState.role === 'guest',
    isHost: collabState.role === 'host',
    isOpen,
    joinRoomId,
    setupToken,
    setupTokenStatus,
    participants,
    panelMode,
    callReadiness,
    setJoinRoomId,
    setSetupToken,
    sharedLayout: collabState.sharedLayout,
    invite: collabState.invite,
    localServerStatus: collabState.localServerStatus,
    toggleOpen,
    handleCreateRoom,
    handleJoinRoom,
    handleSubmitSetupToken,
    handleCancelSetupToken,
  };
}
