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
  setupToken?: string;
  setupTokenStatus?: 'idle' | 'submitting' | 'success' | 'error';
  onSetupTokenChange?: (value: string) => void;
  onSubmitSetupToken?: () => void;
  onCancelSetupToken?: () => void;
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
  setupToken = '',
  setupTokenStatus = 'idle',
  onSetupTokenChange = () => {},
  onSubmitSetupToken = () => {},
  onCancelSetupToken = () => {},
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

  const setupTokenSection = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: 8,
        border: '1px solid var(--pixel-border)',
      }}
    >
      <div style={{ fontSize: '18px', color: 'var(--pixel-text)' }}>Paste Setup Token</div>
      <textarea
        value={setupToken}
        onChange={(event) => onSetupTokenChange(event.target.value)}
        placeholder="pa_setup_..."
        style={{
          minHeight: 56,
          resize: 'vertical',
          background: 'var(--pixel-btn-bg)',
          border: '1px solid var(--pixel-border)',
          borderRadius: 0,
          padding: '6px 8px',
          color: 'var(--pixel-text)',
          fontSize: '18px',
          fontFamily: 'FS Pixel Sans, sans-serif',
        }}
      />
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          onClick={onSubmitSetupToken}
          disabled={setupToken.trim().length === 0 || setupTokenStatus === 'submitting'}
          style={{
            ...buttonStyle,
            cursor:
              setupToken.trim().length > 0 && setupTokenStatus !== 'submitting'
                ? 'pointer'
                : 'default',
            opacity: setupToken.trim().length > 0 && setupTokenStatus !== 'submitting' ? 1 : 0.5,
          }}
        >
          Apply Token
        </button>
        <button onClick={onCancelSetupToken} style={buttonStyle}>
          Clear
        </button>
      </div>
      {setupTokenStatus === 'submitting' ? (
        <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>Applying token...</div>
      ) : null}
      {setupTokenStatus === 'success' ? (
        <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>Setup token applied.</div>
      ) : null}
      {setupTokenStatus === 'error' ? (
        <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>
          Setup token could not be applied.
        </div>
      ) : null}
    </div>
  );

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
          {role === 'host' && callReadiness === 'host-not-configured' ? setupTokenSection : null}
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
          {setupTokenSection}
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
