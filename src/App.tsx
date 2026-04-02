import { useEffect } from 'react';
import { useConfigStore, useUIStore } from './stores';
import { startDemo, stopDemo } from './demo';
import { OfficeCanvas } from './engine/OfficeCanvas';
import { InspectorPanel } from './components/panels/InspectorPanel';
import { ChatPanel } from './components/chat/ChatPanel';
import { TimelinePanel } from './components/timeline/TimelinePanel';
import { SettingsPanel } from './components/settings/SettingsPanel';
import { NotificationManager } from './components/notifications/NotificationManager';
import { CostTracker } from './components/CostTracker';
import { Toolbar } from './components/Toolbar';
import './App.css';

function App() {
  const loadFromStorage = useConfigStore((s) => s.loadFromStorage);
  const demoMode = useUIStore((s) => s.demoMode);
  const setDemoMode = useUIStore((s) => s.setDemoMode);

  useEffect(() => {
    loadFromStorage();
    // Auto-start demo mode on first load
    setDemoMode(true);
  }, [loadFromStorage, setDemoMode]);

  // Start/stop demo engine when demoMode toggles
  useEffect(() => {
    if (demoMode) {
      startDemo();
    } else {
      stopDemo();
    }
    return () => {
      stopDemo();
    };
  }, [demoMode]);

  return (
    <div className="app">
      <OfficeCanvas />
      <Toolbar />
      <InspectorPanel />
      <ChatPanel />
      <TimelinePanel />
      <SettingsPanel />
      <NotificationManager />
      <CostTracker />
    </div>
  );
}

export default App;
