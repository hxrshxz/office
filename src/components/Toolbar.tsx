import { motion } from 'framer-motion';
import {
  useUIStore,
  useChatStore,
  useNotificationStore,
  useConfigStore,
} from '../stores';

// ── Icon Components ──────────────────────────────────────────

function TimelineIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="15" y2="12" />
      <line x1="3" y1="18" x2="18" y2="18" />
      <circle cx="21" cy="6" r="1.5" fill="currentColor" />
      <circle cx="15" cy="12" r="1.5" fill="currentColor" />
      <circle cx="18" cy="18" r="1.5" fill="currentColor" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 01-3.46 0" />
    </svg>
  );
}

// ── Connection Status Dot ────────────────────────────────────

function ConnectionDot() {
  const openCodeUrl = useConfigStore((s) => s.openCodeUrl);
  // Simple heuristic: if URL is set, show green; otherwise yellow
  const color = openCodeUrl ? 'bg-emerald-400' : 'bg-yellow-400';

  return (
    <span className="relative flex h-2.5 w-2.5">
      <span
        className={`absolute inline-flex h-full w-full animate-ping rounded-full ${color} opacity-40`}
      />
      <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${color}`} />
    </span>
  );
}

// ── Toolbar Button ───────────────────────────────────────────

function ToolbarButton({
  onClick,
  active,
  label,
  children,
  badge,
}: {
  onClick: () => void;
  active?: boolean;
  label: string;
  children: React.ReactNode;
  badge?: number;
}) {
  return (
    <motion.button
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.95 }}
      onClick={onClick}
      title={label}
      className={`
        relative flex items-center justify-center w-9 h-9 rounded-lg
        transition-colors duration-150
        ${active
          ? 'bg-blue-500/30 text-blue-400'
          : 'text-gray-400 hover:text-gray-100 hover:bg-gray-700/50'}
      `}
    >
      {children}
      {badge !== undefined && badge > 0 && (
        <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-[10px] font-bold text-white leading-none">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </motion.button>
  );
}

// ── Toolbar ──────────────────────────────────────────────────

export function Toolbar() {
  const timelineOpen = useUIStore((s) => s.timelineOpen);
  const setTimelineOpen = useUIStore((s) => s.setTimelineOpen);
  const settingsOpen = useUIStore((s) => s.settingsOpen);
  const setSettingsOpen = useUIStore((s) => s.setSettingsOpen);
  const chatIsOpen = useChatStore((s) => s.isOpen);
  const setChatOpen = useChatStore((s) => s.setOpen);
  const unreadCount = useNotificationStore((s) => s.unreadCount());

  return (
    <div className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between h-12 px-4 bg-gray-900/80 backdrop-blur-md border-b border-gray-700/50">
      {/* Left: App name + connection */}
      <div className="flex items-center gap-3">
        <span className="text-base font-semibold tracking-tight text-gray-100">
          Office
        </span>
        <ConnectionDot />
      </div>

      {/* Center: empty for now */}
      <div />

      {/* Right: action buttons */}
      <div className="flex items-center gap-1.5">
        <ToolbarButton
          onClick={() => setTimelineOpen(!timelineOpen)}
          active={timelineOpen}
          label="Timeline"
        >
          <TimelineIcon />
        </ToolbarButton>

        <ToolbarButton
          onClick={() => setSettingsOpen(!settingsOpen)}
          active={settingsOpen}
          label="Settings"
        >
          <SettingsIcon />
        </ToolbarButton>

        <ToolbarButton
          onClick={() => setChatOpen(!chatIsOpen)}
          active={chatIsOpen}
          label="Chat"
        >
          <ChatIcon />
        </ToolbarButton>

        <ToolbarButton
          onClick={() => {
            /* Clicking the bell could open a notifications list;
               for now it's just a badge indicator */
          }}
          label="Notifications"
          badge={unreadCount}
        >
          <BellIcon />
        </ToolbarButton>
      </div>
    </div>
  );
}
