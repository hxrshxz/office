import React, { useState } from 'react';

import type { CollabConfig } from '../collab/types.js';
import { isSoundEnabled, setSoundEnabled } from '../notificationSound.js';
import { vscode } from '../vscodeApi.js';
import { buildSettingsMessage, type LiveKitSettings } from './settingsModalMessage.js';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDebugMode: boolean;
  onToggleDebugMode: () => void;
  alwaysShowOverlay: boolean;
  onToggleAlwaysShowOverlay: () => void;
  externalAssetDirectories: string[];
  collabConfig?: CollabConfig;
  livekitConfig?: LiveKitSettings;
  watchAllSessions: boolean;
  onToggleWatchAllSessions: () => void;
  subagentDisplay: string;
  onSubagentDisplayChange: (mode: string) => void;
}

const menuItemBase: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  width: '100%',
  padding: '6px 10px',
  fontSize: '24px',
  color: 'rgba(255, 255, 255, 0.8)',
  background: 'transparent',
  border: 'none',
  borderRadius: 0,
  cursor: 'pointer',
  textAlign: 'left',
};

export function SettingsModal({
  isOpen,
  onClose,
  isDebugMode,
  onToggleDebugMode,
  alwaysShowOverlay,
  onToggleAlwaysShowOverlay,
  externalAssetDirectories,
  collabConfig,
  livekitConfig,
  watchAllSessions,
  onToggleWatchAllSessions,
  subagentDisplay,
  onSubagentDisplayChange,
}: SettingsModalProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [soundLocal, setSoundLocal] = useState(isSoundEnabled);
  const [collabMode, setCollabMode] = useState<'local' | 'internet'>(collabConfig?.mode ?? 'local');
  const [collabBackendUrl, setCollabBackendUrl] = useState(collabConfig?.backendUrl ?? '');
  const [livekitApiKey, setLivekitApiKey] = useState(livekitConfig?.manual?.apiKey ?? '');
  const [livekitApiSecret, setLivekitApiSecret] = useState(livekitConfig?.manual?.apiSecret ?? '');
  const [livekitServerUrl, setLivekitServerUrl] = useState(
    livekitConfig?.manual?.serverUrl ?? livekitConfig?.serverUrl ?? '',
  );

  const postSettings = (
    nextCollab: CollabConfig,
    nextLiveKit: { apiKey: string; apiSecret: string; serverUrl: string },
  ) => {
    vscode.postMessage(
      buildSettingsMessage(nextCollab, {
        manual: {
          apiKey: nextLiveKit.apiKey.trim(),
          apiSecret: nextLiveKit.apiSecret.trim(),
          serverUrl: nextLiveKit.serverUrl.trim(),
        },
      }),
    );
  };

  const liveKitStatusLabel =
    livekitConfig?.configured === true
      ? livekitConfig.source === 'setup-token'
        ? 'Configured via setup token'
        : 'Manual config'
      : 'Not configured';

  if (!isOpen) return null;

  return (
    <>
      {/* Dark backdrop — click to close */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          background: 'rgba(0, 0, 0, 0.5)',
          zIndex: 49,
        }}
      />
      {/* Centered modal */}
      <div
        style={{
          position: 'fixed',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          zIndex: 50,
          background: 'var(--pixel-bg)',
          border: '2px solid var(--pixel-border)',
          borderRadius: 0,
          padding: '4px',
          boxShadow: 'var(--pixel-shadow)',
          minWidth: 200,
        }}
      >
        {/* Header with title and X button */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '4px 10px',
            borderBottom: '1px solid var(--pixel-border)',
            marginBottom: '4px',
          }}
        >
          <span style={{ fontSize: '24px', color: 'rgba(255, 255, 255, 0.9)' }}>Settings</span>
          <button
            onClick={onClose}
            onMouseEnter={() => setHovered('close')}
            onMouseLeave={() => setHovered(null)}
            style={{
              background: hovered === 'close' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
              border: 'none',
              borderRadius: 0,
              color: 'rgba(255, 255, 255, 0.6)',
              fontSize: '24px',
              cursor: 'pointer',
              padding: '0 4px',
              lineHeight: 1,
            }}
          >
            X
          </button>
        </div>
        {/* Menu items */}
        <button
          onClick={() => {
            vscode.postMessage({ type: 'openSessionsFolder' });
            onClose();
          }}
          onMouseEnter={() => setHovered('sessions')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...menuItemBase,
            background: hovered === 'sessions' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
          }}
        >
          Open Sessions Folder
        </button>
        <button
          onClick={() => {
            vscode.postMessage({ type: 'exportLayout' });
            onClose();
          }}
          onMouseEnter={() => setHovered('export')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...menuItemBase,
            background: hovered === 'export' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
          }}
        >
          Export Layout
        </button>
        <button
          onClick={() => {
            vscode.postMessage({ type: 'importLayout' });
            onClose();
          }}
          onMouseEnter={() => setHovered('import')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...menuItemBase,
            background: hovered === 'import' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
          }}
        >
          Import Layout
        </button>
        <button
          onClick={() => {
            vscode.postMessage({ type: 'addExternalAssetDirectory' });
            onClose();
          }}
          onMouseEnter={() => setHovered('addAssets')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...menuItemBase,
            background: hovered === 'addAssets' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
          }}
        >
          Add Asset Directory
        </button>
        {externalAssetDirectories.map((dir) => (
          <div
            key={dir}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '4px 10px',
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: '18px',
                color: 'rgba(255, 255, 255, 0.5)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: 180,
              }}
              title={dir}
            >
              {dir.split(/[/\\]/).pop() ?? dir}
            </span>
            <button
              onClick={() =>
                vscode.postMessage({ type: 'removeExternalAssetDirectory', path: dir })
              }
              onMouseEnter={() => setHovered(`remove-${dir}`)}
              onMouseLeave={() => setHovered(null)}
              style={{
                background: hovered === `remove-${dir}` ? 'rgba(255, 80, 80, 0.2)' : 'transparent',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                borderRadius: 0,
                color: 'rgba(255, 255, 255, 0.5)',
                fontSize: '18px',
                cursor: 'pointer',
                padding: '1px 6px',
                flexShrink: 0,
              }}
            >
              X
            </button>
          </div>
        ))}
        <div style={{ padding: '6px 10px', borderTop: '1px solid var(--pixel-border)' }}>
          <div style={{ fontSize: '20px', color: 'rgba(255, 255, 255, 0.9)', marginBottom: 6 }}>
            Advanced Self-Hosted
          </div>
          <div style={{ fontSize: '16px', color: 'rgba(255, 255, 255, 0.6)', marginBottom: 6 }}>
            {liveKitStatusLabel}
            {livekitConfig?.serverUrl ? ` (${livekitConfig.serverUrl})` : ''}
          </div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
            <button
              onClick={() => {
                setCollabMode('local');
                postSettings(
                  {
                    mode: 'local',
                    backendUrl: collabBackendUrl.trim(),
                  },
                  {
                    apiKey: livekitApiKey,
                    apiSecret: livekitApiSecret,
                    serverUrl: livekitServerUrl,
                  },
                );
              }}
              style={{
                ...menuItemBase,
                width: 'auto',
                padding: '4px 8px',
                background: collabMode === 'local' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
              }}
            >
              Local
            </button>
            <button
              onClick={() => {
                setCollabMode('internet');
                postSettings(
                  {
                    mode: 'internet',
                    backendUrl: collabBackendUrl.trim(),
                  },
                  {
                    apiKey: livekitApiKey,
                    apiSecret: livekitApiSecret,
                    serverUrl: livekitServerUrl,
                  },
                );
              }}
              style={{
                ...menuItemBase,
                width: 'auto',
                padding: '4px 8px',
                background: collabMode === 'internet' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
              }}
            >
              Internet
            </button>
          </div>
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: '18px',
              color: 'rgba(255, 255, 255, 0.7)',
            }}
          >
            <span>Remote Backend URL</span>
            <input
              value={collabBackendUrl}
              onChange={(event) => {
                const value = event.target.value;
                setCollabBackendUrl(value);
                postSettings(
                  {
                    mode: collabMode,
                    backendUrl: value.trim(),
                  },
                  {
                    apiKey: livekitApiKey,
                    apiSecret: livekitApiSecret,
                    serverUrl: livekitServerUrl,
                  },
                );
              }}
              style={{
                background: 'var(--pixel-btn-bg)',
                border: '1px solid var(--pixel-border)',
                borderRadius: 0,
                padding: '6px 8px',
                color: 'var(--pixel-text)',
                fontSize: '18px',
                fontFamily: 'FS Pixel Sans, sans-serif',
              }}
            />
          </label>
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: '18px',
              color: 'rgba(255, 255, 255, 0.7)',
              marginTop: 8,
            }}
          >
            <span>API Key</span>
            <input
              value={livekitApiKey}
              onChange={(event) => {
                const value = event.target.value;
                setLivekitApiKey(value);
                postSettings(
                  {
                    mode: collabMode,
                    backendUrl: collabBackendUrl.trim(),
                  },
                  {
                    apiKey: value,
                    apiSecret: livekitApiSecret,
                    serverUrl: livekitServerUrl,
                  },
                );
              }}
              style={{
                background: 'var(--pixel-btn-bg)',
                border: '1px solid var(--pixel-border)',
                borderRadius: 0,
                padding: '6px 8px',
                color: 'var(--pixel-text)',
                fontSize: '18px',
                fontFamily: 'FS Pixel Sans, sans-serif',
              }}
            />
          </label>
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: '18px',
              color: 'rgba(255, 255, 255, 0.7)',
              marginTop: 8,
            }}
          >
            <span>API Secret</span>
            <input
              value={livekitApiSecret}
              onChange={(event) => {
                const value = event.target.value;
                setLivekitApiSecret(value);
                postSettings(
                  {
                    mode: collabMode,
                    backendUrl: collabBackendUrl.trim(),
                  },
                  {
                    apiKey: livekitApiKey,
                    apiSecret: value,
                    serverUrl: livekitServerUrl,
                  },
                );
              }}
              style={{
                background: 'var(--pixel-btn-bg)',
                border: '1px solid var(--pixel-border)',
                borderRadius: 0,
                padding: '6px 8px',
                color: 'var(--pixel-text)',
                fontSize: '18px',
                fontFamily: 'FS Pixel Sans, sans-serif',
              }}
            />
          </label>
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: '18px',
              color: 'rgba(255, 255, 255, 0.7)',
              marginTop: 8,
            }}
          >
            <span>Server URL</span>
            <input
              value={livekitServerUrl}
              onChange={(event) => {
                const value = event.target.value;
                setLivekitServerUrl(value);
                postSettings(
                  {
                    mode: collabMode,
                    backendUrl: collabBackendUrl.trim(),
                  },
                  {
                    apiKey: livekitApiKey,
                    apiSecret: livekitApiSecret,
                    serverUrl: value,
                  },
                );
              }}
              style={{
                background: 'var(--pixel-btn-bg)',
                border: '1px solid var(--pixel-border)',
                borderRadius: 0,
                padding: '6px 8px',
                color: 'var(--pixel-text)',
                fontSize: '18px',
                fontFamily: 'FS Pixel Sans, sans-serif',
              }}
            />
          </label>
        </div>
        <button
          onClick={() => {
            const newVal = !isSoundEnabled();
            setSoundEnabled(newVal);
            setSoundLocal(newVal);
            vscode.postMessage({ type: 'setSoundEnabled', enabled: newVal });
          }}
          onMouseEnter={() => setHovered('sound')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...menuItemBase,
            background: hovered === 'sound' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
          }}
        >
          <span>Sound Notifications</span>
          <span
            style={{
              width: 14,
              height: 14,
              border: '2px solid rgba(255, 255, 255, 0.5)',
              borderRadius: 0,
              background: soundLocal ? 'rgba(90, 140, 255, 0.8)' : 'transparent',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              lineHeight: 1,
              color: '#fff',
            }}
          >
            {soundLocal ? 'X' : ''}
          </span>
        </button>
        <button
          onClick={onToggleWatchAllSessions}
          onMouseEnter={() => setHovered('watchAll')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...menuItemBase,
            background: hovered === 'watchAll' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
          }}
        >
          <span>Watch All Sessions</span>
          <span
            style={{
              width: 14,
              height: 14,
              border: '2px solid rgba(255, 255, 255, 0.5)',
              borderRadius: 0,
              background: watchAllSessions ? 'rgba(90, 140, 255, 0.8)' : 'transparent',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              lineHeight: 1,
              color: '#fff',
            }}
          >
            {watchAllSessions ? 'X' : ''}
          </span>
        </button>
        <button
          onClick={onToggleAlwaysShowOverlay}
          onMouseEnter={() => setHovered('overlay')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...menuItemBase,
            background: hovered === 'overlay' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
          }}
        >
          <span>Always Show Labels</span>
          <span
            style={{
              width: 14,
              height: 14,
              border: '2px solid rgba(255, 255, 255, 0.5)',
              borderRadius: 0,
              background: alwaysShowOverlay ? 'rgba(90, 140, 255, 0.8)' : 'transparent',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              lineHeight: 1,
              color: '#fff',
            }}
          >
            {alwaysShowOverlay ? 'X' : ''}
          </span>
        </button>
        <button
          onClick={() => {
            const newMode = subagentDisplay === 'spawn' ? 'info' : 'spawn';
            onSubagentDisplayChange(newMode);
            vscode.postMessage({ type: 'setSubagentDisplay', mode: newMode });
          }}
          onMouseEnter={() => setHovered('subagentDisplay')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...menuItemBase,
            background: hovered === 'subagentDisplay' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
          }}
        >
          <span>Subagent Display</span>
          <span
            style={{
              fontSize: '18px',
              color: 'rgba(255, 255, 255, 0.5)',
              flexShrink: 0,
            }}
          >
            {subagentDisplay === 'spawn' ? 'Spawn' : 'Info'}
          </span>
        </button>
        <button
          onClick={onToggleDebugMode}
          onMouseEnter={() => setHovered('debug')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...menuItemBase,
            background: hovered === 'debug' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
          }}
        >
          <span>Debug View</span>
          {isDebugMode && (
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'rgba(90, 140, 255, 0.8)',
                flexShrink: 0,
              }}
            />
          )}
        </button>
      </div>
    </>
  );
}
