import { useEffect, useRef, useState } from 'react';

import type { CollabConfig } from '../collab/types.js';
import type { WorkspaceFolder } from '../hooks/useExtensionMessages.js';
import { vscode } from '../vscodeApi.js';
import { SettingsModal } from './SettingsModal.js';
import type { LiveKitSettings } from './settingsModalMessage.js';

interface BottomToolbarProps {
  isEditMode: boolean;
  onOpenAgent: () => void;
  onToggleEditMode: () => void;
  isDebugMode: boolean;
  onToggleDebugMode: () => void;
  alwaysShowOverlay: boolean;
  onToggleAlwaysShowOverlay: () => void;
  workspaceFolders: WorkspaceFolder[];
  externalAssetDirectories: string[];
  collabConfig?: CollabConfig;
  livekitConfig?: LiveKitSettings;
  watchAllSessions: boolean;
  onToggleWatchAllSessions: () => void;
  subagentDisplay: string;
  onSubagentDisplayChange: (mode: string) => void;
  collabAvailable?: boolean;
  collabOpen?: boolean;
  onToggleCollab?: () => void;
  chatAvailable?: boolean;
  chatOpen?: boolean;
  chatUnreadCount?: number;
  onToggleChat?: () => void;
  inCall?: boolean;
  callStatus?: 'idle' | 'waiting-for-launch' | 'connecting' | 'joined' | 'error';
  callRoomName?: string | null;
  callError?: string | null;
  onJoinCall?: () => void;
  onLeaveCall?: () => void;
}

const panelStyle: React.CSSProperties = {
  position: 'absolute',
  bottom: 10,
  left: 10,
  zIndex: 'var(--pixel-controls-z)',
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  background: 'var(--pixel-bg)',
  border: '2px solid var(--pixel-border)',
  borderRadius: 0,
  padding: '4px 6px',
  boxShadow: 'var(--pixel-shadow)',
};

const btnBase: React.CSSProperties = {
  padding: '5px 10px',
  fontSize: '24px',
  color: 'var(--pixel-text)',
  background: 'var(--pixel-btn-bg)',
  border: '2px solid transparent',
  borderRadius: 0,
  cursor: 'pointer',
};

const btnActive: React.CSSProperties = {
  ...btnBase,
  background: 'var(--pixel-active-bg)',
  border: '2px solid var(--pixel-accent)',
};

export function BottomToolbar({
  isEditMode,
  onOpenAgent,
  onToggleEditMode,
  isDebugMode,
  onToggleDebugMode,
  alwaysShowOverlay,
  onToggleAlwaysShowOverlay,
  workspaceFolders,
  externalAssetDirectories,
  collabConfig,
  livekitConfig,
  watchAllSessions,
  onToggleWatchAllSessions,
  subagentDisplay,
  onSubagentDisplayChange,
  collabAvailable = false,
  collabOpen = false,
  onToggleCollab,
  chatAvailable = false,
  chatOpen = false,
  chatUnreadCount = 0,
  onToggleChat,
  inCall = false,
  callStatus = 'idle',
  callRoomName = null,
  callError = null,
  onJoinCall,
  onLeaveCall,
}: BottomToolbarProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isFolderPickerOpen, setIsFolderPickerOpen] = useState(false);
  const [isBypassMenuOpen, setIsBypassMenuOpen] = useState(false);
  const [hoveredFolder, setHoveredFolder] = useState<number | null>(null);
  const [hoveredBypass, setHoveredBypass] = useState<number | null>(null);
  const folderPickerRef = useRef<HTMLDivElement>(null);
  const pendingBypassRef = useRef(false);

  // Close folder picker / bypass menu on outside click
  useEffect(() => {
    if (!isFolderPickerOpen && !isBypassMenuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (folderPickerRef.current && !folderPickerRef.current.contains(e.target as Node)) {
        setIsFolderPickerOpen(false);
        setIsBypassMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isFolderPickerOpen, isBypassMenuOpen]);

  const hasMultipleFolders = workspaceFolders.length > 1;

  const handleAgentClick = () => {
    setIsBypassMenuOpen(false);
    pendingBypassRef.current = false;
    if (hasMultipleFolders) {
      setIsFolderPickerOpen((v) => !v);
    } else {
      onOpenAgent();
    }
  };

  const handleAgentRightClick = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsFolderPickerOpen(false);
    setIsBypassMenuOpen((v) => !v);
  };

  const handleFolderSelect = (folder: WorkspaceFolder) => {
    setIsFolderPickerOpen(false);
    const bypassPermissions = pendingBypassRef.current;
    pendingBypassRef.current = false;
    vscode.postMessage({ type: 'openAgent', folderPath: folder.path, bypassPermissions });
  };

  const handleBypassSelect = (bypassPermissions: boolean) => {
    setIsBypassMenuOpen(false);
    if (hasMultipleFolders) {
      pendingBypassRef.current = bypassPermissions;
      setIsFolderPickerOpen(true);
    } else {
      vscode.postMessage({ type: 'openAgent', bypassPermissions });
    }
  };

  return (
    <div style={panelStyle}>
      <div ref={folderPickerRef} style={{ position: 'relative' }}>
        <button
          onClick={handleAgentClick}
          onContextMenu={handleAgentRightClick}
          onMouseEnter={() => setHovered('agent')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...btnBase,
            padding: '5px 12px',
            background:
              hovered === 'agent' || isFolderPickerOpen || isBypassMenuOpen
                ? 'var(--pixel-agent-hover-bg)'
                : 'var(--pixel-agent-bg)',
            border: '2px solid var(--pixel-agent-border)',
            color: 'var(--pixel-agent-text)',
          }}
        >
          + Agent
        </button>
        {isBypassMenuOpen && (
          <div
            style={{
              position: 'absolute',
              bottom: '100%',
              left: 0,
              marginBottom: 4,
              background: 'var(--pixel-bg)',
              border: '2px solid var(--pixel-border)',
              borderRadius: 0,
              padding: 4,
              boxShadow: 'var(--pixel-shadow)',
              minWidth: 180,
              zIndex: 'var(--pixel-controls-z)',
            }}
          >
            <button
              onClick={() => handleBypassSelect(false)}
              onMouseEnter={() => setHoveredBypass(0)}
              onMouseLeave={() => setHoveredBypass(null)}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '6px 10px',
                fontSize: '24px',
                color: 'var(--pixel-text)',
                background: hoveredBypass === 0 ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                border: 'none',
                borderRadius: 0,
                cursor: 'pointer',
              }}
            >
              Normal
            </button>
            <div style={{ height: 1, margin: '4px 0', background: 'var(--pixel-border)' }} />
            <button
              onClick={() => handleBypassSelect(true)}
              onMouseEnter={() => setHoveredBypass(1)}
              onMouseLeave={() => setHoveredBypass(null)}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '6px 10px',
                fontSize: '24px',
                color: 'var(--pixel-warning-text)',
                background: hoveredBypass === 1 ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                border: 'none',
                borderRadius: 0,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <span style={{ fontSize: '16px' }}>⚡</span> Bypass Permissions
            </button>
          </div>
        )}
        {isFolderPickerOpen && (
          <div
            style={{
              position: 'absolute',
              bottom: '100%',
              left: 0,
              marginBottom: 4,
              background: 'var(--pixel-bg)',
              border: '2px solid var(--pixel-border)',
              borderRadius: 0,
              boxShadow: 'var(--pixel-shadow)',
              minWidth: 160,
              zIndex: 'var(--pixel-controls-z)',
            }}
          >
            {workspaceFolders.map((folder, i) => (
              <button
                key={folder.path}
                onClick={() => handleFolderSelect(folder)}
                onMouseEnter={() => setHoveredFolder(i)}
                onMouseLeave={() => setHoveredFolder(null)}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '6px 10px',
                  fontSize: '22px',
                  color: 'var(--pixel-text)',
                  background: hoveredFolder === i ? 'var(--pixel-btn-hover-bg)' : 'transparent',
                  border: 'none',
                  borderRadius: 0,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {folder.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        onClick={onToggleEditMode}
        onMouseEnter={() => setHovered('edit')}
        onMouseLeave={() => setHovered(null)}
        style={
          isEditMode
            ? { ...btnActive }
            : {
                ...btnBase,
                background: hovered === 'edit' ? 'var(--pixel-btn-hover-bg)' : btnBase.background,
              }
        }
        title="Edit office layout"
      >
        Layout
      </button>
      {collabAvailable && onToggleCollab ? (
        <button
          onClick={onToggleCollab}
          onMouseEnter={() => setHovered('collab')}
          onMouseLeave={() => setHovered(null)}
          style={
            collabOpen
              ? { ...btnActive }
              : {
                  ...btnBase,
                  background:
                    hovered === 'collab' ? 'var(--pixel-btn-hover-bg)' : btnBase.background,
                }
          }
          title="Collaboration"
        >
          Collab
        </button>
      ) : null}
      {chatAvailable && onToggleChat ? (
        <button
          onClick={onToggleChat}
          onMouseEnter={() => setHovered('chat')}
          onMouseLeave={() => setHovered(null)}
          style={
            chatOpen
              ? { ...btnActive }
              : {
                  ...btnBase,
                  background: hovered === 'chat' ? 'var(--pixel-btn-hover-bg)' : btnBase.background,
                }
          }
          title="Chat"
        >
          Chat{chatUnreadCount > 0 ? ` (${chatUnreadCount})` : ''}
        </button>
      ) : null}
      {onJoinCall && onLeaveCall ? (
        <button
          onClick={
            inCall
              ? onLeaveCall
              : callStatus === 'idle' || callStatus === 'error'
                ? onJoinCall
                : undefined
          }
          onMouseEnter={() => setHovered('call')}
          onMouseLeave={() => setHovered(null)}
          style={
            inCall
              ? { ...btnActive, border: '2px solid var(--pixel-green)' }
              : {
                  ...btnBase,
                  background: hovered === 'call' ? 'var(--pixel-btn-hover-bg)' : btnBase.background,
                  opacity: callStatus === 'idle' || callStatus === 'error' ? 1 : 0.6,
                  cursor: callStatus === 'idle' || callStatus === 'error' ? 'pointer' : 'default',
                }
          }
          title={
            callError
              ? `Call error: ${callError}`
              : callStatus === 'waiting-for-launch'
                ? 'Opening browser companion'
                : callStatus === 'connecting'
                  ? 'Connecting browser companion'
                  : inCall
                    ? callRoomName
                      ? `Leave call (${callRoomName})`
                      : 'Leave call'
                    : callRoomName
                      ? `Join call in room ${callRoomName}`
                      : 'Join call'
          }
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {inCall && (
              <span
                style={{
                  width: 6,
                  height: 6,
                  background: 'var(--pixel-green)',
                  display: 'inline-block',
                  flexShrink: 0,
                }}
              />
            )}
            {inCall
              ? 'Leave'
              : callStatus === 'waiting-for-launch'
                ? 'Launching'
                : callStatus === 'connecting'
                  ? 'Connecting'
                  : 'Call'}
          </span>
        </button>
      ) : null}
      <div style={{ position: 'relative' }}>
        <button
          onClick={() => setIsSettingsOpen((v) => !v)}
          onMouseEnter={() => setHovered('settings')}
          onMouseLeave={() => setHovered(null)}
          style={
            isSettingsOpen
              ? { ...btnActive }
              : {
                  ...btnBase,
                  background:
                    hovered === 'settings' ? 'var(--pixel-btn-hover-bg)' : btnBase.background,
                }
          }
          title="Settings"
        >
          Settings
        </button>
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          isDebugMode={isDebugMode}
          onToggleDebugMode={onToggleDebugMode}
          alwaysShowOverlay={alwaysShowOverlay}
          onToggleAlwaysShowOverlay={onToggleAlwaysShowOverlay}
          externalAssetDirectories={externalAssetDirectories}
          collabConfig={collabConfig}
          livekitConfig={livekitConfig}
          watchAllSessions={watchAllSessions}
          onToggleWatchAllSessions={onToggleWatchAllSessions}
          subagentDisplay={subagentDisplay}
          onSubagentDisplayChange={onSubagentDisplayChange}
        />
      </div>
    </div>
  );
}
