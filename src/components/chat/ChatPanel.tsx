import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useChatStore, useAgentStore } from '../../stores';
import type { ChatMessage } from '../../types';

// ── Helpers ──────────────────────────────────────────────────

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function generateId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// ── Mock Replies ─────────────────────────────────────────────

const MOCK_REPLIES = [
  'I\'m working on that now. Give me a moment to analyze the code.',
  'I\'ve found a potential issue in the configuration. Let me fix it.',
  'The build looks clean. All tests are passing.',
  'I\'ve refactored the module to improve performance. Check the diff.',
  'Looking into it — this might be a dependency conflict.',
  'Done! The changes have been applied successfully.',
  'I need a bit more context. Can you describe the expected behavior?',
  'I\'ve updated the types and added the missing interface.',
];

function getRandomReply(): string {
  return MOCK_REPLIES[Math.floor(Math.random() * MOCK_REPLIES.length)];
}

// ── MessageBubble ────────────────────────────────────────────

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-2`}>
      <div
        className={`
          max-w-[80%] px-3 py-2 rounded-xl text-sm leading-relaxed
          ${isUser
            ? 'bg-blue-500 text-white rounded-br-sm'
            : 'bg-gray-700/80 text-gray-200 rounded-bl-sm'}
        `}
      >
        <p className="whitespace-pre-wrap break-words">{message.content}</p>
        <span
          className={`block text-[10px] mt-1 ${
            isUser ? 'text-blue-200' : 'text-gray-500'
          }`}
        >
          {formatTime(message.timestamp)}
        </span>
      </div>
    </div>
  );
}

// ── ChatPanel ────────────────────────────────────────────────

export function ChatPanel() {
  const isOpen = useChatStore((s) => s.isOpen);
  const setOpen = useChatStore((s) => s.setOpen);
  const activeAgentId = useChatStore((s) => s.activeAgentId);
  const messages = useChatStore((s) => s.messages);
  const addMessage = useChatStore((s) => s.addMessage);
  const agents = useAgentStore((s) => s.agents);

  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Filter messages for the active agent
  const agentMessages = activeAgentId
    ? messages.filter((m) => m.agentId === activeAgentId)
    : [];

  const activeAgent = activeAgentId ? agents[activeAgentId] : null;

  // Auto-scroll when messages change
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [agentMessages.length]);

  // Focus input when panel opens
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  function handleSend() {
    const trimmed = input.trim();
    if (!trimmed || !activeAgentId) return;

    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
      agentId: activeAgentId,
    };
    addMessage(userMsg);
    setInput('');

    // Mock assistant reply after 1 second
    const replyAgentId = activeAgentId;
    setTimeout(() => {
      const assistantMsg: ChatMessage = {
        id: generateId(),
        role: 'assistant',
        content: getRandomReply(),
        timestamp: Date.now(),
        agentId: replyAgentId,
      };
      addMessage(assistantMsg);
    }, 1000);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <>
      {/* Toggle button — always visible */}
      <motion.button
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
        onClick={() => setOpen(!isOpen)}
        className={`
          fixed bottom-5 right-5 z-50 flex items-center justify-center
          w-12 h-12 rounded-full shadow-lg transition-colors
          ${isOpen
            ? 'bg-blue-500 text-white'
            : 'bg-gray-800/90 text-gray-300 hover:text-white border border-gray-700/50'}
        `}
        title="Toggle chat"
      >
        {isOpen ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
          </svg>
        )}
      </motion.button>

      {/* Chat panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="chat-panel"
            initial={{ y: '100%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className="fixed bottom-20 right-5 z-40 w-[360px] h-[480px] flex flex-col rounded-xl bg-gray-900/90 backdrop-blur-md border border-gray-700/50 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700/50">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                <span className="text-sm font-medium text-gray-100 truncate">
                  {activeAgent
                    ? `Chat with ${activeAgent.name}`
                    : 'No agent selected'}
                </span>
              </div>
            </div>

            {/* Messages */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto px-3 py-3"
            >
              {!activeAgentId ? (
                <div className="flex items-center justify-center h-full">
                  <p className="text-sm text-gray-500 text-center px-4">
                    Select an agent to start chatting.
                    <br />
                    Click on a character in the workspace.
                  </p>
                </div>
              ) : agentMessages.length === 0 ? (
                <div className="flex items-center justify-center h-full">
                  <p className="text-sm text-gray-500 text-center px-4">
                    No messages yet. Say hello!
                  </p>
                </div>
              ) : (
                agentMessages.map((msg) => (
                  <MessageBubble key={msg.id} message={msg} />
                ))
              )}
            </div>

            {/* Input */}
            <div className="flex items-center gap-2 px-3 py-2.5 border-t border-gray-700/50">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  activeAgentId ? 'Type a message...' : 'Select an agent first'
                }
                disabled={!activeAgentId}
                className="flex-1 px-3 py-2 rounded-lg bg-gray-800/60 border border-gray-700/50 text-sm text-gray-100 placeholder-gray-500 outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              />
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={handleSend}
                disabled={!input.trim() || !activeAgentId}
                className="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-500 text-white disabled:opacity-30 disabled:cursor-not-allowed transition-opacity"
                title="Send"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
