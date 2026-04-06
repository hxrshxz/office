import { useMemo, useState } from 'react';

import type { ChatChannel, ChatPanelState } from './chatState.js';

interface ChatPanelProps {
  isOpen: boolean;
  activeChannel: ChatChannel;
  inRoom: boolean;
  messagesByChannel: ChatPanelState['messagesByChannel'];
  onClose: () => void;
  onChannelChange: (channel: ChatChannel) => void;
  onSendMessage: (channel: ChatChannel, text: string) => void;
}

export function ChatPanel({
  isOpen,
  activeChannel,
  inRoom,
  messagesByChannel,
  onClose,
  onChannelChange,
  onSendMessage,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const messages = useMemo(
    () => messagesByChannel[activeChannel],
    [activeChannel, messagesByChannel],
  );
  const composerDisabled = activeChannel === 'room' && !inRoom;
  const canSend = !composerDisabled && draft.trim().length > 0;

  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'absolute',
        right: 10,
        bottom: 64,
        width: 320,
        height: 320,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--pixel-bg)',
        border: '2px solid var(--pixel-border)',
        boxShadow: 'var(--pixel-shadow)',
        zIndex: 'var(--pixel-controls-z)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 8px',
          borderBottom: '2px solid var(--pixel-border)',
        }}
      >
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            onClick={() => onChannelChange('global')}
            style={{
              padding: '4px 8px',
              fontSize: '20px',
              background:
                activeChannel === 'global' ? 'var(--pixel-active-bg)' : 'var(--pixel-btn-bg)',
              color: 'var(--pixel-text)',
              border: '2px solid transparent',
              borderRadius: 0,
              cursor: 'pointer',
            }}
          >
            Global
          </button>
          <button
            onClick={() => onChannelChange('room')}
            disabled={!inRoom}
            style={{
              padding: '4px 8px',
              fontSize: '20px',
              background:
                activeChannel === 'room' ? 'var(--pixel-active-bg)' : 'var(--pixel-btn-bg)',
              color: inRoom ? 'var(--pixel-text)' : 'var(--pixel-text-dim)',
              border: '2px solid transparent',
              borderRadius: 0,
              cursor: inRoom ? 'pointer' : 'default',
              opacity: inRoom ? 1 : 0.5,
            }}
          >
            Room
          </button>
        </div>
        <button
          onClick={onClose}
          style={{
            padding: '2px 8px',
            fontSize: '20px',
            background: 'transparent',
            color: 'var(--pixel-close-text)',
            border: 'none',
            borderRadius: 0,
            cursor: 'pointer',
          }}
        >
          X
        </button>
      </div>
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 8,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        {messages.length === 0 ? (
          <div
            style={{
              padding: '6px 8px',
              background: 'var(--pixel-btn-bg)',
              border: '1px solid var(--pixel-border)',
              minHeight: 72,
              fontSize: '18px',
              color: 'var(--pixel-text-dim)',
            }}
          >
            {activeChannel === 'room'
              ? inRoom
                ? 'Room chat is quiet. Say hi to everyone in the room.'
                : 'Join a collab room to unlock room chat.'
              : 'Global chat is quiet. Start the conversation.'}
          </div>
        ) : (
          messages.map((message, index) => (
            <div
              key={`${message.authorId}-${index}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                padding: '6px 8px',
                background: 'var(--pixel-btn-bg)',
                border: '1px solid var(--pixel-border)',
              }}
            >
              <div style={{ fontSize: '18px', color: 'var(--pixel-accent)' }}>
                {message.authorLabel}
              </div>
              <div style={{ fontSize: '20px', color: 'var(--pixel-text)', whiteSpace: 'pre-wrap' }}>
                {message.text}
              </div>
            </div>
          ))
        )}
      </div>
      <div style={{ padding: 8, borderTop: '2px solid var(--pixel-border)' }}>
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && canSend) {
              event.preventDefault();
              onSendMessage(activeChannel, draft.trim());
              setDraft('');
            }
          }}
          disabled={composerDisabled}
          placeholder={
            activeChannel === 'room' ? 'Message everyone in this room...' : 'Message everyone...'
          }
          rows={3}
          style={{
            width: '100%',
            resize: 'none',
            boxSizing: 'border-box',
            fontSize: '20px',
            background: 'var(--pixel-btn-bg)',
            color: 'var(--pixel-text)',
            border: '2px solid var(--pixel-border)',
            borderRadius: 0,
            padding: 6,
            opacity: composerDisabled ? 0.6 : 1,
          }}
        />
      </div>
    </div>
  );
}
