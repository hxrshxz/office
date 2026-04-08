import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getBootstrapViewState } from '../src/bootstrapState.ts';
import {
  applyBootstrapMessage,
  applyCollabMessage,
  applySettingsLoadedState,
  buildPromptDeliveryMessage,
} from '../src/hooks/useExtensionMessages.ts';
import {
  applyChatMessage,
  createChatPanelState,
  reduceChatPanelState,
} from '../src/chat/chatState.ts';
import type { ToolActivity } from '../src/office/types.ts';
import {
  createVoiceInputState,
  reduceVoiceInputState,
  selectTranscriptReview,
} from '../src/voice/voiceInputState.ts';

import { upsertToolActivity } from '../src/hooks/toolActivity.ts';

function createCollabState() {
  return {
    roomsAvailable: true,
    roomId: null,
    role: null,
    participants: [],
    mirroredAgents: [],
    sharedLayout: null,
    invite: null,
    roomCallReadiness: {},
    localServerStatus: {
      status: 'stopped' as const,
      backendUrl: null,
    },
    config: {
      mode: 'local' as const,
    },
  };
}

test('upsertToolActivity updates repeated tool lifecycle status in place', () => {
  const initial: ToolActivity[] = [{ toolId: 'call-parent', status: 'pending', done: false }];

  const updated = upsertToolActivity(initial, 'call-parent', 'running');

  assert.deepEqual(updated, [{ toolId: 'call-parent', status: 'running', done: false }]);
  assert.notEqual(updated, initial);
});

test('upsertToolActivity preserves permission state when status changes', () => {
  const initial: ToolActivity[] = [
    { toolId: 'call-parent', status: 'pending', done: false, permissionWait: true },
  ];

  const updated = upsertToolActivity(initial, 'call-parent', 'running');

  assert.deepEqual(updated, [
    { toolId: 'call-parent', status: 'running', done: false, permissionWait: true },
  ]);
});

test('layoutLoaded does not clear an existing fatal bootstrap error', () => {
  const state = { layoutReady: false, bootstrapError: 'Bundled assets failed to load.' };

  const updated = applyBootstrapMessage(state, { type: 'layoutLoaded' });

  assert.deepEqual(updated, {
    layoutReady: true,
    bootstrapError: 'Bundled assets failed to load.',
  });
});

test('settingsLoaded enables voice prompt when the speech bridge is configured and enabled', () => {
  const updated = applyBootstrapMessage(
    { layoutReady: false, bootstrapError: null, voicePromptAvailable: false },
    {
      type: 'settingsLoaded',
      speechBridge: {
        configured: true,
        enabled: true,
        autoConnect: false,
        resolvedBridgeUrl: 'http://127.0.0.1:4100',
        status: 'configured',
        launched: false,
      },
    },
  );

  assert.deepEqual(updated, {
    layoutReady: false,
    bootstrapError: null,
    voicePromptAvailable: true,
  });
});

test('settingsLoaded bootstrap does not change unrelated voice prompt state when only livekit config is present', () => {
  const next = applyBootstrapMessage(
    { layoutReady: false, bootstrapError: null, voicePromptAvailable: false },
    {
      type: 'settingsLoaded',
      livekit: { serverUrl: 'wss://livekit.example.test' },
    },
  );

  assert.equal(next.voicePromptAvailable, false);
});

test('settingsLoaded stores livekit config for modal props', () => {
  const next = applySettingsLoadedState(
    {
      externalAssetDirectories: [],
      lastSeenVersion: '',
      extensionVersion: '',
      watchAllSessions: false,
      alwaysShowLabels: false,
      subagentDisplay: 'info',
      voicePromptAvailable: false,
      livekitConfig: undefined,
      collabConfig: { mode: 'local' },
      roomsAvailable: false,
    },
    {
      type: 'settingsLoaded',
      livekit: {
        configured: true,
        source: 'setup-token',
        serverUrl: 'wss://livekit.example.test',
      },
    },
  );

  assert.deepEqual(next.livekitConfig, {
    configured: true,
    source: 'setup-token',
    serverUrl: 'wss://livekit.example.test',
  });
});

test('settingsLoaded clears stale livekit config when bootstrap reports unconfigured state', () => {
  const next = applySettingsLoadedState(
    {
      externalAssetDirectories: [],
      lastSeenVersion: '',
      extensionVersion: '',
      watchAllSessions: false,
      alwaysShowLabels: false,
      subagentDisplay: 'info',
      voicePromptAvailable: false,
      livekitConfig: {
        configured: true,
        source: 'setup-token',
        serverUrl: 'wss://livekit.example.test',
      },
      collabConfig: { mode: 'local' },
      roomsAvailable: false,
    },
    {
      type: 'settingsLoaded',
      livekit: {
        configured: false,
      },
    },
  );

  assert.deepEqual(next.livekitConfig, {
    configured: false,
  });
});

test('fatal bootstrap errors stay blocking after layout becomes ready', () => {
  assert.equal(
    getBootstrapViewState({
      layoutReady: true,
      bootstrapError: 'Bundled assets failed to load.',
    }),
    'failure',
  );
});

test('voice prompt stays in requesting state until transcript arrives', () => {
  const result = reduceVoiceInputState(createVoiceInputState(), {
    type: 'startTranscription',
  });

  assert.deepEqual(result.effect, { type: 'requestTranscription' });
  assert.deepEqual(result.state, {
    mode: 'requesting',
    transcript: '',
  });
  assert.deepEqual(selectTranscriptReview(result.state), {
    isReviewing: false,
    transcript: '',
    canSend: false,
  });
});

test('voice transcript review state stores editable transcript text', () => {
  const state = reduceVoiceInputState(createVoiceInputState(), {
    type: 'transcriptReceived',
    transcript: 'Draft transcript',
  }).state;

  const updated = reduceVoiceInputState(state, {
    type: 'transcriptEdited',
    transcript: 'Edited transcript',
  }).state;

  assert.deepEqual(selectTranscriptReview(updated), {
    isReviewing: true,
    transcript: 'Edited transcript',
    canSend: true,
  });
});

test('voice transcript send clears review state and returns unified prompt payload', () => {
  const state = reduceVoiceInputState(createVoiceInputState(), {
    type: 'transcriptReceived',
    transcript: 'Voice prompt',
  }).state;

  const result = reduceVoiceInputState(state, {
    type: 'sendTranscript',
    agentId: 7,
  });

  assert.deepEqual(result.effect, {
    type: 'sendPrompt',
    message: { type: 'sendInput', id: 7, text: 'Voice prompt' },
  });
  assert.deepEqual(selectTranscriptReview(result.state), {
    isReviewing: false,
    transcript: '',
    canSend: false,
  });
});

test('voice cancel clears transcript review state without sending', () => {
  const state = reduceVoiceInputState(createVoiceInputState(), {
    type: 'transcriptReceived',
    transcript: 'Discard me',
  }).state;

  const result = reduceVoiceInputState(state, { type: 'clearTranscript' });

  assert.equal(result.effect, null);
  assert.deepEqual(selectTranscriptReview(result.state), {
    isReviewing: false,
    transcript: '',
    canSend: false,
  });
});

test('collab room state tracks joined room identity and role', () => {
  const updated = applyCollabMessage(createCollabState(), {
    type: 'collabRoomState',
    roomId: 'room-host',
    role: 'guest',
  });

  assert.deepEqual(updated, {
    ...createCollabState(),
    roomId: 'room-host',
    role: 'guest',
  });
});

test('collab room snapshot hydrates mirrored room state without touching local replay handling', () => {
  const updated = applyCollabMessage(
    {
      ...createCollabState(),
      roomId: 'room-host',
      role: 'guest',
    },
    {
      type: 'collabRoomSnapshot',
      roomId: 'room-host',
      participants: [
        { id: 'host-user', label: 'Host User', role: 'host' },
        { id: 'guest-user', label: 'Guest User', role: 'guest' },
      ],
      snapshot: {
        agents: [
          {
            id: 9,
            runtimeId: 'opencode',
            status: 'waiting',
            isExternal: false,
            isWaiting: true,
            permissionSent: false,
            activeToolIds: ['tool-1'],
            activeSubagentToolIds: {},
          },
        ],
        layout: {
          version: 1,
          cols: 1,
          rows: 1,
          tiles: [0],
          furniture: [],
        },
      },
    },
  );

  assert.deepEqual(updated, {
    ...createCollabState(),
    roomId: 'room-host',
    role: 'guest',
    participants: [
      { id: 'host-user', label: 'Host User', role: 'host' },
      { id: 'guest-user', label: 'Guest User', role: 'guest' },
    ],
    mirroredAgents: [
      {
        id: 9,
        runtimeId: 'opencode',
        status: 'waiting',
        isExternal: false,
        isWaiting: true,
        permissionSent: false,
        activeToolIds: ['tool-1'],
        activeSubagentToolIds: {},
      },
    ],
    sharedLayout: {
      version: 1,
      cols: 1,
      rows: 1,
      tiles: [0],
      furniture: [],
    },
  });
});

test('collab room readiness updates are stored per room without disturbing room membership', () => {
  const initial = {
    ...createCollabState(),
    roomId: 'room-host',
    role: 'guest' as const,
  };

  const updated = applyCollabMessage(initial, {
    type: 'collabRoomEvent',
    roomId: 'room-host',
    event: {
      type: 'liveKitCallReadiness',
      readiness: 'guest-can-join-via-host',
    },
  });

  assert.equal(updated.roomId, 'room-host');
  assert.equal(updated.role, 'guest');
  assert.deepEqual(updated.roomCallReadiness, {
    'room-host': 'guest-can-join-via-host',
  });
});

test('local collab server status updates collab state before joining a room', () => {
  const updated = applyCollabMessage(createCollabState(), {
    type: 'localCollabServerStatus',
    status: 'running',
    backendUrl: 'http://127.0.0.1:8787',
  });

  assert.deepEqual(updated.localServerStatus, {
    status: 'running',
    backendUrl: 'http://127.0.0.1:8787',
  });
  assert.equal(updated.roomId, null);
});

test('collab room left clears mirrored state', () => {
  const updated = applyCollabMessage(
    {
      ...createCollabState(),
      roomId: 'room-host',
      role: 'guest',
      participants: [{ id: 'guest-user', label: 'Guest User', role: 'guest' }],
      mirroredAgents: [
        {
          id: 9,
          runtimeId: 'opencode',
          status: 'active',
          isExternal: false,
          isWaiting: false,
          permissionSent: false,
          activeToolIds: [],
          activeSubagentToolIds: {},
        },
      ],
      sharedLayout: { version: 1, cols: 1, rows: 1, tiles: [0], furniture: [] },
    },
    { type: 'collabRoomLeft' },
  );

  assert.deepEqual(updated, {
    ...createCollabState(),
  });
});

test('collab room event applies live mirrored-agent deltas between snapshots', () => {
  const updated = applyCollabMessage(
    {
      ...createCollabState(),
      roomId: 'room-host',
      role: 'guest',
      participants: [
        { id: 'host-user', label: 'Host User', role: 'host' },
        { id: 'guest-user', label: 'Guest User', role: 'guest' },
      ],
      mirroredAgents: [
        {
          id: 9,
          runtimeId: 'opencode',
          status: 'active',
          isExternal: false,
          isWaiting: false,
          permissionSent: false,
          activeToolIds: [],
          activeSubagentToolIds: {},
        },
      ],
    },
    {
      type: 'collabRoomEvent',
      roomId: 'room-host',
      event: { type: 'agentStatus', id: 9, status: 'waiting' },
    },
  );

  assert.deepEqual(updated, {
    ...createCollabState(),
    roomId: 'room-host',
    role: 'guest',
    participants: [
      { id: 'host-user', label: 'Host User', role: 'host' },
      { id: 'guest-user', label: 'Guest User', role: 'guest' },
    ],
    mirroredAgents: [
      {
        id: 9,
        runtimeId: 'opencode',
        status: 'waiting',
        isExternal: false,
        isWaiting: true,
        permissionSent: false,
        activeToolIds: [],
        activeSubagentToolIds: {},
      },
    ],
  });
});

test('buildPromptDeliveryMessage forwards guest prompts through the host room path', () => {
  assert.deepEqual(buildPromptDeliveryMessage(7, 'Shared prompt', 'typed', 'guest'), {
    type: 'sendInput',
    id: 7,
    text: 'Shared prompt',
    source: 'typed',
    viaCollabHost: true,
  });
});

test('chat messages are stored by channel', () => {
  const withGlobal = applyChatMessage(createChatPanelState(), {
    type: 'chatMessage',
    channel: 'global',
    authorId: 'host-user',
    authorLabel: 'Host User',
    text: 'Hello world',
  });
  const withRoom = applyChatMessage(withGlobal, {
    type: 'chatMessage',
    channel: 'room',
    roomId: 'room-host',
    authorId: 'guest-user',
    authorLabel: 'Guest User',
    text: 'Room hello',
  });

  assert.deepEqual(withRoom.messagesByChannel, {
    global: [
      {
        channel: 'global',
        authorId: 'host-user',
        authorLabel: 'Host User',
        text: 'Hello world',
      },
    ],
    room: [
      {
        channel: 'room',
        roomId: 'room-host',
        authorId: 'guest-user',
        authorLabel: 'Guest User',
        text: 'Room hello',
      },
    ],
  });
});

test('chat unread count clears when the panel is opened', () => {
  const withUnread = applyChatMessage(createChatPanelState(), {
    type: 'chatMessage',
    channel: 'global',
    authorId: 'host-user',
    authorLabel: 'Host User',
    text: 'Unread message',
  });

  assert.equal(withUnread.unreadCount, 1);

  const opened = reduceChatPanelState(withUnread, { type: 'setOpen', isOpen: true });

  assert.equal(opened.isOpen, true);
  assert.equal(opened.unreadCount, 0);
});
