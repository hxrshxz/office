export interface LaunchSessionPayload {
  token: string;
  serverUrl: string;
  roomName: string;
}

const launchSessionRequests = new Map<string, Promise<LaunchSessionPayload>>();

export type LaunchStatus = 'waiting-for-launch' | 'connecting' | 'connected' | 'launch-error';

export type LaunchStatusEvent = 'launch-payload-loaded' | 'room-connected' | 'launch-failed';

export function parseLaunchId(search: string): string {
  return new URLSearchParams(search).get('launchId') ?? '';
}

export async function fetchLaunchSession(
  baseUrl: string,
  launchId: string,
): Promise<LaunchSessionPayload> {
  const key = `${baseUrl.replace(/\/$/, '')}::${launchId}`;
  const cached = launchSessionRequests.get(key);
  if (cached) {
    return cached;
  }

  const request = (async () => {
    const response = await fetch(
      `${baseUrl.replace(/\/$/, '')}/api/launch/${encodeURIComponent(launchId)}`,
    );
    if (!response.ok) {
      throw new Error(`Failed to load launch session: ${response.status}`);
    }
    return (await response.json()) as LaunchSessionPayload;
  })();

  launchSessionRequests.set(key, request);
  try {
    return await request;
  } catch (error) {
    launchSessionRequests.delete(key);
    throw error;
  }
}

export async function reportLaunchStatus(
  baseUrl: string,
  launchId: string,
  status: { status: LaunchStatus; error?: string },
): Promise<void> {
  await fetch(`${baseUrl.replace(/\/$/, '')}/api/launch/${encodeURIComponent(launchId)}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(status),
  });
}

export function nextLaunchStatus(current: LaunchStatus, event: LaunchStatusEvent): LaunchStatus {
  if (event === 'launch-failed') {
    return 'launch-error';
  }
  if (event === 'launch-payload-loaded' && current === 'waiting-for-launch') {
    return 'connecting';
  }
  if (event === 'room-connected' && current === 'connecting') {
    return 'connected';
  }
  return current;
}
