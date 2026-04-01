import { useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNotificationStore, useConfigStore } from '../../stores';
import type { Notification } from '../../types';

// ── Constants ────────────────────────────────────────────────

const AUTO_DISMISS_MS = 5000;

const TYPE_STYLES: Record<
  Notification['type'],
  { bg: string; border: string; icon: string; iconColor: string }
> = {
  attention: {
    bg: 'bg-yellow-500/10',
    border: 'border-yellow-500/30',
    icon: '\u26A0',     // ⚠
    iconColor: 'text-yellow-400',
  },
  finished: {
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/30',
    icon: '\u2714',     // ✔
    iconColor: 'text-emerald-400',
  },
  error: {
    bg: 'bg-red-500/10',
    border: 'border-red-500/30',
    icon: '\u2718',     // ✘
    iconColor: 'text-red-400',
  },
};

// ── Sound via Web Audio API ──────────────────────────────────

let audioCtx: AudioContext | null = null;

function playNotificationBeep() {
  try {
    if (!audioCtx) {
      audioCtx = new AudioContext();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);

    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 0.3);
  } catch {
    // Silently ignore — browser may block AudioContext
  }
}

// ── Desktop Notifications ────────────────────────────────────

function requestDesktopPermission() {
  if (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'default'
  ) {
    Notification.requestPermission();
  }
}

function sendDesktopNotification(title: string, body: string) {
  if (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    new Notification(title, { body, icon: '/favicon.ico' });
  }
}

// ── Single Toast ─────────────────────────────────────────────

function Toast({
  notification,
  onDismiss,
}: {
  notification: Notification;
  onDismiss: (id: string) => void;
}) {
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const style = TYPE_STYLES[notification.type];

  useEffect(() => {
    timerRef.current = setTimeout(() => {
      onDismiss(notification.id);
    }, AUTO_DISMISS_MS);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [notification.id, onDismiss]);

  return (
    <motion.div
      layout
      initial={{ x: 80, opacity: 0, scale: 0.95 }}
      animate={{ x: 0, opacity: 1, scale: 1 }}
      exit={{ x: 80, opacity: 0, scale: 0.95 }}
      transition={{ type: 'spring', damping: 25, stiffness: 300 }}
      className={`
        flex items-start gap-2.5 w-[320px] p-3 rounded-xl border
        backdrop-blur-md shadow-lg cursor-pointer
        ${style.bg} ${style.border}
      `}
      onClick={() => onDismiss(notification.id)}
    >
      <span className={`text-lg leading-none ${style.iconColor}`}>
        {style.icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-100 leading-snug">
          {notification.message}
        </p>
        <span className="text-[11px] text-gray-500 mt-0.5 block">
          Agent: {notification.agentId}
        </span>
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDismiss(notification.id);
        }}
        className="text-gray-500 hover:text-gray-300 transition-colors shrink-0"
        title="Dismiss"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </button>
    </motion.div>
  );
}

// ── NotificationManager ──────────────────────────────────────

export function NotificationManager() {
  const notifications = useNotificationStore((s) => s.notifications);
  const markRead = useNotificationStore((s) => s.markRead);
  const soundEnabled = useConfigStore((s) => s.soundEnabled);
  const desktopNotifications = useConfigStore((s) => s.desktopNotifications);

  // Track which notifications we've already handled
  const handledIds = useRef<Set<string>>(new Set());

  // Request desktop permission on mount
  useEffect(() => {
    if (desktopNotifications) {
      requestDesktopPermission();
    }
  }, [desktopNotifications]);

  // React to new notifications: play sound + send desktop notification
  useEffect(() => {
    for (const n of notifications) {
      if (handledIds.current.has(n.id)) continue;
      handledIds.current.add(n.id);

      // Play beep
      if (soundEnabled) {
        playNotificationBeep();
      }

      // Desktop notification
      if (desktopNotifications) {
        const title =
          n.type === 'error'
            ? 'Error'
            : n.type === 'finished'
              ? 'Task Complete'
              : 'Attention Needed';
        sendDesktopNotification(title, n.message);
      }
    }
  }, [notifications, soundEnabled, desktopNotifications]);

  const handleDismiss = useCallback(
    (id: string) => {
      markRead(id);
    },
    [markRead],
  );

  // Show only unread notifications as toasts (max 5)
  const unread = notifications.filter((n) => !n.read).slice(0, 5);

  return (
    <div className="fixed top-14 right-4 z-[60] flex flex-col gap-2 pointer-events-none">
      <AnimatePresence mode="popLayout">
        {unread.map((n) => (
          <div key={n.id} className="pointer-events-auto">
            <Toast notification={n} onDismiss={handleDismiss} />
          </div>
        ))}
      </AnimatePresence>
    </div>
  );
}
