import { motion, AnimatePresence } from 'framer-motion';
import { useUIStore } from '../../stores';
import { ConnectionSettings } from './ConnectionSettings';
import { ApiKeyManager } from './ApiKeyManager';
import { SoundSettings } from './SoundSettings';
import { startDemo, stopDemo } from '../../demo/DemoEngine';

export function SettingsPanel() {
  const settingsOpen = useUIStore((s) => s.settingsOpen);
  const setSettingsOpen = useUIStore((s) => s.setSettingsOpen);
  const demoMode = useUIStore((s) => s.demoMode);
  const setDemoMode = useUIStore((s) => s.setDemoMode);

  function handleDemoToggle() {
    if (demoMode) {
      stopDemo();
      setDemoMode(false);
    } else {
      setDemoMode(true);
      startDemo();
    }
  }

  return (
    <AnimatePresence>
      {settingsOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSettingsOpen(false)}
          />

          {/* Panel */}
          <motion.div
            className="fixed right-0 top-0 h-full w-full max-w-md bg-gray-900/95 backdrop-blur-md border-l border-gray-700/50 z-50 flex flex-col shadow-2xl"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700/50">
              <h2 className="text-lg font-semibold text-gray-100">Settings</h2>
              <button
                onClick={() => setSettingsOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-200 hover:bg-gray-700/50 transition-colors"
                aria-label="Close settings"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
              {/* Connection Section */}
              <section>
                <ConnectionSettings />
              </section>

              <hr className="border-gray-700/50" />

              {/* API Keys Section */}
              <section>
                <ApiKeyManager />
              </section>

              <hr className="border-gray-700/50" />

              {/* Sound & Notifications Section */}
              <section>
                <SoundSettings />
              </section>

              <hr className="border-gray-700/50" />

              {/* Demo Mode Section */}
              <section className="space-y-4">
                <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">
                  Demo Mode
                </h3>

                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="text-sm text-gray-200">Simulated agents</span>
                    <p className="text-xs text-gray-500">
                      Spawn AI agents with simulated activity for testing
                    </p>
                  </div>
                  <button
                    role="switch"
                    aria-checked={demoMode}
                    onClick={handleDemoToggle}
                    className={`relative w-11 h-6 rounded-full transition-colors ${
                      demoMode ? 'bg-blue-600' : 'bg-gray-600'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                        demoMode ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </label>

                {demoMode && (
                  <motion.p
                    className="text-xs text-blue-400/80 bg-blue-900/20 rounded-lg px-3 py-2"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                  >
                    Demo mode is active. Simulated agents are working in the office.
                  </motion.p>
                )}
              </section>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
