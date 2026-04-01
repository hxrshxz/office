import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAgentStore } from '../stores';

function formatUSD(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function CostTracker() {
  const agents = useAgentStore((s) => s.agents);
  const [expanded, setExpanded] = useState(false);

  const { totalCents, agentCosts } = useMemo(() => {
    const list = Object.values(agents);
    let total = 0;
    const costs: { id: string; name: string; costCents: number }[] = [];

    for (const agent of list) {
      total += agent.costCents;
      if (agent.costCents > 0) {
        costs.push({
          id: agent.id,
          name: agent.name,
          costCents: agent.costCents,
        });
      }
    }

    costs.sort((a, b) => b.costCents - a.costCents);
    return { totalCents: total, agentCosts: costs };
  }, [agents]);

  // Don't render if there are no costs to show
  if (totalCents === 0 && agentCosts.length === 0) {
    return null;
  }

  return (
    <div className="fixed bottom-4 left-4 z-30">
      <motion.div
        layout
        className="bg-gray-900/90 backdrop-blur-md border border-gray-700/50 rounded-xl shadow-xl overflow-hidden"
      >
        {/* Summary bar — always visible */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-2 px-4 py-2.5 w-full text-left hover:bg-gray-800/50 transition-colors"
        >
          <svg
            className="w-4 h-4 text-green-400 shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1"
            />
          </svg>
          <span className="text-sm font-medium text-gray-200">
            Total: {formatUSD(totalCents)}
          </span>
          <svg
            className={`w-3.5 h-3.5 text-gray-500 transition-transform ml-auto ${
              expanded ? 'rotate-180' : ''
            }`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M5 15l7-7 7 7"
            />
          </svg>
        </button>

        {/* Per-agent breakdown */}
        <AnimatePresence>
          {expanded && agentCosts.length > 0 && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="border-t border-gray-700/50"
            >
              <div className="px-4 py-2 space-y-1.5 max-h-48 overflow-y-auto">
                {agentCosts.map((ac) => (
                  <div
                    key={ac.id}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="text-gray-400 truncate max-w-[140px]">
                      {ac.name}
                    </span>
                    <span className="text-gray-300 font-mono ml-3">
                      {formatUSD(ac.costCents)}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
