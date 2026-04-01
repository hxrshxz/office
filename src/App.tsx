import { useEffect } from 'react';
import { useConfigStore } from './stores';
import { OfficeCanvas } from './engine/OfficeCanvas';
import { InspectorPanel } from './components/panels/InspectorPanel';
import { ChatPanel } from './components/chat/ChatPanel';
import { TimelinePanel } from './components/timeline/TimelinePanel';
import { SettingsPanel } from './components/settings/SettingsPanel';
import { NotificationManager } from './components/notifications/NotificationManager';
import { Toolbar } from './components/Toolbar';
import './App.css';

function App() {
  const loadFromStorage = useConfigStore((s) => s.loadFromStorage);

  useEffect(() => {
    loadFromStorage();
  }, [loadFromStorage]);

  return (
    <div className="app">
      <OfficeCanvas />
      <Toolbar />
      <InspectorPanel />
      <ChatPanel />
      <TimelinePanel />
      <SettingsPanel />
      <NotificationManager />
    </div>
  );
}

export default App;
