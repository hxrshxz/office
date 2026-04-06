import { useCallback, useEffect, useState } from 'react';

import type { CollabMirroredAgent, CollabParticipant, CollabState } from './types.js';

interface UseCollabStateOptions {
  collabState: CollabState;
  localAgents: CollabMirroredAgent[];
  onCreateRoom: () => void;
  onJoinRoom: (roomId: string) => void;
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

  const handleCreateRoom = useCallback(() => {
    setIsOpen(true);
    onCreateRoom();
  }, [onCreateRoom]);

  const handleJoinRoom = useCallback(() => {
    const trimmedRoomId = joinRoomId.trim();
    if (!trimmedRoomId) {
      return;
    }
    setIsOpen(true);
    onJoinRoom(trimmedRoomId);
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
    setJoinRoomId,
    sharedLayout: collabState.sharedLayout,
    toggleOpen,
    handleCreateRoom,
    handleJoinRoom,
  };
}
