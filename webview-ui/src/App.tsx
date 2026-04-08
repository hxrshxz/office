import { useCallback, useEffect, useRef, useState } from 'react';

import { getBootstrapViewState } from './bootstrapState.js';
import { useCallState } from './call/useCallState.js';
import { toMajorMinor } from './changelogData.js';
import { ChatPanel } from './chat/ChatPanel.js';
import { applyChatMessage, createChatPanelState, reduceChatPanelState } from './chat/chatState.js';
import { CollabPanel } from './collab/CollabPanel.js';
import type { CollabMirroredAgent, CollabRoomJoinRequest } from './collab/types.js';
import { useCollabState } from './collab/useCollabState.js';
import { BottomToolbar } from './components/BottomToolbar.js';
import { ChangelogModal } from './components/ChangelogModal.js';
import { DebugView } from './components/DebugView.js';
import { buildSettingsMessage } from './components/settingsModalMessage.js';
import { VersionIndicator } from './components/VersionIndicator.js';
import { ZoomControls } from './components/ZoomControls.js';
import {
  PULSE_ANIMATION_DURATION_SEC,
  TILE_SIZE,
  TOOL_OVERLAY_VERTICAL_OFFSET,
} from './constants.js';
import { useEditorActions } from './hooks/useEditorActions.js';
import { useEditorKeyboard } from './hooks/useEditorKeyboard.js';
import { buildPromptDeliveryMessage, useExtensionMessages } from './hooks/useExtensionMessages.js';
import { OfficeCanvas } from './office/components/OfficeCanvas.js';
import { ToolOverlay } from './office/components/ToolOverlay.js';
import { EditorState } from './office/editor/editorState.js';
import { EditorToolbar } from './office/editor/EditorToolbar.js';
import { OfficeState } from './office/engine/officeState.js';
import { isRotatable } from './office/layout/furnitureCatalog.js';
import { EditTool } from './office/types.js';
import { isBrowserRuntime } from './runtime.js';
import { createVoiceInputState, reduceVoiceInputState, VoicePromptBox } from './voice/index.js';
import { vscode } from './vscodeApi.js';

// Game state lives outside React — updated imperatively by message handlers
const officeStateRef = { current: null as OfficeState | null };
const editorState = new EditorState();

function getOfficeState(): OfficeState {
  if (!officeStateRef.current) {
    officeStateRef.current = new OfficeState();
  }
  return officeStateRef.current;
}

const actionBarBtnStyle: React.CSSProperties = {
  padding: '4px 10px',
  fontSize: '22px',
  background: 'var(--pixel-btn-bg)',
  color: 'var(--pixel-text-dim)',
  border: '2px solid transparent',
  borderRadius: 0,
  cursor: 'pointer',
};

const actionBarBtnDisabled: React.CSSProperties = {
  ...actionBarBtnStyle,
  opacity: 'var(--pixel-btn-disabled-opacity)',
  cursor: 'default',
};

function EditActionBar({
  editor,
  editorState: es,
}: {
  editor: ReturnType<typeof useEditorActions>;
  editorState: EditorState;
}) {
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const undoDisabled = es.undoStack.length === 0;
  const redoDisabled = es.redoStack.length === 0;

  return (
    <div
      style={{
        position: 'absolute',
        top: 8,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 'var(--pixel-controls-z)',
        display: 'flex',
        gap: 4,
        alignItems: 'center',
        background: 'var(--pixel-bg)',
        border: '2px solid var(--pixel-border)',
        borderRadius: 0,
        padding: '4px 8px',
        boxShadow: 'var(--pixel-shadow)',
      }}
    >
      <button
        style={undoDisabled ? actionBarBtnDisabled : actionBarBtnStyle}
        onClick={undoDisabled ? undefined : editor.handleUndo}
        title="Undo (Ctrl+Z)"
      >
        Undo
      </button>
      <button
        style={redoDisabled ? actionBarBtnDisabled : actionBarBtnStyle}
        onClick={redoDisabled ? undefined : editor.handleRedo}
        title="Redo (Ctrl+Y)"
      >
        Redo
      </button>
      <button style={actionBarBtnStyle} onClick={editor.handleSave} title="Save layout">
        Save
      </button>
      {!showResetConfirm ? (
        <button
          style={actionBarBtnStyle}
          onClick={() => setShowResetConfirm(true)}
          title="Reset to last saved layout"
        >
          Reset
        </button>
      ) : (
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: '22px', color: 'var(--pixel-reset-text)' }}>Reset?</span>
          <button
            style={{ ...actionBarBtnStyle, background: 'var(--pixel-danger-bg)', color: '#fff' }}
            onClick={() => {
              setShowResetConfirm(false);
              editor.handleReset();
            }}
          >
            Yes
          </button>
          <button style={actionBarBtnStyle} onClick={() => setShowResetConfirm(false)}>
            No
          </button>
        </div>
      )}
    </div>
  );
}

function App() {
  // Browser runtime (dev or static dist): dispatch mock messages after the
  // useExtensionMessages listener has been registered.
  useEffect(() => {
    if (isBrowserRuntime) {
      void import('./browserMock.js').then(({ dispatchMockMessages }) => dispatchMockMessages());
    }
  }, []);

  const editor = useEditorActions(getOfficeState, editorState);

  const isEditDirty = useCallback(
    () => editor.isEditMode && editor.isDirty,
    [editor.isEditMode, editor.isDirty],
  );

  const {
    agents,
    selectedAgent,
    agentTools,
    agentStatuses,
    subagentTools,
    subagentCharacters,
    subagentMeta,
    layoutReady,
    layoutWasReset,
    bootstrapError,
    loadedAssets,
    workspaceFolders,
    externalAssetDirectories,
    lastSeenVersion,
    extensionVersion,
    watchAllSessions,
    setWatchAllSessions,
    alwaysShowLabels,
    subagentDisplay,
    voicePromptAvailable,
    livekitConfig,
    collabRoomRole,
    collabState,
  } = useExtensionMessages(getOfficeState, editor.setLastSavedLayout, isEditDirty);

  // Show migration notice once layout reset is detected
  const [migrationNoticeDismissed, setMigrationNoticeDismissed] = useState(false);
  const showMigrationNotice = layoutWasReset && !migrationNoticeDismissed;

  const [isChangelogOpen, setIsChangelogOpen] = useState(false);
  const [isDebugMode, setIsDebugMode] = useState(false);
  const [alwaysShowOverlay, setAlwaysShowOverlay] = useState(false);

  const currentMajorMinor = toMajorMinor(extensionVersion);

  const handleWhatsNewDismiss = useCallback(() => {
    vscode.postMessage({ type: 'setLastSeenVersion', version: currentMajorMinor });
  }, [currentMajorMinor]);

  const handleOpenChangelog = useCallback(() => {
    setIsChangelogOpen(true);
    vscode.postMessage({ type: 'setLastSeenVersion', version: currentMajorMinor });
  }, [currentMajorMinor]);

  // Sync alwaysShowOverlay from persisted settings
  useEffect(() => {
    setAlwaysShowOverlay(alwaysShowLabels);
  }, [alwaysShowLabels]);

  const handleToggleDebugMode = useCallback(() => setIsDebugMode((prev) => !prev), []);
  const handleToggleAlwaysShowOverlay = useCallback(() => {
    setAlwaysShowOverlay((prev) => {
      const newVal = !prev;
      vscode.postMessage({ type: 'setAlwaysShowLabels', enabled: newVal });
      return newVal;
    });
  }, []);

  const handleSelectAgent = useCallback((id: number) => {
    vscode.postMessage({ type: 'focusAgent', id });
  }, []);

  const containerRef = useRef<HTMLDivElement>(null);

  const [editorTickForKeyboard, setEditorTickForKeyboard] = useState(0);
  useEditorKeyboard(
    editor.isEditMode,
    editorState,
    editor.handleDeleteSelected,
    editor.handleRotateSelected,
    editor.handleToggleState,
    editor.handleUndo,
    editor.handleRedo,
    useCallback(() => setEditorTickForKeyboard((n) => n + 1), []),
    editor.handleToggleEditMode,
  );

  const handleCloseAgent = useCallback((id: number) => {
    vscode.postMessage({ type: 'closeAgent', id });
  }, []);

  const handleClick = useCallback((agentId: number) => {
    // If clicked agent is a sub-agent, focus the parent's terminal instead
    const os = getOfficeState();
    const meta = os.subagentMeta.get(agentId);
    const focusId = meta ? meta.parentAgentId : agentId;
    vscode.postMessage({ type: 'focusAgent', id: focusId });
  }, []);

  // Inline input box state
  const [inputAgentId, setInputAgentId] = useState<number | null>(null);
  const [inputText, setInputText] = useState('');
  const [voiceInputState, setVoiceInputState] = useState(createVoiceInputState);
  const [chatPanelState, setChatPanelState] = useState(createChatPanelState);
  const {
    inCall,
    roomName: activeCallRoomName,
    error: callError,
    callStatus,
    joinCall,
    leaveCall,
  } = useCallState();

  const handleAgentRightClick = useCallback((agentId: number) => {
    const os = getOfficeState();
    const meta = os.subagentMeta.get(agentId);
    const targetId = meta ? meta.parentAgentId : agentId;
    setInputAgentId(targetId);
    setInputText('');
  }, []);

  const handleSendInput = useCallback(() => {
    if (inputAgentId !== null && inputText.trim()) {
      vscode.postMessage(
        buildPromptDeliveryMessage(inputAgentId, inputText.trim(), 'typed', collabRoomRole),
      );
      setInputAgentId(null);
      setInputText('');
    }
  }, [collabRoomRole, inputAgentId, inputText]);

  const handleCancelInput = useCallback(() => {
    setInputAgentId(null);
    setInputText('');
  }, []);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const message = event.data;
      if (message?.type === 'speechBridgeTranscript') {
        setVoiceInputState(
          (prev) =>
            reduceVoiceInputState(prev, {
              type: 'transcriptReceived',
              transcript: typeof message.transcript === 'string' ? message.transcript : '',
            }).state,
        );
        return;
      }
      if (message?.type === 'speechBridgeError') {
        setVoiceInputState(createVoiceInputState());
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  const dispatchVoiceAction = useCallback(
    (action: Parameters<typeof reduceVoiceInputState>[1]) => {
      const result = reduceVoiceInputState(voiceInputState, action);
      setVoiceInputState(result.state);
      if (result.effect?.type === 'sendPrompt') {
        vscode.postMessage(
          buildPromptDeliveryMessage(
            result.effect.message.id,
            result.effect.message.text,
            'voice',
            collabRoomRole,
          ),
        );
      }
      if (result.effect?.type === 'requestTranscription') {
        vscode.postMessage({ type: 'requestSpeechTranscription' });
      }
    },
    [collabRoomRole, voiceInputState],
  );

  const handleRequestVoicePrompt = useCallback(() => {
    dispatchVoiceAction({ type: 'startTranscription' });
  }, [dispatchVoiceAction]);

  const handleVoiceTranscriptChange = useCallback(
    (transcript: string) => {
      dispatchVoiceAction({ type: 'transcriptEdited', transcript });
    },
    [dispatchVoiceAction],
  );

  const handleVoiceCancel = useCallback(() => {
    dispatchVoiceAction({ type: 'clearTranscript' });
  }, [dispatchVoiceAction]);

  const handleVoiceSend = useCallback(() => {
    if (selectedAgent === null) {
      return;
    }
    dispatchVoiceAction({ type: 'sendTranscript', agentId: selectedAgent });
  }, [dispatchVoiceAction, selectedAgent]);

  const officeState = getOfficeState();
  const bootstrapViewState = getBootstrapViewState({ layoutReady, bootstrapError });
  const localAgents: CollabMirroredAgent[] = agents.map((id) => {
    const tools = agentTools[id] ?? [];
    const status = agentStatuses[id];
    return {
      id,
      runtimeId: 'opencode',
      status: status === 'waiting' || status === 'error' ? status : 'active',
      statusDetail: undefined,
      isExternal: false,
      isWaiting: status === 'waiting',
      permissionSent: tools.some((tool) => tool.permissionWait === true),
      folderName: officeState.characters.get(id)?.folderName,
      activeToolIds: tools.filter((tool) => !tool.done).map((tool) => tool.toolId),
      activeSubagentToolIds: {},
    };
  });
  const [pendingCreateRoomAfterServerStart, setPendingCreateRoomAfterServerStart] = useState(false);
  const collabPanel = useCollabState({
    collabState,
    localAgents,
    livekitConfig,
    onCreateRoom: () => {
      if (collabState.config.mode === 'internet') {
        vscode.postMessage({ type: 'collabCreateRoom' });
        return;
      }
      if (collabState.localServerStatus.status === 'running') {
        vscode.postMessage({ type: 'collabCreateRoom' });
        return;
      }
      setPendingCreateRoomAfterServerStart(true);
      vscode.postMessage({ type: 'startLocalCollabServer' });
    },
    onJoinRoom: ({
      roomId,
      backendUrl,
      roomAuth,
    }: CollabRoomJoinRequest & { backendUrl?: string }) => {
      if (
        backendUrl &&
        (collabState.config.mode !== 'internet' || collabState.config.backendUrl !== backendUrl)
      ) {
        vscode.postMessage(
          buildSettingsMessage(
            {
              mode: 'internet',
              backendUrl,
            },
            livekitConfig ?? {},
          ),
        );
      }
      vscode.postMessage({ type: 'collabJoinRoom', roomId, roomAuth });
    },
    onSubmitSetupToken: (setupToken: string) => {
      vscode.postMessage({
        type: 'saveSettings',
        settings: {
          setupToken,
        },
      });
    },
  });
  const sharedLayoutSummary = collabPanel.sharedLayout
    ? `${collabPanel.sharedLayout.cols}x${collabPanel.sharedLayout.rows} shared office`
    : null;
  const preferredCallRoomName = activeCallRoomName ?? collabState.roomId;

  useEffect(() => {
    if (
      pendingCreateRoomAfterServerStart &&
      collabState.roomId === null &&
      collabState.localServerStatus.status === 'running'
    ) {
      setPendingCreateRoomAfterServerStart(false);
      vscode.postMessage({ type: 'collabCreateRoom' });
    }
  }, [collabState.localServerStatus.status, collabState.roomId, pendingCreateRoomAfterServerStart]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const message = event.data;
      if (message?.type !== 'chatMessage') {
        return;
      }
      setChatPanelState((prev) => applyChatMessage(prev, message));
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Force dependency on editorTickForKeyboard to propagate keyboard-triggered re-renders
  void editorTickForKeyboard;

  // Show "Press R to rotate" hint when a rotatable item is selected or being placed
  const showRotateHint =
    editor.isEditMode &&
    (() => {
      if (editorState.selectedFurnitureUid) {
        const item = officeState
          .getLayout()
          .furniture.find((f) => f.uid === editorState.selectedFurnitureUid);
        if (item && isRotatable(item.type)) return true;
      }
      if (
        editorState.activeTool === EditTool.FURNITURE_PLACE &&
        isRotatable(editorState.selectedFurnitureType)
      ) {
        return true;
      }
      return false;
    })();

  if (bootstrapViewState === 'failure') {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
          background: 'var(--pixel-bg)',
          color: 'var(--vscode-foreground)',
        }}
      >
        <div
          style={{
            maxWidth: 560,
            background: 'var(--pixel-bg)',
            border: '2px solid var(--pixel-border)',
            borderRadius: 0,
            padding: '20px 24px',
            boxShadow: 'var(--pixel-shadow)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              fontSize: '32px',
              color: 'var(--pixel-accent)',
              marginBottom: 12,
            }}
          >
            Panel failed to load
          </div>
          <p
            style={{
              margin: 0,
              fontSize: '24px',
              lineHeight: 1.35,
              color: 'var(--pixel-text)',
            }}
          >
            {bootstrapError}
          </p>
        </div>
      </div>
    );
  }

  if (bootstrapViewState === 'loading') {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--vscode-foreground)',
        }}
      >
        Loading...
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}
    >
      <style>{`
        @keyframes pixel-agents-pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
        .pixel-agents-pulse { animation: pixel-agents-pulse ${PULSE_ANIMATION_DURATION_SEC}s ease-in-out infinite; }
        .pixel-agents-migration-btn:hover { filter: brightness(0.8); }
      `}</style>

      <OfficeCanvas
        officeState={officeState}
        onClick={handleClick}
        onDoubleClick={handleAgentRightClick}
        isEditMode={editor.isEditMode}
        editorState={editorState}
        onEditorTileAction={editor.handleEditorTileAction}
        onEditorEraseAction={editor.handleEditorEraseAction}
        onEditorSelectionChange={editor.handleEditorSelectionChange}
        onDeleteSelected={editor.handleDeleteSelected}
        onRotateSelected={editor.handleRotateSelected}
        onDragMove={editor.handleDragMove}
        editorTick={editor.editorTick}
        zoom={editor.zoom}
        onZoomChange={editor.handleZoomChange}
        panRef={editor.panRef}
      />

      {!isDebugMode && <ZoomControls zoom={editor.zoom} onZoomChange={editor.handleZoomChange} />}

      {/* Vignette overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'var(--pixel-vignette)',
          pointerEvents: 'none',
          zIndex: 40,
        }}
      />

      <BottomToolbar
        isEditMode={editor.isEditMode}
        onOpenAgent={editor.handleOpenAgent}
        onToggleEditMode={editor.handleToggleEditMode}
        isDebugMode={isDebugMode}
        onToggleDebugMode={handleToggleDebugMode}
        alwaysShowOverlay={alwaysShowOverlay}
        onToggleAlwaysShowOverlay={handleToggleAlwaysShowOverlay}
        workspaceFolders={workspaceFolders}
        externalAssetDirectories={externalAssetDirectories}
        collabConfig={collabState.config}
        livekitConfig={livekitConfig}
        watchAllSessions={watchAllSessions}
        onToggleWatchAllSessions={() => {
          const newVal = !watchAllSessions;
          setWatchAllSessions(newVal);
          vscode.postMessage({ type: 'setWatchAllSessions', enabled: newVal });
        }}
        subagentDisplay={subagentDisplay}
        onSubagentDisplayChange={(mode) => {
          vscode.postMessage({ type: 'setSubagentDisplay', mode });
        }}
        collabAvailable={collabState.roomsAvailable}
        collabOpen={collabPanel.isOpen}
        onToggleCollab={collabPanel.toggleOpen}
        chatAvailable={collabState.roomsAvailable}
        chatOpen={chatPanelState.isOpen}
        chatUnreadCount={chatPanelState.unreadCount}
        onToggleChat={() => {
          setChatPanelState((prev) =>
            reduceChatPanelState(prev, { type: 'setOpen', isOpen: !prev.isOpen }),
          );
        }}
        inCall={inCall}
        callStatus={callStatus}
        callRoomName={preferredCallRoomName}
        callError={callError}
        onJoinCall={() => joinCall(collabState.roomId ?? undefined)}
        onLeaveCall={leaveCall}
      />

      <ChatPanel
        isOpen={chatPanelState.isOpen}
        activeChannel={chatPanelState.activeChannel}
        inRoom={collabState.roomId !== null}
        messagesByChannel={chatPanelState.messagesByChannel}
        onClose={() => {
          setChatPanelState((prev) =>
            reduceChatPanelState(prev, { type: 'setOpen', isOpen: false }),
          );
        }}
        onChannelChange={(channel) => {
          setChatPanelState((prev) => reduceChatPanelState(prev, { type: 'setChannel', channel }));
        }}
        onSendMessage={(channel, text) => {
          vscode.postMessage({ type: 'sendChatMessage', channel, text });
        }}
      />

      <CollabPanel
        isOpen={collabPanel.isOpen}
        inRoom={collabPanel.inRoom}
        roomId={collabState.roomId}
        role={collabState.role}
        joinRoomId={collabPanel.joinRoomId}
        participants={collabPanel.participants}
        displayedAgents={collabPanel.displayedAgents}
        sharedLayoutSummary={sharedLayoutSummary}
        panelMode={collabPanel.panelMode}
        callReadiness={collabPanel.callReadiness}
        localServerStatus={collabPanel.localServerStatus}
        invite={collabPanel.invite}
        setupToken={collabPanel.setupToken}
        setupTokenStatus={collabPanel.setupTokenStatus}
        onSetupTokenChange={collabPanel.setSetupToken}
        onSubmitSetupToken={collabPanel.handleSubmitSetupToken}
        onCancelSetupToken={collabPanel.handleCancelSetupToken}
        onJoinRoomIdChange={collabPanel.setJoinRoomId}
        onCreateRoom={collabPanel.handleCreateRoom}
        onJoinRoom={collabPanel.handleJoinRoom}
        onCopyInvite={() => {
          const inviteText = collabState.invite?.shareText ?? collabState.invite?.inviteCode;
          if (!inviteText) {
            return;
          }
          void navigator.clipboard?.writeText(inviteText);
        }}
        onToggleCall={() => {
          if (inCall) {
            leaveCall();
            return;
          }
          joinCall(collabState.roomId ?? undefined);
        }}
        onToggleChat={() => {
          setChatPanelState((prev) =>
            reduceChatPanelState(prev, { type: 'setOpen', isOpen: !prev.isOpen }),
          );
        }}
      />

      <VersionIndicator
        currentVersion={extensionVersion}
        lastSeenVersion={lastSeenVersion}
        onDismiss={handleWhatsNewDismiss}
        onOpenChangelog={handleOpenChangelog}
      />

      <ChangelogModal
        isOpen={isChangelogOpen}
        onClose={() => setIsChangelogOpen(false)}
        currentVersion={extensionVersion}
      />

      {editor.isEditMode && editor.isDirty && (
        <EditActionBar editor={editor} editorState={editorState} />
      )}

      {showRotateHint && (
        <div
          style={{
            position: 'absolute',
            top: editor.isDirty ? 52 : 8,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 49,
            background: 'var(--pixel-hint-bg)',
            color: '#fff',
            fontSize: '20px',
            padding: '3px 8px',
            borderRadius: 0,
            border: '2px solid var(--pixel-accent)',
            boxShadow: 'var(--pixel-shadow)',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          Rotate (R)
        </div>
      )}

      {editor.isEditMode &&
        (() => {
          // Compute selected furniture color from current layout
          const selUid = editorState.selectedFurnitureUid;
          const selColor = selUid
            ? (officeState.getLayout().furniture.find((f) => f.uid === selUid)?.color ?? null)
            : null;
          return (
            <EditorToolbar
              activeTool={editorState.activeTool}
              selectedTileType={editorState.selectedTileType}
              selectedFurnitureType={editorState.selectedFurnitureType}
              selectedFurnitureUid={selUid}
              selectedFurnitureColor={selColor}
              floorColor={editorState.floorColor}
              wallColor={editorState.wallColor}
              selectedWallSet={editorState.selectedWallSet}
              onToolChange={editor.handleToolChange}
              onTileTypeChange={editor.handleTileTypeChange}
              onFloorColorChange={editor.handleFloorColorChange}
              onWallColorChange={editor.handleWallColorChange}
              onWallSetChange={editor.handleWallSetChange}
              onSelectedFurnitureColorChange={editor.handleSelectedFurnitureColorChange}
              onFurnitureTypeChange={editor.handleFurnitureTypeChange}
              loadedAssets={loadedAssets}
            />
          );
        })()}

      {!isDebugMode && (
        <ToolOverlay
          officeState={officeState}
          agents={agents}
          agentTools={agentTools}
          subagentCharacters={subagentCharacters}
          subagentMeta={subagentMeta}
          containerRef={containerRef}
          zoom={editor.zoom}
          panRef={editor.panRef}
          onCloseAgent={handleCloseAgent}
          alwaysShowOverlay={alwaysShowOverlay}
          subagentDisplay={subagentDisplay}
        />
      )}

      <VoicePromptBox
        state={voiceInputState}
        selectedAgentId={selectedAgent}
        enabled={voicePromptAvailable}
        onRequestTranscription={handleRequestVoicePrompt}
        onTranscriptChange={handleVoiceTranscriptChange}
        onSend={handleVoiceSend}
        onCancel={handleVoiceCancel}
      />

      {/* Inline input box — double-click an agent to send a prompt */}
      {inputAgentId !== null &&
        (() => {
          const ch = officeState.characters.get(inputAgentId);
          if (!ch) return null;
          const layout = officeState.getLayout();
          const dpr = window.devicePixelRatio || 1;
          const canvasW = Math.round(
            (containerRef.current?.getBoundingClientRect().width ?? 0) * dpr,
          );
          const canvasH = Math.round(
            (containerRef.current?.getBoundingClientRect().height ?? 0) * dpr,
          );
          const mapW = layout.cols * TILE_SIZE * editor.zoom;
          const mapH = layout.rows * TILE_SIZE * editor.zoom;
          const deviceOffsetX =
            Math.floor((canvasW - mapW) / 2) + Math.round(editor.panRef.current.x);
          const deviceOffsetY =
            Math.floor((canvasH - mapH) / 2) + Math.round(editor.panRef.current.y);
          const screenX = (deviceOffsetX + ch.x * editor.zoom) / dpr;
          const screenY =
            (deviceOffsetY + (ch.y - TOOL_OVERLAY_VERTICAL_OFFSET) * editor.zoom) / dpr;
          return (
            <div
              style={{
                position: 'absolute',
                left: screenX,
                top: screenY,
                transform: 'translateX(-50%)',
                zIndex: 'var(--pixel-controls-z)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                alignItems: 'center',
                background: 'var(--pixel-bg)',
                border: '2px solid var(--pixel-accent)',
                borderRadius: 0,
                padding: '6px 8px',
                boxShadow: 'var(--pixel-shadow)',
                minWidth: 260,
                maxWidth: 340,
              }}
            >
              <div
                style={{
                  fontSize: '16px',
                  color: 'var(--pixel-text-dim)',
                  width: '100%',
                }}
              >
                Send to agent
              </div>
              <div style={{ display: 'flex', gap: 4, width: '100%' }}>
                <input
                  autoFocus
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSendInput();
                    if (e.key === 'Escape') handleCancelInput();
                  }}
                  placeholder="Type a prompt..."
                  style={{
                    flex: 1,
                    background: 'var(--pixel-input-bg, #2a2a3a)',
                    border: '1px solid var(--pixel-border)',
                    borderRadius: 0,
                    padding: '4px 8px',
                    color: 'var(--pixel-text)',
                    fontSize: '18px',
                    outline: 'none',
                    fontFamily: 'inherit',
                  }}
                />
                <button
                  onClick={handleSendInput}
                  style={{
                    padding: '4px 12px',
                    fontSize: '18px',
                    background: 'var(--pixel-accent)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 0,
                    cursor: 'pointer',
                  }}
                >
                  Send
                </button>
                <button
                  onClick={handleCancelInput}
                  style={{
                    padding: '4px 8px',
                    fontSize: '18px',
                    background: 'none',
                    color: 'var(--pixel-text-dim)',
                    border: '1px solid var(--pixel-border)',
                    borderRadius: 0,
                    cursor: 'pointer',
                  }}
                >
                  ×
                </button>
              </div>
            </div>
          );
        })()}

      {isDebugMode && (
        <DebugView
          agents={agents}
          selectedAgent={selectedAgent}
          agentTools={agentTools}
          agentStatuses={agentStatuses}
          subagentTools={subagentTools}
          subagentMeta={subagentMeta}
          onSelectAgent={handleSelectAgent}
        />
      )}

      {showMigrationNotice && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
          }}
          onClick={() => setMigrationNoticeDismissed(true)}
        >
          <div
            style={{
              background: 'var(--pixel-bg)',
              border: '2px solid var(--pixel-border)',
              borderRadius: 0,
              padding: '24px 32px',
              maxWidth: 620,
              boxShadow: 'var(--pixel-shadow)',
              textAlign: 'center',
              lineHeight: 1.3,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: '40px', marginBottom: 12, color: 'var(--pixel-accent)' }}>
              We owe you an apology!
            </div>
            <p style={{ fontSize: '26px', color: 'var(--pixel-text)', margin: '0 0 12px 0' }}>
              We've just migrated to fully open-source assets, all built from scratch with love.
              Unfortunately, this means your previous layout had to be reset.
            </p>
            <p style={{ fontSize: '26px', color: 'var(--pixel-text)', margin: '0 0 12px 0' }}>
              We're really sorry about that.
            </p>
            <p style={{ fontSize: '26px', color: 'var(--pixel-text)', margin: '0 0 12px 0' }}>
              The good news? This was a one-time thing, and it paves the way for some genuinely
              exciting updates ahead.
            </p>
            <p style={{ fontSize: '26px', color: 'var(--pixel-text-dim)', margin: '0 0 20px 0' }}>
              Stay tuned, and thanks for using Pixel Agents!
            </p>
            <button
              className="pixel-agents-migration-btn"
              style={{
                padding: '6px 24px 8px',
                fontSize: '30px',
                background: 'var(--pixel-accent)',
                color: '#fff',
                border: '2px solid var(--pixel-accent)',
                borderRadius: 0,
                cursor: 'pointer',
                boxShadow: 'var(--pixel-shadow)',
              }}
              onClick={() => setMigrationNoticeDismissed(true)}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
