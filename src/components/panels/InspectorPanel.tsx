import { motion, AnimatePresence } from 'framer-motion';
import { useAgentStore, useActivityStore } from '../../stores';
import type { AgentState, ActivityLogEntry } from '../../types';

// ── Helpers ──────────────────────────────────────────────────

const STATE_COLORS: Record<AgentState, string> = {
  idle: 'bg-gray-500',
  walking: 'bg-blue-500',
  typing: 'bg-emerald-500',
  reading: 'bg-amber-500',
  waiting: 'bg-yellow-500',
  errored: 'bg-red-500',
  finished: 'bg-green-500',
};

const ENTRY_TYPE_ICONS: Record<ActivityLogEntry['type'], string> = {
  tool_call: '\u2699',  // ⚙
  message: '\u{1F4AC}', // 💬
  state_change: '\u25CF', // ●
  error: '\u26A0',      // ⚠
};

const ENTRY_TYPE_COLORS: Record<ActivityLogEntry['type'], string> = {
  tool_call: 'text-blue-400',
  message: 'text-gray-400',
  state_change: 'text-yellow-400',
  error: 'text-red-400',
};

function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatCost(cents: number): string {
  return `$${(cents / 100).toFixed(4)}`;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

// ── StateBadge ───────────────────────────────────────────────

function StateBadge({ state }: { state: AgentState }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium text-white ${STATE_COLORS[state]}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-white/60" />
      {state}
    </span>
  );
}

// ── ActivityEntry ────────────────────────────────────────────

function ActivityEntry({ entry }: { entry: ActivityLogEntry }) {
  return (
    <div className="flex items-start gap-2 py-2 border-b border-gray-700/30 last:border-b-0">
      <span className={`text-sm mt-0.5 ${ENTRY_TYPE_COLORS[entry.type]}`}>
        {ENTRY_TYPE_ICONS[entry.type]}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-gray-200 leading-snug break-words">
          {entry.description}
        </p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-[11px] text-gray-500">
            {formatTimestamp(entry.timestamp)}
          </span>
          {entry.toolName && (
            <span className="text-[11px] px-1.5 py-px rounded bg-blue-500/20 text-blue-300 font-mono">
              {entry.toolName}
            </span>
          )}
          {entry.duration !== undefined && (
            <span className="text-[11px] text-gray-500">
              {entry.duration < 1000
                ? `${entry.duration}ms`
                : `${(entry.duration / 1000).toFixed(1)}s`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ── ContextBar ───────────────────────────────────────────────

function ContextBar({
  used,
  total,
}: {
  used: number;
  total: number;
}) {
  const pct = total > 0 ? Math.min(100, (used / total) * 100) : 0;
  const color =
    pct > 90 ? 'bg-red-500' : pct > 70 ? 'bg-amber-500' : 'bg-emerald-500';

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px] text-gray-400">
        <span>Context</span>
        <span>
          {formatTokens(used)} / {formatTokens(total)} ({pct.toFixed(0)}%)
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-gray-700/50 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ── InspectorPanel ───────────────────────────────────────────

export function InspectorPanel() {
  const selectedAgentId = useAgentStore((s) => s.selectedAgentId);
  const agents = useAgentStore((s) => s.agents);
  const selectAgent = useAgentStore((s) => s.selectAgent);
  const allEntries = useActivityStore((s) => s.entries);

  const agent = selectedAgentId ? agents[selectedAgentId] : null;
  const activityLog = selectedAgentId
    ? allEntries.filter((e) => e.agentId === selectedAgentId)
    : [];

  return (
    <AnimatePresence>
      {agent && (
        <motion.div
          key="inspector"
          initial={{ x: '100%', opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 300 }}
          className="fixed top-12 right-0 bottom-0 w-[380px] z-40 flex flex-col bg-gray-900/90 backdrop-blur-md border-l border-gray-700/50 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700/50">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 text-sm font-bold shrink-0">
                {agent.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-gray-100 truncate">
                  {agent.name}
                </h2>
                <p className="text-[11px] text-gray-500 font-mono truncate">
                  {agent.id}
                </p>
              </div>
            </div>
            <button
              onClick={() => selectAgent(null)}
              className="flex items-center justify-center w-7 h-7 rounded-md text-gray-400 hover:text-gray-100 hover:bg-gray-700/50 transition-colors"
              title="Close"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
            {/* State + Task */}
            <section className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500 uppercase tracking-wider">
                  State
                </span>
                <StateBadge state={agent.state} />
              </div>
              {agent.currentTask && (
                <div>
                  <span className="text-xs text-gray-500 uppercase tracking-wider">
                    Current Task
                  </span>
                  <p className="mt-0.5 text-sm text-gray-200 leading-relaxed">
                    {agent.currentTask}
                  </p>
                </div>
              )}
              {agent.toolInUse && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-gray-500 uppercase tracking-wider">
                    Tool
                  </span>
                  <span className="text-xs px-1.5 py-px rounded bg-blue-500/20 text-blue-300 font-mono">
                    {agent.toolInUse}
                  </span>
                </div>
              )}
            </section>

            {/* Token Usage */}
            <section className="p-3 rounded-lg bg-gray-800/50 space-y-2">
              <h3 className="text-xs text-gray-500 uppercase tracking-wider">
                Token Usage
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[11px] text-gray-500">Input</span>
                  <p className="text-sm font-medium text-gray-200">
                    {formatTokens(agent.tokenUsage.inputTokens)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-gray-500">Output</span>
                  <p className="text-sm font-medium text-gray-200">
                    {formatTokens(agent.tokenUsage.outputTokens)}
                  </p>
                </div>
              </div>
              <ContextBar
                used={agent.tokenUsage.contextUsed}
                total={agent.tokenUsage.contextWindow}
              />
            </section>

            {/* Cost */}
            <section className="flex items-center justify-between p-3 rounded-lg bg-gray-800/50">
              <span className="text-xs text-gray-500 uppercase tracking-wider">
                Cost
              </span>
              <span className="text-sm font-semibold text-emerald-400">
                {formatCost(agent.costCents)}
              </span>
            </section>

            {/* Activity Log */}
            <section>
              <h3 className="text-xs text-gray-500 uppercase tracking-wider mb-2">
                Activity Log
              </h3>
              <div className="rounded-lg bg-gray-800/40 p-2 max-h-[400px] overflow-y-auto">
                {activityLog.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-4">
                    No activity yet
                  </p>
                ) : (
                  activityLog
                    .slice()
                    .sort((a, b) => b.timestamp - a.timestamp)
                    .map((entry) => (
                      <ActivityEntry key={entry.id} entry={entry} />
                    ))
                )}
              </div>
            </section>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
