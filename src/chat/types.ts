export type ChatChannel = 'global' | 'room';

export interface ChatEnvelope {
  channel: ChatChannel;
  text: string;
  authorId: string;
  authorLabel: string;
  roomId?: string;
}

export interface ChatMessage extends ChatEnvelope {
  type: 'chatMessage';
}

export interface SendChatMessage {
  type: 'sendChatMessage';
  channel: ChatChannel;
  text: string;
}
