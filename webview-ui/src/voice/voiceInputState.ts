export interface VoicePromptMessage {
  type: 'sendInput';
  id: number;
  text: string;
}

export interface VoiceInputState {
  mode: 'idle' | 'requesting' | 'review';
  transcript: string;
}

export interface VoiceTranscriptReview {
  isReviewing: boolean;
  transcript: string;
  canSend: boolean;
}

export type VoiceInputAction =
  | { type: 'startTranscription' }
  | { type: 'transcriptReceived'; transcript: string }
  | { type: 'transcriptEdited'; transcript: string }
  | { type: 'clearTranscript' }
  | { type: 'sendTranscript'; agentId: number };

export type VoiceInputEffect =
  | {
      type: 'sendPrompt';
      message: VoicePromptMessage;
    }
  | { type: 'requestTranscription' }
  | null;

export interface VoiceInputResult {
  state: VoiceInputState;
  effect: VoiceInputEffect;
}

export function createVoiceInputState(): VoiceInputState {
  return {
    mode: 'idle',
    transcript: '',
  };
}

export function selectTranscriptReview(state: VoiceInputState): VoiceTranscriptReview {
  return {
    isReviewing: state.mode === 'review',
    transcript: state.mode === 'review' ? state.transcript : '',
    canSend: state.mode === 'review' && state.transcript.trim().length > 0,
  };
}

export function reduceVoiceInputState(
  state: VoiceInputState,
  action: VoiceInputAction,
): VoiceInputResult {
  if (action.type === 'startTranscription') {
    return {
      state: {
        mode: 'requesting',
        transcript: '',
      },
      effect: { type: 'requestTranscription' },
    };
  }

  if (action.type === 'transcriptReceived') {
    return {
      state: {
        mode: 'review',
        transcript: action.transcript,
      },
      effect: null,
    };
  }

  if (action.type === 'transcriptEdited') {
    if (state.mode !== 'review') {
      return { state, effect: null };
    }
    return {
      state: {
        ...state,
        transcript: action.transcript,
      },
      effect: null,
    };
  }

  if (action.type === 'clearTranscript') {
    return {
      state: createVoiceInputState(),
      effect: null,
    };
  }

  if (action.type === 'sendTranscript') {
    const text = state.transcript.trim();
    if (state.mode !== 'review' || text.length === 0) {
      return { state, effect: null };
    }
    return {
      state: createVoiceInputState(),
      effect: {
        type: 'sendPrompt',
        message: {
          type: 'sendInput',
          id: action.agentId,
          text,
        },
      },
    };
  }

  return { state, effect: null };
}
