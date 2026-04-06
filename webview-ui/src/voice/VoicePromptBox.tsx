import type { VoiceInputState } from './voiceInputState.js';
import { selectTranscriptReview } from './voiceInputState.js';

interface VoicePromptBoxProps {
  state: VoiceInputState;
  selectedAgentId: number | null;
  enabled: boolean;
  onRequestTranscription: () => void;
  onTranscriptChange: (transcript: string) => void;
  onSend: () => void;
  onCancel: () => void;
}

export function VoicePromptBox({
  state,
  selectedAgentId,
  enabled,
  onRequestTranscription,
  onTranscriptChange,
  onSend,
  onCancel,
}: VoicePromptBoxProps) {
  if (!enabled) {
    return null;
  }

  const review = selectTranscriptReview(state);
  const isRequesting = state.mode === 'requesting';
  const isOpen = isRequesting || review.isReviewing;

  return (
    <div
      style={{
        position: 'absolute',
        right: 10,
        bottom: 58,
        zIndex: 'var(--pixel-controls-z)',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        minWidth: 300,
        maxWidth: 360,
        background: 'var(--pixel-bg)',
        border: '2px solid var(--pixel-border)',
        boxShadow: 'var(--pixel-shadow)',
        padding: '6px 8px',
      }}
    >
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
      >
        <div style={{ fontSize: '18px', color: 'var(--pixel-text-dim)' }}>Voice Prompt</div>
        <button
          onClick={onRequestTranscription}
          disabled={selectedAgentId === null || isOpen}
          title={selectedAgentId === null ? 'Select an agent first' : 'Start voice prompt review'}
          style={{
            padding: '4px 8px',
            fontSize: '18px',
            background:
              selectedAgentId === null || isOpen ? 'var(--pixel-btn-bg)' : 'var(--pixel-active-bg)',
            color: 'var(--pixel-text)',
            border: '1px solid var(--pixel-border)',
            borderRadius: 0,
            cursor: selectedAgentId === null || isOpen ? 'default' : 'pointer',
            opacity: selectedAgentId === null ? 0.6 : 1,
          }}
        >
          Mic
        </button>
      </div>

      {!isOpen && (
        <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>
          {selectedAgentId === null
            ? 'Select an agent, then start a reviewed voice prompt.'
            : `Selected agent: ${selectedAgentId}`}
        </div>
      )}

      {isRequesting && (
        <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)', lineHeight: 1.3 }}>
          Waiting for a transcript from the local Handy speech bridge.
        </div>
      )}

      {review.isReviewing && (
        <>
          <div style={{ fontSize: '16px', color: 'var(--pixel-text-dim)' }}>
            Review and edit before sending to agent {selectedAgentId ?? '...'}.
          </div>
          <textarea
            autoFocus
            value={review.transcript}
            onChange={(event) => onTranscriptChange(event.target.value)}
            placeholder="Transcript review..."
            rows={4}
            style={{
              width: '100%',
              resize: 'vertical',
              background: 'var(--pixel-btn-bg)',
              border: '1px solid var(--pixel-border)',
              borderRadius: 0,
              padding: '6px 8px',
              color: 'var(--pixel-text)',
              fontSize: '18px',
              outline: 'none',
              fontFamily: 'FS Pixel Sans, sans-serif',
              minHeight: 92,
            }}
          />
          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
            <button
              onClick={onCancel}
              style={{
                padding: '4px 8px',
                fontSize: '18px',
                background: 'transparent',
                color: 'var(--pixel-text-dim)',
                border: '1px solid var(--pixel-border)',
                borderRadius: 0,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              onClick={onSend}
              disabled={!review.canSend || selectedAgentId === null}
              style={{
                padding: '4px 10px',
                fontSize: '18px',
                background: review.canSend ? 'var(--pixel-accent)' : 'var(--pixel-btn-bg)',
                color: 'var(--pixel-agent-text)',
                border: '1px solid var(--pixel-border)',
                borderRadius: 0,
                cursor: review.canSend && selectedAgentId !== null ? 'pointer' : 'default',
                opacity: review.canSend && selectedAgentId !== null ? 1 : 0.65,
              }}
            >
              Send
            </button>
          </div>
        </>
      )}
    </div>
  );
}
