import { useCallback, useEffect, useState } from 'react';

import type {
  CollabMirroredAgent,
  CollabParticipant,
  CollabState,
  EasyCollabPanelMode,
} from './types.js';

interface UseCollabStateOptions {
  collabState: CollabState;
  localAgents: CollabMirroredAgent[];
  onCreateRoom: () => void;
  onJoinRoom: (request: { roomId: string; backendUrl?: string }) => void;
}

const ROOM_LINE_PREFIX = 'Room:';
const BACKEND_LINE_PREFIX = 'Backend:';

export function resolveJoinRoomRequest(
  input: string,
): { roomId: string; backendUrl?: string } | null {
  const trimmedInput = input.trim();
  if (!trimmedInput) {
    return null;
  }

  const inviteLines = trimmedInput.split(/\r?\n/).map((line) => line.trim());
  const roomLine = inviteLines.find((line) => line.startsWith(ROOM_LINE_PREFIX));
  const backendLine = inviteLines.find((line) => line.startsWith(BACKEND_LINE_PREFIX));

  if (!roomLine) {
    return trimmedInput.includes('\n') ? null : { roomId: trimmedInput };
  }

  const roomId = roomLine.slice(ROOM_LINE_PREFIX.length).trim();
  if (!roomId) {
    return null;
  }

  const backendUrl = backendLine?.slice(BACKEND_LINE_PREFIX.length).trim();
  return {
    roomId,
    ...(backendUrl ? { backendUrl } : {}),
  };
}

export function useCollabState({
  collabState,
  localAgents,
  onCreateRoom,
  onJoinRoom,
}: UseCollabStateOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [joinRoomId, setJoinRoomId] = useState('');

  useEffect(() => {
    if (collabState.roomId) {
      setIsOpen(true);
    }
  }, [collabState.roomId]);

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

  return {
    displayedAgents,
    inRoom: collabState.roomId !== null,
    isGuest: collabState.role === 'guest',
    isHost: collabState.role === 'host',
    isOpen,
    joinRoomId,
    participants,
    panelMode,
    callReadiness,
    setJoinRoomId,
    sharedLayout: collabState.sharedLayout,
    invite: collabState.invite,
    localServerStatus: collabState.localServerStatus,
    toggleOpen,
    handleCreateRoom,
    handleJoinRoom,
  };
}
