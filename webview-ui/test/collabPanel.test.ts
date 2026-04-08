import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidElement } from 'react';

import type { ReactNode } from 'react';

import { CollabPanel } from '../src/collab/CollabPanel.tsx';
import { resolveJoinRoomRequest } from '../src/collab/useCollabState.ts';

type ElementWithProps = { props: Record<string, unknown> };

function flattenChildren(node: ReactNode): ReactNode[] {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return [];
  }
  if (Array.isArray(node)) {
    return node.flatMap((child) => flattenChildren(child));
  }
  return [node];
}

function collectText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (!isValidElement(node)) {
    return '';
  }
  return flattenChildren((node as ElementWithProps).props.children as ReactNode)
    .map((child) => collectText(child))
    .join('');
}

function findElement(node: ReactNode, predicate: (node: ReactNode) => boolean): ReactNode {
  if (predicate(node)) {
    return node;
  }
  if (!isValidElement(node)) {
    return null;
  }
  for (const child of flattenChildren((node as ElementWithProps).props.children as ReactNode)) {
    const match = findElement(child, predicate);
    if (match) {
      return match;
    }
  }
  return null;
}

test('host flow starts local collaboration and shows room actions', () => {
  const postedMessages: Array<Record<string, unknown>> = [];

  const startView = CollabPanel({
    isOpen: true,
    inRoom: false,
    roomId: null,
    role: null,
    joinRoomId: '',
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    localServerStatus: { status: 'stopped', backendUrl: null },
    invite: null,
    callReadiness: 'unknown',
    panelMode: 'disconnected',
    onJoinRoomIdChange: () => {},
    onCreateRoom: () => {
      postedMessages.push({ type: 'startLocalCollabServer' });
    },
    onJoinRoom: () => {},
    onCopyInvite: () => {},
    onToggleChat: () => {},
    onToggleCall: () => {},
  });

  const startButton = findElement(
    startView,
    (node) =>
      isValidElement(node) && node.type === 'button' && collectText(node) === 'Start Collaboration',
  );
  assert.ok(isValidElement(startButton));
  ((startButton as ElementWithProps).props.onClick as () => void)();
  assert.deepEqual(postedMessages, [{ type: 'startLocalCollabServer' }]);

  const roomView = CollabPanel({
    isOpen: true,
    inRoom: true,
    roomId: 'team-sync-demo',
    role: 'host',
    joinRoomId: '',
    participants: [
      { id: 'host-user', label: 'Host User', role: 'host' },
      { id: 'guest-user', label: 'Guest User', role: 'guest' },
    ],
    displayedAgents: [],
    sharedLayoutSummary: '20x11 shared office',
    localServerStatus: { status: 'running', backendUrl: 'http://127.0.0.1:8787' },
    invite: {
      roomId: 'team-sync-demo',
      inviteCode: 'team-sync-demo',
      shareTarget: 'room',
      backendUrl: 'http://127.0.0.1:8787',
      shareText: 'Room: team-sync-demo',
    },
    callReadiness: 'host-ready',
    panelMode: 'host-room',
    onJoinRoomIdChange: () => {},
    onCreateRoom: () => {},
    onJoinRoom: () => {},
    onCopyInvite: () => {},
    onToggleChat: () => {},
    onToggleCall: () => {},
  });

  const roomText = collectText(roomView);
  assert.match(roomText, /team-sync-demo/);
  assert.match(roomText, /Copy Invite/);
  assert.match(roomText, /Host User/);
  assert.match(roomText, /Call/);
  assert.match(roomText, /Chat/);
});

test('guest flow joins the requested room code', () => {
  let joinRoomId = '';
  const postedMessages: Array<Record<string, unknown>> = [];

  const firstView = CollabPanel({
    isOpen: true,
    inRoom: false,
    roomId: null,
    role: null,
    joinRoomId,
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    localServerStatus: { status: 'stopped', backendUrl: null },
    invite: null,
    callReadiness: 'unknown',
    panelMode: 'join-ready',
    onJoinRoomIdChange: (value: string) => {
      joinRoomId = value;
    },
    onCreateRoom: () => {},
    onJoinRoom: () => {
      postedMessages.push({ type: 'collabJoinRoom', roomId: joinRoomId });
    },
    onCopyInvite: () => {},
    onToggleChat: () => {},
    onToggleCall: () => {},
  });

  const input = findElement(firstView, (node) => isValidElement(node) && node.type === 'input');
  assert.ok(isValidElement(input));
  ((input as ElementWithProps).props.onChange as (event: { target: { value: string } }) => void)({
    target: { value: 'team-sync-demo' },
  });

  const secondView = CollabPanel({
    isOpen: true,
    inRoom: false,
    roomId: null,
    role: null,
    joinRoomId,
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    localServerStatus: { status: 'stopped', backendUrl: null },
    invite: null,
    callReadiness: 'unknown',
    panelMode: 'join-ready',
    onJoinRoomIdChange: (value: string) => {
      joinRoomId = value;
    },
    onCreateRoom: () => {},
    onJoinRoom: () => {
      postedMessages.push({ type: 'collabJoinRoom', roomId: joinRoomId });
    },
    onCopyInvite: () => {},
    onToggleChat: () => {},
    onToggleCall: () => {},
  });

  const joinButton = findElement(
    secondView,
    (node) => isValidElement(node) && node.type === 'button' && collectText(node) === 'Join Room',
  );
  assert.ok(isValidElement(joinButton));
  ((joinButton as ElementWithProps).props.onClick as () => void)();

  assert.deepEqual(postedMessages[postedMessages.length - 1], {
    type: 'collabJoinRoom',
    roomId: 'team-sync-demo',
  });
});

test('guest flow preserves hosted room auth when joining from invite text', () => {
  let joinRoomId = '';
  const postedMessages: Array<Record<string, unknown>> = [];

  const hostedInvite = [
    'Room: team-sync-demo',
    'Backend: https://collab.example.test',
    'Expires: 2026-04-08T12:00:00.000Z',
    'Signature: sig',
  ].join('\n');

  const firstView = CollabPanel({
    isOpen: true,
    inRoom: false,
    roomId: null,
    role: null,
    joinRoomId,
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    localServerStatus: { status: 'stopped', backendUrl: null },
    invite: null,
    callReadiness: 'unknown',
    panelMode: 'join-ready',
    onJoinRoomIdChange: (value: string) => {
      joinRoomId = value;
    },
    onCreateRoom: () => {},
    onJoinRoom: () => {
      const request = resolveJoinRoomRequest(joinRoomId);
      if (request) {
        postedMessages.push({ type: 'collabJoinRoom', ...request });
      }
    },
    onCopyInvite: () => {},
    onToggleChat: () => {},
    onToggleCall: () => {},
  });

  const input = findElement(firstView, (node) => isValidElement(node) && node.type === 'input');
  assert.ok(isValidElement(input));
  ((input as ElementWithProps).props.onChange as (event: { target: { value: string } }) => void)({
    target: { value: hostedInvite },
  });

  const secondView = CollabPanel({
    isOpen: true,
    inRoom: false,
    roomId: null,
    role: null,
    joinRoomId,
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    localServerStatus: { status: 'stopped', backendUrl: null },
    invite: null,
    callReadiness: 'unknown',
    panelMode: 'join-ready',
    onJoinRoomIdChange: (value: string) => {
      joinRoomId = value;
    },
    onCreateRoom: () => {},
    onJoinRoom: () => {
      const request = resolveJoinRoomRequest(joinRoomId);
      if (request) {
        postedMessages.push({ type: 'collabJoinRoom', ...request });
      }
    },
    onCopyInvite: () => {},
    onToggleChat: () => {},
    onToggleCall: () => {},
  });

  const joinButton = findElement(
    secondView,
    (node) => isValidElement(node) && node.type === 'button' && collectText(node) === 'Join Room',
  );
  assert.ok(isValidElement(joinButton));
  ((joinButton as ElementWithProps).props.onClick as () => void)();

  assert.deepEqual(postedMessages[postedMessages.length - 1], {
    type: 'collabJoinRoom',
    roomId: 'team-sync-demo',
    backendUrl: 'https://collab.example.test',
    roomAuth: {
      roomId: 'team-sync-demo',
      expiresAt: '2026-04-08T12:00:00.000Z',
      signature: 'sig',
    },
  });
});

test('disconnected flow offers setup-token onboarding and submits transient settings', () => {
  const postedMessages: Array<Record<string, unknown>> = [];
  let setupToken = '';

  const view = CollabPanel({
    isOpen: true,
    inRoom: false,
    roomId: null,
    role: null,
    joinRoomId: '',
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    localServerStatus: { status: 'stopped', backendUrl: null },
    invite: null,
    callReadiness: 'host-not-configured',
    panelMode: 'disconnected',
    setupToken,
    setupTokenStatus: 'idle',
    onSetupTokenChange: (value: string) => {
      setupToken = value;
    },
    onSubmitSetupToken: () => {
      postedMessages.push({
        type: 'saveSettings',
        settings: {
          collab: { setupToken },
        },
      });
    },
    onCancelSetupToken: () => {},
    onJoinRoomIdChange: () => {},
    onCreateRoom: () => {},
    onJoinRoom: () => {},
    onCopyInvite: () => {},
    onToggleChat: () => {},
    onToggleCall: () => {},
  });

  const viewText = collectText(view);
  assert.match(viewText, /Paste Setup Token/);
  assert.doesNotMatch(viewText, /Configure LiveKit in Settings/);

  const input = findElement(view, (node) => isValidElement(node) && node.type === 'textarea');
  assert.ok(isValidElement(input));
  ((input as ElementWithProps).props.onChange as (event: { target: { value: string } }) => void)({
    target: { value: 'pa_setup_example' },
  });

  const applyButton = findElement(
    view,
    (node) => isValidElement(node) && node.type === 'button' && collectText(node) === 'Apply Token',
  );
  assert.ok(isValidElement(applyButton));
  ((applyButton as ElementWithProps).props.onClick as () => void)();

  assert.deepEqual(postedMessages[0], {
    type: 'saveSettings',
    settings: {
      collab: { setupToken: 'pa_setup_example' },
    },
  });
});

test('room call readiness labels reflect host and guest readiness states', () => {
  const hostReadyView = CollabPanel({
    isOpen: true,
    inRoom: true,
    roomId: 'room-host',
    role: 'host',
    joinRoomId: '',
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    panelMode: 'host-room',
    localServerStatus: { status: 'running', backendUrl: 'http://127.0.0.1:8787' },
    invite: null,
    callReadiness: 'host-ready',
    onJoinRoomIdChange: () => {},
    onCreateRoom: () => {},
    onJoinRoom: () => {},
    onCopyInvite: () => {},
    onToggleCall: () => {},
    onToggleChat: () => {},
  });
  assert.match(collectText(hostReadyView), /Host ready/);

  const hostMissingView = CollabPanel({
    isOpen: true,
    inRoom: true,
    roomId: 'room-host',
    role: 'host',
    joinRoomId: '',
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    panelMode: 'host-room',
    localServerStatus: { status: 'running', backendUrl: 'http://127.0.0.1:8787' },
    invite: null,
    callReadiness: 'host-not-configured',
    onJoinRoomIdChange: () => {},
    setupToken: '',
    setupTokenStatus: 'idle',
    onSetupTokenChange: () => {},
    onSubmitSetupToken: () => {},
    onCancelSetupToken: () => {},
    onCreateRoom: () => {},
    onJoinRoom: () => {},
    onCopyInvite: () => {},
    onToggleCall: () => {},
    onToggleChat: () => {},
  });
  assert.match(collectText(hostMissingView), /Host not configured/);
  assert.match(collectText(hostMissingView), /Paste Setup Token/);

  const guestReadyView = CollabPanel({
    isOpen: true,
    inRoom: true,
    roomId: 'room-host',
    role: 'guest',
    joinRoomId: '',
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    panelMode: 'guest-room',
    localServerStatus: { status: 'stopped', backendUrl: null },
    invite: null,
    callReadiness: 'guest-can-join-via-host',
    onJoinRoomIdChange: () => {},
    onCreateRoom: () => {},
    onJoinRoom: () => {},
    onCopyInvite: () => {},
    onToggleCall: () => {},
    onToggleChat: () => {},
  });
  assert.match(collectText(guestReadyView), /Join via host/);

  const guestWaitingView = CollabPanel({
    isOpen: true,
    inRoom: true,
    roomId: 'room-host',
    role: 'guest',
    joinRoomId: '',
    participants: [],
    displayedAgents: [],
    sharedLayoutSummary: null,
    panelMode: 'guest-room',
    localServerStatus: { status: 'stopped', backendUrl: null },
    invite: null,
    callReadiness: 'waiting-for-host',
    onJoinRoomIdChange: () => {},
    onCreateRoom: () => {},
    onJoinRoom: () => {},
    onCopyInvite: () => {},
    onToggleCall: () => {},
    onToggleChat: () => {},
  });
  assert.match(collectText(guestWaitingView), /Waiting for host/);
});
