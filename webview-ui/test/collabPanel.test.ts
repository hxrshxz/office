import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidElement } from 'react';

import type { ReactNode } from 'react';

import { CollabPanel } from '../src/collab/CollabPanel.tsx';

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
    },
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
