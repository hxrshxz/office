export interface CollabInviteMetadata {
  roomId: string;
  inviteCode: string;
  shareTarget: 'room';
  backendUrl?: string;
  shareText: string;
}

export interface ParsedCollabInviteInput {
  roomId: string;
  backendUrl?: string;
}

const ROOM_LINE_PREFIX = 'Room:';
const BACKEND_LINE_PREFIX = 'Backend:';

export function buildInviteMetadata({
  roomId,
  mode,
  backendUrl,
}: {
  roomId: string;
  mode: 'local' | 'internet';
  backendUrl?: string;
}): CollabInviteMetadata {
  const shareLines = ['Pixel Agents collaboration invite', `Room: ${roomId}`];
  if (backendUrl) {
    shareLines.push(`Backend: ${backendUrl}`);
  }
  if (mode === 'local') {
    shareLines.push(
      backendUrl
        ? 'Note: local mode only works for guests who can reach this backend from the same machine or network.'
        : 'Note: no collaboration backend is configured for this room yet, so this invite only works in the current VS Code session.',
    );
  }
  return {
    roomId,
    inviteCode: roomId,
    shareTarget: 'room',
    ...(backendUrl ? { backendUrl } : {}),
    shareText: shareLines.join('\n'),
  };
}

export function parseInviteInput(input: string): ParsedCollabInviteInput | null {
  const trimmedInput = input.trim();
  if (!trimmedInput) {
    return null;
  }

  const roomLine = trimmedInput
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith(ROOM_LINE_PREFIX));
  const backendLine = trimmedInput
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith(BACKEND_LINE_PREFIX));

  if (!roomLine) {
    return trimmedInput.includes('\n') ? null : { roomId: trimmedInput };
  }

  const roomId = roomLine.slice(ROOM_LINE_PREFIX.length).trim();
  if (!roomId) {
    return null;
  }

  const backendUrl = backendLine?.slice(BACKEND_LINE_PREFIX.length).trim();
  return {
    roomId,
    ...(backendUrl ? { backendUrl } : {}),
  };
}
