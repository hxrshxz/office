import React from 'react';

import type { RoomCallReadiness } from '../call/useCallState.js';
import type {
  CollabInviteMetadata,
  CollabMirroredAgent,
  CollabParticipant,
  CollabRole,
  EasyCollabPanelMode,
  LocalCollabServerStatus,
} from './types.js';

interface CollabPanelProps {
  isOpen: boolean;
  inRoom: boolean;
  roomId: string | null;
  role: CollabRole | null;
  joinRoomId: string;
  participants: CollabParticipant[];
  displayedAgents: CollabMirroredAgent[];
  sharedLayoutSummary: string | null;
  panelMode: EasyCollabPanelMode;
  localServerStatus: LocalCollabServerStatus;
  invite: CollabInviteMetadata | null;
  callReadiness: RoomCallReadiness;
  onJoinRoomIdChange: (value: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onCopyInvite: () => void;
  onToggleCall: () => void;
  onToggleChat: () => void;
}

const buttonStyle: React.CSSProperties = {
  padding: '5px 10px',
  fontSize: '20px',
  background: 'var(--pixel-agent-bg)',
  color: 'var(--pixel-agent-text)',
  border: '2px solid var(--pixel-agent-border)',
  borderRadius: 0,
  cursor: 'pointer',
};

export function CollabPanel({
  isOpen,
  inRoom,
  roomId,
  role,
  joinRoomId,
  participants,
  displayedAgents,
  sharedLayoutSummary,
  panelMode,
  localServerStatus,
  invite,
  callReadiness,
  onJoinRoomIdChange,
  onCreateRoom,
  onJoinRoom,
  onCopyInvite,
  onToggleCall,
  onToggleChat,
}: CollabPanelProps) {
  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'absolute',
        left: 10,
        bottom: 58,
        zIndex: 'var(--pixel-controls-z)',
        width: 320,
        maxWidth: 'calc(100% - 20px)',
        background: 'var(--pixel-bg)',
        border: '2px solid var(--pixel-border)',
        boxShadow: 'var(--pixel-shadow)',
        padding: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ fontSize: '24px', color: 'var(--pixel-text)' }}>
        Collab {role ? `(${role})` : ''}
      </div>
      {inRoom ? (
        <>
          <div style={{ fontSize: '18px', color: 'var(--pixel-text-dim)' }}>Room: {roomId}</div>
          {invite ? (
            <>
              <div style={{ fontSize: '18px', color: 'var(--pixel-text-dim)' }}>
                Invite Code: {invite.inviteCode}
              </div>
              <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>
                {invite.backendUrl
                  ? `Backend: ${invite.backendUrl}`
                  : 'Current invite only works in this VS Code session until a collaboration backend is configured.'}
              </div>
            </>
          ) : null}
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={onCopyInvite} style={buttonStyle}>
              Copy Invite
            </button>
            <button onClick={onToggleCall} style={buttonStyle}>
              Call
            </button>
            <button onClick={onToggleChat} style={buttonStyle}>
              Chat
            </button>
          </div>
          <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>
            {role === 'host'
              ? callReadiness === 'host-ready'
                ? 'Host ready'
                : callReadiness === 'host-not-configured'
                  ? 'Host not configured'
                  : 'Waiting for host'
              : callReadiness === 'guest-can-join-via-host'
                ? 'Join via host'
                : 'Waiting for host'}
          </div>
          {role === 'host' && callReadiness === 'host-not-configured' ? (
            <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>
              Configure LiveKit in Settings to enable room calls.
            </div>
          ) : null}
          <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>
            {sharedLayoutSummary ??
              'Shared office sync will appear when the host snapshot arrives.'}
          </div>
          <div>
            {participants.map((participant) => (
              <div key={participant.id} style={{ fontSize: '18px', color: 'var(--pixel-text)' }}>
                {participant.label} ({participant.role})
              </div>
            ))}
          </div>
          <div>
            {displayedAgents.length === 0 ? (
              <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>
                {panelMode === 'guest-room'
                  ? 'Waiting for the host to publish shared agent state.'
                  : 'Open an agent to make it available to guests.'}
              </div>
            ) : (
              displayedAgents.map((agent) => (
                <div key={agent.id} style={{ fontSize: '18px', color: 'var(--pixel-text)' }}>
                  Shared Agent {agent.id} (
                  {agent.permissionSent ? 'Needs Permission' : agent.status})
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <>
          <button onClick={onCreateRoom} style={buttonStyle}>
            {panelMode === 'starting-local-room'
              ? 'Starting Collaboration...'
              : 'Start Collaboration'}
          </button>
          <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>
            {localServerStatus.status === 'running' && localServerStatus.backendUrl
              ? `Local server ready: ${localServerStatus.backendUrl}`
              : 'Start a local room or join with an invite code.'}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              value={joinRoomId}
              onChange={(event) => onJoinRoomIdChange(event.target.value)}
              placeholder="Enter room code"
              style={{
                flex: 1,
                minWidth: 0,
                background: 'var(--pixel-btn-bg)',
                border: '1px solid var(--pixel-border)',
                borderRadius: 0,
                padding: '6px 8px',
                color: 'var(--pixel-text)',
                fontSize: '18px',
                fontFamily: 'FS Pixel Sans, sans-serif',
              }}
            />
            <button
              onClick={onJoinRoom}
              disabled={joinRoomId.trim().length === 0}
              style={{
                ...buttonStyle,
                cursor: joinRoomId.trim().length > 0 ? 'pointer' : 'default',
                opacity: joinRoomId.trim().length > 0 ? 1 : 0.5,
              }}
            >
              Join Room
            </button>
          </div>
        </>
      )}
    </div>
  );
}
