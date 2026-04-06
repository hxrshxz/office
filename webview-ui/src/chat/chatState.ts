export type ChatChannel = 'global' | 'room';

export interface ChatMessage {
  type: 'chatMessage';
  channel: ChatChannel;
  authorId: string;
  authorLabel: string;
  text: string;
  roomId?: string;
}

export interface ChatPanelState {
  isOpen: boolean;
  unreadCount: number;
  activeChannel: ChatChannel;
  messagesByChannel: {
    global: Omit<ChatMessage, 'type'>[];
    room: Omit<ChatMessage, 'type'>[];
  };
}

type ChatPanelAction =
  | { type: 'setOpen'; isOpen: boolean }
  | { type: 'setChannel'; channel: ChatChannel };

export function createChatPanelState(): ChatPanelState {
  return {
    isOpen: false,
    unreadCount: 0,
    activeChannel: 'global',
    messagesByChannel: {
      global: [],
      room: [],
    },
  };
}

export function applyChatMessage(state: ChatPanelState, message: ChatMessage): ChatPanelState {
  const nextMessage = {
    channel: message.channel,
    authorId: message.authorId,
    authorLabel: message.authorLabel,
    text: message.text,
    ...(message.roomId ? { roomId: message.roomId } : {}),
  };
  return {
    ...state,
    unreadCount: state.isOpen ? 0 : state.unreadCount + 1,
    messagesByChannel: {
      ...state.messagesByChannel,
      [message.channel]: [...state.messagesByChannel[message.channel], nextMessage],
    },
  };
}

export function reduceChatPanelState(
  state: ChatPanelState,
  action: ChatPanelAction,
): ChatPanelState {
  if (action.type === 'setOpen') {
    return {
      ...state,
      isOpen: action.isOpen,
      unreadCount: action.isOpen ? 0 : state.unreadCount,
    };
  }
  return {
    ...state,
    activeChannel: action.channel,
  };
}
