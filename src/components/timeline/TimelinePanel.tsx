import { useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUIStore, useAgentStore, useActivityStore } from '../../stores';
import type { ActivityLogEntry } from '../../types';

// ── Constants ────────────────────────────────────────────────

const LANE_HEIGHT = 40;
const LANE_GAP = 4;
const PIXELS_PER_SECOND = 8;
const BLOCK_MIN_WIDTH = 16;
const HEADER_WIDTH = 140;

const TYPE_COLORS: Record<ActivityLogEntry['type'], string> = {
  tool_call: '#3b82f6',  // blue-500
  message: '#6b7280',    // gray-500
  state_change: '#eab308', // yellow-500
  error: '#ef4444',       // red-500
};

// ── Helpers ──────────────────────────────────────────────────

function formatTimeAxis(ts: number, origin: number): string {
  const secs = Math.floor((ts - origin) / 1000);
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ── TimelinePanel ────────────────────────────────────────────

export function TimelinePanel() {
  const isOpen = useUIStore((s) => s.timelineOpen);
  const agents = useAgentStore((s) => s.agents);
  const entries = useActivityStore((s) => s.entries);
  const scrollRef = useRef<HTMLDivElement>(null);

  const agentList = useMemo(() => Object.values(agents), [agents]);

  // Compute timeline bounds
  const { origin, totalWidth, tickMarks } = useMemo(() => {
    if (entries.length === 0) {
      const now = Date.now();
      return { origin: now, totalWidth: 600, tickMarks: [] as number[] };
    }

    const timestamps = entries.map((e) => e.timestamp);
    const earliest = Math.min(...timestamps);
    const latest = Math.max(
      ...timestamps.map((t) => t + 1000),
      ...entries
        .filter((e) => e.duration)
        .map((e) => e.timestamp + (e.duration ?? 0)),
    );
    const durationMs = latest - earliest;
    const width = Math.max(600, (durationMs / 1000) * PIXELS_PER_SECOND + 200);

    // Generate tick marks every 10 seconds
    const ticks: number[] = [];
    for (let t = earliest; t <= latest + 10000; t += 10000) {
      ticks.push(t);
    }

    return { origin: earliest, totalWidth: width, tickMarks: ticks };
  }, [entries]);

  // Group entries by agent
  const entriesByAgent = useMemo(() => {
    const map: Record<string, ActivityLogEntry[]> = {};
    for (const entry of entries) {
      if (!map[entry.agentId]) map[entry.agentId] = [];
      map[entry.agentId].push(entry);
    }
    return map;
  }, [entries]);

  const panelHeight = Math.max(
    180,
    agentList.length * (LANE_HEIGHT + LANE_GAP) + 60,
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="timeline"
          initial={{ y: '100%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 300 }}
          className="fixed bottom-0 left-0 right-0 z-30 bg-gray-900/90 backdrop-blur-md border-t border-gray-700/50"
          style={{ height: `${panelHeight}px` }}
        >
          {/* Header bar */}
          <div className="flex items-center justify-between px-4 h-8 border-b border-gray-700/40">
            <span className="text-xs font-medium text-gray-400 uppercase tracking-wider">
              Timeline
            </span>
            <button
              onClick={() => useUIStore.getState().setTimelineOpen(false)}
              className="flex items-center justify-center w-6 h-6 rounded text-gray-500 hover:text-gray-200 hover:bg-gray-700/40 transition-colors"
              title="Close timeline"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Body: fixed labels + scrollable timeline */}
          <div className="flex h-[calc(100%-32px)]">
            {/* Agent labels (fixed left column) */}
            <div
              className="shrink-0 border-r border-gray-700/40 overflow-hidden"
              style={{ width: `${HEADER_WIDTH}px` }}
            >
              {/* Spacer for time axis */}
              <div className="h-6 border-b border-gray-700/30" />
              {agentList.map((agent) => (
                <div
                  key={agent.id}
                  className="flex items-center gap-2 px-3 border-b border-gray-700/20"
                  style={{ height: `${LANE_HEIGHT + LANE_GAP}px` }}
                >
                  <div
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      agent.state === 'errored'
                        ? 'bg-red-400'
                        : agent.state === 'typing'
                          ? 'bg-emerald-400'
                          : 'bg-gray-500'
                    }`}
                  />
                  <span className="text-xs text-gray-300 truncate">
                    {agent.name}
                  </span>
                </div>
              ))}
            </div>

            {/* Scrollable timeline area */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-x-auto overflow-y-hidden"
            >
              <div
                className="relative"
                style={{
                  width: `${totalWidth}px`,
                  height: '100%',
                }}
              >
                {/* Time axis */}
                <div className="sticky top-0 h-6 border-b border-gray-700/30 bg-gray-900/80">
                  {tickMarks.map((tick) => {
                    const x =
                      ((tick - origin) / 1000) * PIXELS_PER_SECOND;
                    return (
                      <span
                        key={tick}
                        className="absolute text-[10px] text-gray-600 top-1"
                        style={{ left: `${x}px` }}
                      >
                        {formatTimeAxis(tick, origin)}
                      </span>
                    );
                  })}
                </div>

                {/* Lanes */}
                {agentList.map((agent, laneIdx) => {
                  const agentEntries = entriesByAgent[agent.id] ?? [];
                  const laneY = 24 + laneIdx * (LANE_HEIGHT + LANE_GAP);

                  return (
                    <div
                      key={agent.id}
                      className="absolute left-0 right-0 border-b border-gray-700/15"
                      style={{
                        top: `${laneY}px`,
                        height: `${LANE_HEIGHT + LANE_GAP}px`,
                      }}
                    >
                      {agentEntries.map((entry) => {
                        const x =
                          ((entry.timestamp - origin) / 1000) *
                          PIXELS_PER_SECOND;
                        const w =
                          entry.type === 'state_change'
                            ? 8
                            : entry.duration
                              ? Math.max(
                                  BLOCK_MIN_WIDTH,
                                  (entry.duration / 1000) * PIXELS_PER_SECOND,
                                )
                              : BLOCK_MIN_WIDTH;

                        const isCircle = entry.type === 'state_change';

                        return isCircle ? (
                          <div
                            key={entry.id}
                            className="absolute rounded-full"
                            style={{
                              left: `${x}px`,
                              top: `${(LANE_HEIGHT - 8) / 2}px`,
                              width: '8px',
                              height: '8px',
                              backgroundColor: TYPE_COLORS[entry.type],
                            }}
                            title={`${entry.description} (${new Date(entry.timestamp).toLocaleTimeString()})`}
                          />
                        ) : (
                          <div
                            key={entry.id}
                            className="absolute rounded-sm cursor-default flex items-center overflow-hidden"
                            style={{
                              left: `${x}px`,
                              top: `${(LANE_HEIGHT - 20) / 2}px`,
                              width: `${w}px`,
                              height: '20px',
                              backgroundColor: TYPE_COLORS[entry.type],
                              opacity: 0.85,
                            }}
                            title={`${entry.description} (${new Date(entry.timestamp).toLocaleTimeString()})${entry.duration ? ` — ${entry.duration}ms` : ''}`}
                          >
                            {w > 40 && (
                              <span className="text-[10px] text-white/90 px-1.5 truncate font-mono">
                                {entry.toolName ?? entry.type}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}

                {/* Empty state */}
                {agentList.length === 0 && (
                  <div className="flex items-center justify-center h-full">
                    <p className="text-sm text-gray-500">
                      No agents active
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
